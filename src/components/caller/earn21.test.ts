/**
 * r21 app21 item 2 (core20's caller-earn-width request): from 560 px the EarnCard may run to 640 px,
 * so its fee copy is not squeezed into a 149 px column beside the stub at 1440; under 560 px it
 * stacks as before. Polish r1: the owner's ticket takes its own line from the head's left edge in
 * both states, stacks by its own width, and the register ticket's button sits under its copy.
 * Measured at 1440, 1024 and 390 in both states (scr/out/app21/p1 u-*.png).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(__dirname, "caller.css"), "utf8");

describe("the EarnCard's width", () => {
  it("is 460 px by default and 640 px from 560 px wide", () => {
    expect(css).toMatch(/\.ru-earn \{[^}]*max-width: 460px;/);
    expect(css).toMatch(/@media \(min-width: 560px\) \{\s*\.ru-earn \{\s*max-width: 640px;\s*\}\s*\}/);
  });
  it("still stacks under 560 px (the control)", () => {
    expect(css).toMatch(/@media \(max-width: 559px\) \{\s*\.ru-earn \{\s*grid-template-columns: 1fr;/);
  });
  it("stacks by the ticket's own width (under 460 px), not the window's or the folder head's", () => {
    expect(css).toMatch(/\.ru-earnBox \{[^}]*container-type: inline-size;/);
    expect(css).toMatch(/@container \(max-width: 459\.98px\) \{\s*\.ru-earnBox \.ru-earn \{\s*grid-template-columns: 1fr;/);
    expect(css).not.toMatch(/\.ru-head \{\s*container-type/);
  });
  it("sizes the stub by what it holds (180 px at least: the stamp), and stacks the register ticket", () => {
    expect(css).toMatch(/\.ru-earnBox \.ru-earn \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(180px, auto\);/);
    // the register ticket's 280 px button took half the ticket beside the copy: it goes under it
    expect(css).toMatch(/\.ru-earnBox \.ru-earn:has\(\.ru-earnText\) \{\s*grid-template-columns: 1fr;\s*\}/);
    // the register ticket has .ru-earnText and the registered one does not (the selector's control)
    const card = readFileSync(path.join(__dirname, "EarnCard.tsx"), "utf8");
    const [registered, register] = card.split("if (!status.data) return null;");
    expect(register).toContain("className={s.earnText}");
    expect(registered).not.toContain("s.earnText");
  });
  it("starts at the head's left edge in both states (no margin-left: auto for the owner's ticket)", () => {
    expect(css).toMatch(/\.ru-slot\[data-earn\] \{\s*flex: 1 1 100%;\s*flex-wrap: wrap;\s*margin-left: 0;\s*\}/);
    // beside the BUILDER stamp only while 460 px are left for it, else under it at the same edge
    expect(css).toMatch(/\.ru-earnBox \{\s*flex: 1 1 460px;\s*min-width: 0;\s*container-type: inline-size;\s*\}/);
    const screen = readFileSync(path.join(__dirname, "CallerScreen.tsx"), "utf8");
    expect(screen).toContain('<div className={s.slot} data-earn={mine ? "" : undefined}>');
    expect(screen).toMatch(/<div className=\{s\.earnBox\}>\s*<EarnCard wallet=\{wallet\} onChange=\{detail\.refresh\} \/>\s*<\/div>/);
    // control: a visitor's slot (the BUILDER stamp alone) keeps its place at the right of the row
    expect(css).toMatch(/\.ru-slot \{[^}]*margin-left: auto;/);
  });
});
