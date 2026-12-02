// Pure maths for copy-trades: lot/tick rounding, book VWAP, fees, TP/SL triggers, liquidation.
import type { Dir } from "@/lib/types";

export interface MarketParams {
  /** Phoenix raw tick size: quote lots (1e-6 USD) per base lot */
  tickSize: number;
  baseLotsDecimals: number;
  takerFee: number;
  leverageTiers: { maxLeverage: number; maxSizeBaseLots: number }[];
  riskFactors: { maintenance?: number; maintenanceBps?: number | null };
}

/** Price increment in USD per 1 base unit. SOL: tickSize 100, 2 decimals → $0.01. */
export function priceTick(m: Pick<MarketParams, "tickSize" | "baseLotsDecimals">): number {
  return (m.tickSize * 10 ** m.baseLotsDecimals) / 1e6;
}

const fix = (x: number) => Number(x.toPrecision(12));

export function roundToTick(price: number, tick: number, mode: "down" | "up" | "nearest" = "nearest"): number {
  if (!(tick > 0)) return price;
  const n = price / tick;
  const k = mode === "down" ? Math.floor(n + 1e-9) : mode === "up" ? Math.ceil(n - 1e-9) : Math.round(n);
  return fix(k * tick);
}

/** Floor a base quantity to whole base lots. */
export function floorToLots(qty: number, baseLotsDecimals: number): number {
  const f = 10 ** baseLotsDecimals;
  return Number((Math.floor(qty * f + 1e-9) / f).toFixed(baseLotsDecimals));
}

/** Highest leverage allowed for a position of `qty` base units (tiers by size). */
export function maxLeverageFor(m: Pick<MarketParams, "leverageTiers" | "baseLotsDecimals">, qty: number): number {
  const lots = qty * 10 ** m.baseLotsDecimals;
  const tiers = [...m.leverageTiers].sort((a, b) => a.maxSizeBaseLots - b.maxSizeBaseLots);
  const t = tiers.find((x) => lots <= x.maxSizeBaseLots) ?? tiers[tiers.length - 1];
  return t ? t.maxLeverage : 1;
}

/**
 * Average fill price for taking `qty` from one side of the book (levels best-first).
 * Returns null when the book is empty; `filled` < qty when the book is too thin.
 */
export function vwap(levels: [number, number][], qty: number): { avg: number; filled: number; worst: number } | null {
  let left = qty;
  let cost = 0;
  let worst = NaN;
  for (const [px, size] of levels) {
    if (left <= 0) break;
    const take = Math.min(left, size);
    cost += take * px;
    left -= take;
    worst = px;
  }
  const filled = qty - Math.max(0, left);
  if (!(filled > 0)) return null;
  return { avg: cost / filled, filled, worst };
}

export interface FeeBreakdown {
  phoenixFeeUsd: number;
  builderFeeUsd: number;
  feesUsd: number;
}

export function takerFees(notionalUsd: number, takerFee: number, feeMultiplier: number, builderBps: number): FeeBreakdown {
  const phoenixFeeUsd = notionalUsd * takerFee * feeMultiplier;
  const builderFeeUsd = (notionalUsd * builderBps) / 1e4;
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return { phoenixFeeUsd: r(phoenixFeeUsd), builderFeeUsd: r(builderFeeUsd), feesUsd: r(phoenixFeeUsd + builderFeeUsd) };
}

export interface Trigger {
  side: "buy" | "sell";
  triggerPrice: number;
  /** worst price the closing order may fill at */
  executionPrice: number;
}

/**
 * Full-position TP/SL for an isolated position (Phoenix conditional orders v2).
 * Long: closing side sell; TP fires when price ≥ tp (greaterTrigger), SL when ≤ sl (lessTrigger).
 * Short: closing side buy; SL fires when price ≥ sl (greaterTrigger), TP when ≤ tp (lessTrigger).
 * Execution prices allow `slipPct` of slippage past the trigger so the exit actually fills.
 */
export function triggersFor(
  dir: Dir,
  tp: number | null,
  sl: number | null,
  tick: number,
  slipPct = 1,
): { greaterTrigger?: Trigger; lessTrigger?: Trigger } {
  const closing: Trigger["side"] = dir === "long" ? "sell" : "buy";
  const slip = slipPct / 100;
  const mk = (p: number): Trigger => {
    const triggerPrice = roundToTick(p, tick);
    // selling: accept down to p·(1−slip); buying: accept up to p·(1+slip)
    const executionPrice = closing === "sell" ? roundToTick(p * (1 - slip), tick, "down") : roundToTick(p * (1 + slip), tick, "up");
    return { side: closing, triggerPrice, executionPrice };
  };
  const out: { greaterTrigger?: Trigger; lessTrigger?: Trigger } = {};
  const upper = dir === "long" ? tp : sl;
  const lower = dir === "long" ? sl : tp;
  if (upper != null) out.greaterTrigger = mk(upper);
  if (lower != null) out.lessTrigger = mk(lower);
  return out;
}

/**
 * Maintenance margin as a fraction of notional: Phoenix expresses maintenance as a percent of
 * initial margin (e.g. 50 → half of 1/maxLeverage).
 */
export function maintenanceFraction(m: Pick<MarketParams, "riskFactors" | "leverageTiers" | "baseLotsDecimals">, qty: number): number {
  const pct = m.riskFactors.maintenanceBps != null ? m.riskFactors.maintenanceBps / 100 : (m.riskFactors.maintenance ?? 50);
  return (pct / 100) / maxLeverageFor(m, qty);
}

/**
 * Isolated-margin liquidation estimate with collateral = notional / leverage.
 * Long: P = E·(1 − 1/L)/(1 − mm); short: P = E·(1 + 1/L)/(1 + mm). Null for ≤1x longs.
 */
export function estLiquidation(dir: Dir, entry: number, leverage: number, mm: number): number | null {
  if (!(entry > 0) || !(leverage > 0)) return null;
  const p = dir === "long" ? (entry * (1 - 1 / leverage)) / (1 - mm) : (entry * (1 + 1 / leverage)) / (1 + mm);
  return p > 0 ? Number(p.toPrecision(8)) : null;
}

/** USD with cent rounding up (amounts we must be sure to cover). */
export const ceilCents = (x: number) => Math.ceil(x * 100 - 1e-9) / 100;
