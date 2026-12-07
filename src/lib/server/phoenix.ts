// Phoenix perps market data: markets, mark price, mark-price candles, books, trader state.
// Plain fetch against the public REST API (https://perp-api.phoenix.trade) with
// timeouts, 429/5xx backoff that honours Retry-After, and in-process caching.
import type { Bar, MarketView } from "@/lib/types";
import { cached, lru, sleep } from "./cache";

export const PHOENIX_API_URL = (process.env.PHOENIX_API_URL ?? "https://perp-api.phoenix.trade").replace(/\/+$/, "");

export class PhoenixApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown,
  ) {
    super(message);
    this.name = "PhoenixApiError";
  }
}

interface PhxInit {
  method?: "GET" | "POST";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
  /** retries for 429 / 5xx / network errors. Use 0 for non-idempotent POSTs. */
  retries?: number;
}

const backoff = (attempt: number) => Math.min(8000, 400 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);

export async function phx<T>(path: string, init: PhxInit = {}): Promise<T> {
  const retries = init.retries ?? 3;
  const qs = init.query
    ? Object.entries(init.query)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join("&")
    : "";
  const url = `${PHOENIX_API_URL}${path}${qs ? `?${qs}` : ""}`;
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(init.timeoutMs ?? 12_000),
        cache: "no-store",
      });
    } catch (e) {
      if (attempt <= retries) {
        await sleep(backoff(attempt));
        continue;
      }
      throw new PhoenixApiError(`Phoenix API unreachable (${(e as Error)?.message ?? e})`, 503);
    }
    if ((res.status === 429 || res.status >= 500) && attempt <= retries) {
      const ra = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : backoff(attempt));
      continue;
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!res.ok) {
      const msg = (body as { error?: string } | null)?.error ?? `HTTP ${res.status}`;
      throw new PhoenixApiError(`Phoenix: ${msg}`, res.status, body);
    }
    return body as T;
  }
}

// ---------------------------------------------------------------- markets

export interface RawMarket {
  symbol: string;
  displayName?: string | null;
  assetId: number;
  marketStatus: "uninitialized" | "active" | "postOnly" | "paused" | "closed" | "tombstoned";
  marketPubkey: string;
  tickSize: number;
  baseLotsDecimals: number;
  takerFee: number; // fraction, e.g. 0.00035 = 3.5 bps
  makerFee: number;
  isolatedOnly: boolean;
  leverageTiers: { maxLeverage: number; maxSizeBaseLots: number }[];
  riskFactors: { maintenance?: number; maintenanceBps?: number | null; upnlBps?: number | null };
  commodityMetadata?: { status?: "active" | "afterHours" | "reopen"; isAfterHours?: boolean } | null;
  metadata?: {
    name?: string | null;
    assetClass?: "crypto" | "equities" | "commodities" | "other" | null;
    logoUri?: string | null;
  } | null;
}

interface RawStat {
  symbol: string;
  mark_price: number | null;
  prev_day_mark_price: number | null;
  day_volume_usd: number | null;
}

const FX = /^(EUR|GBP|USD|JPY|AUD|CAD|CHF|NZD|CNH|MXN|SGD|HKD|KRW|BRL)(EUR|GBP|USD|JPY|AUD|CAD|CHF|NZD|CNH|MXN|SGD|HKD|KRW|BRL)$/;

export function assetClassOf(m: Pick<RawMarket, "symbol" | "metadata">): MarketView["assetClass"] {
  const c = m.metadata?.assetClass;
  if (c === "crypto" || c === "equities" || c === "commodities") return c;
  if (FX.test(m.symbol.toUpperCase())) return "fx";
  return "other";
}

/**
 * The market-hours check: Phoenix trades a market only while its status is "active" (postOnly,
 * paused, closed and the rest take no market orders). buildCallTx and the copy ticket refuse a market
 * that fails it; the index closes a call flat when its market fails it as the entry is locked.
 */
export function isTrading(m: Pick<RawMarket, "marketStatus">): boolean {
  return m.marketStatus === "active";
}

export function maxLeverageOf(m: Pick<RawMarket, "leverageTiers">): number {
  return m.leverageTiers.reduce((a, t) => Math.max(a, t.maxLeverage), 1);
}

/** Market config is near-static: 5 min cache. */
export function getMarketConfigs(): Promise<RawMarket[]> {
  return cached("phx:markets", 5 * 60_000, () => phx<RawMarket[]>("/v1/view/exchange/markets"));
}

/** Case-insensitive lookup; also accepts display names ("BONK" for "kBONK") and "-PERP" suffixes. */
export async function getMarketConfig(symbol: string): Promise<RawMarket | null> {
  const want = symbol.trim().toUpperCase().replace(/-PERP$/, "");
  const all = await getMarketConfigs();
  return (
    all.find((m) => m.symbol.toUpperCase() === want) ??
    all.find((m) => (m.displayName ?? "").toUpperCase() === want) ??
    null
  );
}

