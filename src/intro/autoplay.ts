/**
 * src/intro/autoplay.ts — `?autoplay=1`, the demo-recording mode. Owner `auto`. DESIGN §4.16,
 * §9.5; ERRATA 2026-12-05 09:15 ("?autoplay=1"), 2026-12-05 15:40 ("Autoplay data",
 * "Autoplay length", "4b pause frame"), 2026-12-06 01:55 ("Autoplay pauses and the notes").
 *
 * RECORDING URL: `/?autoplay=1`, opened cold (no `#hash`, not a return from /app), at 1920 × 1080
 * or 1440 × 900. Nothing else in the query. NOT `&shot=1`: shot mode freezes the figures
 * (`RoadWorld`: `setDrift(false)` and no `figure.update`), skips the loader and runs Lenis at
 * lerp 1, so a shot recording has statues for people, and pins data that never reads LIVE.
 * `?autoplay=1` reads the live feed (below). Add `&dev=1` for `__rcpt` while measuring; it changes
 * nothing else.
 *
 * RECORDING PROCEDURE. Start the recorder, load the URL, and keep your hands off once the paper
 * starts to move. The loader (about 6 s from the load to the first move) is safe: input before
 * its unlock is ignored, so a click to focus the window, or the recorder's own shortcut, cannot
 * cancel the take. Once the run moves, any wheel, touch, click or key stops it for good (by
 * design: the reader takes over); a bare modifier, a Cmd/Ctrl chord and a mouse move do not. A
 * stopped run says so in the console (`[intro] ?autoplay=1 stopped by …`), and
 * `window.__rcptAutoplay.phase` reads `stopped`. The console also gets one `[intro]` line at the
 * unlock when the take starts on anything but live data and board rows.
 *   1. Warm the server first: open `/api/intro` in another tab and reload it until it answers in
 *      under 1.5 s (the Network panel's time). Its first reads after a deploy or a restart run up
 *      to the route's 2.0 s per-source cap, and the loader's CLOCK line gives up 2.0 s after the
 *      loader opens: an answer that lands later prints "CLOCK ........ FALLBACK" over a live MARK
 *      (auto2 checker r1). The page's own first answer takes about 1.2 – 1.4 s on a warm local
 *      server; under load it can still miss, which step 3 catches.
 *   2. Take. Once it moves, `__rcptAutoplay.data.phase` should read `live` (the LIVE chip, the
 *      Phoenix mark) and `__rcptAutoplay.board` `rows` (the LEADERBOARD ply's rows): on a seeded
 *      deploy that is the seeded EXAMPLE rows; `skeleton` means the board read has not answered.
 *      After the take, `__rcptAutoplay.feed` must be `[[0, 'live']]`: any later entry (`cache`,
 *      the STALE chip; `fallback`) is a poll that missed on camera, even if it is live again by
 *      the end (one local 1440 take showed STALE at 5b and the aerial): retake.
 *   3. Check the loader: `__rcptAutoplay.lines` must hold `CLOCK OK`. `CLOCK FALLBACK` beside a
 *      live `data` is a slow first answer, not an outage: the take is not honest on camera, retake.
 *   4. Check the pauses: `__rcptAutoplay.rests` lists each pause's `held` (s waited for a note) and
 *      its counted rest `t0` → `t1`. Desktop holds 0 s everywhere; the phone artboard holds its 3b
 *      and 4b bands for their notes (≈ 0.4 s and 1.2 s at 390 × 844). A `held` of 2.5 s is the
 *      cap: that note never wrote, retake.
 *
 * WHAT IT DOES, in order:
 *   data     the LIVE feed, exactly as `/` reads it (ERRATA 2026-12-05 15:40 "Autoplay data",
 *            §4.16 amended): the one 5 s poll of /api/intro, so the HUD and the loader's MARK line
 *            print the real Phoenix SOL-PERP mark under LIVE, the HUD's slot tape the live slot,
 *            every card what it prints on `/`, and the LEADERBOARD ply the same board as `/` (rows,
 *            or skeleton rows while unread; the empty line only when the server confirms an empty
 *            board). The pinned `?shot` values (`INTRO_SHOT`: the example call's clock and its
 *            EXAMPLE slot stand-in, src/stage/exampleCall.ts; the mark prints the dash) stand in only where the live read fails, and then read FALLBACK,
 *            never LIVE (`setIntroStandIn(INTRO_SHOT)`, useIntroData's `standInFeed`): while
 *            /api/intro has never answered. Nothing is pinned before the poll goes: the stand-in
 *            is registered when the visit opens (`useAutoplayVisit`), but `standInFeed` returns
 *            the poll's own feed until a poll has FAILED with no answer ever landed. Once any
 *            answer has landed the run prints the poll's own feed, as `/` does: an outage after
 *            live reads prints the dashes, never a pinned slot behind the live one. The
 *            never-reached feed is relabelled FALLBACK only after the loader's CLOCK line has
 *            given its verdict on it (`standInBehindClock`), so an unreachable /api/intro prints
 *            "CLOCK ........ FALLBACK", never OK, and whatever reads the feed at that settle
 *            reads the same pinned values as the HUD. The seed 0x52435054 is the textures' default
 *            seed (`WORLEY_SEED`, `GRAIN_SEED`); the example's candles are real one-minute
 *            candles (exampleCall.ts), not `STORY_SEED`'s walk. Only a cold entry stands in; a
 *            hash or a return visit is a plain `/` visit.
 *   pointer  parked at the hole's centre: `world.setParallax(false)` is exactly the rig's
 *            `nx = ny = 0`, the hole-relative pointer at the hole's centre (Stage.ts `onPointer`).
 *            The cursor and the HUD crosshair (hairlines and T · P readout) stay hidden from the
 *            arm to the end of the run, whatever the mouse does, so a nudged mouse cannot print a
 *            crosshair over a one-take recording whose pointer is parked.
 *   humans   head drift on: the default, untouched (only `?shot` turns it off).
 *   scroll   the loader plays as on any cold visit; on its `unlock` cue the run starts and drives
 *            LENIS — `lenis.scrollTo(px, { immediate: true, force: true })` on the loop's one rAF,
 *            at bus priority −0.5, before the ladder samples `lenis.scroll` at 0 — which is the
 *            same door a wheel opens, so the ladder, the Director, every card, band, the HUD and
 *            the plies' ScrollTriggers see exactly a manual scroll.
 *   schedule 0.38 V/s through the ladder; a 1.6 s pause in each of the five beat holds (1b 2b 3b
 *            4b 5b) and at the midpoint of the aerial hold (6h); then the plies and the footer in
 *            §4.16's 22 s, ending at the document's foot. Every start, stop and change of pace is
 *            a 0.3 s linear velocity ramp (a moving average of the piecewise-linear schedule), so
 *            no card types, no candle pops and no hand writes to a dead stop. The ramps are FOLDED
 *            INTO the pauses (ERRATA 2026-12-05 15:40 "Autoplay length"): each pause costs exactly
 *            1.6 s of run time, as §4.16's arithmetic counts it (6 × 1.6 = 9.6 s), easing to rest
 *            over 0.3 s, at rest 1.3 s on the pause's px, easing away over 0.3 s. Desktop at any
 *            size: 17.0 / 0.38 + 6 × 1.6 + 22 + 0.3 = 76.64 s planned (≤ 77.7; 75 ± 4 with 2.36 s
 *            of headroom for frames a loaded machine drops, which the 0.1 s step clamp adds).
 *   pauses   ERRATA 2026-12-06 01:55: a beat pause rests on its card's WRITTEN hand note, not at
 *            the hold's midpoint (where every note still had 0 words written). `noteSchedule`:
 *            the desktop note is scrubbed by scroll (hold p 0.55 – 0.80; 4b's after candle 31's
 *            snap, to p 0.99), so the pause sits just after it: 1b V 4.093 (after the call is typed
 *            and SIGNED, before the slip tears), 2b 6.72, 3b 8.82, 4b 10.793 (RESULT and TARGET HIT
 *            printed), 5b 12.18 (before the ticket tears). The phone's band note writes on the wall
 *            clock, so the pause sits at the same hold p and HOLDS at rest while the open band's
 *            note still writes, or its outcome mark (B4's, B5's COPIED at `COPIED_MARK.at`) is
 *            still to print (`bandHandWriting`, `holdAtPauses`): the counted 1.3 s rest starts
 *            once both are down, so every frame of it shows the whole note and the mark; the hold
 *            is capped at 2.5 s. Moving the pauses costs no run time; the phone's holds add theirs
 *            (73.08 s planned at 390 × 844; one local take after the COPIED wait (introF r18
 *            polish, load 19.4 → 29.7) held 1b 0.20, 3b 0.46, 4b 0.86, 5b 0.33 s and ran 74.96 s).
 *   reduced  the stills path (`prefers-reduced-motion`, `?reduced=1`, the low-end gate) has no
 *            scrubbed entries at all: each reduced chapter is one jump, so every change is the
 *            still's own 0.15 s blink, and it stays on screen as long as its hold does in full
 *            motion (hold / 0.38 V/s, + 1.6 s for the six paused holds); 7b stops twice (the
 *            manifesto, then the proof card), the flow stops at each ply and the footer. 54.8 s.
 *            The stills path draws no hand notes (IntroStills / StillLayer), so no pause waits.
 *            With no loader in front of it, it starts when the first poll settles (≤ 4.5 s), so
 *            its first still already prints the live mark; input before that hands the page back.
 *   input    once running, any wheel, touch, pointer press or key (a bare modifier, or a Cmd/Ctrl
 *            chord such as the recorder's own shortcut, excepted) stops it AT ONCE, a hold
 *            included: the driver unhooks in the capture phase, before Lenis reads the same event,
 *            so that event already scrolls from where the run stood. Lenis is never stopped or
 *            locked by the run, and every jump is `immediate`, so there is no animation left in
 *            flight to fight the reader. Before the unlock the loader holds the page and nothing
 *            is being driven, so input there is ignored (the procedure above).
 *   scope    only on `/` with `autoplay=1` exactly, on a cold entry; never on /app, the share or
 *            OG routes (nothing outside the intro imports this module).
 *
 * `window.__rcptAutoplay` (only while the flag is on) exposes `phase`, `board` (`rows`, `skeleton`
 * or `empty`: what the LEADERBOARD ply draws), `data` (the feed's phase, slot and mark as printed),
 * `lines` (the loader's settled lines, `CLOCK OK`), the plan, `held` and `rests` (the pauses as
 * the run met them), `feed` (the feed's phase on every change while the run moved), and a
 * per-frame log of `[t, px, V]` for the measurement harness. Nothing in the app reads it.
 */
