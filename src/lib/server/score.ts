// Pure scoring: settle a call against 1m mark-price bars, and aggregate caller stats.
// No I/O here — everything is deterministic given the bars, so anyone can re-run it.
//
// Rules (also shown to users):
//  • Only bars that open at or after the receipt's block time count, and only bars that
//    close by the expiry (a bar that straddles the receipt is skipped: no look-back).
//  • The first bar whose mark high/low touches TP or SL settles the call.
//    If one bar touches both, the stop wins (conservative).
//  • A stop that gaps (bar opens beyond SL) exits at the bar open, not at SL.
//  • A take-profit exits exactly at TP.
//  • No touch by expiry → closed at the close of the last bar before expiry.
//  • Returns are unlevered: long (exit−entry)/entry, short (entry−exit)/entry, in %.
//  • A call whose entry, once locked, is at or past its own TP or SL, fails the level check
//    against that entry, or lands on a market that is not trading closes flat at 0 % on the
//    spot, a settled non-win (`flatReason`); it is never scored on bars.
import type { Bar, CallStatus, CallView, CallerStats, Dir } from "@/lib/types";
import { checkLevels } from "./memo";

export const SETTLED: ReadonlySet<CallStatus> = new Set(["target", "stopped", "closed"]);
const MINUTE = 60_000;

export interface ScoreInput {
  dir: Dir;
  entry: number;
  tp: number | null;
  sl: number | null;
  /** receipt block time, ms */
  startMs: number;
  /** startMs + horizon, ms */
  expiresMs: number;
}

export interface Settlement {
  status: Exclude<CallStatus, "pending">;
  exitPrice: number | null;
  exitAtMs: number | null;
  returnPct: number | null;
  /** true once the result can never change (persist it and never recompute) */
  final: boolean;
}

export function returnPct(dir: Dir, entry: number, exit: number): number {
  const r = dir === "long" ? (exit - entry) / entry : (entry - exit) / entry;
  return Math.round(r * 100 * 1e6) / 1e6;
}

/** Bars eligible for scoring: open at/after the receipt and fully closed by expiry. */
export function eligibleBars(bars: Bar[], startMs: number, expiresMs: number, tfMs = MINUTE): Bar[] {
  return bars.filter((b) => b.t >= startMs && b.t + tfMs <= expiresMs).sort((a, b) => a.t - b.t);
}

/**
 * How long after expiry we wait for the final bars before closing on whatever data exists
 * (protects against a temporary gap in the candle feed).
 */
export const LATE_DATA_GRACE_MS = 30 * MINUTE;

export function settle(input: ScoreInput, bars: Bar[], nowMs: number, livePrice?: number | null, tfMs = MINUTE): Settlement {
  const { dir, entry, tp, sl, startMs, expiresMs } = input;
  const long = dir === "long";
  const scan = eligibleBars(bars, startMs, expiresMs, tfMs);
  for (const b of scan) {
    const stopHit = sl != null && (long ? b.l <= sl : b.h >= sl);
    const tpHit = tp != null && (long ? b.h >= tp : b.l <= tp);
    if (stopHit) {
      const exit = long ? Math.min(sl!, b.o) : Math.max(sl!, b.o);
      return { status: "stopped", exitPrice: exit, exitAtMs: b.t, returnPct: returnPct(dir, entry, exit), final: true };
    }
    if (tpHit) {
      return { status: "target", exitPrice: tp!, exitAtMs: b.t, returnPct: returnPct(dir, entry, tp!), final: true };
    }
  }
  if (nowMs >= expiresMs) {
    const last = scan[scan.length - 1];
    // The final bar [expiry-1m, expiry) closes at expiry; allow one missing minute of feed.
    const complete = !!last && last.t + tfMs >= expiresMs - tfMs;
    const gaveUp = nowMs - expiresMs > LATE_DATA_GRACE_MS;
    if (complete || (gaveUp && last)) {
      return { status: "closed", exitPrice: last.c, exitAtMs: expiresMs, returnPct: returnPct(dir, entry, last.c), final: true };
    }
    if (gaveUp && !last) {
      // No market data at all for the whole horizon: flat.
      return { status: "closed", exitPrice: entry, exitAtMs: expiresMs, returnPct: 0, final: true };
    }
  }
  const px = livePrice ?? scan[scan.length - 1]?.c ?? null;
  return { status: "open", exitPrice: null, exitAtMs: null, returnPct: px != null ? returnPct(dir, entry, px) : null, final: false };
}

