/**
 * src/intro/autoplay.ts — `?autoplay=1`, the demo-recording mode. Owner `auto`. DESIGN §4.16,
 * §9.5; ERRATA 2026-12-05 09:15 ("?autoplay=1").
 *
 * RECORDING URL: `/?autoplay=1`, opened cold (no `#hash`, not a return from /app), at 1920 × 1080
 * or 1440 × 900. Nothing else in the query. NOT `&shot=1`: shot mode freezes the figures
 * (`RoadWorld`: `setDrift(false)` and no `figure.update`), skips the loader and runs Lenis at
 * lerp 1, so a shot recording has statues for people. `?autoplay=1` selects the same
 * deterministic data on its own (below). Add `&dev=1` for `__rcpt` while measuring; it changes
 * nothing else.
 *
 * RECORDING PROCEDURE. Start the recorder, load the URL, and keep your hands off once the paper
 * starts to move. The loader (~5 s) is safe: input before its unlock is ignored, so a click to
 * focus the window, or the recorder's own shortcut, cannot cancel the take. Once the run moves,
 * any wheel, touch, click or key stops it for good (by design: the reader takes over); a bare
 * modifier, a Cmd/Ctrl chord and a mouse move do not. A stopped run says so in the console
 * (`[intro] ?autoplay=1 stopped by …`), and `window.__rcptAutoplay.phase` reads `stopped`. The
 * server must answer /api/intro once during the loader (`__rcptAutoplay.board` reads `ok`), or the
 * LEADERBOARD ply has no rows to show.
 *
 * WHAT IT DOES, in order:
 *   data     the pinned `?shot` dataset, without `?shot`: `pinIntroFeed` from IntroRoot's first
 *            layout effect, before any child's effect can start the poll, so the HUD never polls —
 *            clock 2026-12-02T14:40:00Z, mark 142.31, slot 312,447,901, `source: 'fallback'`; the
 *            seed 0x52435054 is the default seed (`STORY_SEED`, `WORLEY_SEED`, `GRAIN_SEED`).
 *            §4.16 pins the clock, seed, mark and slot, NOT an empty board: `INTRO_SHOT.top5` is
 *            `[]`, which prints "No settled calls yet", the dead-product line ERRATA 2026-12-04
 *            22:20 and 2026-12-05 09:15 forbid while the server has rows. So the same layout
 *            effect issues ONE /api/intro read (the tab's demo choice, as the poll would carry)
 *            and re-pins with its `top5` and `featuredId` only: the live callers, then the seeded
 *            example rows under their EXAMPLE rule and DEMO tags, exactly the board a manual visit
 *            shows. An empty or failed answer is retried (`BOARD_READ`, all inside the ladder's
 *            first minute), and the empty row stands only when the server keeps answering 0 rows.
 *            Only a cold entry pins: a hash or a return visit keeps the live feed.
 *   pointer  parked at the hole's centre: `world.setParallax(false)` is exactly the rig's
 *            `nx = ny = 0`, the hole-relative pointer at the hole's centre (Stage.ts `onPointer`).
 *            The cursor and the HUD crosshair (whose T readout is the wall clock) stay hidden
 *            from the arm to the end of the run, whatever the mouse does, so a nudged mouse
 *            cannot print 10:20:49 beside the pinned 14:40Z clock in a one-take recording.
 *   humans   head drift on: the default, untouched (only `?shot` turns it off).
 *   scroll   the loader plays as on any cold visit; on its `unlock` cue the run starts and drives
 *            LENIS — `lenis.scrollTo(px, { immediate: true, force: true })` on the loop's one rAF,
 *            at bus priority −0.5, before the ladder samples `lenis.scroll` at 0 — which is the
 *            same door a wheel opens, so the ladder, the Director, every card, band, the HUD and
 *            the plies' ScrollTriggers see exactly a manual scroll.
 *   schedule 0.38 V/s through the ladder; a 1.6 s stationary pause at the midpoint of each of the
 *            five beat holds (1b 2b 3b 4b 5b) and of the aerial hold (6h); then the plies and the
 *            footer in §4.16's 22 s, ending at the document's foot. Every start, stop and change of
 *            pace is a 0.3 s linear velocity ramp (a moving average of the piecewise-linear
 *            schedule), so no card types, no candle pops and no hand writes to a dead stop.
 *            Desktop at any size: 17.0 / 0.38 + 6 × (1.6 + 0.3) + 22 + 0.3 = 78.4 s (75 ± 4).
 *   reduced  the stills path (`prefers-reduced-motion`, `?reduced=1`, the low-end gate) has no
 *            scrubbed entries at all: each reduced chapter is one jump, so every change is the
 *            still's own 0.15 s blink, and it stays on screen as long as its hold does in full
 *            motion (hold / 0.38 V/s, + 1.6 s for the six paused holds); 7b stops twice (the
 *            manifesto, then the proof card), the flow stops at each ply and the footer. 54.8 s.
 *   input    once running, any wheel, touch, pointer press or key (a bare modifier, or a Cmd/Ctrl
 *            chord such as the recorder's own shortcut, excepted) stops it AT ONCE: the driver
 *            unhooks in the capture phase, before Lenis reads the same event, so that event
 *            already scrolls from where the run stood. Lenis is never stopped or locked by the
 *            run, and every jump is `immediate`, so there is no animation left in flight to fight
 *            the reader. Before the unlock the loader holds the page and nothing is being driven,
 *            so input there is ignored (the procedure above).
 *   scope    only on `/` with `autoplay=1` exactly, on a cold entry; never on /app, the share or
 *            OG routes (nothing outside the intro imports this module).
 *
 * `window.__rcptAutoplay` (only while the flag is on) exposes `phase`, `board`, the plan, and a
 * per-frame log of `[t, px, V]` for the measurement harness. It is not read by anything in the app.
 */
