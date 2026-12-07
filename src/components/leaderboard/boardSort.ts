import { sortSegments } from "@/components/ui/ExampleRule";
import type { CallerStats } from "@/lib/types";

/**
 * The board's sorts (DESIGN §8.2). Each reorders what the server sent; none may drop the server's
 * first rule (score.ts rankCallers): a caller with a settled call ranks above a caller with none.
 */
export const SORTS = [
  { key: "total", label: "Total return", get: (s: CallerStats) => s.totalReturnPct },
  { key: "win", label: "Win rate", get: (s: CallerStats) => s.winRate ?? -1 },
  { key: "avg", label: "Avg / call", get: (s: CallerStats) => s.avgReturnPct ?? -1e9 },
  { key: "volume", label: "Copied volume", get: (s: CallerStats) => s.followersVolumeUsd },
] as const;
export type SortKey = (typeof SORTS)[number]["key"];

/**
 * Settled first, then the sort's figure, highest first (ERRATA 2026-12-07 15:19). A plain
 * get(b) − get(a) put a caller with only open calls (total 0) above every settled caller with a
 * negative total, and an open-only caller with copies on top of Copied volume. Ties keep the order
 * the server sent (Array.prototype.sort is stable), so its own tie-breaks hold.
 */
export function settledFirst(get: (s: CallerStats) => number) {
  return (a: CallerStats, b: CallerStats) => Number(b.settled > 0) - Number(a.settled > 0) || get(b) - get(a);
}

/** The board's rows under one sort: each segment (live, then the example fill) sorted on its own. */
export function orderBoard(rows: readonly CallerStats[], fill: boolean, sort: SortKey): CallerStats[] {
  const get = SORTS.find((s) => s.key === sort)!.get;
  return sortSegments(rows, fill, settledFirst(get));
}
