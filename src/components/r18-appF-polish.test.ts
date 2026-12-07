/**
 * r18 appF polish, pinned. Each has its control.
 *  - the /u stat grid: one value size for all six cells, and 36 px below 1240 (the <1240 block sat
 *    before the base rule and lost on source order; per-cell fit printed 44 / 30.8 / 36.5 px in a row)
 *  - /leaderboard under 600 px: the list prints the active sort's figure, named ('WIN 67%')
 *  - the two chart strips take the same keys (Home / End / Escape on /c too)
 *  - the ENTRY tag never prints over the settle ring (it takes the other side, or slides past it)
 *  - the share card's DEMO / SPECIMEN in the app's 80 % DEMO ink
 *  - the /u statement writes calls as the board does: '4 · 3 SETTLED'
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallerStats } from "@/lib/types";

const api = vi.hoisted(() => ({ board: undefined as unknown }));
vi.mock("@/lib/client/useApi", () => ({
  useApi: () => ({ data: api.board, error: undefined, loading: api.board === undefined, refresh: () => {} }),
  useNow: () => null,
}));

const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

const stats = (over: Partial<CallerStats> = {}): CallerStats => ({
  wallet: "W".padEnd(44, "w"),
  calls: 4,
  settled: 3,
  wins: 2,
  winRate: 2 / 3,
  avgReturnPct: 0.73,
  totalReturnPct: 2.2,
  bestReturnPct: 2.5,
  worstReturnPct: -1.5,
  streak: 2,
  takes: 5,
  followersVolumeUsd: 1234,
  builderRegistered: false,
  ...over,
});

// ── the /u stat grid ───────────────────────────────────────────────────────
describe("the /u stat grid: one size, 36 px below 1240", () => {
  const css = read("src/components/caller/caller.css");

  it("the <1240 block (2 columns, --ru-max 36) comes AFTER the base .ru-statVal rule", () => {
    const base = css.indexOf(".ru-statVal {");
    const media = css.indexOf("@media (max-width: 1239px)");
    expect(base).toBeGreaterThan(0);
    expect(media).toBeGreaterThan(base);
    const block = css.slice(media, css.indexOf("\n}\n", media));
    expect(block).toMatch(/\.ru-stats \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(block).toMatch(/\.ru-statVal \{\s*--ru-max: 36px;\s*\}/);
    // the base sets 44; it is the only other --ru-max
    expect(css.match(/--ru-max: (\d+)px/g)).toEqual(["--ru-max: 44px", "--ru-max: 36px"]);
  });

  it("the doto size is the cell's one size, with no per-cell [style] rule out-ranking the 36", () => {
    expect(css).not.toMatch(/\.ru-statVal\[style\]/);
    expect(css).toMatch(/\.ru-statVal \{[^}]*--ru-fs: min\(var\(--ru-max\), var\(--ru-fit\)\);[^}]*font-size: var\(--ru-fs\);/);
    expect(css).toMatch(/\.ru-statVal \[data-doto="1"\] \{\s*--r-fs: var\(--ru-fs\) !important;\s*\}/);
    // --ru-n is the grid's, on the <dl>: no cell carries its own
    const screen = read("src/components/caller/CallerScreen.tsx");
    expect(screen).toMatch(/<dl className=\{s\.stats\} style=\{statN \? \(\{ "--ru-n": statN \} as CSSProperties\) : undefined\}>/);
    expect(screen).not.toMatch(/fit=\{/);
    expect(screen).not.toMatch(/<dd className=\{s\.statVal\} style=/);
  });

  it("statFitChars: the longest value as printed sets the grid; blank or loading sets none", async () => {
    const { statFitChars, statPrints } = await import("@/components/caller/statFit");
    expect(statPrints(stats())).toEqual(["67%", "+0.73%", "+2.20%", "W2", "+2.50%", "$1.2K"]);
    expect(statFitChars(stats(), false)).toBe(6);
    expect(statFitChars(stats({ totalReturnPct: 123.45 }), false)).toBe(8);
    expect(statFitChars(stats(), true)).toBe(0);
    expect(statFitChars(null, false)).toBe(0);
    // absent values count as nothing: a record of one flat call is sized by its '±0.00%'
    const flat = stats({ winRate: null, avgReturnPct: null, bestReturnPct: null, totalReturnPct: 0, streak: 0, followersVolumeUsd: 0 });
    expect(statPrints(flat)).toEqual(["", "", "±0.00%", "", "", "$0.00"]);
    expect(statFitChars(flat, false)).toBe(6);
  });

  const fit = css.match(/--ru-fit: calc\(100cqi \/ \(var\(--ru-n, 0\) \* ([\d.]+) \+ ([\d.]+)\)\);/);
  // caller.css: min(max, cell / (n * k + b))
  const fs = (n: number, cell: number, max = 36) => Math.min(max, cell / (n * Number(fit![1]) + Number(fit![2])));

  it("every cell gets the same size from it (cells are equal width); per-cell fit was the control", () => {
    expect(fit).not.toBeNull();
    const row = ["67%", "+0.73%"].map(() => fs(6, 139));
    expect(new Set(row).size).toBe(1);
    // per cell, with b9d8c4b's 0.62 / 0.3 and the 44 that won on source order: two sizes in a row
    const old = (n: number) => Math.min(44, 139 / (n * 0.62 + 0.3));
    expect(old(3)).toBe(44);
    expect(old(6)).toBeLessThan(35);
  });

  it("the fit covers every value as measured at 44 px (em), and keeps the seeded records at 36 down to 360", () => {
    // printed width / font-size, measured on the 3385 build at 1440 (uwidth.mjs, r18 appF polish)
    const measured: [string, number][] = [
      ["100%", 2.284],
      ["50%", 1.684],
      ["+6.00%", 3.227],
      ["$50.00", 3.128],
      ["$1.2K", 2.372],
      ["W3", 1.044],
    ];
    const k = Number(fit![1]);
    const b = Number(fit![2]);
    for (const [t, em] of measured) expect(t.length * k + b).toBeGreaterThanOrEqual(em);
    // the 390 and 360 layouts' cells (139, 124 px) print a six-character record at the design's 36
    expect(fs(6, 139)).toBe(36);
    expect(fs(6, 124)).toBe(36);
    // and a triple-digit total ('+123.45%') steps the grid down to fit the narrow cell
    expect(fs(8, 124)).toBeLessThan(36);
    expect(fs(8, 124) * (3.227 + 2 * 0.6)).toBeLessThanOrEqual(124);
  });
});

// ── /leaderboard under 600 px ──────────────────────────────────────────────
describe("the short board's figure is the active sort's, named", async () => {
  const { ListRow, LeaderTable } = await import("@/components/leaderboard/LeaderTable");
  const row = (sort?: "total" | "win" | "avg" | "volume") =>
    renderToStaticMarkup(createElement("ol", null, createElement(ListRow, { s: stats(), rank: 4, sort })));
  const figure = (html: string) => html.slice(html.indexOf('class="lb-li-total"'), html.indexOf('class="lb-streak"'));

  it("67%, +0.73%, $1,234 and +2.20% under their sorts, each named for a screen reader", () => {
    expect(figure(row("win"))).toMatch(/sr-only">Win rate <\/span><span class="r-num"[^>]*><span class="sr-only">67%</);
    expect(figure(row("win"))).not.toMatch(/2\.20/);
    expect(figure(row("avg"))).toMatch(/sr-only">Avg \/ call <.*sr-only">\+0\.73%</);
    expect(figure(row("volume"))).toMatch(/sr-only">Copied vol\. <\/span>\$<span class="r-num"[^>]*><span class="sr-only">1,234</);
    expect(figure(row("total"))).toMatch(/sr-only">Total <.*sr-only">\+2\.20%</);
  });

  it("the rail (no sort) prints the total as before, unnamed: the control", () => {
    expect(figure(row())).toMatch(/^class="lb-li-total"><span class="r-num"[^>]*><span class="sr-only">\+2\.20%</);
  });

  it("the field's list heads its figure column with the sort's name; the rail has no head", () => {
    const src = read("src/components/leaderboard/LeaderTable.tsx");
    expect(src).toMatch(/<ListRow s=\{s\} rank=\{rankOf\(offset \+ i, ex\)\} sort=\{sort\} \/>/);
    expect(src).toMatch(/<ListRow s=\{s\} rank=\{rankOf\(i, ex\)\} \/>/);
    expect(src).toMatch(/<div className="lb-sheet lb-field-list">\s*<ListHead sort=\{sort\} \/>/);
    // rendered: five example callers, three dealt, two in the field: the head says TOTAL (the first sort)
    api.board = { callers: [1, 2, 3, 4, 5].map((i) => stats({ wallet: `D${i}`.padEnd(44, "d"), totalReturnPct: 6 - i, demo: true })), fill: true };
    const html = renderToStaticMarkup(createElement(LeaderTable, {}));
    expect(html.match(/class="lb-li lb-li-head" aria-hidden="true"><span class="lb-li-rank">#<\/span><span class="lb-li-who">Caller<\/span><span class="lb-li-total">Total<\/span><\/div>/g)?.length).toBe(1);
    expect(html.indexOf("lb-li-head")).toBeGreaterThan(html.indexOf('class="lb-sheet lb-field-list"'));
    // the rail: no head
    expect(renderToStaticMarkup(createElement(LeaderTable, { limit: 5, showSorts: false }))).not.toMatch(/lb-li-head/);
    api.board = undefined;
  });
});

// ── the chart keys ─────────────────────────────────────────────────────────
describe("one keyboard map for both chart strips", async () => {
  const { CHART_KEYSHORTCUTS, chartKeyStep } = await import("@/components/ui/chartKeys");

  it("arrows step, Home / End go to the ends, Escape lets go, anything else is not the chart's", () => {
    expect(chartKeyStep("Home", 7, 40)).toBe(0);
    expect(chartKeyStep("End", 7, 40)).toBe(39);
    expect(chartKeyStep("Home", null, 40)).toBe(0);
    expect(chartKeyStep("Escape", 7, 40)).toBeNull();
    expect(chartKeyStep("ArrowRight", 7, 40)).toBe(8);
    expect(chartKeyStep("ArrowRight", 39, 40)).toBe(39);
    expect(chartKeyStep("ArrowLeft", 0, 40)).toBe(0);
    expect(chartKeyStep("ArrowLeft", null, 40)).toBe(39);
    expect(chartKeyStep("ArrowRight", null, 40)).toBe(39);
    expect(chartKeyStep("ArrowLeft", 30, 40, 10)).toBe(20);
    expect(chartKeyStep("ArrowRight", 35, 40, 10)).toBe(39);
    expect(chartKeyStep("a", 7, 40)).toBeUndefined();
    expect(chartKeyStep("Home", null, 0)).toBeUndefined();
  });

  it("both charts use it and say so in aria-keyshortcuts and their hint", () => {
    expect(CHART_KEYSHORTCUTS.split(" ")).toEqual(["ArrowLeft", "ArrowRight", "Home", "End", "Escape"]);
    for (const f of ["src/components/call/CallChart.tsx", "src/components/caller/ReturnsChart.tsx"]) {
      const src = read(f);
      expect(src).toMatch(/chartKeyStep\(e\.key, hover, /);
      expect(src).toMatch(/aria-keyshortcuts=\{(data\.length \? )?CHART_KEYSHORTCUTS/);
      expect(src).toMatch(/Home and End go to the\s+first\s+and the last, Escape lets go/);
    }
  });

  it("the control: CallChart's old map took the arrows only, so Home did nothing on /c", () => {
    const old = (key: string, h: number | null, n: number) =>
      key === "ArrowRight" || key === "ArrowLeft" ? Math.min(n - 1, Math.max(0, (h ?? n - 1) + (key === "ArrowRight" ? 1 : -1))) : undefined;
    expect(old("Home", 7, 40)).toBeUndefined();
    expect(chartKeyStep("Home", 7, 40)).toBe(0);
  });
});

// ── the ENTRY tag and the ring ─────────────────────────────────────────────
describe("entryTagPlace: the ENTRY tag never prints over the settle ring", async () => {
  const { entryTagBox, entryTagPlace, entryTagSide, ringBox } = await import("@/components/call/CallChart");
  const hit = (a: { l: number; r: number; t: number; b: number }, c: typeof a) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
  // 57WrnSjtrUKe at 1440 as measured (tagall.mjs, page px less the chart's offset): plot from 64, the
  // tag 8 px in, STOP 20 px over the entry rail, the ring a tall ellipse round the first candles,
  // across the entry rail
  const base = { entryY: 120, top: 16, bottom: 296, x: 72, right: 700, chars: 24 };
  const rails = [100, 152];
  const ring = ringBox({ x: 75, y: 150, rx: 10, ry: 42 });

  it("the control: by the rails alone it goes below, onto the ring", () => {
    const side = entryTagSide({ ...base, rails, box: (b) => entryTagBox(72, 120, b, 24) });
    expect(side).toBe("below");
    expect(hit(entryTagBox(72, 120, true, 24), ring)).toBe(true);
  });

  it("over the ring, and the other side has STOP along it: it slides right past the ring, same side", () => {
    const p = entryTagPlace({ ...base, rails, ring });
    expect(p.below).toBe(true);
    expect(p.x).toBeGreaterThanOrEqual(ring.r + 6);
    expect(hit(entryTagBox(p.x, 120, p.below, 24), ring)).toBe(false);
  });

  it("over the ring with the other side clear: it takes the other side and stays put", () => {
    const low = ringBox({ x: 75, y: 160, rx: 10, ry: 30 }); // under the rail only
    const p = entryTagPlace({ ...base, rails: [], ring: low });
    expect(p).toEqual({ below: false, x: 72 });
    // and a ring that is only above sends a rail-clear tag below, as the rails would not
    const high = ringBox({ x: 75, y: 100, rx: 10, ry: 12 });
    expect(entryTagPlace({ ...base, rails: [], ring: high })).toEqual({ below: true, x: 72 });
  });

  it("no ring, or a ring clear of the tag, changes nothing", () => {
    expect(entryTagPlace({ ...base, rails, ring: null })).toEqual({ below: true, x: 72 });
    expect(entryTagPlace({ ...base, rails, ring: ringBox({ x: 600, y: 150, rx: 10, ry: 42 }) })).toEqual({ below: true, x: 72 });
  });

  it("with no room past the ring for the whole tag it prints the word alone past it (r19); with none for that, it stays", () => {
    const p = entryTagPlace({ ...base, rails, ring, right: 72 + 24 * 8.4 + 12 });
    expect(p).toEqual({ below: true, x: ring.r + 6, short: true });
    expect(hit(entryTagBox(p.x, 120, p.below, 5), ring)).toBe(false);
    // the control: no room for ENTRY alone either, and it stays where the rails put it (r18's last resort)
    expect(entryTagPlace({ ...base, rails, ring, right: ring.r + 6 + 5 * 8.4 + 12 - 7 })).toEqual({ below: true, x: 72 });
  });

  it("the room past the ring allows the model's 6 px of slack (3gvLANgB4Sc8 at 360: 'ENTRY 52,441.00' prints 130.9, modelled 138)", () => {
    // plot 54..218, the ring 54.7..75.3 round the first candle, the tag below its rail
    const r360 = ringBox({ x: 65, y: 71.2, rx: 10, ry: 25.2 });
    const p = entryTagPlace({ entryY: 57, top: 16, bottom: 316, rails: [39, 84], x: 62, right: 218, chars: 15, ring: r360 });
    expect(p.x).toBe(r360.r + 6);
    expect(p.x + 130.9).toBeLessThanOrEqual(218); // what prints stays inside the plot
    expect(entryTagBox(p.x, 57, p.below, 15).r).toBeGreaterThan(218 - 2); // the strict test refused it
  });

  it("neither side clear of the rails: the side whose nearest rail is farther (a STOP through the tag lost to a TARGET 6 px off)", () => {
    // 3gvLANgB4Sc8: STOP across the middle of the tag above, TARGET 6 px under the tag below
    const above = entryTagBox(72, 120, false, 24);
    const under = entryTagBox(72, 120, true, 24);
    const r = [(above.t + above.b) / 2, under.b + 6];
    expect(entryTagSide({ ...base, rails: r, box: (b) => entryTagBox(72, 120, b, 24) })).toBe("below");
    // the control: the old fallback kept it above, the STOP through it
    const old = r.every((ry) => ry < above.t - 6 || ry > above.b + 6) ? "above" : r.every((ry) => ry < under.t - 6 || ry > under.b + 6) ? "below" : "above";
    expect(old).toBe("above");
    // a tie (a rail through each) still keeps it above
    expect(entryTagSide({ ...base, rails: [(above.t + above.b) / 2, (under.t + under.b) / 2], box: (b) => entryTagBox(72, 120, b, 24) })).toBe("above");
  });

  it("is what the chart prints: its label, the return's tag box and the side all read entryTagPlace", () => {
    const src = read("src/components/call/CallChart.tsx");
    expect(src).toMatch(/ring: ring \? ringBox\(ring\) : null,/);
    expect(src).toMatch(/tag: entryY != null \? entryTagBox\(entryTagX, entryY, entryTagBelow, entryTagChars\) : null,/);
    expect(src).toMatch(/style=\{\{ left: entryTagX, top: entryTagBelow \? entryY \+ 26 : entryY \}\}/);
  });
});

// ── the return chit when nothing usual clears the tag ───────────────────────
describe("placeReturn's last resort: just over or under the ENTRY tag, never across it", async () => {
  const { entryTagBox, placeReturn } = await import("@/components/call/CallChart");
  const hit = (a: { l: number; r: number; t: number; b: number }, c: typeof a) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
  // 2rdjTHZA6J5K at 360 in shape: a 164 px plot, the tag above its rail, the ring under it near the
  // plot's foot; above the candle is on the tag, right / left run out of the plot, below off its foot
  const tag = entryTagBox(62, 62.5, false, 15);
  const o = { ring: { x: 121, y: 120, rx: 10, ry: 44 }, highY: 88, tag, w: 81, rails: [62.5, 140, 5], marks: [] };
  const box = (p: { side: string; left: number; top: number }) =>
    p.side === "above" ? { l: p.left - 40.5, r: p.left + 40.5, t: p.top - 38, b: p.top - 10 } : { l: p.left - 40.5, r: p.left + 40.5, t: p.top, b: p.top + 28 };

  it("no usual place clears the tag; the old fallback ('above' over the candle) lay across it, the new one goes under it", () => {
    const plot = { l: 54, r: 216, t: 30, b: 190 };
    // the control: the usual 'above' (T = max(highY - 10, plot.t + 34)) overlaps the tag
    const T = Math.max(o.highY - 10, plot.t + 34);
    expect(hit({ l: 121 - 40.5, r: 121 + 40.5, t: T - 38, b: T - 10 }, tag)).toBe(true);
    const p = placeReturn({ ...o, plot });
    // over the tag is outside this plot (its top would be 8.5); under it is the one place left
    expect(p.side).toBe("below");
    expect(box(p).t).toBe(tag.b + 4);
    expect(hit(box(p), tag)).toBe(false);
  });
  it("room over the tag: the chit sits just over it, clear of the rails", () => {
    const p = placeReturn({ ...o, plot: { l: 54, r: 216, t: 0, b: 190 } });
    expect(p.side).toBe("above");
    expect(box(p).b).toBe(tag.t - 4);
    expect(hit(box(p), tag)).toBe(false);
  });
  it("a usual place that clears the tag still wins (the plot's foot lower: below the ring)", () => {
    const p = placeReturn({ ...o, plot: { l: 54, r: 216, t: 0, b: 316 } });
    expect(p.side).toBe("below");
    expect(p.top).toBe(120 + 44 + 6);
  });
});

// ── the share card's ink ───────────────────────────────────────────────────
describe("the share card's DEMO / SPECIMEN are the app's 80 % DEMO ink", () => {
  it("T.overprint is --r-violet (#443493) at 0.80, as --rc-over and .lb-demo", () => {
    const og = read("src/components/og/ReceiptCard.tsx");
    expect(og).toMatch(/violet: "#443493",/);
    expect(og).toMatch(/overprint: "rgba\(68,52,147,0\.80\)",/);
    expect(og).not.toMatch(/0\.30\)/);
    expect(0x44).toBe(68);
    expect(0x34).toBe(52);
    expect(0x93).toBe(147);
    expect(read("src/components/receipt/receipt.css")).toMatch(/--rc-over: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\);/);
  });
});

// ── the statement's calls ──────────────────────────────────────────────────
describe("the /u statement writes calls as the board does", async () => {
  const { Statement } = await import("@/components/caller/Statement");
  it("'CALLS ... 4 · 3 SETTLED', not 'CALLS / SETTLED ... 4 / 3'", () => {
    const html = renderToStaticMarkup(createElement(Statement, { wallet: stats().wallet, stats: stats(), calls: [] }));
    const line = html.slice(html.indexOf(">CALLS<"), html.indexOf("WIN RATE"));
    expect(line).toMatch(/sr-only">4<.*<span class="r-faint"> · <span class="r-num"[^>]*><span class="sr-only">3<.*<\/span> SETTLED<\/span>/);
    expect(html).not.toMatch(/CALLS \/ SETTLED/);
    // the board's own notation, the same fact
    expect(read("src/components/leaderboard/LeaderTable.tsx")).toMatch(/\{" · "\}\s*<IntNum n=\{s\.settled\} \/> settled/);
  });
});
