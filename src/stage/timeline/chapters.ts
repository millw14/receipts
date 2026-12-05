/**
 * src/stage/timeline/chapters.ts — `buildWorldTimeline`. Owner `cam`.
 *
 * ONE PAUSED gsap timeline whose time axis is PATH SECONDS, with a label per chapter at its
 * `t0`. The Director sets it with `tl.time(T)` (DESIGN §3.2: "World timelines are paused and
 * set by `tl.time(T)`") and never plays it, so every tween here must be a pure function of T.
 *
 * It drives DESIGN §3.2's **World** column and nothing else. The camera is the rig's
 * (`camera/rig.ts`), the DOM is the Director's, and the light is `camera/light.ts`'s one eased
 * drift — none of the three is touched from here, because two drivers on one value is how a
 * value ends up depending on call order.
 *
 * CAPABILITY-DETECTED, ON PURPOSE. `parts` is `Readonly<Record<string, unknown>>` on the frozen
 * interface and, on `/dev/stage?world=road`, holds `core`'s PLACEHOLDER props rather than the
 * kits' (stub/index.ts's own note: "`?world=road` STILL RENDERS PLACEHOLDER GEOMETRY"). A prop
 * that does not expose a setter is skipped and recorded in `tl.data.skipped`, so a harness can
 * see what did not get driven instead of a silently empty timeline. Nothing here throws on a
 * stub world: that would take `/dev/stage` down for every other owner.
 *
 * Schedules, all from DESIGN §1.4 / §3.2 / §4.8 and the 12-03 ERRATA:
 *   gate      rises T 13.6 -> 15.4 (8 % overshoot; T 16.2 -> 17.7 on the mobile ladder, `GATE_RISE`),
 *             folds flat T 27.0 -> 27.6 behind cut `4c`
 *   stamp     falls T 18.60 -> 18.90, squash 18.90 -> 18.96, holds to 19.36, lifts 19.5 -> 20.4
 *   imprint   ramps T 18.9 -> 19.4 (the die makes it; RULED 12-03, contact IS 18.9)
 *   board     rises T 21.0 -> 22.2 (12 % overshoot), digits lock at 24.6, folds flat 27.0 -> 27.6
 *   plumb     drops T 24.8 -> 25.6
 *   entry     prints T 25.6 -> 26.2
 *   ribbons   rise T 27.2 -> 28.0; candle 31 BREAKS the target at T 31.3, and the whole snap
 *             (a 0.1 s hiWorld flash, then each half recoils to its own pole on EASE.slam and
 *             hangs there) runs T 31.3 -> 31.9 (ERRATA 2026-12-03 21:21; the flash and the
 *             recoil are `finishTapes`'s, inside `setSnap(k)` — this file only drives k)
 *   candles   pop from T 28.4, 0.0854 path-s stagger (ERRATA 12-03 18:22), 40 of them
 *   outcome   `uOutcomeInk` 0 -> 1 over T 28.4 -> 29.4 on the candles, the finish tapes AND
 *             the older roads (§4.8 "First green"), so the crane at T 37.2 finds them on
 *   ticks     tick i labels candle 5i and fades in over THAT candle's pop (§1.4 "Each tick
 *             reveals with its own candle"): tick 0 T 28.4 -> 28.65 … tick 7 T 31.389 -> 31.639
 *   result    prints T 32.7 -> 33.3, behind feed cut `5c`'s shut window, so it is first seen at K6
 *             (ERRATA 2026-12-03 21:17, cam3's decision; it was T 31.5 -> 32.1 inside B4's hold)
 */
import { gsap } from 'gsap';
import { STAGGER } from '@/design/tokens';
import { CANDLE_COUNT } from '../story';
import type { BuildWorldTimeline, IntroData, Ladder, Mode, RevealBlock, World } from '../types';

type Fn = (...args: never[]) => unknown;
const has = (o: unknown, k: string): boolean =>
  typeof o === 'object' && o !== null && typeof (o as Record<string, unknown>)[k] === 'function';
const call = (o: unknown, k: string, ...args: unknown[]): void => {
  ((o as Record<string, Fn>)[k] as unknown as (...a: unknown[]) => unknown)(...args);
};

