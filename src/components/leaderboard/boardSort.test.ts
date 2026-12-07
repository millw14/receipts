/**
 * The board's client sorts keep the server's first rule (score.ts rankCallers): a caller with a
 * settled call ranks above a caller with none, under EVERY sort (ERRATA 2026-12-07 15:19, r20 core20).
 * Pinned on the comparator the board sorts with; LeaderTable's default render is pinned in
 * settledFirst.test.ts.
 */
import { describe, expect, it } from "vitest";
import { rankCallers } from "@/lib/server/score";
import type { CallerStats } from "@/lib/types";
import { orderBoard, SORTS } from "./boardSort";

function caller(tag: string, o: Partial<CallerStats>): CallerStats {
  const settled = o.settled ?? 2;
  return {
    wallet: tag,
    calls: settled + 1,
    settled,
    wins: 0,
    winRate: settled ? 0.5 : null,
    avgReturnPct: settled ? 0 : null,
    totalReturnPct: 0,
    bestReturnPct: null,
    worstReturnPct: null,
    streak: 0,
    takes: 0,
    followersVolumeUsd: 0,
    builderRegistered: false,
    ...o,
  };
}

// OPEN has no settled call but leads every raw figure a sort reads: total 0 (above the negatives),
// $5,000 copied, and (were it read raw) avg 0 / win rate 1.
const OPEN = caller("OPEN", { settled: 0, totalReturnPct: 0, followersVolumeUsd: 5000, avgReturnPct: null, winRate: null });
const NEG = caller("NEG", { totalReturnPct: -4, avgReturnPct: -2, winRate: 0, followersVolumeUsd: 10 });
const POS = caller("POS", { totalReturnPct: 3, avgReturnPct: 1.5, winRate: 1, followersVolumeUsd: 200 });
const MID = caller("MID", { totalReturnPct: -1, avgReturnPct: -0.5, winRate: 0.5, followersVolumeUsd: 0 });
const ALL = [OPEN, NEG, POS, MID];
const tags = (xs: CallerStats[]) => xs.map((x) => x.wallet);

describe("orderBoard: settled callers first, on every sort", () => {
  it("lists the four sorts the board offers", () => {
    expect(SORTS.map((s) => s.key)).toEqual(["total", "win", "avg", "volume"]);
  });

  it("Total return: POS, MID, NEG, then OPEN (a plain sort put OPEN's 0 % above MID and NEG)", () => {
    expect(tags(orderBoard(ALL, false, "total"))).toEqual(["POS", "MID", "NEG", "OPEN"]);
  });

  it("Copied volume: POS ($200), NEG ($10), MID ($0), then OPEN ($5,000 but nothing settled)", () => {
    expect(tags(orderBoard(ALL, false, "volume"))).toEqual(["POS", "NEG", "MID", "OPEN"]);
  });

  it("Win rate and Avg / call keep the same rule", () => {
    expect(tags(orderBoard(ALL, false, "win"))).toEqual(["POS", "MID", "NEG", "OPEN"]);
    expect(tags(orderBoard(ALL, false, "avg"))).toEqual(["POS", "MID", "NEG", "OPEN"]);
  });

  it("matches the server's order for the sorts both have (return ↔ total, followers ↔ volume, winrate ↔ win)", () => {
    expect(tags(orderBoard(ALL, false, "total"))).toEqual(tags(rankCallers(ALL, "return")));
    expect(tags(orderBoard(ALL, false, "volume"))).toEqual(tags(rankCallers(ALL, "followers")));
    expect(tags(orderBoard(ALL, false, "win"))).toEqual(tags(rankCallers(ALL, "winrate")));
  });

  it("ties keep the server's order (the sort is stable), and with no open-only caller nothing moves", () => {
    const a = caller("A", { totalReturnPct: 1 });
    const b = caller("B", { totalReturnPct: 1 });
    expect(tags(orderBoard([b, a], false, "total"))).toEqual(["B", "A"]);
    expect(tags(orderBoard([NEG, POS, MID], false, "total"))).toEqual(["POS", "MID", "NEG"]);
  });

  it("with the example fill, each segment keeps the rule on its own and examples stay under live rows", () => {
    const ex = (c: CallerStats) => ({ ...c, wallet: `ex-${c.wallet}`, demo: true as const });
    const rows = [OPEN, NEG, ex(OPEN), ex(POS)];
    expect(tags(orderBoard(rows, true, "volume"))).toEqual(["NEG", "OPEN", "ex-POS", "ex-OPEN"]);
  });
});