/**
 * A call whose entry is already beyond its TP or SL when it gets priced can't be scored
 * fairly; it settles immediately, flat (0%, counts as a non-win).
 */
export function voidIfPastLevels(dir: Dir, entry: number, tp: number | null, sl: number | null): boolean {
  if (dir === "long") return (tp != null && entry >= tp) || (sl != null && entry <= sl);
  return (tp != null && entry <= tp) || (sl != null && entry >= sl);
}

/** Why a call closes flat at 0 % the moment its entry is locked. */
export type FlatReason = "past-levels" | "levels" | "market-closed";

/**
 * The index guard (ERRATA 2026-12-07 15:19). buildCallTx refuses a call on these rules up front;
 * every path into the index runs them again the moment the call's entry is locked: at confirm, at
 * repair (both through confirmCall), and when a pending call is priced (settle.ts). A signed call
 * that fails is still indexed, because it is on chain and Verify must find it, but it closes at
 * once, flat at 0 %, and counts as a settled non-win:
 *  - "past-levels": its entry is already at or beyond its own target or stop;
 *  - "levels": a level fails checkLevels against the entry (wrong side, closer than
 *    MIN_LEVEL_DISTANCE_PCT, more than 20x or less than 1/20 of it);
 *  - "market-closed": Phoenix reports its market as not trading when the entry is locked.
 * Returns null when the call can be scored.
 */
export function flatReason(dir: Dir, entry: number, tp: number | null, sl: number | null, trading: boolean): FlatReason | null {
  if (voidIfPastLevels(dir, entry, tp, sl)) return "past-levels";
  if (!checkLevels(dir, entry, tp, sl).ok) return "levels";
  if (!trading) return "market-closed";
  return null;
}

// ---------------------------------------------------------------- caller stats

const round = (x: number, dp = 4) => Math.round(x * 10 ** dp) / 10 ** dp;

export function callerStats(wallet: string, calls: CallView[], builderRegistered = false): CallerStats {
  const mine = calls.filter((c) => c.caller === wallet);
  const settled = mine
    .filter((c) => SETTLED.has(c.status) && c.returnPct != null)
    .sort((a, b) => Date.parse(b.exitAt ?? b.createdAt) - Date.parse(a.exitAt ?? a.createdAt) || b.slot - a.slot);
  const rets = settled.map((c) => c.returnPct as number);
  const wins = rets.filter((r) => r > 0).length;
  let streak = 0;
  if (rets.length) {
    const win = rets[0] > 0;
    for (const r of rets) {
      if (r > 0 !== win) break;
      streak += win ? 1 : -1;
    }
  }
  const total = rets.reduce((a, r) => a + r, 0);
  return {
    wallet,
    calls: mine.length,
    settled: settled.length,
    wins,
    winRate: settled.length ? round(wins / settled.length, 6) : null,
    avgReturnPct: settled.length ? round(total / settled.length) : null,
    totalReturnPct: round(total),
    bestReturnPct: rets.length ? round(Math.max(...rets)) : null,
    worstReturnPct: rets.length ? round(Math.min(...rets)) : null,
    streak,
    takes: mine.reduce((a, c) => a + (c.takes ?? 0), 0),
    followersVolumeUsd: round(mine.reduce((a, c) => a + (c.takersVolumeUsd ?? 0), 0), 2),
    builderRegistered,
    ...(mine.length > 0 && mine.every((c) => c.demo === true) ? { demo: true } : {}),
  };
}

export type LeaderboardSort = "return" | "winrate" | "followers" | "calls";

/** Rank callers. Anyone with a settled call ranks above callers with none. */
export function rankCallers(stats: CallerStats[], sort: LeaderboardSort = "return"): CallerStats[] {
  const key = (s: CallerStats): number => {
    switch (sort) {
      case "winrate":
        return s.winRate ?? -1;
      case "followers":
        return s.followersVolumeUsd;
      case "calls":
        return s.calls;
      default:
        return s.totalReturnPct;
    }
  };
  return [...stats].sort(
    (a, b) =>
      Number(b.settled > 0) - Number(a.settled > 0) ||
      key(b) - key(a) ||
      (b.winRate ?? -1) - (a.winRate ?? -1) ||
      b.settled - a.settled ||
      a.wallet.localeCompare(b.wallet),
  );
}
