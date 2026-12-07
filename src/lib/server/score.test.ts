import { describe, expect, it } from "vitest";
import type { Bar, CallView } from "@/lib/types";
import { callerStats, eligibleBars, firstScoredMs, rankCallers, returnPct, settle, voidIfPastLevels, type ScoreInput } from "./score";

const M = 60_000;
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0); // minute-aligned
const bar = (i: number, o: number, h: number, l: number, c: number): Bar => ({ t: T0 + i * M, o, h, l, c });

// Receipt lands 20 s into minute 0 → the minute-0 bar straddles it and must be ignored.
const START = T0 + 20_000;
const long = (o: Partial<ScoreInput> = {}): ScoreInput => ({ dir: "long", entry: 100, tp: 110, sl: 95, startMs: START, expiresMs: START + 10 * M, ...o });
const short = (o: Partial<ScoreInput> = {}): ScoreInput => ({ dir: "short", entry: 100, tp: 90, sl: 105, startMs: START, expiresMs: START + 10 * M, ...o });

describe("returnPct", () => {
  it("is unlevered and signed by direction", () => {
    expect(returnPct("long", 100, 110)).toBe(10);
    expect(returnPct("short", 100, 90)).toBe(10);
    expect(returnPct("short", 100, 105)).toBe(-5);
  });
});