/**
 * DESIGN §1.3: 40 candles from T 28.4, each popping over 0.25 path-s (§4.8), at
 * `STAGGER.candle` — 0.0854 path-s by ERRATA 2026-12-03 18:22, not §4.8's 0.094. Candle 31
 * then pops T 31.0474 → 31.2974, before the T 31.3 snap it causes, and candle 39 lands at
 * T 31.9806 inside B4's hold.
 */
export const CANDLE_T0 = 28.4;
export const CANDLE_STAGGER = STAGGER.candle;
/** §4.8: "each scales y from its low over 0.25 path-s". Must equal `kit/candles.ts` POP_DUR. */
export const CANDLE_POP_DUR = 0.25;
export const CANDLE_31_T = 31.3;
/**
 * ERRATA 2026-12-03 21:21: "the whole snap is 0.6 s (chapters.ts CANDLE_31_T → +0.6)". The
 * target ribbon BREAKS at candle 31 and its halves recoil to their poles and hang; the 0.1 s
 * hiWorld flash and the EASE.slam recoil live inside `finishTapes.setSnap(k)` (kitB), so `k`
 * is driven LINEARLY here and the ease is not applied twice. It was 0.4 until this ruling,
 * while kitB's harness and DESIGN §4.8 both ran 0.6. Ends T 31.9, inside B4's hold (≤ 32.4).
 */
export const SNAP_DUR = 0.6;
/**
 * §1.4 / BUILD-PLAN's kitB row: the ENTRY line prints T 25.6 → 26.2, inside B3's hold and
 * after the plumb lands (25.6). This file's own header said so while the tween ran 25.4 → 26.3
 * (core2's art director caught the disagreement; the kitA harness already ran 25.6 → 26.2).
 */
export const ENTRY_T0 = 25.6;
export const ENTRY_T1 = 26.2;
/**
 * ERRATA 2026-12-05 10:40, "4b road tape (09:15)": "printBlocks' result.1 block (TARGET HIT) is
 * revealed only from T 31.3 (candle 31's snap), so the scene's stamp and the DOM RESULT row resolve
 * together". So the result reveal runs over the snap itself, CANDLE_31_T → + SNAP_DUR (T 31.3 →
 * 31.9, inside B4's hold): printBlocks wipes the result line over k 0 → 0.55 (T 31.3 → 31.63) and
 * dissolves the TARGET HIT stamp in over k 0.55 → 1 (T 31.63 → 31.9), while the DOM RESULT row
 * types over V 10.433 → 10.573 at 1440 (src/intro/bandSchedule.ts reads the same CANDLE_31_T). From
 * the re-solved K4 the stamp (STAMP_C (2.1, 79.75), r 1.45) lies wholly inside the hole at 16:9
 * (1920 and 1366) and at M4 (390); at 1440 it straddles the hole's right edge.
 *
 * SUPERSEDED: ERRATA 2026-12-03 21:17 ("the result block is inside the hole or the result print
 * leaves 4b and is first seen at K6 (cam decides and records)"), where cam3 decided it leaves 4b and
 * ran the print T 32.7 → 33.3 inside feed cut `5c`: the scene's slot then stayed blank in K4's frame
 * while the DOM resolved, and printed only once the camera had left. Before that it ran
 * T 31.5 → 32.1. The DOM scorer's slip (src/intro/ScorerSlip.tsx, DESIGN §4.10's p 0.79) is a
 * separate element and is not moved here.
 */
export const RESULT_T0 = CANDLE_31_T;
export const RESULT_T1 = CANDLE_31_T + SNAP_DUR;
/** The last candle's pop ends here, and so must the tween that drives `setPopped`. */
export const CANDLE_END_T = CANDLE_T0 + CANDLE_STAGGER * (CANDLE_COUNT - 1) + CANDLE_POP_DUR;

/**
 * DESIGN §4.8, "First green": "The first green ink in the whole intro appears when candle 0
 * pops. `uOutcomeInk` ramps 0 → 1 over T 28.4–29.4 on every outcome-coloured object,
 * including the older roads." §3.2's crane row ("Older roads' outcome inks already on") and
 * §4.10 ("on from T 29.4") both read off this one ramp.
 *
 * Until the Wave 1b-b-r polish the only driver was a 32.1 → 33.0 ramp on the CANDLES alone:
 * through B4's whole hold (T 28.2–32.4) the chart, the ribbons and the older roads stayed the
 * violet stand-in, and B4 had no green or red at all. Every K4 frame reviewed before then came
 * from `_worlds/kitb.ts`'s own driver, which did this right, so no frame showed it.
 */
