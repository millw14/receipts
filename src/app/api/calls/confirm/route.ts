import { z } from "zod";
import { handle, json, parseBody, zSig } from "@/lib/server/http";
import { confirmCall } from "@/lib/server/receipts";

export const maxDuration = 60;

const Body = z.object({ sig: zSig });

/** POST /api/calls/confirm { sig } → { call: CallView }. Idempotent; reads the tx from chain. */
export async function POST(req: Request) {
  return handle(async () => {
    const { sig } = await parseBody(req, Body);
    return json({ call: await confirmCall(sig) });
  });
}
