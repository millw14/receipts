/**
 * app10 (Wave 4, app surface): the logic each fix rests on, and the contracts that keep the fixes in
 * place. Pure modules are imported and exercised; component and CSS rules are read as text with
 * comments removed, as `chrome/appfx-polish-1204.test.ts` does.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { railRoom } from "@/components/call/chartRoom";
import { candleWords, firstTouch, tfStepMs } from "@/components/call/entryCheck";
import { HUD_ABSENT, HUD_POLL_MS, hudView, type HudData } from "@/components/chrome/hudState";
import { siteHost } from "@/components/og/host";
import { cardWords, SEEDED_STAMP_TEXT, stampOf } from "@/components/og/ReceiptCard";
import { copyAnnouncement } from "@/components/ui/useCopy";
import { normDecimal, parseDecimal, typedDecimal } from "@/lib/client/decimal";
import { isMobileUa } from "@/lib/client/links";
import { isClientError, isFresh } from "@/lib/client/useApi";
import { DEMO_TAKE_REFUSAL, assertPlaceable, reportedSize } from "@/lib/server/take";
import { DEV_ORIGIN, siteUrl, toOrigin } from "@/lib/site";

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
/** Source with block and line comments removed, so a rule quoted in a comment is not a rule. */
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** The declarations of the first `selector {` block in a CSS text. */
const block = (css: string, selector: string) => {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`no ${selector} block`);
  return css.slice(i, css.indexOf("}", i));
};

describe("(b) the public origin: NEXT_PUBLIC_SITE_URL, then Vercel's production domain, then its deploy URL, then localhost", () => {
  it("takes NEXT_PUBLIC_SITE_URL first, as an origin", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://pullreceipts.trade/", VERCEL_URL: "x.vercel.app" })).toBe(
      "https://pullreceipts.trade",
    );
  });
  it("falls back to https://$VERCEL_PROJECT_PRODUCTION_URL, then https://$VERCEL_URL, before localhost", () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "receipts.vercel.app", VERCEL_URL: "receipts-abc.vercel.app" })).toBe(
      "https://receipts.vercel.app",
    );
    expect(siteUrl({ VERCEL_URL: "receipts-abc.vercel.app" })).toBe("https://receipts-abc.vercel.app");
    expect(siteUrl({})).toBe(DEV_ORIGIN);
    expect(DEV_ORIGIN).toBe("http://localhost:3000");
  });
  it("reads the browser's NEXT_PUBLIC_VERCEL_* twins, so server and client resolve one origin", () => {
    expect(siteUrl({ NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL: "receipts.vercel.app" })).toBe("https://receipts.vercel.app");
    expect(siteUrl({ NEXT_PUBLIC_VERCEL_URL: "receipts-abc.vercel.app" })).toBe("https://receipts-abc.vercel.app");
    expect(siteUrl({ VERCEL_URL: "a.vercel.app", NEXT_PUBLIC_VERCEL_URL: "b.vercel.app" })).toBe("https://a.vercel.app");
  });
  it("skips an empty or unparseable value instead of throwing", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "  ", VERCEL_URL: "receipts-abc.vercel.app" })).toBe("https://receipts-abc.vercel.app");
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "http://", VERCEL_PROJECT_PRODUCTION_URL: "p.vercel.app" })).toBe("https://p.vercel.app");
    expect(toOrigin("HTTPS://Receipts.Example:8443/c/x")).toBe("https://receipts.example:8443");
    expect(toOrigin(undefined)).toBeNull();
  });
  it("the share cards print the same host", () => {
    expect(siteHost(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "receipts.vercel.app" }))).toBe("receipts.vercel.app");
    expect(siteHost(siteUrl({}))).toBe("localhost:3000");
  });
  it("the layout's metadataBase, the copied links and the slip's QR all read siteUrl()", () => {
    expect(code("src/app/layout.tsx")).toMatch(/const site = siteUrl\(\);[\s\S]*metadataBase: new URL\(site\)/);
    expect(code("src/lib/client/links.ts")).toMatch(/return siteUrl\(\);/);
    expect(code("src/components/receipt/Receipt.tsx")).toMatch(/useState\(siteUrl\)/);
    expect(code("src/components/og/host.ts")).toMatch(/raw: string \| undefined = siteUrl\(\)/);
    for (const f of ["src/app/layout.tsx", "src/lib/client/links.ts", "src/components/receipt/Receipt.tsx"]) {
      expect(code(f)).not.toMatch(/localhost:3000|receipts\.trade/);
    }
  });
});

