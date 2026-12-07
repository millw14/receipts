/**
 * A flat close is not a loss in the streak (ERRATA 2026-12-07 16:31: a call that closes flat at 0 %
 * reads FLAT, in ink, never red; r20 core20 polish, round 2). callerStats counted a flat 0 % close
 * as a loss in the run, so a caller whose only settled call closed flat printed a red ✕, a red 'L1'
 * and "1 loss in a row" on the /app rail and the /leaderboard deal. A flat close still counts as a
 * settled non-win in the win rate; in the streak it is neither: it ends a run, and a newest flat
 * leaves no run. Its mark in the last-ten strip is an ink stamp with a dash, never ✓ or ✕.
 *
 * The stats come from the server's own callerStats over call rows, then LeaderTable renders them to
 * static markup in node (its read stubbed), as settledFirst.test.ts does.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { callerStats } from "@/lib/server/score";
import type { CallerStats, CallView } from "@/lib/types";

const h = vi.hoisted(() => ({ board: { callers: [] as unknown[], fill: false } }));
vi.mock("@/lib/client/useApi", () => ({
  useApi: () => ({ data: h.board, error: undefined, loading: false, refresh: () => {} }),
  useNow: () => null,
}));
const { LeaderTable } = await import("./LeaderTable");

const T0 = Date.UTC(2026, 11, 7, 12, 0, 0);
const H = 3600_000;

/** A caller's stats from settled returns, oldest first (0 = a flat close). */
function stats(tag: string, returns: number[]): CallerStats {
  const wallet = tag.padEnd(40, "x") + tag.slice(0, 1).repeat(4);
  const calls: CallView[] = returns.map((r, i) => ({
    id: `${tag}${i}`,
    sig: `${tag}sig${i}`,
    caller: wallet,
    market: "SOL",
    dir: "long",
    entry: 100,
    entrySlot: 1,
    tp: 110,
    sl: 95,
    horizonSecs: 3600,
    note: null,
    createdAt: new Date(T0 + i * H).toISOString(),
    slot: i,
    expiresAt: new Date(T0 + (i + 1) * H).toISOString(),
    status: r === 0 ? "closed" : r > 0 ? "target" : "stopped",
    exitPrice: 100 * (1 + r / 100),
    // a flat close exits at its own creation (ERRATA 2026-12-07 16:31); the others at the hour
    exitAt: new Date(r === 0 ? T0 + i * H : T0 + i * H + H / 2).toISOString(),
    returnPct: r,
    markPrice: null,
    takes: 0,
    takersVolumeUsd: 0,
  }));
  return callerStats(wallet, calls);
}

/** The markup of one caller's line on the rail: from its scorecard link to the next caller's. */
function lineOf(html: string, c: CallerStats) {
  const at = html.indexOf(`href="/u/${c.wallet}"`);
  expect(at).toBeGreaterThanOrEqual(0);
  const next = html.indexOf('href="/u/', at + 10);
  return html.slice(at, next < 0 ? undefined : next);
}
const marks = (line: string) => [...line.matchAll(/<i data-r="(\w)"/g)].map((m) => m[1]).join("");
const aria = (line: string) => /aria-label="Latest settled calls: ([^"]*)"/.exec(line)?.[1];
const streakN = (line: string) => /<span class="lb-streak-n[^"]*"(?: data-win="(\d)")?>([^<]*(?:<!-- -->)?[^<]*)<\/span>/.exec(line);

describe("callerStats: a flat close is neither a win nor a loss in the streak", () => {
  it("a newest flat leaves no run; the win rate still counts it as a settled non-win", () => {
    expect(stats("F", [0])).toMatchObject({ settled: 1, wins: 0, winRate: 0, streak: 0 });
    expect(stats("F", [2, -1, 0])).toMatchObject({ settled: 3, wins: 1, streak: 0 });
    expect(stats("F", [0]).streakEndsFlat).toBeUndefined();
  });
  it("a flat ends a run, of wins or of losses, and says so", () => {
    expect(stats("F", [-1, 0, 2, 3])).toMatchObject({ streak: 2, streakEndsFlat: true });
    expect(stats("F", [2, 0, -1])).toMatchObject({ streak: -1, streakEndsFlat: true });
  });
  it("control: wins and losses alone keep their runs, with no flat flag", () => {
    const s = stats("F", [-1, 2, 3]);
    expect(s.streak).toBe(2);
    expect("streakEndsFlat" in s).toBe(false);
    expect(stats("F", [2, -1, -0.5]).streak).toBe(-2);
  });
});

describe("the board prints a flat close in ink, never as a loss", () => {
  const FLAT = stats("FLAT", [0]);
  const RUNF = stats("RUNF", [-1, 0, 2, 3]); // two wins, after a flat
  const LOSS = stats("LOSS", [2, -1, -0.5]); // two losses, after a win
  const WINS = stats("WINS", [3]);

  function rail() {
    h.board = { callers: [WINS, RUNF, LOSS, FLAT], fill: false };
    return renderToStaticMarkup(createElement(LeaderTable, { limit: 8, showSorts: false }));
  }

  it("a caller whose only settled call closed flat: an ink dash stamp, no ✕, no 'L1', no 'loss'", () => {
    const line = lineOf(rail(), FLAT);
    expect(marks(line)).toBe("nnnnnnnnnf");
    expect(line).not.toMatch(/data-r="l"/);
    expect(line).not.toMatch(/data-win="0"/);
    expect(aria(line)).toBe("the newest closed flat at entry");
    expect(streakN(line)?.[0]).toContain("lb-none");
  });

  it("a win run ended by a flat: ✓ ✓ and the flat mark, never a ✕ for the flat", () => {
    const line = lineOf(rail(), RUNF);
    expect(marks(line)).toBe("nnnnnnufww");
    expect(aria(line)).toBe("2 wins in a row, after a flat close");
    expect(streakN(line)?.[1]).toBe("1");
  });

  it("control: a loss run ended by a win still prints ✓ ✕ ✕ and L2 in red's slot", () => {
    const line = lineOf(rail(), LOSS);
    expect(marks(line)).toBe("nnnnnnnwll");
    expect(aria(line)).toBe("2 losses in a row, after a win");
    expect(streakN(line)?.[1]).toBe("0");
  });

  it("on /leaderboard's deal too", () => {
    h.board = { callers: [WINS, LOSS, FLAT], fill: false };
    const html = renderToStaticMarkup(createElement(LeaderTable, {}));
    const deal = html.slice(0, html.indexOf('class="lb-sheet lb-field-table"'));
    const line = lineOf(deal, FLAT);
    expect(marks(line)).toBe("nnnnnnnnnf");
    expect(line).not.toMatch(/data-win="0"/);
    expect(line).not.toContain("loss");
  });
});