export const OUTCOME_T0 = CANDLE_T0;
export const OUTCOME_T1 = 29.4;
/**
 * Every prop that carries an outcome ink, by root name. `setOutcomeInk` is on the frozen
 * `CandlesProp`; `finishTapes` and `oldRoads` expose it beyond their contract types, so it is
 * capability-detected like every other setter here (a world without older roads — DESIGN
 * §9.3's mobile tier — records the skip instead of throwing).
 */
export const OUTCOME_PARTS = ['candles', 'finishTapes', 'oldRoads'] as const;

/**
 * DESIGN §1.4: the time ticks sit "beside every 5th candle", and "Each tick reveals with its
 * own candle". Must equal `kit/printBlocks.ts` TICK_EVERY / TICK_COUNT (pinned by the test;
 * not imported, so the timeline stays free of kit modules).
 */
export const TICK_EVERY = 5;
export const TICK_COUNT = Math.ceil(CANDLE_COUNT / TICK_EVERY);
/**
 * Tick `i`'s reveal window: the pop of candle `i × TICK_EVERY`, the candle it labels. The one
 * definition — `_worlds/kitA.ts` reads it too, so the harness and production cannot drift.
 */
export function tickWindow(i: number): [number, number] {
  const t0 = CANDLE_T0 + CANDLE_STAGGER * (i * TICK_EVERY);
  return [t0, t0 + CANDLE_POP_DUR];
}

/** DESIGN §3.2's overshoots: the gate 8 %, the board 12 %. */
export const GATE_OVERSHOOT = 0.08;
export const BOARD_OVERSHOOT = 0.12;

/**
 * The gate's rise in path time, per ladder (cam7 polish r1; ERRATA 2026-12-05 05:15 (1): "the
 * gate's rise (T 13.6–15.4) reads with the printer face in frame"). Desktop and reduced keep
 * DESIGN §1.3's T 13.6 – 15.4. On the MOBILE ladder M1 stands between the printer and the gate
 * (z 11.52 < GATE_Z 26) looking at the printer, and 2a's eye crosses the gate's plane at T 14.96:
 * 1.36 T of that rise happened behind the lens and the gate first entered the hole already risen
 * (T 16.33 / 16.02 / 15.86 at 390 / 360 / 768). The mobile gate rises T 16.2 – 17.7 instead,
 * ending on 2a's last frame (M2): a leg or the beam is inside the hole on 10 of 10 frames (every
 * 0.05 V, V 4.815 – 5.300) at 390x844, 360x640 and 768x1024, with the whole printer face in it
 * ($SCR/out/cam7/lab/gaterise.mjs; T 15.9 – 17.7 misses its k 0 frame at 390 / 360).
 * RoadWorld's `raises` / `drawnFlat` / `flatFade` read this table, so the stamp and the imprint are
 * not drawn over a gate that still lies flat.
 */
export const GATE_RISE: Readonly<Record<Mode, readonly [number, number]>> = {
  desktop: [13.6, 15.4],
  mobile: [16.2, 17.7],
  reduced: [13.6, 15.4],
};

const smoothRise = (t: number) => t * t * (3 - 2 * t);
/** The follow-through bump: 0 at both ends, so it moves the peak and neither endpoint. */
const settleBump = (t: number) => Math.sin(Math.PI * t) * (1 - t);

/**
 * The bump scale that makes `max(smoothRise + λ · settleBump)` come out at exactly `1 + o`.
 *
 * WHY THIS EXISTS. Until the Wave 1b-b merge this function added `o · settleBump(t)` directly
 * and called the result "peak 1 + o". It was not: the bump is largest around t 0.3 where the
 * rise is still low, and by the time the rise nears 1 the bump has decayed, so the sum never
 * got above 1 at all. Measured over 1 000 001 samples of u, the old curve's maximum was
 * EXACTLY 1.0, at u = 1, for both §3.2 overshoots — the gate's 8 % and the board's 12 % hinge
 * overshoot never happened on screen.
 *
 * λ is solved rather than authored because §3.2 gives the overshoot SIZE ("8 % overshoot",
 * "12 % overshoot") and no peak time, and a peak time invented here would be a number DESIGN
 * never asked for. Bisection on a 1 001-sample grid, cached per `o` — the ladder uses two
 * values, so this runs twice per process and the tween then costs one Map lookup.
 */