describe("(c) a seeded receipt never reaches a real order", () => {
  const target = { id: "TnvipXiGQSJy", caller: "C", market: "SOL", dir: "long" as const, tp: 1, sl: 0.5, status: "open" as const };
  it("the server refuses to build or record a take for a demo row, with a 409", () => {
    expect(() => assertPlaceable({ ...target, demo: true })).toThrow(DEMO_TAKE_REFUSAL);
    try {
      assertPlaceable({ ...target, demo: true });
    } catch (e) {
      expect((e as { status?: number }).status).toBe(409);
    }
  });
  it("the control: a live open call passes the guard; a settled one still fails on its status", () => {
    expect(() => assertPlaceable(target)).not.toThrow();
    expect(() => assertPlaceable({ ...target, status: "target" })).toThrow(/settled/);
  });
  it("buildTake, buildTakeFor and confirmTake each go through the guard; the quote does not", () => {
    const src = code("src/lib/server/take.ts");
    const fn = (name: string) => src.slice(src.indexOf(`export async function ${name}(`)).split(/\nexport /)[0];
    expect(fn("buildTake")).toMatch(/assertPlaceable\(call\)/);
    expect(fn("buildTakeFor")).toMatch(/assertPlaceable\(call\)/);
    expect(fn("confirmTake")).toMatch(/if \(call\.demo\) throw conflict\(DEMO_TAKE_REFUSAL\)/);
    expect(fn("quoteTake")).not.toMatch(/assertPlaceable/);
  });
  it("a confirm records no more size than the ticket could have built", () => {
    expect(reportedSize({ marginUsd: 5e9, leverage: 1e6 }, 20)).toEqual({ margin: 100_000, leverage: 20 });
    expect(reportedSize({ marginUsd: -50, leverage: -3 }, 20)).toEqual({ margin: 0, leverage: 0 });
    expect(reportedSize({ marginUsd: Number.NaN, leverage: Number.POSITIVE_INFINITY }, 20)).toEqual({ margin: 0, leverage: 0 });
    expect(reportedSize({ marginUsd: 1e6, leverage: 500 }, null)).toEqual({ margin: 100_000, leverage: 100 });
    // the control: an honest ticket's size passes through untouched
    expect(reportedSize({ marginUsd: 250, leverage: 5 }, 20)).toEqual({ margin: 250, leverage: 5 });
    expect(code("src/lib/server/take.ts")).toMatch(/reportedSize\(input, m\?\.leverageTiers/);
  });
  it("the ticket is a walk-through for every seeded row, demo mode included", () => {
    const src = code("src/components/call/TakePanel.tsx");
    expect(src).toMatch(/const example = call\.demo === true;/);
    expect(src).not.toMatch(/call\.demo === true && !inDemoMode/);
  });
});

describe("(a) the sheet and the menu close on a tap on iOS", () => {
  it("the Sheet's backdrop closes on click after a press that started on it, never on mousedown alone", () => {
    const src = code("src/design/Sheet.tsx");
    expect(src).not.toMatch(/onMouseDown/);
    expect(src).toMatch(/onPointerDown=\{\(e\) => \{\s*downOnBackdrop\.current = e\.target === e\.currentTarget;/);
    expect(src).toMatch(/onClick=\{\(e\) => \{\s*if \(e\.target === e\.currentTarget && downOnBackdrop\.current\) begin\(\);/);
  });
  it("the phone menu's backdrop closes on click", () => {
    const src = code("src/components/chrome/Nav.tsx");
    expect(src).toMatch(/className="r-menu-backdrop"[^>]{0,80}onClick=\{\(\) => requestClose\(true\)\}/);
    expect(src).not.toMatch(/onMouseDown/);
  });
  it("outside taps close the market drawer and the address menu through pointerdown", () => {
    for (const f of ["src/components/new/MarketPicker.tsx", "src/components/wallet/ConnectButton.tsx"]) {
      expect(code(f)).toMatch(/addEventListener\("pointerdown"/);
      expect(code(f)).not.toMatch(/"mousedown"/);
    }
  });
  it("a touch does not hold a toast open", () => {
    const src = code("src/components/ui/Toast.tsx");
    expect(src).not.toMatch(/onMouseEnter/);
    expect(src).toMatch(/onPointerEnter=\{\(e\) => \{\s*if \(e\.pointerType === "mouse"\) setHeld\(true\);/);
  });
  it("an iPad (a Mac user agent with a touch screen) gets the wallet's open-in links", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    expect(isMobileUa(mac, 5)).toBe(true);
    expect(isMobileUa(mac, 0)).toBe(false);
    expect(isMobileUa("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
    expect(isMobileUa("Mozilla/5.0 (Linux; Android 14; Pixel 8)", 5)).toBe(true);
  });
});

describe("A11Y-01 / WK-01: the share row under the receipt takes its own taps", () => {
  it(".rc-share sits in a layer above the printer mouth (z-index 1)", () => {
    const share = block(code("src/components/call/call.css"), ".rc-share");
    expect(share).toMatch(/position: relative;/);
    expect(share).toMatch(/z-index: 2;/);
    expect(block(code("src/components/receipt/receipt.css"), ".rc-printer-mouth")).toMatch(/z-index: 1;/);
  });
  it("Copy link is a button with a live region; every control has a 44 px hit area", () => {
    const src = code("src/components/call/CallScreen.tsx");
    expect(src).toMatch(/<PaperLinkButton className="r-hit" onClick=\{\(\) => void copy\(url\)\}>/);
    expect(src).toMatch(/<span className="sr-only" aria-live="polite">\s*\{copyAnnouncement\(state, "Link"/);
    expect(src.match(/<PaperLink className="r-hit"/g)?.length).toBe(2);
    const hit = block(code("src/design/paper.css"), ".r-hit::after");
    expect(hit).toMatch(/inset: min\(0px, calc\(50% - 22px\)\);/);
  });
});

describe("A11Y-04 / WK-14: copy says how it went", () => {
  it("silent at rest, one sentence after", () => {
    expect(copyAnnouncement("idle", "Link", "x")).toBe("");
    expect(copyAnnouncement("copied", "Link", "x")).toBe("Link copied to the clipboard.");
    expect(copyAnnouncement("failed", "Address", "The address is W.")).toBe("Couldn’t copy the address. The address is W.");
  });
  it("Copy address uses it too", () => {
    const src = code("src/components/caller/CallerScreen.tsx");
    expect(src).toMatch(/copyAnnouncement\(copyState, "Address"/);
    expect(src).not.toMatch(/navigator\.clipboard/);
  });
});

describe("HON-05 / HON-06: live only while the answers keep coming", () => {
  const ok = { data: 1, okAt: 1_000 };
  it("isFresh: fresh within two polls, never with an error or without data", () => {
    expect(isFresh(ok, 1_000 + 2 * 5_000 + 1_000, 5_000)).toBe(true);
    expect(isFresh(ok, 1_000 + 2 * 5_000 + 1_001, 5_000)).toBe(false);
    expect(isFresh({ ...ok, error: new Error("offline") }, 1_000, 5_000)).toBe(false);
    expect(isFresh({ okAt: 1_000 }, 1_000, 5_000)).toBe(false);
  });
  it("isClientError: a 4xx is not polled again, except 408 and 429", () => {
    expect(isClientError({ status: 400 })).toBe(true);
    expect(isClientError({ status: 404 })).toBe(true);
    expect(isClientError({ status: 408 })).toBe(false);
    expect(isClientError({ status: 429 })).toBe(false);
    expect(isClientError({ status: 502 })).toBe(false);
    expect(isClientError(new Error("x"))).toBe(false);
  });
  it("hudView: live while fresh, STALE after a failed poll, dashes after a minute", () => {
    const d: HudData = { slot: 9, mark: 62.69, state: "live" };
    expect(hudView({ data: d, okAt: 0 }, null)).toBe(d);
    expect(hudView({ data: d, okAt: 0 }, HUD_POLL_MS)).toBe(d);
    expect(hudView({ data: d, okAt: 0, error: new Error("offline") }, 6_000)).toEqual({ slot: 9, mark: 62.69, state: "stale" });
    expect(hudView({ data: d, okAt: 0 }, 30_000)).toEqual({ slot: 9, mark: 62.69, state: "stale" });
    expect(hudView({ data: d, okAt: 0 }, 60_001)).toBe(HUD_ABSENT);
    expect(hudView({}, 0)).toBe(HUD_ABSENT);
  });
  it("the receipt's mark chip, the chart head and the tape are gated on freshness", () => {
    const call = code("src/components/call/CallScreen.tsx");
    // r19: and never before the open receipt's mark has been read once (markReading)
    expect(call).toMatch(/const live = !markReading && \(now == null \? !detail\.error : isFresh\(detail, now, CALL_POLL_MS\)\);/);
    expect(call).toMatch(/call\.markPrice == null \? \(\s*"Phoenix mark unavailable"/);
    expect(code("src/components/feed/Tape.tsx")).toMatch(/live \? \(\s*<>\s*<span className="live-dot"/);
  });
  it("the ticket prints dashes, not the stored entry or 10x, without Phoenix", () => {
    const src = code("src/components/call/TakePanel.tsx");
    expect(src).toMatch(/const px = mark \?\? call\.markPrice \?\? null;/);
    expect(src).toMatch(/levKnown \? `\$\{maxLev\}× max` : "— max"/);
    expect(src).toMatch(/disabled=\{!market \|\|/);
  });
});

describe("HON-03: the candle the check cites is the candle that scored the call", () => {
  const bars = [
    { t: 0, h: 10.5, l: 9.5 },
    { t: 60_000, h: 11.2, l: 10 },
    { t: 120_000, h: 12, l: 8 },
  ];
  it("first touch: the first bar whose wick reaches a level; a stop wins a bar that reaches both", () => {
    expect(firstTouch(bars, { dir: "long", tp: 11, sl: 8.5 }, 0)).toMatchObject({ bar: bars[1], kind: "target", level: 11 });
    expect(firstTouch(bars, { dir: "long", tp: 11.5, sl: 8.5 }, 0)).toMatchObject({ bar: bars[2], kind: "stop", level: 8.5 });
    expect(firstTouch(bars, { dir: "short", tp: 9, sl: 13 }, 60_000)).toMatchObject({ bar: bars[2], kind: "target" });
    expect(firstTouch(bars, { dir: "long", tp: 20, sl: null }, 0)).toBeNull();
  });
  it("a bar width is named in words; an unknown one reads one-minute", () => {
    expect(candleWords(tfStepMs("1m"))).toBe("one-minute");
    expect(candleWords(tfStepMs("5m"))).toBe("five-minute");
    expect(candleWords(tfStepMs("15m"))).toBe("fifteen-minute");
    expect(candleWords(tfStepMs(undefined))).toBe("one-minute");
  });
  it("the chart head and the table name the detail's own timeframe", () => {
    expect(code("src/components/call/CallScreen.tsx")).toMatch(/Phoenix mark · \{candles\}/);
    expect(code("src/components/call/CallChart.tsx")).toMatch(/candleWords\(tfStepMs\(timeframe\)\)\} candles/);
  });
});

describe("WK-05 / WK-06: a decimal comma is a decimal point", () => {
  it("64,5 is 64.5, never 645; 90,000 is ninety thousand; mixed marks resolve by the last", () => {
    expect(parseDecimal("64,5")).toBe(64.5);
    expect(parseDecimal("0,0412")).toBe(0.0412);
    expect(parseDecimal("64.5")).toBe(64.5);
    expect(parseDecimal("90,000")).toBe(90_000);
    expect(parseDecimal("1,234.5")).toBe(1234.5);
    expect(parseDecimal("1.234,5")).toBe(1234.5);
    expect(parseDecimal("1,000,000")).toBe(1_000_000);
    expect(parseDecimal("1 234,5")).toBe(1234.5);
    expect(normDecimal("0,500")).toBe("0.500");
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("abc")).toBeNull();
    expect(parseDecimal(",")).toBeNull();
  });
  it("the margin field keeps its marks as typed and is read through parseDecimal (app10 r1)", () => {
    expect(typedDecimal("10,5")).toBe("10,5");
    expect(parseDecimal(typedDecimal("10,5"))).toBe(10.5);
    expect(typedDecimal("10.5")).toBe("10.5");
    expect(typedDecimal("$25")).toBe("25");
    // an en-US thousands comma is a thousand, not $1 (it was "1.000")
    expect(typedDecimal("1,000")).toBe("1,000");
    expect(parseDecimal(typedDecimal("1,000"))).toBe(1000);
    expect(code("src/components/call/TakePanel.tsx")).toMatch(/const marginN = parseDecimal\(margin\) \?\? 0;/);
  });
  it("/new parses exits through it, and flags an exit ten times off the mark", () => {
    const src = code("src/components/new/NewCallForm.tsx");
    expect(src).toMatch(/const n = parseDecimal\(v\);/);
    expect(src).toMatch(/Over \$\{FAR_FROM_MARK\}× from the mark: check the decimal point\./);
    expect(code("src/components/call/TakePanel.tsx")).toMatch(/setMargin\(typedDecimal\(e\.target\.value\)\)/);
  });
});

describe("HON-02 / ART-01 / HON-07: a seeded receipt's card and unfurl make no chain claim", () => {
  it("cardWords: a seeded row's band, head, entry and state", () => {
    const demo = cardWords({ demo: true, status: "open" });
    expect(demo).toEqual({
      band: "RECEIPTS · SEEDED DEMO · NOT ON CHAIN",
      slipHead: "TRADE CALL · SEEDED DEMO",
      slipEntry: "ENTRY · SEEDED",
      levelEntry: "ENTRY · SEEDED",
      state: "OPEN",
      showSlot: false,
    });
    for (const v of Object.values(demo)) expect(String(v)).not.toMatch(/SOLANA|LIVE|@ MARK|PHOENIX/);
    expect(cardWords({ demo: true, status: "target" }).state).toBe("FINAL");
  });
  it("the control: a stamped live row keeps its words", () => {
    expect(cardWords({ status: "open" })).toMatchObject({
      band: "RECEIPTS · STAMPED ON SOLANA · PRICED BY PHOENIX",
      slipHead: "TRADE CALL · STAMPED ON SOLANA",
      slipEntry: "ENTRY @ MARK",
      state: "LIVE",
      showSlot: true,
    });
  });
  it("a seeded open stamp is the page's SEEDED DEMO, never ON RECORD", () => {
    expect(stampOf("open", true)?.text).toBe(SEEDED_STAMP_TEXT);
    expect(stampOf("open", false)?.text).toBe("ON RECORD");
    expect(read("src/components/receipt/Stamp.tsx")).toContain(`text: "${SEEDED_STAMP_TEXT.charAt(0)}${SEEDED_STAMP_TEXT.slice(1).toLowerCase()}"`);
  });
  it("the X text says DEMO first; /c and /u unfurl a seeded row as an example; the OG alt is neutral", () => {
    expect(code("src/components/call/CallScreen.tsx")).toMatch(/const demo = c\.demo \? "DEMO \(seeded example, not a real call\): " : "";/);
    const c = code("src/app/(app)/c/[id]/page.tsx");
    expect(c).toMatch(/if \(row !== "unknown" && row\.demo\)/);
    expect(c).toMatch(/description: "A seeded example receipt\. Not a real call, not on chain\."/);
    expect(code("src/app/(app)/u/[wallet]/page.tsx")).toMatch(/Seeded example scorecard for/);
    expect(code("src/app/(app)/c/[id]/opengraph-image.tsx")).not.toMatch(/alt = "[^"]*Solana/);
  });
  it("a settled card is cached, not immutable (perf-07)", () => {
    const og = code("src/app/(app)/c/[id]/opengraph-image.tsx");
    expect(og).not.toMatch(/immutable/);
    expect(og).toMatch(/public, max-age=300, s-maxage=3600, stale-while-revalidate=86400/);
  });
});

describe("A11Y-07 / ART-06: nothing on the app surface prints under 11 px but the stamp's sub-line", () => {
  const cases: [string, string][] = [
    ["src/components/receipt/receipt.css", ".rc-c-top"],
    ["src/components/leaderboard/board.css", ".lb-card-top"],
    ["src/components/leaderboard/board.css", ".lb-table th"],
    ["src/components/leaderboard/board.css", ".lb-fees"],
    ["src/components/feed/feed.css", ".fl-table th"],
    ["src/components/feed/feed.css", ".fl-pending"],
    ["src/components/ui/ui.css", ".r-toast-hd"],
    ["src/components/ui/ui.css", ".r-empty-hd"],
    ["src/components/new/new.css", ".rn-rrLab"],
    ["src/components/chrome/chrome.css", ".r-demo-tab-exit > .r-demo-tab-word"],
  ];
  it.each(cases)("%s %s is 11 px", (file, sel) => {
    // every block of the selector, media queries included: one says 11 px, none says less
    const css = code(file);
    const sizes: number[] = [];
    for (let i = css.indexOf(`${sel} {`); i >= 0; i = css.indexOf(`${sel} {`, i + 1)) {
      const m = /font-size: ([\d.]+)px;/.exec(css.slice(i, css.indexOf("}", i)));
      if (m) sizes.push(Number(m[1]));
    }
    expect(sizes).toContain(11);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
  });
});

describe("the a11y names and roles", () => {
  it("A11Y-03: the call card's link is named by its slip; the ledger link starts with what it shows", () => {
    const src = code("src/components/feed/CallCard.tsx");
    expect(src).toMatch(/<Link href=\{`\/c\/\$\{call\.id\}`\} className="cc-link">/);
    expect(src).toMatch(/aria-label=\{`\$\{marketLabel\(c\.market\)\} · /);
  });
  it("A11Y-05 (r18 A18-08): the returns chart is one named group, one tab stop, stepped by the arrows", () => {
    const src = code("src/components/caller/ReturnsChart.tsx");
    expect(src).toMatch(/role="group"/);
    // the keys are the one map both charts share (r18 appF polish: ui/chartKeys)
    expect(src).toMatch(/aria-keyshortcuts=\{CHART_KEYSHORTCUTS\}\s*tabIndex=\{0\}/);
    // the bars are no longer tab stops of their own
    expect(src).not.toMatch(/tabIndex=\{0\}\s*role="img"/);
  });
  it("A11Y-12: the brace indices are not read aloud", () => {
    expect(code("src/components/call/CallScreen.tsx").match(/className="label-idx" aria-hidden="true"/g)?.length).toBe(2);
    expect(code("src/components/caller/CallerScreen.tsx")).toMatch(/className="label-idx" aria-hidden="true"/);
  });
  it("A11Y-14: field reasons on /new are polite", () => {
    expect(code("src/components/new/NewCallForm.tsx")).toMatch(/className=\{s\.msg\} role="status"/);
  });
  it("forced colours keep the decimal point, the pressed chip and the slip's figures", () => {
    expect(code("src/design/paper.css")).toMatch(/@media \(forced-colors: active\) \{\s*\.r-dp \{\s*forced-color-adjust: none;\s*background: CanvasText;/);
    expect(code("src/app/globals.css")).toMatch(/@media \(forced-colors: active\) \{\s*\.chip\[aria-pressed="true"\]/);
    expect(code("src/components/receipt/receipt.css")).toMatch(/@media \(forced-colors: active\) \{\s*:root \.rc-over \{\s*display: none;/);
  });
});

describe("ART-02: a scorecard still loading makes no claim about its source", () => {
  it("the statement prints PRINTING… and no footer while loading; Solscan and Verify wait for the stats", () => {
    const st = code("src/components/caller/Statement.tsx");
    expect(st).toMatch(/loading \? "PRINTING…" : "NO CALLS ON RECORD"/);
    const sc = code("src/components/caller/CallerScreen.tsx");
    expect(sc).toMatch(/\{st && !st\.demo && \(/);
    expect(sc).toMatch(/\{!st \? \(/);
    expect(sc).toMatch(/loading=\{loading\}/);
  });
});

describe("ART-04: the chart keeps room for its TARGET / STOP prices", () => {
  it("a SOL call keeps the design's margins; a 5-digit BTC call gets room; a 7-digit one is capped", () => {
    expect(railRoom([64.66, 62.1], true)).toBe(82);
    expect(railRoom([64.66, 62.1], false)).toBe(110);
    const btc = railRoom([97412.5, 95001.25], true);
    expect(btc).toBeGreaterThan(82);
    expect(btc).toBeGreaterThanOrEqual(4 + 18 + "95,001.25".length * 8);
    expect(railRoom([9_741_250.5, null], true)).toBeGreaterThanOrEqual(4 + 18 + "9,741,250.50".length * 8);
    expect(railRoom([1e12, null], true)).toBe(140);
    expect(railRoom([null, undefined, Number.NaN], true)).toBe(82);
    expect(code("src/components/call/CallChart.tsx")).toMatch(/r: railRoom\(\[call\.tp, call\.sl\], narrow\)/);
  });
});

describe("HON-14: the board's spoken title never ranks an example", () => {
  it("names the example block, and ranks only live rows", async () => {
    const { fieldCaption } = await import("@/components/leaderboard/LeaderTable");
    expect(fieldCaption(3, 3)).toBe("Examples, not ranked: seeded demo callers");
    expect(fieldCaption(0, 0)).toBe("Examples, not ranked: seeded demo callers");
    expect(fieldCaption(3, 5)).toBe("The field, from rank 4, then examples, not ranked");
    // the controls: a board with no examples reads as before
    expect(fieldCaption(3, -1)).toBe("The field, from rank 4");
    expect(fieldCaption(0, -1)).toBe("Callers ranked by settled, unlevered returns");
  });
});

describe("app10 polish: headings, skip link, focus and the fixed pass", () => {
  it("A11Y-10: every app page starts with a skip link to #main", () => {
    const src = code("src/app/(app)/layout.tsx");
    expect(src.indexOf('className="r-app-skip" href="#main"')).toBeGreaterThan(-1);
    expect(src.indexOf('className="r-app-skip"')).toBeLessThan(src.indexOf("<Nav />"));
    expect(src).toMatch(/<main id="main" tabIndex=\{-1\}/);
    expect(code("src/components/ui/ui.css")).toMatch(/html:has\(\.r-app\) \{\s*scroll-padding-top: 80px;/);
  });
  it("A11Y-11: /new's head and every not-found void are the page's h1", () => {
    expect(code("src/app/(app)/new/page.tsx")).toMatch(/<SectionHead as="h1"/);
    expect(code("src/components/ui/ErrorVoid.tsx")).toMatch(/<h1 className="r-void-words">/);
    // the root 404 had its own sr-only h1 beside the void's: one h1 now
    expect(code("src/app/not-found.tsx")).not.toMatch(/<h1/);
  });
  it("A11Y-16: a settled card's stamp is a picture; its status is read once", () => {
    expect(code("src/components/receipt/Receipt.tsx")).toMatch(/<span className="block" aria-hidden="true">\s*<Stamp /);
  });
  it("the edit check is a footnote, not a computed pass", () => {
    const src = code("src/components/call/VerifyPanel.tsx");
    expect(src).toMatch(/<Check ok="note" title="Can’t be edited or deleted">/);
    expect(src).not.toMatch(/<Check ok=\{true\}/);
  });
  it("the /u columns are in reading order on a phone and at lg (app10 r1: no `order` swap)", () => {
    const src = code("src/components/caller/CallerScreen.tsx");
    expect(src.indexOf('"min-w-0 space-y-14 lg:col-span-7"')).toBeGreaterThan(-1);
    expect(src.indexOf('"min-w-0 space-y-14 lg:col-span-7"')).toBeLessThan(src.indexOf('"min-w-0 lg:col-span-5"'));
    expect(src).not.toMatch(/\border-[12]\b/);
  });
  it("HON-15: /app and /new carry their own titles and unfurl text", () => {
    expect(code("src/app/(app)/app/page.tsx")).toMatch(/title: "Today’s tape",/);
    expect(code("src/app/(app)/new/page.tsx")).toMatch(/openGraph: \{ title: "Post a call · Receipts", description/);
  });
  it("a settled receipt is read once a minute, an open one every 15 s", () => {
    const src = code("src/components/call/CallScreen.tsx");
    expect(src).toMatch(/const SETTLED_POLL_MS = 60_000;/);
    expect(src).toMatch(/finalId === id \? SETTLED_POLL_MS : CALL_POLL_MS/);
  });
});

describe("app10 polish: targets, contrast and the dead button", () => {
  it("ERRATA 19:14: statement lines, board callers and the app's 40 px button reach 44", () => {
    expect(code("src/components/caller/caller.css")).toMatch(/@media \(max-width: 767\.98px\), \(pointer: coarse\) \{\s*\.ru-line \{\s*min-height: 44px;/);
    expect(code("src/components/leaderboard/LeaderTable.tsx")).toMatch(/className="lb-who r-hit"/);
    expect(code("src/design/paper.css")).toMatch(/\.btn\[data-scale="app"\]::after \{\s*content: "";\s*position: absolute;\s*inset: min\(0px, calc\(50% - 22px\)\) 0;/);
  });
  it("ART-07: a disabled button neither rolls nor prints on hover", () => {
    const css = code("src/design/paper.css");
    expect(css).toMatch(/\.btn:is\(\[disabled\], \[aria-disabled="true"\]\):hover \.btn-roll \{ transform: none; \}/);
    expect(css).toMatch(/\.btn:is\(\[disabled\], \[aria-disabled="true"\]\):hover \.btn-tape \{[^}]*opacity: 0;/);
  });
  it("A11Y-21 and the side picker: large text at 3:1 or better", () => {
    const css = code("src/components/new/new.css");
    // app10 r1: a written hint (Newsreader italic, full ink-3 at 4.6:1), no longer a faded typed value
    const ph = block(css, ".rn-exitField.field::placeholder");
    expect(ph).toMatch(/font-style: italic;/);
    expect(ph).toMatch(/color: var\(--r-ink-3\);/);
    expect(ph).not.toMatch(/color-mix/);
    expect(block(css, '.rn-side[aria-pressed="false"] .rn-sideStamp .stamp')).toMatch(/opacity: 0\.72;/);
  });
  it("ART-17 and perf-09: the QR id never breaks; the chips hold their logo square", () => {
    // read(), not code(): the URL regex's "//" would read as a comment
    expect(read("src/components/receipt/Receipt.tsx")).toMatch(/\/c\/\s*<wbr \/>\s*<span className="rc-url-id">\{r\.id\}<\/span>/);
    expect(code("src/components/receipt/receipt.css")).toMatch(/\.rc-url-id \{\s*white-space: nowrap;/);
    expect(code("src/components/new/NewCallForm.tsx")).toMatch(/style=\{\{ width: 13, height: 13 \}\}/);
  });
});
