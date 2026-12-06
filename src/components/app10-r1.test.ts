/**
 * app10 round 1 (Wave 4 polish, app surface): the logic and the contracts behind the r1 fixes.
 * Pure modules are imported and exercised; component and CSS rules are read as text with comments
 * removed, as `app10-w4.test.ts` does.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { firstTouch, touchBuckets } from "@/components/call/entryCheck";
import { parseDecimal, typedDecimal } from "@/lib/client/decimal";
import { solflareFirst } from "@/lib/client/links";
import { siteUrl } from "@/lib/site";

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

describe("MUST-FIX: the phone menu shows which page you are on", () => {
  it("the rows' scroller reaches into the gutter far enough to hold the dot at −11 px", () => {
    const css = code("src/components/chrome/chrome.css");
    const rows = block(css, ".r-menu-rows");
    expect(rows).toMatch(/overflow-y: auto;/);
    const ml = /margin: 0 0 0 -(\d+)px;/.exec(rows);
    const pl = /padding: 0 0 0 (\d+)px;/.exec(rows);
    expect(ml && pl).toBeTruthy();
    // labels keep their edge: the scroller moves out exactly as far as it pads back in
    expect(ml![1]).toBe(pl![1]);
    // the dot is 6 px at left −11 with a 1 px ring: −12 … −4 must sit inside the padding box
    const dot = block(css, 'a.r-menu-row[aria-current="page"]::after');
    const left = Number(/left: (-\d+)px;/.exec(dot)![1]);
    expect(-left + 1).toBeLessThanOrEqual(Number(pl![1]));
  });
});

describe("MUST-FIX: a market logo reads on the chip it sits on", () => {
  it("a pressed (ink) chip prints its logo light, not multiplied into the ink", () => {
    const css = code("src/components/new/new.css");
    const on = block(css, '.chip:is([aria-pressed="true"], [data-on="true"]) .rn-logo');
    expect(on).toMatch(/mix-blend-mode: normal;/);
    expect(on).toMatch(/filter: grayscale\(1\) brightness\(2\.2\) contrast\(1\.2\);/);
    expect(on).not.toMatch(/invert/);
  });
  it("on paper every logo is floored dark (a light mark like HYPE's no longer vanishes)", () => {
    const logo = block(code("src/components/new/new.css"), ".rn-logo");
    expect(logo).toMatch(/filter: grayscale\(1\) brightness\(0\.55\) contrast\(1\.5\);/);
    expect(logo).toMatch(/mix-blend-mode: multiply;/);
  });
});

describe("POLISH: /new's exit hint never reads as a typed exit", () => {
  it("the placeholder says e.g. and has no number when there is no mark", () => {
    const src = code("src/components/new/NewCallForm.tsx");
    expect(src).toMatch(/placeholder=\{mark \? `e\.g\. \$\{/);
    expect(src).toMatch(/: "a price"\}/);
  });
});

describe("POLISH: 44 px targets on /c and /u (2.5.8; the inline link stays inline)", () => {
  it("the caller block, On Phoenix, the settled ticket's caller and /u's Solscan carry r-hit", () => {
    expect(code("src/components/call/CallScreen.tsx")).toMatch(/className="r-hit group inline-flex items-center gap-3"/);
    const take = code("src/components/call/TakePanel.tsx");
    expect(take).toMatch(/<PaperLink href=\{phoenixMarket\(call\.market\)\} external className="r-hit">/);
    expect(take).toMatch(/<PaperLink href=\{`\/u\/\$\{call\.caller\}`\} onClick=\{toCaller\} className="r-hit">/);
    expect(code("src/components/caller/CallerScreen.tsx")).toMatch(/<PaperLink href=\{solscanAccount\(wallet\)\} external className="r-hit">/);
    // a live taker row's address link already reaches 44
    expect(code("src/components/call/CallScreen.tsx")).toMatch(/className="r-hit font-mono text-\[12px\] text-r-ink-2 hover:text-r-violet"/);
  });
});

describe("POLISH: the app's skip link has its own name", () => {
  it("ui.css styles .r-app-skip only, so the intro's .r-skip keeps its own rest position on /", () => {
    const css = code("src/components/ui/ui.css");
    expect(css).toMatch(/\.r-app-skip \{/);
    expect(css).toMatch(/\.r-app-skip:focus-visible \{/);
    expect(css).not.toMatch(/\.r-skip\b/);
    expect(code("src/app/(app)/layout.tsx")).toMatch(/<a className="r-app-skip" href="#main">/);
  });
});

describe("POLISH: a seeded receipt never promises a first copy", () => {
  it("demo rows say there are no seeded copies; live rows keep their two lines", () => {
    const src = code("src/components/call/CallScreen.tsx");
    expect(src).toMatch(/call\.demo\s*\? "No seeded copies on this example\."\s*: settled\s*\? "Nobody copied this one\."\s*: "No copies yet\. The first one shows up here\."/);
  });
});

describe("POLISH: the margin field reads a thousands comma as /new does", () => {
  it.each([
    ["1,000", 1000],
    ["10,5", 10.5],
    ["25", 25],
    ["1,000.50", 1000.5],
    ["0,5", 0.5],
    ["100,000", 100_000],
  ])("%s reads %s", (typed, n) => {
    expect(parseDecimal(typedDecimal(typed))).toBe(n);
  });
  it("keeps only digits and the two marks", () => {
    expect(typedDecimal("$ 1,000 USDC")).toBe("1,000");
    expect(typedDecimal("abc")).toBe("");
    expect(parseDecimal(typedDecimal(","))).toBeNull();
  });
});

describe("POLISH: the first-touch check starts at the bucket holding the stamp", () => {
  const H = 3_600_000;
  const T0 = Date.UTC(2026, 11, 4, 8, 27, 30); // stamped 08:27:30, inside the 08:00 hour bar
  const long = { dir: "long" as const, tp: 110, sl: 95 };
  const bar = (t: number, l: number, h: number) => ({ t, l, h });
  it("a touch inside the stamp's own partial bucket is found (it was skipped)", () => {
    const hourly = [bar(Date.UTC(2026, 11, 4, 8), 99, 111), bar(Date.UTC(2026, 11, 4, 9), 100, 105)];
    // the old scan from minute(t0) passed over the 08:00 bar
    expect(firstTouch(hourly, long, Math.floor(T0 / 60_000) * 60_000)).toBeNull();
    expect(touchBuckets(hourly, long, T0, H)).toEqual([Date.UTC(2026, 11, 4, 8)]);
    // its one-minute candles then place the touch after the stamp
    const minutes = [bar(Date.UTC(2026, 11, 4, 8, 10), 99, 111), bar(Date.UTC(2026, 11, 4, 8, 41), 100, 110.5)];
    expect(firstTouch(minutes, long, Math.floor(T0 / 60_000) * 60_000)?.bar.t).toBe(Date.UTC(2026, 11, 4, 8, 41));
  });
  it("when the stamp's bucket touched only before the stamp, the next touching bucket comes with it", () => {
    const hourly = [
      bar(Date.UTC(2026, 11, 4, 8), 99, 111), // 08:10 reached 111, before the 08:27 stamp
      bar(Date.UTC(2026, 11, 4, 9), 100, 105),
      bar(Date.UTC(2026, 11, 4, 10), 100, 112),
      bar(Date.UTC(2026, 11, 4, 11), 94, 100),
    ];
    expect(touchBuckets(hourly, long, T0, H)).toEqual([Date.UTC(2026, 11, 4, 8), Date.UTC(2026, 11, 4, 10)]);
    const before = [bar(Date.UTC(2026, 11, 4, 8, 10), 99, 111), bar(Date.UTC(2026, 11, 4, 8, 30), 100, 104)];
    expect(firstTouch(before, long, Math.floor(T0 / 60_000) * 60_000)).toBeNull();
  });
  it("a first touching bucket that opens after the stamp is read alone; bars before the stamp's bucket never count", () => {
    const hourly = [bar(Date.UTC(2026, 11, 4, 7), 90, 120), bar(Date.UTC(2026, 11, 4, 8), 100, 104), bar(Date.UTC(2026, 11, 4, 9), 94, 101)];
    expect(touchBuckets(hourly, long, T0, H)).toEqual([Date.UTC(2026, 11, 4, 9)]);
    expect(touchBuckets(hourly, { dir: "long", tp: 200, sl: 1 }, T0, H)).toEqual([]);
  });
  it("the panel words a read with no touch apart from a failed read", () => {
    const src = code("src/components/call/VerifyPanel.tsx");
    expect(src).toMatch(/touchBuckets\(sorted, call, t0, step\)/);
    expect(src).toMatch(/touchState\.missed \?/);
    expect(src).toMatch(/None of Phoenix’s candles since the/);
    expect(src).toMatch(/Couldn’t read Phoenix’s one-minute candles for the touch\. Reload to try again\./);
  });
});

describe("POLISH: a Vercel preview names its own deployment", () => {
  it("VERCEL_ENV=preview puts VERCEL_URL before the production domain", () => {
    const env = { VERCEL_PROJECT_PRODUCTION_URL: "pullreceipts.trade", VERCEL_URL: "receipts-git-x.vercel.app" };
    expect(siteUrl({ ...env, VERCEL_ENV: "preview" })).toBe("https://receipts-git-x.vercel.app");
    expect(siteUrl({ ...env, NEXT_PUBLIC_VERCEL_ENV: "preview" })).toBe("https://receipts-git-x.vercel.app");
    // production and unset keep production first
    expect(siteUrl({ ...env, VERCEL_ENV: "production" })).toBe("https://pullreceipts.trade");
    expect(siteUrl(env)).toBe("https://pullreceipts.trade");
    // a preview with no deployment URL still has the production domain
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "pullreceipts.trade", VERCEL_ENV: "preview" })).toBe("https://pullreceipts.trade");
    // the deploy's explicit choice wins everywhere
    expect(siteUrl({ ...env, VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: "https://staging.pullreceipts.trade" })).toBe(
      "https://staging.pullreceipts.trade",
    );
  });
  it("reads both env names by their literal names", () => {
    const src = code("src/lib/site.ts");
    expect(src).toMatch(/VERCEL_ENV: process\.env\.VERCEL_ENV,/);
    expect(src).toMatch(/NEXT_PUBLIC_VERCEL_ENV: process\.env\.NEXT_PUBLIC_VERCEL_ENV,/);
  });
});

describe("POLISH: /u reads in DOM order at lg", () => {
  it("no column is moved by `order`", () => {
    expect(code("src/components/caller/CallerScreen.tsx")).not.toMatch(/lg:order-/);
  });
});

describe("POLISH: the 404 footer never wraps a link", () => {
  it("links are one line, and the row stacks under 410 px", () => {
    const css = code("src/design/paper.css");
    expect(block(css, ".r-nf-link")).toMatch(/white-space: nowrap;/);
    expect(css).toMatch(/@media \(max-width: 409\.98px\) \{\s*\.r-nf-foot-row \{\s*flex-direction: column;/);
  });
});

describe("POLISH: Solflare first (ERRATA 2026-12-06 16:50)", () => {
  it("detected wallets put Solflare first and keep the rest in order", () => {
    const w = (name: string) => ({ adapter: { name } });
    expect(solflareFirst([w("Phantom"), w("Backpack"), w("Solflare")]).map((x) => x.adapter.name)).toEqual([
      "Solflare",
      "Phantom",
      "Backpack",
    ]);
    expect(solflareFirst([w("Phantom"), w("Backpack")]).map((x) => x.adapter.name)).toEqual(["Phantom", "Backpack"]);
  });
  it("the phone sheet and the install list name Solflare before Phantom", () => {
    const src = code("src/components/wallet/WalletModal.tsx");
    expect(src.indexOf("Open in Solflare")).toBeGreaterThan(-1);
    expect(src.indexOf("Open in Solflare")).toBeLessThan(src.indexOf("Open in Phantom"));
    expect(src.indexOf('name: "Solflare"')).toBeLessThan(src.indexOf('name: "Phantom"'));
    expect(src).toMatch(/const detected = solflareFirst\(/);
  });
});
