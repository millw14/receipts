/**
 * og2: the call card's fit rules — the parts of `og/ReceiptCard.tsx` that
 * decide where things go when a value is wide, so a share card never prints
 * off its edge, under its band or into its neighbour.
 *
 * - the return (Doto 96, §8.3) steps down only when it and the turned status
 *   stamp would not share the 648 px column with 18 px between them;
 * - the slip's link line stays on ONE line (its foot runs under the band):
 *   12 px for the usual host, smaller for a long deploy host, the path alone
 *   past the 8 px floor;
 * - Martian Mono's advance is 0.7 em (MartianMono-500.ttf hmtx 700 / 1000).
 */
import { describe, expect, it } from "vitest";
import { monoFit, pctRuns, RET_MAX_PX, returnSize, slipLink, stampSpan } from "./ReceiptCard";

const COL = 648;
const STAMPS = ["TARGET HIT", "STOPPED OUT", "EXPIRED", "ON RECORD"] as const;
const ANGLES = [-8, -4.5, 0, 2.25, 4]; // §7.12: −8° to +4°

/** The numeral's width at `size`, the way the card measures it (Doto 0.6 em a cell, the dot, Martian's `%`). */
const width = (ret: number, size: number) =>
  pctRuns(ret, size).reduce(
    (w, r) =>
      w +
      (r.t === "dp"
        ? Math.round((0.08 + (700 - 760) / 15000 + 0.2) * size)
        : r.t === "mono"
          ? (0.08 + 0.62 * 0.7 * r.s.length) * size
          : 0.6 * r.s.length * size),
    0,
  );

describe("og2: the call card's return shares its row with the stamp", () => {
  it("every one- and two-digit return prints at 96 beside TARGET HIT, ON RECORD or EXPIRED, at every stamp angle", () => {
    for (const ret of [0, 0.01, 3.92, -2.54, 54.32, -54.32, 99.99, -99.99])
      for (const text of ["TARGET HIT", "ON RECORD", "EXPIRED"])
        for (const rotate of ANGLES) expect(returnSize(ret, { text, rotate }), `${ret} ${text} ${rotate}`).toBe(RET_MAX_PX);
  });

  it("a pending call (no stamp) and an absent return print at 96", () => {
    expect(returnSize(12095.12, null)).toBe(RET_MAX_PX);
    expect(returnSize(null, { text: "ON RECORD", rotate: -8 })).toBe(RET_MAX_PX);
  });

  it("a wide return steps down until it clears the turned stamp by 18 px, never under 48", () => {
    for (const ret of [903.25, 1526.02, -1234.15, 12095.12, -12095.12, 123456.78])
      for (const text of STAMPS)
        for (const rotate of ANGLES) {
          const size = returnSize(ret, { text, rotate });
          expect(size).toBeGreaterThanOrEqual(48);
          if (size > 48) expect(width(ret, size) + 18 + 6 + stampSpan(text, 40, rotate), `${ret} ${text} ${rotate}`).toBeLessThanOrEqual(COL);
        }
    expect(returnSize(1526.02, { text: "TARGET HIT", rotate: -8 })).toBeLessThan(RET_MAX_PX);
  });

  it("the stamp's footprint is at least the rendered one (TARGET HIT at 40 px: 224 px of ink on the 4kQz9xWmPa7T card)", () => {
    for (const rotate of ANGLES) expect(stampSpan("TARGET HIT", 40, rotate)).toBeGreaterThanOrEqual(224);
    // turning a box widens its footprint
    expect(stampSpan("STOPPED OUT", 40, -8)).toBeGreaterThan(stampSpan("STOPPED OUT", 40, 0));
  });
});

describe("og2: the slip's link line is one line", () => {
  const W = 316; // the slip's 372 px less its 28 px margins

  it("the usual host prints at 12 px, as before", () => {
    expect(slipLink("receipts.example", "4kQz9xWmPa7T", W)).toEqual({ text: "receipts.example/c/4kQz9xWmPa7T", size: 12 });
    expect(slipLink("localhost:3000", "4kQz9xWmPa7T", W).size).toBe(12);
  });

  it("a long deploy host steps the line down to fit, never under 8 px", () => {
    const l = slipLink("receipts-solana.vercel.app", "4kQz9xWmPa7T", W);
    expect(l.text).toBe("receipts-solana.vercel.app/c/4kQz9xWmPa7T");
    expect(l.size).toBeLessThan(12);
    expect(l.size).toBeGreaterThanOrEqual(8);
    expect(l.text.length * (0.7 + 0.1) * l.size).toBeLessThanOrEqual(W);
  });

  it("past the floor the line prints the path alone", () => {
    const l = slipLink("a-very-long-preview-deployment-host-name.vercel.app", "4kQz9xWmPa7T", W);
    expect(l).toEqual({ text: "/c/4kQz9xWmPa7T", size: 12 });
  });

  it("monoFit is the largest half-pixel size that fits, capped at the max", () => {
    expect(monoFit(10, 1000, 14, 0.1)).toBe(14);
    const s = monoFit(46, 436, 14, 1.6 / 14);
    expect(46 * (0.7 + 1.6 / 14) * s).toBeLessThanOrEqual(436);
    expect(46 * (0.7 + 1.6 / 14) * (s + 0.5)).toBeGreaterThan(436);
    expect(s * 2).toBe(Math.round(s * 2));
  });
});
