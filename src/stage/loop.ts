/**
 * src/stage/loop.ts — THE ONE rAF IN THE APPLICATION. Owner `core`.
 *
 * `gsap.ticker` owns the clock with `lagSmoothing(0)`; nothing else in the document may call
 * `gsap.ticker.add`, `requestAnimationFrame` or `ScrollTrigger.create` inside the ladder's
 * range (DESIGN §3.6; the three carbon plies and the footer are the one documented exception
 * and sit after the ladder).
 *
 * The shape is the one measured in prep/pipeline-probe.md, not re-derived here:
 *
 *     const lenis = new Lenis({ autoRaf: false })   // Lenis does NOT own a loop
 *     lenis.on('scroll', ScrollTrigger.update)
 *     gsap.ticker.add((time) => { lenis.raf(time * 1000); renderer.render(scene, camera) })
 *
 * `gsap.ticker` time is in SECONDS and `lenis.raf` wants MILLISECONDS. Getting it wrong gives
 * scroll that is frozen or ~1000x too fast, with no error. The probe measured
 * `frames === rafCount` at 207/207, 346/346 and 486/486, so a frame counter and a rAF counter
 * that drift apart is the signature of a second loop.
 *
 * Every subscriber rides `bus 'raf'` at its `BUS_PRIORITY` (DESIGN §3.6, lower runs first):
 * lenis -1, ladder 0, Director 1, world.update 3, render 100. Lenis runs FIRST so `V` is
 * derived from its already-advanced smoothed scroll; the v1.0 order put the world one frame
 * (16.7 ms) behind the DOM.
 */
import { gsap } from 'gsap';
import type { Bus } from './types';

/** DESIGN §3.6: `dt` is seconds clamped to 1/60, `norm` is `dt / (1/60)`. */
export const FRAME = 1 / 60;

/** DESIGN §9.3 mechanism 1 — the five render-on-demand thresholds, and the forced-frame period. */
export const SKIP = {
  /** |ΔT| in path seconds below which the world is considered still. */
  dT: 0.0005,
  /** Pointer travel in CSS px below which parallax has nothing to do. */
  pointerPx: 0.5,
  /** |v| above which a spring is still moving. Reported by `world.update()`. */
  springV: 0.002,
  /** One frame is forced every 11th skip, which floors a dead-still page at 60/11 = 5.45 fps. */
  forceEvery: 11,
} as const;

/** What the loop needs from the rest of the stage to decide whether a frame may be skipped. */
export interface LoopWiring {
  /** Lenis, constructed `autoRaf: false`. Fed `ticker-seconds × 1000`. */
  lenis: { raf(time: number): void } | null;
  /** Current path time T, read after the ladder has run. Drives the |ΔT| test. */
  getT: () => number;
  /** Live pointer in CSS px, for the 0.5 px test. */
  getPointer: () => { x: number; y: number };
  /** True when a spring, a drift step or a DOM-driven uniform wants this frame drawn. */
  isDirty: () => boolean;
  /** Called once a frame has been drawn, so the dirty flag is one-shot. */
  clearDirty: () => void;
  /** The draw itself. Not called on a skipped frame. */
  render: () => void;
  /** False while `stage:covered` is set; the loop keeps ticking but never draws. */
  enabled: () => boolean;
}

const IDLE: LoopWiring = {
  lenis: null,
  getT: () => 0,
  getPointer: () => ({ x: 0, y: 0 }),
  isDirty: () => true,
  clearDirty: () => {},
  render: () => {},
  enabled: () => true,
};

let wiring: LoopWiring = { ...IDLE };
let tick: ((time: number, deltaMs: number) => void) | null = null;
let activeBus: Bus | null = null;

let frame = 0;
let rafCount = 0;
let skipRun = 0;
let lastT = Number.NaN;
let lastPx = 0;
let lastPy = 0;
let renderedFrames = 0;
let skippedFrames = 0;

/** Wire the loop's inputs. Safe before or after `startLoop`; merges over what is already set. */
export function configureLoop(cfg: Partial<LoopWiring>): void {
  wiring = { ...wiring, ...cfg };
}

/**
 * Start the one rAF. Idempotent: a second call with the same bus is a no-op, which is what
 * makes it StrictMode- and HMR-safe (BUILD-PLAN §1 rule 8).
 */
