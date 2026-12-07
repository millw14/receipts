// Receipts: build the call transaction, confirm/index it from chain, and verify a wallet's
// index against its on-chain RCPT1 memos (and the Lean ledger, when enabled).
//
// A call = one tx signed by the caller: [compute budget, (ledger create+init), (ledger post), memo].
// The signed memo is the source of truth for what was called and when: the calls are on chain, and
// /api/verify rebuilds which calls exist from them. Entries and scores are not on chain: an entry is
// Phoenix's public mark (or its one-minute candle's close), a score is computed from Phoenix's public
// candles by the pure scorer (score.ts), and both are stored in the database.
import { address, type Address, type Instruction } from "@solana/kit";
import {
  buildCreateLedgerIxs,
  buildPostIx,
  decodeLedger,
  LEDGER_RENT_LAMPORTS,
  LEDGER_SIZE,
  ledgerAddress,
  noteSha256,
  priceToE6,
  PROGRAM_ID,
} from "@/lib/ledger";
import {
  HORIZONS,
  type BuildCallRequest,
  type BuildCallResponse,
  type CallView,
  type VerifiedCall,
  type VerifyResponse,
} from "@/lib/types";
import { cached, invalidate, mapLimit, sleep } from "./cache";
import { background, badRequest, conflict, HttpError, notFound } from "./http";
import { checkLevels, cleanNote, encodeCallMemo, NOTE_MAX, parseMemo, rcptMemosFromSignatureField, roundPrice, type CallMemo } from "./memo";
import { getCachedMarks, getMarkBars, getMarkPrice, getMarketConfig, isTrading } from "./phoenix";
import { flatReason } from "./score";
import {
  compileV0,
  computeUnitLimitIx,
  computeUnitPriceIx,
  describeSimError,
  getAccounts,
  getLatestBlockhash,
  getMinimumBalanceForRentExemption,
  getParsedTx,
  getSignaturesForAddress,
  memoIx,
  priorityFee,
  simulate,
  waitForParsedTx,
  type ParsedTx,
} from "./solana";
import { callsByCaller, getCallBySig, insertCall, toCallView, type CallRow } from "./store";

const LAMPORTS_PER_SOL = 1e9;
const BASE_FEE_LAMPORTS = 5000;
/**
 * The live mark is a call's entry only if its update slot is at most this many slots after the
 * call's own (about 10 s) and it is read before the call's stamp minute closes (`liveEntryCounts`).
 */
export const LIVE_ENTRY_MAX_SLOTS = 25;
/** Past this long after block time the live mark is not asked for at all: 25 slots, plus blockTime's 1 s grain. */
const LIVE_PRICING_WINDOW_MS = 15_000;
const LEDGER_PAGES_SCANNED = 4;

export const callIdOf = (sig: string) => sig.slice(0, 12);

// ---------------------------------------------------------------- build

export type { BuildCallResponse };

/**
 * Ledger instructions for a new call, or null when the ledger is off or unusable for this caller.
 * Pages are createWithSeed(caller, "rcpt-ledger-v1[-n]", program). A page is usable when it doesn't
 * exist yet (create + init, caller pays rent) or is this caller's program-owned ledger with room.
 * Anything else at a page address (e.g. lamports someone sent there to block createAccountWithSeed)
 * is skipped. If no page is usable the call still goes out memo-only: the memo is the record.
 */
async function ledgerIxsFor(caller: string, memo: CallMemo): Promise<{ ixs: Instruction[]; ledger: string; rentLamports: number } | null> {
  if (!PROGRAM_ID) return null;
  const callerAddr = address(caller);
  const addrs: Address[] = [];
  for (let page = 0; page < LEDGER_PAGES_SCANNED; page++) addrs.push(await ledgerAddress(callerAddr, { page }));
  const accts = await getAccounts(addrs);
  const page = accts.findIndex((a) => {
    if (!a) return true;
    if (a.owner !== PROGRAM_ID) return false; // pre-funded / foreign account at our seed address
    try {
      const l = decodeLedger(a.data);
      return l.authority === callerAddr && l.count < l.capacity;
    } catch {
      return false;
    }
  });
  if (page < 0) {
    console.warn(`[ledger] no usable ledger page for ${caller}; posting memo-only`);
    return null;
  }
  const ixs: Instruction[] = [];
  let rentLamports = 0;
  if (!accts[page]) {
    const lamports = await getMinimumBalanceForRentExemption(LEDGER_SIZE).catch(() => LEDGER_RENT_LAMPORTS);
    const created = await buildCreateLedgerIxs(callerAddr, { page, lamports });
    ixs.push(...created.ixs);
    rentLamports = Number(lamports);
  }
  const note = cleanNote(memo.note);
  ixs.push(
    await buildPostIx(
      callerAddr,
      {
        market: memo.market,
        dir: memo.dir,
        tpE6: priceToE6(memo.tp),
        slE6: priceToE6(memo.sl),
        horizonSecs: memo.horizonSecs,
        noteSha256: await noteSha256(note),
      },
      { page },
    ),
  );
  return { ixs, ledger: addrs[page], rentLamports };
}

