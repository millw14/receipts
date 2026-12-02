import { handle, json, parse, zPubkey } from "@/lib/server/http";
import { repairWallet, verifyWallet } from "@/lib/server/receipts";

export const maxDuration = 60;

/**
 * GET /api/verify/:wallet → VerifyResponse
 * Rebuilds the wallet's calls from its on-chain RCPT1 memos and diffs them with the index.
 */
export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  return handle(async () => {
    void req.url;
    const wallet = parse(zPubkey, (await params).wallet);
    return json(await verifyWallet(wallet), { maxAge: 15 });
  });
}

/** POST /api/verify/:wallet → { repaired, failed, verify }: index on-chain calls missing from the index. */
export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  return handle(async () => {
    void req.url;
    const wallet = parse(zPubkey, (await params).wallet);
    const r = await repairWallet(wallet);
    return json({ ...r, verify: await verifyWallet(wallet) });
  });
}
