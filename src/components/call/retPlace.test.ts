/**
 * The settled chart writes its return where it clears the ENTRY tag.
 *
 * Measured on the seeded demo (scr/out/app9/t/chit.mjs): the return chit (79 x 28 for '+2.00%')
 * printed over the tag 'ENTRY 49 754.00 · PHOENIX MARK' on 8 of 12 settled charts (3 calls x 1440,
 * 1024, 390, 360), wherever the call settled in its first minutes, under the tag. The geometry
 * below is those charts' own (chart-relative px).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { entryTagBox, placeReturn } from "./CallChart";

const hit = (a: { l: number; r: number; t: number; b: number }, c: typeof a) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
const chitBox = (p: ReturnType<typeof placeReturn>, w = 81, h = 28) =>
  p.side === "above"
    ? { l: p.left - w / 2, r: p.left + w / 2, t: p.top - 10 - h, b: p.top - 10 }
    : p.side === "below"
      ? { l: p.left - w / 2, r: p.left + w / 2, t: p.top, b: p.top + h }
      : p.side === "right"
        ? { l: p.left, r: p.left + w, t: p.top - h / 2, b: p.top + h / 2 }
        : { l: p.left - w, r: p.left, t: p.top - h / 2, b: p.top + h / 2 };

describe("entryTagBox estimates the tag no smaller than the browser draws it", () => {
  it("'ENTRY 49,754.00' (15) measured 130.9 x 17; '… · PHOENIX MARK' (30) 256.3; 'ENTRY 56.590' (12) 111.3", () => {
    expect(entryTagBox(62, 62.5, false, 15).r - 62).toBeGreaterThanOrEqual(130.9);
    expect(entryTagBox(72, 62.5, false, 30).r - 72).toBeGreaterThanOrEqual(256.3);
    expect(entryTagBox(62, 62.5, false, 12).r - 62).toBeGreaterThanOrEqual(111.3);
    const b = entryTagBox(62, 62.5, false, 15);
    expect([b.t, b.b]).toEqual([40.5, 57.5]); // measured 40.5 .. 57.5 above a rail at 62.5
  });
});

describe("placeReturn", () => {
  // 2rdjTHZA6J5K at 360: plot 54..238 x 16..316, rail at 62.5, ring 61.8..82.5 x 54.5..107.2
  const plot360 = { l: 54, r: 238, t: 16, b: 316 };
  const tag360 = entryTagBox(62, 62.5, false, 15);
  const ring360 = { x: 72.2, y: 80.9, rx: 10, ry: 26 };

  it("the regression: over the tag above the ring, so it is written beside the ring instead", () => {
    const p = placeReturn({ ring: ring360, highY: 58, plot: plot360, tag: tag360, w: 81 });
    expect(p.side).toBe("right");
    expect(hit(chitBox(p), tag360)).toBe(false);
    expect(chitBox(p).r).toBeLessThanOrEqual(plot360.r);
  });

  it("positive control: with no tag in the way it stays above the candle, as before", () => {
    const p = placeReturn({ ring: { x: 120, y: 220, rx: 10, ry: 30 }, highY: 190, plot: plot360, tag: tag360, w: 81 });
    expect(p.side).toBe("above");
    expect(p.top).toBe(180);
  });

  it("near the right edge it goes left of the ring first, as before", () => {
    const p = placeReturn({ ring: { x: 225, y: 200, rx: 10, ry: 30 }, highY: 170, plot: plot360, tag: tag360, w: 81 });
    expect(p.side).toBe("left");
    expect(p.left).toBe(209);
  });

  it("when neither side fits beside the ring, under it", () => {
    // a tag across the ring's height: above and right land on it, left leaves the plot
    const tag = { l: 62, r: 330, t: 70, b: 110 };
    const p = placeReturn({ ring: { x: 120, y: 100, rx: 10, ry: 20 }, highY: 88, plot: plot360, tag, w: 81 });
    expect(p.side).toBe("below");
    expect(hit(chitBox(p), tag)).toBe(false);
  });

  it("every measured overlap case clears the tag (1440 wide tag, 1024 / 390 narrow tags)", () => {
    const cases = [
      { plot: { l: 64, r: 677, t: 16, b: 316 }, tag: entryTagBox(72, 62.5, false, 30), ring: { x: 127, y: 84, rx: 10, ry: 20 }, highY: 66 },
      { plot: { l: 54, r: 463, t: 16, b: 316 }, tag: entryTagBox(62, 62.5, false, 15), ring: { x: 94, y: 81, rx: 10, ry: 23 }, highY: 60 },
      { plot: { l: 54, r: 268, t: 16, b: 316 }, tag: entryTagBox(62, 64.6, false, 15), ring: { x: 180, y: 101, rx: 10, ry: 34 }, highY: 70 },
      { plot: { l: 54, r: 463, t: 16, b: 316 }, tag: entryTagBox(62, 160, false, 12), ring: { x: 118, y: 227, rx: 10, ry: 55 }, highY: 175 },
    ];
    for (const c of cases) {
      const p = placeReturn({ ...c, w: 81 });
      expect(hit(chitBox(p), c.tag)).toBe(false);
      const b = chitBox(p);
      expect(b.l).toBeGreaterThanOrEqual(c.plot.l);
      expect(b.r).toBeLessThanOrEqual(c.plot.r);
    }
  });

  // 3zPVmxWaqruJ at 1440 (chart-relative px): a long stopped out; its ring sits ON the STOP rail.
  // Before the rails were obstacles the chit went right of the ring, across STOP, and its paper hid
  // the faded candles after the settle (12 of 24 settled demo charts crossed a rail; 71 candles).
  const plot1440 = { l: 64, r: 677, t: 16, b: 316 };
  const ring1440 = { x: 311, y: 117, rx: 10, ry: 26 };
  const rails1440 = [87, 125, 31]; // ENTRY, STOP, TARGET
  const tag1440 = entryTagBox(72, 87, false, 24);
  const faded = (l: number, t: number, b: number) => ({ box: { l, r: l + 4, t, b }, cost: 1 });
  const marks1440 = [faded(326, 118, 130), faded(334, 120, 128), faded(342, 112, 126), faded(350, 110, 122)];
  const crosses = (b: ReturnType<typeof chitBox>, ys: number[]) => ys.some((y) => y >= b.t && y <= b.b);

  it("positive control: without the chart's rails it still lies across the rail the ring sits on", () => {
    const p = placeReturn({ ring: ring1440, highY: 112, plot: plot1440, tag: tag1440, w: 81 });
    expect(p.side).toBe("right");
    expect(crosses(chitBox(p), rails1440)).toBe(true);
  });

  it("given the rails and candles it crosses no rail and covers no faded candle", () => {
    const p = placeReturn({ ring: ring1440, highY: 112, plot: plot1440, tag: tag1440, w: 81, rails: rails1440, marks: marks1440 });
    const b = chitBox(p);
    expect(crosses(b, rails1440)).toBe(false);
    expect(hit(b, tag1440)).toBe(false);
    expect(marks1440.filter((m) => hit(b, m.box))).toEqual([]);
    expect(b.l).toBeGreaterThanOrEqual(plot1440.l);
    expect(b.r).toBeLessThanOrEqual(plot1440.r);
  });

  it("beside the ring it may sit just above or just below the rail through it", () => {
    // under the ring is out of the plot and the left is taken by the tag: the right slot remains,
    // shifted off the rail it would cross
    const plot = { l: 54, r: 463, t: 16, b: 160 };
    const ring = { x: 120, y: 120, rx: 10, ry: 30 };
    const tag = { l: 54, r: 300, t: 30, b: 70 };
    const p = placeReturn({ ring, highY: 95, plot, tag, w: 81, rails: [118] });
    expect(p.side).toBe("right");
    const b = chitBox(p);
    expect(crosses(b, [118])).toBe(false);
    expect(Math.min(Math.abs(b.b - 118), Math.abs(b.t - 118))).toBe(5);
    expect(hit(b, tag)).toBe(false);
  });

  it("prefers the place that hides the least ink, a printed candle costing more than a faded one", () => {
    const ring = { x: 200, y: 150, rx: 10, ry: 20 };
    const printedRight = { box: { l: 230, r: 236, t: 140, b: 160 }, cost: 3 };
    const fadedLeft = { box: { l: 150, r: 154, t: 140, b: 160 }, cost: 1 };
    const above = { box: { l: 180, r: 220, t: 90, b: 110 }, cost: 3 };
    const below = { box: { l: 180, r: 220, t: 176, b: 200 }, cost: 3 };
    const p = placeReturn({ ring, highY: 130, plot: plot1440, tag: null, w: 81, rails: [300], marks: [printedRight, fadedLeft, above, below] });
    expect(p.side).toBe("left");
  });

  it("with nowhere clear of every rail it still clears the tag and stays in the plot", () => {
    const plot = { l: 54, r: 300, t: 16, b: 200 };
    const ring = { x: 150, y: 100, rx: 10, ry: 40 };
    const rails = Array.from({ length: 40 }, (_, i) => 16 + i * 5);
    const p = placeReturn({ ring, highY: 60, plot, tag: null, w: 81, rails });
    const b = chitBox(p);
    expect(b.l).toBeGreaterThanOrEqual(plot.l);
    expect(b.r).toBeLessThanOrEqual(plot.r);
    expect(b.b).toBeLessThanOrEqual(plot.b);
  });

  it("the CSS anchors each side the way placeReturn measures it", () => {
    const css = readFileSync(path.join(__dirname, "call.css"), "utf8");
    expect(css).toMatch(/\.rc-retLab\[data-side="right"\] \{\s*transform: translate\(0, -50%\);\s*margin-top: 0;/);
    expect(css).toMatch(/\.rc-retLab\[data-side="below"\] \{\s*transform: translate\(-50%, 0\);\s*margin-top: 0;/);
    expect(css).toMatch(/\.rc-retLab\[data-side="left"\] \{\s*transform: translate\(-100%, -50%\);/);
  });
});
