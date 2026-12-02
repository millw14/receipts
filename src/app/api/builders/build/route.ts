import { z } from "zod";
import { DEFAULT_CALLER_FEE_BPS, buildBuilderTx } from "@/lib/server/builders";
import { handle, json, parseBody, zPubkey } from "@/lib/server/http";

export const maxDuration = 30;

const Body = z.object({ wallet: zPubkey, feeBps: z.number().int().min(0).max(1000).optional() });

/**
 * POST /api/builders/build { wallet, feeBps? } → { txs, step: "onboard" | "register", feeBps, feeCapBps, costSol }
 * Registers the caller as a Phoenix Flight builder so copies of their calls pay them the builder fee.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await parseBody(req, Body);
    return json(await buildBuilderTx(b.wallet, b.feeBps ?? DEFAULT_CALLER_FEE_BPS));
  });
}
