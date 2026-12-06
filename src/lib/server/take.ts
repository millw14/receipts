// Copy-trades ("takes"): a follower opens the caller's trade on Phoenix perps in one tap —
// an isolated-margin market order with the call's TP/SL attached as full-position conditional
// orders, routed through a Flight builder (the caller's own, else the platform's) when available,
// and stamped with an RCPT1 take memo so it is attributable on-chain.
//
// Steps (each is one wallet prompt; the client loops build → sign → relay until "trade"):
//   "onboard" — no Phoenix trader account yet: [register tx (Phoenix no-referral onboarding: taker
//               pays rent + fee, Phoenix's onboarder co-signs when /api/send relays it), deposit tx?].
//   "deposit" — account exists but its free cross collateral can't cover margin + fees: [deposit tx].
//               (Phoenix's order builder refuses until the collateral is there, and deposit + order
//               don't fit in one 1232-byte tx anyway.)
//   "trade"   — [order tx]: isolated market order + TP/SL (+ Flight proxy) + RCPT1 take memo.
import type { Instruction } from "@solana/kit";
import type { BuildTakeResponse, CallStatus, Dir, TakeQuote, TakeView } from "@/lib/types";
import { cached } from "./cache";
import { buildDepositIxs, FLIGHT_PROGRAM, flightTradeAmountUsd, PHOENIX_PROGRAM, resolveBuilder, USDC_MINT, type RouteChoice } from "./flight";
import { badRequest, conflict, HttpError, notFound } from "./http";
import { encodeTakeMemo, parseMemo } from "./memo";
import { getBook, getMarkPrice, getMarketConfig, getTraderState, maxLeverageOf, phx, PhoenixApiError, type RawMarket, type TraderStateLite } from "./phoenix";
import { SETTLED, voidIfPastLevels } from "./score";
import {
  compileV0,
  computeUnitLimitIx,
  computeUnitPriceIx,
  describeSimError,
  fromApiInstruction,
  getBalanceLamports,
  getLatestBlockhash,
  getTokenBalance,
  memoIx,
  priorityFee,
  simulate,
  TX_SIZE_LIMIT,
  waitForParsedTx,
  type ApiInstruction,
} from "./solana";
import { getCall, getTake, insertTake } from "./store";
import {
  ceilCents,
  estLiquidation,
  floorToLots,
  maintenanceFraction,
  maxLeverageFor,
  priceTick,
  takerFees,
  triggersFor,
  vwap,
} from "./takeMath";

export const ONBOARD_MAX_POSITIONS = Number(process.env.PHOENIX_ONBOARD_MAX_POSITIONS ?? 32);
const TRIGGER_SLIPPAGE_PCT = Number(process.env.TAKE_TRIGGER_SLIPPAGE_PCT ?? 1);
const MIN_MARGIN_USD = Number(process.env.TAKE_MIN_MARGIN_USD ?? 1);
const MAX_MARGIN_USD = Number(process.env.TAKE_MAX_MARGIN_USD ?? 100_000);
/** extra USDC deposited on top of margin + fees, so rounding never leaves the order short */
const DEPOSIT_CUSHION_USD = 0.05;
const LAMPORTS_PER_SOL = 1e9;

export interface TakeTarget {
  id: string;
  caller: string;
  market: string;
  dir: Dir;
  tp: number | null;
  sl: number | null;
  status?: CallStatus;
  expiresAt?: Date;
  /** A seeded demo row (store `demo`): priced as a walk-through, never placed or indexed (HON-01). */
  demo?: boolean;
}

interface Prepared {
  m: RawMarket;
  mark: number;
  qty: number;
  side: "buy" | "sell";
  estEntry: number;
  notionalUsd: number;
  route: RouteChoice;
  trader: TraderStateLite | null;
  transferUsd: number;
  depositUsd: number;
  quote: TakeQuote;
}

