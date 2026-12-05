/**
 * chrome/HandoffFade — /app's chrome after the intro's hand-off (ERRATA 2026-12-05 01:10). app8.
 *
 * Pins the CSS half: the fade is opacity only, 160 ms, one clock (no delay, the skeletons' inline
 * stagger overridden), on exactly the parts the sheet does not print, never on a part it does, and
 * off under reduced motion. The frame-by-frame proof is the rAF probe (scr/out/app8/t/hofade.mjs).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HANDOFF_FADE_ATTR, HANDOFF_FADE_MS } from "./HandoffFade";

const css = readFileSync(path.resolve(__dirname, "chrome.css"), "utf8");
const block = css.slice(css.indexOf("@keyframes r-ho-in"));

describe("the hand-off fade (chrome.css)", () => {
  it("is opacity only, from 0 to the element's own", () => {
    expect(/@keyframes r-ho-in \{\s*from \{\s*opacity: 0;\s*\}\s*\}/.test(block)).toBe(true);
  });

  it("runs 160 ms, linear, with no delay, under the attribute the component sets", () => {
    expect(HANDOFF_FADE_ATTR).toBe("data-r-ho-in");
    expect(HANDOFF_FADE_MS).toBe(160);
    expect(block).toContain(`html[${HANDOFF_FADE_ATTR}] .r-app :is(`);
    expect(block).toContain(`animation: r-ho-in ${HANDOFF_FADE_MS / 1000}s linear both;`);
    expect(block).toMatch(/\.r-skel-card:nth-child\(n \+ 4\) \{\s*animation-delay: 0s !important;/);
  });

  it("fades what the sheet does not print, and nothing it does", () => {
    const list = /:is\(([^)]*)\)/.exec(block)![1].split(",").map((s) => s.trim());
    expect(list.sort()).toEqual([".feed-controls", ".feed-shead", ".r-app-rail", ".r-demo-tab", ".r-nav-hud", ".r-nav-links"]);
    expect(block).toContain("html[data-r-ho-in] .r-app .r-foot,");
    // the second card row on: the sheet prints three skeletons (Handoff.tsx: LoadingSlot count={3})
    expect(block).toContain('.r-app .feed .r-load[data-entry="handoff"] .r-skel-card:nth-child(n + 4)');
    // carried: the strip, the brand, the CTAs, the Menu button, the slot and its head
    for (const carried of [".r-nav ", ".r-nav-brand", ".r-nav-cta", ".r-nav-menu", ".r-load-slot", ".r-load-head"]) expect(block).not.toContain(carried);
  });

  it("is off under reduced motion", () => {
    expect(block).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*html\[data-r-ho-in\][\s\S]*?animation: none;/);
  });

  it("the rail it names is /app's rail", () => {
    const page = readFileSync(path.resolve(__dirname, "../../app/(app)/app/page.tsx"), "utf8");
    expect(page).toMatch(/<aside className="r-app-rail /);
  });
});