const BUMP_SCALE = new Map<number, number>();
function bumpScale(o: number): number {
  const hit = BUMP_SCALE.get(o);
  if (hit !== undefined) return hit;
  const peakOf = (lam: number): number => {
    let m = -Infinity;
    for (let i = 0; i <= 1000; i += 1) {
      const t = i / 1000;
      m = Math.max(m, smoothRise(t) + lam * settleBump(t));
    }
    return m;
  };
  const want = 1 + o;
  let lo = 0;
  let hi = 1;
  while (peakOf(hi) < want && hi < 1024) hi *= 2;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) / 2;
    if (peakOf(mid) < want) lo = mid; else hi = mid;
  }
  const lam = (lo + hi) / 2;
  BUMP_SCALE.set(o, lam);
  return lam;
}

/**
 * `k` for a hinge that overshoots by `o` and settles, as a pure function of its own 0..1 u.
 * `k(0) = 0`, `k(1) = 1` exactly (the bump vanishes at both ends), and the maximum is `1 + o`
 * to within the solve's grid: over 1 000 001 samples of u it reads 1.0800000206723765 at
 * u 0.577896 for the gate's 8 % and 1.1200004310149863 at u 0.550425 for the board's 12 %.
 */
export function overshoot(u: number, o: number): number {
  const t = Math.min(Math.max(u, 0), 1);
  if (o === 0) return smoothRise(t);
  return smoothRise(t) + bumpScale(o) * settleBump(t);
}

