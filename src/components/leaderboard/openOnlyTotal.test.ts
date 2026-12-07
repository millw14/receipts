/**
 * Nothing settled is not a 0 % return (r20 core20 polish). An open-only caller's TOTAL printed
 * '0.00%' in the same Doto as a real flat 0.00 % settled result in the row above it, while its
 * AVG / CALL and BEST already printed the absent dash. r20 makes real flat zeros common (a call that
 * fails the entry rules closes flat at 0 %), so the board must tell the two apart: TOTAL prints the
 * dash ('-.--%', read "no settled calls") when settled is 0, on the rail, the deal, the table and
 * the narrow list; a settled caller whose total is exactly 0 still prints 0.00%.
 *
 * LeaderTable rendered to static markup in node, its read stubbed.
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
  const settled = o.settled ?? 1;
  return {
    wallet: tag.padEnd(40, "x") + tag.slice(0, 1).repeat(4),
    calls: settled + 1,
    settled,
    wins: 0,
    winRate: settled ? 0 : null,
    avgReturnPct: settled ? 0 : null,
    totalReturnPct: 0,
    bestReturnPct: settled ? 0 : null,
    worstReturnPct: settled ? 0 : null,
    streak: settled ? -1 : 0,
    takes: 0,
    followersVolumeUsd: 0,
    builderRegistered: false,
    ...o,
  };
}

// FLAT: one settled call, closed flat at 0 % (a real 0.00 %). OPEN: open calls only, nothing settled.
// UP and DOWN fill the deal so FLAT and OPEN reach the table and the list.
const UP = caller("UPUP", { totalReturnPct: 2, avgReturnPct: 2, bestReturnPct: 2, wins: 1, winRate: 1, streak: 1 });
const DOWN = caller("DOWN", { totalReturnPct: -1, avgReturnPct: -1, bestReturnPct: -1 });
const FLAT = caller("FLAT", {});
const OPEN = caller("OPEN", { settled: 0 });

/** The markup of one caller's line: from its scorecard link to the next caller's (or `end`). */
function lineOf(html: string, c: CallerStats, from = 0, end = "</ol>") {
  const at = html.indexOf(`href="/u/${c.wallet}"`, from);
  expect(at).toBeGreaterThanOrEqual(0);
  const next = html.indexOf('href="/u/', at + 10);
  const stop = html.indexOf(end, at);
  return html.slice(at, next < 0 ? stop : Math.min(next, stop < 0 ? Infinity : stop));
}

const ZERO = '<span class="sr-only">0.00%</span>';
const DASH = '<span class="sr-only">no settled calls</span>';

describe("an open-only caller's TOTAL is the dash, a flat settled caller's is 0.00%", () => {
  it("on the /app rail", () => {
    h.board = { callers: [FLAT, OPEN], fill: false };
    const html = renderToStaticMarkup(createElement(LeaderTable, { limit: 8, showSorts: false }));
    expect(lineOf(html, FLAT)).toContain(ZERO);
    const open = lineOf(html, OPEN);
    expect(open).not.toContain(ZERO);
    expect(open).toContain(DASH);
  });

  it("on /leaderboard: the deal, the table and the narrow list", () => {
    h.board = { callers: [UP, DOWN, FLAT, OPEN], fill: false };
    // OPEN in the deal: only three callers, so it is dealt third.
    const three = renderToStaticMarkup(createElement(LeaderTable, {})).replace(/\n/g, "");
    h.board = { callers: [UP, FLAT, OPEN], fill: false };
    const dealt = renderToStaticMarkup(createElement(LeaderTable, {}));
    const deal = dealt.slice(0, dealt.indexOf("</ol>"));
    expect(deal.match(/<span class="rc-label">Total<\/span>/g)?.length).toBe(3);
    const openCard = deal.slice(deal.indexOf(`href="/u/${OPEN.wallet}"`) - 1600, deal.indexOf(`href="/u/${OPEN.wallet}"`));
    const openTotal = openCard.slice(openCard.lastIndexOf('<span class="rc-label">Total</span>'));
    expect(openTotal).toContain(DASH);
    expect(openTotal).not.toContain(ZERO);
    const flatCard = deal.slice(deal.indexOf(`href="/u/${FLAT.wallet}"`) - 1600, deal.indexOf(`href="/u/${FLAT.wallet}"`));
    expect(flatCard.slice(flatCard.lastIndexOf('<span class="rc-label">Total</span>'))).toContain(ZERO);

    // Four callers: UP, DOWN, FLAT dealt; OPEN alone in the table and the list.
    const tableAt = three.indexOf('class="lb-sheet lb-field-table"');
    const listAt = three.indexOf('class="lb-sheet lb-field-list"');
    const row = three.slice(tableAt, listAt);
    expect(row).toContain(`href="/u/${OPEN.wallet}"`);
    // Its TOTAL cell is the sixth; AVG / CALL (fifth) and BEST (seventh) were already the dash.
    const cells = row.slice(row.indexOf('<tr class="lb-row"')).split("<td");
    expect(cells[6]).toContain('data-absent="1"');
    expect(cells[6]).toContain(DASH);
    expect(cells[5]).toContain('data-absent="1"');
    expect(cells[7]).toContain('data-absent="1"');
    const list = lineOf(three.slice(listAt), OPEN);
    expect(list).toContain(DASH);
    expect(list).not.toContain(ZERO);
  });
});