export async function buildCallTx(req: BuildCallRequest): Promise<BuildCallResponse> {
  const m = await getMarketConfig(req.market);
  if (!m) throw notFound(`Unknown market ${req.market}`);
  if (!isTrading(m)) throw conflict(`${m.symbol} is not trading right now (${m.marketStatus})`);
  const horizonSecs = HORIZONS[req.horizon];
  if (!horizonSecs) throw badRequest("Unsupported horizon");
  const rawNote = req.note?.trim() ?? "";
  if ([...rawNote].length > NOTE_MAX) throw badRequest(`Note must be ${NOTE_MAX} characters or fewer`);
  const tp = req.tp != null ? roundPrice(req.tp) : null;
  const sl = req.sl != null ? roundPrice(req.sl) : null;

  const mark = await getMarkPrice(m.symbol);
  const lv = checkLevels(req.dir, mark.price, tp, sl);
  if (!lv.ok) throw badRequest(lv.error!);

  const memo: CallMemo = { market: m.symbol, dir: req.dir, tp, sl, horizonSecs, note: cleanNote(rawNote) };
  const text = encodeCallMemo(memo);
  const ledger = await ledgerIxsFor(req.caller, memo);
  const body: Instruction[] = [...(ledger?.ixs ?? []), memoIx(text, req.caller)];

  const [bh, fee] = await Promise.all([getLatestBlockhash(), priorityFee([req.caller])]);
  const draft = compileV0(req.caller, [computeUnitLimitIx(400_000), computeUnitPriceIx(fee), ...body], bh);
  const sim = await simulate(draft.base64);
  if (sim.err) throw new HttpError(422, describeSimError(sim));
  const units = Math.ceil((sim.unitsConsumed ?? 50_000) * 1.25) + 2_000;
  const tx = compileV0(req.caller, [computeUnitLimitIx(units), computeUnitPriceIx(fee), ...body], bh);
  const feeLamports = BASE_FEE_LAMPORTS + Math.ceil((fee * units) / 1e6);
  return {
    txs: [tx.base64],
    memo: text,
    feeSol: feeLamports / LAMPORTS_PER_SOL,
    rentSol: (ledger?.rentLamports ?? 0) / LAMPORTS_PER_SOL,
    ledger: ledger?.ledger ?? null,
    mark: mark.price,
  };
}

// ---------------------------------------------------------------- confirm

function findCallMemo(tx: ParsedTx): { text: string; memo: CallMemo } | null {
  for (const m of tx.memos) {
    const p = parseMemo(m.text);
    if (p?.kind === "call" && m.signers.includes(tx.feePayer)) {
      const { kind: _k, ...memo } = p;
      return { text: m.text, memo };
    }
  }
  return null;
}

/**
 * Whether a live mark reading may be a call's entry: its update slot is at or after the call's and at
 * most LIVE_ENTRY_MAX_SLOTS (25, about 10 s) after it, and it was read (`readMs`) before the call's
 * stamp minute closed. The window used to be 90 s of wall clock, so a confirm posted by hand could
 * pick its entry moment inside it, and could watch the first scored candle (scoring starts at the
 * minute after the stamp) touch the target before locking a lower entry. Inside the stamp minute no
 * scored candle has begun (scoring starts at the minute after the stamp minute for every call, even
 * one stamped exactly on the minute: score.ts `firstScoredMs`), and the entry stays inside that
 * minute's candle, which the receipt checks.
 */
export function liveEntryCounts(txSlot: number, markSlot: number, blockMs: number, readMs: number): boolean {
  const minuteEnd = Math.floor(blockMs / 60_000) * 60_000 + 60_000;
  return markSlot >= txSlot && markSlot - txSlot <= LIVE_ENTRY_MAX_SLOTS && readMs < minuteEnd;
}