import { useLayoutEffect } from 'react';
import { INTRO_SHOT } from '@/stage/types';
import type { Bus, Chapter, ChapterId, IntroData, LoadRegistry, Mode } from '@/stage/types';
import {
  boardOf, getIntroFeed, getIntroFeedRaw, markOf, setIntroStandIn, subscribeIntro, type BoardView, type IntroPhase,
} from '@/intro/useIntroData';
import { firstPoll, readIntroBoot } from '@/intro/fx/introBoot';
import { B4_RESULT_DESKTOP, MOBILE_LADDER, pOfIn } from '@/intro/bandSchedule';
import { CANDLE_31_T, SNAP_DUR } from '@/stage/timeline/chapters';
import { COMPOSER_TIMING, composerSchedule } from '@/intro/ComposerCard';

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------

export const AUTOPLAY = {
  /** DESIGN §4.16: the ladder's pace. */
  speedV: 0.38,
  /**
   * DESIGN §4.16: the run time each pause costs. The ramps are folded into it (ERRATA 2026-12-05
   * 15:40 "Autoplay length"): `rampS` easing to rest, `pauseS − rampS` at rest, then the ease away
   * overlaps the next leg's first `rampS`, exactly as every other change of pace does.
   */
  pauseS: 1.6,
  /** Width of every velocity ramp (start, stop, change of pace). Folded into the pauses. */
  rampS: 0.3,
  /** DESIGN §4.16: the plies and the footer, from V 17.0 to the document's foot. */
  flowS: 22,
  /** A frame longer than this (a hidden tab, a stall) advances the schedule by this much only. */
  maxStepS: 0.1,
  /**
   * How far past its note's last stroke a beat pause rests, in V (0.05 s at 0.38 V/s), so the ring
   * is closed on the rest's first frame; never more than half the room left in the hold.
   */
  noteMarginV: 0.02,
  /**
   * The longest a pause holds, before its counted rest, for a hand that writes on the WALL CLOCK
   * (the mobile band's note) and is still writing when the scroll comes to rest. A cap, so a note
   * that never writes cannot stall a take; a hold at the cap is a broken take (the procedure).
   */
  maxHoldS: 2.5,
} as const;

