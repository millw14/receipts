/**
 * A call that closed FLAT at 0 % the moment its entry locked reads FLAT on every surface, never
 * EXPIRED, never a win and never red (r21 app21; ERRATA 2026-12-07 15:19 and 16:31). And an exact
 * zero return prints `0.00%`, unsigned, wherever a return prints.
 *
 * A flat call is `status: closed` with `exit_at = created_at` and `exit = entry` (lib/flat.ts). The
 * positive control throughout is the same call closed at its EXPIRY (exit_at = expires_at): it must
 * still read EXPIRED, so a check that passed for any closed call would fail here.
 *
 * Rendered to static markup in node (no DOM): the server snapshot of every client store.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CallView, CallerStats } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/c/x",
}));
vi.mock("@/components/chrome/DemoPill", () => ({ useDemoOn: () => false }));
vi.mock("@solana/wallet-adapter-react", () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock("@/components/wallet/WalletModal", () => ({ useWalletModal: () => ({ open: () => {} }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => () => {} }));
vi.mock("@/lib/client/tx", () => ({ useSignAndSend: () => async () => [], humanError: (e: unknown) => String(e) }));

const { VerifyPanel, UNCHECKED_STATE } = await import("./VerifyPanel");
const { statusWord, shareText, CallScreen } = await import("./CallScreen");
const { Receipt } = await import("@/components/receipt/Receipt");
const { stampFor } = await import("@/components/receipt/Stamp");
const { fromCall } = await import("@/components/receipt/model");
const { ReturnsChart } = await import("@/components/caller/ReturnsChart");
const { Statement, statementRowLabel, statusCode } = await import("@/components/caller/Statement");
const { stampOf, ReceiptCard } = await import("@/components/og/ReceiptCard");
const { FLAT_NOTE, FLAT_NOTE_MARKET, FLAT_STREAK_SUB, FLAT_STREAK_AFTER } = await import("@/lib/flat");
const { CallChart } = await import("./CallChart");
const { streakSub } = await import("@/components/caller/CallerScreen");

const T0 = Date.UTC(2026, 11, 7, 14, 24, 23);
const NOW = T0 + 26 * 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

/** A 24H long whose target (61.200) was already under its locked 61.380 entry: closed flat. */
function call(o: Partial<CallView> = {}): CallView {
  return {
    id: "Q7xvT9aZb3cK",
    sig: "4Zf3qN8rTyW2mVbK9sX1cL7pDe5aHj6uGkRt3Nc8VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm",
    caller: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
    market: "SOL",
    dir: "long",
    tp: 61.2,
    sl: 59.5,
    horizonSecs: 86_400,
    note: null,
    slot: 389_500_123,
    createdAt: iso(T0),
    expiresAt: iso(T0 + 86_400_000),
    entry: 61.38,
    entrySlot: 389_500_125,
    status: "closed",
    exitPrice: 61.38,
    exitAt: iso(T0),
    returnPct: 0,
    markPrice: null,
    takes: 0,
    takersVolumeUsd: 0,
    ...o,
  } as CallView;
}
/** The control: the same call, closed at its expiry. */
const expired = (o: Partial<CallView> = {}) => call({ tp: 64, exitAt: iso(T0 + 86_400_000), exitPrice: 61.5, returnPct: 0.1955, ...o });

