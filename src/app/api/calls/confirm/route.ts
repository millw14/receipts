import { z } from "zod";
import { handle, json, parseBody, zSig } from "@/lib/server/http";
import { confirmCall } from "@/lib/server/receipts";

export const maxDuration = 60;

const Body = z.object({ sig: zSig });

/**
 * POST /api/calls/confirm { sig } → { call: CallView }. Idempotent; reads the tx from chain. A call it
 * newly indexes also sweeps its wallet after the response (receipts.ts `sweepWallet`): every other
 * call that wallet signed is indexed too, so no wallet can confirm its winners and withhold its losers.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const { sig } = await parseBody(req, Body);
    return json({ call: await confirmCall(sig, { sweep: true }) });
  });
}
