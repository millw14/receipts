// Every path a call takes into the index applies the same rules (ERRATA 2026-12-07 15:19, r20 core20):
//
//  1. A call indexed 'pending' (no fresh mark yet, its minute still open) and priced later goes through
//     the flat-at-0 rule BEFORE any scoring, in the same UPDATE that sets its entry: an entry already at
//     or past its own target or stop closes flat at 0 %, a non-win; never a 'target' at <= 0 %, never a
//     stop that gapped into a positive return and a WIN.
//  2. A signed call that fails buildCallTx's level guard (wrong side, closer than 0.25 %, more than 20x
//     or less than 1/20 of the reference) or whose market is not trading is STILL INDEXED (it is on
//     chain; Verify must not report it missing) but closes flat at 0 %, a non-win: through
//     /api/calls/confirm and through the repair path (POST /api/verify/:wallet).
//
// Against mocked chain + Phoenix, on an in-memory PGlite, like receipts.test.ts.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bar, CallView, Dir } from "@/lib/types";
import type { ParsedTx, SignatureInfo } from "./solana";

const PGLITE_HOOK_MS = 60_000;
const MIN = 60_000;

const txs = new Map<string, ParsedTx>();
const sigInfos = new Map<string, SignatureInfo[]>();
let mark = { price: 100, slot: 410 };
let status = "active";
let bars: Bar[] = [];

vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return {
    ...real,
    getParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    waitForParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    getSignaturesForAddress: vi.fn(async (wallet: string) => (sigInfos.get(wallet) ?? []).splice(0)),
    getAccounts: vi.fn(async (a: string[]) => a.map(() => null)),
  };
});
vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getMarketConfig: vi.fn(async (s: string) => (s.toUpperCase() === "SOL" ? { symbol: "SOL", marketStatus: status } : null)),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", ...mark })),
    getMarkBars: vi.fn(async (_s: string, from: number, to: number) => bars.filter((b) => b.t >= from && b.t < to)),
    getCachedMarks: vi.fn(async () => new Map([["SOL", 101]])),
  };
});

const { confirmCall, repairWallet, verifyWallet } = await import("./receipts");
const { refreshOpenCalls, freshCall } = await import("./settle");
const { encodeCallMemo } = await import("./memo");
const { callerStats } = await import("./score");
const { closeDb, getDb } = await import("./db");
const { _truncateAll, getCall, toCallView, callsByCaller, insertCall } = await import("./store");

let n = 0;
/** A fresh 88-char signature and a fresh 44-char wallet per call, so no cache is shared across tests. */
const nextSig = () => `S${++n}`.padEnd(88, "A");
const walletOf = (tag: string) => `${tag}${++n}`.padEnd(44, "1");

interface Lv {
  dir: Dir;
  tp: number | null;
  sl: number | null;
}
function chainTx(sig: string, payer: string, lv: Lv, o: { slot?: number; ageSec?: number } = {}) {
  const memo = encodeCallMemo({ market: "SOL", dir: lv.dir, tp: lv.tp, sl: lv.sl, horizonSecs: 86400, note: null });
  const tx: ParsedTx = {
    slot: o.slot ?? 400,
    blockTime: Math.floor(Date.now() / 1000) - (o.ageSec ?? 5),
    err: null,
    feePayer: payer,
    signers: [payer],
    programs: ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    memos: [{ text: memo, signers: [payer] }],
    ixs: [],
    logs: [],
  };
  txs.set(sig, tx);
  const list = sigInfos.get(payer) ?? [];
  list.push({ signature: sig, slot: tx.slot, err: null, memo: `[${new TextEncoder().encode(memo).length}] ${memo}`, blockTime: tx.blockTime });
  sigInfos.set(payer, list);
  return tx;
}

/** The caller's record as the board computes it (views.callerStats over the indexed rows). */
async function record(wallet: string) {
  const rows = await callsByCaller(wallet, false);
  return callerStats(wallet, rows.map((r) => toCallView(r)));
}

/** A settled non-win, flat at 0 %, priced at `entry`. */
async function expectFlat(id: string, entry: number) {
  const r = (await getCall(id))!;
  expect(r, `row ${id} is indexed`).not.toBeNull();
  expect({ status: r.status, returnPct: r.returnPct, entry: r.entry, exitPrice: r.exitPrice }).toEqual({ status: "closed", returnPct: 0, entry, exitPrice: entry });
  expect(r.settledAt).not.toBeNull();
  const s = await record(r.caller);
  expect({ settled: s.settled, wins: s.wins, winRate: s.winRate }).toEqual({ settled: 1, wins: 0, winRate: 0 });
}

