/**
 * r18 fixes on the caller page (/u/<wallet>):
 *  - ART18-06: the returns strip's axis step comes from the room, so labels stay >= 18 px apart
 *    at any return (a ±99.99 % record printed 19 labels over each other in 180 px);
 *  - A18-16: a statement line's accessible name says its facts in words, not "12 - 05 ETH L … TGT";
 *  - A18-08: the strip is one tab stop, not one per bar;
 *  - A18-10: at 320 the statement's market column holds a five-letter ticker.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CallView } from "@/lib/types";
import { returnTick, ReturnsChart } from "./ReturnsChart";
import { statementRowLabel } from "./Statement";

const H = 180;
/** What the strip prints: every multiple of the step inside ±maxAbs, zero apart. */
function labels(maxAbs: number) {
  const tick = returnTick(maxAbs, H);
  const out: number[] = [];
  for (let v = -Math.floor(maxAbs / tick) * tick; v <= maxAbs; v += tick) if (v !== 0) out.push(v);
  return { tick, out, gapPx: tick * ((H / 2 - 8) / Math.max(1, maxAbs)) };
}

describe("returnTick (ART18-06)", () => {
  it("keeps the seeded record's axis as it was (±1, ±2 for returns within 2.5 %)", () => {
    expect(labels(2.5)).toMatchObject({ tick: 1, out: [-2, -1, 1, 2] });
    expect(returnTick(1)).toBe(1);
  });

  it.each([4, 8, 20, 60, 75, 99.99, 250, 1999])("labels at maxAbs %s stay >= 18 px apart, <= 4 a side", (m) => {
    const { out, gapPx } = labels(m);
    expect(gapPx).toBeGreaterThanOrEqual(18);
    expect(out.filter((v) => v > 0).length).toBeLessThanOrEqual(4);
    expect(out.filter((v) => v > 0).length).toBeGreaterThanOrEqual(1);
  });

  it("the old rule (capped at 10 %) fails the same check: the control", () => {
    const old = (m: number) => (m >= 20 ? 10 : m >= 8 ? 5 : m >= 4 ? 2 : 1);
    const gap = old(99.99) * ((H / 2 - 8) / 99.99);
    expect(gap).toBeLessThan(18);
  });
});

const call = (over: Partial<CallView>): CallView =>
  ({
    id: "c1",
    market: "ETH",
    dir: "long",
    status: "target",
    returnPct: 1.2,
    createdAt: "2026-12-05T10:00:00.000Z",
    exitAt: "2026-12-05T12:00:00.000Z",
    ...over,
  }) as CallView;

describe("statementRowLabel (A18-16)", () => {
  it("says the row in words", () => {
    expect(statementRowLabel(call({}))).toBe("5 December: ETH-PERP long, +1.20%, hit target");
    expect(statementRowLabel(call({ market: "NVDA", returnPct: -1.5, status: "stopped" }))).toBe(
      "5 December: NVDA-PERP long, −1.50%, stopped out",
    );
    expect(statementRowLabel(call({ dir: "short", status: "open", returnPct: null }))).toBe("5 December: ETH-PERP short, open");
  });
  it("is the line's content, not an aria-label at odds with its printed text (axe label-content-name-mismatch)", () => {
    const src = readFileSync(path.join(__dirname, "Statement.tsx"), "utf8");
    const line = src.slice(src.indexOf("<a key={c.id}"), src.indexOf("</a>", src.indexOf("<a key={c.id}")));
    expect(line).not.toMatch(/aria-label=/);
    expect(line).toMatch(/<span className="sr-only">\{statementRowLabel\(c\)\}<\/span>/);
    // every printed column is hidden from the name: five of them
    expect(line.match(/aria-hidden="true"/g)?.length).toBe(5);
  });
});

describe("ReturnsChart is one tab stop (A18-08)", () => {
  it("puts tabindex on the strip only, never on a bar", () => {
    const calls = [1, -2, 3, -1.5, 2.5].map((r, i) =>
      call({ id: `c${i}`, returnPct: r, status: r > 0 ? "target" : "stopped", exitAt: `2026-12-0${i + 1}T00:00:00.000Z` }),
    );
    const html = renderToStaticMarkup(createElement(ReturnsChart, { calls }));
    expect(html.match(/tabindex="0"/g)?.length).toBe(1);
    expect(html).toMatch(/<svg[^>]*tabindex="0"/);
    expect(html).toContain('role="status"');
  });
});

describe("the statement at 320 (A18-10)", () => {
  it("leaves the market column room for 'NVDA' (30 px) in a 220 px statement", () => {
    const css = readFileSync(path.join(__dirname, "caller.css"), "utf8");
    const m = css.match(/@media \(max-width: 359\.98px\) \{\s*\.ru-cols \{\s*grid-template-columns: ([^;]+);\s*column-gap: (\d+)px;/);
    expect(m).not.toBeNull();
    const fixed = m![1].split(" ").filter((t) => t.endsWith("px")).map((t) => parseFloat(t));
    expect(fixed).toEqual([42, 16, 58, 31]);
    const market = 220 - fixed.reduce((a, b) => a + b, 0) - 4 * Number(m![2]);
    expect(market).toBeGreaterThanOrEqual(45);
    // the control: the desktop grid left it 20 px
    expect(220 - (44 + 16 + 70 + 38) - 4 * 8).toBe(20);
  });

  it("steps the header address down so its 13 glyphs stay in their box (no sideways scroll at 320)", () => {
    const css = readFileSync(path.join(__dirname, "caller.css"), "utf8");
    const m = css.match(/\.ru-addr \{[^}]*font-size: clamp\((\d+)px, (\d+)vw - (\d+)px, (\d+)px\);/);
    expect(m).not.toBeNull();
    const [lo, k, off, hi] = m!.slice(1).map(Number);
    const glyphPerPx = 200 / 22; // measured: the 13-glyph short address is 200 px wide at 22 px
    const fs = (vw: number) => Math.min(hi, Math.max(lo, (k * vw) / 100 - off));
    for (const vw of [320, 340, 360, 375, 390, 430]) expect(fs(vw) * glyphPerPx).toBeLessThanOrEqual(vw - 162);
    expect(fs(390)).toBe(22); // phones from 390 up and every wider layout keep the 22 px address
    expect(fs(1440)).toBe(22);
    expect(22 * glyphPerPx).toBeGreaterThan(320 - 162); // the control: 200 px in a 158 px box
  });
});
