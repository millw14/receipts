/**
 * Examples are never ranked (app8 polish, ERRATA 2026-12-04 22:20). At 1–5 live callers the board
 * used to number the example rows on from the live ones ("1 +2.00%, 2 −1.00%, [EXAMPLE], 3 +3.50%"),
 * which read as a sort bug. Now only live callers carry a rank (1..n); an example row prints the
 * absent dash in the rank column (the rail, the field), and with no live caller the dealt example
 * slips say EXAMPLE and carry the DEMO overprint where the rank numeral would be.
 *
 * LeaderTable rendered to static markup in node, its read stubbed with a filled board. The ply
 * (src/intro/Plies.tsx) is pinned by source at the bottom.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallerStats } from "@/lib/types";

const h = vi.hoisted(() => ({ board: { callers: [] as unknown[], fill: true } }));
vi.mock("@/lib/client/useApi", () => ({
  useApi: () => ({ data: h.board, error: undefined, loading: false, refresh: () => {} }),
  useNow: () => null,
}));
const { LeaderTable } = await import("./LeaderTable");

function caller(i: number, total: number, demo = false): CallerStats {
  return {
    wallet: `${demo ? "D" : "L"}${i}`.padEnd(44, demo ? "d" : "l"),
    calls: 4,
    settled: 3,
    wins: 2,
    winRate: 2 / 3,
    avgReturnPct: total / 3,
    totalReturnPct: total,
    bestReturnPct: 2,
    worstReturnPct: -1,
    streak: 1,
    takes: 0,
    followersVolumeUsd: 0,
    builderRegistered: false,
    ...(demo ? { demo: true } : {}),
  };
}
/** n live callers (worse returns), then three examples (better returns, which must not outrank them). */
function board(n: number) {
  const live = Array.from({ length: n }, (_, i) => caller(i, 2 - i));
  const ex = [caller(0, 9, true), caller(1, 8, true), caller(2, 7, true)];
  return { callers: [...live, ...ex], fill: true };
}
const render = (props: { limit?: number; showSorts?: boolean }) =>
  renderToStaticMarkup(createElement(LeaderTable, props)).replace(/&#x27;/g, "'");
/** Every rank the markup states: a rank cell's DotoNum reading ("Rank N"), or a dealt slip's "Rank N: wallet". */
const ranks = (html: string) => [...html.matchAll(/aria-label="Rank (\d+):|>Rank (\d+)</g)].map((m) => Number(m[1] ?? m[2]));
const unranked = (html: string) => html.split("Example, not ranked").length - 1;
/**
 * The full board prints its field twice, one shown per width (board.css: the ledger table from
 * 600 px, the short board's list under it; r18 ART18-12). Each is read on its own.
 */
const fieldTable = (html: string) => html.slice(0, html.indexOf('class="lb-sheet lb-field-list"'));
const fieldList = (html: string) => {
  const deal = html.slice(0, html.indexOf('class="lb-sheet lb-field-table"'));
  return deal + html.slice(html.indexOf('class="lb-sheet lb-field-list"'));
};

describe("the /app rail (limit, no sorts)", () => {
  it.each([1, 3, 5])("at %i live: live ranks 1..n, the three examples unranked", (n) => {
    h.board = board(n);
    const html = render({ limit: 8, showSorts: false });
    expect(ranks(html)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    expect(unranked(html)).toBe(3);
    expect(html).toContain("data-example-rule");
  });
});

describe("/leaderboard", () => {
  it("at 3 live: the deal is the three live callers, ranked; the examples in the field, unranked", () => {
    h.board = board(3);
    const html = render({});
    expect(html.match(/Ranked by receipts/g)?.length).toBe(3);
    expect(html).not.toContain("lb-card-over");
    for (const view of [fieldTable(html), fieldList(html)]) {
      expect(ranks(view)).toEqual([1, 2, 3]); // the dealt slips' numerals, read as "Rank N"
      expect(unranked(view)).toBe(3);
    }
  });
  it("at 0 live: the dealt slips are examples — EXAMPLE in the head, the DEMO overprint, no rank", () => {
    h.board = board(0);
    const html = render({});
    expect(html).not.toContain("Ranked by receipts");
    expect(html.match(/<span>Example<\/span>/g)?.length).toBe(3);
    expect(html.match(/class="lb-card-over"[^>]*>Demo</g)?.length).toBe(3);
    expect(html.match(/aria-label="Example, not ranked: /g)?.length).toBe(3);
    expect(ranks(html)).toEqual([]);
  });
  it("the control: in demo mode (no fill) every caller is ranked as before, demo ones included", () => {
    h.board = { ...board(2), fill: false };
    const html = render({ limit: 8, showSorts: false });
    expect(unranked(html)).toBe(0);
    expect(ranks(html)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("the intro's LEADERBOARD ply (src/intro/Plies.tsx)", () => {
  it("prints the absent dash, not the wire's rank, on an example row", () => {
    const src = readFileSync(path.resolve(__dirname, "../../intro/Plies.tsx"), "utf8");
    expect(src).toMatch(
      /\{flags\(row\)\.example\s*\? <DotoNum value=\{null\} absentWhole=\{1\} frac=\{0\} size=\{28\} tone="ink-3" className="r-ply-rank" label="Example, not ranked" \/>\s*: <DotoNum value=\{row\.rank\} frac=\{0\} size=\{28\} className="r-ply-rank" \/>\}/,
    );
  });
});
