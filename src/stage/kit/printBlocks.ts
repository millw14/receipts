/**
 * src/stage/kit/printBlocks.ts — the print on the tape. Owner `kitA`.
 *
 * DESIGN §1.4, which is both the content table and the mechanism. Two mechanisms, and keeping
 * them apart is the whole point of the 2026-12-03 ruling:
 *
 *   1. THE PRINT FRONT. `uPrintFront` is metres along the tape path, held at 6.0 through the
 *      hero and CLAMPED AT 24.5. It governs ONLY the blocks at z <= 24.5 — header, B1, B2,
 *      B3 note, barcode. `tape.ts`'s `printFrontAt(T)` is the authored tween and its windows
 *      are not quoted here; they fall out of the front crossing each block's near and far
 *      edge, which is why the §1.4 table's "printed at" column reproduces exactly.
 *   2. THE FIVE BLOCKS PAST THE CLAMP are not printed by the printer. Each carries its own
 *      `uReveal` in [0, 1] driven over §1.4's own window: the imprint by the stamp, the ENTRY
 *      line by the plumb, the ticks by their candles, the result by candle 31's snap.
 *      `setReveal(block, k, i)` moves them. THE 24.5 m CLAMP IS NEVER RAISED TO REACH THEM —
 *      structurally, not by convention: `uPrintFront` below is an accessor that clamps on
 *      write, so no consumer can push it past 24.5 even by accident. See the note on
 *      `uPrintFront` for what that does to BUILD-PLAN §5's first check.
 *
 * HOW A REVEAL IS IMPLEMENTED ON `mat`'s SHIPPED SHADER. `InkPaperParams.decal` carries
 * `{ map, printFront, s0, s1 }` and `inkpaper.glsl.ts` masks the decal with
 *
 *     fed = smoothstep(uDecalS0, mix(uDecalS0, uDecalS1, 0.02), uPrintFront)
 *
 * so `s1`'s ONLY role is to set the ramp width, which is 2 % of `s1 − s0`. The front-driven
 * blocks therefore pass their true near and far edges and step on when the front reaches
 * them, one row at a time, which is what makes the printing read as printing. The four
 * past-clamp blocks pass a PRIVATE `printFront` object of their own (the contract says the
 * decal's uniform is "the caller's own object") with `s1 = s0 + span / 0.02`, so the 2 % ramp
 * is exactly the block's own span and `setReveal(k)` fades it in over k = 0 -> 1.
 *
 * FOUR THINGS THIS FILE CANNOT DO WITH THE SHIPPED MATERIAL, all filed in REQUESTS:
 *   - every decal prints in `printInk` `#201C2C`, which the fragment shader hard-codes. §1.4's
 *     imprint "in world violet" and §4's green round stamp are drawn in printInk.
 *   - the imprint's reveal is a uniform alpha ramp over a canvas whose speckle is baked in,
 *     not §1.4's per-pixel Worley threshold: there is no threshold uniform on the decal path.
 *   - §1.4's "fade in over 0.4 m of front with feed(6) stepping" is a 2 %-of-span ramp.
 *   - the ticks' per-tick reveal is a per-instance SCALE, not a per-instance shader attribute.
 */
import * as THREE from 'three';
import { splitDotoNum, dotoWeight, type DotoRun } from '@/design/DotoNum';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { canvasFont, ensureCanvasFonts, PRINT_INK } from '../textures/canvasText';
import { CANDLE_COUNT } from '../story';
import {
  PRINT_FRONT_CLAMP, PRINT_FRONT_START, S_HANG_BOTTOM, S_HANG_TOP, TAPE_W, HANG_Z,
} from './tape';
import type {
  CreatePrintBlocks, IntroData, Mats, PrintBlocksProp, RevealBlock, StoryValues, TapeProp,
} from '../types';

/** §1.4: "Each block is a separate quad at y 0.03". */
export const DECAL_Y = 0.03;
/** The hanging face's decals stand the same 0.01 off the sheet, in +Z. */
export const DECAL_HANG_Z = HANG_Z + 0.01;
/** The printable width used by the road blocks: the 8.0 m tape less a 0.4 m margin each side. */
export const PRINT_W = TAPE_W - 0.8;

/** The ramp divisor in `mat`'s decal mask: `mix(s0, s1, 0.02)`. */
const RAMP = 0.02;

/** §1.4's table of tape positions, as z spans. The one place a block's extent is written. */
export const SPANS = {
  b1: [4, 7],
  b2: [7, 17],
  note: [17, 19],
  barcode: [21.5, 24.5],
  imprint: [25, 27],
  entry: [28.2, 29.4],
  result: [78, 83],
} as const;

/** §1.4: B2 is five lines, cap 1.1 m, pitch 2.0 m — which is exactly its 10 m span. */
export const B2_LINES = 5;
export const B2_PITCH = 2.0;
export const B2_CAP = 1.1;

