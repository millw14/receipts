// confirm → index → verify, against mocked chain + Phoenix (PGlite in memory).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedTx, SignatureInfo } from "./solana";

// PGlite boots (WASM + migrations) in the first hook: under a loaded machine (load average 26, four
// PGlite files in parallel) that took over vitest's default 10 s hook budget and failed the file's
// first test with a HookTimeoutError (r18 appF polish, scr/out/appF/p1/vitest-full-1.txt).
const PGLITE_HOOK_MS = 60_000;

const W = "CaLLer1111111111111111111111111111111111111";
const EVIL = "Evi11111111111111111111111111111111111111111";
const txs = new Map<string, ParsedTx>();
const sigInfos: SignatureInfo[] = [];
let mark = { price: 100, slot: 410 };

vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return {
    ...real,
    getParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    waitForParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    getSignaturesForAddress: vi.fn(async () => sigInfos.splice(0)),
    getAccounts: vi.fn(async (a: string[]) => a.map(() => null)),
  };
});
vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getMarketConfig: vi.fn(async (s: string) => (s.toUpperCase() === "SOL" ? { symbol: "SOL", marketStatus: "active" } : null)),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", ...mark })),
    getMarkBars: vi.fn(async () => []),
    getCachedMarks: vi.fn(async () => new Map([["SOL", 101]])),
  };
});

const { confirmCall, verifyWallet } = await import("./receipts");
const { encodeCallMemo } = await import("./memo");
const { closeDb, getDb } = await import("./db");
const { _truncateAll, getCall } = await import("./store");

const sigOf = (n: number) => `${n}`.repeat(1).padStart(1, "x") + "A".repeat(87 - String(n).length) + String(n);
function chainTx(sig: string, o: { payer?: string; memo?: string; slot?: number; ageSec?: number; err?: unknown } = {}) {
  const payer = o.payer ?? W;
  const memo = o.memo ?? encodeCallMemo({ market: "SOL", dir: "long", tp: 110, sl: 95, horizonSecs: 86400, note: "hi" });
  const tx: ParsedTx = {
    slot: o.slot ?? 400,
    blockTime: Math.floor(Date.now() / 1000) - (o.ageSec ?? 5),
    err: o.err ?? null,
    feePayer: payer,
    signers: [payer],
    programs: ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    memos: [{ text: memo, signers: [payer] }],
    ixs: [],
    logs: [],
  };
  txs.set(sig, tx);
  sigInfos.push({ signature: sig, slot: tx.slot, err: tx.err, memo: `[${new TextEncoder().encode(memo).length}] ${memo}`, blockTime: tx.blockTime });
  return tx;
}

describe("confirm + verify", () => {
  beforeEach(async () => {
    await getDb();
    await _truncateAll();
    txs.clear();
    sigInfos.length = 0;
    mark = { price: 100, slot: 410 };
    // The clock is pinned to 30 s into a minute (Date only; timers stay real): a live mark counts only
    // when read before the call's stamp minute closes (receipts.liveEntryCounts), and these calls land
    // 5 s before "now", so a suite that happened to run in a minute's first seconds would flake.
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(Math.floor(Date.now() / 60_000) * 60_000 - 60_000 + 30_000);
  }, PGLITE_HOOK_MS);
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(() => closeDb());

  it("indexes a fresh receipt at the live mark (slot ≥ tx slot), idempotently", async () => {
    const sig = sigOf(1);
    chainTx(sig);
    const v = await confirmCall(sig);
    expect(v).toMatchObject({ id: sig.slice(0, 12), caller: W, market: "SOL", dir: "long", entry: 100, entrySlot: 410, tp: 110, sl: 95, status: "open", note: "hi" });
    expect(v.markPrice).toBe(101);
    expect(v.returnPct).toBe(1);
    expect(Date.parse(v.expiresAt) - Date.parse(v.createdAt)).toBe(86400_000);
    expect((await confirmCall(sig)).id).toBe(v.id);
  });

  it("voids a receipt priced beyond its own stop", async () => {
    const sig = sigOf(2);
    mark = { price: 94, slot: 410 };
    chainTx(sig);
    expect(await confirmCall(sig)).toMatchObject({ status: "closed", returnPct: 0, entry: 94 });
  });

  it("leaves late receipts pending when no bar is available, and rejects bad txs", async () => {
    const late = sigOf(3);
    chainTx(late, { ageSec: 3600 });
    expect((await confirmCall(late)).status).toBe("pending");
    expect((await getCall(late.slice(0, 12)))!.entry).toBeNull();

    const failed = sigOf(4);
    chainTx(failed, { err: { InstructionError: [0, "Custom"] } });
    await expect(confirmCall(failed)).rejects.toThrow(/failed on-chain/);
    const noMemo = sigOf(5);
    chainTx(noMemo, { memo: "gm" });
    await expect(confirmCall(noMemo)).rejects.toThrow(/No RCPT1 call memo/);
    await expect(confirmCall(sigOf(6))).rejects.toThrow(/not found yet/);
  });

  it("verify rebuilds from chain, ignores spoofed memos and reports gaps", async () => {
    const a = sigOf(7);
    const b = sigOf(8);
    chainTx(a, { slot: 410 });
    await confirmCall(a);
    sigInfos.length = 0;
    chainTx(a, { slot: 410 });
    chainTx(b, { slot: 420 }); // on-chain, never confirmed through the API
    chainTx(sigOf(9), { slot: 430, payer: EVIL }); // someone else's tx mentioning the wallet
    const v = await verifyWallet(W);
    expect(v).toMatchObject({ onChain: 2, indexed: 1, match: false, missing: [b], extra: [], mismatched: [], complete: true });
    expect(v.calls.map((c) => c.sig)).toEqual([b, a]);
  });
});
