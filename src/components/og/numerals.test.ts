/**
 * og2: one rounding and one grouping rule for every numeral — the web's Doto
 * (`receipt/nums.tsx` → `DotoNum`), the share cards (`og/ReceiptCard.tsx`'s run
 * helpers) and the text formatters (`fmtPrice`, `fmtInt`, `fmtPct`).
 *
 * Grouping is decided on the ROUNDED value (999.995 → `1,000.00`, the same as
 * 1000), and rounding is the text's (`Intl`, half away from zero on the
 * shortest decimal spelling), not `toFixed`'s (the exact binary double): at
 * 99999.995 the two differ, and before `fixedDigits` the Doto stop read
 * `99,999.99` beside text that read `100,000.00`.
 *
 * `.ts`, not `.tsx` — vitest includes `src/**\/*.test.ts` only — so the web
 * numerals are rendered with `createElement` and read from their sr-only line.
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IntNum, PctNum, PriceNum } from "@/components/receipt/nums";
import { fixedDigits, groupsFrom1000, joinDotoRuns, splitDotoNum, THIN_SPACE } from "@/design/dotoSplit";
import { fmtInt, fmtPct, fmtPrice } from "@/lib/client/format";
import { siteHost } from "./host";
import { intRuns, LEVEL_MAX_PX, LEVEL_MIN_PX, levelSize, pctRuns, priceRuns } from "./ReceiptCard";

/** What a DotoNum says to a screen reader: its printed string, comma-grouped. */
const webReading = (el: Parameters<typeof renderToString>[0]): string => {
  const html = renderToString(el);
  const m = /<span class="sr-only">([^<]*)<\/span>/.exec(html);
  if (!m) throw new Error(`no sr-only line in ${html.slice(0, 120)}`);
  return m[1].replaceAll("&amp;", "&");
};
/** Intl spells a minus as U+002D; Doto as U+2212. Same number. */
const asText = (s: string) => s.replaceAll("−", "-");

const PRICE_EDGES: [number, string][] = [
  [999.994, "999.99"],
  [999.995, "1,000.00"],
  [1000, "1,000.00"],
  [9999.995, "10,000.00"],
  [99999.995, "100,000.00"],
  [999999.995, "1,000,000.00"],
  [-999.995, "-1,000.00"],
  [99.9995, "100.000"],
  [71.97, "71.970"],
  [105123.45, "105,123.45"],
];

describe("prices: web Doto, OG card and fmtPrice print the same digits", () => {
  it.each(PRICE_EDGES)("%s prints %s", (p, want) => {
    expect(fmtPrice(p)).toBe(want);
    for (const size of [12, 18, 30, 31, 32, 44, 96]) {
      const og = joinDotoRuns(priceRuns(p, size));
      // Below 32 px the separator is a thin space (ERRATA 2026-12-03 19:11), from 32 a comma.
      if (size < 32) expect(og.includes(",")).toBe(false);
      else expect(og.includes(THIN_SPACE)).toBe(false);
      expect(asText(og.replaceAll(THIN_SPACE, ","))).toBe(want);
      expect(asText(webReading(createElement(PriceNum, { p, size })))).toBe(want);
    }
  });

  it("groups on the value as it prints, for both signs", () => {
    expect(groupsFrom1000(999.994, 2)).toBe(false);
    expect(groupsFrom1000(999.995, 2)).toBe(true);
    expect(groupsFrom1000(1000, 2)).toBe(true);
    expect(groupsFrom1000(-999.995, 2)).toBe(true);
    expect(groupsFrom1000(999.4, 0)).toBe(false);
    expect(groupsFrom1000(999.5, 0)).toBe(true);
  });
});

describe("fixedDigits rounds like the text, not like toFixed", () => {
  it("rounds the shortest decimal spelling half away from zero", () => {
    // Positive control: toFixed really does disagree on these doubles.
    expect((99999.995).toFixed(2)).toBe("99999.99");
    expect((1.005).toFixed(2)).toBe("1.00");
    expect(fixedDigits(99999.995, 2)).toBe("100000.00");
    expect(fixedDigits(1.005, 2)).toBe("1.01");
    expect(fixedDigits(-1.005, 2)).toBe("1.01");
    expect(fixedDigits(0.0049, 2)).toBe("0.00");
    expect(fixedDigits(1e21, 0)).toBe("1000000000000000000000");
  });

  it("splitDotoNum's default 10,000 grouping also reads the rounded whole", () => {
    expect(joinDotoRuns(splitDotoNum(9999.995, { frac: 2 }))).toBe("10,000.00");
    expect(joinDotoRuns(splitDotoNum(9999.994, { frac: 2 }))).toBe("9999.99");
    expect(joinDotoRuns(splitDotoNum("99999.995", { frac: 2 }))).toBe("100,000.00");
  });
});

describe("counts and returns", () => {
  it.each([
    [999.4, "999"],
    [999.5, "1,000"],
    [9999.5, "10,000"],
    [999999.5, "1,000,000"],
  ])("count %s prints %s on web, OG and fmtInt", (n, want) => {
    expect(fmtInt(n)).toBe(want);
    expect(joinDotoRuns(intRuns(n, 44))).toBe(want);
    expect(webReading(createElement(IntNum, { n, size: 44 }))).toBe(want);
  });

  it.each([
    [1.005, "+1.01%"],
    [-2.675, "−2.68%"],
    [3, "+3.00%"],
    [0.004, "+0.00%"],
  ])("return %s prints %s on web and OG, and matches fmtPct", (x, want) => {
    expect(joinDotoRuns(pctRuns(x, 96))).toBe(want);
    expect(webReading(createElement(PctNum, { x, size: 96 }))).toBe(want);
    expect(fmtPct(x)).toBe(want);
  });
});

describe("call card: ENTRY / TARGET / STOP are set for the feed (DESIGN §7.13)", () => {
  it("print at 44 px, step down to fit the 648 px column, and never go under 28 px", () => {
    expect([LEVEL_MAX_PX, LEVEL_MIN_PX]).toEqual([44, 28]);
    expect(levelSize([71.97, 69.811, 73.409])).toBe(44); // SOL
    expect(levelSize([56165, 56726.65, 55715.68])).toBe(37); // BTC
    expect(levelSize([105123.45, 112999.99, 99999.995])).toBe(33); // six-figure BTC
    expect(levelSize([123456789.12, 123456789.12, 123456789.12])).toBe(28); // the floor
    expect(levelSize([null, null, null])).toBe(44); // three dash cells
  });
});

describe("siteHost: the bare host the cards print", () => {
  it.each([
    ["https://receipts.example", "receipts.example"],
    ["https://receipts.example/", "receipts.example"],
    ["HTTPS://Receipts.Example/app/", "receipts.example"],
    ["receipts.example", "receipts.example"],
    ["  receipts.example/  ", "receipts.example"],
    ["http://localhost:3245", "localhost:3245"],
    ["", "localhost:3000"],
    [undefined, "localhost:3000"],
    ["http://", "localhost:3000"],
  ])("%j → %s", (raw, want) => {
    expect(siteHost(raw)).toBe(want);
  });
});
