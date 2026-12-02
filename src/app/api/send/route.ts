import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/http";
import { relayTx } from "@/lib/server/send";

export const maxDuration = 60;

const Body = z.object({ tx: z.string().min(100).max(4000) });

/**
 * POST /api/send { tx } → SendResponse { sig, confirmed, via }
 * Relays a wallet-signed Receipts/Phoenix transaction and waits for confirmation.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const { tx } = await parseBody(req, Body);
    return json(await relayTx(tx));
  });
}
