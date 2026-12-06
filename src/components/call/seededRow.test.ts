/**
 * A seeded demo receipt never reads as a live one (app8 polish, ERRATA 2026-12-04 22:20).
 *
 * Since the example fill, a visitor with no demo flag reaches /c/<demo id> in one click from the
 * tape or the board, without demo mode's note. So, for a row with `demo: true`:
 *  - VerifyPanel's two checks about the chain (signed on Solana; can't be edited or deleted) print
 *    "Seeded demo row · not on chain" instead of PASSES, and link to no explorer;
 *  - the copy ticket outside demo mode is a walk-through that cannot submit; in demo mode the full
 *    flow stays (the control);
 *  - the receipt prints OPEN, never LIVE, and takes no highlighter;
 *  - the /c screen draws the example rule under its id row, above the receipt, outside demo mode.
 * The same components with `demo` unset are the positive control throughout.
 *
 * Rendered to static markup in node (no DOM): the server snapshot of every client store.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallView } from "@/lib/types";

const h = vi.hoisted(() => ({ demoOn: false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/chrome/DemoPill", () => ({ useDemoOn: () => h.demoOn }));
vi.mock("@solana/wallet-adapter-react", () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock("@/components/wallet/WalletModal", () => ({ useWalletModal: () => ({ open: () => {} }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => () => {} }));
vi.mock("@/lib/client/tx", () => ({ useSignAndSend: () => async () => [], humanError: (e: unknown) => String(e) }));

const { VerifyPanel, SEEDED_STATE, NOTE_STATE } = await import("./VerifyPanel");
const { TakePanel, EXAMPLE_CTA } = await import("./TakePanel");
const { Receipt, SEEDED_SIG_LINE, SEEDED_SCAN_LINE, SEEDED_ENTRY_KEY } = await import("@/components/receipt/Receipt");
const { SEEDED_STAMP } = await import("@/components/receipt/Stamp");
const { fromCall } = await import("@/components/receipt/model");

const NOW = Date.UTC(2026, 11, 5, 2, 0, 0);
function call(o: Partial<CallView> = {}): CallView {
  return {
    id: "TnvipXiGQSJy",
    sig: "5xKq9fA2bT1cR8mWnD3vLpQe7sYtHjZ4uGkXa2Nc6VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm",
    caller: "AJqehXbYk1wQ3sZr8vN5cT7mPq2LdF9gH4jK6uWxsxES",
    market: "ETH",
    dir: "long",
    tp: 1955.02,
    sl: 1272.31,
    horizonSecs: 7 * 86400,
    note: null,
    slot: 380_000_013,
    createdAt: new Date(NOW - 6 * 3600_000).toISOString(),
    expiresAt: new Date(NOW + 6 * 86400_000).toISOString(),
    entry: 1551.6,
    entrySlot: 380_000_015,
    status: "open",
    exitPrice: null,
    exitAt: null,
    returnPct: null,
    markPrice: 1690,
    takes: 0,
    takersVolumeUsd: 0,
    ...o,
  } as CallView;
}
const unescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const verify = (c: CallView) => unescape(renderToStaticMarkup(createElement(VerifyPanel, { call: c, bars: [], now: NOW })));
const ticket = (c: CallView) => unescape(renderToStaticMarkup(createElement(TakePanel, { call: c, market: undefined })));
const receipt = (c: CallView, variant: "full" | "compact") =>
  unescape(renderToStaticMarkup(createElement(Receipt, { data: fromCall(c), variant })));

beforeEach(() => {
  h.demoOn = false;
});

describe("VerifyPanel on a seeded demo row", () => {
  it("the chain checks say 'Seeded demo row · not on chain', not PASSES, and link to no explorer", () => {
    const html = verify(call({ demo: true }));
    expect(SEEDED_STATE).toBe("Seeded demo row · not on chain");
    expect(html.split(SEEDED_STATE).length - 1).toBe(4); // two checks: the hole's label and the state each
    expect(html).not.toMatch(/solscan\.io|explorer\.solana\.com/);
    expect(html).not.toMatch(/data-ok="1"[^>]*>passes</);
    expect(html).toContain("No wallet signed this one.");
  });
  it("the control: a live row's signature check passes, with its Solscan and Explorer links", () => {
    const html = verify(call());
    expect(html).not.toContain(SEEDED_STATE);
    expect(html).toMatch(/solscan\.io\/tx\/5xKq9f/);
    expect(html).toMatch(/explorer\.solana\.com\/tx\/5xKq9f/);
    // signed passes; "can't be edited" is the design, a footnote with no tick (app10, honesty audit)
    expect(html.match(/aria-label="passes"/g)?.length).toBe(1);
    expect(html).toContain(`aria-label="${NOTE_STATE}"`);
  });
});

describe("The copy ticket on a seeded demo row", () => {
  it("outside demo mode: a walk-through that cannot submit (no wallet prompt)", () => {
    const html = ticket(call({ demo: true }));
    expect(EXAMPLE_CTA).toBe("Example only");
    expect(html).toContain(EXAMPLE_CTA);
    expect(html).toContain("A seeded example, not a real call");
    expect(html).not.toContain("Connect wallet to copy");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Example only</);
  });
  it("its CTA stays short: a PaperButton label never wraps, and the 30-char label overflowed a 390 phone", () => {
    // "Connect wallet to copy" (22 chars) is the longest label that sits in the ticket at 360.
    expect(EXAMPLE_CTA.length).toBeLessThanOrEqual("Connect wallet to copy".length);
  });
  it("in demo mode too it stops before the wallet, and says so (app10, HON-01)", () => {
    // Demo mode used to hand a seeded receipt the live flow: a judge in demo mode could sign a
    // real mainnet order copying a fabricated call. ERRATA 2026-12-04 14:55: the Take flow is
    // walked up to the point a wallet would be asked for, and no further.
    h.demoOn = true;
    const html = ticket(call({ demo: true }));
    expect(html).not.toContain("Connect wallet to copy");
    expect(html).toContain("Example only");
    expect(html).toContain("stops where your wallet would be asked. No order is placed.");
  });
  it("the control: a live call's ticket offers the copy", () => {
    const html = ticket(call());
    expect(html).toContain("Connect wallet to copy");
    expect(html).not.toContain("A seeded example");
  });
});

describe("The receipt on a seeded demo row", () => {
  it("prints OPEN, never LIVE, and takes no highlighter (compact card and full slip)", () => {
    const demo = call({ demo: true, returnPct: 9.07 });
    const card = receipt(demo, "compact");
    expect(card).toMatch(/>Open · unlevered</);
    expect(card).not.toMatch(/>Live · unlevered</);
    expect(card).not.toMatch(/class="hl"/);
    const slip = receipt(demo, "full");
    expect(slip).toMatch(/Return · unlevered · open/);
    expect(slip).not.toMatch(/class="hl"/);
  });
  it("the control: a live open call prints LIVE with the highlighter on a gain", () => {
    const live = call({ returnPct: 9.07 });
    expect(receipt(live, "compact")).toMatch(/>Live · unlevered</);
    expect(receipt(live, "compact")).toMatch(/class="hl"/);
    expect(receipt(live, "full")).toMatch(/Return · unlevered · live/);
  });
  it("makes no chain claim: header, slot, stamp, signature line and scan line all say seeded", () => {
    const slip = receipt(call({ demo: true }), "full");
    // header sub-line
    expect(slip).toMatch(/Trade call ·<\/span> <span class="rc-nowrap">seeded demo<\/span><br\/><span class="rc-nowrap">not on chain/);
    expect(slip).not.toMatch(/stamped on Solana/i);
    // the status stamp: no "On record", no seed slot
    expect(slip).toContain(SEEDED_STAMP.text);
    expect(slip).toContain(SEEDED_STAMP.sub);
    expect(slip).not.toMatch(/On record/i);
    expect(slip).not.toMatch(/380,000,013|380\.000\.013|380 000 013/);
    // the signature line and the scan block
    expect(slip).toContain(SEEDED_SIG_LINE);
    expect(slip).not.toContain("5xKq9fA2bT1cR8mWnD3vLpQe7sYtHjZ4uGkXa2Nc6VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm</div>");
    expect(slip).toContain("SCAN TO OPEN");
    expect(slip).not.toContain("SCAN TO VERIFY");
    expect(slip).toContain(SEEDED_SCAN_LINE);
    expect(slip).not.toMatch(/Check it on Solana/);
  });
  it("the control: a live slip keeps its chain lines (stamped on Solana, On record at its slot, SCAN TO VERIFY)", () => {
    const slip = receipt(call(), "full");
    expect(slip).toMatch(/stamped on Solana/);
    expect(slip).toMatch(/On record/);
    expect(slip).toContain("SCAN TO VERIFY");
    expect(slip).toMatch(/Check it on Solana, not on our word\./);
    expect(slip).toContain("5xKq9fA2bT1cR8mWnD3vLpQe7sYtHjZ4uGkXa2Nc6VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm</div>");
    expect(slip).not.toContain(SEEDED_SIG_LINE);
    expect(slip).not.toContain(SEEDED_STAMP.text);
  });
});

describe("The slip never pairs a seeded entry with Phoenix (ERRATA 18:15, 09:15)", () => {
  it("a seeded slip names no pricing source and keys its entry as seeded", () => {
    const html = receipt(call({ demo: true }), "full");
    expect(html).not.toMatch(/phoenix/i);
    expect(html).toContain(SEEDED_ENTRY_KEY);
    expect(html).not.toContain("Entry @ mark");
  });
  it("the control: a live slip is priced by Phoenix perps at the mark", () => {
    const html = receipt(call(), "full");
    expect(html).toContain("Priced by Phoenix perps");
    expect(html).toContain("Entry @ mark");
    expect(html).not.toContain(SEEDED_ENTRY_KEY);
  });
});

describe("The /c screen frames a seeded row met outside demo mode", () => {
  const src = readFileSync(path.join(__dirname, "CallScreen.tsx"), "utf8");
  it("the example rule sits under the id row, before the receipt and the story", () => {
    expect(src).toMatch(/const example = call\.demo === true && !inDemoMode;/);
    const idRow = src.indexOf("← The tape\n        </Link>\n      </div>\n      {example && <ExampleRule");
    const grid = src.indexOf('<div className="grid grid-cols-1 gap-12');
    expect(idRow).toBeGreaterThan(0);
    expect(grid).toBeGreaterThan(idRow);
    expect(src).toMatch(/export const EXAMPLE_RECEIPT_LINE = "Seeded demo receipt\. Not a real call, not on chain\.";/);
  });
  it("its status word is Open, never Live", () => {
    expect(src).toMatch(/: c\.demo \? "Open" : "Live";/);
  });
});
