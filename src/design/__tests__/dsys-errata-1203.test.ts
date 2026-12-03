/**
 * src/design/__tests__/dsys-errata-1203.test.ts — the pure halves of the
 * 2026-12-03 dsys errata. Owner `dsys`.
 *
 * 19:11  DotoNum's group separator is U+2009 below 32px and the comma at >= 32px,
 *        and a thin-spaced string round-trips like a comma-grouped one.
 * 19:12  The hand ring's overshoot leaves the ellipse: drawn at rx, ry x 1.06 with
 *        the start rotated 8 deg. The `clock` face (a UI mark, over = 0) is
 *        untouched.
 *
 * The rendered halves (the dot size of 18:57, the roll window, the Sheet's one
 * close) are measured on /dev/_views/dsys and /dev/_views/app1, not here: vitest
 * runs in node, with no layout and no font.
 */
import { describe, expect, it } from "vitest";
import {
  DOTO_COMMA_MIN_PX,
  THIN_SPACE,
  groupSeparator,
  joinDotoRuns,
  splitDotoNum,
} from "../DotoNum";
import { GLYPH_PATHS, RING_OVERSHOOT_GROW, RING_START_DEG, ringPath } from "../glyphs/paths";

const T = THIN_SPACE;

describe("ERRATA 2026-12-03 19:11 — the group separator by size", () => {
  it("is U+2009 below 32px and the comma from 32px up", () => {
    expect(DOTO_COMMA_MIN_PX).toBe(32);
    expect(T).toBe(" ");
    for (const px of [18, 20, 24, 28, 31, 31.9]) expect(groupSeparator(px)).toBe(T);
    for (const px of [32, 44, 64, 96]) expect(groupSeparator(px)).toBe(",");
  });

  it("groups with the separator it is given, and keeps ',' as the default", () => {
    expect(joinDotoRuns(splitDotoNum(312447901, {}))).toBe("312,447,901");
    expect(joinDotoRuns(splitDotoNum(312447901, { sep: T }))).toBe(`312${T}447${T}901`);
    expect(joinDotoRuns(splitDotoNum(1234567.5, { frac: 1, sep: T }))).toBe(`1${T}234${T}567.5`);
    // The absent row draws its group runs with the same separator, so the
    // absent and present widths still agree at every size.
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: 9, group: true, frac: 0, sep: T }))).toBe(
      `———${T}———${T}———`,
    );
  });

  it("sets the thin space in the Doto run, exactly where the comma was", () => {
    const thin = splitDotoNum(477051720, { sep: T });
    const comma = splitDotoNum(477051720, {});
    expect(thin.map((r) => r.t)).toEqual(comma.map((r) => r.t));
    expect(thin.map((r) => r.s.replaceAll(T, ","))).toEqual(comma.map((r) => r.s));
    expect(thin.every((r) => !r.s.includes(","))).toBe(true);
  });

  it("round-trips a thin-spaced string as it round-trips a comma-grouped one", () => {
    for (const n of [1234, 312447901, 1000000]) {
      const thin = joinDotoRuns(splitDotoNum(n, { group: true, sep: T }));
      expect(thin).toContain(T);
      expect(joinDotoRuns(splitDotoNum(thin, { sep: T }))).toBe(thin);
      // A thin-spaced string re-rendered at a comma size regroups with commas.
      expect(joinDotoRuns(splitDotoNum(thin, {}))).toBe(joinDotoRuns(splitDotoNum(n, { group: true })));
    }
  });
});

/* The ellipse's normalised radius of a point: 1 on the ellipse (rx, ry) about (12, 12). */
const rho = (x: number, y: number, rx: number, ry: number) => Math.hypot((x - 12) / rx, (y - 12) / ry);
/* Every `A` command's radii and endpoint, plus the `M` start. */
function parse(d: string) {
  const m = /^M([\d.]+) ([\d.]+)/.exec(d);
  const arcs = [...d.matchAll(/A([\d.]+) ([\d.]+) 0 [01] [01] ([\d.]+) ([\d.]+)/g)].map((a) => a.slice(1).map(Number));
  return { start: m ? [Number(m[1]), Number(m[2])] : null, arcs };
}

describe("ERRATA 2026-12-03 19:12 — the hand ring's overshoot leaves the ellipse", () => {
  const RX = 8.5;
  const RY = 7.4;

  it("starts 8 deg off the major axis, on the base ellipse", () => {
    expect(RING_START_DEG).toBe(-8);
    const { start } = parse(GLYPH_PATHS.ring);
    expect(start).not.toBeNull();
    const [x, y] = start as number[];
    expect(rho(x, y, RX, RY)).toBeCloseTo(1, 3);
    const deg = (Math.atan2((y - 12) / RY, (x - 12) / RX) * 180) / Math.PI;
    expect(deg).toBeCloseTo(-8, 1);
  });

  it("draws the overshoot at rx, ry x 1.06 and ends it on that grown ellipse", () => {
    expect(RING_OVERSHOOT_GROW).toBe(1.06);
    const { arcs } = parse(GLYPH_PATHS.ring);
    expect(arcs).toHaveLength(3);
    const [rx, ry, ex, ey] = arcs[2];
    expect(rx).toBeCloseTo(RX * 1.06, 2);
    expect(ry).toBeCloseTo(RY * 1.06, 2);
    expect(rho(ex, ey, RX, RY)).toBeCloseTo(1.06, 3);
    // The two closing half-arcs stay on the base ellipse.
    for (const a of arcs.slice(0, 2)) {
      expect(a[0]).toBe(RX);
      expect(a[1]).toBe(RY);
      expect(rho(a[2], a[3], RX, RY)).toBeCloseTo(1, 3);
    }
  });

  it("CONTROL: the first build's ring ended its overshoot ON the ellipse, so the test can fail", () => {
    const first = "M20.5 12A8.5 7.4 0 1 1 3.5 12A8.5 7.4 0 1 1 20.5 12A8.5 7.4 0 0 1 20.314 13.539";
    const [rx, , ex, ey] = parse(first).arcs[2];
    expect(rx).toBe(RX);
    expect(rho(ex, ey, RX, RY)).toBeCloseTo(1, 3);
    expect(GLYPH_PATHS.ring).not.toBe(first);
  });

  it("leaves the clock face byte-identical: a UI mark has no pen", () => {
    expect(ringPath(8, 8, 0)).toBe("M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12A8 8 0 0 1 20 12");
    expect(GLYPH_PATHS.clock.endsWith("M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12A8 8 0 0 1 20 12")).toBe(true);
  });
});
