// Response assembly for the read endpoints (feed, call detail, caller page, leaderboard).
import type { Bar, CallDetailResponse, CallsPage, CallView, CallerResponse, CallerStats, LeaderboardResponse } from "@/lib/types";
import { getBuilderInfo } from "./flight";
import { notFound, type DemoMode } from "./http";
import { getCachedMarks, getMarkBars, timeframeFor, type Timeframe } from "./phoenix";
import { callerStats, rankCallers, type LeaderboardSort } from "./score";
import { freshen } from "./settle";
import {
  allCalls,
  callsByCaller,
  countLiveCalls,
  getCall,
  getProfiles,
  listCalls,
  saveBuilderFlag,
  takesForCall,
  toCallView,
  type CallRow,
  type ListCallsQuery,
} from "./store";

async function marks(): Promise<Map<string, number>> {
  return getCachedMarks().catch(() => new Map<string, number>());
}

export async function viewRows(rows: CallRow[]): Promise<CallView[]> {
  const mk = await marks();
  return rows.map((r) => toCallView(r, mk.get(r.market)));
}

// ---------------------------------------------------------------- the example fill

/**
 * ERRATA 2026-12-04 22:20, "never an empty first impression": while the LIVE tape holds fewer than
 * this many calls, a read with no demo flag (`DemoMode` "fill") shows the live rows first and the
 * seeded demo rows after them. From this many on, the demo rows go away by themselves.
 */
export const FILL_BELOW = 6;

/** True when a "fill" read appends the demo segment. One COUNT on the live rows. */
export async function fillsWithExamples(mode: DemoMode): Promise<boolean> {
  return mode === "fill" && (await countLiveCalls()) < FILL_BELOW;
}

/**
 * A page of the tape. `fill` is true when the demo rows on it (if any) are the example segment:
 * every one of them after every live row, to be printed under the example rule. When it is false
 * any demo row is demo mode's (?demo=1 / SHOW_DEMO=1), mixed in by time as it always was.
 */
export interface FeedPage extends CallsPage {
  fill: boolean;
}

/**
 * The example segment's cursors carry this prefix; a live cursor never does (its body is base64url,
 * which has no "."). `DEMO_CURSOR` alone is "the example segment, from its first row".
 */
export const DEMO_CURSOR = "D.";

const demoCursor = (inner: string | null) => (inner == null ? null : `${DEMO_CURSOR}${inner}`);

/**
 * The tape, newest first, keyset-paginated. In "fill" mode it is two segments read back to back —
 * the live rows, then the example rows — and a cursor names its segment, so paging never repeats
 * or drops a row: a live cursor resumes the live rows and spills into the examples once they run
 * out; a `D.` cursor resumes the examples. Filters (caller, market, status) apply to both.
 */
export async function feedPage(q: Omit<ListCallsQuery, "demo">, mode: DemoMode = "off"): Promise<FeedPage> {
  const limit = Math.max(1, Math.min(100, q.limit));
  const cursor = q.cursor ?? null;
  const inDemo = cursor?.startsWith(DEMO_CURSOR) ?? false;

  if (mode !== "fill") {
    // A segment cursor outside fill mode: the live rows it followed are done, and this mode has no
    // example segment to resume, so the read is over rather than restarting from the top.
    if (inDemo) return { calls: [], nextCursor: null, fill: false };
    const { rows, nextCursor } = await listCalls({ ...q, limit, demo: mode === "on" });
    return { calls: await viewRows(rows), nextCursor, fill: false };
  }

  // Resuming the example segment: it was opened on an earlier page, so it continues even if the
  // live tape has since reached FILL_BELOW (the reader is already below the rule).
  if (inDemo) {
    const inner = cursor!.slice(DEMO_CURSOR.length) || null;
    const ex = await listCalls({ ...q, limit, cursor: inner, demo: "only" });
    return { calls: await viewRows(ex.rows), nextCursor: demoCursor(ex.nextCursor), fill: true };
  }

  const [live, fill] = await Promise.all([listCalls({ ...q, limit, cursor, demo: false }), fillsWithExamples(mode)]);
  if (!fill || live.nextCursor) {
    return { calls: await viewRows(live.rows), nextCursor: live.nextCursor, fill };
  }
  // The live rows ran out on this page: the examples follow at once, in the same page if it has
  // room, otherwise from the next one. They start from their own top: the live cursor marks a place
  // among the live rows and says nothing about where the examples are (they may be newer).
  const room = limit - live.rows.length;
  if (room === 0) {
    const peek = await listCalls({ ...q, limit: 1, cursor: null, demo: "only" });
    return { calls: await viewRows(live.rows), nextCursor: peek.rows.length ? DEMO_CURSOR : null, fill };
  }
  const ex = await listCalls({ ...q, limit: room, cursor: null, demo: "only" });
  return { calls: await viewRows([...live.rows, ...ex.rows]), nextCursor: demoCursor(ex.nextCursor), fill };
}

