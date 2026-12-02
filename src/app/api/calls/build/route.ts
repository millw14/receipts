import { z } from "zod";
import { handle, json, parseBody, zPubkey, zSymbol } from "@/lib/server/http";
import { buildCallTx } from "@/lib/server/receipts";
import { HORIZONS, type HorizonKey } from "@/lib/types";

export const maxDuration = 30;

const price = z.number().finite().positive().nullable().optional();
const Body = z.object({
  caller: zPubkey,
  market: zSymbol,
  dir: z.enum(["long", "short"]),
  tp: price,
  sl: price,
  horizon: z.enum(Object.keys(HORIZONS) as [HorizonKey, ...HorizonKey[]]),
  note: z.string().max(1000).nullable().optional(),
});

/**
 * POST /api/calls/build BuildCallRequest → BuildTxResponse (+ feeSol, rentSol, ledger, mark)
 * One unsigned v0 tx, fee payer = caller: compute budget, (ledger ixs), RCPT1 memo. Simulated.
 */
export async function POST(req: Request) {
  return handle(async () => json(await buildCallTx(await parseBody(req, Body))));
}
