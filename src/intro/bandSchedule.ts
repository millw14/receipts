/**
 * src/intro/bandSchedule.ts — WHEN the intro's DOM copy may print, against the picture. Owner introO.
 *
 * Art pass 2026-12-04 22:20 (ERRATA "Intro DOM, for the round after introN"): the mobile bands ran
 * ahead of the picture — the composer SIGNED before the Caller was in the hole, "Stamped on Solana"
 * while the Caller still was, TARGET HIT before candle 31's snap — and the desktop beat-4 card
 * read its RESULT before the snap too. Every threshold here is read from the ladder (src/stage/
 * timeline), never typed as a V, so a camera lane moving a chapter moves these with it.
 */
import type { ChapterId } from '@/stage/types';
import { CANDLE_31_T, SNAP_DUR } from '@/stage/timeline/chapters';
import { HOLD_OUT_V, createLadder, vOfT } from '@/stage/timeline/ladder';
import { MANIFESTO_SCREEN_P } from './ManifestoTape';

/**
 * Art pass 2026-12-04 22:20: "each band switches at ≥ 60 % of its approach chapter", so a band's
 * copy never runs ahead of the picture (the composer was SIGNED before the Caller was in the hole).
 * Until the switch the previous beat's band holds — ERRATA 14:55's "no stop shows a blank lower
 * band" — and the two cross at the switch, the new paper feeding up over the old.
 */
export const BAND_SWITCH_P = 0.6;
/** Open from `approach` p ≥ 0.6 (or from the band's first chapter when null) to `next` p < 0.6. */
export const bandWindow = (approach: ChapterId | null, next: ChapterId | null) => (ch: ChapterId, p: number): boolean =>
  ch === approach ? p >= BAND_SWITCH_P : ch === next ? p < BAND_SWITCH_P : true;

/**
 * From this chapter on no band moves or reprints (art pass 2026-12-04 22:20, "the mobile band
 * freezes once 7b starts"; introO checker: no band text change or slide after 7b's start V). A band
 * that is still open, or still feeding down, when the reader reaches it (a keyboard jump from 5b,
 * a fast flick past 7c) is snapped shut on that frame instead of leaving over the manifesto.
 */
export const BAND_FREEZE_FROM: ChapterId = '7b';

/**
 * One Director frame of a band (MobileBand's useBandToggle), pure so a test can drive it: whether
 * the band wants to be open, and whether it is shut on the frame (`data-snap`: no feed-down, no
 * un-burn). `late`: this frame's chapter is at or past BAND_FREEZE_FROM; `prev`: the last frame's.
 *
 * A close is shut on the frame when this frame is late (nothing in a band moves from 7b on), AND
 * when the band closes on the frame that carries the reader OUT of the late chapters. The spike's
 * band holds open over the end of 7b and under the plies (ERRATA 2026-12-05 09:15); a nav row or a
 * Shift+Tab from there lands in ① or ⑤ in one frame, and keyed to that frame's chapter alone the
 * close played its 1 s feed-down over the chapter it landed on, "Proven, not promised." over band 1
 * for 200–1000 ms at 390 × 844 (introPc). A band closes in the late chapters only with a snap, so
 * one more frame of it costs nothing anywhere else.
 */
export function bandFrame(
  cfg: { readonly chapters: ReadonlySet<string>; readonly openAt?: (ch: ChapterId, p: number) => boolean },
  prev: { readonly open: boolean; readonly late: boolean },
  ch: ChapterId,
  p: number,
  late: boolean,
): { open: boolean; snap: boolean } {
  const open = cfg.chapters.has(ch) && (cfg.openAt ? cfg.openAt(ch, p) : true);
  return { open, snap: late || (prev.late && prev.open && !open) };
}

/**
 * The spike's band, in two showings.
 *
 * 1. The pre-show: up from 7c p 0.6 (its approach, the rule above) and down again before 7b
 *    starts. It gives the hole to the manifesto (§4.12): on a 360 × 640 phone the tape's 21 rows at
 *    the receipt role's 12 px floor need 480 px under the HUD tape, so the band and the tape cannot
 *    share the height. Its yield (0.4 s, MOBILE_BAND_YIELD_S) starts at SPIKE_YIELD_P of 7c, which
 *    leaves the 0.4 s about 0.06 V of 7c's 0.40 at a steady scroll; a faster reader meets the snap
 *    at 7b's start (BAND_FREEZE_FROM).
 * 2. The return (ERRATA 2026-12-05 09:15, option (a)): once the manifesto has dropped out of the
 *    frame (SPIKE_RETURN_P of 7b, the tape's own screen span's end) the band feeds back in ONCE,
 *    already printed — from 7b on its print is frozen (MobileBand `freezeFrom`), so nothing
 *    re-types — and holds, frozen, through the ladder's end, where the flow's first ply slides up
 *    over it (the flow is the layer above the bands). Scrolled back under SPIKE_RETURN_P it is shut
 *    on the frame (7b's snap), so the band moves exactly once in 7b: its entry.
 * The 7b threshold is the manifesto's own beat (MANIFESTO_SCREEN_P, a p of chapter 7b read from the
 * ladder's chapter bounds), so a camera lane moving 7b moves the return with it.
 */