const unescape = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => unescape(renderToStaticMarkup(el));
/** The page's words, tags dropped: what a reader (eye or screen reader) gets. */
const text = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("the receipt (/c, /app tape, /u cards)", () => {
  it("stamps FLAT · closed at entry in the void ink; the expiry control still stamps Expired", () => {
    expect(stampFor(fromCall(call()))).toEqual({ text: "Flat", sub: "closed at entry", tone: "black" });
    expect(stampFor(fromCall(expired()))).toEqual({ text: "Expired", sub: "closed +0.20%", tone: "black" });
    // a zero-return expiry prints its zero unsigned, never ±0.00%
    expect(stampFor(fromCall(expired({ returnPct: 0 })))?.sub).toBe("closed 0.00%");
  });

  it("the full slip says Flat and closed at entry, and RETURN prints 0.00% with no sign", () => {
    const t = text(html(createElement(Receipt, { data: fromCall(call()) })));
    expect(t).toMatch(/Flat/);
    expect(t).toMatch(/closed at entry/);
    expect(t).not.toMatch(/Expired/i);
    expect(t).not.toMatch(/[+±]0\.00/);
    expect(text(html(createElement(Receipt, { data: fromCall(expired()) })))).toMatch(/Expired/);
  });

  it("the compact card (the tape) reads FLAT AT ENTRY, the control EXPIRED", () => {
    const flat = text(html(createElement(Receipt, { data: fromCall(call()), variant: "compact" })));
    expect(flat).toMatch(/FLAT AT ENTRY/);
    expect(flat).not.toMatch(/EXPIRED/);
    expect(text(html(createElement(Receipt, { data: fromCall(expired()), variant: "compact" })))).toMatch(/EXPIRED/);
  });

  it("TIME LEFT prints from the server's clock before the first tick (serverNow); without it, the …", () => {
    const open = call({ status: "open", exitAt: null, exitPrice: null, returnPct: 1.2, markPrice: 62.1 });
    const withClock = text(html(createElement(Receipt, { data: fromCall(open), serverNow: NOW })));
    expect(withClock).toMatch(/Time left\s+23H 34M/i);
    const without = text(html(createElement(Receipt, { data: fromCall(open) })));
    expect(without).toMatch(/Time left\s+…/i);
    // past its horizon, the server's clock prints SETTLING from the first paint
    expect(text(html(createElement(Receipt, { data: fromCall(open), serverNow: T0 + 2 * 86_400_000 })))).toMatch(/SETTLING/);
  });
});

describe("/c: status, figures, note, share text", () => {
  it("statusWord is Flat; the control Expired", () => {
    expect(statusWord(call(), null)).toBe("Flat");
    expect(statusWord(expired(), null)).toBe("Expired");
  });

  it("the share text says closed flat at entry, 0.00%, and never expiry", () => {
    const s = shareText(call());
    expect(s).toBe("Called LONG $SOL at 61.380: closed flat at entry, 0.00%. The receipt:");
    expect(s).not.toMatch(/expiry|[+±]0/);
    expect(shareText(expired())).toMatch(/closed at expiry, \+0\.20%/);
  });

  it("the figures row: FLAT in the status cell, closed at entry under the exit, 0.00%, and the one-line note", () => {
    const caller: CallerStats = {
      wallet: call().caller, calls: 1, settled: 1, wins: 0, winRate: 0, avgReturnPct: 0, totalReturnPct: 0,
      bestReturnPct: 0, worstReturnPct: 0, streak: -1, takes: 0, followersVolumeUsd: 0, builderRegistered: false,
    };
    const detail = { call: call(), caller, takes: [], bars: [], timeframe: "1m" as const };
    const t = text(html(createElement(CallScreen, { id: call().id, initial: detail, serverNow: NOW })));
    expect(t).toContain(FLAT_NOTE);
    expect(t).toMatch(/Status\s+Flat/);
    expect(t).toMatch(/Exit\s+61\.380[\d\s]*closed at entry/);
    expect(t).toMatch(/Closed flat at entry/);
    expect(t).not.toMatch(/Expired|at expiry|[+±]0\.00/);
    const control = text(html(createElement(CallScreen, { id: call().id, initial: { ...detail, call: expired() }, serverNow: NOW })));
    expect(control).not.toContain(FLAT_NOTE);
    expect(control).toMatch(/Status\s+Expired/);
  });

  it("a flat whose levels pass (the market was not trading) says so, and agrees with Verify on the same page", () => {
    const caller = { wallet: call().caller, calls: 1, settled: 1, wins: 0, winRate: 0, avgReturnPct: 0, totalReturnPct: 0,
      bestReturnPct: 0, worstReturnPct: 0, streak: 0, takes: 0, followersVolumeUsd: 0, builderRegistered: false } as CallerStats;
    const mkt = call({ tp: 64 });
    const t = text(html(createElement(CallScreen, { id: mkt.id, initial: { call: mkt, caller, takes: [], bars: [], timeframe: "1m" as const }, serverNow: NOW })));
    expect(t).toContain(FLAT_NOTE_MARKET);
    expect(t).not.toContain(FLAT_NOTE);
    expect(t).not.toMatch(/crossed or out of bounds/);
    // the page's Verify says the same thing: the levels pass, the market's word is not re-readable
    expect(t).toMatch(/Its levels pass the entry rules/);
    // the server's distance, when the route passes it, decides which note: 61.6 is 0.36 % from 61.38
    const near = call({ tp: 61.6 });
    const withRule = (minLevelPct?: number) =>
      text(html(createElement(CallScreen, { id: near.id, initial: { call: near, caller, takes: [], bars: [], timeframe: "1m" as const }, serverNow: NOW, minLevelPct })));
    expect(withRule()).toContain(FLAT_NOTE_MARKET);
    expect(withRule(0.5)).toContain(FLAT_NOTE);
    expect(withRule(0.5)).toMatch(/sat closer than 0\.5 % to/);
  });
});