export const buildWorldTimeline: BuildWorldTimeline = (world: World, ladder: Ladder, parts) => {
  const tl = gsap.timeline({ paused: true });
  const last = ladder.chapters[ladder.chapters.length - 1];
  const skipped: string[] = [];

  // The spine: one empty tween holding the whole path duration, so `progress()` and `time()`
  // both map onto path seconds even before a single prop tween is added.
  tl.to({}, { duration: last.t1, ease: 'none' }, 0);
  for (const c of ladder.chapters) tl.addLabel(c.id, c.t0);

  const part = (name: string): unknown => (parts as Record<string, unknown>)[name] ?? world.parts[name];

  /** A scalar ramp written through `setter`, evaluated at whatever T the Director sets. */
  const ramp = (
    owner: string, method: string, t0: number, t1: number,
    write: (k: number) => void, from = 0, to = 1,
  ) => {
    const o = part(owner);
    if (!has(o, method)) { skipped.push(`${owner}.${method}`); return; }
    const state = { k: from };
    tl.fromTo(state, { k: from }, {
      k: to, duration: Math.max(t1 - t0, 1e-6), ease: 'none',
      onUpdate: () => write(state.k),
    }, t0);
  };

  // ---- gate: rise, then fold flat behind feed cut `4c` ---------------------
  const gateRise = GATE_RISE[ladder.at(0).mode];
  ramp('gate', 'setRaise', gateRise[0], gateRise[1], (k) => call(part('gate'), 'setRaise', overshoot(k, GATE_OVERSHOOT)));
  ramp('gate', 'setRaise', 27.0, 27.6, (k) => call(part('gate'), 'setRaise', 1 - k));

  // ---- stamp: the slam. T 18.90 IS CONTACT (RULED 12-03) ------------------
  ramp('stamp', 'setDrop', 18.60, 18.90, (k) => call(part('stamp'), 'setDrop', k));
  ramp('stamp', 'setSquash', 18.90, 18.96, (k) => call(part('stamp'), 'setSquash', 1 - 0.06 * k));
  ramp('stamp', 'setSquash', 19.36, 19.50, (k) => call(part('stamp'), 'setSquash', 0.94 + 0.06 * k));
  ramp('stamp', 'setDrop', 19.50, 20.40, (k) => call(part('stamp'), 'setDrop', 1 - k));

  // ---- the five print blocks past the 24.5 m clamp (DESIGN §1.4) ----------
  // Driven by setReveal, NEVER by raising tape.uPrintFront past its 24.5 m clamp.
  const reveal = (block: RevealBlock, t0: number, t1: number) =>
    ramp('blocks', 'setReveal', t0, t1, (k) => call(part('blocks'), 'setReveal', block, k));
  // ONE writer for the imprint (ERRATA 2026-12-04 04:38 a). A second ramp here used to call
  // `setImprint(1 - k)` over the same span into the same `reveals.imprint` field: forward the
  // later-added reveal won, backward the threshold won, so the imprint read 1 at every
  // T < 18.9 (printed under the stamp before it slammed) and inverted while scrubbing back.
  reveal('imprint', 18.9, 19.4);
  reveal('entry', ENTRY_T0, ENTRY_T1);
  reveal('result', RESULT_T0, RESULT_T1);
  // The ticks are PER TICK: `setReveal('ticks', k, i)`. One unindexed ramp here used to write
  // index 0 only (`i` defaults to 0), so ticks 1–7 never printed and the K6 aerial was missing
  // seven of its eight time labels.
  for (let i = 0; i < TICK_COUNT; i += 1) {
    const [t0, t1] = tickWindow(i);
    ramp('blocks', 'setReveal', t0, t1, (k) => call(part('blocks'), 'setReveal', 'ticks', k, i));
  }

  // ---- board: rise, digits lock at 24.6, fold flat behind `4c` ------------
  ramp('board', 'setRaise', 21.0, 22.2, (k) => call(part('board'), 'setRaise', overshoot(k, BOARD_OVERSHOOT)));
  ramp('board', 'setLock', 24.6, 24.9, (k) => call(part('board'), 'setLock', k));
  ramp('board', 'setRaise', 27.0, 27.6, (k) => call(part('board'), 'setRaise', 1 - k));

  // ---- plumb: drops T 24.8 -> 25.6, swinging as it goes -------------------
  ramp('plumb', 'setDrop', 24.8, 25.6, (k) => call(part('plumb'), 'setDrop', k, 9 * (1 - k)));

  // ---- finish ribbons: rise behind the cut, target snaps with candle 31 ---
  ramp('finishTapes', 'setRaise', 27.2, 28.0, (k) => call(part('finishTapes'), 'setRaise', k));
  ramp('finishTapes', 'setSnap', CANDLE_31_T, CANDLE_31_T + SNAP_DUR, (k) => call(part('finishTapes'), 'setSnap', k));

  // ---- candles: 40 pops on the STAGGER.candle stagger, then the outcome inks --
  {
    const o = part('candles');
    if (has(o, 'setPopped')) {
      const state = { T: CANDLE_T0 };
      // To the END of the last pop, not `T0 + 40 × stagger`: that is the 41st candle's START,
      // 0.1646 path-s before candle 39 lands, and a finished tween holds its last value — so
      // `setPopped` never saw a T past it and candles 38 and 39 froze part-grown for good.
      const t1 = CANDLE_END_T;
      tl.fromTo(state, { T: CANDLE_T0 }, {
        T: t1, duration: t1 - CANDLE_T0, ease: 'none', onUpdate: () => call(o, 'setPopped', state.T),
      }, CANDLE_T0);
    } else skipped.push('candles.setPopped');
  }

  // ---- outcome inks: ONE ramp, every outcome-coloured prop (§4.8 "First green") ----
  {
    const live = OUTCOME_PARTS.filter((n) => has(part(n), 'setOutcomeInk'));
    for (const n of OUTCOME_PARTS) if (!live.includes(n)) skipped.push(`${n}.setOutcomeInk`);
    if (live.length > 0) {
      const state = { k: 0 };
      tl.fromTo(state, { k: 0 }, {
        k: 1, duration: OUTCOME_T1 - OUTCOME_T0, ease: 'none',
        onUpdate: () => { for (const n of live) call(part(n), 'setOutcomeInk', state.k); },
      }, OUTCOME_T0);
    }
  }

  // ---- the gate's counter follows the board's digits ----------------------
  ramp('gate', 'setCounter', 24.6, 24.9, (k) => call(part('gate'), 'setCounter', 0, k));

  tl.data = { skipped, labels: ladder.chapters.map((c) => c.id), duration: last.t1 };
  tl.pause(0);
  return tl;
};

/** `setData` fan-out, for the one place a world has to push live digits into the props. */
export function pushData(parts: Record<string, unknown>, d: IntroData): void {
  for (const name of ['blocks', 'board']) {
    const o = parts[name];
    if (has(o, 'setData')) call(o, 'setData', d);
  }
}
