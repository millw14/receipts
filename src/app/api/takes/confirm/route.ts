import { z } from "zod";
import { handle, json, parseBody, zCallId, zSig } from "@/lib/server/http";
import { confirmTake } from "@/lib/server/take";

export const maxDuration = 60;

const Body = z.object({
  sig: zSig,
  callId: zCallId,
  marginUsd: z.number().finite().nonnegative().optional(),
  leverage: z.number().finite().nonnegative().optional(),
});

/** POST /api/takes/confirm { sig, callId, marginUsd?, leverage? } → { take: TakeView } (idempotent) */
export async function POST(req: Request) {
  return handle(async () => json({ take: await confirmTake(await parseBody(req, Body)) }));
}
