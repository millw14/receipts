/**
 * lib/flat.ts — a call that closed FLAT at 0 % the moment its entry was locked (ERRATA 2026-12-07
 * 15:19 and 16:31; r20 core20, r21 app21). Owner `app21`.
 *
 * Every path that indexes a call runs the entry rules again once its entry is locked: a call whose
 * entry is already at or past its own target or stop, whose levels fail the level guard against
 * that entry (wrong side, closer than 0.25 %, more than 20x or under 1/20 of it), or whose market
 * Phoenix reports as not trading, is still indexed (it is on chain) but closes at once, flat at
 * 0 %, a settled NON-WIN (server/score.ts `voidIfPastLevels` / `flatReason`).
 *
 * There is no reason column: every flat path stores `exit = entry` and `exit_at = created_at`
 * (server/receipts.ts `confirmCall`, server/store.ts `setEntry`, server/settle.ts), which no
 * settlement at a touch or at expiry can produce (a touch is a candle at or after the block time,
 * and an expiry is `created_at + horizon`, a horizon of at least a minute). So the call's own two
 * times say it. Such a call reads FLAT on every surface, in ink, never red and never as an expiry.
 */
import { fmtPct } from "@/lib/client/format";

/** A closed call whose exit is its own block time: closed flat at entry, not at expiry. */
export function closedFlat(c: { status: string; createdAt: string | null; exitAt: string | null }): boolean {
  if (c.status !== "closed" || c.createdAt == null || c.exitAt == null) return false;
  const a = Date.parse(c.createdAt);
  return Number.isFinite(a) && a === Date.parse(c.exitAt);
}

/* ── the words (copy-app-app21.md) ───────────────────────────────────────── */

/** The status and the stamp. As short as a stamp gets; the ink is the void ink, never red. */
export const FLAT_WORD = "Flat";
/** The stamp's sub-line, and the receipt line that says where it closed. */
export const FLAT_SUB = "closed at entry";
/** In a sentence: the share text, the returns strip's readout, the statement line's name. */
export const FLAT_HOW = "closed flat at entry";
/** The receipt page's one line of explanation, under its figures: a level broke the entry rules. */
export const FLAT_NOTE =
  "Closed flat at entry: the call’s levels were already crossed or out of bounds when it landed, so it scores 0 % and counts as a non-win.";
/**
 * The same line when the levels pass the entry rules on the receipt's own numbers (`flatWhy` is
 * null): the one rule left is the market's, so it says that, not that a level was crossed (r21
 * polish: Verify on the same page says the levels pass).
 */
export const FLAT_NOTE_MARKET =
  "Closed flat at entry: the market was not trading when it landed, so it scores 0 % and counts as a non-win.";
/**
 * The /u streak's sub-line when the newest settled call closed flat: no run (core20's streak 0), the board's words.
 * callerStats counts any exact 0 % as flat: the flat-at-0 rule's close, or (rarely) an expiry at exactly the entry,
 * so this says "flat", true of both, and never "at entry", which names only the rule's close (r21 recheck nit).
 */
export const FLAT_STREAK_SUB = "newest closed flat";
/** The /u streak's sub-line when the result that ended the run was a flat close (core20 `streakEndsFlat`). */
export const FLAT_STREAK_AFTER = "after a flat close";

/* ── zero is flat ────────────────────────────────────────────────────────── */

/**
 * A return as text: `fmtPct`, except that an exact zero is flat and prints unsigned, `0.00%`,
 * never `+0.00%` or `±0.00%` (ERRATA 2026-12-07 16:31), as `receipt/nums.tsx` `PctNum` prints it.
 */
export function fmtRet(x: number | null | undefined, dp = 2): string {
  return x === 0 ? `${(0).toFixed(Math.max(0, dp))}%` : fmtPct(x, dp);
}

/** `DotoNum`'s sign for a return: a `+` on a gain, nothing on an exact zero (U+2212 on a loss either way). */
export function retSign(x: number | null | undefined): "always" | "auto" {
  return x === 0 ? "auto" : "always";
}

/* ── why it closed flat, from its own numbers ────────────────────────────── */

/**
 * The entry rules as the index runs them (server/score.ts `voidIfPastLevels`, server/memo.ts
 * `checkLevels` with core20's two-sided far rule), mirrored here because the receipt page cannot
 * import server code. Verify re-runs them on the receipt's own entry and levels. The distance is
 * the server's `MIN_LEVEL_DISTANCE_PCT` (an env value, 0.25 by default): the /c page passes it in
 * as `minLevelPct` when its route gives it (scr/out/app21/requests), and this default otherwise.
 */
export const FLAT_MIN_LEVEL_PCT = 0.25;
export const FLAT_MAX_LEVEL_FACTOR = 20;

export type FlatWhy = {
  /** past: at or beyond the entry (on its wrong side); close: under 0.25 % from it; far: over 20x or under 1/20 of it */
  kind: "past" | "close" | "far";
  level: "target" | "stop";
  price: number;
};

/**
 * Which of the call's levels fails the entry rules against its entry, in the order the index checks
 * them; null when both pass (then it closed flat because Phoenix reported its market as not
 * trading, which this page cannot re-read) or when there is no entry to check against.
 */
export function flatWhy(
  c: { dir: "long" | "short"; entry: number | null; tp: number | null; sl: number | null },
  minPct: number = FLAT_MIN_LEVEL_PCT,
): FlatWhy | null {
  const e = c.entry;
  if (e == null || !Number.isFinite(e) || e <= 0) return null;
  const past = levelPast(c);
  if (past) return past;
  // checkLevels against the entry: the target's rules first, then the stop's
  for (const [level, p] of [
    ["target", c.tp],
    ["stop", c.sl],
  ] as const) {
    if (p == null) continue;
    if ((Math.abs(p - e) / e) * 100 < minPct) return { kind: "close", level, price: p };
    if (p > e * FLAT_MAX_LEVEL_FACTOR || p < e / FLAT_MAX_LEVEL_FACTOR) return { kind: "far", level, price: p };
  }
  return null;
}

/**
 * server/score.ts `voidIfPastLevels` on any receipt: the first level at or beyond the entry, on its
 * wrong side (a long's target at or under it, its stop at or over it; a short's the other way).
 * Such a call has no reward : risk to print, because one of its two legs points the wrong way.
 */
export function levelPast(c: {
  dir: "long" | "short";
  entry: number | null;
  tp: number | null;
  sl: number | null;
}): FlatWhy | null {
  const e = c.entry;
  if (e == null || !Number.isFinite(e) || e <= 0) return null;
  const up = c.dir === "long" ? 1 : -1;
  if (c.tp != null && (c.tp - e) * up <= 0) return { kind: "past", level: "target", price: c.tp };
  if (c.sl != null && (e - c.sl) * up <= 0) return { kind: "past", level: "stop", price: c.sl };
  return null;
}

/** The receipt page's line for a flat close: the levels' sentence, or the market's when the levels pass. */
export function flatNote(
  c: { dir: "long" | "short"; entry: number | null; tp: number | null; sl: number | null },
  minPct: number = FLAT_MIN_LEVEL_PCT,
): string {
  return flatWhy(c, minPct) ? FLAT_NOTE : FLAT_NOTE_MARKET;
}
