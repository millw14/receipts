/**
 * src/intro/gate.ts — which path the intro takes: the WebGL world, or the stills.
 * Owner `mobile`. DESIGN §9.2.
 *
 * TRIGGER (§9.2). `prefers-reduced-motion: reduce`, OR the low-end gate: no WebGL2, OR
 * `deviceMemory ≤ 2`, OR a median frame over 33 ms across the first 90 frames after one DPR
 * step-down. The first three are known before anything boots, so `readGate()` answers them
 * synchronously and WebGL never boots. The fourth is only knowable with the world running,
 * so `watchFrameGate()` watches the bus and calls `onLow` — and the caller tears WebGL down.
 *
 * NOTHING IS DUPLICATED. The two static tests and the query flags are `core`'s, in
 * `src/stage/quality.ts` (`prefersReducedMotion`, `lowEndGate`, `readFlags`, `GATE`);
 * this file composes them and adds only what quality.ts has no reason to own: the verdict's
 * REASON, the runtime frame gate, and which still a viewport is served.
 */
import { useSyncExternalStore } from 'react';
import {
  GATE, lowEndGate, prefersReducedMotion, readFlags,
} from '@/stage/quality';
import type { Bus, KeyId } from '@/stage/types';

/** Why the stills path was taken. `null` on the WebGL path. */
export type GateReason =
  | 'reduced-motion'   // the OS setting
  | 'reduced-flag'     // ?reduced=1 (shotkit's --reduced also sets the media feature)
  | 'gate-flag'        // ?gate=low
  | 'short-landscape'  // a phone held sideways, or a window as short (SHORT_LANDSCAPE_MQ below)
  | 'low-end'          // no WebGL2, or deviceMemory ≤ 2 (quality.ts lowEndGate)
  | 'frame-median';    // the runtime gate below fired

/** `StillsFallbackProps['mode']`: 'reduced' fades (0.15 s opacity); 'low' keeps motion. */
export type StillsMode = 'reduced' | 'low';

export interface GateVerdict {
  path: 'webgl' | 'stills';
  /** null on the WebGL path. */
  mode: StillsMode | null;
  reason: GateReason | null;
}

const WEBGL: GateVerdict = { path: 'webgl', mode: null, reason: null };

/**
 * A phone held sideways (ERRATA 2026-12-05 10:40, "Short landscape viewports", amended 2026-12-06
 * 01:55): landscape, at most 500 px tall, on the mobile artboard (< 1240 px wide), and at least
 * 16 : 9 (1.778, so 667 × 375 at 1.7787 is in, and 640 × 360 at exactly 16 : 9). The ruling's
 * example is 844 × 390 (2.16 : 1); none of these frames the live scene (at 844 × 390 the M3 board
 * and the M7 spike sat 57 and 66 px outside the hole, art pass r8). The HEIGHT carries the split
 * from the tablets, which keep the live scene: a landscape tablet is never 500 px tall. The WIDTH
 * keeps a short desktop window on the desktop artboard (devtools docked at the bottom: 1280 × 480,
 * 1440 × 450) on its live scene; it is the artboard breakpoint (tokens.css), so a sideways phone is
 * always on the mobile type scale. A short desktop window under 1240 px (1200 × 480, 800 × 450) is
 * on the stills like a phone, WITHOUT the hint (`TOUCH_MQ`). A media query, so the stills' CSS and
 * the gate read the same test, and a rotation is one `change` event (IntroRoot renews the visit).
 */
export const SHORT_LANDSCAPE_MQ = '(orientation: landscape) and (max-height: 500px) and (max-width: 1239.98px) and (min-aspect-ratio: 16/9)';

/**
 * A touch device (ERRATA 2026-12-06 01:55): "Turn your phone for the full story." prints only where
 * there is a phone to turn — no hover and a coarse primary pointer. A short desktop window, whose
 * pointer is a mouse, gets the same stills without it.
 */
export const TOUCH_MQ = '(hover: none) and (pointer: coarse)';

/** True on a short landscape viewport (SHORT_LANDSCAPE_MQ). */
export function isShortLandscape(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(SHORT_LANDSCAPE_MQ).matches;
}

/**
 * The static verdict. Reduced motion wins over the low-end gate because it changes MORE:
 * a reduced-motion reader also loses every time-based reveal (§9.2 "Content"), where a
 * low-end device keeps them and only loses the world.
 */
export function readGate(search?: string): GateVerdict {
  if (typeof window === 'undefined') return WEBGL;
  const f = readFlags(search);
  if (prefersReducedMotion()) return { path: 'stills', mode: 'reduced', reason: 'reduced-motion' };
  if (f.reduced) return { path: 'stills', mode: 'reduced', reason: 'reduced-flag' };
  if (f.gateLow) return { path: 'stills', mode: 'low', reason: 'gate-flag' };
  // A phone held sideways keeps its motion (the reader asked for none of it away): the stills'
  // 'low' form, the reduced ladder with its time-based reveals, no canvas and no WebGL context.
  if (isShortLandscape()) return { path: 'stills', mode: 'low', reason: 'short-landscape' };
  if (lowEndGate()) return { path: 'stills', mode: 'low', reason: 'low-end' };
  return WEBGL;
}

// ---------------------------------------------------------------------------
// reduced motion as a React value (no commits unless the OS setting flips)
// ---------------------------------------------------------------------------

