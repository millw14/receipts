/**
 * Settled first, on every sort (ERRATA 2026-12-07 15:19, r20 core20). The server ranks "anyone with a
 * settled call above callers with none" (score.ts rankCallers); the board re-sorts on the client, and
 * a plain get(b) − get(a) dropped that rule: under Total, a caller with only open calls (total 0)
 * printed above a settled caller with a negative total, and under Copied volume an open-only caller
 * with copies outranked every settled one.
 *
 * LeaderTable rendered to static markup in node (its read stubbed), at its default sort (Total).
 * The other sorts are pinned on the comparator itself in boardSort.test.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallerStats } from "@/lib/types";

const h = vi.hoisted(() => ({ board: { callers: [] as unknown[], fill: false } }));
vi.mock("@/lib/client/useApi", () => ({
  useApi: () => ({ data: h.board, error: undefined, loading: false, refresh: () => {} }),
  useNow: () => null,
}));
const { LeaderTable } = await import("./LeaderTable");

function caller(tag: string, o: Partial<CallerStats>): CallerStats {
  const settled = o.settled ?? 2;
  return {
    wallet: tag.padEnd(40, "x") + tag.slice(0, 1).repeat(4),
    calls: settled + 1,
    settled,
    wins: settled ? 1 : 0,
    winRate: settled ? 0.5 : null,
    avgReturnPct: settled ? (o.totalReturnPct ?? 0) / settled : null,
    totalReturnPct: 0,
    bestReturnPct: settled ? 1 : null,
    worstReturnPct: settled ? -1 : null,
    streak: 0,
    takes: 0,
    followersVolumeUsd: 0,
    builderRegistered: false,
    ...o,
  };
}

/** The order the markup prints the callers in (each caller links to its scorecard). */
function order(html: string, callers: CallerStats[]) {
  return callers
    .map((c) => ({ tag: c.wallet.slice(0, 4), at: html.indexOf(`href="/u/${c.wallet}"`) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.tag);
}

describe("the board keeps settled callers above callers with none (default sort: Total)", () => {
  // A open-only (total 0, copied $900), B settled −3 %, C settled +2 %, D settled −1 %. The server
  // order (rankCallers) is C, D, B, A; a plain total sort put A (0) second.
  const callers = [
    caller("AAAA", { settled: 0, totalReturnPct: 0, followersVolumeUsd: 900 }),
    caller("BBBB", { totalReturnPct: -3 }),
    caller("CCCC", { totalReturnPct: 2 }),
    caller("DDDD", { totalReturnPct: -1, followersVolumeUsd: 100 }),
  ];

  it("on the /app rail", () => {
    h.board = { callers, fill: false };
    const html = renderToStaticMarkup(createElement(LeaderTable, { limit: 8, showSorts: false }));
    expect(order(html, callers)).toEqual(["CCCC", "DDDD", "BBBB", "AAAA"]);
    // The short board has no CALLS column: the open-only caller says "0 settled" where its streak
    // would be, once, and the settled callers keep their streaks.
    expect(html.match(/<span class="lb-streak-n lb-none">0 settled<\/span>/g)?.length).toBe(1);
    expect(html.indexOf("0 settled</span>")).toBeGreaterThan(html.indexOf(`href="/u/${callers[0].wallet}"`));
  });

  it("on /leaderboard: the deal is the three settled callers, the open-only one prints last", () => {
    h.board = { callers, fill: false };
    const html = renderToStaticMarkup(createElement(LeaderTable, {}));
    const deal = html.slice(0, html.indexOf('class="lb-sheet lb-field-table"'));
    expect(order(deal, callers)).toEqual(["CCCC", "DDDD", "BBBB"]);
    const table = html.slice(html.indexOf('class="lb-sheet lb-field-table"'), html.indexOf('class="lb-sheet lb-field-list"'));
    expect(order(table, callers)).toEqual(["AAAA"]);
  });
});