/**
 * Entry price for a receipt: Phoenix's live mark when `liveEntryCounts` allows it, else the close of
 * the stamp minute's one-minute candle, which no confirm timing can choose. Null while that minute is
 * still open (the call waits pending and the settle runner prices it).
 */
async function priceEntry(market: string, txSlot: number, blockMs: number): Promise<{ entry: number; entrySlot: number | null; source: "mark" | "bar" } | null> {
  const minute = Math.floor(blockMs / 60_000) * 60_000;
  if (Date.now() - blockMs <= LIVE_PRICING_WINDOW_MS) {
    for (let i = 0; i < 6 && Date.now() < minute + 60_000; i++) {
      const mp = await getMarkPrice(market).catch(() => null);
      if (mp && mp.slot >= txSlot) {
        if (liveEntryCounts(txSlot, mp.slot, blockMs, Date.now())) return { entry: mp.price, entrySlot: mp.slot, source: "mark" };
        break; // past the window: a later reading is only later
      }
      await sleep(700);
    }
  }
  if (minute + 60_000 > Date.now() - 5_000) return null; // minute still open; settle job prices it
  const bars = await getMarkBars(market, minute - 60_000, minute + 120_000, "1m").catch(() => []);
  const bar = bars.find((b) => b.t === minute);
  return bar ? { entry: bar.c, entrySlot: null, source: "bar" } : null;
}

function ledgerRefOf(tx: ParsedTx): string | null {
  if (!PROGRAM_ID) return null;
  const ix = tx.ixs.find((i) => i.programId === PROGRAM_ID);
  return ix?.accounts[0] ?? null;
}

/**
 * Index a call from its confirmed transaction. Idempotent: returns the existing row if the
 * signature is already indexed. Throws 404 while the tx isn't visible yet.
 *
 * The one way a call enters the index from chain: POST /api/calls/confirm and the repair path
 * (POST /api/verify/:wallet → repairWallet) both come here. buildCallTx's guard runs again against
 * the entry (score.ts `flatReason`): a signed call that fails it is still indexed, since it is on
 * chain and Verify must find it, but closes at once, flat at 0 %, a non-win. A call left pending
 * meets the same guard when the settle runner prices it (settle.ts `lockPendingEntry`).
 *
 * `sweep` (POST /api/calls/confirm sets it): once this confirm has indexed a NEW call, sweep its
 * wallet in the background (`sweepWallet`), so confirming one call also indexes the other calls that
 * wallet has signed: a wallet that confirms only its winners gets its losers indexed with them.
 */
export async function confirmCall(sig: string, opts: { waitMs?: number; sweep?: boolean } = {}): Promise<CallView> {
  const existing = await getCallBySig(sig);
  if (existing) return viewWithMark(existing);
  const tx = opts.waitMs === 0 ? await getParsedTx(sig) : await waitForParsedTx(sig, opts.waitMs ?? 20_000);
  if (!tx) throw notFound("Transaction not found yet — try again in a few seconds");
  if (tx.err) throw new HttpError(422, "That transaction failed on-chain");
  if (tx.blockTime == null) throw new HttpError(422, "Transaction has no block time yet");
  const found = findCallMemo(tx);
  if (!found) throw new HttpError(422, "No RCPT1 call memo signed by the fee payer in this transaction");
  const m = await getMarketConfig(found.memo.market);
  if (!m) throw new HttpError(422, `Unknown market ${found.memo.market}`);

  const blockMs = tx.blockTime * 1000;
  const trading = isTrading(m);
  // A market that is not trading may hold no fresh mark and no candle for the minute: rather than
  // leave the call pending, lock it at the last mark Phoenix reports, so it closes flat now.
  const priced =
    (await priceEntry(m.symbol, tx.slot, blockMs)) ??
    (trading ? null : await getMarkPrice(m.symbol).then((mp) => ({ entry: mp.price, entrySlot: null, source: "mark" as const }), () => null));
  const createdAt = new Date(blockMs);
  const expiresAt = new Date(blockMs + found.memo.horizonSecs * 1000);
  const base = {
    id: callIdOf(sig),
    sig,
    caller: tx.feePayer,
    market: m.symbol,
    dir: found.memo.dir,
    tp: found.memo.tp,
    sl: found.memo.sl,
    horizonSecs: found.memo.horizonSecs,
    note: found.memo.note,
    memo: found.text,
    slot: tx.slot,
    createdAt,
    expiresAt,
    ledger: ledgerRefOf(tx),
  };
  let inserted: boolean;
  if (!priced) {
    inserted = await insertCall({ ...base, entry: null, entrySlot: null, entrySource: null, status: "pending" });
  } else if (flatReason(found.memo.dir, priced.entry, found.memo.tp, found.memo.sl, trading)) {
    // priced at or beyond its own TP/SL (confirmed late into a fast move, say), levels buildCallTx
    // would refuse against this entry, or a market not trading: flat at 0 %, never a win
    inserted = await insertCall({
      ...base,
      entry: priced.entry,
      entrySlot: priced.entrySlot,
      entrySource: priced.source,
      status: "closed",
      exitPrice: priced.entry,
      exitAt: createdAt,
      returnPct: 0,
      settledAt: new Date(),
    });
  } else {
    inserted = await insertCall({ ...base, entry: priced.entry, entrySlot: priced.entrySlot, entrySource: priced.source, status: "open" });
  }
  const row = await getCallBySig(sig);
  if (!row) throw new HttpError(500, "Indexed call vanished");
  if (opts.sweep && inserted) {
    const wallet = row.caller;
    background(() => sweepWallet(wallet));
  }
  return viewWithMark(row);
}

