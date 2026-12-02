import { z } from "zod";
import { handle, json, parseBody, zCallId, zPubkey } from "@/lib/server/http";
import { buildTake } from "@/lib/server/take";

export const maxDuration = 30;

const Body = z.object({
  callId: zCallId,
  taker: zPubkey,
  marginUsd: z.number().finite().positive(),
  leverage: z.number().finite().positive(),
});

/**
 * POST /api/takes/build BuildTakeRequest → BuildTakeResponse
 * step "onboard": txs = [create Phoenix account, deposit?] → relay in order via /api/send, call again.
 * step "deposit": txs = [deposit] → relay, call again.
 * step "trade":   txs = [order] → relay, then POST /api/takes/confirm { sig, callId, marginUsd, leverage }.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await parseBody(req, Body);
    return json(await buildTake(b.callId, b.taker, b.marginUsd, b.leverage));
  });
}
