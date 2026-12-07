/**
 * r21 app21 item 2 (core20's caller-earn-width request): from 560 px the EarnCard may run to 640 px,
 * so its fee copy is not squeezed into a 149 px column beside the stub at 1440; under 560 px it
 * stacks as before. The layout is viewed at 1440, 1024 and 390 in both states (scr/out/app21).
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
  it("stacks when the folder head is under 600 px, whatever the window (1024: a 505 px head)", () => {
    expect(css).toMatch(/\.ru-head \{\s*container-type: inline-size;\s*\}/);
    expect(css).toMatch(/@container \(max-width: 599\.98px\) \{\s*\.ru-earn \{\s*grid-template-columns: 1fr;/);
  });
});
