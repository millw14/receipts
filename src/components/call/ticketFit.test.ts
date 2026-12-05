/**
 * The copy ticket fits its card at 360 (ERRATA 2026-12-05 09:15).
 *
 * At 360 the TARGET / STOP value of a BTC call ('35 434.62 / 52 697.64') ran to x 357 against the
 * card's right edge at 338. The value now breaks at " / " (always below 400 px, and wherever it
 * does not fit), the stop under the target with its slash hanging; the POSITION value may break
 * between the side and the size; the summary's values may give way; the CTA never sizes the
 * ticket, and on a narrow ticket the button takes short step labels (the long ones measure 316 to
 * 372 px in the real button against a 282 px ticket). The browser measurements are the lane's
 * probe (scr/out/app9/t/ticket.mjs, labels.mjs); this pins the markup, the CSS and the labels.
 *
 * Rendered to static markup in node (no DOM), as seededRow.test.ts does.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallView } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/chrome/DemoPill", () => ({ useDemoOn: () => true }));
vi.mock("@solana/wallet-adapter-react", () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock("@/components/wallet/WalletModal", () => ({ useWalletModal: () => ({ open: () => {} }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => () => {} }));
vi.mock("@/lib/client/tx", () => ({ useSignAndSend: () => async () => [], humanError: (e: unknown) => String(e) }));

const { TakePanel, stageLabel } = await import("./TakePanel");

const NOW = Date.UTC(2026, 11, 5, 9, 15, 0);
const BTC_SHORT = {
  id: "3oNPzejQhwTu",
  sig: "5xKq9fA2bT1cR8mWnD3vLpQe7sYtHjZ4uGkXa2Nc6VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm",
  caller: "AJqehXbYk1wQ3sZr8vN5cT7mPq2LdF9gH4jK6uWxsxES",
  market: "BTC",
  dir: "short",
  tp: 35434.62,
  sl: 52697.64,
  horizonSecs: 7 * 86400,
  note: null,
  slot: 380_000_013,
  createdAt: new Date(NOW - 6 * 3600_000).toISOString(),
  expiresAt: new Date(NOW + 6 * 86400_000).toISOString(),
  entry: 44622,
  entrySlot: 380_000_015,
  status: "open",
  exitPrice: null,
  exitAt: null,
  returnPct: null,
  markPrice: 44571,
  takes: 0,
  takersVolumeUsd: 0,
} as unknown as CallView;

const html = renderToStaticMarkup(createElement(TakePanel, { call: BTC_SHORT, market: undefined }));
const css = readFileSync(path.join(__dirname, "call.css"), "utf8");
const rule = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  return i < 0 ? "" : css.slice(i, css.indexOf("}", i));
};

describe("TARGET / STOP breaks at ' / ', never inside a figure", () => {
  const row = html.slice(html.indexOf(">Target / stop<"), html.indexOf(">attached<"));
  it("is a pair: target and '/ stop' are two unbreakable parts with one break between them", () => {
    expect(row).toContain('data-wrap="pair"');
    expect(row.match(/class="rc-sumPart"/g)?.length).toBe(2);
    expect(row).toMatch(/<\/span> <span class="rc-sumPart"><span class="rc-sumSlash">\/ <\/span>/);
  });
  it("prints both figures", () => {
    expect(row).toContain("35,434.62");
    expect(row).toContain("52,697.64");
  });
  it("the CSS: the pair may break, its parts may not, and below 400 px the stop sits under the target", () => {
    expect(rule(".rc-sumMain[data-wrap]")).toContain("white-space: normal");
    expect(rule(".rc-sumPart")).toContain("white-space: nowrap");
    const phone = css.slice(css.indexOf("@media (max-width: 399.98px)"));
    expect(phone).toMatch(/\.rc-sumMain\[data-wrap="pair"\] \{\s*display: flex;\s*flex-direction: column;\s*align-items: flex-end;/);
    expect(phone).toMatch(/\.rc-sumSlash \{\s*position: absolute;\s*right: 100%;/);
  });
  it("positive control: every other value stays one unbreakable run", () => {
    expect(rule(".rc-sumMain")).toContain("white-space: nowrap");
    expect(html.match(/data-wrap=/g)?.length).toBe(2); // the pair and POSITION's soft break, no other row
  });
});

describe("the other summary rows", () => {
  it("POSITION may break between the side and the size (a $4,000,000 short at 40x wraps at 360)", () => {
    const row = html.slice(html.indexOf(">Position<"), html.indexOf(">Est. entry<"));
    expect(row).toContain('data-wrap="soft"');
    expect(row).toMatch(/class="rc-sumPart text-r-short">SHORT ▼<\/span> <span class="rc-sumPart">/);
  });
  it("a value gives way rather than pushing past its row; the leader keeps its 10 px", () => {
    const v = rule(".rc-sumVal");
    expect(v).toContain("flex: 0 1 auto");
    expect(v).toContain("min-width: 0");
  });
});

describe("the CTA never sizes the ticket", () => {
  it("its box may shrink below its label, and its buttons are capped at the ticket's width", () => {
    expect(rule(".rc-cta")).toContain("min-width: 0");
    expect(css).toMatch(/\.rc-cta > a,\s*\.rc-cta > button \{\s*flex: none;\s*max-width: 100%;/);
  });
  it("a ticket under 296 px tightens the button's label padding to 14 px (Connect wallet to copy, 288 px at 20)", () => {
    expect(css).toMatch(/@container rc-ticket \(max-width: 295\.98px\) \{\s*\.rc-cta > \.btn\[data-scale="app"\] \{\s*--r-btn-pad: 14px;/);
  });
});

describe("stageLabel: short forms on a narrow ticket", () => {
  const p3 = (n: number) => ({ n, total: 3 });
  const cases: Array<[Parameters<typeof stageLabel>[0], Parameters<typeof stageLabel>[1], number]> = [
    ["signing", "onboard", 1], ["signing", "deposit", 2], ["signing", "trade", 3], ["signing", null, 1],
    ["sending", "onboard", 1], ["sending", "deposit", 2], ["sending", "trade", 3],
    ["building", null, 1], ["confirming", null, 1], ["done", null, 1], ["error", null, 1], ["idle", null, 1],
  ];
  it("positive control: the long forms are unchanged", () => {
    expect(stageLabel("signing", "onboard", p3(1))).toBe("Approve account setup · 1 of 3…");
    expect(stageLabel("signing", "deposit", p3(2))).toBe("Approve USDC deposit · 2 of 3…");
    expect(stageLabel("sending", "onboard", p3(1))).toBe("Creating your Phoenix account…");
    expect(stageLabel("sending", "trade", p3(3))).toBe("Placing order on Phoenix…");
  });
  it("the short forms keep the step and its count", () => {
    expect(stageLabel("signing", "onboard", p3(1), true)).toBe("Approve setup · 1/3…");
    expect(stageLabel("signing", "deposit", p3(2), true)).toBe("Approve deposit · 2/3…");
    expect(stageLabel("signing", "trade", p3(3), true)).toBe("Approve order · 3/3…");
    expect(stageLabel("signing", "trade", { n: 1, total: 1 }, true)).toBe("Approve order…");
    expect(stageLabel("sending", "onboard", p3(1), true)).toBe("Creating account…");
    expect(stageLabel("sending", "deposit", p3(2), true)).toBe("Depositing margin…");
    expect(stageLabel("sending", "trade", p3(3), true)).toBe("Placing order…");
  });
  it("every short form is at most 22 characters (the widest, 22, measured 276 px in the real button at 360; the ticket is 282)", () => {
    for (const [st, step, n] of cases) expect(stageLabel(st, step, p3(n), true).length).toBeLessThanOrEqual(22);
  });
});
