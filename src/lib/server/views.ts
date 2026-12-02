// Response assembly for the read endpoints (feed, call detail, caller page, leaderboard).
import type { Bar, CallDetailResponse, CallView, CallerResponse, CallerStats, LeaderboardResponse } from "@/lib/types";
import { getBuilderInfo } from "./flight";
import { notFound } from "./http";
import { getCachedMarks, getMarkBars, timeframeFor, type Timeframe } from "./phoenix";
import { callerStats, rankCallers, type LeaderboardSort } from "./score";
import { freshCall } from "./settle";
import { allCalls, callsByCaller, getCall, getProfiles, listCalls, saveBuilderFlag, takesForCall, toCallView, type CallRow } from "./store";

async function marks(): Promise<Map<string, number>> {
  return getCachedMarks().catch(() => new Map<string, number>());
}

export async function viewRows(rows: CallRow[]): Promise<CallView[]> {
  const mk = await marks();
  return rows.map((r) => toCallView(r, mk.get(r.market)));
}

export async function feedPage(q: Parameters<typeof listCalls>[0]) {
  const { rows, nextCursor } = await listCalls(q);
  return { calls: await viewRows(rows), nextCursor };
}

/** On-chain builder flag for a wallet, mirrored into `profiles` so the leaderboard can show it. */
async function builderFlag(wallet: string): Promise<boolean> {
  const info = await getBuilderInfo(wallet).catch(() => undefined);
  if (info === undefined) {
    const p = (await getProfiles([wallet])).get(wallet);
    return p?.builderRegistered ?? false;
  }
  const registered = !!info?.active;
  const prev = (await getProfiles([wallet])).get(wallet);
  if (!prev || prev.builderRegistered !== registered || prev.builderFeeBps !== (info?.feeBps ?? null)) {
    await saveBuilderFlag(wallet, registered, info?.feeBps ?? null).catch(() => {});
  }
  return registered;
}

export async function callerPage(wallet: string, demo: boolean): Promise<CallerResponse> {
  const [rows, registered] = await Promise.all([callsByCaller(wallet, demo), builderFlag(wallet)]);
  const calls = await viewRows(rows);
  return { stats: callerStats(wallet, calls, registered), calls };
}

export async function leaderboard(sort: LeaderboardSort, limit: number, demo: boolean): Promise<LeaderboardResponse> {
  const rows = await allCalls(demo);
  const views = await viewRows(rows);
  const byCaller = new Map<string, CallView[]>();
  for (const v of views) {
    const list = byCaller.get(v.caller);
    if (list) list.push(v);
    else byCaller.set(v.caller, [v]);
  }
  const profiles = await getProfiles([...byCaller.keys()]);
  const stats: CallerStats[] = [...byCaller.entries()].map(([w, cs]) => callerStats(w, cs, profiles.get(w)?.builderRegistered ?? false));
  return { callers: rankCallers(stats, sort).slice(0, limit) };
}

export interface CallDetail extends CallDetailResponse {
  timeframe: Timeframe;
}

export async function callDetail(id: string): Promise<CallDetail> {
  const head = await getCall(id);
  if (!head) throw notFound("Call not found");
  const mk = await marks();
  const row = (await freshCall(id, mk.get(head.market))) ?? head;
  const call = toCallView(row, mk.get(row.market));

  const start = row.createdAt.getTime();
  const span = row.expiresAt.getTime() - start;
  const pad = Math.max(30 * 60_000, span * 0.1);
  const from = start - pad;
  const to = Math.min(Date.now(), row.expiresAt.getTime() + pad);
  const timeframe = timeframeFor(to - from);
  const [callerRows, takes, bars] = await Promise.all([
    callsByCaller(row.caller, row.demo),
    takesForCall(row.id),
    getMarkBars(row.market, from, to, timeframe).catch((): Bar[] => []),
  ]);
  const registered = (await getProfiles([row.caller])).get(row.caller)?.builderRegistered ?? false;
  const callerViews = callerRows.map((r) => (r.id === row.id ? call : toCallView(r, mk.get(r.market))));
  return { call, caller: callerStats(row.caller, callerViews, registered), takes, bars, timeframe };
}