/** The five beat holds and the aerial hold (DESIGN §4.16: "six pauses"). */
export const PAUSE_CHAPTERS: readonly ChapterId[] = ['1b', '2b', '3b', '4b', '5b', '6h'];

/**
 * The Auditor's marginalia on a beat card writes over hold p 0.55 – 0.80 (DESIGN §4.4; BeatCard's
 * `NOTE_P`, which Marginalia scrubs by scroll). Mirrored here, pinned to BeatCard's source by the test.
 */
export const NOTE_WRITE_P = [0.55, 0.8] as const;

/**
 * Beat 5's copy ticket tears at hold p 0.90 (IntroExperience's `<CopyTicket tearP={0.9}>`, CopyTicket
 * §4.9). Mirrored here, pinned to IntroExperience's source by the test.
 */
export const TICKET_TEAR_P = 0.9;

/**
 * Where a paused hold rests, in its hold p: after `done` (its card's hand note has written, and
 * whatever the card prints with it has landed) and before `before` (the card starts to leave;
 * default the hold's end).
 */
export interface PauseRest { done: number; before?: number }

/** Per paused hold; a hold not in it rests at its midpoint (DESIGN §4.16). */
export type NoteSchedule = Partial<Record<ChapterId, PauseRest>>;

/**
 * ERRATA 2026-12-06 01:55 "Autoplay pauses and the notes": each beat pause rests on its card's
 * written note, never on a card still printing.
 *
 * desktop  the beat card's marginalia is scrubbed by scroll (words, margin arrow, then the ring, all
 *          inside NOTE_WRITE_P): a scrubbed note cannot write while the scroll rests, so the pause
 *          sits after it. 4b's note writes after candle 31's snap instead (bandSchedule's
 *          `B4_RESULT_DESKTOP.writeP`, done at hold p 0.99, V 10.786), with RESULT and TARGET HIT
 *          printed before it.
 * mobile   the band's note writes on the WALL CLOCK once its band is out (MobileBand's `.mb-hand`):
 *          resting at the same hold p gives it its time at 0.38 V/s, and the run's hold
 *          (`noteWriting`) covers what is left. 4b's band holds its note until the result releases
 *          at candle 31's snap (`B4_RESULT_MOBILE_V`, V 9.386, hold p 0.74) and writes it 0.75 s on;
 *          the rest waits for the snap to LAND (T 31.9, hold p 0.881, + 0.02: p 0.901, V 9.6012), so the
 *          pause frame is the landed candle, not one mid-snap (r18).
 * both     1b's call is typed by scroll over the same hold (ComposerCard / MobileComposer, on
 *          `COMPOSER_TIMING`): the field ends "· 24H" at p 0.85 and SIGNED has printed by p 0.894;
 *          the slip tears from p 0.94. Resting at the note's p 0.80 caught the field at "· 2", so
 *          1b rests between the stamp and the tear. 5b rests before its ticket tears (p 0.90); on
 *          the phone its band's COPIED prints on the wall clock 2.85 s after the band opens, so the
 *          run's hold waits for that mark as well (`bandHandWriting`, `markPrinted`).
 * reduced  none: the stills path draws no hand notes (IntroStills / StillLayer), so no pause waits.
 * 6h carries no hand note; it keeps its midpoint.
 */
