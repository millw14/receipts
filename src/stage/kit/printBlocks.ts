/**
 * src/stage/kit/printBlocks.ts — the print on the tape. Owner `kitA`.
 *
 * DESIGN §1.4, as amended by ERRATA 2026-12-04 01:11, 04:37, 04:38 (b) and 04:41.
 *
 * ONE ATLAS, ONE MATERIAL, ONE DRAW (ERRATA 04:37: "print blocks ≤ 8, 2 once passed"). Until
 * kitA4 this prop was 13 decal quads, each with its own canvas and its own material, and road
 * counted 12 of its main-pass calls here. Every row of §1.4's table is now a quad in ONE
 * `BufferGeometry`, mapped into ONE canvas atlas (`packAtlas`), drawn by ONE InkPaper decal
 * material. The canvases' pixel total went DOWN (13 canvases ≈ 2.56 M px → one atlas, see
 * `ATLAS_W` × the packed height), so DESIGN §9.3 item 5's 14.7 MB line still covers it; the
 * spike's slips set the precedent for an atlas over that item's per-canvas 1024 × 256.
 *
 * THE REVEALS ARE GEOMETRY, NOT A SHADER MASK. `mat`'s decal mask is one uniform per material,
 * so with one material it can no longer tell B1 from the result. Each row's quad is rewritten
 * instead (`rowExtent`), on the CPU, whenever the front or a reveal moves:
 *
 *   - FRONT rows (header-to-barcode, z <= 24.5) are clipped at the print front: the visible part
 *     of a row is `z0 .. min(z1, front)`, UVs clipped with it, so a line comes out of the
 *     printer as the paper feeds — which is what the 2 %-of-span ramp could only approximate.
 *   - THE PAST-CLAMP BLOCKS (imprint, entry, ticks, result) keep `setReveal`. Entry, ticks and
 *     the result line WIPE left to right as k rises; the two stamps (the violet slot imprint
 *     and the green round stamp) appear at k > 0 and DISSOLVE IN through a Worley threshold —
 *     §1.4's "the stamp's own Worley threshold", which the shipped decal path could not do.
 *   - THE 24.5 m CLAMP IS STILL STRUCTURAL: `uPrintFront` is an accessor that clamps on write,
 *     and `tape.uPrintFront` is re-pointed at it, so both props hold ONE object.
 *
 * INK SELECTORS (ERRATA 01:11: "the round stamp in GREEN"; §1.4: the imprint "in world
 * violet"). `mat`'s decal path hard-codes printInk. The atlas is therefore drawn in three PURE
 * channels — red = outcome green, green = world violet, blue = printInk — and the material's
 * fragment is patched in `onBeforeCompile` (`patchPrintInk`) to map the normalised channel mix
 * to the three inks. If `mat` ever rewrites the lines the patch looks for, the patch is skipped,
 * `inkPatched()` reads false, the console says so once, and everything prints in printInk —
 * the pre-kitA4 look, never a magenta one. REQUESTS asks `mat` for a native `decal.inks`.
 *
 * THE HERO RECEIPT (ERRATA 01:11): four lines — `TARGET {tp}`, `ENTRY {entry}` (the example's
 * levels, src/stage/exampleCall.ts), `RESULT +8.00 %` and the round stamp in GREEN. 'ON RECORD',
 * 'FIRST TOUCH' and the venue tail are gone (the DOM cards carry them). Each label/value line is
 * FITTED to the printed column (`fitLine`): label, exactly ONE Martian Mono cell (ERRATA 04:38
 * (b)), value — so the line is PRINT_W wide and TARGET can never meet its digits. `layout()`
 * reports every line's world cap height, extents and gap in cells, which is how the K4 and K6 cap
 * heights are measured.
 */
import * as THREE from 'three';
import { splitDotoNum, dotoWeight, THIN_SPACE, type DotoRun } from '@/design/DotoNum';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { canvasFont, ensureCanvasFonts, filterDecal, PRINT_INK, type CanvasFamily } from '../textures/canvasText';
import { CANDLE_COUNT } from '../story';
import { GREEN } from './candles';
import { PRINT_FRONT_CLAMP, PRINT_FRONT_START, TAPE_W, HANG_Z } from './tape';
import { EXAMPLE_MARK_LINE, isExampleData } from './example';
import type {
  CreatePrintBlocks, IntroData, Mats, PrintBlocksProp, RevealBlock, StoryValues, TapeProp,
} from '../types';

/** §1.4: "Each block is a separate quad at y 0.03" — now one buffer of quads, still at 0.03. */
export const DECAL_Y = 0.03;
/** The hanging face's decals stand the same 0.01 off the sheet, in +Z. */
export const DECAL_HANG_Z = HANG_Z + 0.01;
/** The printable width used by the road blocks: the 8.0 m tape less a 0.4 m margin each side. */
export const PRINT_W = TAPE_W - 0.8;
/** The column's left edge (the reader's left: −X). */
const COL_X0 = -PRINT_W / 2;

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

/**
 * §1.4: the ticks sit at x −3.6, "beside every 5th candle". 40 candles gives eight.
 *
 * x −3.6 is the print margin (`PRINT_W` leaves 0.4 m each side of the 8 m tape), and the label
 * is LEFT-ALIGNED on it, reading inward toward its candle. The quad starts at `TICK_X0`, 0.1 m
 * inside the tape's near edge, so it never prints a paper notch over the ground (kitA3).
 */
export const TICK_X = -3.6;
export const TICK_EVERY = 5;
export const TICK_COUNT = Math.ceil(CANDLE_COUNT / TICK_EVERY);
/** The quad's outer (−X) edge: 0.1 m inside the tape's near edge at x −4.0. */
export const TICK_X0 = -TAPE_W / 2 + 0.1;
/** The quad's width across the tape: x −3.9 .. −1.5, clear of the candle bodies at |x| <= 0.5. */
export const TICK_W = 2.4;
export const TICK_L = 0.9;
/** The label's font size, metres. */
export const TICK_FONT_M = 0.62 * TICK_L;

/**
 * Tick i's label: the time of the candle it stands beside, `candles[5i].t` (§1.4 `{hh:mm}`).
 * §1.4's absent-value rule: a missing candle prints em dashes, never a silently wrong time.
 */
export function tickLabels(st: Pick<StoryValues, 'candles'>): string[] {
  return Array.from({ length: TICK_COUNT }, (_, i) => st.candles[i * TICK_EVERY]?.t ?? '——:——');
}

/** §1.3's candle stations, `z_i = 34 + 1.1·i` (written from DESIGN; see kitA3's note). */
export const CANDLE_Z0 = 34;
export const CANDLE_DZ = 1.1;
export function candleZ(i: number): number { return CANDLE_Z0 + CANDLE_DZ * i; }

/** §1.4: §5.8's absent slot is printed as em dashes, never as a silently wrong 0. */
export const ABSENT_SLOT = '———,———,———';

/**
 * What the stamp's imprint says (the record's text; the canvas draws the slot as Doto runs).
 * ERRATA 2026-12-04 18:15: on the example call's data it is `EXAMPLE · ENTRY MARK`, never the
 * live slot over the example's ENTRY; on live data `SLOT {slot}`, or §5.8's dashes.
 */
export function imprintLine(d: Pick<IntroData, 'slot' | 'solMark' | 'at'>): string {
  if (isExampleData(d)) return EXAMPLE_MARK_LINE;
  return `SLOT ${d.slot > 0 ? d.slot : ABSENT_SLOT}`;
}

// ---------------------------------------------------------------------------
// Inks
// ---------------------------------------------------------------------------

/**
 * The three inks, by the atlas channel that selects them.
 *
 * - `green`: ERRATA 01:11's "round stamp in GREEN (a win, so outcome ink)" — the world's outcome
 *   green, candles' `GREEN.lit`, so the stamp and candle 31 are the same ink. It prints only
 *   from T 31.5, after §1.7's beat-4 colour rule has released green.
 * - `violet`: §1.4's imprint "in world violet" — §1.7's violet stand-in, `--r-violet` `#443493`,
 *   which is also the DOM's `--r-stamp-violet`.
 * - `print`: §5.10's printInk `#201C2C`, the shader's own hard-coded ink.
 */
export const INK_HEX = { green: GREEN.lit, violet: '#443493', print: PRINT_INK } as const;
export type Ink = keyof typeof INK_HEX;
/** The atlas paints each ink as a pure channel; the patched fragment maps it back. */
const SEL: Record<Ink, string> = { green: '#ff0000', violet: '#00ff00', print: '#0000ff' };

/**
 * The four lines of `inkpaper.glsl.ts`'s fragment the ink patch rewrites. Exported so a test
 * pins them against `INKPAPER_FRAG`: if `mat` edits one, the test fails before the world
 * silently falls back to printInk.
 */
export const PRINT_INK_NEEDLES = {
  decl: 'uniform sampler2D uDecalMap;',
  main: 'void main() {',
  cov: 'inkCov = a * fed;',
  ink: 'lit_lin = mix(lit_lin, vec3(0.0144, 0.0116, 0.0252), inkCov);',
  /** The shade law's first line: the cast shadow (and its stipple) is final by here. */
  law: 'float ndl   = dot(N, L);',
} as const;

const PRINT_INK_DECL = `uniform sampler2D uDecalMap;
  uniform vec3 uInkR;
  uniform vec3 uInkG;
  uniform vec3 uInkB;
  uniform vec4 uDisA;
  uniform float uDisAk;
  uniform vec4 uDisB;
  uniform float uDisBk;
  uniform vec4 uLitRect;
  uniform vec3 uGraze;
  uniform vec3 uGrazeBar;
  uniform vec4 uGrazeRect;`;