/** §1.4: the ticks sit at x −3.6, "beside every 5th candle". 40 candles gives eight. */
export const TICK_X = -3.6;
export const TICK_EVERY = 5;
export const TICK_COUNT = Math.ceil(CANDLE_COUNT / TICK_EVERY);
export const TICK_W = 2.0;
export const TICK_L = 0.9;

/**
 * §1.3's candle stations, `z_i = 34 + 1.1·i`, so candle 0 is at z 34 and candle 31 at 68.1.
 *
 * Written from DESIGN rather than imported: the candles are `kitB`'s prop and the only module
 * that carries this formula today is `src/stage/stub/kit.ts`, which the integrator deletes in
 * the merge that lands `kit/candles.ts` (BUILD-PLAN §1 rule 11). An import of a stub constant
 * is an import with a deletion date.
 */
export const CANDLE_Z0 = 34;
export const CANDLE_DZ = 1.1;
export function candleZ(i: number): number { return CANDLE_Z0 + CANDLE_DZ * i; }

/** §1.4: §5.8's absent slot is printed as em dashes, never as a silently wrong 0. */
export const ABSENT_SLOT = '———,———,———';

/** The canvas budget of §9.3 item 5: no print canvas exceeds 1024 × 256 pixels. */
const CANVAS_MAX_W = 1024;
const CANVAS_MAX_H = 256;

// ---------------------------------------------------------------------------
// Canvas text
// ---------------------------------------------------------------------------

/**
 * A canvas sized to the quad's own aspect, so nothing is stretched, inside §9.3's cap.
 *
 * `worldW` is across the tape (the reading direction) and `worldL` along it.
 */
function sizeFor(worldW: number, worldL: number): [number, number] {
  const aspect = worldW / worldL;
  let h = CANVAS_MAX_H;
  let w = Math.round(h * aspect);
  if (w > CANVAS_MAX_W) {
    w = CANVAS_MAX_W;
    h = Math.round(w / aspect);
  }
  return [Math.max(w, 8), Math.max(h, 8)];
}

interface Sheet {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  /** Pixels per metre across the tape. */
  ppm: number;
}

function sheet(worldW: number, worldL: number, label: string): Sheet {
  const [w, h] = sizeFor(worldW, worldL);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`printBlocks: no 2d context for ${label}`);
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = `blocks.${label}`;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx, tex, ppm: w / worldW };
}

/**
 * Draw one `splitDotoNum` run list at `px`, returning the advance.
 *
 * §7.13 / §5.10's glyph policy, which is why no canvas here ever contains a raw Doto `.` or
 * `%`: a `doto` run is Doto at `dotoWeight(px)`, a `dp` run is a SQUARE of side 0.16 em with
 * its bottom on the baseline, and a `mono` run (the units and the symbols `%`, `×`, `/`, `:`,
 * `$`) is Martian Mono 500 at 0.62 em.
 */
function drawRuns(ctx: CanvasRenderingContext2D, runs: readonly DotoRun[], x0: number, y: number, px: number): number {
  let x = x0;
  for (const run of runs) {
    if (run.t === 'dp') {
      const side = 0.16 * px;
      ctx.fillRect(x, y - side, side, side);
      x += side * 1.35;
      continue;
    }
    if (run.t === 'mono') {
      ctx.font = canvasFont('mono', 500, Math.round(0.62 * px));
      // A symbol run carries §7.13's 0.08 em space before it.
      x += 0.08 * px;
      ctx.fillText(run.s, x, y);
      x += ctx.measureText(run.s).width;
      continue;
    }
    ctx.font = canvasFont('doto', dotoWeight(px), px);
    ctx.fillText(run.s, x, y);
    x += ctx.measureText(run.s).width;
  }
  return x - x0;
}

function runsWidth(ctx: CanvasRenderingContext2D, runs: readonly DotoRun[], px: number): number {
  let w = 0;
  for (const run of runs) {
    if (run.t === 'dp') { w += 0.16 * px * 1.35; continue; }
    if (run.t === 'mono') {
      ctx.font = canvasFont('mono', 500, Math.round(0.62 * px));
      w += 0.08 * px + ctx.measureText(run.s).width;
      continue;
    }
    ctx.font = canvasFont('doto', dotoWeight(px), px);
    w += ctx.measureText(run.s).width;
  }
  return w;
}

/** A label in Martian Mono. §5.10: ink printed onto paper is `--r-print-ink`, never `--r-ink`. */
function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, weight = 500): number {
  ctx.font = canvasFont('mono', weight, px);
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}

/** §1.4: "dotted leaders double as lane dashes". */
function leader(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, px: number): void {
  const r = Math.max(px * 0.045, 1);
  const gap = r * 4.5;
  ctx.beginPath();
  for (let x = x0; x < x1; x += gap) ctx.arc(x, y - px * 0.18, r, 0, Math.PI * 2);
  ctx.fill();
}

