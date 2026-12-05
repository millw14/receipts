/**
 * The client half of the example fill (ERRATA 2026-12-04 22:20). app8.
 *
 * `exampleStart` / `sortSegments`: where the rule goes, and that a client-side sort (the board's
 * sort keys) never mixes the example segment into the live one. The tab's demo choice is pinned in
 * src/lib/client/demo.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXAMPLE_RULE, EXAMPLE_RULE_CSS, exampleStart, rankOf, sortSegments } from "./ExampleRule";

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

describe("rankOf: live rows rank 1..n, examples are never ranked", () => {
  it("at 0, 1, 3 and 5 live callers the examples carry no number", () => {
    for (const n of [0, 1, 3, 5]) {
      const rows = [...Array.from({ length: n }, (_, i) => live(`l${i}`, i)), demo("x", 9), demo("y", 8)];
      const ex = exampleStart(rows, true);
      expect(rows.map((_, i) => rankOf(i, ex))).toEqual([...Array.from({ length: n }, (_, i) => i + 1), null, null]);
    }
  });
  it("without an example segment (demo mode, live only) every row is ranked as before", () => {
    expect([0, 1, 2].map((i) => rankOf(i, -1))).toEqual([1, 2, 3]);
  });
});

describe("the rule's words", () => {
  it("say plainly what the rows below are", () => {
    expect(EXAMPLE_RULE).toEqual({ word: "EXAMPLE", line: "Seeded rows, overprinted DEMO. Not real calls.", demo: "DEMO" });
  });
});

describe("the rule's leader never shrinks to a stub (app8 polish)", () => {
  it("the words sit in one box and the leader beside it on a wrapping row, so a narrow host puts the leader under the text", () => {
    const css = EXAMPLE_RULE_CSS.replace(/\s+/g, " ");
    expect(css).toMatch(/\.r-exr\{display:flex;flex-wrap:wrap;/);
    expect(css).toMatch(/\.r-exr-m\{display:flex;flex:0 1 auto;/);
    // the leader asks for 24 px and grows: on its own row it runs the host's full width
    expect(css).toMatch(/\.r-exr-dots\{flex:1 0 24px;/);
    const src = readFileSync(path.join(__dirname, "ExampleRule.tsx"), "utf8");
    expect(src).toMatch(/<span className="r-exr-m">\s*<span className="r-exr-k">\{word\}<\/span>\s*<span className="r-exr-t">\{line\}<\/span>\s*<\/span>\s*<span className="r-exr-dots"/);
  });
});
