import { describe, expect, it } from "vitest";
import { closedFlat, flatWhy, fmtRet, retSign, streakTone } from "./flat";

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

describe("streakTone: a run of flat closes is a non-win run in ink, never red", () => {
  const at = (m: number) => new Date(Date.UTC(2026, 11, 7, 12, m)).toISOString();
  const flat = (m: number) => ({ status: "closed", returnPct: 0, createdAt: at(m), exitAt: at(m), slot: m });
  const lost = (m: number) => ({ status: "stopped", returnPct: -1.2, createdAt: at(m - 5), exitAt: at(m), slot: m });
  const won = (m: number) => ({ status: "target", returnPct: 0.8, createdAt: at(m - 5), exitAt: at(m), slot: m });
  it("is ink when every call in the run closed flat", () => {
    expect(streakTone(-1, [flat(10)])).toBe("ink");
    expect(streakTone(-2, [flat(10), flat(20), won(5)])).toBe("ink");
  });
  it("is red when one call in the run lost, and green on a win streak (the controls)", () => {
    expect(streakTone(-2, [flat(20), lost(10), won(5)])).toBe("short");
    expect(streakTone(-1, [lost(10)])).toBe("short");
    expect(streakTone(2, [won(10), won(20)])).toBe("long");
  });
  it("reads the newest run only, as the index orders it", () => {
    // newest first: flat(30), then the older loss is outside a run of one
    expect(streakTone(-1, [lost(10), flat(30)])).toBe("ink");
    expect(streakTone(-2, [lost(10), flat(30)])).toBe("short");
  });
});