describe("settle", () => {
  it("ignores the bar that straddles the receipt (no look-back)", () => {
    const bars = [bar(0, 100, 120, 90, 100), bar(1, 100, 101, 99, 100)];
    expect(eligibleBars(bars, START, START + 10 * M).map((b) => b.t)).toEqual([T0 + M]);
    const s = settle(long(), bars, START + 2 * M);
    expect(s.status).toBe("open");
    expect(s.final).toBe(false);
  });

  it("never scores the stamp minute's own bar, even for a receipt stamped exactly on the minute", () => {
    // r20 checker P1a/P1b: block time on :00 used to score the bar whose close is the bar-path entry.
    expect(firstScoredMs(T0)).toBe(T0 + M);
    expect(firstScoredMs(T0 + 1_000)).toBe(T0 + M);
    expect(firstScoredMs(T0 + 59_999)).toBe(T0 + M);
    const bars = [bar(0, 101, 111, 100.2, 100.3), bar(1, 100.3, 100.5, 100.1, 100.4)];
    expect(eligibleBars(bars, T0, T0 + 10 * M).map((b) => b.t)).toEqual([T0 + M]);
    expect(settle(long({ startMs: T0, expiresMs: T0 + 10 * M }), bars, T0 + 3 * M)).toMatchObject({ status: "open", final: false });
    // the last bar still closes at expiry: a call stamped on the minute keeps its full horizon after the stamp minute
    const all = Array.from({ length: 11 }, (_, i) => bar(i, 100, 102, 98, 100 + i * 0.1));
    expect(eligibleBars(all, T0, T0 + 10 * M).map((b) => (b.t - T0) / M)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("long hits target at TP", () => {
    const s = settle(long(), [bar(1, 100, 104, 99, 103), bar(2, 103, 111, 102, 108)], START + 5 * M);
    expect(s).toMatchObject({ status: "target", exitPrice: 110, exitAtMs: T0 + 2 * M, returnPct: 10, final: true });
  });

  it("long stopped at SL", () => {
    const s = settle(long(), [bar(1, 100, 101, 96, 97), bar(2, 97, 98, 94, 95)], START + 5 * M);
    expect(s).toMatchObject({ status: "stopped", exitPrice: 95, returnPct: -5, final: true });
  });

  it("stop wins when one bar touches both", () => {
    const s = settle(long(), [bar(1, 100, 112, 93, 105)], START + 5 * M);
    expect(s.status).toBe("stopped");
    expect(s.exitPrice).toBe(95);
  });

  it("a stop that gaps exits at the bar open", () => {
    const s = settle(long(), [bar(1, 100, 100, 99, 99), bar(2, 92, 93, 90, 91)], START + 5 * M);
    expect(s).toMatchObject({ status: "stopped", exitPrice: 92, returnPct: -8 });
  });

  it("short target and stop", () => {
    expect(settle(short(), [bar(1, 100, 101, 89, 90)], START + 5 * M)).toMatchObject({ status: "target", exitPrice: 90, returnPct: 10 });
    expect(settle(short(), [bar(1, 100, 106, 99, 104)], START + 5 * M)).toMatchObject({ status: "stopped", exitPrice: 105, returnPct: -5 });
    // short stop gap: opens above SL
    expect(settle(short(), [bar(1, 107, 108, 106, 107)], START + 5 * M)).toMatchObject({ status: "stopped", exitPrice: 107, returnPct: -7 });
  });

  it("closes at the last close before expiry when nothing is touched", () => {
    const bars = Array.from({ length: 12 }, (_, i) => bar(i, 100, 102, 98, 100 + i * 0.1));
    // expiry = START+10m = T0+10m20s → last eligible bar opens at T0+9m
    const s = settle(long(), bars, START + 11 * M);
    expect(s.status).toBe("closed");
    expect(s.exitPrice).toBeCloseTo(100.9);
    expect(s.exitAtMs).toBe(START + 10 * M);
    expect(s.final).toBe(true);
  });

  it("ignores touches after expiry", () => {
    const bars = [...Array.from({ length: 10 }, (_, i) => bar(i, 100, 101, 99, 100)), bar(10, 100, 130, 99, 120)];
    const s = settle(long(), bars, START + 20 * M);
    expect(s.status).toBe("closed");
    expect(s.exitPrice).toBe(100);
  });

  it("waits for missing final bars, then gives up after the grace period", () => {
    const bars = Array.from({ length: 5 }, (_, i) => bar(i, 100, 101, 99, 100.5));
    expect(settle(long(), bars, START + 11 * M).final).toBe(false);
    const late = settle(long(), bars, START + 10 * M + 31 * M);
    expect(late).toMatchObject({ status: "closed", exitPrice: 100.5, final: true });
  });

  it("open calls report a live unlevered return", () => {
    const s = settle(long(), [bar(1, 100, 101, 99, 101)], START + 3 * M, 102);
    expect(s).toMatchObject({ status: "open", returnPct: 2, final: false });
    expect(settle(short(), [bar(1, 100, 101, 99, 101)], START + 3 * M).returnPct).toBe(-1);
  });

  it("calls without TP/SL simply run to expiry", () => {
    const bars = Array.from({ length: 10 }, (_, i) => bar(i, 100, 150, 50, 104));
    const s = settle(long({ tp: null, sl: null }), bars, START + 11 * M);
    expect(s).toMatchObject({ status: "closed", exitPrice: 104, returnPct: 4 });
  });

  it("voids calls whose entry is already past a level", () => {
    expect(voidIfPastLevels("long", 111, 110, 95)).toBe(true);
    expect(voidIfPastLevels("long", 94, 110, 95)).toBe(true);
    expect(voidIfPastLevels("long", 100, 110, 95)).toBe(false);
    expect(voidIfPastLevels("short", 89, 90, 105)).toBe(true);
    expect(voidIfPastLevels("short", 100, null, null)).toBe(false);
  });
});

describe("callerStats", () => {
  const call = (i: number, status: CallView["status"], ret: number | null, extra: Partial<CallView> = {}): CallView => ({
    id: `c${i}`,
    sig: `s${i}`,
    caller: "W",
    market: "SOL",
    dir: "long",
    entry: 100,
    entrySlot: 1,
    tp: null,
    sl: null,
    horizonSecs: 3600,
    note: null,
    createdAt: new Date(T0 + i * 3600_000).toISOString(),
    slot: i,
    expiresAt: new Date(T0 + (i + 1) * 3600_000).toISOString(),
    status,
    exitPrice: null,
    exitAt: ret == null ? null : new Date(T0 + (i + 1) * 3600_000).toISOString(),
    returnPct: ret,
    markPrice: null,
    takes: 1,
    takersVolumeUsd: 50,
    ...extra,
  });

  it("aggregates settled calls, newest-first streak", () => {
    const calls = [call(1, "target", 5), call(2, "stopped", -2), call(3, "target", 3), call(4, "closed", 1.5), call(5, "open", 0.7)];
    const s = callerStats("W", calls, true);
    expect(s).toMatchObject({ wallet: "W", calls: 5, settled: 4, wins: 3, streak: 2, takes: 5, followersVolumeUsd: 250, builderRegistered: true });
    expect(s.winRate).toBe(0.75);
    expect(s.totalReturnPct).toBe(7.5);
    expect(s.avgReturnPct).toBe(1.875);
    expect(s.bestReturnPct).toBe(5);
    expect(s.worstReturnPct).toBe(-2);
  });

  it("negative streaks and empty records", () => {
    const s = callerStats("W", [call(1, "target", 2), call(2, "stopped", -1), call(3, "closed", -0.4)]);
    expect(s.streak).toBe(-2);
    // A flat 0 % close is a settled non-win in the win rate, but neither a win nor a loss in the run
    // (ERRATA 2026-12-07 16:31): a newest flat leaves no run. It used to count here as a loss (-2).
    const flat = callerStats("W", [call(1, "target", 2), call(2, "stopped", -1), call(3, "closed", 0)]);
    expect(flat).toMatchObject({ settled: 3, wins: 1, streak: 0 });
    expect(flat.winRate).toBeCloseTo(1 / 3, 6);
    const empty = callerStats("Z", []);
    expect(empty).toMatchObject({ calls: 0, settled: 0, winRate: null, avgReturnPct: null, totalReturnPct: 0, streak: 0 });
  });

  it("flags callers whose calls are all demo rows", () => {
    const real = call(1, "target", 2);
    const demo = { ...call(2, "target", 3), demo: true };
    expect(callerStats("W", [demo, { ...demo, id: "d2" }]).demo).toBe(true);
    expect(callerStats("W", [demo, real]).demo).toBeUndefined();
    expect(callerStats("W", []).demo).toBeUndefined();
  });

  it("ranks callers with settled calls first", () => {
    const a = callerStats("A", [call(1, "target", 5)].map((c) => ({ ...c, caller: "A" })));
    const b = callerStats("B", [call(1, "open", null)].map((c) => ({ ...c, caller: "B" })));
    const c = callerStats("C", [call(1, "target", 9)].map((x) => ({ ...x, caller: "C" })));
    expect(rankCallers([b, a, c]).map((s) => s.wallet)).toEqual(["C", "A", "B"]);
  });
});