export async function traderStateOrNull(taker: string): Promise<TraderStateLite> {
  try {
    return await cached(`phx:trader:${taker}`, 4_000, () => getTraderState(taker));
  } catch (e) {
    if (e instanceof PhoenixApiError && e.status === 404) {
      return { exists: false, state: "uninitialized", canTrade: false, takerFeeMultiplier: 1, crossAvailableUsd: 0, isolatedSubaccounts: 0 };
    }
    throw e;
  }
}

function assertTakeable(call: TakeTarget) {
  if (call.status && SETTLED.has(call.status)) throw conflict("This call has already settled");
  if (call.expiresAt && call.expiresAt.getTime() <= Date.now()) throw conflict("This call has expired");
}

/** No Phoenix market lists more than this; a reported leverage above it is not a real order's. */
const REPORTED_MAX_LEVERAGE = 100;
const clamp = (x: number, lo: number, hi: number) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo);

/**
 * The margin and leverage a confirm may record from the copier's own report: margin within the
 * ticket's bounds, leverage within the market's top tier (or {@link REPORTED_MAX_LEVERAGE} when the
 * market can't be read). Not a check of the fill, only a ceiling on what one request can claim.
 */
export function reportedSize(input: { marginUsd?: number; leverage?: number }, topLeverage: number | null) {
  return {
    margin: clamp(input.marginUsd ?? 0, 0, MAX_MARGIN_USD),
    leverage: clamp(input.leverage ?? 0, 0, Math.min(topLeverage ?? REPORTED_MAX_LEVERAGE, REPORTED_MAX_LEVERAGE)),
  };
}

/** What a build or a confirm says for a seeded demo receipt. */
export const DEMO_TAKE_REFUSAL = "Demo receipts can’t be copied: this one is a seeded example, not a real call";

/**
 * The guard on every step that places or records a real order (app10, HON-01). A seeded demo row
 * is a walk-through in every mode: the quote prices it (the ticket shows how a copy is priced),
 * but no order is built for it and no take is indexed against it, so a seeded receipt can never
 * lead to a real mainnet order whatever the client shows.
 */
export function assertPlaceable(call: TakeTarget) {
  if (call.demo) throw conflict(DEMO_TAKE_REFUSAL);
  assertTakeable(call);
}

async function prepare(call: TakeTarget, taker: string | null, marginUsd: number, leverage: number): Promise<Prepared> {
  assertTakeable(call);
  if (!(marginUsd >= MIN_MARGIN_USD)) throw badRequest(`Minimum margin is $${MIN_MARGIN_USD}`);
  if (marginUsd > MAX_MARGIN_USD) throw badRequest(`Maximum margin is $${MAX_MARGIN_USD.toLocaleString("en-US")}`);
  if (!(leverage >= 1)) throw badRequest("Leverage must be at least 1x");

  const m = await getMarketConfig(call.market);
  if (!m) throw notFound(`Unknown market ${call.market}`);
  if (m.marketStatus !== "active") throw conflict(`${m.symbol} is not trading right now (${m.marketStatus})`);

  const [mp, book, trader, route] = await Promise.all([
    getMarkPrice(m.symbol),
    getBook(m.symbol).catch(() => null),
    taker ? traderStateOrNull(taker) : Promise.resolve(null),
    resolveBuilder(call.caller),
  ]);
  const mark = mp.price;
  if (voidIfPastLevels(call.dir, mark, call.tp, call.sl)) {
    throw conflict("The price is already past this call's target or stop — nothing left to copy");
  }

  const notionalTarget = marginUsd * leverage;
  const qty = floorToLots(notionalTarget / mark, m.baseLotsDecimals);
  const minQty = 10 ** -m.baseLotsDecimals;
  if (qty < minQty) throw badRequest(`Position too small: at least ${minQty} ${m.symbol} (~$${(minQty * mark).toFixed(2)} notional)`);
  const maxLev = maxLeverageFor(m, qty);
  if (leverage > maxLev) throw badRequest(`Max leverage on ${m.symbol} is ${maxLev}x`);

  const side = call.dir === "long" ? "buy" : "sell";
  const levels = book ? (side === "buy" ? book.asks : book.bids) : [];
  const fill = vwap(levels, qty);
  const estEntry = fill && fill.filled >= qty * 0.999 ? fill.avg : mark;
  const notionalUsd = qty * estEntry;
  const builderBps = route.builder?.feeBps ?? 0;
  const fees = takerFees(notionalUsd, m.takerFee, trader?.takerFeeMultiplier ?? 1, builderBps);
  const transferUsd = ceilCents(marginUsd + fees.feesUsd);
  const crossAvailable = trader?.exists ? trader.crossAvailableUsd : 0;
  const shortfall = transferUsd - crossAvailable;
  const depositUsd = taker ? (shortfall > 0 ? ceilCents(shortfall + DEPOSIT_CUSHION_USD) : 0) : 0;

  const quote: TakeQuote = {
    market: m.symbol,
    dir: call.dir,
    marginUsd,
    leverage,
    notionalUsd: Math.round(notionalUsd * 100) / 100,
    estEntry: Number(estEntry.toPrecision(8)),
    estLiquidation: estLiquidation(call.dir, estEntry, leverage, maintenanceFraction(m, qty)),
    tp: call.tp,
    sl: call.sl,
    feesUsd: Math.round(fees.feesUsd * 10_000) / 10_000,
    builder: route.builder?.authority ?? null,
    needsOnboarding: !!taker && !!trader && !trader.exists,
    needsDeposit: depositUsd > 0,
    quantity: qty,
    depositUsd,
    phoenixFeeUsd: Math.round(fees.phoenixFeeUsd * 10_000) / 10_000,
    builderFeeUsd: Math.round(fees.builderFeeUsd * 10_000) / 10_000,
    builderFeeBps: builderBps,
    builderIsCaller: route.isCaller,
  };
  return { m, mark, qty, side, estEntry, notionalUsd, route, trader, transferUsd, depositUsd, quote };
}