async function viewWithMark(r: CallRow): Promise<CallView> {
  const marks = await getCachedMarks().catch(() => new Map<string, number>());
  return toCallView(r, marks.get(r.market));
}

// ---------------------------------------------------------------- verify

const VERIFY_MAX_PAGES = Number(process.env.VERIFY_MAX_PAGES ?? 5);

const near = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-9));

function sameCall(row: CallRow, memo: CallMemo): boolean {
  return (
    row.market.toUpperCase() === memo.market.toUpperCase() &&
    row.dir === memo.dir &&
    near(row.tp, memo.tp) &&
    near(row.sl, memo.sl) &&
    row.horizonSecs === memo.horizonSecs &&
    (row.note ?? null) === (memo.note ?? null)
  );
}

export type VerifyResult = VerifyResponse;

/**
 * Rebuild a wallet's calls from chain: scan its signatures for RCPT1 memos, keep only txs the
 * wallet paid for and signed (anyone can mention a wallet in their own tx), compare with the index.
 */
export function verifyWallet(wallet: string): Promise<VerifyResult> {
  return cached(`verify:${wallet}`, 30_000, () => verifyWalletUncached(wallet));
}

/**
 * The wallet's recent signatures (up to VERIFY_MAX_PAGES pages of 1,000) whose memo field holds an
 * RCPT1 call memo and that did not fail: the candidates Verify and the sweep read back from chain.
 */
async function scanCallSignatures(wallet: string) {
  let before: string | undefined;
  let scanned = 0;
  let complete = false;
  let oldestSlot = Infinity;
  const candidates: { sig: string; slot: number; blockTime: number | null }[] = [];
  for (let page = 0; page < VERIFY_MAX_PAGES; page++) {
    const sigs = await getSignaturesForAddress(wallet, { before, limit: 1000 });
    scanned += sigs.length;
    for (const s of sigs) {
      oldestSlot = Math.min(oldestSlot, s.slot);
      if (s.err) continue;
      const memos = rcptMemosFromSignatureField(s.memo).map(parseMemo);
      if (memos.some((p) => p?.kind === "call")) candidates.push({ sig: s.signature, slot: s.slot, blockTime: s.blockTime });
    }
    if (sigs.length < 1000) {
      complete = true;
      break;
    }
    before = sigs[sigs.length - 1].signature;
  }
  return { candidates, scanned, complete, oldestSlot };
}

