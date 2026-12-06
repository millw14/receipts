// Browser-side client for the Receipts API (src/app/api/**).
// Shapes come from src/lib/types.ts, the contract both sides import.

import type {
  ApiError,
  Bar,
  BuildCallRequest,
  BuildTakeRequest,
  BuildTakeResponse,
  BuildTxResponse,
  CallDetailResponse,
  CallerResponse,
  CallsPage,
  CallView,
  LeaderboardResponse,
  MarketView,
  SendResponse,
  TakeQuote,
  TakeView,
  VerifyResponse,
} from "@/lib/types";
import { demoParam } from "./demo";

export class ApiErr extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Reads carry the tab's demo choice (./demo.ts): `demo=1` in demo mode, `demo=0` for live rows
 * only, nothing otherwise — then the API prints the seeded rows after the live ones while the live
 * tape is thin, and says so with `fill` (ERRATA 2026-12-04 22:20). Demo rows are labelled DEMO.
 */
function demoQs(qs = new URLSearchParams()): URLSearchParams {
  const d = demoParam();
  if (d) qs.set("demo", d);
  return qs;
}
const withQs = (path: string, qs: URLSearchParams) => (qs.size ? `${path}?${qs}` : path);

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    // The API's Cache-Control is written for the CDN (s-maxage + stale-while-revalidate). A
    // browser applied that SWR too and answered every poll from its disk cache with the PREVIOUS
    // response, so the marks rail, the ticket's estimate and /new's mark check were one poll
    // older than they looked (app10, perf audit). useApi keeps its own cache; reads skip the
    // browser's. The CDN still caches.
    cache: "no-store",
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = (body as ApiError | null)?.error ?? `${res.status} ${res.statusText}`;
    throw new ApiErr(msg, res.status);
  }
  return body as T;
}

const post = <T>(path: string, body: unknown) => req<T>(path, { method: "POST", body: JSON.stringify(body) });

// ── reads ────────────────────────────────────────────────────────────

export async function fetchMarkets(): Promise<MarketView[]> {
  return (await req<{ markets: MarketView[] }>("/api/markets")).markets ?? [];
}

/**
 * A page of the tape. `fill`: the demo rows on it are the example segment — every one after every
 * live row — and the tape prints the example rule above the first. False in demo mode (?demo=1),
 * where demo rows are mixed in by time and need no rule.
 */
export interface FeedPage extends CallsPage {
  fill: boolean;
}

export async function fetchFeed(
  q: { caller?: string; market?: string; status?: "open" | "settled"; limit?: number; cursor?: string | null } = {},
): Promise<FeedPage> {
  const qs = demoQs();
  if (q.caller) qs.set("caller", q.caller);
  if (q.market) qs.set("market", q.market);
  if (q.status) qs.set("status", q.status);
  if (q.limit) qs.set("limit", String(q.limit));
  if (q.cursor) qs.set("cursor", q.cursor);
  const body = await req<Partial<FeedPage>>(withQs("/api/calls", qs));
  return { calls: body.calls ?? [], nextCursor: body.nextCursor ?? null, fill: body.fill === true };
}

export type CallDetail = CallDetailResponse;

export async function fetchCall(id: string): Promise<CallDetail> {
  const body = await req<CallDetailResponse>(withQs(`/api/calls/${encodeURIComponent(id)}`, demoQs()));
  return { ...body, takes: body.takes ?? [], bars: body.bars ?? [] };
}

export type CallerDetail = CallerResponse;

export async function fetchCaller(wallet: string): Promise<CallerDetail> {
  const body = await req<CallerResponse>(withQs(`/api/callers/${encodeURIComponent(wallet)}`, demoQs()));
  return { stats: body.stats, calls: body.calls ?? [] };
}

/** The board. `fill` as in `FeedPage`: demo callers, if any, are the example segment after every live one. */
export interface Board {
  callers: LeaderboardResponse["callers"];
  fill: boolean;
}

export async function fetchLeaderboard(limit = 100): Promise<Board> {
  const qs = demoQs(new URLSearchParams({ limit: String(limit) }));
  const body = await req<Partial<Board>>(withQs("/api/leaderboard", qs));
  return { callers: body.callers ?? [], fill: body.fill === true };
}

export async function fetchCandles(symbol: string, from: number, to: number): Promise<Bar[]> {
  const qs = new URLSearchParams({ from: String(from), to: String(to) });
  return (await req<{ bars: Bar[] }>(`/api/candles/${encodeURIComponent(symbol)}?${qs}`)).bars ?? [];
}

export const verifyWallet = (wallet: string) => req<VerifyResponse>(`/api/verify/${encodeURIComponent(wallet)}`);

export interface RepairResult {
  repaired: string[] | number;
  failed: string[] | number;
  verify: VerifyResponse;
}
/** Index on-chain calls that are missing from our index, then re-verify. */
export const repairWallet = (wallet: string) =>
  req<RepairResult>(`/api/verify/${encodeURIComponent(wallet)}`, { method: "POST", body: "{}" });

export interface BuilderStatus {
  wallet: string;
  registered: boolean;
  builder: { feeBps: number; traderKey: string; active: boolean } | null;
}
export const builderStatus = (wallet: string) => req<BuilderStatus>(`/api/builders/${encodeURIComponent(wallet)}`);

// ── writes ───────────────────────────────────────────────────────────

export interface BuildCallResponse extends BuildTxResponse {
  /** network + priority fee for this tx, SOL */
  feeSol: number;
  /** one-time rent for the caller's on-chain ledger page (0 once it exists) */
  rentSol: number;
  /** ledger account this call is also written to, when the ledger program is configured */
  ledger: string | null;
  /** Phoenix mark at build time (the receipt's entry is the mark when it lands) */
  mark: number;
}
export const buildCall = (r: BuildCallRequest) => post<BuildCallResponse>("/api/calls/build", r);

export async function confirmCall(sig: string): Promise<CallView> {
  return (await post<{ call: CallView }>("/api/calls/confirm", { sig })).call;
}

export const quoteTake = (r: { callId: string; taker: string | null; marginUsd: number; leverage: number }) =>
  post<TakeQuote>("/api/takes/quote", r);

export const buildTake = (r: BuildTakeRequest) => post<BuildTakeResponse>("/api/takes/build", r);

export async function confirmTake(sig: string, callId: string, extra: { marginUsd?: number; leverage?: number } = {}) {
  return (await post<{ take: TakeView }>("/api/takes/confirm", { sig, callId, ...extra })).take;
}

export interface BuildBuilderResponse {
  txs: string[];
  /** "onboard": create the Phoenix trader account first, then build again; "register": registers the builder */
  step: "onboard" | "register";
  feeBps: number;
  feeCapBps: number | null;
  costSol: number;
}
export const buildBuilder = (wallet: string, feeBps?: number) =>
  post<BuildBuilderResponse>("/api/builders/build", feeBps == null ? { wallet } : { wallet, feeBps });

/** Relay a wallet-signed transaction through our RPC; resolves once confirmed. */
export async function relay(txBase64: string): Promise<string> {
  const body = await post<SendResponse>("/api/send", { tx: txBase64 });
  if (!body?.sig) throw new ApiErr("Relay returned no signature", 502);
  return body.sig;
}
