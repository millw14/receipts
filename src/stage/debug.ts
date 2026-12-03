/**
 * src/stage/debug.ts — `window.__rcpt` and `window.__rcptLeak`. Owner `core`.
 *
 * GATED. BUILD-PLAN §1 rule 7: both globals exist only under `?dev`, `?shot` or `?stats` in
 * the QUERY STRING. A plain visit, and a URL with only a hash, installs nothing — which is
 * why `installDebug` is a no-op unless `debugEnabled()` says otherwise and why the
 * production bundle can keep it: nothing reaches the measurement code without a flag.
 *
 * Every acceptance command in BUILD-PLAN §3 goes through this file, so a wrong number here
 * is a wrong number in eleven owners' gates. Three choices are therefore deliberate:
 *
 *   1. `patch()` RENDERS synchronously and then reads the drawing buffer in the same task.
 *      The renderer is not constructed with `preserveDrawingBuffer`, so a read in a later
 *      task comes back cleared; a read right after a synchronous render is defined. That
 *      render CLEARS colour, depth and stencil first and refreshes the shadow map, because
 *      `autoClear` is false and two reads in one task otherwise composite (see `renderNow`).
 *   2. `patch()`'s rects are `core`'s DERIVATION. DESIGN §1.8 names the seven patches and
 *      says each "is a CSS-px rect, read back from the framebuffer at the key named in its
 *      row" — but tabulates no rows and no rects. PATCH_SPECS below is the one definition,
 *      so `mat`, `kitA`, `kitB` and `fig` all measure the same pixels. See REQUESTS.
 *   3. `leak()` counts what `core` can observe without owning anyone else's module:
 *      ScrollTrigger's own static registry, Lenis's `html.lenis` class, the stage canvases
 *      and `loopRunning()`. After `stage.dispose()` all four are 0.
 */
import ScrollTrigger from 'gsap/ScrollTrigger';
import * as THREE from 'three';
import { loopRunning, loopStats, resetLoopStats } from './loop';
import { debugEnabled } from './quality';
import type { StageImpl } from './Stage';
import { peekStage } from './Stage';
// Repointed from './stub/textures' at the C1a merge, per BUILD-PLAN §1 rule 11 and `mat`'s
// own [to-core] REQUESTS line: `mat` accept (6) reads `__rcpt.canvasFont` and was measuring
// the stub, not the shipped module. The stub file is deleted.
import { canvasFont } from './textures/canvasText';
import { keyAt } from './timeline/ladder';
import type {
  AnchorPoint, CameraRig, ChapterId, Director, FpsReport, KeyId, Ladder, LeakReport, Patch,
  PatchName, Probe, RcptDebug, WindowState, World,
} from './types';
import { ANCHOR_ALIASES } from './types';

// ---------------------------------------------------------------------------
// L* — DESIGN §1.8 classifies every pixel by it, so it is the one colour function here.
// ---------------------------------------------------------------------------

