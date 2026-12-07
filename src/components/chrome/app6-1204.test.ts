/**
 * The contracts of the app6 round (ERRATA 2026-12-04 14:55), pinned so the next
 * edit cannot quietly undo them. Pure modules are imported and run; the rest is
 * read as text, as in `appfx-polish-1204.test.ts` beside it.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../../../next.config";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
/** Source with block comments removed, so a rule quoted in a comment is not a rule. */
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (css: string, selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`, "m"))?.[1] ?? null;
};

/** WCAG contrast of `fg` at `alpha` over the opaque `bg` (normal blend). */
function contrastOver(fg: string, alpha: number, bg: string) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [f, b] = [rgb(fg), rgb(bg)];
  const mix = f.map((v, i) => v * alpha + b[i] * (1 - alpha));
  const lum = (c: number[]) =>
    c
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [lum(mix), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("item 12: the local site-URL warning prints in `next build` only", () => {
  const argv = process.argv;
  afterEach(() => {
    process.argv = argv;
    delete process.env.RECEIPTS_SITE_URL_WARNED;
    vi.restoreAllMocks();
  });
  const run = (args: string[], phase: string) => {
    process.argv = ["node", "next", ...args];
    delete process.env.RECEIPTS_SITE_URL_WARNED;
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    config(phase);
    vi.unstubAllEnvs();
    return warn.mock.calls.filter((c) => String(c[0]).includes("NEXT_PUBLIC_SITE_URL")).length;
  };

  it("next build warns once", () => {
    expect(run(["build"], PHASE_PRODUCTION_BUILD)).toBe(1);
  });

  it("next typegen, which loads the config in the build phase too, does not", () => {
    expect(run(["typegen"], PHASE_PRODUCTION_BUILD)).toBe(0);
  });

  it("next dev does not", () => {
    expect(run(["dev"], PHASE_DEVELOPMENT_SERVER)).toBe(0);
  });
});

describe("item 2: demo mode opens with live calls", () => {
  it("the seed plan keeps at least two calls open for a week", () => {
    const plan = read("scripts/seed-demo.ts");
    expect(plan.match(/horizonH: 168\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe("item 13: the DEMO overprint is struck into the barcode, never over a figure", () => {
  it("Receipt has no whole-slip DEMO / SPECIMEN layer; both variants strike the mark into the barcode", () => {
    const src = read("src/components/receipt/Receipt.tsx");
    expect(src).not.toMatch(/<Overprint\b/);
    expect(src.match(/<BarcodeStrip\b[^>]*over=\{overOf\(r\)\}/g)?.length).toBe(2);
    expect(src).toMatch(/className="rc-over-mark" aria-hidden="true"/);
  });

  it("the /u statement uses the same strip, not a rotated overlay", () => {
    expect(read("src/components/caller/Statement.tsx")).toMatch(/<BarcodeStrip\s+value=\{wallet\}[^>]*over=\{stats\?\.demo \? "demo" : null\}/);
    expect(code("src/components/caller/caller.css")).not.toMatch(/\.ru-demoOver/);
  });

  it("the bars part round the mark, and the mark is violet in the DEMO ink (80 %, r18 A18-03; it was 30 %)", () => {
    const css = code("src/components/receipt/receipt.css");
    expect(rule(css, '.rc-code[data-over] .rc-barcode')).toMatch(/mask-image: linear-gradient\(90deg, #000 var\(--rc-gap-l\), transparent var\(--rc-gap-l\)/);
    expect(rule(css, ".rc-over-mark")).toMatch(/--rc-over: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\)/);
    // 80 % reads 4.5:1 and more on paper-hi; the old 30 % did not reach 3:1
    expect(contrastOver("#443493", 0.8, "#FAF9F4")).toBeGreaterThanOrEqual(4.5);
    // the gap clears the widest word at each size (measured: DEMO 73 / 98 px, SPECIMEN 118 / 159 px)
    const gap = (sel: string) => Number(rule(css, sel)?.match(/--rc-gap:\s*(\d+)px/)?.[1]);
    expect(gap('.rc-code[data-size="sm"]') * 2).toBeGreaterThan(73);
    expect(gap('.rc-code[data-size="md"]') * 2).toBeGreaterThan(98);
    expect(gap('.rc-code[data-size="sm"][data-over="specimen"]') * 2).toBeGreaterThan(118);
    expect(gap('.rc-code[data-size="md"][data-over="specimen"]') * 2).toBeGreaterThan(159);
  });
});

describe("item 8: VOID reads on the slip", () => {
  it("violet at 70 % over paper-hi is at least 3:1, and 30 % was not", () => {
    expect(contrastOver("#443493", 0.7, "#FAF9F4")).toBeGreaterThanOrEqual(3);
    expect(contrastOver("#443493", 0.3, "#FAF9F4")).toBeLessThan(3);
  });
});

describe("item 1: an invalid field's reason is a line under it", () => {
  it("TakePanel's margin field has a reason line, led by the cross and described by it", () => {
    const src = read("src/components/call/TakePanel.tsx");
    expect(src).toMatch(/aria-describedby=\{marginMsg \? "take-margin-msg" : undefined\}/);
    expect(src).toMatch(/<p id="take-margin-msg" className=\{s\.fieldMsg\} role="alert">\s*<Glyph name="cross"/);
  });

  it("/new's reasons describe their fields and fit one line (no figure in the exit reasons)", () => {
    const src = read("src/components/new/NewCallForm.tsx");
    // r21: a level 0.25 to 0.5 % from the mark is described by its own hint when it has no error
    expect(src).toMatch(/aria-describedby=\{error \? `f-\$\{key\}-msg` : close \? `f-\$\{key\}-near` : undefined\}/);
    expect(src).toMatch(/aria-describedby=\{noteErr \? "f-note-msg" : undefined\}/);
    expect(src).toMatch(/`Must be \$\{dir === "long" \? "above" : "below"\} the mark\.`/);
    expect(src).not.toMatch(/the mark \(\$\{mark\.toFixed/);
  });
});

describe("item 4: the wallet menu's states are violet", () => {
  it("Copied and Disconnect never take --r-long / --r-short", () => {
    const css = code("src/components/wallet/wallet.css");
    const conn = css.match(/\.r-conn-item[^{]*\{[^}]*\}/g)!.join("\n");
    expect(conn).not.toMatch(/--r-long|--r-short|--r-pink/);
    expect(rule(css, '.r-conn-item[data-tone="exit"]')).toMatch(/color: var\(--r-violet-deep\)/);
    expect(read("src/components/wallet/ConnectButton.tsx")).not.toMatch(/data-tone="short"/);
  });
});

describe("item 10: under reduced motion the printer's paper never moves", () => {
  it("a reduced-motion rule pins the feed at rest, before and after hydration", () => {
    const css = code("src/components/receipt/receipt.css");
    const block = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(block).toMatch(/\.rc-printer-feed \{\s*transform: none !important;/);
  });
});

describe("item 11: the header fits at 360", () => {
  it("Menu's hit target is a 44 px square centred on the button", () => {
    const after = rule(code("src/components/chrome/chrome.css"), ".r-nav-menu::after");
    expect(after).toMatch(/width: 44px/);
    expect(after).toMatch(/height: 44px/);
    expect(after).toMatch(/translate: -50% -50%/);
  });

  it("the leaderboard clips the deal's throw at the viewport's edges", () => {
    expect(read("src/app/(app)/leaderboard/page.tsx")).toMatch(/className="shell overflow-x-clip/);
  });
});

describe("item 6: the footer owns the gap at a page's end", () => {
  it("no app page wrapper adds bottom padding of its own", () => {
    for (const f of [
      "src/app/(app)/app/page.tsx",
      "src/app/(app)/leaderboard/page.tsx",
      "src/app/(app)/new/page.tsx",
      "src/app/(app)/u/[wallet]/page.tsx",
      "src/components/call/CallScreen.tsx",
      "src/components/call/CallLoading.tsx",
      "src/components/caller/CallerScreen.tsx",
    ]) {
      const shells = read(f).match(/className="shell[^"]*"/g) ?? [];
      for (const sh of shells) expect(sh, f).not.toMatch(/\b(lg:|md:)?pb-(?!0\b)/);
    }
  });

  it("the footer's margin stays at or under 96 px at every width", () => {
    const css = code("src/components/chrome/chrome.css");
    const margins = [...css.matchAll(/\.r-app \.r-foot\s*\{[^}]*?margin-top:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(margins.length).toBe(3);
    for (const m of margins) expect(m).toBeLessThanOrEqual(96);
  });
});

describe("item 3: the docked note reserves nothing", () => {
  it("--r-demo-h is gone: the footer and the /c pin no longer make room for a corner note", () => {
    for (const f of ["src/app/globals.css", "src/components/chrome/chrome.css", "src/components/call/call.css"]) {
      expect(code(f), f).not.toMatch(/--r-demo-h/);
    }
  });
});

describe("item 7: app copy uses curly apostrophes", () => {
  const files = (dir: string): string[] =>
    readdirSync(path.join(root, dir)).flatMap((n) => {
      const rel = path.join(dir, n);
      if (statSync(path.join(root, rel)).isDirectory()) return rel.endsWith(path.join("components", "og")) ? [] : files(rel);
      return /\.tsx$/.test(n) && !/\.test\./.test(n) ? [rel] : [];
    });

  it("no JSX text or string attribute in the app's components and routes holds a straight apostrophe", () => {
    const offenders: string[] = [];
    for (const f of [...files("src/components"), ...files("src/app/(app)")]) {
      const src = read(f)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      if (/&apos;|&#39;/.test(src)) offenders.push(`${f}: &apos;`);
      // a word's apostrophe inside a double-quoted string: "it's"
      for (const m of src.matchAll(/"[^"\n]*[A-Za-z]'[A-Za-z][^"\n]*"/g)) {
        if (f.endsWith("ProofExplorer.tsx") && m[0].includes("-- proof elided")) continue; // Lean source, printed as code
        offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("polish round 1: the docked tab carries Exit demo", () => {
  it("a desktop fold beside the ribbon exits in one click, and the ribbon shows it opens", () => {
    const src = read("src/components/chrome/DemoPill.tsx");
    const tab = src.slice(src.indexOf("export function DemoTab"));
    expect(tab).toMatch(/data-fold="exit"[\s\S]*?<button type="button" className="r-demo-tab-exit" aria-label="Exit demo" onClick=\{exitDemo\}>/);
    expect(tab).toMatch(/className="r-demo-tab-caret" aria-hidden="true"/);
    const css = code("src/components/chrome/chrome.css");
    expect(rule(css, '.r-demo-tab-clip[data-fold="exit"]')).toMatch(/display: none/);
    const desk = [...css.matchAll(/@media \(min-width: 1240px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
    expect(desk).toMatch(/\.r-demo-tab-clip\[data-fold="exit"\] \{\s*display: block;/);
    expect(desk).toMatch(/\.r-demo-slip \.btn \{\s*display: none;/);
  });

  it("hover opens the slip only on hover devices, and a click's focus does not hold it open", () => {
    const css = code("src/components/chrome/chrome.css");
    expect(css).not.toMatch(/\.r-demo-tab\[data-docked="1"\]:is\(:hover, :focus-within/);
    // ERRATA 2026-12-04 19:45: Escape's `data-dismissed` outranks the hover too.
    expect(css).toMatch(
      /@media \(hover: hover\) \{\s*\.r-demo-tab\[data-docked="1"\]:not\(\[data-dismissed="1"\]\):is\(:has\(\.r-demo-tab-btn:hover\)/,
    );
  });

  it("no ribbon, fold or hit target reaches past the 48 px compact strip", () => {
    const css = code("src/components/chrome/chrome.css");
    const h = (sel: string) => Number(rule(css, sel)?.match(/\bheight: (\d+)px/)?.[1]);
    expect(h(".r-demo-tab-btn")).toBeLessThanOrEqual(46);
    expect(h(".r-demo-tab-exit")).toBeLessThanOrEqual(46);
    expect(rule(css, ".r-demo-tab-btn::after")).toMatch(/inset: 0 0 -2px/);
    expect(h(".r-demo-tab-exit::after")).toBeLessThanOrEqual(48);
  });

  it("the Exit buttons print no hover tape past the slip or the note", () => {
    expect(rule(code("src/components/chrome/chrome.css"), ".r-demo .btn-tape,\n.r-demo-slip .btn-tape")).toMatch(/display: none/);
  });
});

describe("polish round 1: the demo seed says when its open calls run out", () => {
  it("prints the open calls' expiry after a seed, and --check fails a host that needs a refresh", () => {
    const src = read("scripts/seed-demo.ts");
    // ERRATA 2026-12-04 19:45: the run is `runSeed(argv, env, deps)`, which returns the exit code
    // (scripts/seed-demo.test.ts drives it with the database mocked).
    expect(src).toMatch(/argv\.includes\("--check"\)/);
    expect(src).toMatch(/argv\.includes\("--refresh"\)/);
    expect(src).toMatch(/Seeded \$\{rows\.length\} DEMO calls[\s\S]*?await reportOpen\(db, deps\);/);
    expect(src).toMatch(/CHECK FAILED[^\n]*\n\s*return 1;/);
    expect(src).toMatch(/runSeed\(process\.argv\.slice\(2\), process\.env\)\.then\(\(code\) => process\.exit\(code\)\)/);
  });
});

describe("polish round 1: small fixes", () => {
  it("the leverage ruler runs to the market's own max, with no hidden 25× cap", () => {
    const src = read("src/components/call/TakePanel.tsx");
    expect(src).not.toMatch(/maxLeverage \?\? 10, 25\)/);
    expect(src).toMatch(/const maxLev = Math\.max\(1, Math\.floor\(market\?\.maxLeverage \?\? 10\)\);/);
  });

  it("the receipt subtitle breaks only after its dot", () => {
    expect(read("src/components/receipt/Receipt.tsx")).toMatch(
      /<span className="rc-nowrap">Trade call ·<\/span> <span className="rc-nowrap">stamped on Solana<\/span>/,
    );
    expect(rule(code("src/components/receipt/receipt.css"), ".rc-nowrap")).toMatch(/white-space: nowrap/);
  });

  it("/new's exit reason prints under its field, before the % chips", () => {
    const src = read("src/components/new/NewCallForm.tsx");
    const at = (re: RegExp) => src.search(re);
    expect(at(/<Msg id=\{`f-\$\{key\}-msg`\}>/)).toBeGreaterThan(at(/id=\{`f-\$\{key\}`\}/));
    expect(at(/<Msg id=\{`f-\$\{key\}-msg`\}>/)).toBeLessThan(at(/<div className=\{s\.steps\}>/));
  });
});