import { useLayoutEffect } from 'react';
import { INTRO_SHOT } from '@/stage/types';
import type { Bus, Chapter, ChapterId, IntroData, LeaderRow } from '@/stage/types';
import { introUrl, parseIntro, pinIntroFeed, type IntroFeed } from '@/intro/useIntroData';
import { readIntroBoot } from '@/intro/fx/introBoot';

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------

export const AUTOPLAY = {
  /** DESIGN §4.16: the ladder's pace. */
  speedV: 0.38,
  /** DESIGN §4.16: stationary time at each pause. */
  pauseS: 1.6,
  /** Width of every velocity ramp (start, stop, change of pace). Adds `rampS` per pause. */
  rampS: 0.3,
  /** DESIGN §4.16: the plies and the footer, from V 17.0 to the document's foot. */
  flowS: 22,
  /** A frame longer than this (a hidden tab, a stall) advances the schedule by this much only. */
  maxStepS: 0.1,
} as const;

/** The five beat holds and the aerial hold (DESIGN §4.16: "six pauses"). */
export const PAUSE_CHAPTERS: readonly ChapterId[] = ['1b', '2b', '3b', '4b', '5b', '6h'];

/** The events that hand the scroll back. `pointermove` is not one: a nudged mouse changes nothing. */
export const INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'FnLock', 'OS', 'Hyper', 'Super']);

export const AUTOPLAY_ATTR = 'data-r-autoplay';
/** On `<html>` from the arm to the end of the run: hides the cursor and the HUD crosshair. */
export const HIDE_ATTR = 'data-r-autoplay-hide';
const STYLE_ID = 'rcpt-autoplay-css';

/**
 * The run's one stylesheet. The cursor, and the crosshair's hairlines and T · P readout (the T is
 * the wall clock, HudTape's `drawCrosshair`), as `?shot` does for the hairlines; the readout keeps
 * its box (opacity, not display), so the left tape lays out exactly as on a manual visit.
 */
export const AUTOPLAY_CSS = `html[${HIDE_ATTR}], html[${HIDE_ATTR}] * { cursor: none !important; }
html[${HIDE_ATTR}] .r-xhair { display: none !important; }
html[${HIDE_ATTR}] .r-xhair-read { opacity: 0 !important; transition: none !important; }`;

export type AutoplayPhase = 'armed' | 'running' | 'done' | 'stopped';

// ---------------------------------------------------------------------------
// the flag
// ---------------------------------------------------------------------------

/** True only on `/` with `autoplay=1` exactly. Pure. */
export function autoplayRequested(loc: { search: string; pathname: string } | null | undefined): boolean {
  if (!loc || loc.pathname !== '/') return false;
  return new URLSearchParams(loc.search).get('autoplay') === '1';
}

function requestedHere(): boolean {
  return typeof window !== 'undefined' && autoplayRequested(window.location);
}

// ---------------------------------------------------------------------------
// the plan (pure)
// ---------------------------------------------------------------------------

export interface AutoplayPause { chapter: ChapterId; v: number }

/** The six pause points: the midpoint V of each paused hold, in ladder order. */
export function pausePoints(chapters: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[]): AutoplayPause[] {
  return chapters
    .filter((c) => PAUSE_CHAPTERS.includes(c.id))
    .map((c) => ({ chapter: c.id, v: +((c.v0 + c.v1) / 2).toFixed(6) }));
}

/** A knot of the raw, piecewise-linear schedule: scroll px at raw time t. */
export interface Knot { t: number; px: number }

export interface PlannedPause extends AutoplayPause {
  px: number;
  /** Run time the scroll comes to rest at `px`, and leaves it. `t1 − t0 === pauseS`. */
  t0: number;
  t1: number;
}

