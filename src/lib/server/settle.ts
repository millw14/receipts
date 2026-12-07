// Settlement runner: scores open calls against Phoenix 1m mark bars and persists final results.
// Runs lazily (after list/detail requests, throttled) and from GET /api/settle (cron-friendly).
import { mapLimit } from "./cache";
import { getCachedMarks, getMarkBars, getMarketConfig, isTrading } from "./phoenix";
import { firstScoredMs, flatReason, settle, voidIfPastLevels } from "./score";
import { getCall, markChecked, openCallsDue, pendingCalls, saveSettlement, setEntry, type CallRow } from "./store";

const MINUTE = 60_000;
/** bars older than this are assumed final (the feed finalises a closed minute within seconds) */
const FINAL_LAG_MS = 2 * MINUTE;
/** re-scan this much before scanned_until (belt and braces against late bar revisions) */
const OVERLAP_MS = 10 * MINUTE;

export interface SettleOutcome {
  id: string;
  status: CallRow["status"];
  final: boolean;
  error?: string;
}

/** Score one open call now. Persists a final result, or records how far it has been scanned. */
export async function settleRow(r: CallRow, nowMs = Date.now(), mark?: number | null): Promise<CallRow> {
  if (r.status !== "open" || r.entry == null) return r;
  if (voidIfPastLevels(r.dir, r.entry, r.tp, r.sl)) {
    // Belt and braces for a row opened before the guard ran on the pending path (r20): an entry at
    // or past its own target or stop is never scored on bars. It closes flat at 0 %, a non-win.
    await saveSettlement(r.id, { status: "closed", exitPrice: r.entry, exitAt: r.createdAt, returnPct: 0 });
    return { ...r, status: "closed", exitPrice: r.entry, exitAt: r.createdAt, returnPct: 0, settledAt: new Date() };
  }
  const startMs = r.createdAt.getTime();
  const expiresMs = r.expiresAt.getTime();
  const scanFrom = r.scannedUntil ? Math.max(startMs, r.scannedUntil.getTime() - OVERLAP_MS) : startMs;
  const fromMs = Math.floor(scanFrom / MINUTE) * MINUTE;
  const toMs = Math.min(nowMs, expiresMs) + MINUTE;
  const bars = toMs > fromMs ? await getMarkBars(r.market, fromMs, toMs, "1m") : [];
  const s = settle({ dir: r.dir, entry: r.entry, tp: r.tp, sl: r.sl, startMs, expiresMs }, bars, nowMs, mark ?? null);
  if (s.final && s.status !== "open") {
    const exitAt = s.exitAtMs != null ? new Date(s.exitAtMs) : null;
    await saveSettlement(r.id, { status: s.status, exitPrice: s.exitPrice, exitAt, returnPct: s.returnPct });
    return { ...r, status: s.status, exitPrice: s.exitPrice, exitAt, returnPct: s.returnPct, settledAt: new Date() };
  }
  // No touch so far: remember the end of the last scored bar that is certainly final (the stamp
  // minute's own bar is never scored, so it never counts as scanned).
  const firstMs = firstScoredMs(startMs);
  let until: number | null = null;
  for (const b of bars) {
    if (b.t < firstMs || b.t + MINUTE > expiresMs) continue;
    if (b.t + MINUTE <= nowMs - FINAL_LAG_MS) until = Math.max(until ?? 0, b.t + MINUTE);
  }
  await markChecked(r.id, until != null ? new Date(until) : null);
  return { ...r, checkedAt: new Date(), scannedUntil: until != null ? new Date(until) : r.scannedUntil };
}

/** Price a call that was indexed without an entry (Phoenix was unreachable at confirmation). */
export async function priceFromBars(r: CallRow): Promise<number | null> {
  const t = r.createdAt.getTime();
  const minute = Math.floor(t / MINUTE) * MINUTE;
  if (minute + MINUTE > Date.now() - 5_000) return null; // minute not closed yet
  const bars = await getMarkBars(r.market, minute - MINUTE, minute + 2 * MINUTE, "1m");
  // Entry = close of the minute that contains the receipt (never earlier than the receipt).
  return bars.find((b) => b.t === minute)?.c ?? null;
}