describe("index integrity", () => {
  beforeEach(async () => {
    await getDb();
    await _truncateAll();
    txs.clear();
    sigInfos.clear();
    mark = { price: 100, slot: 410 };
    // The clock is pinned to 30 s into a minute (Date only; timers stay real): a live mark counts only
    // when read before the call's stamp minute closes (receipts.liveEntryCounts), and these calls land
    // 5 s before "now", so a suite that happened to run in a minute's first seconds would flake.
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(Math.floor(Date.now() / 60_000) * 60_000 - 60_000 + 30_000);
    status = "active";
    bars = [];
  }, PGLITE_HOOK_MS);
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(() => closeDb());

  // ------------------------------------------------------------------ 1. the pending path

  /**
   * Index a call 'pending' (an hour old, no bar for its minute yet), then hand the settle runner the
   * stamp minute's bar (close = `entry`) and the next minute's bar (`next`), and price it.
   */
  async function pendingThenPriced(
    lv: Lv,
    entry: number,
    next: Omit<Bar, "t"> | null,
    via: "runner" | "detail" = "runner",
    meanwhile: () => void = () => {},
  ) {
    const sig = nextSig();
    const tx = chainTx(sig, walletOf("P"), lv, { ageSec: 3600 });
    bars = [];
    expect((await confirmCall(sig)).status).toBe("pending");
    meanwhile();
    const minute = Math.floor((tx.blockTime! * 1000) / MIN) * MIN;
    bars = [{ t: minute, o: entry, h: entry, l: entry, c: entry }];
    if (next) bars.push({ t: minute + MIN, ...next });
    if (via === "runner") await refreshOpenCalls({ force: true });
    else await freshCall(sig.slice(0, 12));
    return sig.slice(0, 12);
  }

  it("(a) long: a late entry already at or above its target closes flat at 0 %, never 'target' at <= 0 %", async () => {
    const id = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 111, { o: 111, h: 112, l: 110.5, c: 111 });
    await expectFlat(id, 111);
    const atTarget = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 110, { o: 110, h: 110.5, l: 109.8, c: 110 });
    expect((await getCall(atTarget))!).toMatchObject({ status: "closed", returnPct: 0 });
  });

  it("(b) long: a late entry at or below its stop, next candle opening above it, closes flat, never a stop-gap WIN", async () => {
    // Before r20: exit = min(sl 95, open 96) = 95 from an entry of 94 → 'stopped' at +1.06 %, counted a win.
    const id = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 94, { o: 96, h: 96.5, l: 94.5, c: 95.5 });
    await expectFlat(id, 94);
  });

  it("(a') short mirror: a late entry at or below its target closes flat", async () => {
    const id = await pendingThenPriced({ dir: "short", tp: 90, sl: 105 }, 89, { o: 89, h: 89.5, l: 88, c: 89 });
    await expectFlat(id, 89);
  });

  it("(b') short mirror: a late entry at or above its stop, next candle opening below it, closes flat", async () => {
    // Before r20: exit = max(sl 105, open 104) = 105 from an entry of 106 → 'stopped' at +0.94 %, a win.
    const id = await pendingThenPriced({ dir: "short", tp: 90, sl: 105 }, 106, { o: 104, h: 105.5, l: 103.5, c: 104.5 });
    await expectFlat(id, 106);
  });

  it("(b) through the detail path too (freshCall → freshen), not only the settle runner", async () => {
    const id = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 94, { o: 96, h: 96.5, l: 94.5, c: 95.5 }, "detail");
    await expectFlat(id, 94);
  });

  it("a pending call priced while its market is not trading closes flat", async () => {
    const id = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 100, { o: 100, h: 111, l: 99.5, c: 110.5 }, "runner", () => {
      status = "paused";
    });
    await expectFlat(id, 100);
  });

  it("a call on a market that is not trading never waits pending: with no fresh mark and no candle it closes flat at the last mark", async () => {
    status = "closed";
    mark = { price: 100, slot: 300 }; // a stale mark (slot before the tx's 400), and no bar for the minute
    const sig = nextSig();
    chainTx(sig, walletOf("P"), { dir: "long", tp: 110, sl: 95 }, { ageSec: 3600 });
    expect(await confirmCall(sig)).toMatchObject({ status: "closed", returnPct: 0, entry: 100, entrySlot: null });
    await expectFlat(sig.slice(0, 12), 100);
  });

  it("an open row priced before this guard (the old pending path) is never scored past its own stop", async () => {
    // A row the pre-r20 pending path could leave behind: open, entry 94 under its own stop 95.
    const createdAt = new Date(Math.floor((Date.now() - 3600_000) / MIN) * MIN + 17_000);
    const id = "LegacyRow001";
    await insertCall({
      id,
      sig: "L".padEnd(88, "z"),
      caller: walletOf("L"),
      market: "SOL",
      dir: "long",
      tp: 110,
      sl: 95,
      horizonSecs: 86400,
      note: null,
      memo: "RCPT1 {}",
      slot: 400,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 86400_000),
      entry: 94,
      entrySlot: null,
      entrySource: "bar",
      status: "open",
    });
    const minute = Math.floor(createdAt.getTime() / MIN) * MIN;
    bars = [{ t: minute + MIN, o: 96, h: 96.5, l: 94.5, c: 95.5 }];
    await refreshOpenCalls({ force: true });
    await expectFlat(id, 94);
  });

  it("control: a normal pending call still prices open and then scores normally (target +10 %)", async () => {
    const id = await pendingThenPriced({ dir: "long", tp: 110, sl: 95 }, 100, { o: 100, h: 111, l: 99.5, c: 110.5 });
    const r = (await getCall(id))!;
    expect(r).toMatchObject({ status: "target", entry: 100, exitPrice: 110, returnPct: 10 });
    expect((await record(r.caller)).wins).toBe(1);
  });

  it("control: a normal pending call priced with no later candle yet stays open (no premature result)", async () => {
    const id = await pendingThenPriced({ dir: "short", tp: 90, sl: 105 }, 100, null);
    expect((await getCall(id))!).toMatchObject({ status: "open", entry: 100, returnPct: null });
  });

  // ------------------------------------------------------------------ 2. the level guard at confirm and repair

  /** Signed calls buildCallTx would refuse, each against a live mark of 100 (slot 410: at or after tx slot 400, within 25 slots). */
  const BAD: { name: string; lv: Lv; closed?: boolean }[] = [
    { name: "micro-target (0.1 % from the entry)", lv: { dir: "long", tp: 100.1, sl: 95 } },
    { name: "micro-stop (0.1 % from the entry)", lv: { dir: "short", tp: 90, sl: 100.1 } },
    { name: "short target at 1/100 of the mark", lv: { dir: "short", tp: 1, sl: 105 } },
    { name: "long stop at 1/100 of the mark", lv: { dir: "long", tp: 110, sl: 1 } },
    { name: "long target more than 20x the mark", lv: { dir: "long", tp: 2500, sl: 95 } },
    { name: "wrong side (a short's stop under the entry)", lv: { dir: "short", tp: 90, sl: 99 } },
    { name: "market not trading", lv: { dir: "long", tp: 110, sl: 95 }, closed: true },
  ];

  it.each(BAD)("via /api/calls/confirm: $name → indexed, flat at 0 %, a non-win, and Verify finds it", async ({ lv, closed }) => {
    if (closed) status = "closed";
    const sig = nextSig();
    const wallet = walletOf("C");
    chainTx(sig, wallet, lv);
    const v: CallView = await confirmCall(sig);
    expect({ status: v.status, returnPct: v.returnPct, entry: v.entry }).toEqual({ status: "closed", returnPct: 0, entry: 100 });
    await expectFlat(sig.slice(0, 12), 100);
    const ver = await verifyWallet(wallet);
    expect(ver).toMatchObject({ onChain: 1, indexed: 1, missing: [], extra: [], mismatched: [], match: true });
  });

  it("via the repair path (POST /api/verify/:wallet → repairWallet): every one of them is indexed, flat, a non-win", async () => {
    const wallet = walletOf("R");
    const sigs: string[] = [];
    for (const b of BAD.filter((x) => !x.closed)) {
      const sig = nextSig();
      chainTx(sig, wallet, b.lv, { slot: 400 + sigs.length });
      sigs.push(sig);
    }
    const r = await repairWallet(wallet);
    expect(r.failed).toEqual([]);
    expect(r.repaired.sort()).toEqual([...sigs].sort());
    for (const sig of sigs) expect((await getCall(sig.slice(0, 12)))!).toMatchObject({ status: "closed", returnPct: 0, entry: 100, exitPrice: 100 });
    const s = await record(wallet);
    expect({ calls: s.calls, settled: s.settled, wins: s.wins }).toEqual({ calls: sigs.length, settled: sigs.length, wins: 0 });
  });

  it("via the repair path: a call on a market that is not trading is indexed flat", async () => {
    status = "paused";
    const wallet = walletOf("R");
    const sig = nextSig();
    chainTx(sig, wallet, { dir: "long", tp: 110, sl: 95 });
    expect((await repairWallet(wallet)).repaired).toEqual([sig]);
    await expectFlat(sig.slice(0, 12), 100);
  });

  it("control: a valid call via confirm (and via repair) still indexes open at the live mark", async () => {
    const sig = nextSig();
    chainTx(sig, walletOf("C"), { dir: "long", tp: 110, sl: 95 });
    expect(await confirmCall(sig)).toMatchObject({ status: "open", entry: 100, entrySlot: 410, returnPct: 1 });
    const wallet = walletOf("R");
    const sig2 = nextSig();
    chainTx(sig2, wallet, { dir: "short", tp: 99.7, sl: 100.3 }); // 0.3 % each way: inside the guard
    expect((await repairWallet(wallet)).repaired).toEqual([sig2]);
    expect((await getCall(sig2.slice(0, 12)))!).toMatchObject({ status: "open", entry: 100 });
  });

  it("a stored settled result is never rewritten by a later confirm or repair", async () => {
    const sig = nextSig();
    const wallet = walletOf("C");
    chainTx(sig, wallet, { dir: "long", tp: 100.1, sl: 95 });
    await confirmCall(sig);
    const before = (await getCall(sig.slice(0, 12)))!;
    mark = { price: 90, slot: 900 };
    await confirmCall(sig);
    await repairWallet(wallet);
    await refreshOpenCalls({ force: true });
    expect((await getCall(sig.slice(0, 12)))!).toEqual(before);
  });
});