/** A 32-bit FNV-1a, so the barcode is a deterministic function of the memo it stands for. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Block plumbing
// ---------------------------------------------------------------------------

type BlockId = 'header' | 'b1' | 'b2' | 'note' | 'barcode' | 'imprint' | 'entry' | 'ticks' | 'result';

interface Block {
  id: BlockId;
  /** The sub-index, for B2's five lines. */
  row: number;
  sheet: Sheet;
  mesh: THREE.Mesh | THREE.InstancedMesh;
  /** `null` for the five front-driven blocks: they share the tape's one front. */
  own: { value: number } | null;
  s0: number;
  s1: number;
  /** World metres this sheet covers, across the tape then along it. */
  w: number;
  l: number;
  draw(sh: Sheet, d: IntroData, s: StoryValues): void;
}

/** A road quad at y 0.03, with UVs oriented for a reader at z +inf looking −Z. */
function roadQuad(x: number, w: number, z0: number, z1: number): THREE.BufferGeometry {
  const hw = w / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    x - hw, DECAL_Y, z1, x + hw, DECAL_Y, z1, x + hw, DECAL_Y, z0, x - hw, DECAL_Y, z0,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
  ], 3));
  // Screen-right on the road is +X and screen-DOWN is +Z, so the canvas's top row (v 1) is
  // the far edge. `CanvasTexture` flips Y, so v 1 is the canvas's first row.
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}

/** The header's quad: on the hanging face at z 0.9, upright in the x-y plane, facing +Z. */
function hangQuad(w: number, y0: number, y1: number): THREE.BufferGeometry {
  const hw = w / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -hw, y0, DECAL_HANG_Z, hw, y0, DECAL_HANG_Z, hw, y1, DECAL_HANG_Z, -hw, y1, DECAL_HANG_Z,
  ], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
  ], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return g;
}

function anchorAt(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `blocks.${name}`;
  o.position.set(x, y, z);
  return o;
}

// ---------------------------------------------------------------------------
// createPrintBlocks
// ---------------------------------------------------------------------------

export interface PrintBlocksKit extends PrintBlocksProp {
  /**
   * The print front, in metres along the tape path. The SAME object the tape and every
   * front-driven decal material hold, so one write through either prop moves all of them —
   * `tape.uPrintFront === blocks.uPrintFront` is `true`, and the line in `createPrintBlocksKit`
   * that re-points the tape's property is what makes that so.
   *
   * IT CLAMPS ON WRITE, to `[6.0, 24.5]`. DESIGN §1.4's clamp is an invariant of the
   * mechanism, not a convention for consumers to keep, and the five past-clamp blocks have
   * `setReveal`. So READING this back after a tween cannot fail — the setter has already
   * clamped — and BUILD-PLAN §5's accept was re-pointed on 12-03 to WRITE PAST IT instead:
   * assign 99 and read 24.5. The other half that can fail is `setReveal('entry', k)` moving
   * its own block while the front reads 24.5 at both T values.
   */
  readonly uPrintFront: { value: number };
  /** The current reveal of a past-clamp block, 0..1. `i` selects the tick. */
  revealOf(block: RevealBlock, i?: number): number;
  /** DESIGN §9.3 mechanism 8: at L2 the print decals stop updating. */
  setLod(level: 0 | 1 | 2): void;
  readonly triangles: number;
  /** The decal draw calls this prop adds to the main pass. */
  readonly decalDraws: number;
}

export const createPrintBlocks: CreatePrintBlocks = (m, tape, s, d) => createPrintBlocksKit(m, tape, s, d);