export interface AutoplayPlan {
  knots: Knot[];
  rampS: number;
  pauses: PlannedPause[];
  /** Run time the scroll reaches the ladder's end (V = totalV), within a ramp's width. */
  ladderEndT: number;
  ladderEndPx: number;
  endPx: number;
  /** Run time the scroll comes to rest at the foot. */
  total: number;
}

export interface PlanInput {
  chapters: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[];
  totalV: number;
  /** `--r-vh` in px (the ladder is laid out in it). */
  rvhPx: number;
  /** The document's scroll limit (Lenis's `limit`). */
  maxPx: number;
  speedV?: number;
  pauseS?: number;
  rampS?: number;
  flowS?: number;
}

export function planAutoplay(o: PlanInput): AutoplayPlan {
  const speed = (o.speedV ?? AUTOPLAY.speedV) * o.rvhPx;
  const pauseS = o.pauseS ?? AUTOPLAY.pauseS;
  const w = o.rampS ?? AUTOPLAY.rampS;
  const flowS = o.flowS ?? AUTOPLAY.flowS;
  const ladderEndPx = o.totalV * o.rvhPx;
  const endPx = Math.max(o.maxPx, ladderEndPx);
  const knots: Knot[] = [{ t: 0, px: 0 }];
  const pauses: PlannedPause[] = [];
  let t = 0;
  let px = 0;
  const travel = (to: number, dur: number) => {
    if (dur <= 0 || to === px) return;
    t += dur;
    px = to;
    knots.push({ t, px });
  };
  for (const p of pausePoints(o.chapters)) {
    const at = p.v * o.rvhPx;
    travel(at, (at - px) / speed);
    // The raw plateau is the pause plus one ramp: the moving average eats w of it.
    pauses.push({ ...p, px: at, t0: t + w, t1: t + pauseS + w });
    t += pauseS + w;
    knots.push({ t, px });
  }
  travel(ladderEndPx, (ladderEndPx - px) / speed);
  const ladderEndT = t + w / 2;
  travel(endPx, flowS);
  return { knots, rampS: w, pauses, ladderEndT, ladderEndPx, endPx, total: t + w };
}

/** ∫ X(s) ds from knots[0].t to s, X held flat outside the knots. */
function integral(k: readonly Knot[], s: number): number {
  const first = k[0];
  if (s <= first.t) return first.px * (s - first.t);
  let acc = 0;
  for (let i = 1; i < k.length; i += 1) {
    const a = k[i - 1];
    const b = k[i];
    if (s <= b.t) {
      const u = s - a.t;
      return acc + a.px * u + (0.5 * (b.px - a.px) * u * u) / (b.t - a.t);
    }
    acc += 0.5 * (a.px + b.px) * (b.t - a.t);
  }
  const last = k[k.length - 1];
  return acc + last.px * (s - last.t);
}

function rawAt(k: readonly Knot[], s: number): number {
  if (s <= k[0].t) return k[0].px;
  for (let i = 1; i < k.length; i += 1) {
    const a = k[i - 1];
    const b = k[i];
    if (s <= b.t) return a.px + ((b.px - a.px) * (s - a.t)) / (b.t - a.t);
  }
  return k[k.length - 1].px;
}

/**
 * The scroll px at run time `t`: the raw schedule averaged over the last `rampS` seconds, so its
 * velocity is the raw velocity with every step turned into a linear ramp `rampS` wide. Starts at
 * 0 with zero velocity, rests exactly on each pause's px for `pauseS`, ends at `endPx` at `total`.
 */
export function autoplayPx(plan: AutoplayPlan, t: number): number {
  const w = plan.rampS;
  if (t <= 0) return plan.knots[0].px;
  if (t >= plan.total) return plan.endPx;
  if (w <= 0) return rawAt(plan.knots, t);
  return (integral(plan.knots, t) - integral(plan.knots, t - w)) / w;
}

/** d(autoplayPx)/dt in px/s. */
export function autoplayVelocity(plan: AutoplayPlan, t: number): number {
  const w = plan.rampS;
  if (t <= 0 || t >= plan.total) return 0;
  return (rawAt(plan.knots, t) - rawAt(plan.knots, t - w)) / w;
}

// ---------------------------------------------------------------------------
// the reduced plan (pure): one jump per stop, the still's blink is the cut
// ---------------------------------------------------------------------------

export type StillTarget = { kind: 'v'; v: number } | { kind: 'ply'; n: 1 | 2 | 3 } | { kind: 'end' };

export interface StillStop { label: string; at: StillTarget; dwell: number; t0: number }

export interface StillsPlan { stops: StillStop[]; total: number }

/**
 * 7b's two stops on the reduced ladder: inside the reduced tape's span (`MANIFESTO_REDUCED_P`,
 * 0.125 → 0.614) and after it, where the proof card holds alone. The share of 7b's time each gets.
 */