/** sRGB byte 0..255 to linear 0..1, the exact piecewise transfer function. */
export function srgbToLinear(b: number): number {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance from LINEAR RGB (Rec. 709). */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** CIE L* from relative luminance, D65, the full piecewise form. */
export function lStar(Y: number): number {
  return Y <= 0.008856 ? 903.2963 * Y : 116 * Math.cbrt(Y) - 16;
}

/** DESIGN §1.8's two thresholds. Ink below 45, paper above 78, the mid-band between. */
export const INK_LSTAR = 45;
export const PAPER_LSTAR = 78;

// ---------------------------------------------------------------------------
// The seven patches.
// ---------------------------------------------------------------------------

export interface PatchSpec {
  /** The anchor the patch is centred on, or `null` for a rect derived from the hole alone. */
  anchor: string | null;
  /** Square side, as a fraction of the hole's SHORTER dimension. */
  side: number;
  /** Centre offset down the screen, in units of `side`. Positive is toward the bottom. */
  dy?: number;
  /** A full-hole-width band instead of a square; `side` is then its height fraction. */
  band?: boolean;
  /** Band centre as a fraction of the hole's height. */
  at?: number;
  note: string;
}

/**
 * `core`'s derivation of DESIGN §1.8's seven rects. Each is in CSS px, clamped to the hole.
 *
 * The sides are chosen so a patch sits INSIDE its subject at the key where its acceptance is
 * measured — except the two figure patches, which deliberately STRADDLE the silhouette edge,
 * because §2.7 row (e) measures "ΔL* >= 22 against whatever is behind it" and that needs both
 * families in one read.
 */
export const PATCH_SPECS: Record<PatchName, PatchSpec> = {
  heroHole: {
    anchor: null, side: 1, note: 'the whole hole — the census of DESIGN §1.8 (ink 35–60 %, paper 25–50 %, mid <= 25 %)',
  },
  roadBand: {
    anchor: null, side: 0.12, band: true, at: 0.62,
    note: 'a full-width band across the road plane under the printer, at 62 % of the hole height',
  },
  printerFace: {
    anchor: ANCHOR_ALIASES.printerSlot, side: 0.10, dy: 1.2,
    note: 'the printer front panel, below the slot. Flat paper: sigmaY ~ 1 (grain 0.25)',
  },
  tapeFace: {
    anchor: 'tape.mid', side: 0.08,
    note: 'flat tape on the ground. sigmaY 3–5 (paper grain 0.5)',
  },
  candleBand: {
    anchor: ANCHOR_ALIASES.c31top, side: 0.14, dy: 0.6,
    note: 'the candle bodies around the first touch. kitB also reads midPct here to prove no gate or board pixels remain',
  },
  audFigure: {
    anchor: ANCHOR_ALIASES.audHead, side: 0.10,
    note: 'straddles the Auditor silhouette edge: both the figure and what is behind it. sigmaY 6–8 (figure grain 1.0)',
  },
  callerFigure: {
    anchor: ANCHOR_ALIASES.callerHead, side: 0.10,
    note: 'straddles the Caller silhouette edge. sigmaY 6–8',
  },
};

interface Rect { x: number; y: number; w: number; h: number }

function rectFor(stage: StageImpl, name: PatchName): Rect | null {
  const hole = stage.hole();
  if (hole.w < 2 || hole.h < 2) return null;
  const spec = PATCH_SPECS[name];

  if (spec.anchor === null && !spec.band) return { ...hole };

  if (spec.band) {
    const h = Math.max(spec.side * hole.h, 2);
    const cy = hole.y + (spec.at ?? 0.5) * hole.h;
    return { x: hole.x, y: Math.round(cy - h / 2), w: hole.w, h: Math.round(h) };
  }

  const p = stage.project(spec.anchor as string);
  if (!p || !p.visible) return null;
  const side = Math.max(spec.side * Math.min(hole.w, hole.h), 4);
  const cx = p.x;
  const cy = p.y + (spec.dy ?? 0) * side;
  return { x: Math.round(cx - side / 2), y: Math.round(cy - side / 2), w: Math.round(side), h: Math.round(side) };
}

function clampToHole(r: Rect, hole: Rect): Rect | null {
  const x0 = Math.max(r.x, hole.x);
  const y0 = Math.max(r.y, hole.y);
  const x1 = Math.min(r.x + r.w, hole.x + hole.w);
  const y1 = Math.min(r.y + r.h, hole.y + hole.h);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * One synchronous render of the active world, so the drawing buffer is defined to read — and
 * defined as THIS frame, not this frame composited over the last one.
 *
 * WHY THE CLEAR IS HERE AND NOT LEFT TO THE WORLD (ERRATA 2026-12-03 18:24). `Stage.ts` sets
 * `renderer.autoClear = false` and keeps its one colour/depth/stencil clear inside
 * `Stage.render`, which this function bypasses. Shipped without it, a second read in the same
 * task drew over the first frame's DEPTH: hide the printer, call `patch()` again, and the
 * ground behind it failed the depth test against the printer that was no longer there, so the
 * printer's pixels survived. Measured on `?world=kitA&key=K0&shot=1` at 1e63358: the census
 * with the printer hidden was byte-identical to the census with it shown (inkPct 79.0232
 * both). Any accept of the form "the frame with X minus the frame without X" was one
 * `patch()` pair away from measuring nothing.
 *
 * WHY THE SHADOW MAP IS RE-RENDERED TOO. `shadowMap.autoUpdate` is false and only
 * `Stage.render` sets `needsUpdate` — when T moves, not when a prop's visibility or pose does.
 * With the clear alone, the same hidden-printer read gave inkPct 78.2762: the printer gone,
 * its cast shadow still on the ground. With the refresh it reads 75.3424, in the same task
 * and in a fresh one alike. A `world.setTime(T)` followed by `patch()` had the same flaw: lit
 * by T's sun, shadowed by the previous one's. A measurement pass can afford one shadow
 * render; a census of a frame that never existed is not affordable. On an unchanged scene the
 * map re-renders to the same texels: the intact K0 census reads 79.0232 before and after.
 *
 * Exported for `debug.test.ts`, which pins the order (shadow refresh and full clear BEFORE the
 * world draws). Without it, commenting both lines out left vitest and tsc green; only an in-page
 * census could see the stale frame come back.
 */
export function renderNow(stage: Pick<StageImpl, 'active' | 'renderer'>): World | null {
  const world = stage.active;
  if (!world) return null;
  const r = stage.renderer;
  r.shadowMap.needsUpdate = true;
  r.clear(true, true, true);
  world.render(r);
  return world;
}

/**
 * A census render of the world AS ITS OWNER BUILT IT: each `[object, visible]` pair of `view` is
 * set to that visibility for the render, `renderNow` draws, `read` reads, and every object is put
 * back exactly as it was — on a throw too.
 *
 * WHY (ERRATA 2026-12-03 20:31). `/dev/stage?figures=1` mounts both figures into ANY world so
 * the human holds can be graded on real posed figures, and the page must keep them out of every
 * census rect: every `patch()` number a kit or `mat` owner already measured stays the number of
 * the world they built, with or without the flag. So the page's view hides the two figures it
 * mounted and shows again any figure the WORLD built and the page superseded (the stub
 * RoadWorld stands its own pair on the same stations). The mounted figures' cast shadows go
 * too, because `renderNow` refreshes the shadow map AFTER the view is applied. That leaves the
 * map holding the census frame, so a stage that can (`StageImpl.requestShadow`) is asked to
 * redraw it: without that, the next ordinary frame shows the figures with no shadows until T
 * moves.
 *
 * Exported for `debug.test.ts`, which pins the order: the view holds while the world draws and
 * is read, is undone after and on a throw, and a shadow redraw is requested only when the view
 * changed something.
 */
export function renderCensus<R>(
  stage: Pick<StageImpl, 'active' | 'renderer'> & { requestShadow?: () => void },
  view: ReadonlyArray<readonly [{ visible: boolean }, boolean]>,
  read: () => R,
): R | null {
  const was = view.map(([o]) => o.visible);
  for (const [o, visible] of view) o.visible = visible;
  try {
    if (!renderNow(stage)) return null;
    return read();
  } finally {
    view.forEach(([o], i) => { o.visible = was[i]; });
    if (view.some(([, visible], i) => visible !== was[i])) stage.requestShadow?.();
  }
}

function readPatch(stage: StageImpl, name: PatchName): Patch | null {
  const hole = stage.hole();
  const raw = rectFor(stage, name);
  if (!raw) return null;
  const r = clampToHole(raw, hole);
  if (!r) return null;

  return renderCensus(stage, wiring.censusView?.() ?? [], () => censusOf(stage, r));
}

/** Read and classify the pixels of `r` from the frame `renderCensus` just drew. */
function censusOf(stage: StageImpl, r: Rect): Patch {
  const gl = stage.renderer.getContext();
  const dpr = stage.renderer.getPixelRatio();
  const px = Math.max(Math.round(r.w * dpr), 1);
  const py = Math.max(Math.round(r.h * dpr), 1);
  const x = Math.round(r.x * dpr);
  // readPixels' origin is the BOTTOM-LEFT of the drawing buffer; CSS px count down from the top.
  const y = Math.round(gl.drawingBufferHeight - (r.y + r.h) * dpr);

  const buf = new Uint8Array(px * py * 4);
  gl.readPixels(x, y, px, py, gl.RGBA, gl.UNSIGNED_BYTE, buf);

  let sr = 0;
  let sg = 0;
  let sb = 0;
  let ink = 0;
  let paper = 0;
  const ls: number[] = [];
  const n = px * py;
  for (let i = 0; i < n; i += 1) {
    const o = i * 4;
    const lr = srgbToLinear(buf[o]);
    const lg = srgbToLinear(buf[o + 1]);
    const lb = srgbToLinear(buf[o + 2]);
    sr += lr; sg += lg; sb += lb;
    const L = lStar(luminance(lr, lg, lb));
    ls.push(L);
    if (L < INK_LSTAR) ink += 1;
    else if (L > PAPER_LSTAR) paper += 1;
  }

  const meanL = ls.reduce((a, b) => a + b, 0) / n;
  const varL = ls.reduce((a, b) => a + (b - meanL) ** 2, 0) / n;
  const inkPct = (ink / n) * 100;
  const paperPct = (paper / n) * 100;

  return {
    mean: [sr / n, sg / n, sb / n],
    sigmaY: Math.sqrt(varL),
    inkPct,
    paperPct,
    // DESIGN §1.8: midPct is DEFINED as the remainder, so the three always sum to 100.
    midPct: 100 - inkPct - paperPct,
  };
}

// ---------------------------------------------------------------------------
// probe() and info()
// ---------------------------------------------------------------------------

/**
 * One anchor as `probe()` reports it: `visible` is false whenever the point projects outside
 * the VIEWPORT, whatever `Stage.project` said (ERRATA 2026-12-03 21:19).
 *
 * `Stage.project`'s own flag is "in front of the camera AND inside the hole rect", and that
 * rect is only as current as the last `setHole`: it starts as the viewport the stage was
 * constructed in and nothing on `/dev/stage` ever sets it again, so after a resize — or with
 * a hole set wider than the screen — a point above the top edge can come back
 * `visible: true`. K1's `printer.hangFace` sits about 16.6° above the axis against an 11.3°
 * half-angle; the ruling is that probe() still reports it, with `visible: false`, and that a
 * K1 consumer hides its leader on that flag. So the flag is clamped here, against the live
 * viewport, and a non-finite projection is never visible. `x` and `y` are passed through
 * unclamped, so a consumer can still see how far off-screen the point is.
 */
export function probeAnchor(p: AnchorPoint | null, vw: number, vh: number): AnchorPoint | null {
  if (!p) return null;
  const onScreen =
    Number.isFinite(p.x) && Number.isFinite(p.y) &&
    p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh;
  return { x: p.x, y: p.y, visible: p.visible && onScreen };
}

/**
 * Every anchor `probe()` reports: the seven aliases (null when the active world does not
 * register one — there is no point to flag) and every name the active world registered, each
 * through `probeAnchor`. Exported for `debug.test.ts`.
 */
export function probeAnchors(
  stage: Pick<StageImpl, 'project' | 'active'> | null,
  vw: number,
  vh: number,
): Record<string, AnchorPoint | null> {
  const anchors: Record<string, AnchorPoint | null> = {};
  for (const alias of Object.keys(ANCHOR_ALIASES)) {
    anchors[alias] = probeAnchor(stage?.project(alias) ?? null, vw, vh);
  }
  if (stage?.active) {
    for (const name of stage.active.anchors.keys()) anchors[name] = probeAnchor(stage.project(name), vw, vh);
  }
  return anchors;
}

/** The CSS-px viewport `probeAnchor` clamps against. */
function viewport(): [number, number] {
  if (typeof window === 'undefined') return [Infinity, Infinity];
  return [window.innerWidth, window.innerHeight];
}

/**
 * The authored window state at `V`, from the ladder's own spans.
 *
 * BETWEEN SPANS THE WINDOW IS WHERE THE LAST SPAN LEFT IT. A feed cut's two spans are
 * `hold → slot` over p 0 – .45 and `slot → dest` over p .55 – 1 (ladder.ts `cutWindow`), so
 * p .45 – .55 is the SHUT GAP, and the state there is `slot`. The first version fell through
 * to the chapter's LAST span's `to` and reported the gap as `dest` — fully open exactly where
 * the hole is most shut (measured under `?dom=director` at 1e63358: V 9.18778, chapter 4c,
 * p 0.469, read `textL`). Before the first span, the state is that span's `from`.
 */
export function windowAt(ladder: Ladder | null, V: number): WindowState {
  if (!ladder) return 'closed';
  const s = ladder.at(V);
  const ch = ladder.chapters.find((c) => c.id === s.chapter);
  if (!ch || ch.window.length === 0) return 'closed';
  let ended: WindowState | null = null;
  for (const span of ch.window) {
    if (V >= span.v0 && V <= span.v1) {
      const len = span.v1 - span.v0;
      const q = len <= 0 ? 1 : (V - span.v0) / len;
      return q < 0.5 ? span.from : span.to;
    }
    if (span.v1 < V) ended = span.to;
  }
  return ended ?? ch.window[0].from;
}

function countStageCanvases(): number {
  if (typeof document === 'undefined') return 0;
  return document.querySelectorAll('canvas[data-rcpt-stage]').length;
}

/** three.js tracks no texture byte counts, so this walks the live materials and ESTIMATES. */
function textureMB(world: World | null): number {
  if (!world) return 0;
  const seen = new Set<THREE.Texture>();
  let bytes = 0;
  const visit = (root: THREE.Object3D) => {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
          const tex = v as THREE.Texture | null;
          if (!tex || !(tex as { isTexture?: boolean }).isTexture || seen.has(tex)) continue;
          seen.add(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          const w = img?.width ?? 0;
          const h = img?.height ?? 0;
          bytes += w * h * 4 * (tex.generateMipmaps ? 4 / 3 : 1);
        }
        const uni = (mat as THREE.ShaderMaterial).uniforms;
        if (uni) {
          for (const u of Object.values(uni)) {
            const tex = u?.value as THREE.Texture | null;
            if (!tex || !(tex as { isTexture?: boolean }).isTexture || seen.has(tex)) continue;
            seen.add(tex);
            const img = tex.image as { width?: number; height?: number } | undefined;
            bytes += (img?.width ?? 0) * (img?.height ?? 0) * 4 * (tex.generateMipmaps ? 4 / 3 : 1);
          }
        }
      }
    });
  };
  visit(world.scene);
  if (world.bgScene) visit(world.bgScene);
  return bytes / (1024 * 1024);
}