async function verifyWalletUncached(wallet: string): Promise<VerifyResult> {
  const { candidates, scanned, complete, oldestSlot } = await scanCallSignatures(wallet);

  const indexedRows = await callsByCaller(wallet, false);
  const bySig = new Map(indexedRows.map((r) => [r.sig, r]));

  const fetched = await mapLimit(candidates, 4, async (c) => ({ c, tx: await getParsedTx(c.sig).catch(() => null) }));
  const calls: VerifiedCall[] = [];
  const missing: string[] = [];
  const mismatched: string[] = [];
  const onChainSigs = new Set<string>();
  for (const { c, tx } of fetched) {
    if (!tx || tx.err || tx.feePayer !== wallet) continue;
    const found = findCallMemo(tx);
    if (!found) continue;
    onChainSigs.add(c.sig);
    const row = bySig.get(c.sig);
    const matches = row ? sameCall(row, found.memo) : false;
    if (!row) missing.push(c.sig);
    else if (!matches) mismatched.push(c.sig);
    calls.push({
      sig: c.sig,
      id: callIdOf(c.sig),
      slot: tx.slot,
      blockTime: tx.blockTime,
      memo: found.text,
      market: found.memo.market,
      dir: found.memo.dir,
      indexed: !!row,
      matches,
    });
  }
  // An indexed call is "extra" only if the scan covered its slot and didn't find it.
  const extra = indexedRows.filter((r) => !onChainSigs.has(r.sig) && (complete || r.slot >= oldestSlot)).map((r) => r.sig);

  let ledger: VerifyResult["ledger"] = null;
  if (PROGRAM_ID) {
    try {
      const addrs: Address[] = [];
      for (let page = 0; page < LEDGER_PAGES_SCANNED; page++) addrs.push(await ledgerAddress(address(wallet), { page }));
      const accts = await getAccounts(addrs);
      const slots = new Map(calls.map((c) => [c.slot, c]));
      let entries = 0;
      let matched = 0;
      const used: string[] = [];
      accts.forEach((a, i) => {
        if (!a || a.owner !== PROGRAM_ID) return;
        try {
          const l = decodeLedger(a.data);
          if (l.authority !== wallet) return;
          used.push(addrs[i]);
          for (const e of l.entries) {
            entries++;
            const c = slots.get(Number(e.slot));
            if (c && c.market.toUpperCase() === e.market.toUpperCase() && c.dir === e.dir) matched++;
          }
        } catch {
          /* not a ledger */
        }
      });
      ledger = { addresses: used, entries, matched };
    } catch {
      ledger = null;
    }
  }

  calls.sort((a, b) => b.slot - a.slot);
  return {
    wallet,
    onChain: onChainSigs.size,
    indexed: indexedRows.length,
    match: missing.length === 0 && extra.length === 0 && mismatched.length === 0,
    missing,
    extra,
    mismatched,
    scanned,
    complete,
    calls,
    ledger,
  };
}

const g = globalThis as unknown as { __rcptSweeps?: Map<string, Promise<string[]>> };
const sweeps = (g.__rcptSweeps ??= new Map());

/**
 * Index every call `wallet` paid for and signed that the index lacks, as Verify counts them (r20,
 * checker probe P4). POST /api/calls/confirm runs it in the background after each call it newly
 * indexes, so a wallet that confirms only its winners still gets its withheld losers indexed. Each
 * goes through confirmCall, so through the same entry rules. Reads back from chain only the
 * signatures not yet indexed, newest first, up to 50 a sweep; one sweep per wallet at a time. Best
 * effort: what a sweep misses waits for the wallet's next confirm or for Verify's repair. Returns
 * the signatures it indexed.
 */
export function sweepWallet(wallet: string): Promise<string[]> {
  const running = sweeps.get(wallet);
  if (running) return running;
  const run = sweepWalletOnce(wallet).finally(() => sweeps.delete(wallet));
  sweeps.set(wallet, run);
  return run;
}

async function sweepWalletOnce(wallet: string): Promise<string[]> {
  const { candidates } = await scanCallSignatures(wallet);
  const indexed = new Set((await callsByCaller(wallet, false)).map((r) => r.sig));
  const swept: string[] = [];
  // newest first, at most 50 per sweep (as repairWallet): the next confirm, or Verify, takes the rest
  for (const c of candidates.filter((x) => !indexed.has(x.sig)).slice(0, 50)) {
    const tx = await getParsedTx(c.sig).catch(() => null);
    if (!tx || tx.err || tx.feePayer !== wallet || !findCallMemo(tx)) continue;
    try {
      await confirmCall(c.sig, { waitMs: 0 });
      swept.push(c.sig);
    } catch (e) {
      console.warn("[sweep]", wallet, c.sig, (e as Error).message);
    }
  }
  if (swept.length) invalidate(`verify:${wallet}`);
  return swept;
}

/** Index any on-chain calls the verifier found missing (anyone may trigger this; it only reads chain). */
export async function repairWallet(wallet: string): Promise<{ repaired: string[]; failed: { sig: string; error: string }[] }> {
  const v = await verifyWalletUncached(wallet);
  const repaired: string[] = [];
  const failed: { sig: string; error: string }[] = [];
  for (const sig of v.missing.slice(0, 50)) {
    try {
      await confirmCall(sig, { waitMs: 0 });
      repaired.push(sig);
    } catch (e) {
      failed.push({ sig, error: (e as Error).message });
    }
  }
  invalidate(`verify:${wallet}`);
  return { repaired, failed };
}
