import { describe, expect, it } from "vitest";
import { closedFlat, FLAT_NOTE, FLAT_NOTE_MARKET, flatNote, flatWhy, fmtRet, levelPast, retSign } from "./flat";

const T = "2026-12-07T14:24:23.000Z";

describe("closedFlat", () => {
  it("is a closed call whose exit is its own block time", () => {
    expect(closedFlat({ status: "closed", createdAt: T, exitAt: T })).toBe(true);
    // the same instant in another ISO spelling
    expect(closedFlat({ status: "closed", createdAt: T, exitAt: "2026-12-07T14:24:23Z" })).toBe(true);
  });
  it("is not an expiry, a touch, or a call still running", () => {
    // a 24H call closed at its expiry, and one closed a minute after its stamp (the shortest horizon)
    expect(closedFlat({ status: "closed", createdAt: T, exitAt: "2026-12-08T14:24:23.000Z" })).toBe(false);
    expect(closedFlat({ status: "closed", createdAt: T, exitAt: "2026-12-07T14:25:23.000Z" })).toBe(false);
    expect(closedFlat({ status: "target", createdAt: T, exitAt: T })).toBe(false);
    expect(closedFlat({ status: "stopped", createdAt: T, exitAt: T })).toBe(false);
    expect(closedFlat({ status: "open", createdAt: T, exitAt: null })).toBe(false);
    expect(closedFlat({ status: "closed", createdAt: null, exitAt: null })).toBe(false);
    expect(closedFlat({ status: "closed", createdAt: "not a date", exitAt: "not a date" })).toBe(false);
  });
});

describe("fmtRet / retSign: an exact zero is flat and unsigned", () => {
  it("prints 0.00% for zero, and fmtPct's signs otherwise", () => {
    expect(fmtRet(0)).toBe("0.00%");
    expect(fmtRet(-0)).toBe("0.00%");
    expect(fmtRet(0, 0)).toBe("0%");
    expect(fmtRet(1.5)).toBe("+1.50%");
    expect(fmtRet(-1.5)).toBe("−1.50%");
    expect(fmtRet(null)).toBe("—");
    // control: fmtPct itself still prints the plus-minus for zero
    expect(fmtRet(0)).not.toMatch(/[+±−]/);
  });
  it("asks DotoNum for no sign on zero", () => {
    expect(retSign(0)).toBe("auto");
    expect(retSign(2)).toBe("always");
    expect(retSign(-2)).toBe("always");
    expect(retSign(null)).toBe("always");
  });
});

describe("flatWhy: the entry rules on the receipt's own numbers", () => {
  const long = { dir: "long" as const, entry: 61.38, tp: 64, sl: 59 };
  it("passes a call whose levels the index would score (then the market was closed)", () => {
    expect(flatWhy(long)).toBeNull();
    expect(flatWhy({ dir: "short", entry: 61.38, tp: 59, sl: 64 })).toBeNull();
    expect(flatWhy({ ...long, tp: null, sl: null })).toBeNull();
    expect(flatWhy({ ...long, entry: null })).toBeNull();
  });
  it("finds a level the entry already reached or passed (voidIfPastLevels)", () => {
    expect(flatWhy({ ...long, tp: 61.2 })).toEqual({ kind: "past", level: "target", price: 61.2 });
    expect(flatWhy({ ...long, tp: 61.38 })).toEqual({ kind: "past", level: "target", price: 61.38 });
    expect(flatWhy({ ...long, sl: 61.5 })).toEqual({ kind: "past", level: "stop", price: 61.5 });
    expect(flatWhy({ dir: "short", entry: 61.38, tp: 62, sl: 64 })).toEqual({ kind: "past", level: "target", price: 62 });
    expect(flatWhy({ dir: "short", entry: 61.38, tp: 59, sl: 61 })).toEqual({ kind: "past", level: "stop", price: 61 });
  });
  it("finds a level under 0.25 % away, or more than 20x / under 1/20 of the entry (checkLevels)", () => {
    // 0.2 % above the entry: right side, too close
    expect(flatWhy({ ...long, tp: 61.38 * 1.002 })?.kind).toBe("close");
    // 0.3 % is far enough: a positive control for the bound
    expect(flatWhy({ ...long, tp: 61.38 * 1.003 })).toBeNull();
    expect(flatWhy({ ...long, tp: 61.38 * 21 })).toEqual({ kind: "far", level: "target", price: 61.38 * 21 });
    expect(flatWhy({ ...long, sl: 61.38 / 25 })).toEqual({ kind: "far", level: "stop", price: 61.38 / 25 });
    expect(flatWhy({ ...long, sl: 61.38 / 19 })).toBeNull();
  });
});

describe("flatWhy at the server's distance (MIN_LEVEL_DISTANCE_PCT is an env value)", () => {
  const long = { dir: "long" as const, entry: 100, tp: 100.4, sl: 95 };
  it("uses the distance it is given, and 0.25 % without one", () => {
    expect(flatWhy(long)).toBeNull();
    expect(flatWhy(long, 0.5)).toEqual({ kind: "close", level: "target", price: 100.4 });
    // control: the same call under a smaller rule passes
    expect(flatWhy(long, 0.1)).toBeNull();
  });
});

describe("levelPast: a level at or beyond the entry, on its wrong side", () => {
  it("finds the wrong-side leg for either side", () => {
    expect(levelPast({ dir: "long", entry: 61.38, tp: 61.2, sl: 60 })).toEqual({ kind: "past", level: "target", price: 61.2 });
    expect(levelPast({ dir: "long", entry: 61.38, tp: 62, sl: 61.38 })).toEqual({ kind: "past", level: "stop", price: 61.38 });
    expect(levelPast({ dir: "short", entry: 61.38, tp: 62, sl: 64 })).toEqual({ kind: "past", level: "target", price: 62 });
  });
  it("is null for levels on their right sides, however close or far (those are flatWhy's)", () => {
    expect(levelPast({ dir: "long", entry: 61.38, tp: 61.39, sl: 1 })).toBeNull();
    expect(levelPast({ dir: "short", entry: 61.38, tp: 59, sl: 64 })).toBeNull();
    expect(levelPast({ dir: "long", entry: null, tp: 1, sl: 100 })).toBeNull();
    expect(levelPast({ dir: "long", entry: 61.38, tp: null, sl: null })).toBeNull();
  });
});

describe("flatNote: the receipt page's line never contradicts Verify", () => {
  it("says the levels when one of them broke an entry rule", () => {
    expect(flatNote({ dir: "long", entry: 61.38, tp: 61.2, sl: 60 })).toBe(FLAT_NOTE);
    expect(flatNote({ dir: "long", entry: 61.38, tp: 61.38 * 1.002, sl: 60 })).toBe(FLAT_NOTE);
    expect(flatNote({ dir: "long", entry: 61.38, tp: 63, sl: 61.38 / 25 })).toBe(FLAT_NOTE);
  });
  it("says the market when the levels pass (the market-closed path), in the brief's words", () => {
    expect(flatNote({ dir: "long", entry: 61.51, tp: 63.3553, sl: 60.2798 })).toBe(FLAT_NOTE_MARKET);
    expect(FLAT_NOTE_MARKET).toBe(
      "Closed flat at entry: the market was not trading when it landed, so it scores 0 % and counts as a non-win.",
    );
    expect(FLAT_NOTE_MARKET).not.toMatch(/crossed|out of bounds|expir/);
    // control: the levels' sentence does name them
    expect(FLAT_NOTE).toMatch(/levels were already crossed or out of bounds/);
  });
});