function readInfo(stage: StageImpl): Probe['info'] {
  const world = stage.active;
  const info = stage.renderer.info;
  const was = info.autoReset;
  info.autoReset = false;

  let bgCalls = 0;
  if (world?.bgScene) {
    info.reset();
    stage.renderer.render(world.bgScene, world.camera);
    bgCalls = info.render.calls;
  }

  info.reset();
  // A clear is not a draw call, so it moves neither `calls` nor `triangles`; it only keeps
  // the buffer this read leaves behind a real frame rather than a frame drawn over the bg pass.
  stage.renderer.clear(true, true, true);
  if (world) world.render(stage.renderer);
  const calls = info.render.calls;
  const triangles = info.render.triangles;
  info.autoReset = was;

  return {
    canvases: countStageCanvases(),
    triangles,
    calls,
    bgCalls,
    programs: stage.renderer.info.programs?.length ?? 0,
    textures: info.memory.textures,
    textureMB: textureMB(world),
  };
}

// ---------------------------------------------------------------------------
// fps()
// ---------------------------------------------------------------------------

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(Math.max((sorted.length - 1) * q, 0), sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/**
 * Sample `n` browser frames and report the fps distribution plus what the render-on-demand
 * loop actually drew. Only meaningful under `--headed`: a headless swap chain is not paced.
 *
 * `median` and `p5` are FRAME RATES in Hz converted from inter-frame deltas, so p5 is the 5th
 * percentile of the rate — the slow tail, which is the number DESIGN §9.3 gates on.
 */
function sampleFps(n: number): Promise<FpsReport> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      resolve({ median: 0, p5: 0, renderedPerSecond: 0, skippedPct: 0 });
      return;
    }
    const deltas: number[] = [];
    const before = loopStats();
    resetLoopStats();
    let last = performance.now();
    const t0 = last;
    let seen = 0;
    const step = (now: number) => {
      const dt = now - last;
      last = now;
      if (dt > 0) deltas.push(1000 / dt);
      seen += 1;
      if (seen < n) {
        requestAnimationFrame(step);
        return;
      }
      const secs = (now - t0) / 1000;
      const after = loopStats();
      void before;
      const sorted = [...deltas].sort((a, b) => a - b);
      resolve({
        median: quantile(sorted, 0.5),
        p5: quantile(sorted, 0.05),
        renderedPerSecond: secs > 0 ? after.rendered / secs : 0,
        skippedPct: after.skippedPct,
      });
    };
    requestAnimationFrame(step);
  });
}