/** Quote only (no transactions). `taker` optional: without it onboarding/deposit are unknown. */
export async function quoteTake(callId: string, taker: string | null, marginUsd: number, leverage: number): Promise<TakeQuote> {
  const call = await getCall(callId);
  if (!call) throw notFound("Call not found");
  return (await prepare(call, taker, marginUsd, leverage)).quote;
}

/** Build the take for an indexed call. Identical requests within 8 s share one build. */
export async function buildTake(callId: string, taker: string, marginUsd: number, leverage: number): Promise<BuildTakeResponse> {
  const call = await getCall(callId);
  if (!call) throw notFound("Call not found");
  assertPlaceable(call);
  return cached(`take:${callId}:${taker}:${marginUsd}:${leverage}`, 8_000, () => buildTakeFor(call, taker, marginUsd, leverage));
}

// ---------------------------------------------------------------- onboarding

interface RegisterIxsResponse {
  instructions: ApiInstruction[];
  traderPda: string;
  traderOnboarder: string;
  txFeePayer: string;
  maxPositions: number;
  includeRegisterTrader: boolean;
}

/** Phoenix no-referral onboarding tx (taker = fee payer + authority; Phoenix's onboarder co-signs at send). */
export async function buildRegisterTx(taker: string): Promise<{ tx: string; costSol: number; traderPda: string; onboarder: string }> {
  const r = await phx<RegisterIxsResponse>("/v1/exchange/build-register-ixs", {
    method: "POST",
    body: { traderAuthority: taker, txFeePayer: taker, maxPositions: ONBOARD_MAX_POSITIONS },
  });
  const bh = await getLatestBlockhash();
  // Exactly Phoenix's instructions: its co-signer may reject anything extra.
  const tx = compileV0(taker, r.instructions.map(fromApiInstruction), bh);
  const [pre, sim] = await Promise.all([getBalanceLamports(taker), simulate(tx.base64, { accounts: [taker] })]);
  if (sim.err) throw new HttpError(422, describeSimError(sim));
  const post = sim.postLamports?.[0];
  const costSol = post != null ? (pre - post) / LAMPORTS_PER_SOL : 0.03;
  return { tx: tx.base64, costSol, traderPda: r.traderPda, onboarder: r.traderOnboarder };
}

