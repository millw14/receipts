import { z } from "zod";
import { background, demoMode, handle, json, parse, searchParams, zPubkey, zSymbol } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";
import { feedPage } from "@/lib/server/views";

const Q = z.object({
  caller: zPubkey.optional(),
  market: zSymbol.optional(),
  status: z.enum(["open", "settled"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
});

/**
 * GET /api/calls?caller&market&status&limit&cursor&demo → CallsPage + `fill` (newest first).
 * No `demo` flag: the live rows, then — while the live tape is thin — the example rows after them
 * (`fill: true`); `demo=0` live only; `demo=1` live and demo mixed by time (views.feedPage).
 */
export async function GET(req: Request) {
  return handle(async () => {
    const raw = searchParams(req);
    const q = parse(Q, raw);
    const page = await feedPage(q, demoMode(raw));
    background(() => refreshOpenCalls());
    return json(page, { maxAge: 3, swr: 10 });
  });
}