export const STILLS_7B = { manifestoP: 0.37, proofP: 0.85, manifestoShare: 0.6 } as const;

export function planStills(o: {
  reduced: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[];
  desktop: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[];
  speedV?: number;
  pauseS?: number;
  flowS?: number;
}): StillsPlan {
  const speed = o.speedV ?? AUTOPLAY.speedV;
  const pauseS = o.pauseS ?? AUTOPLAY.pauseS;
  const flowS = o.flowS ?? AUTOPLAY.flowS;
  const stops: StillStop[] = [];
  let t = 0;
  const add = (label: string, at: StillTarget, dwell: number) => {
    stops.push({ label, at, dwell: +dwell.toFixed(4), t0: +t.toFixed(4) });
    t += dwell;
  };
  for (const c of o.reduced) {
    const d = o.desktop.find((x) => x.id === c.id);
    if (!d) continue;
    // Each still is on screen as long as its hold is in full motion: the hold at 0.38 V/s, plus
    // the pause where the full run pauses.
    const dwell = (d.v1 - d.v0) / speed + (PAUSE_CHAPTERS.includes(c.id) ? pauseS : 0);
    const len = c.v1 - c.v0;
    if (c.id === 'H') {
      add('H', { kind: 'v', v: c.v0 }, dwell);
    } else if (c.id === '7b') {
      add('7b manifesto', { kind: 'v', v: +(c.v0 + STILLS_7B.manifestoP * len).toFixed(4) }, dwell * STILLS_7B.manifestoShare);
      add('7b proof', { kind: 'v', v: +(c.v0 + STILLS_7B.proofP * len).toFixed(4) }, dwell * (1 - STILLS_7B.manifestoShare));
    } else {
      add(c.id, { kind: 'v', v: +((c.v0 + c.v1) / 2).toFixed(4) }, dwell);
    }
  }
  const each = flowS / 4;
  add('ply 1', { kind: 'ply', n: 1 }, each);
  add('ply 2', { kind: 'ply', n: 2 }, each);
  add('ply 3', { kind: 'ply', n: 3 }, each);
  add('foot', { kind: 'end' }, each);
  return { stops, total: +t.toFixed(4) };
}

/** The stop on screen at run time `t` (the last one once the run is over). */
export function stillIndexAt(plan: StillsPlan, t: number): number {
  let i = 0;
  while (i + 1 < plan.stops.length && t >= plan.stops[i + 1].t0) i += 1;
  return i;
}

// ---------------------------------------------------------------------------
// input: what hands the scroll back
// ---------------------------------------------------------------------------

/** True when `e` is the reader's hand. A bare modifier or a Cmd/Ctrl chord is not. */
export function isHandoverInput(e: Pick<Event, 'type'> & { key?: string; metaKey?: boolean; ctrlKey?: boolean }): boolean {
  if (e.type !== 'keydown') return (INPUT_EVENTS as readonly string[]).includes(e.type);
  if (e.key && MODIFIER_KEYS.has(e.key)) return false;
  return !(e.metaKey || e.ctrlKey);
}

// ---------------------------------------------------------------------------
// the controllers (dependencies injected; the DOM glue is below)
// ---------------------------------------------------------------------------

export interface AutoplayLog { t: number[]; px: number[]; V: number[] }

export interface AutoplayStatus {
  readonly phase: AutoplayPhase;
  /** Why it stopped: `input:<type>`, `dispose`. */
  readonly reason: string | null;
  readonly elapsed: number;
  readonly log: AutoplayLog;
}

export interface AutoplayController extends AutoplayStatus {
  readonly plan: () => AutoplayPlan;
  /** Begin driving (the loader's unlock). No-op unless armed. */
  start(): void;
  /** Stop and hand the scroll back. Idempotent. */
  stop(reason: string): void;
  /** Stop, unhook everything, restore the pointer. Idempotent. */
  dispose(): void;
}

export interface AutoplayDeps {
  bus: Pick<Bus, 'on'>;
  lenis: { readonly scroll: number; readonly limit: number; scrollTo(px: number, o: { immediate: true; force: true }): void };
  chapters: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[];
  totalV: number;
  rvh: { px(): number };
  /** The world's parallax switch; `false` parks the pointer at the hole's centre. */
  parallax?: ((on: boolean) => void) | null;
  /** Leave parallax off after the run (`__parkPointer`). */
  keepParked?: boolean;
  /** Where input is heard (window). */
  target: EventTarget;
  /** `<html>`: carries `data-r-autoplay`. */
  html?: { setAttribute(n: string, v: string): void; removeAttribute(n: string): void } | null;
  priority?: number;
  onPhase?: (phase: AutoplayPhase) => void;
}