// ---------------------------------------------------------------------------
// commits() — the React Profiler's counter. `road`'s IntroShell calls noteCommit().
// ---------------------------------------------------------------------------

let commitCount = 0;

/**
 * Called from the `<Profiler onRender>` that wraps the intro. DESIGN §3.6's accept is that
 * scrolling the whole ladder commits a BOUNDED number of times, so the counter is cumulative
 * and never reset by a read.
 */
export function noteCommit(): void {
  commitCount += 1;
}

// ---------------------------------------------------------------------------
// leak()
// ---------------------------------------------------------------------------

export function readLeak(): LeakReport {
  let triggers = 0;
  try {
    triggers = ScrollTrigger.getAll().length;
  } catch {
    triggers = 0;
  }
  const lenis = typeof document === 'undefined'
    ? 0
    : document.querySelectorAll('html.lenis, html.lenis-smooth').length;
  return {
    triggers,
    lenis,
    canvases: countStageCanvases(),
    // The one legitimate ticker in the application is `loop.ts`'s. A second rAF driver shows
    // up in `measureLoop()`, which compares ticker ticks against browser frames.
    tickers: loopRunning() ? 1 : 0,
  };
}

// ---------------------------------------------------------------------------
// install
// ---------------------------------------------------------------------------

export interface DebugWiring {
  ladder?: Ladder | null;
  director?: Director | null;
  rig?: CameraRig | null;
  /**
   * The page's own V, for a page that drives the ladder WITHOUT a Director. `/dev/stage`
   * passes the same `scrollY / innerHeight` its ladder subscriber feeds `ladder.at()`, so
   * `probe().V`, `.T`, `.chapter`, `.key` and `.window` read the state the page is actually
   * driving. A wired Director still wins: its `state.V` is the published frame.
   */
  scrollV?: (() => number) | null;
  /**
   * `[object, visible]` pairs every `patch()` read applies for its render (see `renderCensus`).
   * `/dev/stage`'s `?figures=1` passes its two figure roots as `false` (and any figure of the
   * world's own that it superseded as `true`), so the figures it mounts stay out of every census
   * rect. A function, not a list, so the page can let them in for a positive control.
   */
  censusView?: (() => ReadonlyArray<readonly [THREE.Object3D, boolean]>) | null;
}