// ---------------------------------------------------------------- trade

interface OrderResponse {
  instructions: ApiInstruction[];
  estimatedLiquidationPriceUsd: number | null;
}

const DEFAULT_ORDER_CU = { routed: 1_100_000, unrouted: 1_000_000 };

/** USDC wallet → Phoenix cross-margin deposit tx (compute budget + Rise deposit ixs). */
async function depositTx(taker: string, amountUsd: number, opts: { simulate: boolean }) {
  const [dep, bh, fee] = await Promise.all([buildDepositIxs(taker, amountUsd), getLatestBlockhash(), priorityFee([taker])]);
  let units = 250_000;
  if (opts.simulate) {
    const draft = compileV0(taker, [computeUnitLimitIx(400_000), computeUnitPriceIx(fee), ...dep], bh);
    const sim = await simulate(draft.base64);
    if (sim.err) throw new HttpError(422, `Deposit would fail: ${describeSimError(sim)}`);
    if (sim.unitsConsumed) units = Math.ceil(sim.unitsConsumed * 1.2) + 5_000;
  }
  return compileV0(taker, [computeUnitLimitIx(units), computeUnitPriceIx(fee), ...dep], bh);
}

/** Build (and simulate where possible) the take for any call-like target. Never signs or sends. */
export async function buildTakeFor(call: TakeTarget, taker: string, marginUsd: number, leverage: number): Promise<BuildTakeResponse> {
  assertPlaceable(call);
  const p = await prepare(call, taker, marginUsd, leverage);
  const { m, qty, side, route, quote } = p;

  // Wallet USDC must cover the deposit (checked before onboarding, so nobody onboards for nothing).
  if (p.depositUsd > 0) {
    const usdc = await getTokenBalance(taker, USDC_MINT).catch(() => null);
    if (usdc != null && usdc + 1e-9 < p.depositUsd) {
      throw new HttpError(422, `Not enough USDC: this take needs $${p.depositUsd.toFixed(2)} in your wallet (you have $${usdc.toFixed(2)})`);
    }
  }

  if (quote.needsOnboarding) {
    // New taker: create the Phoenix account and (if needed) fund it, in one signing prompt.
    const reg = await buildRegisterTx(taker);
    const txs = [reg.tx];
    if (p.depositUsd > 0) txs.push((await depositTx(taker, p.depositUsd, { simulate: false })).base64);
    return { txs, quote: { ...quote, setupSol: Math.round(reg.costSol * 1e6) / 1e6 }, step: "onboard" };
  }
  if (p.trader && !p.trader.canTrade) throw conflict(`Your Phoenix account can't place orders right now (${p.trader.state})`);
  if (p.depositUsd > 0) {
    // Phoenix only builds the isolated order once the cross account can fund it, so the
    // deposit lands first (its own prompt), then the client asks for the trade step again.
    return { txs: [(await depositTx(taker, p.depositUsd, { simulate: true })).base64], quote, step: "deposit" };
  }

  const tick = priceTick(m);
  const triggers = triggersFor(call.dir, call.tp, call.sl, tick, TRIGGER_SLIPPAGE_PCT);
  const hasTriggers = !!(triggers.greaterTrigger || triggers.lessTrigger);
  const order = await phx<OrderResponse>("/v1/ix/place-isolated-market-order-enhanced", {
    method: "POST",
    body: {
      authority: taker,
      symbol: m.symbol,
      side,
      quantity: qty,
      transferAmount: Math.round(p.transferUsd * 1e6),
      allowCrossAndIsolatedForAsset: true,
      feePayer: taker,
      ...triggers,
      ...(hasTriggers ? { sizePercent: 100 } : {}),
      ...(route.builder ? { flightBuilderAuthority: route.builder.authority, flightFeeCollectorTrader: route.builder.traderKey } : {}),
    },
  });
  const orderIxs = order.instructions.map(fromApiInstruction);
  const memoText = encodeTakeMemo(call.id);
  const [bh, fee] = await Promise.all([getLatestBlockhash(), priorityFee([taker])]);
  const body = [...orderIxs, memoIx(memoText, taker)];
  const draft = compileV0(taker, [computeUnitLimitIx(1_400_000), computeUnitPriceIx(fee), ...body], bh);
  if (draft.size > TX_SIZE_LIMIT) throw new HttpError(500, `Order transaction too large (${draft.size} bytes)`);
  const sim = await simulate(draft.base64);
  if (sim.err) throw new HttpError(422, `Order would fail: ${describeSimError(sim)}`);
  const units = sim.unitsConsumed ? Math.min(1_400_000, Math.ceil(sim.unitsConsumed * 1.15) + 10_000) : route.builder ? DEFAULT_ORDER_CU.routed : DEFAULT_ORDER_CU.unrouted;
  const orderTx = compileV0(taker, [computeUnitLimitIx(units), computeUnitPriceIx(fee), ...body], bh);
  const txs = [orderTx.base64];

  return {
    txs,
    memo: memoText,
    step: "trade",
    quote: {
      ...quote,
      estLiquidation: order.estimatedLiquidationPriceUsd != null ? Number(order.estimatedLiquidationPriceUsd.toPrecision(8)) : quote.estLiquidation,
    },
  };
}

