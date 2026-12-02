import type { Dir } from "@/lib/types";

const nf = (min: number, max = min) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });

/** Decimals that suit the magnitude of a price (BTC 91,234.50 … BONK 0.00002134). */
export function priceDecimals(p: number): number {
  const a = Math.abs(p);
  if (a >= 100) return 2;
  if (a >= 10) return 3;
  if (a >= 1) return 4;
  if (a >= 0.01) return 5;
  if (a >= 0.0001) return 7;
  return 9;
}

export function fmtPrice(p: number | null | undefined, decimals?: number): string {
  if (p == null || !Number.isFinite(p)) return "—";
  return nf(decimals ?? priceDecimals(p)).format(p);
}

export function fmtPct(x: number | null | undefined, dp = 2, sign = true): string {
  if (x == null || !Number.isFinite(x)) return "—";
  const s = nf(dp).format(Math.abs(x));
  if (!sign) return `${x < 0 ? "-" : ""}${s}%`;
  return `${x > 0 ? "+" : x < 0 ? "−" : "±"}${s}%`;
}

export function fmtUsd(x: number | null | undefined, compact = false): string {
  if (x == null || !Number.isFinite(x)) return "—";
  if (compact && Math.abs(x) >= 1000) {
    return (
      "$" +
      new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(x)
    );
  }
  return "$" + nf(2).format(x);
}

export function fmtInt(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "—";
  return new Intl.NumberFormat("en-US").format(Math.round(x));
}

export function shortAddr(a: string | null | undefined, n = 4): string {
  if (!a) return "—";
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}

export function fmtHorizon(secs: number): string {
  if (secs % 86400 === 0 && secs >= 2 * 86400) return `${secs / 86400}D`;
  return `${Math.round(secs / 3600)}H`;
}

export function horizonWords(secs: number): string {
  if (secs % 86400 === 0 && secs >= 2 * 86400) return `${secs / 86400} days`;
  const h = Math.round(secs / 3600);
  return `${h} hours`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 2026-12-02 14:32:07 UTC */
export function fmtUtc(iso: string | null | undefined, seconds = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? ":" + pad(d.getUTCSeconds()) : ""}`;
  return `${date} ${time} UTC`;
}

/** 12-03 14:32 UTC */
export function fmtUtcShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function fmtDuration(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${pad(m)}m`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

export function timeAgo(iso: string | null | undefined, now: number): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return fmtUtc(iso, false).slice(0, 10);
}

/** Unlevered % move in the caller's favour. */
export function directionalPct(entry: number | null, price: number | null, dir: Dir): number | null {
  if (entry == null || price == null || entry === 0) return null;
  const raw = ((price - entry) / entry) * 100;
  return dir === "long" ? raw : -raw;
}

/** Reward : risk multiple, e.g. 2.4 */
export function rewardRisk(entry: number | null, tp: number | null, sl: number | null): number | null {
  if (entry == null || tp == null || sl == null) return null;
  const reward = Math.abs(tp - entry);
  const risk = Math.abs(entry - sl);
  if (risk === 0) return null;
  return reward / risk;
}

export function signClass(x: number | null | undefined): string {
  if (x == null || x === 0) return "text-bone-2";
  return x > 0 ? "text-long" : "text-short";
}

export function marketLabel(symbol: string): string {
  return `${symbol.toUpperCase()}-PERP`;
}