function listen(target: EventTarget, fn: (e: Event) => void): () => void {
  for (const type of INPUT_EVENTS) target.addEventListener(type, fn, { capture: true, passive: true });
  return () => { for (const type of INPUT_EVENTS) target.removeEventListener(type, fn, { capture: true }); };
}

/** The full-motion run: drives Lenis on the loop's rAF. */
export function createAutoplay(d: AutoplayDeps): AutoplayController {
  let phase: AutoplayPhase = 'armed';
  let reason: string | null = null;
  let elapsed = 0;
  let tPrev: number | null = null;
  const log: AutoplayLog = { t: [], px: [], V: [] };
  let cache: { rvh: number; max: number; plan: AutoplayPlan } | null = null;
  const plan = (): AutoplayPlan => {
    const rvh = d.rvh.px();
    const max = d.lenis.limit;
    if (!cache || cache.rvh !== rvh || cache.max !== max) {
      cache = { rvh, max, plan: planAutoplay({ chapters: d.chapters, totalV: d.totalV, rvhPx: rvh, maxPx: max }) };
    }
    return cache.plan;
  };
  const setPhase = (p: AutoplayPhase) => {
    phase = p;
    d.html?.setAttribute(AUTOPLAY_ATTR, p);
    d.onPhase?.(p);
  };

  let offRaf: (() => void) | null = null;
  let offInput: (() => void) | null = null;
  const release = () => {
    offRaf?.();
    offRaf = null;
    offInput?.();
    offInput = null;
    if (!d.keepParked) d.parallax?.(true);
  };

  // Only a MOVING run is handed back: before the unlock the loader holds the page and nothing is
  // driven, so a click to focus the window (or any key) there cannot cancel the take.
  const onInput = (e: Event) => {
    if (phase !== 'running' || !isHandoverInput(e as KeyboardEvent)) return;
    ctl.stop(`input:${e.type}`);
  };

  const ctl: AutoplayController = {
    get phase() { return phase; },
    get reason() { return reason; },
    get elapsed() { return elapsed; },
    log,
    plan,
    start() {
      if (phase !== 'armed') return;
      setPhase('running');
      tPrev = null;
      offRaf = d.bus.on('raf', ({ t }) => {
        if (phase !== 'running') return;
        const dt = tPrev === null ? 0 : Math.min(Math.max(t - tPrev, 0), AUTOPLAY.maxStepS);
        tPrev = t;
        elapsed += dt;
        const p = plan();
        const px = autoplayPx(p, elapsed);
        d.lenis.scrollTo(px, { immediate: true, force: true });
        log.t.push(+elapsed.toFixed(4));
        log.px.push(+px.toFixed(2));
        log.V.push(+(px / Math.max(d.rvh.px(), 1)).toFixed(4));
        if (elapsed >= p.total) {
          release();
          setPhase('done');
        }
      }, d.priority ?? -0.5);
    },
    stop(why: string) {
      if (phase !== 'armed' && phase !== 'running') return;
      reason = why;
      release();
      setPhase('stopped');
    },
    dispose() {
      if (phase === 'armed' || phase === 'running') { reason = 'dispose'; setPhase('stopped'); }
      release();
      d.html?.removeAttribute(AUTOPLAY_ATTR);
    },
  };

  d.parallax?.(false);
  offInput = listen(d.target, onInput);
  setPhase('armed');
  return ctl;
}

export interface StillsDeps {
  plan: StillsPlan;
  /** Resolve a stop to a document px (null: not laid out yet; the stop is skipped). */
  resolve(at: StillTarget): number | null;
  /** An instant scroll; on the stills path the still's own blink is the cut. */
  jump(px: number): void;
  target: EventTarget;
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(h: unknown): void;
  html?: AutoplayDeps['html'];
  onPhase?: (phase: AutoplayPhase) => void;
}

export interface StillsController {
  readonly phase: AutoplayPhase;
  readonly reason: string | null;
  /** `[t, label, px]` per jump. */
  readonly jumps: Array<[number, string, number | null]>;
  start(): void;
  stop(reason: string): void;
  dispose(): void;
}