export function noteSchedule(mode: Mode): NoteSchedule {
  if (mode === 'reduced') return {};
  const note = NOTE_WRITE_P[1];
  const signed = COMPOSER_TIMING.signP + composerSchedule(COMPOSER_TIMING, 1).slamS;
  const beat1: PauseRest = { done: Math.max(note, signed), before: COMPOSER_TIMING.tearP[0] };
  const beat5: PauseRest = { done: note, before: TICKET_TEAR_P };
  let beat4: PauseRest = { done: B4_RESULT_DESKTOP.writeP[1] };
  if (mode === 'mobile') {
    // Rest once candle 31 has SNAPPED, not as it starts to (a18-m4-pause-midsnap): resting at the
    // result's release (T 31.3) held the candle mid-snap for the whole pause. The snap's end
    // (T 31.3 + 0.6), plus 0.02 of the hold so the rest frame is the landed candle, on a 0.001 p
    // grid (p 0.901) so the pause V is an exact decimal.
    const snapped = Math.ceil((pOfIn(MOBILE_LADDER, '4b', CANDLE_31_T + SNAP_DUR) + 0.02) * 1000) / 1000;
    beat4 = { done: Math.max(note, snapped) };
  }
  return { '1b': beat1, '2b': { done: note }, '3b': { done: note }, '4b': beat4, '5b': beat5 };
}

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

/**
 * The six pause points, in ladder order. A hold in `notes` rests `noteMarginV` past its `done`
 * (never more than half the room before its `before`), and never before the hold's midpoint; a
 * hold not in it (6h, or no schedule at all) rests at its midpoint (DESIGN §4.16).
 */
export function pausePoints(
  chapters: readonly Pick<Chapter, 'id' | 'v0' | 'v1'>[],
  notes: NoteSchedule = {},
  marginV: number = AUTOPLAY.noteMarginV,
): AutoplayPause[] {
  const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
  return chapters
    .filter((c) => PAUSE_CHAPTERS.includes(c.id))
    .map((c) => {
      const mid = (c.v0 + c.v1) / 2;
      const r = notes[c.id];
      if (!r) return { chapter: c.id, v: +mid.toFixed(6) };
      const len = c.v1 - c.v0;
      const done = c.v0 + clamp01(r.done) * len;
      const before = c.v0 + clamp01(r.before ?? 1) * len;
      return { chapter: c.id, v: +Math.max(mid, done + Math.min(marginV, Math.max(0, before - done) / 2)).toFixed(6) };
    });
}

/** A knot of the raw, piecewise-linear schedule: scroll px at raw time t. */
export interface Knot { t: number; px: number }