/**
 * The unshadowed rect (kitA4 polish r2). `uLitRect` is a decal-UV rect (u0, v0, u1, v1) whose
 * texels take no cast shadow, exactly as a mesh with `receiveShadow = false` takes none; outside
 * it the shadow is untouched, and the default rect is empty. It exists for the desk's phone:
 * §1.3's "screen in paper-hi" is a lit screen, and since the polish merged it into the paper
 * mesh (which must receive the Caller's shadow on the pad), at B1 the Caller's shadow shaded the
 * screen to its body's lavender (kitA4v r1: mean sRGB 99,94,138 against 247,245,239 unshadowed).
 * Applied where the law starts, after the stipple, so neither the hard edge nor its dots land.
 */
const PRINT_INK_LAW = `#ifdef PRINT_DECAL
  if ( vDecalUv.x >= uLitRect.x && vDecalUv.x <= uLitRect.z && vDecalUv.y >= uLitRect.y && vDecalUv.y <= uLitRect.w ) shadow = 1.0;
#endif
  float ndl   = dot(N, L);`;

/**
 * The stamp dissolve. `r` is a UV rect (u0, v0, u1, v1); outside it the print is untouched.
 * Inside, coverage follows the shared Worley field (bright at its feature points) through a
 * threshold that falls as k rises, so the stamp arrives as specks that grow and join — §1.4's
 * "the stamp's own Worley threshold". Sampled on WORLD xz at 0.6 tiles per metre (8 cells a
 * tile, so ~0.21 m specks), and before the branch so the derivatives stay defined.
 */
const PRINT_INK_FN = /* glsl */ `
float rcptGraze( float ndv, vec3 g ) {
  return mix( g.z, 1.0, smoothstep( g.x, g.y, ndv ) );
}
float rcptDissolve( vec2 uv, vec4 r, float k, float w ) {
  if ( k >= 0.999 ) return 1.0;
  if ( uv.x < r.x || uv.x > r.z || uv.y < r.y || uv.y > r.w ) return 1.0;
  return smoothstep( 1.0 - k, 1.0 - k + 0.08, w );
}
void main() {`;

const PRINT_INK_COV = `float rcptW = texture2D( uWorleyTex, fract( vWorld.xz * 0.6 ) ).r;
  inkCov = a * fed * rcptDissolve( vDecalUv, uDisA, uDisAk, rcptW ) * rcptDissolve( vDecalUv, uDisB, uDisBk, rcptW );
  float rcptNdv = abs( dot( N, normalize( cameraPosition - vWorld ) ) );
  bool rcptBar = vDecalUv.x >= uGrazeRect.x && vDecalUv.x <= uGrazeRect.z && vDecalUv.y >= uGrazeRect.y && vDecalUv.y <= uGrazeRect.w;
  bool rcptImp = vDecalUv.x >= uDisA.x && vDecalUv.x <= uDisA.z && vDecalUv.y >= uDisA.y && vDecalUv.y <= uDisA.w;
  inkCov *= rcptImp ? 1.0 : rcptGraze( rcptNdv, rcptBar ? uGrazeBar : uGraze );`;

/**
 * The grazing sheen (ERRATA 2026-12-04 22:20 item 5). Thermal paper's top coat is glossy: seen
 * a few degrees off its plane it reflects the sky and the print under it loses contrast
 * (Fresnel). Without it, the tape's BARCODE seen 3–7° off the road drew as hard black hatching:
 * |n·v| 0.054–0.076 at 1440 V 7.45 and V 11.8, 0.103–0.131 at 390 V 10.6 (measured, the
 * camera's ray onto the tape). Those are resolved bars, not aliasing, which is why a full mip
 * chain and 16× anisotropy alone left them (pixel diff, before → after).
 *
 * TWO LAWS, because the angle alone cannot tell the barcode from the words: K2's LONG / TARGET
 * / STOP / HORIZON, the rows a reader reads at V 5.0, lie at |n·v| 0.11–0.19 — the same band as
 * the phone's barcode. So `all` (every row) only takes the extreme streaks under 0.09, and
 * `barcode` (inside its atlas cell, `uGrazeRect`; the one row of solid parallel bars, and the
 * one nobody reads) takes the sheen from 0.25 down. `g` = (|n·v| where the fade is deepest,
 * |n·v| where it ends, the coverage kept at the deepest). Default (0, 1, 1) and an empty rect:
 * 1 everywhere, so only `createPrintBlocksKit` opts in. `rcptGraze` sits with `rcptDissolve`.
 *
 * THE IMPRINT IS EXEMPT (kitA6 polish r1): inside `uDisA` (the stamp's imprint cell, the same rect
 * its dissolve reads) the sheen is 1. The slam's ON RECORD imprint is ERRATA 22:20's K2 payoff,
 * and it sits at |n·v| 0.059 at the K2 holds (V 5.9–6.9), where `all` kept 0.73 of its violet
 * (verifier A/B at 1440 V 7.45: 517 → 148 violet px). A stamp is pressed into the coat, not
 * printed under it, so it does not take the gloss either.
 */
export const PRINT_GRAZE = {
  all: { deep: 0.03, end: 0.09, keep: 0.5 },
  barcode: { deep: 0.05, end: 0.25, keep: 0.4 },
} as const;
export interface GrazeLaw { deep: number; end: number; keep: number }
/** The same law in TypeScript, for vitest: the coverage multiplier at |n·v| `ndv`. */
export function grazeKeep(ndv: number, g: GrazeLaw): number {
  const t = Math.min(1, Math.max(0, (ndv - g.deep) / (g.end - g.deep)));
  return g.keep + (1 - g.keep) * t * t * (3 - 2 * t);
}

const PRINT_INK_MIX = `vec3 rcptSel = texture2D( uDecalMap, vDecalUv ).rgb;
  float rcptSum = rcptSel.r + rcptSel.g + rcptSel.b;
  vec3 rcptInk = rcptSum > 1e-3 ? ( rcptSel.r * uInkR + rcptSel.g * uInkG + rcptSel.b * uInkB ) / rcptSum : uInkB;
  lit_lin = mix( lit_lin, rcptInk, inkCov );`;

/**
 * The fragment with the ink selectors and the stamp dissolve, or `null` if any needle is not
 * found exactly once (then the material keeps `mat`'s shader and prints in printInk).
 */
export function patchPrintInk(frag: string): string | null {
  for (const n of Object.values(PRINT_INK_NEEDLES)) {
    const i = frag.indexOf(n);
    if (i < 0 || frag.indexOf(n, i + 1) >= 0) return null;
  }
  return frag
    .replace(PRINT_INK_NEEDLES.decl, PRINT_INK_DECL)
    .replace(PRINT_INK_NEEDLES.main, PRINT_INK_FN)
    .replace(PRINT_INK_NEEDLES.cov, PRINT_INK_COV)
    .replace(PRINT_INK_NEEDLES.ink, PRINT_INK_MIX)
    .replace(PRINT_INK_NEEDLES.law, PRINT_INK_LAW);
}

let inkPatchState: boolean | null = null;
/** `true` once a print material compiled with the ink patch; `false` if the needles moved. */
export function inkPatched(): boolean | null { return inkPatchState; }

/**
 * The uniforms `applyInkSelectors` adds: three inks, the two stamp-dissolve rects, and the
 * unshadowed rect (`uLitRect`, empty unless the owner sets it; see `PRINT_INK_LAW`).
 */
export interface InkSelectorUniforms {
  uInkR: { value: THREE.Color };
  uInkG: { value: THREE.Color };
  uInkB: { value: THREE.Color };
  uDisA: { value: THREE.Vector4 };
  uDisAk: { value: number };
  uDisB: { value: THREE.Vector4 };
  uDisBk: { value: number };
  uLitRect: { value: THREE.Vector4 };
  /** The grazing sheen on every row, (deep, end, keep); (0, 1, 1) is off. See `PRINT_GRAZE`. */
  uGraze: { value: THREE.Vector3 };
  /** ...and inside `uGrazeRect` (a decal-UV rect, empty by default). */
  uGrazeBar: { value: THREE.Vector3 };
  uGrazeRect: { value: THREE.Vector4 };
}

/** A `uLitRect` no decal UV falls in: u0 > u1. */
export const NO_LIT_RECT: readonly [number, number, number, number] = [2, 2, -1, -1];

/**
 * Give an InkPaper DECAL material three inks, selected per texel by the decal canvas's pure red,
 * green and blue (and the two dissolve rects, inert at k 1). Every material patched here shares
 * one program: the patch is a pure function of `mat`'s source and the cache key is constant.
 */
export function applyInkSelectors(
  mat: THREE.ShaderMaterial,
  inks: { r: THREE.ColorRepresentation; g: THREE.ColorRepresentation; b: THREE.ColorRepresentation },
): InkSelectorUniforms {
  const u: InkSelectorUniforms = {
    uInkR: { value: new THREE.Color(inks.r) },
    uInkG: { value: new THREE.Color(inks.g) },
    uInkB: { value: new THREE.Color(inks.b) },
    uDisA: { value: new THREE.Vector4() },
    uDisAk: { value: 1 },
    uDisB: { value: new THREE.Vector4() },
    uDisBk: { value: 1 },
    uLitRect: { value: new THREE.Vector4(...NO_LIT_RECT) },
    uGraze: { value: new THREE.Vector3(0, 1, 1) },
    uGrazeBar: { value: new THREE.Vector3(0, 1, 1) },
    uGrazeRect: { value: new THREE.Vector4(...NO_LIT_RECT) },
  };
  Object.assign(mat.uniforms, u);
  mat.customProgramCacheKey = () => 'rcpt-print-ink-2';
  mat.onBeforeCompile = (shader) => {
    const next = patchPrintInk(shader.fragmentShader);
    if (next === null) {
      if (inkPatchState !== false && typeof console !== 'undefined') {
        console.warn('[printBlocks] the InkPaper decal lines moved; every ink prints as printInk');
      }
      inkPatchState = false;
      return;
    }
    shader.fragmentShader = next;
    inkPatchState = true;
  };
  return u;
}