/**
 * Lock a pending call's entry (the minute bar's close) through the index guard, BEFORE any scoring
 * and in the same statement (store.setEntry): an entry at or past its own target or stop, a level
 * that fails the build-time check against it, or a market Phoenix reports as not trading now closes
 * the call flat at 0 %, a non-win. Otherwise it opens for the settle runner. The only way a pending
 * call gets an entry: the runner and the detail view both come through here.
 */
export async function lockPendingEntry(r: CallRow, entry: number): Promise<CallRow["status"]> {
  const m = await getMarketConfig(r.market);
  const flat = flatReason(r.dir, entry, r.tp, r.sl, !!m && isTrading(m)) != null;
  await setEntry(r.id, entry, null, "bar", flat);
  return flat ? "closed" : "open";
}

const g = globalThis as unknown as { __rcptSettleAt?: number; __rcptSettleRun?: Promise<SettleOutcome[]> };

/**
 * Check every open call that hasn't been checked for a minute (and price pending ones).
 * Throttled process-wide: concurrent/rapid invocations share one run.
 */
export async function refreshOpenCalls(opts: { force?: boolean; max?: number } = {}): Promise<SettleOutcome[]> {
  const now = Date.now();
  if (g.__rcptSettleRun) return g.__rcptSettleRun;
  if (!opts.force && g.__rcptSettleAt && now - g.__rcptSettleAt < 20_000) return [];
  g.__rcptSettleAt = now;
  g.__rcptSettleRun = (async () => {
    const out: SettleOutcome[] = [];
    for (const p of await pendingCalls(20)) {
      try {
        const entry = await priceFromBars(p);
        if (entry != null) await lockPendingEntry(p, entry);
      } catch (e) {
        out.push({ id: p.id, status: p.status, final: false, error: (e as Error).message });
      }
    }
    const due = await openCallsDue(opts.max ?? 60, 60_000);
    const marks = await getCachedMarks().catch(() => new Map<string, number>());
    const results = await mapLimit(due, 3, async (r) => {
      try {
        const s = await settleRow(r, Date.now(), marks.get(r.market));
        return { id: r.id, status: s.status, final: s.status !== "open" };
      } catch (e) {
        return { id: r.id, status: r.status, final: false, error: (e as Error).message };
      }
    });
    return out.concat(results);
  })().finally(() => {
    g.__rcptSettleRun = undefined;
  });
  return g.__rcptSettleRun;
}

/** For detail views: make sure one call is freshly scored (≤30 s old) before returning it. */
export async function freshCall(id: string, mark?: number | null): Promise<CallRow | null> {
  const r = await getCall(id);
  return r ? freshen(r, mark) : null;
}

/**
 * `freshCall` for a row the caller already holds (app10, perf-02): callDetail read the row once
 * and handed it here, where it used to be read a second time before scoring.
 */
export async function freshen(r: CallRow, mark?: number | null): Promise<CallRow> {
  const id = r.id;
  if (r.status === "pending") {
    const entry = await priceFromBars(r).catch(() => null);
    if (entry == null) return r;
    try {
      await lockPendingEntry(r, entry);
    } catch (e) {
      console.warn("[settle]", id, (e as Error).message);
      return r;
    }
    return (await freshCall(id, mark)) ?? r;
  }
  if (r.status !== "open") return r;
  if (r.checkedAt && Date.now() - r.checkedAt.getTime() < 30_000 && Date.now() < r.expiresAt.getTime()) return r;
  try {
    return await settleRow(r, Date.now(), mark);
  } catch (e) {
    console.warn("[settle]", id, (e as Error).message);
    return r;
  }
}
