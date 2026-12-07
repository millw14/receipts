// Shared contract between the API (src/app/api, src/lib/server) and the UI.
// Keep this file free of runtime imports so both sides can use it.

export type Dir = "long" | "short";

/** pending: tx seen, not priced yet · open: live · target/stopped/closed: settled */
export type CallStatus = "pending" | "open" | "target" | "stopped" | "closed";

/** Allowed call horizons, in seconds. */
export const HORIZONS = {
  "4h": 4 * 3600,
  "24h": 24 * 3600,
  "3d": 3 * 86400,
  "7d": 7 * 86400,
} as const;
export type HorizonKey = keyof typeof HORIZONS;

export interface MarketView {
  symbol: string; // Phoenix symbol, e.g. "SOL", "NVDA"
  name: string; // "Solana", "NVIDIA"
  assetClass: "crypto" | "equities" | "commodities" | "fx" | "other";
  logoUri: string | null;
  markPrice: number | null;
  change24hPct: number | null;
  maxLeverage: number;
  /** false when the venue is closed (e.g. equities after hours with no trading) */
  open: boolean;
  /** RWA markets outside regular hours: fills are clamped to a band around the last index price */
  afterHours?: boolean;
  /** 24h traded notional on Phoenix, USD */
  volume24hUsd?: number | null;
}

export interface CallView {
  id: string; // short id (first 12 chars of the signature)
  sig: string; // full tx signature of the receipt
  caller: string; // wallet (base58)
  market: string;
  dir: Dir;
  entry: number | null; // null while pending
  entrySlot: number | null; // Phoenix slot the entry mark was read at
  tp: number | null;
  sl: number | null;
  horizonSecs: number;
  note: string | null;
  createdAt: string; // ISO, block time of the receipt tx
  slot: number;
  expiresAt: string; // ISO
  status: CallStatus;
  exitPrice: number | null;
  exitAt: string | null;
  /** unlevered % return: final if settled, live if open */
  returnPct: number | null;
  markPrice: number | null; // latest mark (open calls)
  takes: number;
  takersVolumeUsd: number;
  /** true only for rows inserted by scripts/seed-demo.ts (never real receipts) */
  demo?: boolean;
}

export interface CallerStats {
  wallet: string;
  calls: number;
  settled: number;
  wins: number;
  winRate: number | null; // 0..1, null when nothing settled
  avgReturnPct: number | null;
  totalReturnPct: number;
  bestReturnPct: number | null;
  worstReturnPct: number | null;
  streak: number; // +n consecutive wins / -n consecutive losses, newest first; a flat 0 % close is neither, it ends a run (0 when the newest is flat)
  /** present (true) when the settled call just older than the run closed flat at 0 %: the run ended on a flat, not on the opposite result */
  streakEndsFlat?: boolean;
  takes: number;
  followersVolumeUsd: number;
  builderRegistered: boolean;
  /** true when every call by this wallet is a seeded demo row (label it, never rank it as real) */
  demo?: boolean;
}

export interface TakeView {
  sig: string;
  callId: string;
  taker: string;
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  createdAt: string;
}

/** Bar timeframes the API serves (candles ?tf=, call detail `timeframe`). */
export type BarTimeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d";

export interface Bar {
  t: number; // ms epoch, bar open time
  o: number;
  h: number;
  l: number;
  c: number;
}

// ---- API request/response shapes ----

export interface BuildCallRequest {
  caller: string;
  market: string;
  dir: Dir;
  tp?: number | null;
  sl?: number | null;
  horizon: HorizonKey;
  note?: string | null;
}
export interface BuildTxResponse {
  /** base64 wire-format transactions, to be signed by the wallet in order */
  txs: string[];
  memo?: string;
}
/** POST /api/calls/build */
export interface BuildCallResponse extends BuildTxResponse {
  /** network fee (base + priority) for this tx, SOL */
  feeSol: number;
  /** one-time rent for a new on-chain ledger page, SOL (0 when the page exists or the ledger is off) */
  rentSol: number;
  /** ledger account this call is also posted to; null when the ledger is off (memo-only call) */
  ledger: string | null;
  /** Phoenix mark the levels were validated against (the entry is the mark when the tx lands) */
  mark: number;
}