/**
 * Re-point a decal material at the caller's OWN texture, so a canvas redraw reaches the GPU.
 *
 * `createInkPaperMaterial` builds its uniforms with `THREE.UniformsUtils.merge`, which CLONES
 * every texture value: the material samples a copy of `decal.map`, and `map.needsUpdate = true`
 * bumps the original's version, not the copy's. The copy is uploaded once, at its first draw,
 * and never again — so every redraw after the first frame was invisible: the pad's handwriting
 * (revealed T 9.4 → 11.4, after the desk's first frame) never appeared on the page, and a live
 * `setData` never reached the tape. Seen by kitA4's polish on the kitA world: the pad's canvas
 * held all three handwritten lines while the rendered pad showed only the rules drawn at build.
 * Filed to `mat` (the clone is in InkPaperMaterial); this is the owner-side fix, idempotent.
 */
export function liveDecal(mat: THREE.ShaderMaterial, tex: THREE.Texture): void {
  const u = mat.uniforms.uDecalMap as { value: THREE.Texture | null } | undefined;
  if (!u || u.value === tex) return;
  const copy = u.value;
  u.value = tex;
  // The copy shares the canvas (`Source`) and was never uploaded: drop it without touching tex.
  if (copy && copy !== tex) copy.dispose();
}

/** A canvas fill that selects ink `k` through `applyInkSelectors`. */
export const INK_SELECT: Readonly<Record<'r' | 'g' | 'b', string>> = { r: '#ff0000', g: '#00ff00', b: '#0000ff' };

// ---------------------------------------------------------------------------
// The atlas
// ---------------------------------------------------------------------------

export const ATLAS_W = 2048;
/** Space between atlas cells, px: one texel survives to mip level 3. */
export const ATLAS_GUTTER = 8;
/** The pixel budget: the 13 canvases this atlas replaced came to 2.56 M px. */
export const ATLAS_MAX_PX = 2_560_000;

export interface AtlasItem { key: string; w: number; h: number }
export interface AtlasRect { x: number; y: number; w: number; h: number }

/**
 * The atlas's columns, left to right; each is a list of shelves, top to bottom; a shelf holds
 * one cell or a few side by side. Written out rather than searched for, because the three
 * widths here are not a packing problem: two columns of full-width rows (7.2 m at 116 px/m)
 * and one of the round stamp over the ticks. `packAtlas` throws if a
 * cell is missing, doubled, or the columns overrun `ATLAS_W`.
 */
export const ATLAS_COLUMNS: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>> = [
  [['header'], ['b1.0'], ['b1.1'], ['perf'], ['b2.0'], ['b2.1'], ['b2.2']],
  [['b2.3'], ['b2.4'], ['barcode'], ['note'], ['imprint'], ['entry'], ['result.0']],
  [['result.1'], ['tick.0'], ['tick.1'], ['tick.2'], ['tick.3'], ['tick.4'], ['tick.5'], ['tick.6'], ['tick.7']],
];

/**
 * Place `items` by `columns`. Pure, so the budget and the no-overlap rule are graded in vitest.
 * Every cell keeps `gutter` px of clear canvas on each side, from its neighbours and the edge.
 */
export function packAtlas(
  items: readonly AtlasItem[],
  columns: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>> = ATLAS_COLUMNS,
  width = ATLAS_W,
  gutter = ATLAS_GUTTER,
): { rects: Record<string, AtlasRect>; height: number } {
  const byKey = new Map(items.map((it) => [it.key, it]));
  const rects: Record<string, AtlasRect> = {};
  let x = 0;
  let height = 0;
  for (const col of columns) {
    let y = 0;
    let colW = 0;
    for (const shelf of col) {
      let sx = x;
      let shelfH = 0;
      for (const key of shelf) {
        const it = byKey.get(key);
        if (!it) throw new Error(`packAtlas: no item '${key}'`);
        if (rects[key]) throw new Error(`packAtlas: '${key}' placed twice`);
        rects[key] = { x: sx + gutter, y: y + gutter, w: it.w, h: it.h };
        sx += it.w + 2 * gutter;
        shelfH = Math.max(shelfH, it.h + 2 * gutter);
      }
      colW = Math.max(colW, sx - x);
      y += shelfH;
    }
    x += colW;
    height = Math.max(height, y);
  }
  if (x > width) throw new Error(`packAtlas: columns are ${x} px, the atlas ${width}`);
  for (const it of items) if (!rects[it.key]) throw new Error(`packAtlas: '${it.key}' has no column`);
  return { rects, height: Math.ceil(height / 16) * 16 };
}

// ---------------------------------------------------------------------------
// The rows: §1.4's table as quads
// ---------------------------------------------------------------------------

type BlockId = 'header' | 'b1' | 'b2' | 'note' | 'barcode' | 'imprint' | 'entry' | 'ticks' | 'result' | 'perf';

/**
 * How a row is gated.
 *  - `always`: the header (printed during the loader).
 *  - `front`: clipped at the print front along z.
 *  - `wipe`: clipped along x by `(k − k0) / (k1 − k0)` of its block's reveal (tick `i` for ticks).
 *  - `stamp`: whole while k > k0, dissolving in over k0 .. k1 (`dissolve` is that fraction).
 */
export type Gate =
  | { kind: 'always' }
  | { kind: 'front' }
  | { kind: 'wipe'; block: RevealBlock; k0: number; k1: number; tick?: number }
  | { kind: 'stamp'; block: RevealBlock; k0: number; k1: number };

export interface RowSpec {
  id: string;
  block: BlockId;
  /** `road` quads lie at y DECAL_Y facing +Y; the `hang` quad stands at z DECAL_HANG_Z facing +Z. */
  face: 'road' | 'hang';
  x0: number;
  x1: number;
  /** Along the tape: z for a road row (a0 nearer the printer), y for the hanging row (a0 low). */
  a0: number;
  a1: number;
  /** Atlas texels per metre. Square texels: the canvas is never stretched. */
  ppm: number;
  /** The atlas cell this row samples; rows that print the same art share one. */
  art: string;
  /**
   * The part of the art cell's width this row prints, as fractions left to right (the whole
   * cell when absent): perf.4's two halves each print their own stretch of the shared rule.
   */
  artU?: readonly [number, number];
  gate: Gate;
}

/**
 * The texel density of every full-width row: 7.2 m at 116 px/m is 835 px, two to a 2048 atlas.
 * The 13 canvases this replaced ran 51 (result) to 128 (B2) px/m.
 */
export const ROW_PPM = 116;

/** The header quad's extent on the hanging face, y metres. */
export const HEADER_Y0 = 4.6;
export const HEADER_Y1 = 9.0;

/** The result's line wipes over the first 55 % of its reveal; the stamp lands over the rest. */
export const RESULT_LINE_K1 = 0.55;

/**
 * The round stamp: centre and radius, world metres. Beside the candle row, not on it, and the
 * RESULT line beyond both: at the K6 aerial the post-target candles (kitB, centres z 69.2–76.9
 * on x 0 ± 0.53) stand up toward the camera and their tops project over the tape out to
 * ground-z ~81.5 on that band. kitA4's first K6 render had the line at z 78–79 and the stamp at
 * (1.2, 81.05) r 1.55: the candles covered RESULT's 'T' and the stamp's lower third. So the
 * stamp moves off the band (x 0.65 .. 3.55) and the line to z 81.9–82.9, past the projection.
 */
export const STAMP_C = { x: 2.1, z: 79.75 } as const;
export const STAMP_R = 1.45;
/**
 * The RESULT line's x-only condense (scene10, POLISH K6): REPIN P5 wants >= 7 CSS px of cap at
 * K6's aerial and the width-fitted line drew 6.58 at 1440, so it sets 8 % narrower on a column
 * 1 / 0.92 as wide, which lifts its size 1 / 0.92 inside the same cell.
 */
export const RESULT_CONDENSE = 0.92;

/** The RESULT line's band along z: the last printed row, 0.75 m short of the tear teeth. */
export const RESULT_LINE_Z: readonly [number, number] = [81.9, 82.9];

/**
 * The printed perforation (ERRATA 04:41's score line), world metres. Sized for the frame the
 * art pass grades it at, the K6 aerial at 1440 × 900, where the tape's print column is ~9.6
 * CSS px per metre (the verifier's `__vis` box of a 7.2 m line: 69 px): the kitA4 rule (0.022 m
 * dashes, 0.07 m rings) came to 0.2 and 0.7 px there and read as a faint hairline, against the
 * art pass's ≥ 1.5 px of stroke and ≥ 3 px rings. So the stroke is 0.17 m and the rings 0.38 m
 * across: 1.6 and 3.6 CSS px at K6. Dash and gap follow the DOM `.perf`'s proportions (a ringed
 * hole in every gap), with NINE rings — one at each column edge — and eight dashes between.
 */