describe("Verify's settle row", () => {
  const verify = (c: CallView) => text(html(createElement(VerifyPanel, { call: c, bars: [], now: NOW })));

  it("names the level and the rule it broke, passes on the receipt's own numbers, and never claims expiry", () => {
    const t = verify(call());
    expect(t).toMatch(/Closed flat at entry passes/);
    expect(t).toMatch(/Its target at 61\.200( 61\.200)? was already at or past the 61\.380( 61\.380)? entry when the call landed/);
    expect(t).toMatch(/flat at 0 %, a settled non-win\. Later candles don’t score it\./);
    expect(t).not.toMatch(/expiry|Neither exit was touched/);
  });

  it("a level under 0.25 % away, or more than 20x away, is named too", () => {
    expect(verify(call({ tp: 61.45 }))).toMatch(/Its target at 61\.450( 61\.450)? sat closer than 0\.25 % to the 61\.380( 61\.380)? entry/);
    expect(verify(call({ tp: 64, sl: 2 }))).toMatch(/Its stop at 2\.0+( 2\.0+)? sat more than 20x from the 61\.380( 61\.380)? entry/);
  });

  it("levels that pass the rules (a market that was not trading) say the check can't be re-run here", () => {
    const t = verify(call({ tp: 64 }));
    expect(t).toMatch(new RegExp(`Closed flat at entry ${UNCHECKED_STATE}`));
    expect(t).toMatch(/Phoenix reported its market as not trading/);
    expect(t).not.toMatch(/Closed flat at entry passes/);
  });

  it("control: a call closed at expiry keeps its expiry row", () => {
    expect(verify(expired())).toMatch(/Closed at expiry/);
  });

  it("the date and its brackets never break apart (an orphaned '(' ended a line at 1440)", () => {
    const h = html(createElement(VerifyPanel, { call: call({ tp: 64 }), bars: [], now: NOW }));
    expect(h).toMatch(/<span class="whitespace-nowrap">\(<span[^]*?<\/span>\):<\/span>/);
    expect(h).not.toMatch(/\(\s*<span class="[^"]*whitespace-nowrap/);
  });
});

describe("the chart: no candle settled a flat close", () => {
  const bars = Array.from({ length: 30 }, (_, i) => {
    const o = 61.38 + Math.sin(i / 3) * 0.2;
    return { t: T0 - (T0 % 60_000) + i * 60_000, o, h: o + 0.1, l: o - 0.1, c: o + 0.03 };
  });
  const ring = /<path d="M[^"]*" fill="none" stroke="var\(--r-violet\)" stroke-width="1\.75"/;
  it("draws no ballpoint ring and no return beside one", () => {
    const h = html(createElement(CallChart, { call: call(), bars, now: NOW, timeframe: "1m" }));
    expect(h).not.toMatch(ring);
    // control: the same call closed at its expiry is ringed at its settling candle
    const c = expired({ exitAt: iso(T0 + 20 * 60_000) });
    expect(html(createElement(CallChart, { call: c, bars, now: NOW, timeframe: "1m" }))).toMatch(ring);
  });
  it("keys its x ticks by place, so a zero span (no bars yet) repeats no key", () => {
    const src = readFileSync(path.join(__dirname, "CallChart.tsx"), "utf8");
    expect(src).toContain("key={`gx${i}`}");
    expect(src).toContain("key={`x${i}`}");
    expect(src).not.toMatch(/key=\{`g?x\$\{t\}`\}/);
  });
});

describe("the slip's REWARD : RISK", () => {
  it("prints no ratio for a level past the entry, and says why", () => {
    const t = text(html(createElement(Receipt, { data: fromCall(call()) })));
    expect(t).toMatch(/Reward : risk\s+—\s*levels past entry/);
    expect(t).not.toMatch(/\d R\b/);
    // control: levels on their sides keep the ratio (64 - 61.38) / (61.38 - 59.5)
    expect(text(html(createElement(Receipt, { data: fromCall(expired()) })))).toMatch(/Reward : risk\s+1\.39( 1\.39)?\s*R/);
  });
});

