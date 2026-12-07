// Withheld losers (r20 core20 polish, round 2; checker probe P4). Anyone may post any call's
// signature to POST /api/calls/confirm, and nothing makes a wallet post all of its own. A wallet
// that signed two calls and, hours later, confirmed only the winner read calls 1, settled 1, wins 1,
// win rate 100 %, while Verify counted 2 on chain and 1 missing; the loser entered the index only
// once a visitor pressed "Verify from chain", then "Index N missing".
//
// Now every confirm that indexes a NEW call also sweeps that wallet in the background
// (receipts.ts `sweepWallet`, run through http.ts `background`, Next's `after`): each call the
// wallet paid for and signed that the index lacks is indexed through confirmCall, so through the
// same entry rules. A win cannot enter the index without every call the wallet signed before it.
//
// The route itself is driven (src/app/api/calls/confirm/route.ts), against mocked chain + Phoenix on
// an in-memory PGlite, like integrity.test.ts. `background` is stubbed to collect its work, so a
// test can wait for the sweep to finish.
import bs58 from "bs58";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bar, Dir } from "@/lib/types";
import type { ParsedTx, SignatureInfo } from "./solana";

const PGLITE_HOOK_MS = 60_000;
const MIN = 60_000;

const txs = new Map<string, ParsedTx>();
const sigInfos = new Map<string, SignatureInfo[]>();
let bars: Bar[] = [];
const scheduled: Promise<unknown>[] = [];

vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return {
    ...real,
    getParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    waitForParsedTx: vi.fn(async (sig: string) => txs.get(sig) ?? null),
    getSignaturesForAddress: vi.fn(async (wallet: string) => (sigInfos.get(wallet) ?? []).slice(0)),
    getAccounts: vi.fn(async (a: string[]) => a.map(() => null)),
  };
});
vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getMarketConfig: vi.fn(async (s: string) => (s.toUpperCase() === "SOL" ? { symbol: "SOL", marketStatus: "active" } : null)),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", price: 100, slot: 1 })),
    getMarkBars: vi.fn(async (_s: string, from: number, to: number) => bars.filter((b) => b.t >= from && b.t < to)),
    getCachedMarks: vi.fn(async () => new Map([["SOL", 100]])),
  };
});
vi.mock("./http", async (orig) => {
  const real = await orig<typeof import("./http")>();
  return { ...real, background: vi.fn((fn: () => Promise<unknown>) => void scheduled.push(fn())) };
});

const { POST } = await import("@/app/api/calls/confirm/route");
const { background } = await import("./http");
const { sweepWallet, verifyWallet } = await import("./receipts");
const { refreshOpenCalls } = await import("./settle");
const { encodeCallMemo } = await import("./memo");
const { callerStats } = await import("./score");
const { closeDb, getDb } = await import("./db");
const { _truncateAll, getCall, toCallView, callsByCaller } = await import("./store");

let n = 0;
/** A real 64-byte base58 signature (the route validates it), fresh per call. */
const nextSig = () => {
  const k = ++n;
  return bs58.encode(Uint8Array.from({ length: 64 }, (_, i) => (i === 0 ? 1 + (k % 250) : (k * 37 + i * 11) % 256)));
};
const walletOf = (tag: string) => `${tag}${++n}`.padEnd(44, "1");

/** Six hours ago, 17 s into a minute: long settled by the time anyone looks. */
const B = Math.floor(Date.now() / MIN) * MIN - 6 * 60 * MIN + 17_000;
const M0 = Math.floor(B / MIN) * MIN;

/** A call `payer` signed and paid for at B, listed in `listedFor`'s signatures (the payer's by default). */
function chainTx(sig: string, payer: string, dir: Dir, slot: number, listedFor = payer) {
  const memo = encodeCallMemo({ market: "SOL", dir, tp: dir === "long" ? 102 : 98, sl: dir === "long" ? 98 : 102, horizonSecs: 14400, note: null });
  txs.set(sig, {
    slot,
    blockTime: B / 1000,
    err: null,
    feePayer: payer,
    signers: [payer],
    programs: ["MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"],
    memos: [{ text: memo, signers: [payer] }],
    ixs: [],
    logs: [],
  });
  const list = sigInfos.get(listedFor) ?? [];
  list.unshift({ signature: sig, slot, err: null, memo: `[${new TextEncoder().encode(memo).length}] ${memo}`, blockTime: B / 1000 });
  sigInfos.set(listedFor, list);
}