export const PERF = (() => {
  const ringD = 0.38;
  const periods = 8;
  return {
    /** The dash's stroke across the rule. */
    stroke: 0.17,
    /** A ring's outer diameter, and its line. */
    ringD,
    ringW: 0.07,
    /** The clear run each ring sits in. */
    gap: 0.5,
    periods,
    /** The first ring's centre from the column's left edge, and the ring pitch. */
    x0: ringD / 2,
    pitch: (PRINT_W - ringD) / periods,
    /** The rule's ink coverage (the DOM draws it in `--r-rule`, lighter than text) and the hole's. */
    ruleCov: 0.8,
    holeCov: 0.2,
    /** The row's depth along the tape: the ring plus a margin. */
    row: 0.5,
  } as const;
})();

/**
 * perf.4's break across the candle column (kitA4 polish r2), as the half-width of the gap, world
 * x either side of the tape's centre line.
 *
 * perf.4 sits between the last candle's footprint and the stamp, but at the K6 aerial the
 * post-target candles stand 4.7–13.5 m up toward the camera and their silhouette projects over
 * the tape at perf.4's z: x −0.56 … +0.56 at 13230 (1440 × 900) and −0.50 … +0.54 at 15876
 * (1920 × 1080), measured in page off a candles-only silhouette pass. The candles are hatched, so
 * a rule under them shows through the gaps: kitA4's full-width perf.4 put 44 and 48 device px of
 * dash and ring inside that band, its centre ring at exactly x 0 (kitA4v r1). So perf.4 stops at
 * ring 3 and starts again at ring 5: each half ends on a whole ring, the cut midway between the
 * ring's outer edge (±0.6625) and where the next dash would begin (±0.6025), 0.07 m clear of the
 * band. The candles stand over the gap at K6; anywhere else it reads as a rule that stops short
 * of the candle column on both sides, ends punched like the rule's own two ends.
 */
export const PERF4_GAP = -(COL_X0 + PERF.x0 + 3 * PERF.pitch + (PERF.ringD / 2 + PERF.gap / 2) / 2);
/** The candle column's half-width over the tape at perf.4's z, K6, the wider of 1440 and 1920. */
export const K6_CANDLE_BAND_X = 0.56;

/**
 * §1.4's table, row by row. Pure: the world positions every test and `layout()` read.
 *
 * Bands along z leave each line its own ruled row, and the separators (`perf.*`) sit in the
 * gaps between blocks — the DOM card's perforation, printed (ERRATA 04:41's score lines).
 */
export function rowSpecs(): RowSpec[] {
  const L = COL_X0;
  const R = -COL_X0;
  const rows: RowSpec[] = [];
  const road = (id: string, block: BlockId, a0: number, a1: number, ppm: number, gate: Gate, art = id,
    x0 = L, x1 = R): void => {
    rows.push({ id, block, face: 'road', x0, x1, a0, a1, ppm, art, gate });
  };
  // The header on the hanging face: x −3 .. 3, y 4.6 .. 9 — the print's own extent (the 6 × 6 m
  // quad's lower 1.6 m was bare paper). 640 px across, 107 px/m: K5 sees this face at ~75 CSS
  // px/m, so the 42.7 px/m sheet it replaced was magnified 3.5× at dpr 2.
  rows.push({
    id: 'header', block: 'header', face: 'hang', x0: -3, x1: 3, a0: HEADER_Y0, a1: HEADER_Y1, ppm: 640 / 6,
    art: 'header', gate: { kind: 'always' },
  });
  // B1, two lines inside z 4 .. 7, both behind the front's 6.0 hold.
  road('b1.0', 'b1', 4.15, 4.95, ROW_PPM, { kind: 'front' });
  road('b1.1', 'b1', 5.1, 5.9, ROW_PPM, { kind: 'front' });
  const perf = (id: string, zc: number, gate: Gate) => road(id, 'perf', zc - PERF.row / 2, zc + PERF.row / 2,
    ROW_PPM, gate, 'perf');
  perf('perf.1', 6.7, { kind: 'front' });
  // B2, five lines on a 2 m pitch; each band 1.0 m centred in its pitch.
  for (let i = 0; i < B2_LINES; i += 1) {
    const c = SPANS.b2[0] + B2_PITCH * (i + 0.5);
    road(`b2.${i}`, 'b2', c - 0.5, c + 0.5, ROW_PPM, { kind: 'front' });
  }
  road('note', 'note', 17.4, 18.6, ROW_PPM, { kind: 'front' });
  perf('perf.2', 20.1, { kind: 'front' });
  road('barcode', 'barcode', 21.6, 24.45, 88, { kind: 'front' });
  // Past the clamp: the stamp's imprint, the plumb's ENTRY, the candles' ticks, the result.
  road('imprint', 'imprint', 25.2, 26.8, ROW_PPM, { kind: 'stamp', block: 'imprint', k0: 0, k1: 1 });
  perf('perf.3', 27.7, { kind: 'wipe', block: 'entry', k0: 0, k1: 0.5 });
  road('entry', 'entry', 28.3, 29.3, ROW_PPM, { kind: 'wipe', block: 'entry', k0: 0, k1: 1 });
  for (let i = 0; i < TICK_COUNT; i += 1) {
    const zc = candleZ(i * TICK_EVERY);
    road(`tick.${i}`, 'ticks', zc - TICK_L / 2, zc + TICK_L / 2, 90,
      { kind: 'wipe', block: 'ticks', k0: 0, k1: 1, tick: i }, `tick.${i}`, TICK_X0, TICK_X0 + TICK_W);
  }
  // Past candle 39's footprint (z 76.4 .. 77.4) and short of the stamp's cell (78.25), in two
  // halves either side of the candle column (`PERF4_GAP`). The wipe stays ONE wipe across the
  // column: each half's k-range is its own stretch of the 0 .. 0.25 sweep, the gap included.
  {
    const zc = 77.75;
    const K1 = 0.25;
    const f = (x: number) => (x - L) / (R - L);
    road('perf.4a', 'perf', zc - PERF.row / 2, zc + PERF.row / 2, ROW_PPM,
      { kind: 'wipe', block: 'result', k0: 0, k1: K1 * f(-PERF4_GAP) }, 'perf', L, -PERF4_GAP);
    rows[rows.length - 1].artU = [0, f(-PERF4_GAP)];
    road('perf.4b', 'perf', zc - PERF.row / 2, zc + PERF.row / 2, ROW_PPM,
      { kind: 'wipe', block: 'result', k0: K1 * f(PERF4_GAP), k1: K1 }, 'perf', PERF4_GAP, R);
    rows[rows.length - 1].artU = [f(PERF4_GAP), 1];
  }
  road('result.0', 'result', RESULT_LINE_Z[0], RESULT_LINE_Z[1], ROW_PPM,
    { kind: 'wipe', block: 'result', k0: 0, k1: RESULT_LINE_K1 });
  road('result.1', 'result', STAMP_C.z - STAMP_R - 0.05, STAMP_C.z + STAMP_R + 0.05, 100,
    { kind: 'stamp', block: 'result', k0: RESULT_LINE_K1, k1: 1 }, 'result.1',
    STAMP_C.x - STAMP_R - 0.05, STAMP_C.x + STAMP_R + 0.05);
  return rows;
}

/** A row's atlas cell, in px: its world size at its own ppm. Shared art is listed once. */
export function atlasItems(rows: readonly RowSpec[]): AtlasItem[] {
  const seen = new Map<string, AtlasItem>();
  for (const r of rows) {
    if (seen.has(r.art)) continue;
    const span = r.artU ? r.artU[1] - r.artU[0] : 1;
    seen.set(r.art, { key: r.art, w: Math.round(((r.x1 - r.x0) * r.ppm) / span), h: Math.round((r.a1 - r.a0) * r.ppm) });
  }
  return [...seen.values()];
}

export interface GateState {
  front: number;
  reveals: Record<RevealBlock, number>;
  ticks: readonly number[];
}

/**
 * What of a row shows: `along` and `across` are the visible fractions (0 hides the row), and
 * `dissolve` the stamp threshold in 0..1 (1 = solid).
 */
export function rowExtent(row: RowSpec, s: GateState): { along: number; across: number; dissolve: number } {
  const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
  const g = row.gate;
  if (g.kind === 'always') return { along: 1, across: 1, dissolve: 1 };
  if (g.kind === 'front') {
    return { along: clamp01((s.front - row.a0) / (row.a1 - row.a0)), across: 1, dissolve: 1 };
  }
  const k = g.block === 'ticks' && g.kind === 'wipe' && g.tick !== undefined
    ? s.ticks[g.tick] ?? 0
    : s.reveals[g.block];
  if (g.kind === 'wipe') return { along: 1, across: clamp01((k - g.k0) / (g.k1 - g.k0)), dissolve: 1 };
  const on = k > g.k0 + 1e-6;
  return { along: on ? 1 : 0, across: on ? 1 : 0, dissolve: clamp01((k - g.k0) / (g.k1 - g.k0)) };
}

// ---------------------------------------------------------------------------
// Fitting a line to the column
// ---------------------------------------------------------------------------

/** Width of `s` set in `fam` at `wght` and `px`. The canvas measures; a test passes a fake. */
export type Measure = (fam: CanvasFamily, wght: number, px: number, s: string) => number;

