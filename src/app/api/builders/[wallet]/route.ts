import { builderStatus } from "@/lib/server/builders";
import { handle, json, parse, zPubkey } from "@/lib/server/http";

/** GET /api/builders/:wallet → { wallet, registered, builder: { feeBps, traderKey, active } | null } */
export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  return handle(async () => {
    void req.url;
    const wallet = parse(zPubkey, (await params).wallet);
    return json(await builderStatus(wallet), { maxAge: 10 });
  });
}