async function postConfirm(sig: string) {
  const res = await POST(new Request("http://localhost/api/calls/confirm", { method: "POST", body: JSON.stringify({ sig }) }));
  return { status: res.status, body: (await res.json()) as { call?: { status: string; caller: string }; error?: string } };
}

/** Wait for everything the route handed to `background` (the sweep, and anything it schedules). */
async function drain() {
  while (scheduled.length) await Promise.all(scheduled.splice(0));
}

async function record(wallet: string) {
  const rows = await callsByCaller(wallet, false);
  return callerStats(wallet, rows.map((r) => toCallView(r)));
}

describe("a wallet cannot confirm its winners and withhold its losers", () => {
  beforeEach(async () => {
    await getDb();
    await _truncateAll();
    txs.clear();
    sigInfos.clear();
    scheduled.length = 0;
    vi.mocked(background).mockClear();
    // The stamp minute closes at 100 (every entry); the next minute runs 99.5 → 103: the long
    // touches its 102 target (+2 %, a win), the short its 102 stop (-2 %, a loss).
    bars = [
      { t: M0, o: 100, h: 100, l: 100, c: 100 },
      { t: M0 + MIN, o: 100, h: 103, l: 99.5, c: 102.5 },
    ];
  }, PGLITE_HOOK_MS);
  afterEach(() => drain());
  afterAll(() => closeDb());

  it("P4: confirming only the winner, hours later, indexes the withheld loser too", async () => {
    const wallet = walletOf("W");
    const win = nextSig();
    const loss = nextSig();
    chainTx(win, wallet, "long", 500);
    chainTx(loss, wallet, "short", 501);

    const res = await postConfirm(win); // posted by hand, only for the winner
    expect(res.status).toBe(200);
    await drain();
    await refreshOpenCalls({ force: true });

    expect((await getCall(win.slice(0, 12)))!).toMatchObject({ status: "target", returnPct: 2 });
    expect((await getCall(loss.slice(0, 12)))!).toMatchObject({ status: "stopped", returnPct: -2 });
    expect(await record(wallet)).toMatchObject({ calls: 2, settled: 2, wins: 1, winRate: 0.5 });
    expect(await verifyWallet(wallet)).toMatchObject({ onChain: 2, indexed: 2, missing: [], extra: [], match: true });
  });

  it("the sweep runs once, for a newly indexed call only: re-posting an indexed signature schedules nothing", async () => {
    const wallet = walletOf("W");
    const sig = nextSig();
    chainTx(sig, wallet, "long", 500);
    await postConfirm(sig);
    expect(background).toHaveBeenCalledTimes(1);
    await drain();
    await postConfirm(sig);
    expect(background).toHaveBeenCalledTimes(1);
  });

  it("a confirm that fails schedules no sweep", async () => {
    const res = await postConfirm(nextSig()); // not on chain
    expect(res.status).toBe(404);
    expect(background).not.toHaveBeenCalled();
  });

  it("the sweep indexes only calls the wallet paid for and signed, as Verify counts them", async () => {
    const wallet = walletOf("W");
    const other = walletOf("O");
    const mine = nextSig();
    const theirs = nextSig();
    chainTx(mine, wallet, "long", 500);
    chainTx(theirs, other, "short", 501, wallet); // in the wallet's signature list, paid by someone else
    expect(await sweepWallet(wallet)).toEqual([mine]);
    expect(await getCall(theirs.slice(0, 12))).toBeNull();
  });

  it("control: a wallet with nothing withheld is left as it was", async () => {
    const wallet = walletOf("W");
    const sig = nextSig();
    chainTx(sig, wallet, "long", 500);
    await postConfirm(sig);
    await drain();
    expect(await sweepWallet(wallet)).toEqual([]);
    await refreshOpenCalls({ force: true });
    expect(await record(wallet)).toMatchObject({ calls: 1, settled: 1, wins: 1 });
  });
});