/**
 * THE TAPE'S DECIMAL POINT (sceneF polish r1). §7.13 sets `dp` as a square of 0.16 em advancing
 * 1.35 × its side, the DOM's Doto dot. On the stage tape the values are set in Martian Mono's solid
 * strokes (PRINT_VALUE_FACE), and at the K6 aerial a 0.16 em square is under two CSS px: at 1440,
 * by pixel phase, the trilinear minification spread it below the ink threshold and the tape read
 * 'ENTRY 7241' while TARGET and STOP kept their points (the r18 sceneF check, 6h and K6 T 43.3; 1920
 * and T 45.3 kept it). A square under two px can miss every whole pixel; at two it always inks one.
 * The tape's point is DP_SIDE_EM square — Martian Mono's own period is 0.205 × 0.21 em, so it is
 * the face's point, set square — advancing DP_ADVANCE × its side, centred in that advance. At the
 * K6 aerial at 1440 it is >= 2 CSS px on TARGET, STOP and ENTRY (1.44 / 1.44 / 1.58 at 0.16) and
 * wider than a value stem on every line (`printBlocks.test.ts`, from the faces' measured advances).
 * The wider advance costs the fitted lines about 1.8 % of size (RESULT's K6 cap at 1440 measured
 * 7.04 CSS px, REPIN P5's >= 7 kept). The DOM, the OG card and the desk pad keep §7.13's 0.16.
 */
export const DP_SIDE_EM = 0.225;
export const DP_ADVANCE = 1.6;

/** §7.13's run metrics, with the tape's own point (DP_SIDE_EM, DP_ADVANCE); symbols are 0.62 em mono after 0.08 em. */
export function runsWidth(measure: Measure, runs: readonly DotoRun[], px: number): number {
  let w = 0;
  for (const run of runs) {
    if (run.t === 'dp') { w += DP_SIDE_EM * px * DP_ADVANCE; continue; }
    if (run.t === 'mono' || run.t === 'dash') {
      w += 0.08 * px + measure('mono', 500, 0.62 * px, run.s);
      continue;
    }
    w += measureDoto(measure, run.s, px);
  }
  return w;
}

/**
 * The Doto weight of every printed numeral: `dotoWeight` of the size the print is READ at, not
 * of the canvas size. A tape value's cap is 6–8 CSS px on screen at K6 (and a canvas px of
 * ~80), and §5.10's ladder gives 850 below 32 px. At the canvas size's 760 the dot matrix
 * minifies to a pale grey at the aerial; the measured K6 crop at kitA4's first pass read the
 * labels and lost the values.
 */
export const PRINT_DOTO_WEIGHT = dotoWeight(8);

/**
 * THE VALUES PRINT IN THE LABELS' INK (sceneF r18, the orchestrator's "baked stage tape values
 * print in faint value ink"; at M6-m the TARGET value's 8 read as a 9). A Doto figure is a matrix
 * of round dots; on the tape it minifies (6–8 CSS px of cap at the K6 aerial, ~9 at M6 390) to a pale
 * grey of about half a stroke's coverage, so TARGET / STOP / ENTRY read a shade lighter than
 * their labels and the dot-matrix 8 closes into a 9. The run keeps Doto's ADVANCE — every
 * width `runsWidth` measures, every fit and every `layout()` x is unchanged — but its glyphs
 * are set in Martian Mono at the line's own weight, x-condensed into that advance (never
 * widened) and flush right in it: solid strokes, the labels' ink, the column's alignment.
 */
export const PRINT_VALUE_FACE = 'mono' as const;
/** The x scale and offset that set a value glyph run `monoW` wide into Doto's `dotoW` advance. */
export function valueGlyphFit(dotoW: number, monoW: number): { sx: number; dx: number } {
  if (!(dotoW > 0) || !(monoW > 0)) return { sx: 1, dx: 0 };
  const sx = Math.min(1, dotoW / monoW);
  return { sx, dx: dotoW - monoW * sx };
}

/** Doto with §5.8's thin-space groups: the space is 0.28 em, not whatever the fallback face says. */
function measureDoto(measure: Measure, s: string, px: number): number {
  const parts = s.split(THIN_SPACE);
  let w = 0;
  parts.forEach((p, i) => {
    if (i > 0) w += 0.28 * px;
    if (p) w += measure('doto', PRINT_DOTO_WEIGHT, px, p);
  });
  return w;
}

export interface LineSpec {
  label: string;
  /** 500 for a key, 600 for a lone heading (SOL-PERP, LONG). */
  weight: number;
  /** Doto/mono runs, right-aligned; empty for a heading. */
  runs: readonly DotoRun[];
}

export interface LineFit {
  px: number;
  /** One Martian Mono cell at `px` (the face is monospaced). */
  cell: number;
  labelW: number;
  valueW: number;
  /** The space between the label's last glyph and the value's first, px. */
  gap: number;
}

/** The px at which `label · one cell · value` is exactly `width` px. Two passes: Doto's weight steps with size. */
export function fitLine(measure: Measure, line: LineSpec, width: number): number {
  let px = 100;
  for (let pass = 0; pass < 3; pass += 1) {
    const total = measure('mono', line.weight, px, line.label)
      + (line.runs.length ? measure('mono', line.weight, px, '0') + runsWidth(measure, line.runs, px) : 0);
    px = (px * width) / total;
  }
  return px;
}

/** The metrics of `line` set at `px` in a column `width` px wide, value flush right. */
export function lineAt(measure: Measure, line: LineSpec, px: number, width: number): LineFit {
  const labelW = measure('mono', line.weight, px, line.label);
  const valueW = line.runs.length ? runsWidth(measure, line.runs, px) : 0;
  return { px, cell: measure('mono', line.weight, px, '0'), labelW, valueW, gap: width - labelW - valueW };
}

/** A set of lines on ONE size: the largest at which every line keeps at least one cell. */
export function fitShared(measure: Measure, lines: readonly LineSpec[], width: number): number {
  return Math.min(...lines.map((l) => fitLine(measure, l, width)));
}

// ---------------------------------------------------------------------------
// createPrintBlocks
// ---------------------------------------------------------------------------

/** One line's world placement, for `layout()`. Metres; z grows away from the printer. */
export interface LineLayout {
  row: string;
  text: string;
  /** Cap top and baseline along z (road) or y (hang). */
  capTop: number;
  baseline: number;
  /** The ink's x extent. */
  x0: number;
  x1: number;
  /** Font size, metres. */
  em: number;
  /** Space between label and value in Martian Mono cells (NaN for a line with no value). */
  gapCells: number;
  ink: Ink;
}

export interface PrintBlocksKit extends PrintBlocksProp {
  /**
   * The print front, in metres along the tape path. The SAME object the tape holds —
   * `tape.uPrintFront === blocks.uPrintFront` — and IT CLAMPS ON WRITE to `[6.0, 24.5]`.
   * Writing it re-clips the front rows.
   */
  readonly uPrintFront: { value: number };
  /** The current reveal of a past-clamp block, 0..1. `i` selects the tick. */
  revealOf(block: RevealBlock, i?: number): number;
  /** DESIGN §9.3 mechanism 8. The print is the road's content and is never dropped. */
  setLod(level: 0 | 1 | 2): void;
  readonly triangles: number;
  /** The draw calls this prop adds to the main pass: one. */
  readonly decalDraws: number;
  /** Every printed line's world placement, as last drawn (empty before the first draw). */
  layout(): LineLayout[];
  /** The atlas's size in px, for the texture budget. */
  readonly atlasSize: { w: number; h: number };
}

export const createPrintBlocks: CreatePrintBlocks = (m, tape, s, d) => createPrintBlocksKit(m, tape, s, d);

/** A 32-bit FNV-1a, so the barcode is a deterministic function of the memo it stands for. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** `{date} {time} UTC` from `IntroData.at`, which §5.8 types as an ISO 8601 UTC string. */
function stampOf(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '————-——-—— ——:—— UTC';
  const z = new Date(t).toISOString();
  return `${z.slice(0, 10)} ${z.slice(11, 16)} UTC`;
}

