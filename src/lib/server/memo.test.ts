import { describe, expect, it } from "vitest";
import { checkLevels, cleanNote, encodeCallMemo, encodeTakeMemo, horizonKeyOf, parseMemo, rcptMemosFromSignatureField } from "./memo";

describe("RCPT1 memo", () => {
  it("round-trips a call and omits empty fields", () => {
    const text = encodeCallMemo({ market: "SOL", dir: "long", tp: 180.123456789, sl: null, horizonSecs: 86400, note: "  breakout\nretest  " });
    expect(text).toBe('RCPT1 {"m":"SOL","d":"long","tp":180.12346,"h":86400,"n":"breakout retest"}');
    expect(parseMemo(text)).toEqual({ kind: "call", market: "SOL", dir: "long", tp: 180.12346, sl: null, horizonSecs: 86400, note: "breakout retest" });
  });

  it("round-trips a take", () => {
    expect(parseMemo(encodeTakeMemo("5h3Kx9aQ2mPz"))).toEqual({ kind: "take", callId: "5h3Kx9aQ2mPz" });
  });

  it("rejects malformed memos", () => {
    expect(parseMemo("hello")).toBeNull();
    expect(parseMemo("RCPT1 {not json")).toBeNull();
    expect(parseMemo('RCPT1 {"m":"SOL","d":"up","h":86400}')).toBeNull();
    expect(parseMemo('RCPT1 {"m":"SOL","d":"long","h":123}')).toBeNull(); // horizon not allowed
    expect(parseMemo('RCPT1 {"m":"SOL","d":"long","h":14400,"x":1}')).toBeNull(); // unknown key
    expect(parseMemo('RCPT1 {"m":"SOL","d":"long","h":14400,"tp":-1}')).toBeNull();
    expect(parseMemo('RCPT1 {"take":"0OIl"}')).toBeNull();
  });

  it("splits the getSignaturesForAddress memo field by byte length", () => {
    const a = encodeCallMemo({ market: "BTC", dir: "short", tp: 90000, sl: 101000, horizonSecs: 14400, note: "naïve; [risky] — 🚀" });
    const field = `[12] hello; world; [${new TextEncoder().encode(a).length}] ${a}`;
    expect(rcptMemosFromSignatureField(field)).toEqual([a]);
    expect(parseMemo(rcptMemosFromSignatureField(field)[0])).toMatchObject({ market: "BTC", note: "naïve; [risky] — 🚀" });
    expect(rcptMemosFromSignatureField(null)).toEqual([]);
  });

  it("cleans notes and maps horizons", () => {
    expect(cleanNote("   ")).toBeNull();
    expect(cleanNote("x".repeat(200))!.length).toBe(140);
    expect(horizonKeyOf(86400)).toBe("24h");
    expect(horizonKeyOf(5)).toBeNull();
  });
});

describe("checkLevels", () => {
  it("requires TP/SL on the correct side of the mark", () => {
    expect(checkLevels("long", 100, 110, 95).ok).toBe(true);
    expect(checkLevels("long", 100, 99, 95).ok).toBe(false);
    expect(checkLevels("long", 100, 110, 101).ok).toBe(false);
    expect(checkLevels("short", 100, 90, 105).ok).toBe(true);
    expect(checkLevels("short", 100, 101, 105).ok).toBe(false);
    expect(checkLevels("short", 100, null, 99).ok).toBe(false);
    expect(checkLevels("long", 100, null, null).ok).toBe(true);
  });
  it("rejects micro-targets that would farm win rate", () => {
    expect(checkLevels("long", 100, 100.1, null).ok).toBe(false);
    expect(checkLevels("long", 100, 100.3, null).ok).toBe(true);
  });
  it("rejects a level more than 20x OR less than 1/20 of the mark, on both sides (r20: two-sided)", () => {
    // more than 20x: a long's target, a short's stop
    expect(checkLevels("long", 100, 2001, null).ok).toBe(false);
    expect(checkLevels("short", 100, null, 2001).ok).toBe(false);
    // less than 1/20: a short's target, a long's stop (passed before r20: only `> mark * 20` was checked)
    expect(checkLevels("short", 100, 1, null)).toEqual({ ok: false, error: "Take-profit is unrealistically far from the mark" });
    expect(checkLevels("short", 100, 4.99, null).ok).toBe(false);
    expect(checkLevels("long", 100, null, 1)).toEqual({ ok: false, error: "Stop-loss is unrealistically far from the mark" });
    // the bounds themselves are inside
    expect(checkLevels("short", 100, 5, 2000).ok).toBe(true);
    expect(checkLevels("long", 100, 2000, 5).ok).toBe(true);
  });
});