describe("/u: the statement, the returns strip, the stat grid", () => {
  it("the statement line prints FLAT and 0.00%, and reads closed flat at entry", () => {
    expect(statusCode(call())).toBe("FLAT");
    expect(statusCode(expired())).toBe("EXP");
    expect(statementRowLabel(call())).toBe("7 December: SOL-PERP long, 0.00%, closed flat at entry");
    expect(statementRowLabel(expired())).toBe("7 December: SOL-PERP long, +0.20%, expired");
    const stats = { calls: 1, settled: 1, winRate: 0, totalReturnPct: 0, followersVolumeUsd: 0, demo: false } as unknown as CallerStats;
    const t = text(html(createElement(Statement, { wallet: call().caller, stats, calls: [call()] })));
    expect(t).toMatch(/FLAT/);
    expect(t).not.toMatch(/\bEXP\b|[+±]0\.00/);
  });

  it("the returns strip draws a flat call as an ink tick across the line, not a green bar", () => {
    const flat = html(createElement(ReturnsChart, { calls: [call()] }));
    expect(flat).toMatch(/<rect x="\d+(\.\d+)?" y="\d+(\.\d+)?" width="3" height="6" fill="var\(--r-ink\)"/);
    expect(flat).not.toMatch(/fill="var\(--r-long\)"/);
    // control: a win is green
    const win = html(createElement(ReturnsChart, { calls: [call({ status: "target", returnPct: 2, exitAt: iso(T0 + 3600_000) })] }));
    expect(win).toMatch(/fill="var\(--r-long\)"/);
  });

  it("AVG, TOTAL and BEST print an exact zero unsigned, and WORST without the ±", () => {
    const src = readFileSync(path.join(__dirname, "../caller/CallerScreen.tsx"), "utf8");
    for (const k of ["avgReturnPct", "totalReturnPct", "bestReturnPct"]) expect(src).toContain(`sign={retSign(st?.${k})}`);
    expect(src).toContain("worst ${fmtRet(st.worstReturnPct, 2)}");
    expect(src).not.toMatch(/sign="always"/);
  });

  it("STREAK: a newest flat close is a known 0 in ink, never the dashes (core20: flat ends a run)", () => {
    const st = (o: Partial<CallerStats & { streakEndsFlat: boolean }>) =>
      ({ calls: 3, settled: 3, streak: 0, ...o }) as CallerStats & { streakEndsFlat?: boolean };
    expect(streakSub(st({ streak: 0 }))).toBe(FLAT_STREAK_SUB);
    expect(FLAT_STREAK_SUB).toBe("newest closed flat at entry");
    expect(streakSub(st({ streak: 2, streakEndsFlat: true }))).toBe(FLAT_STREAK_AFTER);
    expect(streakSub(st({ streak: -1, streakEndsFlat: true }))).toBe("after a flat close");
    // controls: a run the opposite result ended, and a record with nothing settled
    expect(streakSub(st({ streak: 2 }))).toBe("most recent first");
    expect(streakSub(st({ settled: 0 }))).toBe("most recent first");
    expect(streakSub(null)).toBe("most recent first");
    const src = readFileSync(path.join(__dirname, "../caller/CallerScreen.tsx"), "utf8");
    // a run is green or red by its sign (core20: a flat is never in a run), the flat 0 is ink
    expect(src).toContain('tone={st.streak > 0 ? "long" : "short"}');
    expect(src).toMatch(/!blank && st && st\.settled > 0 \? \([^]*?<DotoNum value=\{0\} size=\{STAT_PX\} tone="ink"/);
    expect(src).not.toMatch(/streakTone/);
  });
});

describe("the share card (OG)", () => {
  it("stamps FLAT in the void ink, never EXPIRED; the control stamps EXPIRED", () => {
    expect(stampOf("closed", false, true)?.text).toBe("FLAT");
    expect(stampOf("closed", false, true)?.ink).toBe(stampOf("closed")?.ink);
    expect(stampOf("closed")?.text).toBe("EXPIRED");
    const card = (c: CallView) => html(createElement(ReceiptCard, { call: c, caller: null, host: "pullreceipts.trade" }));
    expect(card(call())).toMatch(/>FLAT</);
    expect(card(call())).not.toMatch(/EXPIRED/);
    expect(card(expired())).toMatch(/>EXPIRED</);
  });
});
