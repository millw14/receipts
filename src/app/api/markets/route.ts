import { handle, json, searchParams } from "@/lib/server/http";
import { listMarkets } from "@/lib/server/phoenix";

/** GET /api/markets → { markets: MarketView[] } (most-traded first; `?all=1` includes closed venues) */
export async function GET(req: Request) {
  return handle(async () => {
    const q = searchParams(req);
    const markets = await listMarkets();
    return json({ markets: q.all === "1" ? markets : markets.filter((m) => m.markPrice != null) }, { maxAge: 10 });
  });
}
