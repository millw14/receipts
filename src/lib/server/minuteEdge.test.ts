// A call whose block time falls exactly on a minute (r20 core20 polish, round 2). Solana reports
// block time in whole seconds, so about one call in sixty lands on :00. Scoring used to start at
// the first candle that opens at or after the block time: for such a call that is the stamp
// minute's own candle, the one whose close is the bar-path entry and inside which the live mark is
// read. So the candle that prices the entry was also scored, and its wick, from BEFORE the entry
// was locked, could settle the call: a long whose target was already crossed when it landed
// settled 'target', a WIN, on either entry path (checker probes P1a, P1b). Scoring now starts at
// the minute after the stamp minute for every call (score.ts `firstScoredMs`), as it always did
// for a call landing mid-minute.
//
// Against mocked chain + Phoenix, on an in-memory PGlite, like integrity.test.ts and
// entryWindow.test.ts. The clock is pinned per test (Date only; timers stay real).
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bar, Dir } from "@/lib/types";
import type { ParsedTx } from "./solana";

const PGLITE_HOOK_MS = 60_000;
const MIN = 60_000;

const txs = new Map<string, ParsedTx>();
let mark = { price: 100, slot: 410 };
let bars: Bar[] = [];

vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return {
    ...real,
    getParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    waitForParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    getSignaturesForAddress: vi.fn(async () => []),
    getAccounts: vi.fn(async (a: string[]) => a.map(() => null)),
  };
});
vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getMarketConfig: vi.fn(async (s: string) => (s.toUpperCase() === "SOL" ? { symbol: "SOL", marketStatus: "active" } : null)),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", ...mark })),
    getMarkBars: vi.fn(async (_s: string, from: number, to: number) => bars.filter((b) => b.t >= from && b.t < to)),
    getCachedMarks: vi.fn(async () => new Map([["SOL", 100.3]])),
  };
});

const { confirmCall } = await import("./receipts");
const { refreshOpenCalls } = await import("./settle");
const { encodeCallMemo } = await import("./memo");
const { callerStats } = await import("./score");
const { closeDb, getDb } = await import("./db");
const { _truncateAll, getCall, toCallView, callsByCaller } = await import("./store");

/** A whole minute ten minutes before the real clock: the stamp minute of every call here. */
const M = Math.floor(Date.now() / MIN) * MIN - 10 * MIN;
const at = (ms: number) => vi.setSystemTime(ms);

let n = 0;
const nextSig = () => `E${++n}`.padEnd(88, "D");
const walletOf = (tag: string) => `${tag}${++n}`.padEnd(44, "1");

/** A long, target 100.7, stop 95: signed at `blockMs` (whole seconds) in slot 400. */
const LV = { dir: "long" as Dir, tp: 100.7, sl: 95 };
function chainTx(sig: string, payer: string, blockMs: number) {
  const memo = encodeCallMemo({ market: "SOL", dir: LV.dir, tp: LV.tp, sl: LV.sl, horizonSecs: 86400, note: null });
  txs.set(sig, {
    slot: 400,
    blockTime: Math.floor(blockMs / 1000),
    err: null,
    feePayer: payer,
    signers: [payer],
    programs: ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    memos: [{ text: memo, signers: [payer] }],
    ixs: [],
    logs: [],
  });
}

/**
 * The stamp minute: it opens at 101, already past the long's 100.7 target, and closes at 100.3,
 * 0.4 % under it (inside the level rules, so the call is not flat). The next minute stays inside
 * the levels.
 */
const STAMP: Bar = { t: M, o: 101, h: 101, l: 100.2, c: 100.3 };
const NEXT: Bar = { t: M + MIN, o: 100.3, h: 100.5, l: 100.1, c: 100.4 };

async function record(wallet: string) {
  const rows = await callsByCaller(wallet, false);
  return callerStats(wallet, rows.map((r) => toCallView(r)));
}

describe("a call stamped exactly on a minute", () => {
  beforeEach(async () => {
    await getDb();
    await _truncateAll();
    txs.clear();
    mark = { price: 100, slot: 410 };
    bars = [];
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  }, PGLITE_HOOK_MS);
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(() => closeDb());

  it("P1a, bar path: the stamp candle prices the entry and is never scored, so its wick is no WIN", async () => {
    // Confirmed an hour late: the entry is the stamp minute's close, 100.3.
    at(M + 60 * MIN);
    const wallet = walletOf("A");
    const sig = nextSig();
    chainTx(sig, wallet, M);
    bars = [STAMP, NEXT];
    expect(await confirmCall(sig)).toMatchObject({ status: "open", entry: 100.3, entrySlot: null });
    await refreshOpenCalls({ force: true });
    const r = (await getCall(sig.slice(0, 12)))!;
    expect({ status: r.status, entry: r.entry, returnPct: r.returnPct }).toEqual({ status: "open", entry: 100.3, returnPct: null });
    expect(await record(wallet)).toMatchObject({ calls: 1, settled: 0, wins: 0 });
  });

  it("P1b, live path: a mark read 6 s into the stamp minute is the entry, and that minute's candle is not scored", async () => {
    at(M + 6_000);
    const wallet = walletOf("B");
    const sig = nextSig();
    chainTx(sig, wallet, M);
    mark = { price: 100.3, slot: 412 };
    expect(await confirmCall(sig)).toMatchObject({ status: "open", entry: 100.3, entrySlot: 412 });
    at(M + 2 * MIN + 10_000); // the stamp candle and the next have closed
    bars = [STAMP, NEXT];
    await refreshOpenCalls({ force: true });
    const r = (await getCall(sig.slice(0, 12)))!;
    expect({ status: r.status, entry: r.entry }).toEqual({ status: "open", entry: 100.3 });
    expect(await record(wallet)).toMatchObject({ calls: 1, settled: 0, wins: 0 });
  });

  it("control: the same call 1 s after the minute was already never scored on the stamp candle", async () => {
    at(M + 60 * MIN);
    const sig = nextSig();
    chainTx(sig, walletOf("C"), M + 1_000);
    bars = [STAMP, NEXT];
    await confirmCall(sig);
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!).toMatchObject({ status: "open", entry: 100.3 });
  });

  it("control: a touch in the first minute after the stamp still settles a call stamped on the minute", async () => {
    at(M + 60 * MIN);
    const wallet = walletOf("D");
    const sig = nextSig();
    chainTx(sig, wallet, M);
    bars = [STAMP, { ...NEXT, h: 100.8 }];
    await confirmCall(sig);
    await refreshOpenCalls({ force: true });
    const r = (await getCall(sig.slice(0, 12)))!;
    expect({ status: r.status, exitPrice: r.exitPrice, exitAt: r.exitAt?.getTime() }).toEqual({ status: "target", exitPrice: 100.7, exitAt: M + MIN });
    expect(await record(wallet)).toMatchObject({ settled: 1, wins: 1 });
  });

  it("the scan mark never counts the stamp candle as scanned", async () => {
    // Only the stamp candle exists, long final: nothing has been scored, so nothing is marked scanned.
    at(M + 60 * MIN);
    const sig = nextSig();
    chainTx(sig, walletOf("S"), M);
    bars = [{ ...STAMP, o: 100.3, h: 100.4 }];
    await confirmCall(sig);
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!.scannedUntil).toBeNull();
  });
});
