/**
 * The client half of the example fill (ERRATA 2026-12-04 22:20). app8.
 *
 * `exampleStart` / `sortSegments`: where the rule goes, and that a client-side sort (the board's
 * sort keys) never mixes the example segment into the live one. The tab's demo choice is pinned in
 * src/lib/client/demo.test.ts.
 */
import { describe, expect, it } from "vitest";
import { EXAMPLE_RULE, exampleStart, sortSegments } from "./ExampleRule";

type Row = { id: string; demo?: boolean; score: number };
const live = (id: string, score: number): Row => ({ id, score });
const demo = (id: string, score: number): Row => ({ id, score, demo: true });

describe("exampleStart: the index the rule goes above", () => {
  it("is the first demo row of a filled list, 0 when every row is an example", () => {
    expect(exampleStart([live("a", 1), live("b", 2), demo("x", 3)], true)).toBe(2);
    expect(exampleStart([demo("x", 3), demo("y", 1)], true)).toBe(0);
  });
  it("is -1 without fill (demo mode mixes rows by time: no rule), with no demo row, or out of shape", () => {
    expect(exampleStart([live("a", 1), demo("x", 3)], false)).toBe(-1);
    expect(exampleStart([live("a", 1), live("b", 2)], true)).toBe(-1);
    expect(exampleStart([], true)).toBe(-1);
    expect(exampleStart([live("a", 1), demo("x", 3), live("b", 2)], true)).toBe(-1);
  });
});

describe("sortSegments: a client sort never lets an example outrank a live row", () => {
  const rows = [live("a", 1), live("b", 5), demo("x", 99), demo("y", 50)];
  const byScore = (p: Row, q: Row) => q.score - p.score;
  it("filled: live sorted, then examples sorted", () => {
    expect(sortSegments(rows, true, byScore).map((r) => r.id)).toEqual(["b", "a", "x", "y"]);
  });
  it("not filled (demo mode, or live only): one sort over everything, as before", () => {
    expect(sortSegments(rows, false, byScore).map((r) => r.id)).toEqual(["x", "y", "b", "a"]);
  });
  it("does not mutate its input", () => {
    const copy = [...rows];
    sortSegments(rows, true, byScore);
    expect(rows).toEqual(copy);
  });
});

describe("the rule's words", () => {
  it("say plainly what the rows below are", () => {
    expect(EXAMPLE_RULE).toEqual({ word: "EXAMPLE", line: "Seeded rows, overprinted DEMO. Not real calls.", demo: "DEMO" });
  });
});
