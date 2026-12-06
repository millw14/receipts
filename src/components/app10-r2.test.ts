/**
 * app10 round 2 (Wave 4 polish, app surface): the contracts behind the r2 fixes. The logo is
 * rendered to markup; CSS rules are read as text with comments removed, as `app10-r1.test.ts` does.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GROUNDED, MarketLogo, POPULAR } from "@/components/new/MarketPicker";

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const block = (css: string, selector: string) => {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`no ${selector} block`);
  return css.slice(i, css.indexOf("}", i));
};
const logo = (symbol: string) =>
  renderToStaticMarkup(createElement(MarketLogo, { m: { symbol, logoUri: `https://cdn.example/logos/${symbol}/x.svg` }, size: 13 }));

describe("NIT: TSLA's T reads inside its disc on a pressed chip", () => {
  it("only TSLA, of the popular six, is a mark that carries its own ground", () => {
    expect([...GROUNDED]).toEqual(["TSLA"]);
    for (const p of POPULAR) expect(GROUNDED.has(p)).toBe(p === "TSLA");
  });
  it("a grounded logo is marked data-ground (any case of its symbol); the others are not", () => {
    expect(logo("TSLA")).toMatch(/data-ground="true"/);
    expect(logo("tsla")).toMatch(/data-ground="true"/);
    for (const p of ["SOL", "BTC", "ETH", "NVDA", "HYPE"]) expect(logo(p)).not.toMatch(/data-ground/);
  });
  it("a missing logo's letter disc carries no ground mark", () => {
    const none = renderToStaticMarkup(createElement(MarketLogo, { m: { symbol: "TSLA", logoUri: null }, size: 13 }));
    expect(none).toMatch(/rn-logoNone/);
    expect(none).not.toMatch(/data-ground/);
  });
  it("on a pressed chip a grounded mark prints reversed and screened; the light print is unchanged", () => {
    const css = code("src/components/new/new.css");
    const ground = block(css, '.chip:is([aria-pressed="true"], [data-on="true"]) .rn-logo[data-ground]');
    expect(ground).toMatch(/filter: grayscale\(1\) invert\(1\) brightness\(1\.5\);/);
    expect(ground).toMatch(/mix-blend-mode: screen;/);
    const on = block(css, '.chip:is([aria-pressed="true"], [data-on="true"]) .rn-logo');
    expect(on).toMatch(/filter: grayscale\(1\) brightness\(2\.2\) contrast\(1\.2\);/);
    // the paper (unpressed) treatment does not look at data-ground
    expect(css).not.toMatch(/(^|\n)\.rn-logo\[data-ground\]/);
  });
  it("under forced colours (every chip is Canvas) each logo is left as its image, pressed or not", () => {
    const css = code("src/components/new/new.css");
    const i = css.indexOf("@media (forced-colors: active) {");
    expect(i).toBeGreaterThan(css.indexOf('.rn-logo[data-ground] {'));
    const fc = css.slice(i, css.indexOf("}\n}", i));
    expect(fc).toMatch(/\.rn-logo,\s*\.chip:is\(\[aria-pressed="true"\], \[data-on="true"\]\) \.rn-logo,\s*\.chip:is\(\[aria-pressed="true"\], \[data-on="true"\]\) \.rn-logo\[data-ground\] \{/);
    expect(fc).toMatch(/filter: none;\s*mix-blend-mode: normal;/);
  });
});

describe("NIT: WalletModal has no stray blank lines", () => {
  it("never two blank lines in a row", () => {
    expect(read("src/components/wallet/WalletModal.tsx")).not.toMatch(/\n[ \t]*\n[ \t]*\n/);
  });
});

describe("POLISH: /u's statement lines are 24 px targets at a desk (2.5.8)", () => {
  it(".ru-line is at least 24 px tall everywhere, 44 px on a phone or a coarse pointer", () => {
    const css = code("src/components/caller/caller.css");
    const line = block(css, ".ru-line");
    expect(line).toMatch(/min-height: 24px;/);
    expect(line).toMatch(/align-content: center;/);
    expect(css).toMatch(/@media \(max-width: 767\.98px\), \(pointer: coarse\) \{\s*\.ru-line \{\s*min-height: 44px;/);
  });
});

describe("POLISH: the draft watermark is decoration, not page text", () => {
  it("Receipt renders an empty watermark span; the word is the stylesheet's generated content", () => {
    const src = code("src/components/receipt/Receipt.tsx");
    expect(src).toMatch(/<div className="rc-over" aria-hidden="true">\s*<span className="rc-over-draft" \/>/);
    expect(src).not.toMatch(/>DRAFT</);
    const css = code("src/components/receipt/receipt.css");
    expect(block(css, ".rc-over-draft::before")).toMatch(/content: "DRAFT";/);
    expect(block(css, ".rc-over-draft")).toMatch(/color: color-mix\(in srgb, var\(--r-print-ink\) 7%, transparent\);/);
  });
});