export interface PlannedPause extends AutoplayPause {
  px: number;
  /** Run time the scroll comes to rest at `px`, and leaves it. `t1 − t0 === pauseS − rampS`. */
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
  /** Where each paused hold's note is done (`noteSchedule(mode)`); none: every pause at its midpoint. */
  notes?: NoteSchedule;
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
  for (const p of pausePoints(o.chapters, o.notes)) {
    const at = p.v * o.rvhPx;
    travel(at, (at - px) / speed);
    // The raw plateau IS the pause (the ramps folded in): the moving average spends its first w
    // easing to rest, so the scroll rests for pauseS − w and the pause costs pauseS of run time.
    const plateau = Math.max(pauseS, w);
    pauses.push({ ...p, px: at, t0: t + w, t1: t + plateau });
    t += plateau;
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
 * 0 with zero velocity, rests exactly on each pause's px for `pauseS − rampS`, ends at `endPx` at
 * `total`.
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

/**
 * One pause as the run met it, in RUN time (holds included): `held` s waited at rest for a wall-clock
 * note before the counted rest, which ran `t0` → `t1` (null until it begins).
 */
export interface AutoplayRest { chapter: ChapterId; held: number; t0: number | null; t1: number | null }

export interface AutoplayStatus {
  readonly phase: AutoplayPhase;
  /** Why it stopped: `input:<type>`, `dispose`. */
  readonly reason: string | null;
  /** Run time: the plan's schedule time plus `held`. */
  readonly elapsed: number;
  /** Seconds the pauses have held for a note, in all (0 on desktop: its notes are scrubbed). */
  readonly held: number;
  readonly rests: readonly AutoplayRest[];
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
  /** Where each paused hold's note is done (`noteSchedule(mode)`). */
  notes?: NoteSchedule;
  /**
   * Asked when the scroll comes to rest at a pause, and every frame it holds there: true while that
   * hold's hand note is still to write on the wall clock (the DOM glue's `bandHandWriting`). The
   * counted rest (`pauseS − rampS`) starts only once it reads false, or after `maxHoldS`.
   */
  noteWriting?: ((chapter: ChapterId) => boolean) | null;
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

/**
 * The hold at the pauses (ERRATA 2026-12-06 01:55: "or the pause holds until it has"), pure. Given
 * the schedule time `s` a frame would draw (run time less what the run has held so far), it walks
 * every pause whose rest has begun (`s ≥ t0`, the scroll at rest on its px) and not yet been
 * released: while that pause's note still writes, and its hold is under `capS`, the frame holds
 * at `t0` and the time is added to its hold; once the note is written (or the cap is spent) the
 * pause is released and its counted rest, `t0` → `t1` of the plan, runs in full from then. Returns
 * the schedule time to draw; mutates `st` (`k` the next pause to release, `held` in all, `rests`).
 * Between `t0` and `t1` the scroll is exactly on the pause's px, so a held frame moves nothing.
 */
export function holdAtPauses(
  pauses: readonly PlannedPause[],
  s: number,
  runT: number,
  st: { k: number; held: number; rests: AutoplayRest[] },
  writing: (chapter: ChapterId) => boolean,
  capS: number = AUTOPLAY.maxHoldS,
): number {
  let at = s;
  while (st.k < pauses.length && at >= pauses[st.k].t0) {
    const pz = pauses[st.k];
    const rest = st.rests[st.k] ?? (st.rests[st.k] = { chapter: pz.chapter, held: 0, t0: null, t1: null });
    const room = capS - rest.held;
    if (room > 1e-9 && writing(pz.chapter)) {
      const add = Math.min(at - pz.t0, room);
      rest.held += add;
      st.held += add;
      at -= add;
      if (rest.held < capS - 1e-9) return at;
    } else if (rest.held > 0 && room > 1e-9) {
      // Held, and the note is seen written on THIS frame: the counted rest starts now, not one
      // frame back, so every frame of it shows the written note.
      const add = Math.min(at - pz.t0, room);
      rest.held += add;
      st.held += add;
      at -= add;
    }
    // Released: the counted rest began `at − t0` ago in schedule time, which is run time too now.
    rest.t0 = +(runT - (at - pz.t0)).toFixed(4);
    rest.t1 = +(rest.t0 + (pz.t1 - pz.t0)).toFixed(4);
    rest.held = +rest.held.toFixed(4);
    st.k += 1;
  }
  return at;
}

/** The full-motion run: drives Lenis on the loop's rAF. */
export function createAutoplay(d: AutoplayDeps): AutoplayController {
  let phase: AutoplayPhase = 'armed';
  let reason: string | null = null;
  let elapsed = 0;
  let tPrev: number | null = null;
  const log: AutoplayLog = { t: [], px: [], V: [] };
  const hold = { k: 0, held: 0, rests: [] as AutoplayRest[] };
  const writing = (ch: ChapterId) => d.noteWriting?.(ch) ?? false;
  let cache: { rvh: number; max: number; plan: AutoplayPlan } | null = null;
  const plan = (): AutoplayPlan => {
    const rvh = d.rvh.px();
    const max = d.lenis.limit;
    if (!cache || cache.rvh !== rvh || cache.max !== max) {
      cache = { rvh, max, plan: planAutoplay({ chapters: d.chapters, totalV: d.totalV, rvhPx: rvh, maxPx: max, notes: d.notes }) };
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
    get held() { return hold.held; },
    rests: hold.rests,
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
        const s = holdAtPauses(p.pauses, elapsed - hold.held, elapsed, hold, writing);
        const px = autoplayPx(p, s);
        d.lenis.scrollTo(px, { immediate: true, force: true });
        log.t.push(+elapsed.toFixed(4));
        log.px.push(+px.toFixed(2));
        log.V.push(+(px / Math.max(d.rvh.px(), 1)).toFixed(4));
        if (s >= p.total) {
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

/**
 * The stills path's start. It has no loader to wait behind, so the run starts once `settled` does
 * (introBoot's `firstPoll`: the first poll's answer or failure, at most 4.5 s), and its first
 * still prints the live mark under LIVE, not SYNC's dashes. The controller's clock starts at
 * `start()`, so the plan's timing is measured from then and is unchanged. A reader's hand during
 * the wait stops the run at once (nothing has moved yet, and nothing will); the controller's own
 * listener only hears a RUNNING run. Returns the cancel.
 */
export function startWhenSettled(
  ctl: Pick<StillsController, 'phase' | 'start' | 'stop'>,
  settled: Promise<void>,
  target: EventTarget,
  onStart?: () => void,
): () => void {
  let gone = false;
  const off = listen(target, (e) => {
    if (ctl.phase === 'armed' && isHandoverInput(e as KeyboardEvent)) ctl.stop(`input:${e.type}`);
  });
  void settled.then(() => {
    off();
    if (gone || ctl.phase !== 'armed') return;
    onStart?.();
    ctl.start();
  });
  return () => {
    gone = true;
    off();
  };
}

// ---------------------------------------------------------------------------
// the data: the live feed, the pinned `?shot` values standing in while it is unreached (pure + glue)
// ---------------------------------------------------------------------------

/** The stand-in decision: the flag, and a cold entry (a hash or a return is a plain `/` visit). */
export function standsIn(requested: boolean, entryKind: string | null | undefined): boolean {
  return requested && entryKind === 'cold';
}

/** What the run prints, as the measurement harness and the operator read it. */
export interface AutoplayData {
  /** The feed's phase as printed: `live` (LIVE chip), `cache` (STALE), `fallback` (FALLBACK)… */
  phase: IntroPhase;
  /** The slot the feed carries, as the HUD's slot tape prints it (0: the dashes). */
  slot: number;
  /** The SOL-PERP mark as printed: the figure, or null for the dash. */
  mark: number | null;
  markState: 'live' | 'stale' | 'absent';
  /** Whether the pinned `?shot` values stand in (only while /api/intro is unreached: both true). */
  standIn: { slot: boolean; all: boolean };
}

/** Pure: the debug global's `data` from the feed the reader sees and the poll's own. */
export function describeData(
  seen: { phase: IntroPhase; data: { slot: number }; liveMark: number | null },
  raw: { phase: IntroPhase; data: { slot: number } },
): AutoplayData {
  const m = markOf(seen as Parameters<typeof markOf>[0]);
  return {
    phase: seen.phase,
    slot: seen.data.slot,
    mark: m.value,
    markState: m.state,
    standIn: { slot: seen.data.slot !== raw.data.slot, all: raw.phase === 'error' && seen.phase !== 'error' },
  };
}

// ---------------------------------------------------------------------------
// DOM glue: the stand-ins, the arm, the cursor, the debug global
// ---------------------------------------------------------------------------

/**
 * Stand `pin` in at once, but relabel a never-reached feed FALLBACK only once the loader's CLOCK
 * line has given its verdict. The CLOCK line asks ONCE, at the first settle, whether /api/intro
 * was reached (`phase === 'error'`); when it asked the feed a reader sees, a stand-in already
 * relabelled `fallback` answered for the poll, and the loader printed "CLOCK ........ OK" for a
 * clock it never reached (auto2 checker r1, fail1440-loader.png). introBoot now asks the poll's
 * own feed (`getIntroFeedRaw`, r11); this order stays as the second guard. The pinned VALUES are
 * in from the start, so whatever reads the feed at that settle (IntroExperience's story) reads the
 * same pinned values as the HUD. The relabel lands in the same task as the settle (the verdict's
 * promise chain), before any paint, or at the line's 2.0 s timeout while the feed still loads;
 * the chip never shows OFFLINE.
 * Returns the release (the stand-in itself stays; the caller removes it).
 */
export function standInBehindClock(
  registry: Pick<LoadRegistry, 'onSettle'>,
  set: (pin: IntroData | null, o?: { relabel?: boolean }) => void,
  pin: IntroData,
): () => void {
  let done = false;
  set(pin, { relabel: false });
  return registry.onSettle((line) => {
    if (line !== 'CLOCK' || done) return;
    done = true;
    set(pin);
  });
}

/** Set by IntroRoot once the visit is open: a hash or a return re-enters; only a cold entry plays. */
let armedEntry: string | null = null;
let standInHolders = 0;

/**
 * IntroRoot's hook, both halves in LAYOUT effects, which all run before any passive effect:
 *  - the data: under the flag, on a cold entry, the pinned `?shot` values stand in while
 *    /api/intro has never answered (useIntroData's `standInFeed`), relabelled FALLBACK once the
 *    loader's CLOCK line has given its verdict (`standInBehindClock`). The poll is the page's own,
 *    started by IntroExperience as on `/`. The entry is the visit's own (`readIntroBoot`, the
 *    object IntroRoot reads: on the hydrating render IntroRoot still holds the server's null). The
 *    release waits a task and only fires with no holder left, so a StrictMode re-run or the next
 *    visit keeps it, and the store is plain again when the intro is really gone (the hand-off
 *    hides `/` in an `Activity`, which runs this cleanup);
 *  - the arm: the visit's entry kind, so IntroStills' own effect (a child's, in the same commit
 *    as the boot) already sees it.
 */
export function useAutoplayVisit(entryKind: string | null | undefined): void {
  useLayoutEffect(() => {
    const boot = readIntroBoot();
    if (!requestedHere() || !standsIn(true, boot.start.entry.kind)) return undefined;
    standInHolders += 1;
    const off = standInBehindClock(boot.start.registry, setIntroStandIn, INTRO_SHOT);
    return () => {
      off();
      standInHolders -= 1;
      window.setTimeout(() => {
        if (standInHolders > 0) return;
        setIntroStandIn(null);
      }, 0);
    };
  }, []);
  useLayoutEffect(() => {
    armedEntry = entryKind ?? null;
    return () => { armedEntry = null; };
  }, [entryKind]);
}

/**
 * Whether a hand's wipe (`.r-hand-wipe`, Hand.tsx / MobileBand.tsx) has written its line, from its
 * computed `clip-path` and whether a transition or animation still runs on it. Pure. Written: no
 * wipe in flight, and the right inset open (≤ 0, `none`, or a one-value `inset(-0.3em)`). A held
 * note (`data-pend`: right 100 %) and a wipe still in its delay or mid-stroke (a `calc()` right)
 * are not.
 */
export function wipeWritten(clipPath: string, running: boolean): boolean {
  if (running) return false;
  const cp = clipPath.trim();
  if (cp === '' || cp === 'none') return true;
  const m = /^inset\((.*)\)$/.exec(cp);
  if (!m) return true;
  const args: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of m[1].trim()) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (/\s/.test(ch) && depth === 0) { if (cur) args.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) args.push(cur);
  const right = args[1] ?? args[0];
  if (!right || right.startsWith('calc(')) return false;
  const n = parseFloat(right);
  return Number.isFinite(n) && n <= 0;
}

/** The beat a paused hold belongs to (`'4b'` → 4), or null for a hold that is not a beat's (6h). */
export function beatOfHold(chapter: ChapterId): number | null {
  const m = /^([1-5])b$/.exec(chapter);
  return m ? Number(m[1]) : null;
}

/**
 * The DOM glue's `noteWriting`: true while the OPEN mobile band of `chapter`'s beat has a hand note
 * that is still to write (MobileBand's `.mb-hand`, written on the wall clock after its band is out,
 * or held under `data-pend` until 4b's result releases), or a mark beside its title still to print
 * (`.mb-outcome`: B4's outcome, B5's COPIED; `markPrinted`). Desktop draws no band (its marginalia is
 * scrubbed by scroll and is placed before the pause), a hold that is not a beat's waits on nothing,
 * and a band that is not this beat's, or has neither, is not waited for.
 *
 * The mark (introFc r18, QA A5): B5's COPIED prints 2.85 s into its band (`COPIED_MARK.at`), after
 * its note has written (1.4 s + 0.72 s), so a rest that waited on the note alone ended before it:
 * neither the first nor the last frame of the 5b pause showed COPIED at 390 × 844.
 */
export function bandHandWriting(
  chapter: ChapterId,
  root: Pick<ParentNode, 'querySelector'> = document,
  clipOf: (el: Element) => string = (el) => getComputedStyle(el).clipPath,
  opacityOf: (el: Element) => string = (el) => getComputedStyle(el).opacity,
): boolean {
  const n = beatOfHold(chapter);
  if (n === null) return false;
  const band = root.querySelector(`[data-r-mobile-band][data-open="1"][data-beat="${n}"]`);
  if (!band || band.getBoundingClientRect().height <= 0) return false;
  const wipe = band.querySelector('.mb-hand .r-hand-wipe');
  if (wipe && !wipeWritten(clipOf(wipe), inFlight(wipe))) return true;
  const mark = band.querySelector('.mb-outcome');
  return !!mark && !markPrinted(opacityOf(mark), inFlight(mark));
}

/** A transition or animation on `el` is running, or waiting on its delay. */
function inFlight(el: Element): boolean {
  return typeof el.getAnimations === 'function' && el.getAnimations().some((a) => a.playState === 'running' || a.pending);
}

/**
 * Whether a band's mark (`.mb-outcome`, MobileBand `.mb-stamp`) has printed, from its computed
 * opacity and whether its print still runs. Pure. Printed: nothing in flight and fully inked. A
 * mark held under `data-pend` (opacity 0) or one in its delay or mid-print is not.
 */
export function markPrinted(opacity: string, running: boolean): boolean {
  if (running) return false;
  const o = parseFloat(opacity);
  return !Number.isFinite(o) || o >= 0.999;
}

/**
 * The feed's phase as the take printed it, logged on every change while the run moves: the LIVE
 * chip can drop to STALE (`cache`: one poll missed, or the server held its last read) and back
 * between two pauses, which `data` (the phase NOW) cannot show after the take. `[run t, phase]`,
 * starting with the phase at the unlock (`mark`). Pure but for the injected store.
 */
export function watchFeedPhases(
  subscribe: (fn: () => void) => () => void,
  phaseNow: () => IntroPhase,
  runTime: () => number | null,
): { log: Array<[number, IntroPhase]>; mark(): void; off(): void } {
  const log: Array<[number, IntroPhase]> = [];
  const note = () => {
    const t = runTime();
    if (t === null) return;
    const ph = phaseNow();
    if (log.length === 0 || log[log.length - 1][1] !== ph) log.push([+t.toFixed(2), ph]);
  };
  const off = subscribe(note);
  return { log, mark: note, off };
}

const boardNow = (): BoardView => boardOf(getIntroFeed());
const dataNow = (): AutoplayData => describeData(getIntroFeed(), getIntroFeedRaw());

/**
 * The loader's lines as the registry settled them, `CLOCK OK` or `CLOCK FALLBACK` (the operator's
 * check after a take; MARK prints the mark itself, see Loader.tsx). Read from the visit open at
 * the arm, never by reopening one.
 */
function linesOf(): () => string[] {
  const reg = readIntroBoot().start.registry;
  return () => reg.settled().map((s) => `${s.line} ${s.label}`);
}

interface DebugGlobal {
  readonly phase: AutoplayPhase | 'declined';
  readonly reason: string | null;
  readonly board?: BoardView;
  readonly data?: AutoplayData;
  readonly lines?: string[];
  readonly plan?: unknown;
  readonly held?: number;
  readonly rests?: readonly AutoplayRest[];
  readonly feed?: ReadonlyArray<[number, IntroPhase]>;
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
  /** The artboard's ladder; its `at()` names the mode, and so the note schedule. */
  ladder: { chapters: readonly Chapter[]; totalV: number; at(V: number): { mode: Mode } };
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
  const lines = linesOf();
  const ctl = createAutoplay({
    bus: w.bus,
    lenis: w.lenis,
    chapters: w.ladder.chapters,
    totalV: w.ladder.totalV,
    rvh: w.rvh,
    notes: noteSchedule(w.ladder.at(0).mode),
    noteWriting: (ch) => bandHandWriting(ch),
    parallax: (on) => w.world.setParallax(on),
    keepParked: Boolean((window as unknown as { __parkPointer?: unknown }).__parkPointer),
    target: window,
    html: document.documentElement,
    onPhase: cursor,
  });
  const feed = watchFeedPhases(subscribeIntro, () => getIntroFeed().phase, () => (ctl.phase === 'running' ? ctl.elapsed : null));
  expose({
    get phase() { return ctl.phase; },
    get reason() { return ctl.reason; },
    get board() { return boardNow(); },
    get data() { return dataNow(); },
    get lines() { return lines(); },
    get plan() { return ctl.plan(); },
    get held() { return ctl.held; },
    rests: ctl.rests,
    feed: feed.log,
    log: ctl.log,
    stop: () => ctl.stop('api'),
  });
  return {
    get phase() { return ctl.phase; },
    get reason() { return ctl.reason; },
    get elapsed() { return ctl.elapsed; },
    get held() { return ctl.held; },
    rests: ctl.rests,
    log: ctl.log,
    plan: ctl.plan,
    start: () => {
      if (ctl.phase === 'armed') noteStart();
      ctl.start();
      feed.mark();
    },
    stop: (r) => ctl.stop(r),
    dispose: () => {
      feed.off();
      ctl.dispose();
      cursor('stopped');
      expose(null);
    },
  };
}

/** The operator's one line at the unlock, only when the take would not print live values. */
function noteStart(): void {
  const d = dataNow();
  const b = boardNow();
  if (d.phase === 'live' && b === 'rows') return;
  console.info(`[intro] ?autoplay=1 starts with data ${d.phase}${d.standIn.all ? ' (pinned stand-ins: /api/intro unreachable)' : d.standIn.slot ? ' (pinned slot)' : ''}, board ${b}`);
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
  const lines = linesOf();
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
    get board() { return boardNow(); },
    get data() { return dataNow(); },
    get lines() { return lines(); },
    plan,
    jumps: ctl.jumps,
    stop: () => ctl.stop('api'),
  });
  const cancel = startWhenSettled(ctl, firstPoll(), window, noteStart);
  return () => {
    cancel();
    ctl.dispose();
    cursor('stopped');
    expose(null);
  };
}