export interface TakeQuote {
  market: string;
  dir: Dir;
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  estEntry: number;
  estLiquidation: number | null;
  tp: number | null;
  sl: number | null;
  feesUsd: number; // Phoenix base fee + builder fee, taker side
  builder: string | null; // builder authority credited
  needsOnboarding: boolean;
  needsDeposit: boolean;
  /** position size in base units (e.g. SOL) */
  quantity?: number;
  /** USDC moved from the wallet into Phoenix by this take (0 when collateral already covers it) */
  depositUsd?: number;
  phoenixFeeUsd?: number;
  builderFeeUsd?: number;
  builderFeeBps?: number;
  /** true when the builder is the caller's own Flight builder (the caller earns the fee) */
  builderIsCaller?: boolean;
  /** one-time SOL rent for the Phoenix trader account, only when needsOnboarding */
  setupSol?: number;
}
export interface BuildTakeRequest {
  callId: string;
  taker: string;
  marginUsd: number;
  leverage: number;
}
/** POST /api/takes/quote → TakeQuote. taker null = quote before a wallet is connected. */
export interface QuoteTakeRequest {
  callId: string;
  taker?: string | null;
  marginUsd: number;
  leverage: number;
}
export interface BuildTakeResponse extends BuildTxResponse {
  quote: TakeQuote;
  /**
   * Multi-step until the taker is set up (each step = one wallet prompt; relay its txs in order
   * via /api/send, then POST /api/takes/build again):
   *  "onboard": [create Phoenix account, deposit USDC?] — first take ever from this wallet
   *  "deposit": [deposit USDC] — Phoenix account exists but lacks free collateral
   *  "trade":   [order] — the copy itself; after relaying, POST /api/takes/confirm with its sig
   */
  step: "onboard" | "deposit" | "trade";
}

// ---- other request/response shapes (all JSON) ----

export interface ConfirmCallRequest {
  sig: string;
}
export interface ConfirmTakeRequest {
  sig: string; // signature of the order tx (the one carrying the RCPT1 take memo)
  callId: string;
  marginUsd?: number;
  leverage?: number;
}
export interface SendRequest {
  tx: string; // base64 wallet-signed wire transaction
}
export interface SendResponse {
  sig: string;
  confirmed: boolean;
  /** "phoenix" when the tx was an onboarding tx co-signed and sent by Phoenix's API */
  via: "rpc" | "phoenix";
}
export interface CallsPage {
  calls: CallView[];
  nextCursor: string | null;
}
export interface CallDetailResponse {
  call: CallView;
  caller: CallerStats;
  takes: TakeView[];
  /** mark bars from just before the call to now (or expiry), at `timeframe` */
  bars: Bar[];
  /** 1m for spans up to 24 h, coarser beyond */
  timeframe?: BarTimeframe;
}
export interface CallerResponse {
  stats: CallerStats;
  calls: CallView[];
}
export interface LeaderboardResponse {
  callers: CallerStats[];
}
export interface VerifiedCall {
  sig: string;
  id: string;
  slot: number;
  blockTime: number | null;
  memo: string;
  market: string;
  dir: Dir;
  indexed: boolean;
  /** index row matches the on-chain memo (market, dir, tp, sl, horizon, note) */
  matches: boolean;
}
export interface VerifyResponse {
  wallet: string;
  onChain: number; // RCPT1 call memos found on-chain
  indexed: number; // calls in our index for this wallet
  match: boolean; // every on-chain call is indexed, every indexed call is on-chain, and they agree
  missing: string[]; // sigs on-chain but not indexed
  extra: string[]; // sigs indexed but not found on-chain
  mismatched: string[]; // sigs whose indexed fields differ from the memo
  scanned: number; // signatures scanned
  complete: boolean; // false when the scan hit its page limit
  calls: VerifiedCall[];
  /** on-chain Lean ledger cross-check; null when the ledger program is off or unreadable */
  ledger?: { addresses: string[]; entries: number; matched: number } | null;
}
/** POST /api/verify/:wallet — index on-chain calls missing from the index, then re-verify */
export interface RepairResponse {
  repaired: string[];
  failed: { sig: string; error: string }[];
  verify: VerifyResponse;
}

// ---- Flight builders ("earn from your calls") ----

export interface BuilderView {
  authority: string;
  /** Flight builder state account */
  stateAddress: string;
  active: boolean;
  feeBps: number;
  /** Phoenix trader account that collects the builder fee */
  traderKey: string;
}
/** GET /api/builders/:wallet */
export interface BuilderStatusResponse {
  wallet: string;
  registered: boolean;
  builder: BuilderView | null;
}
/** POST /api/builders/build */
export interface BuildBuilderRequest {
  wallet: string;
  /** default CALLER_BUILDER_FEE_BPS (5); capped by Flight's global max (10 today) */
  feeBps?: number;
}
export interface BuildBuilderResponse {
  txs: string[];
  /** "onboard": create the Phoenix trader account (relay via /api/send, then build again); "register": the builder registration itself */
  step: "onboard" | "register";
  feeBps: number;
  feeCapBps: number | null;
  /** SOL this step costs (rent + fees), from simulation */
  costSol: number;
}

export interface ApiError {
  error: string;
}
