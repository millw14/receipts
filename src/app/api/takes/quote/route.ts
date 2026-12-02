import { z } from "zod";
import { handle, json, parseBody, zCallId, zPubkey } from "@/lib/server/http";
import { quoteTake } from "@/lib/server/take";

const Body = z.object({
  callId: zCallId,
  taker: zPubkey.nullable().optional(),
  marginUsd: z.number().finite().positive(),
  leverage: z.number().finite().positive(),
});

/** POST /api/takes/quote → TakeQuote (no transactions; cheap enough for live sliders) */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await parseBody(req, Body);
    return json(await quoteTake(b.callId, b.taker ?? null, b.marginUsd, b.leverage));
  });
}