export const SPIKE_YIELD_P = 0.85;
/** 7b p of the spike band's return: the manifesto tape's screen span ends here (tear1 + 0.02). */
export const SPIKE_RETURN_P = MANIFESTO_SCREEN_P[1];
export const spikeBandOpen = (ch: ChapterId, p: number): boolean =>
  (ch === '7c' && p >= BAND_SWITCH_P && p < SPIKE_YIELD_P) || (ch === '7b' && p >= SPIKE_RETURN_P);
/** Its close inside 7c is a yield: the paper feeds straight down, its print unchanged. */
export const spikeBandYield = (ch: ChapterId): boolean => ch === '7c';

/* Each band's window (the beats' approach → hold → the next approach's switch). B5 closes as the
   crane starts (chapter 6 carries no band, ERRATA 19:45); the aerial's band opens on 6h. */
export const B1_WINDOW = bandWindow('1a', '2a');
export const B2_WINDOW = bandWindow('2a', '3a');
export const B3_WINDOW = bandWindow('3a', '4c');
export const B4_WINDOW = bandWindow('4c', '5c');
export const B5_WINDOW = bandWindow('5c', null);
export const AERIAL_WINDOW = bandWindow(null, '7c');

/** The candle-31 snap on each artboard's ladder (chapters.ts T 31.3 and its 0.6 s), in V. */
export const DESKTOP_LADDER = createLadder('desktop');
export const MOBILE_LADDER = createLadder('mobile');
export const pOfIn = (ld: ReturnType<typeof createLadder>, id: ChapterId, T: number): number => {
  const c = ld.chapters.find((x) => x.id === id);
  return c ? (vOfT(ld, T) - c.v0) / (c.v1 - c.v0) : 0;
};
/**
 * Art pass 2026-12-04 22:20: the desktop beat-4 RESULT stays a dotted field until candle 31's snap
 * (T 31.3) and types over the snap's first part; the Auditor's "fine. it hit." writes after it (it
 * used to start at 4b p 0.55, V 10.17, before the target broke at V 10.43).
 */
export const B4_RESULT_DESKTOP = (() => {
  const p0 = pOfIn(DESKTOP_LADDER, '4b', CANDLE_31_T);
  const p1 = pOfIn(DESKTOP_LADDER, '4b', CANDLE_31_T + SNAP_DUR);
  // BAR (row 0) is held with RESULT (r18, a18-4b-bar-spoiler): its HIGH, above the target,
  // printed the touch before candle 31 had made it. The two type in order over `typeP`, BAR first.
  return { line: 1 as const, also: 0 as const, typeP: [p0, p0 + 0.1] as const, writeP: [p0 + 0.1, Math.min(0.99, p1 + 0.11)] as const };
})();
/** The mobile result band's release: the snap's V on the mobile ladder (≈ 9.386). */
export const B4_RESULT_MOBILE_V = vOfT(MOBILE_LADDER, CANDLE_31_T);

/**
 * ERRATA 2026-12-05 10:40 "Tablet band type-on": a band's receipt line finishes typing within its
 * picture's arrival settle. Every approach ends in its hold-out (§3.2: 0.20 V in which the frame
 * has stopped and the copy is read), so from the hold-out's first V on the mobile ladder the line
 * reads whole: a type-on still running there (a reader at a steady pace is a few steps from its
 * end) is completed on that frame, a reader who gets there sooner (a nav jump, a stop-to-stop
 * step, a fling) finds it printed, and a band that opens with the picture already settled feeds in
 * printed. The band never shows half a price, or none, beside a board that reads it whole (B3's
 * ENTRY at 768 × 1024 read "142" ~1 s after the arrival, art pass r8; a jump that rounded to
 * V 7.2998, a hair short of 3a's end, still showed its leader dots and no value).
 */
export const arriveV = (approach: ChapterId): number => {
  const c = MOBILE_LADDER.chapters.find((x) => x.id === approach);
  return c ? c.v1 - HOLD_OUT_V : Infinity;
};
export const B2_ARRIVE_V = arriveV('2a');
export const B3_ARRIVE_V = arriveV('3a');
