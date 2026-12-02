// Phoenix Rise SDK glue: a shared client (deposit ixs, PDAs) and Flight builder lookups.
//
// Routing rule for copy-trades ("takes"):
//   1. the caller's own Flight builder, when the caller has registered one and it is active
//      → the builder fee goes to the caller;
//   2. else the platform builder PHOENIX_BUILDER_AUTHORITY, when set and active on-chain;
//   3. else unrouted (plain Phoenix order, no builder fee).
import { createPhoenixClient, flight, type Authority, type PhoenixClient } from "@ellipsis-labs/rise";
import type { Instruction } from "@solana/kit";
import type { BuilderView } from "@/lib/types";
import { cached } from "./cache";
import { getAccounts, RPC_URL } from "./solana";

export const PHOENIX_PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
export const FLIGHT_PROGRAM = "F1ightu9cujFYo34k9CabifLrJT8qzfDVM2Q7BqhJn2W";
export const EMBER_PROGRAM = "EMBERpYNE6ehWmXymZZS2skiFmCa9V5dp14e1iduM5qy";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const g = globalThis as unknown as { __rcptRise?: PhoenixClient };

/** Process-wide Rise client: HTTP + RPC only (no websockets, no metadata stream). */
export function rise(): PhoenixClient {
  return (g.__rcptRise ??= createPhoenixClient({
    rpcUrl: RPC_URL,
    ws: false,
    exchangeMetadata: { stream: false },
  }));
}

/** Instructions that move `amountUsd` USDC from the wallet into the trader's cross-margin account. */
export async function buildDepositIxs(authority: string, amountUsd: number): Promise<Instruction[]> {
  const amount = BigInt(Math.ceil(amountUsd * 1e6));
  const r = await rise().ixs.buildDepositIxs({ authority: authority as Authority, amount });
  return r.instructions as unknown as Instruction[];
}

export type BuilderInfo = BuilderView;

/** On-chain Flight builder state for `authority` (null when not registered). Cached 60 s. */
export function getBuilderInfo(authority: string): Promise<BuilderInfo | null> {
  return cached(`flight:builder:${authority}`, 60_000, async () => {
    const stateAddress = await flight.getFlightBuilderStateAddress(authority as Authority);
    const [acct] = await getAccounts([stateAddress]);
    if (!acct || acct.owner !== FLIGHT_PROGRAM) return null;
    const s = flight.decodeBuilderState(acct.data);
    return {
      authority,
      stateAddress,
      active: s.isActive,
      feeBps: Number(s.feeBps),
      traderKey: s.traderKey,
    };
  });
}

/** The highest builder fee Flight allows (GlobalState.maxFeeCapBps). Cached 10 min. */
export function getFlightFeeCapBps(): Promise<number | null> {
  return cached("flight:feeCap", 600_000, async () => {
    const addr = await flight.getFlightGlobalStateAddress();
    const [acct] = await getAccounts([addr]);
    if (!acct) return null;
    return Number(flight.decodeGlobalState(acct.data).maxFeeCapBps);
  });
}

export const PLATFORM_BUILDER = process.env.PHOENIX_BUILDER_AUTHORITY?.trim() || null;

export interface RouteChoice {
  builder: BuilderInfo | null;
  /** true when the builder is the caller's own (the caller earns the fee) */
  isCaller: boolean;
}

export async function resolveBuilder(caller: string): Promise<RouteChoice> {
  const own = await getBuilderInfo(caller).catch(() => null);
  if (own?.active) return { builder: own, isCaller: true };
  if (PLATFORM_BUILDER) {
    const p = await getBuilderInfo(PLATFORM_BUILDER).catch(() => null);
    if (p?.active) return { builder: p, isCaller: false };
  }
  return { builder: null, isCaller: false };
}

/** Flight RegisterBuilder instruction: `authority` becomes a builder collecting fees into its trader account. */
export async function buildRegisterBuilderIx(authority: string, feeBps: number): Promise<Instruction> {
  const ix = await flight.buildRegisterBuilderIx({ traderAuthority: authority as Authority, feeBps: BigInt(feeBps) });
  return ix as unknown as Instruction;
}

/** Flight SetOnboarderSigner: lets `signer` co-sign builder-sponsored onboarding. */
export async function buildSetOnboarderSignerIx(builder: string, signer: string): Promise<Instruction> {
  const ix = await flight.buildSetOnboarderSignerIx({ builderAuthority: builder as Authority, signer: signer as Authority });
  return ix as unknown as Instruction;
}

/** The builder fee charged on a Flight-routed fill, from the program log ("Found trade amount N" in quote lots). */
export function flightTradeAmountUsd(logs: string[]): number | null {
  for (const l of logs) {
    const m = /Found trade amount:?\s*(\d+)/i.exec(l);
    if (m) return Number(m[1]) / 1e6;
  }
  return null;
}
