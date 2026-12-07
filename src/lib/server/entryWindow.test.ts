// The live-mark entry window (r20 core20 polish). A call's entry is Phoenix's live mark only when that
// mark's update slot is within LIVE_ENTRY_MAX_SLOTS (25, about 10 s) of the call's own slot AND it is
// read before the call's stamp minute closes; otherwise it is the close of the stamp minute's
// one-minute candle. Before, any reading up to 90 s after block time counted, so a confirm posted by
// hand could pick its entry moment inside that window, and could even watch the first scored candle
// (scoring starts at the minute after the stamp) touch the target before locking a lower entry.
//
// Against mocked chain + Phoenix, on an in-memory PGlite, like integrity.test.ts. The clock is pinned
// per test (Date only; timers stay real), so a call's place in its minute is chosen, not left to when
// the suite happens to run.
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
    getCachedMarks: vi.fn(async () => new Map([["SOL", 100]])),
  };
});

const { confirmCall, liveEntryCounts, LIVE_ENTRY_MAX_SLOTS } = await import("./receipts");
const { refreshOpenCalls } = await import("./settle");
const { encodeCallMemo } = await import("./memo");
const { callerStats } = await import("./score");
const { closeDb, getDb } = await import("./db");
const { _truncateAll, getCall, toCallView, callsByCaller } = await import("./store");

/** A whole minute ten minutes before the real clock: the stamp minute of every call here. */
const M = Math.floor(Date.now() / MIN) * MIN - 10 * MIN;
const at = (ms: number) => vi.setSystemTime(ms);

let n = 0;
const nextSig = () => `W${++n}`.padEnd(88, "A");
const walletOf = (tag: string) => `${tag}${++n}`.padEnd(44, "1");

/** A signed call landing at `blockMs` (whole seconds, as Solana reports block time) in slot 400. */
function chainTx(sig: string, payer: string, lv: { dir: Dir; tp: number | null; sl: number | null }, blockMs: number) {
  const memo = encodeCallMemo({ market: "SOL", dir: lv.dir, tp: lv.tp, sl: lv.sl, horizonSecs: 86400, note: null });
  const tx: ParsedTx = {
    slot: 400,
    blockTime: Math.floor(blockMs / 1000),
    err: null,
    feePayer: payer,
    signers: [payer],
    programs: ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    memos: [{ text: memo, signers: [payer] }],
    ixs: [],
    logs: [],
  };
  txs.set(sig, tx);
  return tx;
}

async function record(wallet: string) {
  const rows = await callsByCaller(wallet, false);
  return callerStats(wallet, rows.map((r) => toCallView(r)));
}