async function getMarketStats(): Promise<Map<string, RawStat>> {
  return cached("phx:stats", 10_000, async () => {
    const r = await phx<{ markets: RawStat[] }>("/v1/markets/stats/latest");
    return new Map(r.markets.map((s) => [s.symbol, s]));
  });
}

export function toMarketView(m: RawMarket, s?: RawStat): MarketView {
  const mark = s?.mark_price ?? null;
  const prev = s?.prev_day_mark_price ?? null;
  const afterHours = m.commodityMetadata?.status === "afterHours" || !!m.commodityMetadata?.isAfterHours;
  return {
    symbol: m.symbol,
    name: m.metadata?.name ?? m.displayName ?? m.symbol,
    assetClass: assetClassOf(m),
    logoUri: m.metadata?.logoUri ?? null,
    markPrice: mark,
    change24hPct: mark != null && prev ? ((mark - prev) / prev) * 100 : null,
    maxLeverage: maxLeverageOf(m),
    open: isTrading(m),
    afterHours,
    volume24hUsd: s?.day_volume_usd ?? null,
  };
}

/** All markets as MarketView, most-traded first. ~15 s cache (stats refresh every 10 s). */
export function listMarkets(): Promise<MarketView[]> {
  return cached("phx:marketViews", 15_000, async () => {
    const [configs, stats] = await Promise.all([getMarketConfigs(), getMarketStats()]);
    return configs
      .filter((m) => m.marketStatus !== "tombstoned" && m.marketStatus !== "uninitialized")
      .map((m) => toMarketView(m, stats.get(m.symbol)))
      .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0));
  });
}

/** Latest marks for all markets from the cached stats feed (≤10 s old). */
export async function getCachedMarks(): Promise<Map<string, number>> {
  const stats = await getMarketStats();
  const out = new Map<string, number>();
  for (const [k, v] of stats) if (v.mark_price != null) out.set(k, v.mark_price);
  return out;
}

// ---------------------------------------------------------------- mark price

export interface MarkPrice {
  symbol: string;
  price: number;
  /** Solana slot of the mark price update */
  slot: number;
}

/** Fresh mark price (uncached) with the slot it was observed at. */
export async function getMarkPrice(symbol: string): Promise<MarkPrice> {
  const r = await phx<{ slot: number; symbol: string; markPrice: { price: number; slot: number } | null }>(
    `/v1/market/${encodeURIComponent(symbol)}/mark-price`,
    { timeoutMs: 8_000 },
  );
  if (!r.markPrice || !(r.markPrice.price > 0)) throw new PhoenixApiError(`No mark price for ${symbol}`, 404);
  return { symbol: r.symbol, price: r.markPrice.price, slot: r.markPrice.slot ?? r.slot };
}

// ---------------------------------------------------------------- candles

