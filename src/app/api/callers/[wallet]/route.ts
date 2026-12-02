import { background, handle, json, parse, searchParams, wantsDemo, zPubkey } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";
import { callerPage } from "@/lib/server/views";

/** GET /api/callers/:wallet → CallerResponse { stats, calls } */
export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  return handle(async () => {
    const wallet = parse(zPubkey, (await params).wallet);
    const page = await callerPage(wallet, wantsDemo(searchParams(req)));
    background(() => refreshOpenCalls());
    return json(page, { maxAge: 5, swr: 30 });
  });
}
