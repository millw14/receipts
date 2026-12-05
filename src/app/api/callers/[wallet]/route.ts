import { background, demoMode, handle, json, parse, searchParams, zPubkey } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";
import { callerPage } from "@/lib/server/views";

/** GET /api/callers/:wallet → CallerResponse { stats, calls } */
export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  return handle(async () => {
    const wallet = parse(zPubkey, (await params).wallet);
    const page = await callerPage(wallet, demoMode(searchParams(req)));
    background(() => refreshOpenCalls());
    return json(page, { maxAge: 5, swr: 30 });
  });
}
