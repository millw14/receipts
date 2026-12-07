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

/** The exit a candle reached first, and the price it reached. */
export interface Touch<B> {
  bar: B;
  level: number;
  kind: "target" | "stop";
}

/**
 * The first candle at or after `fromMs` whose wick reaches the target or the stop: the scoring
 * rule of `lib/server/score` (both in one candle counts as the stop). Over COARSE bars (5 or 15
 * minutes, which the detail serves for a span over a day) this finds the right bucket but not the
 * minute: the first one-minute touch lies inside the first coarse bucket that touches, because a
 * coarse high and low cover every minute in it. VerifyPanel reads that bucket's one-minute
 * candles and runs this again on them, so the candle it cites is the minute settle() scored
 * (app10, HON-03), never a 5-minute bar printed as a one-minute one.
 */
export function firstTouch<B extends { t: number; h: number; l: number }>(
  bars: readonly B[],
  call: { dir: "long" | "short"; tp: number | null; sl: number | null },
  fromMs: number,
): Touch<B> | null {
  const up = call.dir === "long";
  for (const b of bars) {
    if (b.t < fromMs) continue;
    const hitTp = call.tp != null && (up ? b.h >= call.tp : b.l <= call.tp);
    const hitSl = call.sl != null && (up ? b.l <= call.sl : b.h >= call.sl);
    if (hitSl) return { bar: b, level: call.sl!, kind: "stop" };
    if (hitTp) return { bar: b, level: call.tp!, kind: "target" };
  }
  return null;
}

/** Whether a candle's wick reaches the call's target or its stop. */
const reachesExit = (b: { h: number; l: number }, call: { dir: "long" | "short"; tp: number | null; sl: number | null }) => {
  const up = call.dir === "long";
  return (call.tp != null && (up ? b.h >= call.tp : b.l <= call.tp)) || (call.sl != null && (up ? b.l <= call.sl : b.h >= call.sl));
};

/**
 * The coarse buckets whose one-minute candles a first-touch search reads, in order (app10 r1).
 *
 * The scan starts at the bucket HOLDING the stamp, floor(stamp / step) × step. It started at the
 * stamp's minute, so with 5-minute or one-hour bars the bucket the call was stamped in (its open
 * is before that minute) was skipped, and a touch inside the first, partial bucket was missed.
 * That bucket also holds minutes from before the stamp, so its wick can reach an exit the call
 * never saw: when it is the first that touches, the next touching bucket is returned as well, to
 * be read if its one-minute candles show no touch from the stamp on. Every later bucket opens
 * after the stamp, so a search never needs more than these two.
 */
export function touchBuckets<B extends { t: number; h: number; l: number }>(
  bars: readonly B[],
  call: { dir: "long" | "short"; tp: number | null; sl: number | null },
  stampMs: number,
  stepMs: number,
): number[] {
  const start = Math.floor(stampMs / stepMs) * stepMs;
  // the first scored minute (lib/server/score.ts firstScoredMs): the stamp minute is never scored
  const from = stampMinute(stampMs) + 60_000;
  const out: number[] = [];
  for (const b of bars) {
    if (b.t < start || !reachesExit(b, call)) continue;
    out.push(b.t);
    if (b.t >= from || out.length === 2) break;
  }
  return out;
}

/** A timeframe's bar width in ms (the detail route's `timeframe`), one minute when unknown. */
export const TF_STEP_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};
export const tfStepMs = (tf: string | null | undefined): number => (tf && TF_STEP_MS[tf]) || 60_000;

/** A bar width in words, as the chart and the table name their candles ("one-minute candles"). */
export function candleWords(stepMs: number | null | undefined): string {
  switch (stepMs) {
    case 60_000:
      return "one-minute";
    case 300_000:
      return "five-minute";
    case 900_000:
      return "fifteen-minute";
    case 1_800_000:
      return "thirty-minute";
    case 3_600_000:
      return "one-hour";
    case 14_400_000:
      return "four-hour";
    case 86_400_000:
      return "one-day";
    default:
      return "one-minute";
  }
}