/** The reduced run: one instant jump per stop, on a drift-free timer. */
export function createStillsAutoplay(d: StillsDeps): StillsController {
  let phase: AutoplayPhase = 'armed';
  let reason: string | null = null;
  let timer: unknown = null;
  let t0 = 0;
  const jumps: Array<[number, string, number | null]> = [];
  const setPhase = (p: AutoplayPhase) => { phase = p; d.html?.setAttribute(AUTOPLAY_ATTR, p); d.onPhase?.(p); };
  let offInput: (() => void) | null = null;
  const release = () => {
    if (timer !== null) d.clearTimer(timer);
    timer = null;
    offInput?.();
    offInput = null;
  };
  const step = (i: number) => {
    if (phase !== 'running') return;
    const stop = d.plan.stops[i];
    const px = d.resolve(stop.at);
    if (px !== null) d.jump(px);
    jumps.push([+((d.now() - t0) / 1000).toFixed(3), stop.label, px]);
    const next = i + 1;
    const at = next < d.plan.stops.length ? d.plan.stops[next].t0 : d.plan.total;
    timer = d.setTimer(() => {
      timer = null;
      if (next < d.plan.stops.length) step(next);
      else { release(); setPhase('done'); }
    }, Math.max(0, t0 + at * 1000 - d.now()));
  };
  const ctl: StillsController = {
    get phase() { return phase; },
    get reason() { return reason; },
    jumps,
    start() {
      if (phase !== 'armed') return;
      setPhase('running');
      t0 = d.now();
      step(0);
    },
    stop(why: string) {
      if (phase !== 'armed' && phase !== 'running') return;
      reason = why;
      release();
      setPhase('stopped');
    },
    dispose() {
      if (phase === 'armed' || phase === 'running') { reason = 'dispose'; setPhase('stopped'); }
      release();
      d.html?.removeAttribute(AUTOPLAY_ATTR);
    },
  };
  offInput = listen(d.target, (e) => { if (phase === 'running' && isHandoverInput(e as KeyboardEvent)) ctl.stop(`input:${e.type}`); });
  setPhase('armed');
  return ctl;
}

// ---------------------------------------------------------------------------
// the board: the pinned `?shot` data, with the server's LEADERBOARD rows (pure + injected)
// ---------------------------------------------------------------------------

/** What the one /api/intro read contributes to the pinned feed: the board, and nothing else. */
export interface AutoplayBoard { top5: LeaderRow[]; featuredId: string | null }

export type BoardStatus = 'idle' | 'pending' | 'ok' | 'empty' | 'failed';

/**
 * The board read's retry: an empty or failed answer is tried again `gapMs` later, at most `tries`
 * times. Worst case 6 × 6 s + 5 × 3 s = 51 s from the first layout effect, still inside the
 * ladder's first minute (the plies start ~61 s after load), so the flow's px never changes
 * under the run. Each try has its own timeout; /api/intro's sources time out at 2 s each.
 */
export const BOARD_READ = { tries: 6, gapMs: 3000, timeoutMs: 6000 } as const;

/**
 * The feed `?autoplay=1` pins: `INTRO_SHOT`'s slot, mark, clock, source and (seeded) ridge, with
 * the server's `top5` and `featuredId` when it has answered. `source: 'fallback'` and no
 * `liveMark`, so the HUD prints exactly what a `?shot` still prints.
 */
export function autoplayFeed(board: AutoplayBoard | null): IntroFeed {
  const data: IntroData = board
    ? { ...INTRO_SHOT, top5: board.top5.slice(0, 5), featuredId: board.featuredId }
    : INTRO_SHOT;
  // After app9 merges (IntroFeed.board, boardOf; ERRATA 2026-12-05 09:15): a board the read has not
  // filled (pending, failed, or 0 rows) is 'pending', so the ply draws skeleton rows, never the
  // "No settled calls yet" line. Without this, boardOf() reads a pinned 'fallback' feed with
  // top5 [] as 'empty'.
  return { data, phase: data.source, okAt: null, failures: 0, polls: 0, liveMark: null, board: data.top5.length > 0 ? 'answered' : 'pending' };
}

