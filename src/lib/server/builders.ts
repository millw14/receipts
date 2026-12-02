// "Earn from your calls": let a caller register their wallet as a Phoenix Flight builder, so
// copy-trades of their calls are routed through their builder and the builder fee is theirs.
// Needs a Phoenix trader account first (fee collector), so it reuses the onboarding step.
import type { BuildBuilderResponse, BuilderStatusResponse } from "@/lib/types";
import { cached, invalidate } from "./cache";
import { buildRegisterBuilderIx, getBuilderInfo, getFlightFeeCapBps } from "./flight";
import { badRequest, conflict, HttpError } from "./http";
import { compileV0, computeUnitLimitIx, computeUnitPriceIx, describeSimError, getBalanceLamports, getLatestBlockhash, priorityFee, simulate } from "./solana";
import { buildRegisterTx, traderStateOrNull } from "./take";

export const DEFAULT_CALLER_FEE_BPS = Number(process.env.CALLER_BUILDER_FEE_BPS ?? 5);

export type { BuildBuilderResponse };

export async function buildBuilderTx(wallet: string, feeBps = DEFAULT_CALLER_FEE_BPS): Promise<BuildBuilderResponse> {
  const existing = await getBuilderInfo(wallet).catch(() => null);
  if (existing?.active) throw conflict(`Already a Flight builder (${existing.feeBps} bps)`);
  const cap = await getFlightFeeCapBps().catch(() => null);
  if (!Number.isInteger(feeBps) || feeBps < 0) throw badRequest("feeBps must be a non-negative integer");
  if (cap != null && feeBps > cap) throw badRequest(`Flight caps builder fees at ${cap} bps`);

  const trader = await traderStateOrNull(wallet);
  if (!trader.exists) {
    const reg = await buildRegisterTx(wallet);
    return { txs: [reg.tx], step: "onboard", feeBps, feeCapBps: cap, costSol: reg.costSol };
  }
  const ix = await buildRegisterBuilderIx(wallet, feeBps);
  const [bh, fee] = await Promise.all([getLatestBlockhash(), priorityFee([wallet])]);
  const draft = compileV0(wallet, [computeUnitLimitIx(200_000), computeUnitPriceIx(fee), ix], bh);
  const [pre, sim] = await Promise.all([getBalanceLamports(wallet), simulate(draft.base64, { accounts: [wallet] })]);
  if (sim.err) throw new HttpError(422, describeSimError(sim));
  const units = Math.ceil((sim.unitsConsumed ?? 50_000) * 1.25) + 2_000;
  const tx = compileV0(wallet, [computeUnitLimitIx(units), computeUnitPriceIx(fee), ix], bh);
  const post = sim.postLamports?.[0];
  invalidate(`flight:builder:${wallet}`);
  return { txs: [tx.base64], step: "register", feeBps, feeCapBps: cap, costSol: post != null ? (pre - post) / 1e9 : 0 };
}

export async function builderStatus(wallet: string): Promise<BuilderStatusResponse> {
  const b = await cached(`builder-status:${wallet}`, 5_000, () => getBuilderInfo(wallet));
  return { wallet, registered: !!b?.active, builder: b };
}