/**
 * Callers ranked from one set of rows: per wallet, `callerStats` over that wallet's rows only.
 * The example segment is ranked from the demo rows alone, so a demo row never touches a live
 * caller's numbers.
 */
async function rankRows(rows: CallRow[], sort: LeaderboardSort): Promise<{ ranked: CallerStats[]; byCaller: Map<string, CallView[]> }> {
  const views = await viewRows(rows);
  const byCaller = new Map<string, CallView[]>();
  for (const v of views) {
    const list = byCaller.get(v.caller);
    if (list) list.push(v);
    else byCaller.set(v.caller, [v]);
  }
  const profiles = await getProfiles([...byCaller.keys()]);
  const stats: CallerStats[] = [...byCaller.entries()].map(([w, cs]) => callerStats(w, cs, profiles.get(w)?.builderRegistered ?? false));
  return { ranked: rankCallers(stats, sort), byCaller };
}

/**
 * The board, in three modes. "fill": every live caller ranked on live rows, then (while the live
 * tape is thin) the demo callers ranked on demo rows, after the last live caller; a wallet already
 * on the live board is never repeated below. `byCaller` maps each wallet to the rows it was ranked on.
 */
export async function rankedBoard(
  sort: LeaderboardSort,
  mode: DemoMode,
): Promise<{ callers: CallerStats[]; fill: boolean; byCaller: Map<string, CallView[]> }> {
  if (mode !== "fill") {
    const { ranked, byCaller } = await rankRows(await allCalls(mode === "on"), sort);
    return { callers: ranked, fill: false, byCaller };
  }
  const [liveRows, fill] = await Promise.all([allCalls(false), fillsWithExamples(mode)]);
  const live = await rankRows(liveRows, sort);
  if (!fill) return { callers: live.ranked, fill, byCaller: live.byCaller };
  const ex = await rankRows(await allCalls("only"), sort);
  const examples = ex.ranked.filter((s) => !live.byCaller.has(s.wallet));
  const byCaller = new Map(live.byCaller);
  for (const s of examples) byCaller.set(s.wallet, ex.byCaller.get(s.wallet) ?? []);
  return { callers: [...live.ranked, ...examples], fill, byCaller };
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

/**
 * One wallet's scorecard. "on": its rows, demo included (demo mode). "off": its live rows only.
 * "fill": its live rows; a wallet with no live row at all shows its demo rows, which is what makes
 * a seeded caller's page (reached from an example row) a page and not an empty statement — those
 * stats come from demo rows alone and carry `demo`, so the statement is overprinted DEMO.
 */
export async function callerPage(wallet: string, mode: DemoMode): Promise<CallerResponse> {
  const [all, registered] = await Promise.all([callsByCaller(wallet, mode !== "off"), builderFlag(wallet)]);
  const live = all.filter((r) => !r.demo);
  const rows = mode === "on" ? all : mode === "off" || live.length > 0 ? live : all;
  const calls = await viewRows(rows);
  return { stats: callerStats(wallet, calls, registered), calls };
}

/** The leaderboard response; `fill` as in `FeedPage`: demo callers, if any, follow every live one. */
export interface BoardPage extends LeaderboardResponse {
  fill: boolean;
}

export async function leaderboard(sort: LeaderboardSort, limit: number, mode: DemoMode): Promise<BoardPage> {
  const { callers, fill } = await rankedBoard(sort, mode);
  return { callers: callers.slice(0, limit), fill };
}

export interface CallDetail extends CallDetailResponse {
  timeframe: Timeframe;
}

/**
 * One call and its caller, read once and in parallel (app10, perf-02). The row is read once
 * (it was read twice: here and again inside freshCall), and the marks, the caller's rows, the
 * takes, the profile and the chart bars no longer wait on the re-score: a call's range is set by
 * its stamp and its expiry, which a re-score never changes.
 */
async function callHead(id: string) {
  const [head, mk] = await Promise.all([getCall(id), marks()]);
  if (!head) throw notFound("Call not found");
  return { head, mk };
}

/**
 * The receipt without its chart bars, and the bars as a promise of their own (r18, PERF18-F3). The
 * bar read starts as soon as the call's range is known and runs beside the receipt's own reads, as
 * before, but nothing here waits on it: the /c page streams the receipt as soon as these reads land
 * and the chart in its own boundary when the bars do. Non-final candle chunks are cached 15 s, so a
 * cold open receipt used to hold its whole body for a live Phoenix read (up to the page's 2.5 s
 * budget). The bars promise never rejects: a failed read is no bars, as callDetail has always said.
 */
export async function callDetailParts(id: string): Promise<{
  detail: Omit<CallDetail, "bars">;
  /**
   * An open or pending call's checked read (r19, PERF18-F3 follow-up): re-scored against Phoenix's
   * candles and priced at its live mark. `detail` is then the row as it was last scored, with no
   * mark (`markPrice` null, never a stand-in), so the receipt streams before Phoenix answers and
   * the page says it is still reading the mark. null for a settled call, whose `detail` is final.
   */
  fresh: Promise<Omit<CallDetail, "bars">> | null;
  bars: Promise<Bar[]>;
}> {
  // The marks (Phoenix's stats feed, cached 10 s) are read beside the row, but only an open or
  // pending call waits for them: they are its live return and mark price. A settled call's view,
  // its caller's stats (settled calls only) and the re-score (which stores only a final result)
  // never use a mark, so a settled receipt never waits on Phoenix at all. An open one no longer
  // does either: its stats read and its re-score run behind the receipt, on `fresh`.
  const mkP = marks();
  const head = await getCall(id);
  if (!head) throw notFound("Call not found");
  const start = head.createdAt.getTime();
  const span = head.expiresAt.getTime() - start;
  const pad = Math.max(30 * 60_000, span * 0.1);
  const from = start - pad;
  const to = Math.min(Date.now(), head.expiresAt.getTime() + pad);
  const timeframe = timeframeFor(to - from);
  const bars = getMarkBars(head.market, from, to, timeframe).catch((): Bar[] => []);
  const checks = head.status === "open" || head.status === "pending";
  // started before the database reads below, so Phoenix and the database answer side by side
  const rowP = checks ? freshen(head) : null;
  const [callerRows, takes, profiles] = await Promise.all([
    callsByCaller(head.caller, head.demo),
    takesForCall(head.id),
    getProfiles([head.caller]),
  ]);
  const registered = profiles.get(head.caller)?.builderRegistered ?? false;
  const view = (row: CallRow, mark?: number): Omit<CallDetail, "bars"> => {
    const call = toCallView(row, mark);
    const callerViews = callerRows.map((r) => (r.id === row.id ? call : toCallView(r)));
    return { call, caller: callerStats(row.caller, callerViews, registered), takes, timeframe };
  };
  if (!rowP) return { detail: view(head), fresh: null, bars };
  const fresh = rowP.then(async (row) => {
    const live = row.status === "open" || row.status === "pending";
    return view(row, live ? (await mkP).get(row.market) : undefined);
  });
  // a reader that only races it (the page) must not leave a failed read unhandled
  fresh.catch(() => {});
  return { detail: view(head), fresh, bars };
}

/** The whole detail, bars included: what /api/calls/<id> serves (the client's poll). */
export async function callDetail(id: string): Promise<CallDetail> {
  const { detail, fresh, bars } = await callDetailParts(id);
  return { ...(fresh ? await fresh : detail), bars: await bars };
}

/**
 * What a share card prints: the call and its caller's stats, without the takes and the chart bars
 * callDetail also fetches (app10, perf-06). A cold unfurl no longer waits on Phoenix candles.
 */
export async function callCard(id: string): Promise<Pick<CallDetail, "call" | "caller">> {
  const { head, mk } = await callHead(id);
  const [row, callerRows, profiles] = await Promise.all([
    freshen(head, mk.get(head.market)),
    callsByCaller(head.caller, head.demo),
    getProfiles([head.caller]),
  ]);
  const call = toCallView(row, mk.get(row.market));
  const registered = profiles.get(row.caller)?.builderRegistered ?? false;
  const callerViews = callerRows.map((r) => (r.id === row.id ? call : toCallView(r, mk.get(r.market))));
  return { call, caller: callerStats(row.caller, callerViews, registered) };
}
