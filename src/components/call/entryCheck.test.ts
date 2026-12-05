// app7 polish (ERRATA 2026-12-04 19:45): what VerifyPanel's entry check says about its candle.
// "Waiting for the first one-minute candle to close" only while the stamp minute is open; once it
// has closed, the candle is being read, could not be read (Retry), or is there.
import { describe, expect, it } from "vitest";
import { entryCandle, needsStampFetch, stampMinute } from "./entryCheck";

const STAMP = Date.UTC(2026, 11, 3, 18, 42, 17);
const M = stampMinute(STAMP);
const bar = (t: number) => ({ t, o: 1, h: 2, l: 0.5, c: 1.5 });
const none = { busy: false };

describe("entryCandle", () => {
  it("uses the detail's one-minute candle for the stamp minute when it has one", () => {
    const s = entryCandle({ stampMs: STAMP, now: M + 2 * 86_400_000, detail: [bar(M - 60_000), bar(M)], fetched: none });
    expect(s).toEqual({ kind: "bar", bar: bar(M) });
  });

  it("uses the candles route's answer when the detail is coarser", () => {
    const s = entryCandle({ stampMs: STAMP, now: M + 86_400_000, detail: [], fetched: { data: [bar(M)], busy: false } });
    expect(s).toEqual({ kind: "bar", bar: bar(M) });
  });

  it("waits only while the stamp minute is still open", () => {
    expect(entryCandle({ stampMs: STAMP, now: M + 59_999, detail: [], fetched: none }).kind).toBe("waiting");
    expect(entryCandle({ stampMs: STAMP, now: M + 60_000, detail: [], fetched: none }).kind).toBe("reading");
  });

  it("reads while the fetch is in flight, never 'waiting' on a candle that closed days ago", () => {
    const days = M + 3 * 86_400_000;
    expect(entryCandle({ stampMs: STAMP, now: days, detail: [], fetched: { busy: false } }).kind).toBe("reading");
    // a Retry in flight after a failure still reads, not 'couldn't read'
    expect(entryCandle({ stampMs: STAMP, now: days, detail: [], fetched: { error: new Error("x"), busy: true } }).kind).toBe(
      "reading",
    );
  });

  it("says it could not read the candle when the route failed or had no candle for that minute", () => {
    const days = M + 3 * 86_400_000;
    expect(entryCandle({ stampMs: STAMP, now: days, detail: [], fetched: { error: new Error("503"), busy: false } }).kind).toBe(
      "unread",
    );
    expect(entryCandle({ stampMs: STAMP, now: days, detail: [], fetched: { data: [bar(M + 60_000)], busy: false } }).kind).toBe(
      "unread",
    );
  });

  it("reads (not waits) before the client clock has ticked", () => {
    expect(entryCandle({ stampMs: STAMP, now: null, detail: [], fetched: none }).kind).toBe("reading");
  });
});

describe("needsStampFetch", () => {
  it("asks the candles route only for a closed stamp minute the detail lacks", () => {
    expect(needsStampFetch(STAMP, null, [])).toBe(false);
    expect(needsStampFetch(STAMP, M + 30_000, [])).toBe(false);
    expect(needsStampFetch(STAMP, M + 60_000, [])).toBe(true);
    expect(needsStampFetch(STAMP, M + 86_400_000, [bar(M)])).toBe(false);
    expect(needsStampFetch(STAMP, M + 86_400_000, [bar(M + 60_000)])).toBe(true);
  });
});
