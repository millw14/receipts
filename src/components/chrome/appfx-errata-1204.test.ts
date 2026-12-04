/**
 * The contracts the 2026-12-04 app fix lane introduced, pinned so the next
 * edit cannot quietly undo them. Each test names the ERRATA row it guards.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as dotoSplit from "@/design/dotoSplit";
import { joinDotoRuns, splitDotoNum } from "@/design/dotoSplit";
import { liftOver } from "./bottomBars";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
/** Source with comments removed, so a rule quoted in a comment is not a rule. */
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, "");

describe("ERRATA 05:32: the pure half of DotoNum is server-safe", () => {
  it("dotoSplit.ts is not a client module and pulls in no React or CSS", () => {
    const src = read("src/design/dotoSplit.ts");
    expect(src).not.toMatch(/^\s*["']use client["']/m);
    expect(src).not.toMatch(/from\s+["']react["']/);
    expect(src).not.toMatch(/\.css["']/);
  });

  it("DotoNum.tsx re-exports the split by name, it does not keep a second copy", () => {
    const src = read("src/design/DotoNum.tsx");
    for (const name of ["splitDotoNum", "joinDotoRuns", "defaultFrac", "groupSeparator"]) {
      expect(src).not.toMatch(new RegExp(`export\\s+(function|const)\\s+${name}\\b`));
      expect(Object.keys(dotoSplit)).toContain(name);
    }
    expect(src).toMatch(/export\s*\{[^}]*\bsplitDotoNum\b[^}]*\}\s*from\s*["']\.\/dotoSplit["']/);
  });

  it("the OG card uses the split, and the interim runsOf() is gone", () => {
    const src = read("src/components/og/ReceiptCard.tsx");
    expect(src).toMatch(/from\s+["']@\/design\/dotoSplit["']/);
    expect(src).not.toMatch(/\brunsOf\s*\(/);
    expect(src).not.toMatch(/from\s+["']@\/design\/DotoNum["']/);
  });

  it("a card prints what the page prints: one dp run, signed returns, dashes when absent", () => {
    const up = splitDotoNum(1, { frac: 2, unit: "%", sign: "always" });
    expect(joinDotoRuns(up)).toBe("+1.00%");
    expect(up.filter((r) => r.t === "dp")).toHaveLength(1);
    expect(up.at(-1)).toMatchObject({ t: "mono", s: "%" });
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: 1, frac: 2, unit: "%" }))).toBe("—.——%");
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: 1 }))).toBe("—");
  });
});

describe("ERRATA 05:36 (3): the demo note rises above a bottom bar", () => {
  const vh = 844;
  const rest = 104; // the note's resting footprint at 390

  it("no bar, or a bar that is nowhere near the bottom, leaves the note at rest", () => {
    expect(liftOver([], vh, rest)).toBe(0);
    expect(liftOver([{ top: 100, bottom: 237 }], vh, rest)).toBe(0);
    expect(liftOver([{ top: 900, bottom: 1037 }], vh, rest)).toBe(0); // below the fold
  });

  it("a pinned bar lifts the note by exactly the bar's height", () => {
    expect(liftOver([{ top: vh - 137, bottom: vh }], vh, rest)).toBe(137);
    expect(liftOver([{ top: 900 - 72, bottom: 900 }], 900, 113)).toBe(72);
  });

  it("a bar scrolling away carries the note until it has left the resting band", () => {
    // 40 px up from pinned: still inside the band, so the note stands on its top edge.
    expect(liftOver([{ top: vh - 137 - 40, bottom: vh - 40 }], vh, rest)).toBe(177);
    // Its bottom edge has cleared the band: the note comes back down, onto nothing.
    expect(liftOver([{ top: vh - 137 - rest, bottom: vh - rest }], vh, rest)).toBe(0);
  });

  it("the highest bar wins, and a collapsed one is ignored", () => {
    expect(
      liftOver(
        [
          { top: vh - 60, bottom: vh },
          { top: vh - 137, bottom: vh },
          { top: vh - 300, bottom: vh - 300 },
        ],
        vh,
        rest,
      ),
    ).toBe(137);
  });

  it("the tear-off bar sits on the viewport's edge and no rule lifts bars onto the note", () => {
    const tear = code("src/components/new/new.css").match(/\.rn-tear\s*\{[^}]*\}/)?.[0] ?? "";
    expect(tear).toMatch(/bottom:\s*0;/);
    expect(code("src/components/chrome/chrome.css")).not.toMatch(/\.sticky\.bottom-0/);
  });
});

describe("ERRATA 05:33 and 05:35", () => {
  it("one invalid-field rule and one VOID ink: no lane re-inks them", () => {
    for (const rel of ["src/components/feed/feed.css", "src/components/leaderboard/board.css"]) {
      expect(code(rel)).not.toMatch(/\.r-void-stamp/);
    }
    expect(code("src/components/new/new.css")).not.toMatch(/\.field\[aria-invalid/);
    expect(read("src/components/ui/ErrorVoid.tsx")).toMatch(/label="VOID"\s+tone="violet"/);
    const invalid = code("src/app/globals.css").match(/\.field\[aria-invalid="true"\]\s*\{[^}]*\}/)?.[0] ?? "";
    expect(invalid).toMatch(/border-color:\s*var\(--r-violet\)/);
    expect(invalid).not.toMatch(/--r-(short|stamp|red)\b/);
  });

  it("the *.module.css rule comes first and *.css excludes modules", () => {
    const cfg = read("next.config.ts");
    const mod = cfg.indexOf('"*.module.css": {');
    const css = cfg.indexOf('"*.css": {');
    expect(mod).toBeGreaterThan(-1);
    expect(css).toBeGreaterThan(mod);
    expect(cfg.slice(css)).toMatch(/condition:\s*\{\s*not:\s*\{\s*path:\s*\/\\\.module\\\.css\$\/\s*\}\s*\}/);
  });
});
