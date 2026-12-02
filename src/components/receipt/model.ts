import type { CallStatus, CallView, Dir } from "@/lib/types";

/** Everything a printed receipt can show. Drafts and specimens use the same shape. */
export interface ReceiptData {
  id: string | null;
  sig: string | null;
  caller: string | null;
  market: string;
  dir: Dir;
  entry: number | null;
  /** draft only: entry shown is the live mark, not a locked price */
  entryIsLive?: boolean;
  tp: number | null;
  sl: number | null;
  horizonSecs: number;
  note: string | null;
  createdAt: string | null;
  slot: number | null;
  expiresAt: string | null;
  status: CallStatus | "draft";
  exitPrice: number | null;
  exitAt: string | null;
  returnPct: number | null;
  markPrice: number | null;
  takes: number;
  takersVolumeUsd: number;
  /** not a real call: overprinted SPECIMEN */
  specimen?: boolean;
  /** seeded demo row from the API (scripts/seed-demo.ts): overprinted DEMO */
  demo?: boolean;
}

export function fromCall(c: CallView): ReceiptData {
  return {
    id: c.id,
    sig: c.sig,
    caller: c.caller,
    market: c.market,
    dir: c.dir,
    entry: c.entry,
    tp: c.tp,
    sl: c.sl,
    horizonSecs: c.horizonSecs,
    note: c.note,
    createdAt: c.createdAt,
    slot: c.slot,
    expiresAt: c.expiresAt,
    status: c.status,
    exitPrice: c.exitPrice,
    exitAt: c.exitAt,
    returnPct: c.returnPct,
    markPrice: c.markPrice,
    takes: c.takes,
    takersVolumeUsd: c.takersVolumeUsd,
    demo: c.demo === true,
  };
}

export const SETTLED: ReadonlySet<ReceiptData["status"]> = new Set(["target", "stopped", "closed"]);

export function isSettled(s: ReceiptData["status"]) {
  return SETTLED.has(s);
}

/** A believable, clearly-labelled sample for empty states. */
export function specimen(mark: number | null): ReceiptData {
  const entry = mark ?? 72.35;
  const now = Date.UTC(2026, 11, 2, 14, 32, 7);
  return {
    id: "5xKq9fA2bT1c",
    sig: "5xKq9fA2bT1cR8mWnD3vLpQe7sYtHjZ4uGkXa2Nc6VbE9rTfPwMy1oKiJdSh3gLqUzAx8BnCv5eRt7YwQp2Hm",
    caller: "7xKqVd3mN9pLr2WsYtB6hFgJ4cZe8uQa1oXi5nTkM9fA2",
    market: "SOL",
    dir: "long",
    entry,
    tp: +(entry * 1.1).toFixed(3),
    sl: +(entry * 0.94).toFixed(3),
    horizonSecs: 24 * 3600,
    note: "Reclaimed the weekly open on volume. Invalid below the range low.",
    createdAt: new Date(now).toISOString(),
    slot: 389_123_456,
    expiresAt: new Date(now + 24 * 3600_000).toISOString(),
    status: "open",
    exitPrice: null,
    exitAt: null,
    returnPct: 2.45,
    markPrice: +(entry * 1.0245).toFixed(3),
    takes: 12,
    takersVolumeUsd: 48_210,
    specimen: true,
  };
}