export interface BoardReadDeps {
  fetcher(url: string, signal: AbortSignal): Promise<unknown>;
  url(): string;
  /** Resolves after `ms`, or at once when `signal` aborts. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
  signal: AbortSignal;
  tries?: number;
  gapMs?: number;
  timeoutMs?: number;
}

/**
 * ONE /api/intro answer's board. A parsed answer with rows is taken at once; an answer with no
 * rows (a board read the server timed out on reads the same as an empty table) or a failed try is
 * retried. After the last try: the last parsed answer (the server really has no rows: `empty`),
 * or null (it never answered: `failed`).
 */
export async function readBoard(d: BoardReadDeps): Promise<AutoplayBoard | null> {
  const tries = d.tries ?? BOARD_READ.tries;
  let last: AutoplayBoard | null = null;
  for (let i = 0; i < tries && !d.signal.aborted; i += 1) {
    if (i > 0) await d.sleep(d.gapMs ?? BOARD_READ.gapMs, d.signal);
    if (d.signal.aborted) break;
    const ac = new AbortController();
    const kill = setTimeout(() => ac.abort(), d.timeoutMs ?? BOARD_READ.timeoutMs);
    const onAbort = () => ac.abort();
    d.signal.addEventListener('abort', onAbort);
    try {
      const res = parseIntro(await d.fetcher(d.url(), ac.signal));
      if (res) {
        last = { top5: res.top5.slice(0, 5), featuredId: res.featuredId };
        if (last.top5.length > 0) return last;
      }
    } catch {
      // a failed try: the next one, if any
    } finally {
      clearTimeout(kill);
      d.signal.removeEventListener('abort', onAbort);
    }
  }
  return d.signal.aborted ? null : last;
}

/** The pin decision: the flag, and a cold entry (a hash or a return keeps the live feed). */
export function pinsData(requested: boolean, entryKind: string | null | undefined): boolean {
  return requested && entryKind === 'cold';
}

// ---------------------------------------------------------------------------
// DOM glue: the data pin, the arm, the cursor, the debug global
// ---------------------------------------------------------------------------

/** Set by IntroRoot once the visit is open: a hash or a return re-enters; only a cold entry plays. */
let armedEntry: string | null = null;
let pinHolders = 0;
let board: { status: BoardStatus; value: AutoplayBoard | null; ac: AbortController | null } = { status: 'idle', value: null, ac: null };

const fetchJson = async (url: string, signal: AbortSignal): Promise<unknown> => {
  // `no-store`, as the poll's own fetcher (useIntroData's `defaultFetcher`) and for its reason.
  const r = await fetch(url, { signal, cache: 'no-store', headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

const sleepFor = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); signal.removeEventListener('abort', done); resolve(); }
  signal.addEventListener('abort', done);
});

/** The page's one board read: once per pinned visit (a StrictMode re-run finds it pending). */
function startBoardRead(): void {
  if (board.status !== 'idle') return;
  const ac = new AbortController();
  board = { status: 'pending', value: null, ac };
  void readBoard({ fetcher: fetchJson, url: () => introUrl(), sleep: sleepFor, signal: ac.signal }).then((b) => {
    if (ac.signal.aborted) return;
    board = { status: b ? (b.top5.length > 0 ? 'ok' : 'empty') : 'failed', value: b, ac: null };
    if (b && pinHolders > 0) pinIntroFeed(autoplayFeed(b));
    if (board.status !== 'ok') console.info(`[intro] ?autoplay=1 board ${board.status}: /api/intro gave no LEADERBOARD rows`);
  });
}

function resetBoard(): void {
  board.ac?.abort();
  board = { status: 'idle', value: null, ac: null };
}

/**
 * IntroRoot's hook, both halves in LAYOUT effects, which all run before any passive effect:
 *  - the data: under the flag, on a cold entry, pin the `?shot` dataset before a child's effect
 *    starts the poll, so the HUD never polls; then the one board read re-pins it with the
 *    server's rows. The entry is the visit's own (`readIntroBoot`, the object IntroRoot reads: on
 *    the hydrating render IntroRoot still holds the server's null). The unpin waits a task and
 *    only fires with no holder left, so a StrictMode re-run or the next visit's re-pin keeps it,
 *    and the store is released when the intro is really gone (the hand-off hides `/` in an
 *    `Activity`, which runs this cleanup);
 *  - the arm: the visit's entry kind, so IntroStills' own effect (a child's, in the same commit
 *    as the boot) already sees it.
 */
export function useAutoplayVisit(entryKind: string | null | undefined): void {
  useLayoutEffect(() => {
    if (!requestedHere() || !pinsData(true, readIntroBoot().start.entry.kind)) return undefined;
    pinHolders += 1;
    pinIntroFeed(autoplayFeed(board.value));
    startBoardRead();
    return () => {
      pinHolders -= 1;
      window.setTimeout(() => {
        if (pinHolders > 0) return;
        resetBoard();
        pinIntroFeed(null);
      }, 0);
    };
  }, []);
  useLayoutEffect(() => {
    armedEntry = entryKind ?? null;
    return () => { armedEntry = null; };
  }, [entryKind]);
}

interface DebugGlobal {
  readonly phase: AutoplayPhase | 'declined';
  readonly reason: string | null;
  readonly board?: BoardStatus;
  readonly plan?: unknown;
  readonly log?: AutoplayLog;
  readonly jumps?: StillsController['jumps'];
  stop?(): void;
}

function expose(g: DebugGlobal | null): void {
  const w = window as unknown as { __rcptAutoplay?: DebugGlobal };
  if (g) w.__rcptAutoplay = g; else delete w.__rcptAutoplay;
}

function declined(why: string): null {
  console.info(`[intro] ?autoplay=1 declined: ${why}`);
  expose({ phase: 'declined', reason: why });
  return null;
}

/**
 * The cursor and the crosshair are hidden from the arm, whatever the mouse does, and come back
 * when the run is over: at once when the reader stops it, at the first pointer move when it ends
 * at the foot (the recording's last frame stays clean).
 */