declare global {
  var __rcpt: RcptDebug | undefined;
  var __rcptLeak: (() => LeakReport) | undefined;
}

let installed: RcptDebug | null = null;
let wiring: DebugWiring = {};

function buildApi(): RcptDebug {
  const stageOf = (): StageImpl | null => peekStage();

  const api: RcptDebug = {
    get stage() { return stageOf(); },
    get ladder() { return wiring.ladder ?? null; },
    get director() { return wiring.director ?? null; },
    get rig() { return wiring.rig ?? null; },

    info() {
      const s = stageOf();
      if (!s) {
        return { canvases: countStageCanvases(), triangles: 0, calls: 0, bgCalls: 0, programs: 0, textures: 0, textureMB: 0 };
      }
      return readInfo(s);
    },

    fps(n: number) { return sampleFps(Math.max(n, 2)); },

    /** The same viewport-clamped point `probe().anchors[name]` reports, so the two never disagree. */
    project(name: string): AnchorPoint | null {
      return probeAnchor(stageOf()?.project(name) ?? null, ...viewport());
    },

    patch(name: PatchName): Patch | null {
      const s = stageOf();
      return s ? readPatch(s, name) : null;
    },

    probe(): Probe {
      const s = stageOf();
      const ladder = wiring.ladder ?? null;
      // ERRATA 2026-12-03 18:24. This read `wiring.director?.state.V ?? 0`, and `/dev/stage`
      // wires the Director only under `?dom=director` — so on the page every kit owner
      // measures on, V, T, chapter, key and window were pinned at 0 / 0 / H / K0 / hero at
      // every scroll position. The Director path is unchanged; without one, V is the page's.
      const V = wiring.director?.state.V ?? wiring.scrollV?.() ?? 0;
      const state = ladder ? ladder.at(V) : null;
      const chapter: ChapterId = state?.chapter ?? 'H';
      const key: KeyId = ladder ? keyAt(ladder, V) : 'K0';

      // Every anchor the active world registered, not only the seven aliases, each with a
      // viewport-clamped `visible` (ERRATA 2026-12-03 21:19).
      const anchors = probeAnchors(s, ...viewport());

      return {
        V,
        T: state?.T ?? 0,
        chapter,
        key,
        window: windowAt(ladder, V),
        anchors,
        info: api.info(),
      };
    },

    setKey(id: KeyId) {
      wiring.rig?.setKey(id);
      stageOf()?.requestFrame();
    },

    /** The shotkit's still: set the key, draw exactly one frame, change nothing else. */
    still(id: KeyId) {
      wiring.rig?.setKey(id);
      const s = stageOf();
      if (s) renderNow(s);
    },

    commits() { return commitCount; },

    canvasFont(fam: string, wght: number, px: number, style?: string) {
      const f = fam as Parameters<typeof canvasFont>[0];
      return canvasFont(f, wght, px, style === 'italic' ? 'italic' : 'normal');
    },

    leak() { return readLeak(); },
  };
  return api;
}

/**
 * Install the globals, if a flag asks for it. Idempotent: a second call re-wires the same
 * object rather than replacing it, so a reference captured by an `--eval` stays valid.
 */
export function installDebug(w: DebugWiring = {}, search?: string): RcptDebug | null {
  if (typeof window === 'undefined') return null;
  if (!debugEnabled(search)) return null;
  wiring = { ...wiring, ...w };
  installed ??= buildApi();
  window.__rcpt = installed;
  window.__rcptLeak = readLeak;
  return installed;
}

/** Remove both globals. The leak check calls `stage.dispose()` and then `__rcptLeak()`. */
export function uninstallDebug(): void {
  if (typeof window === 'undefined') return;
  delete window.__rcpt;
  delete window.__rcptLeak;
  installed = null;
  wiring = {};
}

/** The installed API, or null. For a dev page that wants it without re-reading the flags. */
export function peekDebug(): RcptDebug | null {
  return installed;
}