const RM_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeRM(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(RM_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** true when the reader asked for reduced motion (OS setting, or `?reduced=1`). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeRM,
    () => prefersReducedMotion() || readFlags().reduced,
    () => false,
  );
}

// ---------------------------------------------------------------------------
// a touch device as a React value (TOUCH_MQ; no commits unless it flips)
// ---------------------------------------------------------------------------

function subscribeTouch(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(TOUCH_MQ);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

/** True on a touch device (TOUCH_MQ). False on the server and wherever matchMedia is missing. */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(TOUCH_MQ).matches;
}

/** `isTouchDevice` as a React value: the server and the hydrating render read false. */
export function useTouchDevice(): boolean {
  return useSyncExternalStore(subscribeTouch, isTouchDevice, () => false);
}

// ---------------------------------------------------------------------------
// the runtime frame gate
// ---------------------------------------------------------------------------

/** Median of a sample, in the sample's own unit. Empty → NaN. */
export function median(xs: readonly number[]): number {
  if (xs.length === 0) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type FramePhase = 'probe' | 'after-step' | 'passed' | 'low';

export interface FrameGateState {
  phase: FramePhase;
  /** Medians in ms, as measured: [first window, window after the step-down]. */
  medians: number[];
}

/**
 * The pure half of the gate, so it can be driven by a fixture. Feed it raw frame deltas in
 * ms; it returns the action the caller must take, once, at the moment it is due.
 *
 *   probe       90 frames. Median ≤ 33 ms → 'passed'. Over → ask for ONE DPR step-down.
 *   after-step  90 more frames at the lower DPR. Median ≤ 33 → 'passed'. Over → 'low'.
 *
 * "A median frame over 33 ms across the first 90 frames AFTER one DPR step-down" (§9.2) is
 * read literally: the world is never torn down on its first impression, only after the one
 * cheap remedy has been tried and measured.
 */
export function createFrameGateMachine(frames: number = GATE.frames, limitMs: number = GATE.medianMs) {
  const st: FrameGateState = { phase: 'probe', medians: [] };
  let buf: number[] = [];
  return {
    state: st as Readonly<FrameGateState>,
    /** Returns 'step-down' | 'low' when that action is due, else null. */
    push(deltaMs: number): 'step-down' | 'low' | null {
      if (st.phase === 'passed' || st.phase === 'low') return null;
      if (!(deltaMs > 0) || !Number.isFinite(deltaMs)) return null;
      buf.push(deltaMs);
      if (buf.length < frames) return null;
      const m = median(buf);
      buf = [];
      st.medians.push(m);
      if (m <= limitMs) { st.phase = 'passed'; return null; }
      if (st.phase === 'probe') { st.phase = 'after-step'; return 'step-down'; }
      st.phase = 'low';
      return 'low';
    },
  };
}

export interface FrameGateWiring {
  bus: Bus;
  /** Lower the DPR one step. `core`'s Stage owns the renderer; see REQUESTS [to-core]. */
  stepDown: () => void;
  /** The world is too slow even after the step-down: tear WebGL down, show the stills. */
  onLow: () => void;
  frames?: number;
  limitMs?: number;
}

/**
 * Watch the loop's `raf` events and run the machine. It reads the RAW `t` difference,
 * never `dt`: the bus clamps `dt` to 1/60 s (types.ts BusMap), so a 50 ms frame reports
 * 16.7 ms there and the gate could never fire. Frames while the tab is hidden are dropped
 * (a backgrounded tab is throttled to ~1 fps and is not a slow device).
 */
export function watchFrameGate(w: FrameGateWiring): () => void {
  const machine = createFrameGateMachine(w.frames, w.limitMs);
  let last = Number.NaN;
  const off = w.bus.on('raf', ({ t }) => {
    const prev = last;
    last = t;
    if (Number.isNaN(prev) || document.hidden) return;
    const act = machine.push((t - prev) * 1000);
    if (act === 'step-down') w.stepDown();
    else if (act === 'low') { off(); w.onLow(); }
  }, 2);
  return () => { off(); };
}

// ---------------------------------------------------------------------------
// stills
// ---------------------------------------------------------------------------

/**
 * The still SET is chosen by the viewport's aspect, not by its artboard (ERRATA 2026-12-03
 * 19:02). The M stills are art-directed for a portrait phone and the K stills are framed for
 * landscape, so a phone held sideways, a desktop window narrowed below 1240 px and an iPad in
 * landscape (all on the mobile artboard) show K, and a portrait window on either artboard
 * shows M. Landscape is `w > h`, which is exactly CSS `(orientation: landscape)`: a square
 * viewport is portrait.
 */
export type StillAspect = 'landscape' | 'portrait';

/** The media query `StillsFallback`'s one `<source>` row carries; it is the landscape test. */
export const LANDSCAPE_MQ = '(orientation: landscape)';

/**
 * Public URL of the still for reduced-ladder key `key` (§9.2's table names DESKTOP keys,
 * "K0 / M0"; K6 and K7 included) at `aspect`: landscape → `K{n}-d` (1920 × 1080), portrait →
 * `M{n}-m` (780 × 1688). §9.2's other two sets, `K*-m` and `M*-d`, are still generated by
 * `scripts/make-stills.mjs` (the 32 files), but no viewport is served them.
 */
export function stillUrl(key: KeyId, aspect: StillAspect): string {
  const n = key.slice(1);
  return aspect === 'landscape' ? `/intro/stills/K${n}-d.webp` : `/intro/stills/M${n}-m.webp`;
}