function hiddenUntilOver(status: () => { reason: string | null; elapsed: number }): (p: AutoplayPhase) => void {
  const html = document.documentElement;
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = AUTOPLAY_CSS;
    document.head.appendChild(s);
  }
  html.setAttribute(HIDE_ATTR, '');
  let on = true;
  const off = () => {
    if (!on) return;
    on = false;
    window.removeEventListener('pointermove', off);
    html.removeAttribute(HIDE_ATTR);
    document.getElementById(STYLE_ID)?.remove();
  };
  return (p) => {
    if (!on || p === 'armed' || p === 'running') return;
    if (p === 'done') { window.addEventListener('pointermove', off, { passive: true, once: true }); return; }
    const s = status();
    if (s.reason?.startsWith('input:')) console.info(`[intro] ?autoplay=1 stopped by ${s.reason} at ${s.elapsed.toFixed(2)} s; the scroll is the reader's`);
    off();
  };
}

export interface LadderAutoplayWiring {
  bus: Pick<Bus, 'on'>;
  lenis: AutoplayDeps['lenis'];
  ladder: { chapters: readonly Chapter[]; totalV: number };
  rvh: { px(): number };
  world: { setParallax(on: boolean): void };
}

/**
 * `wireLadder`'s hook: null unless `/?autoplay=1` on a cold entry. Armed at once (pointer parked,
 * input heard); `start()` on the loader's unlock.
 */
export function attachAutoplay(w: LadderAutoplayWiring): AutoplayController | null {
  if (!requestedHere()) return null;
  if (armedEntry !== 'cold') return declined(`entry ${armedEntry ?? 'unknown'} (only a cold load plays)`);
  const cursor = hiddenUntilOver(() => ({ reason: ctl.reason, elapsed: ctl.elapsed }));
  const ctl = createAutoplay({
    bus: w.bus,
    lenis: w.lenis,
    chapters: w.ladder.chapters,
    totalV: w.ladder.totalV,
    rvh: w.rvh,
    parallax: (on) => w.world.setParallax(on),
    keepParked: Boolean((window as unknown as { __parkPointer?: unknown }).__parkPointer),
    target: window,
    html: document.documentElement,
    onPhase: cursor,
  });
  expose({
    get phase() { return ctl.phase; },
    get reason() { return ctl.reason; },
    get board() { return board.status; },
    get plan() { return ctl.plan(); },
    log: ctl.log,
    stop: () => ctl.stop('api'),
  });
  return {
    get phase() { return ctl.phase; },
    get reason() { return ctl.reason; },
    get elapsed() { return ctl.elapsed; },
    log: ctl.log,
    plan: ctl.plan,
    start: () => ctl.start(),
    stop: (r) => ctl.stop(r),
    dispose: () => {
      ctl.dispose();
      cursor('stopped');
      expose(null);
    },
  };
}

/**
 * IntroStills' hook: the reduced run over the reduced ladder. Returns the teardown, or undefined
 * when the flag is off or the entry is not cold.
 */
export function startStillsAutoplay(o: {
  reduced: { chapters: readonly Chapter[] };
  desktop: { chapters: readonly Chapter[] };
  rvh: { px(): number };
}): (() => void) | undefined {
  if (!requestedHere()) return undefined;
  if (armedEntry !== 'cold') { declined(`entry ${armedEntry ?? 'unknown'} (only a cold load plays)`); return () => expose(null); }
  const plan = planStills({ reduced: o.reduced.chapters, desktop: o.desktop.chapters });
  const t0 = performance.now();
  const cursor = hiddenUntilOver(() => ({ reason: ctl.reason, elapsed: (performance.now() - t0) / 1000 }));
  const resolve = (at: StillTarget): number | null => {
    if (at.kind === 'v') return Math.round(at.v * o.rvh.px());
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    if (at.kind === 'end') return max;
    const el = document.querySelector(`.r-ply[data-ply="${at.n}"]`);
    if (!el) return null;
    // Land the ply where the page's own anchor scroll would: under the nav card, by the
    // document's `scroll-padding-top` (138 px at 1440 × 900), so its stub tab is not behind it.
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    return Math.max(0, Math.min(max, Math.round(el.getBoundingClientRect().top + window.scrollY - pad)));
  };
  const ctl = createStillsAutoplay({
    plan,
    resolve,
    jump: (px) => window.scrollTo({ top: px, behavior: 'instant' }),
    target: window,
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (h) => window.clearTimeout(h as number),
    html: document.documentElement,
    onPhase: cursor,
  });
  expose({
    get phase() { return ctl.phase; },
    get reason() { return ctl.reason; },
    get board() { return board.status; },
    plan,
    jumps: ctl.jumps,
    stop: () => ctl.stop('api'),
  });
  ctl.start();
  return () => {
    ctl.dispose();
    cursor('stopped');
    expose(null);
  };
}