describe("the live-mark entry window", () => {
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

  it("the rule: within 25 slots of the call, read before its stamp minute closes", () => {
    expect(LIVE_ENTRY_MAX_SLOTS).toBe(25);
    const block = M + 20_000;
    expect(liveEntryCounts(400, 400, block, block + 1_000)).toBe(true);
    expect(liveEntryCounts(400, 425, block, block + 9_000)).toBe(true);
    expect(liveEntryCounts(400, 426, block, block + 9_000)).toBe(false); // 26 slots on
    expect(liveEntryCounts(400, 399, block, block + 1_000)).toBe(false); // older than the call
    expect(liveEntryCounts(400, 405, M + 58_000, M + MIN - 1)).toBe(true); // last instant of the minute
    expect(liveEntryCounts(400, 405, M + 58_000, M + MIN)).toBe(false); // the scored minute has begun
  });

  it("control: a mark 10 slots after the call, read 5 s in, mid-minute, is the entry", async () => {
    at(M + 25_000);
    const sig = nextSig();
    chainTx(sig, walletOf("C"), { dir: "long", tp: 110, sl: 95 }, M + 20_000);
    mark = { price: 100.3, slot: 410 };
    expect(await confirmCall(sig)).toMatchObject({ status: "open", entry: 100.3, entrySlot: 410 });
    expect((await getCall(sig.slice(0, 12)))!.entrySource).toBe("mark");
  });

  it("a hand-posted confirm cannot choose its entry inside the old 90 s: a mark 26+ slots on is not the entry", async () => {
    // Block at :20, confirm posted by hand at :55, the mark 85 slots on (and 3 % higher): before r20
    // that reading was the entry. Now the call waits for its stamp minute's close.
    at(M + 55_000);
    const sig = nextSig();
    chainTx(sig, walletOf("H"), { dir: "long", tp: 110, sl: 95 }, M + 20_000);
    mark = { price: 103, slot: 485 };
    expect(await confirmCall(sig)).toMatchObject({ status: "pending", entry: null });
    at(M + MIN + 6_000);
    bars = [{ t: M, o: 100, h: 100.4, l: 99.8, c: 100.2 }];
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!).toMatchObject({ status: "open", entry: 100.2, entrySlot: null, entrySource: "bar" });
  });

  it("the WIN farm: a confirm held until the first scored candle touched the target cannot lock the lower mark after it", async () => {
    // A long signed at 13:50 (block :50), target 101, stop 95. The stamp minute closes at 101.05,
    // already past the target. The next minute (the first one scored) runs to 101.20, then the mark
    // falls back to 99.70 by :30. Before r20 a confirm posted at 1:30 (40 s after block, inside 90 s)
    // locked 99.70 as the entry, and that candle's touch then settled it 'target' at +1.30 %: a WIN
    // chosen after the fact. Now the entry is the stamp minute's close, 101.05, at or past the target:
    // flat at 0 %, a settled non-win.
    const wallet = walletOf("F");
    const sig = nextSig();
    chainTx(sig, wallet, { dir: "long", tp: 101, sl: 95 }, M + 50_000);
    bars = [
      { t: M, o: 100, h: 101.06, l: 99.9, c: 101.05 },
      { t: M + MIN, o: 101.05, h: 101.2, l: 99.6, c: 99.7 },
    ];
    at(M + MIN + 30_000);
    mark = { price: 99.7, slot: 500 };
    const v = await confirmCall(sig);
    expect({ status: v.status, entry: v.entry, returnPct: v.returnPct }).toEqual({ status: "closed", entry: 101.05, returnPct: 0 });
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!).toMatchObject({ status: "closed", entry: 101.05, exitPrice: 101.05, returnPct: 0 });
    expect(await record(wallet)).toMatchObject({ settled: 1, wins: 0, winRate: 0 });
  });

  it("a mark read after the stamp minute closed is not the entry, even 5 slots on: the minute's close is", async () => {
    // Block at :58, the confirm lands at 1:02 with a mark only 5 slots on, but the first scored
    // minute has already begun. The entry waits for the stamp minute's close.
    at(M + MIN + 2_000);
    const sig = nextSig();
    chainTx(sig, walletOf("E"), { dir: "short", tp: 90, sl: 105 }, M + 58_000);
    mark = { price: 99.1, slot: 405 };
    expect(await confirmCall(sig)).toMatchObject({ status: "pending", entry: null });
    at(M + MIN + 7_000);
    bars = [{ t: M, o: 100, h: 100.1, l: 99.7, c: 99.9 }];
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!).toMatchObject({ status: "open", entry: 99.9, entrySource: "bar" });
  });

  it("a confirm posted late (after the window) with the minute closed takes the minute's close at once", async () => {
    at(M + 50_000 + 40_000);
    const sig = nextSig();
    chainTx(sig, walletOf("L"), { dir: "long", tp: 110, sl: 95 }, M + 50_000);
    bars = [{ t: M, o: 100, h: 100.3, l: 99.9, c: 100.1 }];
    mark = { price: 104, slot: 470 };
    expect(await confirmCall(sig)).toMatchObject({ status: "open", entry: 100.1, entrySlot: null });
  });
});