export function startLoop(bus: Bus, cfg?: Partial<LoopWiring>): void {
  if (cfg) configureLoop(cfg);
  if (tick && activeBus === bus) return;
  if (tick) stopLoop();

  activeBus = bus;
  gsap.ticker.lagSmoothing(0);

  tick = (time: number, deltaMs: number) => {
    rafCount += 1;

    // DESIGN §3.6: seconds, clamped to 1/60. norm = dt / (1/60), so a 120 Hz frame reads 0.5
    // and anything slower than 60 Hz reads exactly 1 — which is what keeps the parallax's
    // "0.035 per 16 ms frame" rate identical on a high-refresh display and bounded after a
    // tab switch.
    const dt = Math.min(deltaMs / 1000, FRAME);
    const norm = dt / FRAME;

    // -1: Lenis first. ticker seconds -> lenis milliseconds.
    wiring.lenis?.raf(time * 1000);

    // 0 ladder, 1 Director, 3 world.update — all of them subscribers on this one event.
    bus.emit('raf', { t: time, dt, norm });

    if (!wiring.enabled()) {
      skippedFrames += 1;
      bus.emit('stage:render', { frame, skipped: true });
      return;
    }

    const T = wiring.getT();
    const { x, y } = wiring.getPointer();
    const still =
      Number.isFinite(lastT) &&
      Math.abs(T - lastT) < SKIP.dT &&
      Math.hypot(x - lastPx, y - lastPy) < SKIP.pointerPx &&
      !wiring.isDirty();

    const skipped = still && skipRun < SKIP.forceEvery - 1;

    lastT = T;
    lastPx = x;
    lastPy = y;

    if (skipped) {
      skipRun += 1;
      skippedFrames += 1;
      bus.emit('stage:render', { frame, skipped: true });
      return;
    }

    skipRun = 0;
    frame += 1;
    renderedFrames += 1;
    wiring.render();
    wiring.clearDirty();
    bus.emit('stage:render', { frame, skipped: false });
  };

  gsap.ticker.add(tick);
}

/** Idempotent. Removes the ticker callback and leaves nothing behind. */
export function stopLoop(): void {
  if (tick) gsap.ticker.remove(tick);
  tick = null;
  activeBus = null;
  wiring = { ...IDLE };
  skipRun = 0;
  lastT = Number.NaN;
}

export function loopRunning(): boolean {
  return tick !== null;
}

/**
 * Frame accounting. `frames` counts DRAWN frames and `raf` counts ticker calls; with one loop
 * `raf` equals `frames + skipped` exactly, which is how prep/pipeline-probe.md detects a
 * second loop (207/207, 346/346, 486/486).
 */
export function loopStats(): { frames: number; raf: number; rendered: number; skipped: number; skippedPct: number } {
  const total = renderedFrames + skippedFrames;
  return {
    frames: frame,
    raf: rafCount,
    rendered: renderedFrames,
    skipped: skippedFrames,
    skippedPct: total === 0 ? 0 : (skippedFrames / total) * 100,
  };
}

export function resetLoopStats(): void {
  frame = 0;
  rafCount = 0;
  renderedFrames = 0;
  skippedFrames = 0;
}

/**
 * Count ticker ticks against independently-counted browser rAF frames over `ms`.
 *
 * With ONE loop the two are equal, which is prep/pipeline-probe.md's exact check (207/207,
 * 346/346, 486/486). A second loop, or a ticker being stepped by something other than rAF,
 * shows up as a drift between them.
 */
export function measureLoop(ms = 2000): Promise<{ ticks: number; rafFrames: number; equal: boolean }> {
  return new Promise((resolve) => {
    const bus = activeBus;
    if (!bus) {
      resolve({ ticks: 0, rafFrames: 0, equal: true });
      return;
    }
    let ticks = 0;
    let rafFrames = 0;
    const off = bus.on('raf', () => { ticks += 1; }, -1000);
    const t0 = performance.now();
    const step = () => {
      if (performance.now() - t0 >= ms) {
        off();
        resolve({ ticks, rafFrames, equal: ticks === rafFrames });
        return;
      }
      rafFrames += 1;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