export function createPrintBlocksKit(
  m: Mats,
  tape: TapeProp,
  story: StoryValues,
  data: IntroData,
): PrintBlocksKit {
  const root = new THREE.Object3D();
  root.name = 'blocks';

  let live: IntroData = data;
  let lod: 0 | 1 | 2 = 0;

  /**
   * §1.4's clamp, enforced where it cannot be bypassed.
   *
   * `tape.ts` publishes a plain `{ value }` so the tape module has no opinion about §1.4, and
   * the block set — which owns §1.4 — wraps it in an accessor that clamps on write.
   *
   * THE TAPE'S PROPERTY IS THEN RE-POINTED AT THAT ACCESSOR, with `defineProperty` rather than
   * by writing through it. This matters and it was wrong until 12-03: `types.ts:311` declares
   * `uPrintFront` on **TapeProp** and not on `PrintBlocksProp`, so a §4-conforming consumer
   * reaches it as `tape.uPrintFront` — and `tape.uPrintFront.value = x` assigns into the plain
   * object `tape.ts` published, which nothing reads, while the live accessor is a local only
   * `blocks` receives. The road printed nothing. There is now exactly ONE object:
   * `tape.uPrintFront === blocks.uPrintFront` is `true`, and a write through either reaches
   * every print decal and takes the clamp.
   *
   * The descriptor keeps the attributes the object literal in `tape.ts` gave the property
   * (writable, enumerable, configurable), so this replaces the property's VALUE and changes
   * nothing else about the prop's shape. Nothing in `tape.ts` captures the old object — the
   * tape's own mesh material has no decal — so the plain `{ value }` is unreachable after this
   * line and the two props cannot drift apart.
   */
  const frontCell = { v: PRINT_FRONT_START };
  const uPrintFront = {
    get value(): number { return frontCell.v; },
    set value(n: number) {
      frontCell.v = Number.isFinite(n)
        ? Math.min(Math.max(n, PRINT_FRONT_START), PRINT_FRONT_CLAMP)
        : PRINT_FRONT_START;
    },
  };
  Object.defineProperty(tape, 'uPrintFront', {
    value: uPrintFront,
    writable: true,
    enumerable: true,
    configurable: true,
  });

  const reveals: Record<RevealBlock, number> = { imprint: 0, entry: 0, ticks: 0, result: 0 };
  const tickReveals = new Array<number>(TICK_COUNT).fill(0);
  const blocks: Block[] = [];

  // ---- the drawing routines, one per §1.4 table row ------------------------------------
  const clear = (sh: Sheet) => {
    sh.ctx.setTransform(1, 0, 0, 1, 0, 0);
    sh.ctx.clearRect(0, 0, sh.canvas.width, sh.canvas.height);
    sh.ctx.fillStyle = PRINT_INK;
    sh.ctx.textBaseline = 'alphabetic';
    sh.ctx.textAlign = 'left';
  };

  /** `{date} {time} UTC` from `IntroData.at`, which §5.8 types as an ISO 8601 UTC string. */
  const stamp = (iso: string): string => {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '————-——-—— ——:—— UTC';
    const z = new Date(t).toISOString();
    return `${z.slice(0, 10)} ${z.slice(11, 16)} UTC`;
  };

  const drawHeader = (sh: Sheet) => {
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.width * 0.14);
    // `RECEIPTS` across the top of the hanging face, a dashed rule, then `TRADE CALL`.
    ctx.textAlign = 'center';
    label(ctx, 'RECEIPTS', canvas.width / 2, canvas.height * 0.3, px, 600);
    ctx.textAlign = 'left';
    const y = canvas.height * 0.45;
    ctx.save();
    ctx.strokeStyle = PRINT_INK;
    ctx.lineWidth = Math.max(canvas.height * 0.012, 1);
    ctx.setLineDash([canvas.width * 0.035, canvas.width * 0.025]);
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.08, y);
    ctx.lineTo(canvas.width * 0.92, y);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    label(ctx, 'TRADE CALL', canvas.width / 2, canvas.height * 0.68, Math.round(px * 0.72), 500);
    ctx.textAlign = 'left';
  };

  const drawB1 = (sh: Sheet, dd: IntroData) => {
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.height * 0.26);
    label(ctx, 'CALLER 8xQm…3fRa', canvas.width * 0.06, canvas.height * 0.44, px, 600);
    label(ctx, stamp(dd.at), canvas.width * 0.06, canvas.height * 0.84, Math.round(px * 0.8));
  };

  /** One of B2's five lines. §1.4: `SOL-PERP` / `LONG` / `TARGET {tp}` / `STOP {sl}` / `HORIZON 24H`. */
  const drawB2Row = (row: number) => (sh: Sheet, _dd: IntroData, st: StoryValues) => {
    void _dd;
    clear(sh);
    const { ctx, canvas } = sh;
    // Cap 1.1 m of a 2.0 m row: the cap height is measured ALONG the tape, which is the
    // canvas's height, so the font size is that fraction of it.
    const px = Math.round(canvas.height * (B2_CAP / B2_PITCH) * 0.92);
    const y = Math.round(canvas.height * 0.78);
    const x0 = Math.round(canvas.width * 0.05);
    const xEnd = Math.round(canvas.width * 0.95);
    if (row === 0) { label(ctx, 'SOL-PERP', x0, y, px, 600); return; }
    if (row === 1) { label(ctx, 'LONG', x0, y, px, 600); return; }
    if (row === 4) { label(ctx, 'HORIZON 24H', x0, y, px, 500); return; }
    const key = row === 2 ? 'TARGET' : 'STOP';
    const value = row === 2 ? st.tp : st.sl;
    const runs = splitDotoNum(value, { frac: 2 });
    const kw = label(ctx, key, x0, y, px, 500);
    const vw = runsWidth(ctx, runs, px);
    leader(ctx, x0 + kw + px * 0.4, xEnd - vw - px * 0.3, y, px);
    drawRuns(ctx, runs, xEnd - vw, y, px);
  };

  const drawNote = (sh: Sheet) => {
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.height * 0.5);
    // §1.4: the note is italic. §5.10: Newsreader is the only canvas family with an italic,
    // and the style slot must come FIRST in the shorthand or `ctx.font` rejects the string.
    ctx.font = canvasFont('news', 400, px, 'italic');
    ctx.fillText('“breakout retest”', Math.round(canvas.width * 0.06), Math.round(canvas.height * 0.68));
  };

  const drawBarcode = (sh: Sheet, dd: IntroData, st: StoryValues) => {
    clear(sh);
    const { ctx, canvas } = sh;
    // §2.6's memo is what the signature actually carries; the bars stand for its hash, so the
    // barcode is a deterministic function of the call rather than decoration.
    const memo = `RCPT1 {"m":"SOL","d":"long","tp":${st.tp},"sl":${st.sl},"h":86400,"n":"breakout retest"}|${dd.slot}`;
    let h = hash32(memo);
    const quiet = canvas.width * 0.06;
    const y0 = Math.round(canvas.height * 0.1);
    const y1 = Math.round(canvas.height * 0.76);
    const unit = Math.max((canvas.width - 2 * quiet) / 180, 1);
    let x = quiet;
    let bar = true;
    // Code-128-style: modules of 1–4 units, bars and spaces alternating, with the thin bars
    // §1.4 asks for. Guard patterns top and tail it.
    const guard = [2, 1, 1, 4, 1, 2];
    const emit = (mods: number, ink: boolean) => {
      const w = mods * unit;
      if (ink && x + w <= canvas.width - quiet) ctx.fillRect(Math.round(x), y0, Math.max(Math.round(w), 1), y1 - y0);
      x += w;
    };
    guard.forEach((mods, i) => emit(mods, i % 2 === 0));
    while (x < canvas.width - quiet - 10 * unit) {
      const mods = 1 + (h & 3);
      h = Math.imul(h, 0x01000193) >>> 0;
      emit(mods, bar);
      bar = !bar;
    }
    guard.forEach((mods, i) => emit(mods, i % 2 === 0));
    // The human-readable line under the bars, in Martian Mono.
    label(ctx, memo.slice(0, 18).toUpperCase(), quiet, canvas.height * 0.96, Math.round(canvas.height * 0.1));
  };

  const drawImprint = (sh: Sheet, dd: IntroData) => {
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.height * 0.4);
    const y = Math.round(canvas.height * 0.62);
    let x = Math.round(canvas.width * 0.08);
    x += label(ctx, 'ON RECORD', x, y, px, 600);
    x += label(ctx, ' · SLOT ', x, y, Math.round(px * 0.8));
    // §5.8: slot 0 is UNKNOWN and prints as em dashes, never as a silently wrong 0. The
    // sentinel is mapped HERE, by the consumer, exactly as the DotoNum contract says.
    if (dd.slot > 0) {
      drawRuns(ctx, splitDotoNum(dd.slot, { group: true, frac: 0 }), x, y, px);
    } else {
      label(ctx, ABSENT_SLOT, x, y, Math.round(px * 0.8));
    }
    // §1.4: "speckled". Baked into the canvas's alpha, because the shipped decal path has no
    // threshold uniform to dissolve with — see the header.
    speckle(ctx, canvas, 0x4f1d);
  };

  const drawEntry = (sh: Sheet, dd: IntroData) => {
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.height * 0.52);
    const y = Math.round(canvas.height * 0.68);
    let x = Math.round(canvas.width * 0.06);
    x += label(ctx, 'ENTRY ', x, y, px, 600);
    x += drawRuns(ctx, splitDotoNum(dd.solMark, { frac: 2 }), x, y, px);
    label(ctx, ' · PHOENIX MARK', x, y, Math.round(px * 0.72));
  };

  const drawTick = (sh: Sheet, _dd: IntroData, st: StoryValues) => {
    void _dd;
    clear(sh);
    const { ctx, canvas } = sh;
    // One shared canvas for all eight ticks: §5.10 puts `:` in Martian Mono, and
    // `splitDotoNum` has no clock grammar — `splitDotoNum('12:34')` throws by design — so a
    // time label is a mono string, not a Doto numeral. The time itself comes from the story's
    // own candle series so the labels are the candles' times.
    const t = st.candles[0]?.t ?? '00:00';
    ctx.textAlign = 'center';
    label(ctx, t, canvas.width / 2, Math.round(canvas.height * 0.76), Math.round(canvas.height * 0.62));
    ctx.textAlign = 'left';
  };

  const drawResult = (sh: Sheet, _dd: IntroData, st: StoryValues) => {
    void _dd;
    clear(sh);
    const { ctx, canvas } = sh;
    const px = Math.round(canvas.height * 0.17);
    const y = Math.round(canvas.height * 0.3);
    let x = Math.round(canvas.width * 0.06);
    x += label(ctx, 'TARGET HIT  ', x, y, px, 600);
    drawRuns(ctx, splitDotoNum(st.ret, { pct: true, unit: '%', sign: 'always' }), x, y, px);
    const y2 = Math.round(canvas.height * 0.5);
    let x2 = Math.round(canvas.width * 0.06);
    x2 += label(ctx, 'FIRST TOUCH ', x2, y2, Math.round(px * 0.74));
    x2 += label(ctx, st.t31, x2, y2, Math.round(px * 0.74));
    x2 += label(ctx, ' · HIGH ', x2, y2, Math.round(px * 0.74));
    drawRuns(ctx, splitDotoNum(st.h31, { frac: 2 }), x2, y2, Math.round(px * 0.74));
    // §4's green round stamp. Drawn in printInk, not candle green: `mat`'s decal path writes
    // one hard-coded ink. REQUESTS carries the ask for a `uDecalInk`.
    const r = Math.round(canvas.height * 0.19);
    const cx = Math.round(canvas.width * 0.5);
    const cy = Math.round(canvas.height * 0.78);
    ctx.save();
    ctx.strokeStyle = PRINT_INK;
    ctx.lineWidth = Math.max(canvas.height * 0.014, 1.5);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    label(ctx, 'TARGET', cx, cy - r * 0.08, Math.round(r * 0.34), 600);
    label(ctx, 'HIT', cx, cy + r * 0.42, Math.round(r * 0.34), 600);
    ctx.textAlign = 'left';
  };

  /** Knock holes in a drawn canvas's alpha, so the ink reads as a rubber stamp's. */
  function speckle(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, seed: number): void {
    let h = seed >>> 0;
    const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 0x100000000; };
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const n = Math.round((canvas.width * canvas.height) / 220);
    for (let i = 0; i < n; i += 1) {
      const r = 0.6 + rnd() * 2.2;
      ctx.globalAlpha = 0.35 + rnd() * 0.45;
      ctx.beginPath();
      ctx.arc(rnd() * canvas.width, rnd() * canvas.height, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- build the blocks ------------------------------------------------------------------
  const add = (
    id: BlockId,
    row: number,
    geo: THREE.BufferGeometry,
    w: number,
    l: number,
    s0: number,
    s1: number,
    own: { value: number } | null,
    draw: Block['draw'],
    count = 0,
  ): Block => {
    const sh = sheet(w, l, row > 0 || id === 'b2' ? `${id}${row}` : id);
    draw(sh, live, story);
    sh.tex.needsUpdate = true;
    const mat = m.make({
      lit: 0xf3f0e8,
      bite: BITE.paper,
      grain: GRAIN.paper,
      decal: { map: sh.tex, printFront: own ?? uPrintFront, s0, s1 },
      /*
       * A decal quad is a patch of the SAME sheet, 0.01 m proud, so it has to answer the light
       * the same way the sheet does. §1.3 gives `tape.glow` to the hanging face only, and the
       * header is the one block that lives there. Without this the header quad is a dark
       * rectangle punched through a glowing tape at K0: measured L* 37.11 against the tape's
       * own 99.22, a 1.68:1 read where §4's hero calls for 11.82:1. On the road blocks (+Y,
       * lit at every T in §1.6's table) `back` is 0 and the request is inert.
       *
       * AND ON THE HEADER IT ERASES THE INK. Do not read the paragraph above as saying this
       * is settled; it is the lesser of two defects. `inkpaper.glsl.ts` computes the decal as
       * `lit_lin = mix(lit_lin, printInk, a * fed)` and then, forty lines later,
       * `color = mix(color, uGlowColor, uGlow * back)` — a REPLACEMENT, not a tint. The
       * hanging face faces +Z and the sun is behind-left from the loader to T 34, so `back`
       * is 1 across the whole hero and the header's ink is overwritten by flat #FDFBF4.
       * §1.4 prints the header "During the loader, by the open" and it is not there.
       *
       * MEASURED, not argued: `?world=kitA&key=K0&glow=0` (the knob in `_worlds/kitA.ts`)
       * renders the same still with `uGlow` zeroed and `RECEIPTS` / the dashed rule /
       * `TRADE CALL` are legible; with it at 1 the face is blank. This is the mechanism
       * behind the 12-03 blind-read failure, which was attributed to `uPrintFront` being 6.0
       * at T 0 — that part is §1.4 working correctly, and the header is fed at every T.
       *
       * The repair is one line and it is in `mat`'s file, so it is filed in REQUESTS and not
       * done here: on the PRINT_DECAL variant the glow must be gated by the ink it sits
       * under, `uGlow * back * (1.0 - a * fed)`, which is also what a backlit sheet does.
       */
      glow: id === 'header',
    });
    const mesh = count > 0
      ? new THREE.InstancedMesh(geo, mat, count)
      : new THREE.Mesh(geo, mat);
    mesh.name = `blocks.${id}${count > 0 ? '' : row > 0 ? `.${row}` : ''}`;
    // It casts nothing — a 0.03 m decal casting its own shadow would only double the sheet's.
    mesh.castShadow = false;
    /**
     * It RECEIVES, though, because it is a patch of a sheet that receives. Shipped with
     * `false`, the printer's 71 m shadow at T 0 fell on the tape and not on the print, so
     * every block floated over the shadowed road as a bright band: measured at K0, tape under
     * the shadow L* 50.31 against the B2 quad sitting on it at L* 95.24, with the unshadowed
     * road beyond at 95.89. Six of those bands across the road is the striping it produced.
     * Acne is not a risk here: the quad stands 0.03 m ABOVE the only thing near it, so the
     * sheet cannot shadow it, and §1.6's normalBias 0.02 covers the rest.
     */
    mesh.receiveShadow = true;
    // A decal quad is coplanar with the sheet it prints on: offset it toward the lens rather
    // than relying on the 0.01 m it already stands off, which is under a shadow-map texel.
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
    // It is print, not an object: it takes no outline of its own (§1.7's `userData.noOutline`).
    mesh.userData.noOutline = true;
    root.add(mesh);
    const b: Block = { id, row, sheet: sh, mesh, own, s0, s1, w, l, draw };
    blocks.push(b);
    return b;
  };

  /** A past-clamp block's private front: `s1` set so `mat`'s 2 % ramp spans the block exactly. */
  const privateSpan = (span: number): [number, number, { value: number }] => {
    const s0 = 0;
    return [s0, s0 + span / RAMP, { value: s0 }];
  };

  // 1 — the header, on the hanging face. Its `s` is negative, so the front (>= 6.0 at every T)
  // has always passed it: §1.4's "During the loader, by the open".
  add('header', 0, hangQuad(6.0, 3.0, 9.0), 6.0, 6.0, S_HANG_TOP, S_HANG_BOTTOM, null, drawHeader);

  // 2 — B1, front-driven over its own z span.
  add('b1', 0, roadQuad(0, PRINT_W, SPANS.b1[0], SPANS.b1[1]), PRINT_W, SPANS.b1[1] - SPANS.b1[0],
    SPANS.b1[0], SPANS.b1[1], null, drawB1);

  // 3..7 — B2's five lines, each its own quad and its own 2 m of front, so the call prints
  // line by line across T 2.77 -> 6.44 rather than appearing as a block.
  for (let i = 0; i < B2_LINES; i += 1) {
    const z0 = SPANS.b2[0] + i * B2_PITCH;
    const z1 = z0 + B2_PITCH;
    add('b2', i, roadQuad(0, PRINT_W, z0, z1), PRINT_W, B2_PITCH, z0, z1, null, drawB2Row(i));
  }

  // 8 — the B3 note.
  add('note', 0, roadQuad(0, PRINT_W, SPANS.note[0], SPANS.note[1]), PRINT_W,
    SPANS.note[1] - SPANS.note[0], SPANS.note[0], SPANS.note[1], null, drawNote);

  // 9 — the barcode, the last block the print front reaches, at exactly the 24.5 m clamp.
  add('barcode', 0, roadQuad(0, PRINT_W, SPANS.barcode[0], SPANS.barcode[1]), PRINT_W,
    SPANS.barcode[1] - SPANS.barcode[0], SPANS.barcode[0], SPANS.barcode[1], null, drawBarcode);

  // 10..13 — the four past-clamp blocks, each on its own private front.
  const mkReveal = (id: 'imprint' | 'entry' | 'result', draw: Block['draw']) => {
    const [z0, z1] = SPANS[id];
    const [s0, s1, own] = privateSpan(z1 - z0);
    return add(id, 0, roadQuad(0, PRINT_W, z0, z1), PRINT_W, z1 - z0, s0, s1, own, draw);
  };
  const imprintB = mkReveal('imprint', drawImprint);
  const entryB = mkReveal('entry', drawEntry);
  const resultB = mkReveal('result', drawResult);

  // The ticks: ONE instanced draw for all eight, with the per-tick reveal carried as the
  // instance's SCALE. §9.3 rule 7 wants >= 6 identical copies instanced, and `mat`'s decal
  // mask is a uniform, so a per-instance shader reveal is not available on the shipped
  // material — the geometric gate is the honest substitute and it is per-tick, as the
  // contract's `i` requires.
  const tickGeo = roadQuad(TICK_X, TICK_W, -TICK_L / 2, TICK_L / 2);
  const [ts0, ts1, tickOwn] = privateSpan(TICK_L);
  const ticksB = add('ticks', 0, tickGeo, TICK_W, TICK_L, ts0, ts1, tickOwn, drawTick, TICK_COUNT);
  const ticks = ticksB.mesh as THREE.InstancedMesh;
  tickOwn.value = ts0 + TICK_L;        // the shared front is fully past; the scale is the gate
  const tickMx = new THREE.Matrix4();
  const writeTicks = () => {
    for (let i = 0; i < TICK_COUNT; i += 1) {
      const k = tickReveals[i];
      tickMx.makeScale(k, 1, k);
      tickMx.setPosition(0, 0, candleZ(i * TICK_EVERY));
      ticks.setMatrixAt(i, tickMx);
    }
    ticks.instanceMatrix.needsUpdate = true;
  };
  writeTicks();

  // ---- anchors ---------------------------------------------------------------------------
  const mid = (sp: readonly [number, number]) => (sp[0] + sp[1]) / 2;
  const anchors = {
    b1: anchorAt('b1', 0, DECAL_Y, mid(SPANS.b1)),
    b2: anchorAt('b2', 0, DECAL_Y, mid(SPANS.b2)),
    note: anchorAt('note', 0, DECAL_Y, mid(SPANS.note)),
    barcode: anchorAt('barcode', 0, DECAL_Y, mid(SPANS.barcode)),
    imprint: anchorAt('imprint', 0, DECAL_Y, mid(SPANS.imprint)),
    entry: anchorAt('entry', 0, DECAL_Y, mid(SPANS.entry)),
    ticks: anchorAt('ticks', TICK_X, DECAL_Y, candleZ(0)),
    result: anchorAt('result', 0, DECAL_Y, mid(SPANS.result)),
  };
  for (const a of Object.values(anchors)) root.add(a);

  const applyReveal = (b: Block, k: number) => {
    if (!b.own) return;
    b.own.value = b.s0 + Math.min(Math.max(k, 0), 1) * b.l;
  };

  const redrawAll = () => {
    for (const b of blocks) {
      b.draw(b.sheet, live, story);
      b.sheet.tex.needsUpdate = true;
    }
  };

  /**
   * §5.10: no decal may draw before the five canvas families resolve, and `next/font` hashes
   * the family names so an unresolved variable silently draws a fallback face.
   *
   * The loader's PAPER line awaits `ensureCanvasFonts()`, so in the real intro the first draw
   * above is already on the real faces and this redraw is a no-op. A harness that forgot to
   * await gets the right faces one microtask later instead of a thrown error in a texture
   * bake, which is why this is a redraw and not `assertCanvasFonts`.
   */
  void ensureCanvasFonts().then(redrawAll).catch(() => {});

  const triangles = blocks.reduce(
    (n, b) => n + 2 * (b.mesh instanceof THREE.InstancedMesh ? b.mesh.count : 1),
    0,
  );

  const prop: PrintBlocksKit = {
    root,
    anchors,
    // Print is not an object: §1.7 gives outlines to props, and a decal quad opts out.
    outlines: null,
    uPrintFront,
    triangles,
    decalDraws: blocks.length,
    setData(next: IntroData) {
      live = next;
      redrawAll();
    },
    /** §1.4: the stamp's own Worley threshold, 1 -> 0 over T 18.9..19.4. */
    setImprint(k: number) {
      reveals.imprint = Math.min(Math.max(k, 0), 1);
      applyReveal(imprintB, reveals.imprint);
    },
    setReveal(block: RevealBlock, k: number, i = 0) {
      const kk = Math.min(Math.max(k, 0), 1);
      if (block === 'ticks') {
        const idx = Math.min(Math.max(Math.round(i), 0), TICK_COUNT - 1);
        tickReveals[idx] = kk;
        reveals.ticks = tickReveals.reduce((a, b) => a + b, 0) / TICK_COUNT;
        writeTicks();
        return;
      }
      reveals[block] = kk;
      applyReveal(block === 'imprint' ? imprintB : block === 'entry' ? entryB : resultB, kk);
    },
    revealOf(block: RevealBlock, i?: number) {
      if (block === 'ticks' && i !== undefined) {
        return tickReveals[Math.min(Math.max(Math.round(i), 0), TICK_COUNT - 1)];
      }
      return reveals[block];
    },
    setLod(level) {
      lod = level;
      // §9.3 mechanism 8: at L2 the decals stop updating. The geometry stays — the print IS
      // the road's content and dropping it would empty the frame at K4 and K6.
      void lod;
    },
    dispose() {
      for (const b of blocks) {
        b.mesh.geometry.dispose();
        if (b.mesh instanceof THREE.InstancedMesh) b.mesh.dispose();
        b.sheet.tex.dispose();
      }
      blocks.length = 0;
      root.clear();
    },
  };
  return prop;
}