export const TIMEFRAMES = { "1m": 60_000, "5m": 300_000, "15m": 900_000, "30m": 1_800_000, "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000 } as const;
export type Timeframe = keyof typeof TIMEFRAMES;

interface RawBar {
  time: number;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  markOpen?: number | null;
  markHigh?: number | null;
  markLow?: number | null;
  markClose?: number | null;
  isFinal?: boolean;
}
interface CandlesResponse {
  bars: RawBar[];
  page?: { hasMore: boolean; nextCursor?: string | null };
}

const BARS_PER_CHUNK = 360;
const finalChunks = lru<Bar[]>("phx:candleChunks", 3000);

function toBar(b: RawBar): Bar | null {
  const o = b.markOpen ?? b.open;
  const h = b.markHigh ?? b.high;
  const l = b.markLow ?? b.low;
  const c = b.markClose ?? b.close;
  if (o == null || h == null || l == null || c == null) return null;
  return { t: b.time, o, h, l, c };
}

async function fetchRange(symbol: string, tf: Timeframe, from: number, to: number): Promise<{ bars: Bar[]; allFinal: boolean }> {
  const bars: Bar[] = [];
  let allFinal = true;
  let cursor: string | null | undefined;
  for (let page = 0; page < 20; page++) {
    const r = await phx<CandlesResponse>(`/v1/candles_v2/${encodeURIComponent(symbol)}`, {
      query: cursor ? { cursor } : { timeframe: tf, from, to, limit: 1000, includePartial: true },
    });
    for (const raw of r.bars ?? []) {
      if (raw.isFinal === false) allFinal = false;
      const b = toBar(raw);
      if (b) bars.push(b);
    }
    if (!r.page?.hasMore || !r.page.nextCursor) break;
    cursor = r.page.nextCursor;
  }
  return { bars, allFinal };
}

async function getChunk(symbol: string, tf: Timeframe, chunkStart: number): Promise<Bar[]> {
  const tfMs = TIMEFRAMES[tf];
  const chunkEnd = chunkStart + BARS_PER_CHUNK * tfMs;
  const key = `${symbol}|${tf}|${chunkStart}`;
  const hit = finalChunks.get(key);
  if (hit) return hit;
  // Chunks still receiving bars get a short TTL; fully-closed, final chunks are immutable.
  return cached(`phx:chunk:${key}`, 15_000, async () => {
    const { bars, allFinal } = await fetchRange(symbol, tf, chunkStart, chunkEnd);
    if (allFinal && chunkEnd <= Date.now() - tfMs) finalChunks.set(key, bars);
    return bars;
  });
}

/**
 * Mark-price OHLC bars (markOpen/High/Low/Close; trade OHLC as fallback) with open
 * time t in [fromMs, toMs). Served from aligned 360-bar chunks; closed chunks are
 * cached for the life of the process.
 */
export async function getMarkBars(symbol: string, fromMs: number, toMs: number, tf: Timeframe = "1m"): Promise<Bar[]> {
  const tfMs = TIMEFRAMES[tf];
  const chunkMs = BARS_PER_CHUNK * tfMs;
  const now = Date.now();
  toMs = Math.min(toMs, now + tfMs);
  if (!(toMs > fromMs)) return [];
  const first = Math.floor(fromMs / chunkMs) * chunkMs;
  const starts: number[] = [];
  for (let s = first; s < toMs; s += chunkMs) starts.push(s);
  if (starts.length > 60) throw new PhoenixApiError("Candle range too large for this timeframe", 400);
  const chunks: Bar[][] = [];
  // a few at a time to stay polite with the API
  for (let i = 0; i < starts.length; i += 4) {
    chunks.push(...(await Promise.all(starts.slice(i, i + 4).map((s) => getChunk(symbol, tf, s)))));
  }
  const seen = new Set<number>();
  const out: Bar[] = [];
  for (const b of chunks.flat()) {
    if (b.t < fromMs || b.t >= toMs || seen.has(b.t)) continue;
    seen.add(b.t);
    out.push(b);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Pick a chart timeframe that keeps a range under ~1500 bars. */
export function timeframeFor(spanMs: number): Timeframe {
  if (spanMs <= 24 * 3600_000) return "1m";
  if (spanMs <= 5 * 86_400_000) return "5m";
  if (spanMs <= 15 * 86_400_000) return "15m";
  return "1h";
}

// ---------------------------------------------------------------- order book

export interface Book {
  bids: [number, number][]; // [price, base size], best first
  asks: [number, number][];
  mid: number | null;
  slot: number;
}

export function getBook(symbol: string): Promise<Book> {
  return cached(`phx:book:${symbol}`, 2_000, () => phx<Book>(`/v1/view/orderbook/${encodeURIComponent(symbol)}`, { timeoutMs: 8_000 }));
}

// ---------------------------------------------------------------- trader state

interface RawTraderState {
  authority: string;
  snapshot: {
    capabilities?: { state?: string; capabilities?: { placeMarketOrder?: { immediate?: boolean } } };
    takerFeeOverrideMultiplier?: number;
    subaccounts: {
      subaccountIndex: number;
      collateral: string;
      margin?: { withdrawableQuoteCollateral?: { ui: string } };
    }[];
  };
}

export interface TraderStateLite {
  /** a Phoenix trader account exists for this authority (pda index 0) */
  exists: boolean;
  state: string;
  canTrade: boolean;
  /** multiplier on the market taker fee (referral/promo discounts); 1 when unknown */
  takerFeeMultiplier: number;
  /** cross-margin (subaccount 0) USDC that can be moved, in USD */
  crossAvailableUsd: number;
  isolatedSubaccounts: number;
}

export async function getTraderState(authority: string): Promise<TraderStateLite> {
  const r = await phx<RawTraderState>(`/v1/trader/state/${encodeURIComponent(authority)}`, { timeoutMs: 10_000 });
  const subs = r.snapshot?.subaccounts ?? [];
  const cross = subs.find((s) => s.subaccountIndex === 0);
  const state = r.snapshot?.capabilities?.state ?? (subs.length ? "unknown" : "uninitialized");
  const withdrawable = cross?.margin?.withdrawableQuoteCollateral?.ui;
  const crossAvailableUsd = withdrawable != null ? Number(withdrawable) : cross ? Number(cross.collateral) / 1e6 : 0;
  const mult = r.snapshot?.takerFeeOverrideMultiplier;
  return {
    exists: subs.length > 0 && state !== "uninitialized",
    state,
    canTrade: r.snapshot?.capabilities?.capabilities?.placeMarketOrder?.immediate !== false,
    takerFeeMultiplier: typeof mult === "number" && mult >= 0 ? mult : 1,
    crossAvailableUsd: Number.isFinite(crossAvailableUsd) ? Math.max(0, crossAvailableUsd) : 0,
    isolatedSubaccounts: subs.filter((s) => s.subaccountIndex !== 0).length,
  };
}

// ---------------------------------------------------------------- fills (scripts / diagnostics)

export interface MarketFill {
  marketSymbol: string;
  baseQty: string;
  quoteQty: string;
  price: string;
  timestamp: string;
  transactionSignature: string;
  instructionType: string;
}

export async function getMarketFills(symbol: string, limit = 50): Promise<MarketFill[]> {
  const r = await phx<{ data: MarketFill[] }>(`/v1/trades/${encodeURIComponent(symbol)}/fills`, { query: { limit } });
  return r.data ?? [];
}
