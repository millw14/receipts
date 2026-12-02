import { z } from "zod";
import { background, handle, json, parse, searchParams, wantsDemo, zPubkey, zSymbol } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";
import { feedPage } from "@/lib/server/views";

const Q = z.object({
  caller: zPubkey.optional(),
  market: zSymbol.optional(),
  status: z.enum(["open", "settled"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
});

/** GET /api/calls?caller&market&status&limit&cursor → CallsPage (newest first) */
export async function GET(req: Request) {
  return handle(async () => {
    const raw = searchParams(req);
    const q = parse(Q, raw);
    const page = await feedPage({ ...q, demo: wantsDemo(raw) });
    background(() => refreshOpenCalls());
    return json(page, { maxAge: 3, swr: 10 });
  });
}
