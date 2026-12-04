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

/**
 * What the entry check can say about its candle right now (app7 polish, ERRATA 2026-12-04 19:45).
 * "Waiting for the first one-minute candle to close" is true only while the stamp minute is still
 * open; once it has closed, a missing candle is being read, or could not be read, and the panel
 * says which. It never tells a receipt whose candle closed days ago that it is waiting for it.
 *
 * - `bar`: the stamp minute's candle, from the detail's one-minute bars or the candles route.
 * - `waiting`: the stamp minute has not closed yet (now < its open + 60 s).
 * - `reading`: the candles route is being asked for it (or the clock is not known yet).
 * - `unread`: the candles route failed, or answered without that minute's candle.
 */
export type EntryCandle<B> = { kind: "bar"; bar: B } | { kind: "waiting" } | { kind: "reading" } | { kind: "unread" };

export function entryCandle<B extends { t: number }>(input: {
  stampMs: number;
  /** Date.now(), or null before the client clock has ticked. */
  now: number | null;
  /** The detail's bars when they are one minute wide; empty when they are coarser. */
  detail: readonly B[];
  /** The candles route's answer for the stamp minute, when it was asked. */
  fetched: { data?: readonly B[]; error?: unknown; busy: boolean };
}): EntryCandle<B> {
  const bar = stampCandle(input.detail, input.stampMs) ?? stampCandle(input.fetched.data ?? [], input.stampMs);
  if (bar) return { kind: "bar", bar };
  if (input.now == null) return { kind: "reading" };
  if (input.now < stampMinute(input.stampMs) + 60_000) return { kind: "waiting" };
  if (input.fetched.busy || (input.fetched.data === undefined && input.fetched.error === undefined)) return { kind: "reading" };
  return { kind: "unread" };
}

/** Whether the candles route must be asked for the stamp minute's candle. */
export const needsStampFetch = (stampMs: number, now: number | null, detail: readonly { t: number }[]): boolean =>
  now != null && now >= stampMinute(stampMs) + 60_000 && stampCandle(detail, stampMs) == null;
