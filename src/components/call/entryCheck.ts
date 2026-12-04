/**
 * The entry check, as one rule shared by the receipt and the demo seed (ERRATA 2026-12-04 19:45).
 *
 * A call's entry is Phoenix's mark at the stamp, so it lies inside the one-minute mark candle of
 * the stamp's minute. `call/VerifyPanel` prints this check on every receipt; `scripts/seed-demo.ts`
 * runs it on every demo row before writing it, against the same candle (Phoenix's one-minute mark
 * bars, `getMarkBars`, which the candles route the panel reads also serves), so a demo receipt
 * passes for the same reason a live one does.
 */

/** The start of the minute `ms` falls in: the open time of its one-minute candle. */
export const stampMinute = (ms: number): number => Math.floor(ms / 60_000) * 60_000;

/** The one-minute candle of the stamp's minute, or null when the series has none for it. */
export function stampCandle<B extends { t: number }>(bars: readonly B[], stampMs: number): B | null {
  const m = stampMinute(stampMs);
  return bars.find((b) => b.t === m) ?? null;
}

/** Whether a price lies inside a candle's range (a 1e-9 tolerance for float noise). */
export const entryInCandle = (entry: number, bar: { l: number; h: number }): boolean =>
  entry >= bar.l - 1e-9 && entry <= bar.h + 1e-9;
