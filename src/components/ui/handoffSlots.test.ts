/**
 * ui/handoffSlots — /app's tape-head slot top per breakpoint (ERRATA 2026-12-05 01:10). app8.
 *
 * Three pins:
 *  1. every layout number the constant is summed from is the number /app's CSS actually carries
 *     (read from the files, so a CSS edit that moves the slot fails here, not in a screencast);
 *  2. the table equals the slot tops measured on /app's loading frame at every edge of every range
 *     (app8's probe, scr/out/app8/t/slots.mjs, 1 px either side of each edge), within ±1 px;
 *  3. the intro's hand-off sheet agrees: it either consumes this constant, or the seven numbers it
 *     still carries equal it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV } from "@/design/tokens";
import { HANDOFF_SLOT_TOPS, TAPE_HEAD, TAPE_HEAD_STATES, slotTopAt, slotTopCss } from "./handoffSlots";

const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

/** The declarations of the first rule whose selector list is exactly `sel` (inside `scope`, if given). */
function decls(css: string, sel: string, scope?: string): Record<string, string> {
  let src = css;
  if (scope) {
    const i = css.indexOf(scope);
    if (i < 0) throw new Error(`no ${scope}`);
    src = css.slice(i);
  }
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^}]*)\\}`, "m").exec(src);
  if (!m) throw new Error(`no rule ${sel}`);
  const out: Record<string, string> = {};
  for (const d of m[1].split(";")) {
    const k = d.slice(0, d.indexOf(":")).trim();
    if (k && !k.startsWith("/*")) out[k] = d.slice(d.indexOf(":") + 1).trim();
  }
  return out;
}
const px = (v: string | undefined) => Number(/^(-?[\d.]+)px$/.exec(v ?? "")?.[1] ?? NaN);

describe("handoffSlots: the numbers are /app's own CSS", () => {
  const feed = read("src/components/feed/feed.css");
  const ui = read("src/components/ui/ui.css");
  const globals = read("src/app/globals.css");
  const chrome = read("src/components/chrome/chrome.css");
  const page = read("src/app/(app)/app/page.tsx");

  it("nav: NAV.h, NAV.hCompact below 1240 (chrome.css)", () => {
    expect(NAV.h).toBe(64);
    expect(NAV.hCompact).toBe(48);
    expect(decls(chrome, ".r-nav")["height"]).toBe("var(--nav-h)");
    expect(chrome).toMatch(/@media \(max-width: 1239\.98px\) \{\s*\.r-nav,\s*\.r-nav\[data-compact="1"\] \{\s*height: var\(--nav-h-compact\);/);
    expect(TAPE_HEAD.navCompactBelow).toBe(1240);
  });

  it("page pad: pt-10 md:pt-12 on /app's shell", () => {
    expect(page).toMatch(/className="shell pt-10 md:pt-12"/);
    expect([TAPE_HEAD.padTopSm, TAPE_HEAD.padTop, TAPE_HEAD.md]).toEqual([40, 48, 768]);
  });

  it("head: 56 px / 44 px Doto at LH .98, 10 px row pad, 8 px wrap gap, 6 px rule, 11 px × 1.3 label", () => {
    const t = decls(feed, ".feed-shead .r-shead-text");
    expect(px(t["font-size"])).toBe(TAPE_HEAD.titlePx);
    expect(Number(t["line-height"])).toBe(TAPE_HEAD.titleLh);
    expect(px(decls(feed, ".feed-shead .r-shead-text", "@media (max-width: 767.98px)")["font-size"])).toBe(TAPE_HEAD.titlePxSm);
    expect(px(decls(ui, ".r-shead-row")["padding-bottom"])).toBe(TAPE_HEAD.headPad);
    expect(px(decls(ui, ".r-shead-row", "@media (max-width: 767.98px)")["row-gap"])).toBe(TAPE_HEAD.headWrapGap);
    expect(px(decls(ui, ".r-shead-rule")["height"])).toBe(TAPE_HEAD.headRule);
    const label = decls(globals, ".label");
    expect(px(label["font-size"]) * Number(label["line-height"])).toBeCloseTo(TAPE_HEAD.headLabelH, 6);
  });

  it("controls: 18 px above, 28 px rows (chips and the view ticket) 12 px apart; 22 px to the slot", () => {
    const c = decls(feed, ".feed-controls");
    expect(px(c["margin-top"])).toBe(TAPE_HEAD.controlsTop);
    expect(px(c["gap"].split(/\s+/)[0])).toBe(TAPE_HEAD.controlGap);
    expect(px(decls(globals, ".chip")["height"])).toBe(TAPE_HEAD.controlRowH);
    expect(px(decls(feed, ".feed-views")["height"])).toBe(TAPE_HEAD.controlRowH);
    expect(px(decls(feed, ".feed-state")["margin-top"])).toBe(TAPE_HEAD.slotGap);
    expect(px(decls(feed, ".feed-slot")["margin-top"])).toBe(TAPE_HEAD.slotGap);
    // below 768 the aside takes a row of its own
    expect(feed).toMatch(/@media \(max-width: 767\.98px\) \{\s*\.feed-aside \{[^}]*flex-basis: 100%;/);
  });
});

describe("handoffSlots: the table", () => {
  it("covers every width once, widest first", () => {
    expect(HANDOFF_SLOT_TOPS[0].maxW).toBe(Infinity);
    expect(HANDOFF_SLOT_TOPS[HANDOFF_SLOT_TOPS.length - 1].minW).toBe(0);
    for (let i = 1; i < HANDOFF_SLOT_TOPS.length; i++) expect(HANDOFF_SLOT_TOPS[i].maxW).toBe(HANDOFF_SLOT_TOPS[i - 1].minW - 1);
    expect(TAPE_HEAD_STATES).toHaveLength(7);
  });

  it("equals the slot tops measured on /app's loading frame, ±1 px, at both edges of every range", () => {
    // app8 probe (scr/out/app8/t/slots.mjs, next dev, /api/calls held): `.feed .r-load-slot` top.
    const MEASURED: Array<[number, number]> = [
      [1440, 250.88], [1240, 250.88], [1239, 234.88], [1024, 234.88], [817, 234.88], [816, 274.88], [768, 274.88],
      [767, 253.11], [569, 253.11], [568, 293.11], [544, 293.11], [543, 315.41], [409, 315.41], [408, 358.52],
      [390, 358.52], [375, 358.52], [360, 358.52],
    ];
    for (const [w, top] of MEASURED) expect(Math.abs(slotTopAt(w) - top), `at ${w}px`).toBeLessThanOrEqual(1);
  });

  it("writes the sheet's media cascade", () => {
    const css = slotTopCss(".x");
    expect(css.split("\n")).toHaveLength(7);
    expect(css).toContain(".x{top:250.88px}");
    expect(css).toContain("@media (max-width:1239.98px){.x{top:234.88px}}");
    expect(css).toContain("@media (max-width:408.98px){.x{top:358.54px}}");
  });
});

/**
 * The wrap EDGES (817, 569, 544, 409) are where real type wraps: no CSS number states them, so the
 * pins above cannot catch them moving. These pin every input they depend on instead. If one of
 * these fails, the edges have probably moved: re-measure (handoffSlots.ts, above TAPE_HEAD_STATES),
 * then update TAPE_HEAD_STATES, MEASURED and the pin that failed.
 */
describe("handoffSlots: the wrap edges' inputs (re-measure when one moves)", () => {
  const feed = read("src/components/feed/feed.css");
  const globals = read("src/app/globals.css");
  const tape = read("src/components/feed/Tape.tsx");
  const page = read("src/app/(app)/app/page.tsx");
  const pick = (d: Record<string, string>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, d[k]]));
  const TYPE = ["font-family", "font-variation-settings", "font-size", "font-weight", "letter-spacing", "text-transform"];

  it("the words: the title, its label, the filter chips, the view ticket, the ballpoint aside", () => {
    expect(page).toMatch(/<Tape title="Today’s tape\." \/>/);
    const labels = (block: string) => [...block.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]);
    const filters = /const FILTERS = \[([\s\S]*?)\] as const;/.exec(tape)![1];
    const views = /const VIEWS = \[([\s\S]*?)\] as const;/.exec(tape)![1];
    expect(labels(filters)).toEqual(["All", "Open", "Settled", "Winners"]);
    expect(labels(views)).toEqual(["Receipts", "Ledger"]);
    expect([...views.matchAll(/icon: "([^"]+)"/g)].map((m) => m[1])).toEqual(["logo", "menu"]);
    expect(tape).toMatch(/<Hand voice="caller">every call, losers included ↓<\/Hand>/);
    // app10 (HON-05): the dot is decorative and the words print only while the tape is refreshing
    expect(tape).toMatch(/<span className="live-dot" aria-hidden="true" \/>\s*<span>Updates live<\/span>/);
  });

  it("the type and the spacing they are set in", () => {
    // globals.css nests .chip inside @layer components: read the first `.chip {` block in the file
    expect(pick(decls(globals, ".chip"), [...TYPE, "gap", "padding", "white-space"])).toEqual({
      "font-family": "var(--r-ff-mono), ui-monospace, monospace",
      "font-variation-settings": '"wdth" 100',
      "font-size": "11px",
      "font-weight": undefined,
      "letter-spacing": "0.08em",
      "text-transform": "uppercase",
      gap: "6px",
      padding: "0 12px 0 14px",
      "white-space": "nowrap",
    });
    expect(pick(decls(feed, ".feed-views button"), [...TYPE, "gap", "padding"])).toEqual({
      "font-family": "var(--r-ff-mono), ui-monospace, monospace",
      "font-variation-settings": '"wdth" 100',
      "font-size": "11px",
      "font-weight": undefined,
      "letter-spacing": "0.08em",
      "text-transform": "uppercase",
      gap: "7px",
      padding: "0 12px",
    });
    expect(pick(decls(feed, ".feed-views svg"), ["width"])).toEqual({ width: "13px" });
    expect(pick(decls(feed, ".feed-filters"), ["gap", "flex-wrap"])).toEqual({ gap: "8px", "flex-wrap": "wrap" });
    expect(pick(decls(feed, ".feed-controls"), ["gap", "flex-wrap"])).toEqual({ gap: "12px 20px", "flex-wrap": "wrap" });
    expect(pick(decls(feed, ".feed-aside"), ["--r-fs-hand", "padding-right", "white-space"])).toEqual({
      "--r-fs-hand": "22px",
      "padding-right": "4px",
      "white-space": "nowrap",
    });
    expect(pick(decls(feed, ".feed-shead .r-shead-text"), ["font-size", "font-weight"])).toEqual({ "font-size": "56px", "font-weight": "820" });
  });
});

describe("the hand-off sheet sits on this constant (src/intro/Handoff.tsx)", () => {
  it("imports it, or the seven tops it still carries equal it (±0.1 px)", () => {
    const src = read("src/intro/Handoff.tsx");
    if (/HANDOFF_SLOT_TOPS|slotTopCss|slotTopAt/.test(src)) return;
    // Today's literal table: the base `.r-ho-body{… top:Xpx …}`, then `@media (max-width:Wpx){… .r-ho-body{top:Ypx} …}`.
    const base = /\.r-ho-body\{[^}]*top:([\d.]+)px/.exec(src);
    expect(base).not.toBeNull();
    const tops: Array<[number, number]> = [[Infinity, Number(base![1])]];
    const re = /@media \(max-width:\s*([\d.]+)px\)\{(?:(?!@media)[\s\S])*?\.r-ho-body\{top:([\d.]+)px[;}]/g;
    for (let m; (m = re.exec(src)); ) tops.push([Math.floor(Number(m[1])), Number(m[2])]);
    expect(tops).toHaveLength(HANDOFF_SLOT_TOPS.length);
    tops.forEach(([maxW, top], i) => {
      expect(maxW).toBe(HANDOFF_SLOT_TOPS[i].maxW);
      expect(Math.abs(top - HANDOFF_SLOT_TOPS[i].top)).toBeLessThanOrEqual(0.1);
    });
  });
});