// ---------------------------------------------------------------- confirm

export interface ConfirmTakeInput {
  sig: string;
  callId: string;
  marginUsd?: number;
  leverage?: number;
}

/** Index a confirmed take (idempotent). The tx must be the taker's Phoenix order carrying the RCPT1 take memo. */
export async function confirmTake(input: ConfirmTakeInput): Promise<TakeView> {
  const existing = await getTake(input.sig);
  if (existing) return existing;
  const tx = await waitForParsedTx(input.sig, 20_000);
  if (!tx) throw notFound("Transaction not found yet — try again in a few seconds");
  if (tx.err) throw new HttpError(422, "That transaction failed on-chain");
  const memo = tx.memos.map((mm) => ({ p: parseMemo(mm.text), signers: mm.signers })).find((x) => x.p?.kind === "take");
  if (!memo || memo.p?.kind !== "take") throw new HttpError(422, "No RCPT1 take memo in this transaction");
  if (!memo.signers.includes(tx.feePayer)) throw new HttpError(422, "Take memo is not signed by the fee payer");
  if (memo.p.callId !== input.callId) throw badRequest("This transaction copies a different call");
  if (!tx.programs.includes(PHOENIX_PROGRAM) && !tx.programs.includes(FLIGHT_PROGRAM)) {
    throw new HttpError(422, "Not a Phoenix order transaction");
  }
  const call = await getCall(input.callId);
  if (!call) throw notFound("Call not found");
  if (call.demo) throw conflict(DEMO_TAKE_REFUSAL);

  const routed = tx.programs.includes(FLIGHT_PROGRAM);
  const flightNotional = routed ? flightTradeAmountUsd(tx.logs) : null;
  // A size the copier reports is held to what the ticket could have built (app10, honesty audit):
  // margin within the ticket's own bounds, leverage within the market's top tier. The memo does
  // not carry the size, so an unrouted copy's notional is still reported, not read from the fill;
  // these bounds only stop one POST from claiming millions on a tiny order.
  const m = await getMarketConfig(call.market).catch(() => null);
  const { margin, leverage } = reportedSize(input, m?.leverageTiers?.length ? maxLeverageOf(m) : null);
  const notional = flightNotional ?? margin * leverage;
  const builder = routed ? ((await resolveBuilder(call.caller).catch(() => null))?.builder?.authority ?? null) : null;
  await insertTake({
    sig: input.sig,
    callId: call.id,
    taker: tx.feePayer,
    marginUsd: margin,
    leverage,
    notionalUsd: Math.round(notional * 100) / 100,
    notionalSource: flightNotional != null ? "flight" : "reported",
    builder,
    slot: tx.slot,
    createdAt: new Date((tx.blockTime ?? Math.floor(Date.now() / 1000)) * 1000),
  });
  const view = await getTake(input.sig);
  if (!view) throw new HttpError(500, "Indexed take vanished");
  return view;
}