export function createPrintBlocksKit(
  m: Mats,
  tape: TapeProp,
  story: StoryValues,
  data: IntroData,
): PrintBlocksKit {
  const root = new THREE.Object3D();
  root.name = 'blocks';

  let live: IntroData = data;

  // ---- the clamped front, shared with the tape (see kitA2's note: ONE object) --------------
  const state: GateState & { reveals: Record<RevealBlock, number>; ticks: number[] } = {
    front: PRINT_FRONT_START,
    reveals: { imprint: 0, entry: 0, ticks: 0, result: 0 },
    ticks: new Array<number>(TICK_COUNT).fill(0),
  };
  let refresh: () => void = () => {};
  const uPrintFront = {
    get value(): number { return state.front; },
    set value(n: number) {
      const v = Number.isFinite(n)
        ? Math.min(Math.max(n, PRINT_FRONT_START), PRINT_FRONT_CLAMP)
        : PRINT_FRONT_START;
      if (v === state.front) return;
      state.front = v;
      refresh();
    },
  };
  Object.defineProperty(tape, 'uPrintFront', {
    value: uPrintFront,
    writable: true,
    enumerable: true,
    configurable: true,
  });

  // ---- the atlas -----------------------------------------------------------------------------
  const rows = rowSpecs();
  const pack = packAtlas(atlasItems(rows));
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = pack.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('printBlocks: no 2d context for the atlas');
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = 'blocks.atlas';
  // The channels are ink SELECTORS, not colour: no sRGB decode, so 1.0 stays 1.0 down the mips.
  tex.colorSpace = THREE.NoColorSpace;
  filterDecal(tex);                     // mips, trilinear, the renderer's max anisotropy (ERRATA 22:20 item 5)
  const H = pack.height;
  const uvRect = (key: string) => {
    const r = pack.rects[key];
    // CanvasTexture flips Y: v 1 is the canvas's first row.
    return { u0: r.x / ATLAS_W, u1: (r.x + r.w) / ATLAS_W, vTop: 1 - r.y / H, vBot: 1 - (r.y + r.h) / H };
  };

  // ---- drawing --------------------------------------------------------------------------------
  const measure: Measure = (fam, wght, px, s) => {
    ctx.font = canvasFont(fam, wght, px);
    return ctx.measureText(s).width;
  };
  const lines: LineLayout[] = [];

  /** Run `fn` in row `id`'s cell, px from the cell's top-left, clipped to the cell. */
  const inCell = (art: string, fn: (w: number, h: number) => void) => {
    const r = pack.rects[art];
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.beginPath();
    ctx.rect(0, 0, r.w, r.h);
    ctx.clip();
    ctx.fillStyle = SEL.print;
    ctx.strokeStyle = SEL.print;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    fn(r.w, r.h);
    ctx.restore();
  };

  const rowById = new Map(rows.map((r) => [r.id, r]));
  /** Record a drawn line in world metres. `y` px are from the cell's top. */
  const record = (rowId: string, text: string, capTopPx: number, basePx: number, x0Px: number, x1Px: number,
    px: number, gapCells: number, ink: Ink) => {
    const r = rowById.get(rowId)!;
    const toA = (p: number) => (r.face === 'hang' ? r.a1 - p / r.ppm : r.a0 + p / r.ppm);
    lines.push({
      row: rowId, text, capTop: toA(capTopPx), baseline: toA(basePx),
      x0: r.x0 + x0Px / r.ppm, x1: r.x0 + x1Px / r.ppm, em: px / r.ppm, gapCells, ink,
    });
  };

  /** Cap height of the mono face and of Doto's figures at `px`, the taller of the two. */
  const capOf = (px: number, weight: number) => {
    ctx.font = canvasFont('mono', weight, px);
    const a = ctx.measureText('H').actualBoundingBoxAscent;
    ctx.font = canvasFont('doto', PRINT_DOTO_WEIGHT, px);
    const b = ctx.measureText('8').actualBoundingBoxAscent;
    return Math.max(a || 0.72 * px, b || 0.72 * px);
  };

  /** Draw runs at `px` from x, baseline y. §5.10/§7.13: no raw Doto `.` or `%` ever reaches the canvas. */
  const drawRuns = (runs: readonly DotoRun[], x0: number, y: number, px: number, weight = 500): number => {
    let x = x0;
    for (const run of runs) {
      if (run.t === 'dp') {
        // Centred in its advance, so it sits as far off the figure after it as off the one before.
        const side = DP_SIDE_EM * px;
        ctx.fillRect(x + (side * (DP_ADVANCE - 1)) / 2, y - side, side, side);
        x += side * DP_ADVANCE;
        continue;
      }
      if (run.t === 'mono' || run.t === 'dash') {
        ctx.font = canvasFont('mono', 500, 0.62 * px);
        x += 0.08 * px;
        ctx.fillText(run.s, x, y);
        x += ctx.measureText(run.s).width;
        continue;
      }
      run.s.split(THIN_SPACE).forEach((part, i) => {
        if (i > 0) x += 0.28 * px;
        if (!part) return;
        ctx.font = canvasFont('doto', PRINT_DOTO_WEIGHT, px);
        const dw = ctx.measureText(part).width;
        ctx.font = canvasFont(PRINT_VALUE_FACE, weight, px);
        const { sx, dx } = valueGlyphFit(dw, ctx.measureText(part).width);
        ctx.save();
        ctx.translate(x + dx, y);
        ctx.scale(sx, 1);
        ctx.fillText(part, 0, 0);
        ctx.restore();
        x += dw;
      });
    }
    return x - x0;
  };

  /** §1.4: "dotted leaders double as lane dashes". */
  const leader = (x0: number, x1: number, y: number, px: number) => {
    const r = Math.max(px * 0.045, 1);
    const pitch = r * 4.5;
    ctx.beginPath();
    for (let x = x0 + r; x <= x1 - r; x += pitch) {
      ctx.moveTo(x + r, y - px * 0.18);
      ctx.arc(x, y - px * 0.18, r, 0, Math.PI * 2);
    }
    ctx.fill();
  };

  /**
   * One label/value line across the whole cell: label flush left, value flush right, the
   * baseline placed so the cap is centred in the cell. Leaders fill a gap of two cells or more.
   * `condense` (<= 1, scene10) sets the line x-only narrower, about the cell's left edge, on a
   * virtual column `w / condense` wide: the cell's edges, the one-cell gap and the vertical size
   * `px` gives are all kept.
   */
  const ruledLine = (rowId: string, line: LineSpec, px: number, ink: Ink = 'print', condense = 1) => {
    const r = rowById.get(rowId)!;
    inCell(r.art, (w, h) => {
      const k = condense > 0 && condense <= 1 ? condense : 1;
      const wv = w / k;
      ctx.save();
      ctx.scale(k, 1);
      ctx.fillStyle = SEL[ink];
      const fit = lineAt(measure, line, px, wv);
      const cap = capOf(px, line.weight);
      const base = (h + cap) / 2;
      ctx.font = canvasFont('mono', line.weight, px);
      ctx.fillText(line.label, 0, base);
      if (line.runs.length) {
        const xv = wv - fit.valueW;
        if (fit.gap >= 2 * fit.cell) leader(fit.labelW + 0.5 * fit.cell, xv - 0.5 * fit.cell, base, px);
        drawRuns(line.runs, xv, base, px, line.weight);
      }
      ctx.restore();
      const x1 = (line.runs.length ? wv : fit.labelW) * k;
      record(rowId, line.label + (line.runs.length ? ` ${line.runs.map((q) => (q.t === 'dp' ? '.' : q.s)).join('')}` : ''),
        base - cap, base, 0, x1, px, line.runs.length ? fit.gap / fit.cell : NaN, ink);
    });
  };

  /** Knock speckle out of the current cell's alpha, so the ink reads as a rubber stamp's. */
  const speckle = (w: number, h: number, seed: number, ppm: number, density = 1) => {
    let s = seed >>> 0;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const n = Math.round(((w * h) / 160) * density);
    const rMax = Math.max(ppm * 0.022, 1.2);
    for (let i = 0; i < n; i += 1) {
      ctx.globalAlpha = 0.35 + rnd() * 0.5;
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 0.5 + rnd() * rMax, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  /** `RECEIPTS` · dashed rule · `TRADE CALL`, at the world positions the 6 × 6 m sheet drew them. */
  const drawHeader = () => inCell('header', (w) => {
    const ppm = w / 6;
    const yPx = (y: number) => (HEADER_Y1 - y) * ppm;
    ctx.textAlign = 'center';
    ctx.font = canvasFont('mono', 600, 0.84 * ppm);
    ctx.fillText('RECEIPTS', w / 2, yPx(7.2));
    ctx.lineWidth = 0.072 * ppm;
    ctx.setLineDash([0.21 * ppm, 0.15 * ppm]);
    ctx.beginPath();
    ctx.moveTo(w * 0.08, yPx(6.3));
    ctx.lineTo(w * 0.92, yPx(6.3));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = canvasFont('mono', 500, 0.605 * ppm);
    ctx.fillText('TRADE CALL', w / 2, yPx(4.92));
  });

  /**
   * A printed perforation: the DOM's `.perf` (a dashed rule with a punched, ringed hole every
   * period, the hole a shade of paper-lo) at world scale — ERRATA 04:41's score line on the tape,
   * sized by `PERF` so it RESOLVES where the art pass grades it (see there).
   */
  const drawPerf = () => inCell('perf', (w, h) => {
    const ppm = w / PRINT_W;
    const y = h / 2;
    const ringR = (PERF.ringD - PERF.ringW) / 2;
    // The dashes, between the rings, butt-capped (the DOM's rule is a square-ended gradient).
    ctx.globalAlpha = PERF.ruleCov;
    ctx.lineWidth = PERF.stroke * ppm;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let k = 0; k < PERF.periods; k += 1) {
      const xa = (PERF.x0 + k * PERF.pitch + PERF.gap / 2) * ppm;
      const xb = (PERF.x0 + (k + 1) * PERF.pitch - PERF.gap / 2) * ppm;
      ctx.moveTo(xa, y);
      ctx.lineTo(xb, y);
    }
    ctx.stroke();
    // The holes: a paper-lo disc ringed in ink, one on every period boundary, both ends included.
    for (let k = 0; k <= PERF.periods; k += 1) {
      const x = (PERF.x0 + k * PERF.pitch) * ppm;
      ctx.globalAlpha = PERF.holeCov;
      ctx.beginPath();
      ctx.arc(x, y, ringR * ppm, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = PERF.ringW * ppm;
      ctx.beginPath();
      ctx.arc(x, y, ringR * ppm, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });

  const drawB1 = (dd: IntroData) => {
    // CALLER and its key on one ruled line (one cell apart at the fitted size); the date line
    // on the same size beneath it. The size is the larger that fits both lines in the column.
    const key = '8xQm…3fRa';
    const when = stampOf(dd.at);
    const w = pack.rects['b1.0'].w;
    const px = Math.min(
      (w / (measure('mono', 600, 100, 'CALLER0') + measure('mono', 500, 100, key))) * 100,
      (w / measure('mono', 500, 100, when)) * 100,
    );
    inCell('b1.0', (cw, ch) => {
      const cap = capOf(px, 600);
      const base = (ch + cap) / 2;
      ctx.font = canvasFont('mono', 600, px);
      ctx.fillText('CALLER', 0, base);
      const lw = ctx.measureText('CALLER').width;
      ctx.font = canvasFont('mono', 500, px);
      const kw = ctx.measureText(key).width;
      ctx.fillText(key, cw - kw, base);
      record('b1.0', `CALLER ${key}`, base - cap, base, 0, cw, px, (cw - lw - kw) / measure('mono', 500, px, '0'), 'print');
    });
    inCell('b1.1', (_cw, ch) => {
      const cap = capOf(px, 500);
      const base = (ch + cap) / 2;
      ctx.font = canvasFont('mono', 500, px);
      ctx.fillText(when, 0, base);
      record('b1.1', when, base - cap, base, 0, ctx.measureText(when).width, px, NaN, 'print');
    });
  };

  /** B2's five lines on one size, fitted so the widest keeps exactly one cell. */
  const b2Lines = (st: StoryValues): LineSpec[] => [
    { label: 'SOL-PERP', weight: 600, runs: [] },
    { label: 'LONG', weight: 600, runs: [] },
    { label: 'TARGET', weight: 500, runs: splitDotoNum(st.tp, { frac: 2 }) },
    { label: 'STOP', weight: 500, runs: splitDotoNum(st.sl, { frac: 2 }) },
    { label: 'HORIZON', weight: 500, runs: [{ t: 'mono', s: '24H' }] },
  ];

  const drawB2 = (st: StoryValues) => {
    const ls = b2Lines(st);
    const w = pack.rects['b2.0'].w;
    // Only the label/value lines set the size; a lone heading is narrower by construction.
    const px = fitShared(measure, ls.filter((l) => l.runs.length > 0), w);
    ls.forEach((l, i) => ruledLine(`b2.${i}`, l, px));
  };

  const drawNote = () => inCell('note', (w, h) => {
    const ppm = w / PRINT_W;
    const px = 0.95 * ppm;
    // §1.4: italic. Newsreader is the only canvas family with one, and the style slot comes first.
    ctx.font = canvasFont('news', 400, px, 'italic');
    const s = '“breakout retest”';
    const base = h * 0.72;
    ctx.fillText(s, 0, base);
    record('note', s, base - 0.7 * px, base, 0, ctx.measureText(s).width, px, NaN, 'print');
  });

  const drawBarcode = (dd: IntroData, st: StoryValues) => inCell('barcode', (w, h) => {
    // §2.6's memo is what the signature carries; the bars stand for its hash.
    const memo = `RCPT1 {"m":"SOL","d":"long","tp":${st.tp},"sl":${st.sl},"h":86400,"n":"breakout retest"}|${dd.slot}`;
    let hh = hash32(memo);
    const y0 = Math.round(h * 0.04);
    const y1 = Math.round(h * 0.74);
    const unit = Math.max(w / 180, 1);
    let x = 0;
    let bar = true;
    const guard = [2, 1, 1, 4, 1, 2];
    const emit = (mods: number, ink: boolean) => {
      const bw = mods * unit;
      if (ink && x + bw <= w) ctx.fillRect(Math.round(x), y0, Math.max(Math.round(bw), 1), y1 - y0);
      x += bw;
    };
    guard.forEach((mods, i) => emit(mods, i % 2 === 0));
    while (x < w - 10 * unit) {
      const mods = 1 + (hh & 3);
      hh = Math.imul(hh, 0x01000193) >>> 0;
      emit(mods, bar);
      bar = !bar;
    }
    guard.forEach((mods, i) => emit(mods, i % 2 === 0));
    const px = h * 0.13;
    ctx.font = canvasFont('mono', 500, px);
    ctx.fillText(memo.slice(0, 18).toUpperCase(), 0, h * 0.95);
  });

  /**
   * The stamp's imprint, in world violet: `SLOT {slot}` in a speckled double-rule frame, a
   * degree off square because a hand stamped it. 'ON RECORD' is dropped (ERRATA 01:11).
   *
   * ON THE EXAMPLE CALL'S DATA (ERRATA 2026-12-04 18:15) the stamp prints `EXAMPLE · ENTRY MARK`
   * instead: this is the tape line that pairs with the board's second row, and the ENTRY it sits
   * above is the example's entry (exampleCall.ts), which must never stand under a live slot. One
   * line, centred in the same frame, in the same face and weight as the SLOT label.
   */
  const drawImprint = (dd: IntroData) => inCell('imprint', (w, h) => {
    const ppm = w / PRINT_W;
    ctx.fillStyle = SEL.violet;
    ctx.strokeStyle = SEL.violet;
    ctx.translate(w / 2, h / 2);
    ctx.rotate((-0.8 * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);
    const rr = (inset: number, lw: number, rad: number) => {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, rad);
      ctx.stroke();
    };
    rr(0.12 * ppm, 0.11 * ppm, 0.06 * ppm);
    rr(0.29 * ppm, 0.045 * ppm, 0.03 * ppm);
    const pad = 0.55 * ppm;
    const inner = w - 2 * pad;
    if (isExampleData(dd)) {
      const s = imprintLine(dd);
      const px = Math.min((inner / measure('mono', 600, 100, s)) * 100, 0.95 * ppm);
      const cap = capOf(px, 600);
      const base = (h + cap) / 2;
      const tw = measure('mono', 600, px, s);
      const x0 = pad + (inner - tw) / 2;
      ctx.font = canvasFont('mono', 600, px);
      ctx.fillText(s, x0, base);
      record('imprint', s, base - cap, base, x0, x0 + tw, px, NaN, 'violet');
    } else {
      const runs: DotoRun[] = dd.slot > 0
        ? splitDotoNum(dd.slot, { group: true, frac: 0, sep: THIN_SPACE })
        : [{ t: 'dash', s: ABSENT_SLOT }];
      const line: LineSpec = { label: 'SLOT', weight: 600, runs };
      const px = Math.min(fitLine(measure, line, inner), 0.95 * ppm);
      const fit = lineAt(measure, line, px, inner);
      const cap = capOf(px, 600);
      const base = (h + cap) / 2;
      ctx.font = canvasFont('mono', 600, px);
      ctx.fillText('SLOT', pad, base);
      drawRuns(runs, pad + inner - fit.valueW, base, px, 600);
      record('imprint', imprintLine(dd), base - cap, base, pad, pad + inner,
        px, fit.gap / fit.cell, 'violet');
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const r = pack.rects.imprint;
    ctx.translate(r.x, r.y);
    speckle(w, h, 0x4f1d, ppm, 0.7);
  });

  const entryLine = (st: StoryValues): LineSpec => ({
    label: 'ENTRY', weight: 500, runs: splitDotoNum(st.entry, { frac: 2 }),
  });
  const resultLine = (st: StoryValues): LineSpec => ({
    label: 'RESULT', weight: 500, runs: splitDotoNum(st.ret, { pct: true, unit: '%', sign: 'always' }),
  });

  /** Tick i: `candles[5i].t`, a mono time (no clock grammar in Doto), on the margin. */
  const drawTicks = (st: StoryValues) => {
    tickLabels(st).forEach((t, i) => inCell(`tick.${i}`, (w, h) => {
      const ppm = w / TICK_W;
      const x0 = (TICK_X - TICK_X0) * ppm;
      const room = (TICK_W - (TICK_X - TICK_X0) - 0.2) * ppm;
      let px = TICK_FONT_M * ppm;
      const wide = measure('mono', 500, px, t);
      if (wide > room) px = (px * room) / wide;
      const cap = capOf(px, 500);
      const base = (h + cap) / 2;
      ctx.font = canvasFont('mono', 500, px);
      ctx.fillText(t, x0, base);
      record(`tick.${i}`, t, base - cap, base, x0, x0 + ctx.measureText(t).width, px, NaN, 'print');
    }));
  };

  /**
   * §4's round stamp, in outcome GREEN (ERRATA 01:11): a double ring, `TARGET` over `HIT` in the
   * stencil face, speckled, at −8° — DESIGN §7.12's default stamp angle.
   */
  const drawStamp = () => inCell('result.1', (w, h) => {
    const ppm = w / (2 * STAMP_R + 0.1);
    const cx = w / 2;
    const cy = h / 2;
    ctx.fillStyle = SEL.green;
    ctx.strokeStyle = SEL.green;
    ctx.translate(cx, cy);
    ctx.rotate((-8 * Math.PI) / 180);
    const R = STAMP_R * ppm;
    ctx.lineWidth = 0.16 * ppm;
    ctx.beginPath();
    ctx.arc(0, 0, R - 0.08 * ppm, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 0.06 * ppm;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.83, 0, Math.PI * 2);
    ctx.stroke();
    // The two words share one size: the larger of the two fits the inner ring's chord.
    const chord = 2 * Math.sqrt((R * 0.84) ** 2 - (0.42 * R) ** 2) * 0.9;
    const px = Math.min(chord / (measure('stencil', 800, 100, 'TARGET') / 100), 0.62 * R);
    ctx.textAlign = 'center';
    ctx.font = canvasFont('stencil', 800, px);
    const cap = ctx.measureText('T').actualBoundingBoxAscent || 0.7 * px;
    ctx.fillText('TARGET', 0, -0.08 * R);
    ctx.fillText('HIT', 0, -0.08 * R + cap + 0.2 * R);
    // A rule between the words, and two stars on the ring's waist.
    ctx.lineWidth = 0.03 * ppm;
    ctx.beginPath();
    ctx.moveTo(-0.45 * R, -0.08 * R + 0.1 * R);
    ctx.lineTo(0.45 * R, -0.08 * R + 0.1 * R);
    ctx.stroke();
    for (const sx of [-0.62, 0.62]) {
      ctx.beginPath();
      ctx.arc(sx * R, -0.08 * R + 0.1 * R, 0.05 * ppm, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    record('result.1', 'TARGET HIT', cy - 0.08 * R - cap, cy - 0.08 * R, cx - chord / 2, cx + chord / 2, px, NaN, 'green');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const r = pack.rects['result.1'];
    ctx.translate(r.x, r.y);
    // Round the cell's corners out, then speckle what is left.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    speckle(w, h, 0x2f7f, ppm, 0.6);
  });

  const redraw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    lines.length = 0;
    drawHeader();
    drawPerf();
    drawB1(live);
    drawB2(story);
    drawNote();
    drawBarcode(live, story);
    drawImprint(live);
    // ENTRY and RESULT: each its own block, each fitted to the column with exactly one cell.
    {
      const w = pack.rects.entry.w;
      ruledLine('entry', entryLine(story), fitLine(measure, entryLine(story), w));
      // POLISH K6 (scene10): RESULT is the payoff's line and the longest fitted one (label, one
      // cell, a signed percent), so at K6's aerial it was the smallest: 6.58 CSS px of cap at
      // 1440 (repinS P5) against REPIN P5's >= 7. It is set RESULT_CONDENSE narrower, x only,
      // on a column 1 / RESULT_CONDENSE as wide — cap +8.7 %, the same edges and one-cell gap.
      const wr = pack.rects['result.0'].w;
      ruledLine('result.0', resultLine(story), fitLine(measure, resultLine(story), wr / RESULT_CONDENSE), 'print', RESULT_CONDENSE);
    }
    drawTicks(story);
    drawStamp();
    tex.needsUpdate = true;
  };
  redraw();

  // ---- the material -------------------------------------------------------------------------
  const mat = m.make({
    lit: 0xf3f0e8,
    bite: BITE.paper,
    grain: GRAIN.paper,
    // The mask is the geometry now: a private front of 1 over s 0..1 reads fed = 1 everywhere.
    decal: { map: tex, printFront: { value: 1 }, s0: 0, s1: 1 },
    // The header is on the hanging face and must glow with the sheet (kitA2); on the road (+Y,
    // lit at every T) `back` is 0 and the glow is inert, so one material serves both faces.
    glow: true,
  });
  liveDecal(mat, tex);
  const inkU = applyInkSelectors(mat, { r: INK_HEX.green, g: INK_HEX.violet, b: INK_HEX.print });
  // ERRATA 22:20 item 5: the grazing sheen, gentle on every row and early on the barcode.
  inkU.uGraze.value.set(PRINT_GRAZE.all.deep, PRINT_GRAZE.all.end, PRINT_GRAZE.all.keep);
  inkU.uGrazeBar.value.set(PRINT_GRAZE.barcode.deep, PRINT_GRAZE.barcode.end, PRINT_GRAZE.barcode.keep);
  {
    const q = uvRect('barcode');
    inkU.uGrazeRect.value.set(q.u0, q.vBot, q.u1, q.vTop);
  }
  for (const [key, u] of [['imprint', inkU.uDisA], ['result.1', inkU.uDisB]] as const) {
    const q = uvRect(key);
    u.value.set(q.u0, q.vBot, q.u1, q.vTop);
  }
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  // Print writes no depth and draws after the renderOrder-0 opaques (the tape, every prop), so
  // a bare-paper texel never punches the tape's near-edge outline; its depth TEST stands, so a
  // candle or a figure in front of the print still hides it. Outlines are at renderOrder 1.
  mat.depthWrite = false;

  // ---- the geometry -------------------------------------------------------------------------
  const n = rows.length;
  const pos = new Float32Array(n * 12);
  const uv = new Float32Array(n * 8);
  const nrm = new Float32Array(n * 12);
  const idx: number[] = [];
  rows.forEach((r, i) => {
    const nv = r.face === 'hang' ? [0, 0, 1] : [0, 1, 0];
    for (let k = 0; k < 4; k += 1) nrm.set(nv, i * 12 + k * 3);
    const o = i * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(idx);

  const write = (r: RowSpec, i: number, along: number, across: number) => {
    const cell = uvRect(r.art);
    const [f0, f1] = r.artU ?? [0, 1];
    const q = { ...cell, u0: cell.u0 + f0 * (cell.u1 - cell.u0), u1: cell.u0 + f1 * (cell.u1 - cell.u0) };
    const p = i * 12;
    const t = i * 8;
    if (along <= 0 || across <= 0) {
      pos.fill(0, p, p + 12);
      const [x, y, z] = r.face === 'hang' ? [r.x0, r.a0, DECAL_HANG_Z] : [r.x0, DECAL_Y, r.a0];
      for (let k = 0; k < 4; k += 1) pos.set([x, y, z], p + k * 3);
      uv.fill(0, t, t + 8);
      return;
    }
    const x1 = r.x0 + across * (r.x1 - r.x0);
    const u1 = q.u0 + across * (q.u1 - q.u0);
    if (r.face === 'hang') {
      // Upright, facing +Z: the canvas's top is the quad's top (y a1).
      pos.set([r.x0, r.a0, DECAL_HANG_Z, x1, r.a0, DECAL_HANG_Z, x1, r.a1, DECAL_HANG_Z, r.x0, r.a1, DECAL_HANG_Z], p);
      uv.set([q.u0, q.vBot, u1, q.vBot, u1, q.vTop, q.u0, q.vTop], t);
      return;
    }
    // Flat, facing +Y, read from +Z: the canvas's top row is the printer side (z a0), its left
    // is −X. The visible part runs a0 .. a0 + along·(a1 − a0) and x0 .. x0 + across·(x1 − x0).
    const za = r.a0 + along * (r.a1 - r.a0);
    const va = q.vTop - along * (q.vTop - q.vBot);
    pos.set([r.x0, DECAL_Y, za, x1, DECAL_Y, za, x1, DECAL_Y, r.a0, r.x0, DECAL_Y, r.a0], p);
    uv.set([q.u0, va, u1, va, u1, q.vTop, q.u0, q.vTop], t);
  };

  const dis = { imprint: 1, stamp: 1 };
  refresh = () => {
    rows.forEach((r, i) => {
      const e = rowExtent(r, state);
      write(r, i, e.along, e.across);
      if (r.id === 'imprint') dis.imprint = e.dissolve;
      if (r.id === 'result.1') dis.stamp = e.dissolve;
    });
    inkU.uDisAk.value = dis.imprint;
    inkU.uDisBk.value = dis.stamp;
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  };
  // Bound the FULL layout once; a reveal only shrinks quads inside it.
  rows.forEach((r, i) => write(r, i, 1, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  refresh();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'blocks.print';
  // A 0.03 m decal casting its own shadow would only double the sheet's.
  mesh.castShadow = false;
  // It RECEIVES, as the sheet it is a patch of does (kitA2: otherwise the printer's shadow
  // falls on the tape and not on the print, and every block floats as a bright band).
  mesh.receiveShadow = true;
  mesh.renderOrder = 0.5;
  // Print is not an object: it takes no outline of its own (§1.7's `userData.noOutline`).
  mesh.userData.noOutline = true;
  root.add(mesh);

  // ---- anchors --------------------------------------------------------------------------------
  const anchorAt = (name: string, x: number, y: number, z: number) => {
    const o = new THREE.Object3D();
    o.name = `blocks.${name}`;
    o.position.set(x, y, z);
    return o;
  };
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

  /**
   * §5.10: no decal may draw before the five canvas families resolve. The loader's PAPER line
   * awaits `ensureCanvasFonts()`, so in the real intro the first draw is already on the real
   * faces and this is a no-op; a harness that forgot to await gets them a microtask later.
   */
  void ensureCanvasFonts().then(redraw).catch(() => {});

  const clamp01 = (k: number) => Math.min(Math.max(Number.isFinite(k) ? k : 0, 0), 1);

  const prop: PrintBlocksKit = {
    root,
    anchors,
    outlines: null,
    uPrintFront,
    triangles: idx.length / 3,
    decalDraws: 1,
    atlasSize: { w: ATLAS_W, h: pack.height },
    layout: () => lines.map((l) => ({ ...l })),
    setData(next: IntroData) {
      live = next;
      redraw();
    },
    /**
     * DEPRECATED (ERRATA 04:38 (b)): the stamp's threshold, 1 → 0, is the imprint's reveal
     * run backwards. It forwards to `setReveal('imprint', 1 − k)`, so the two writers in
     * `chapters.ts` agree instead of fighting over one field.
     */
    setImprint(k: number) {
      prop.setReveal('imprint', 1 - clamp01(k));
    },
    setReveal(block: RevealBlock, k: number, i = 0) {
      const kk = clamp01(k);
      if (block === 'ticks') {
        const ix = Math.min(Math.max(Math.round(i), 0), TICK_COUNT - 1);
        if (state.ticks[ix] === kk) return;
        state.ticks[ix] = kk;
        state.reveals.ticks = state.ticks.reduce((a, b) => a + b, 0) / TICK_COUNT;
      } else {
        if (state.reveals[block] === kk) return;
        state.reveals[block] = kk;
      }
      refresh();
    },
    revealOf(block: RevealBlock, i?: number) {
      if (block === 'ticks' && i !== undefined) {
        return state.ticks[Math.min(Math.max(Math.round(i), 0), TICK_COUNT - 1)];
      }
      return state.reveals[block];
    },
    setLod() {
      // §9.3 mechanism 8 stops decal updates at L2; one 27-quad buffer costs nothing to keep
      // current, and the print IS the road's content at K4 and K6.
    },
    dispose() {
      geo.dispose();
      tex.dispose();
      mat.dispose();
      root.clear();
    },
  };
  return prop;
}
