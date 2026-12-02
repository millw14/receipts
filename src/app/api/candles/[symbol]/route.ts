import { z } from "zod";
import { badRequest, handle, json, notFound, parse, searchParams, zSymbol } from "@/lib/server/http";
import { getMarkBars, getMarketConfig, TIMEFRAMES, timeframeFor, type Timeframe } from "@/lib/server/phoenix";

const Q = z.object({
  from: z.coerce.number().finite().optional(),
  to: z.coerce.number().finite().optional(),
  tf: z.enum(Object.keys(TIMEFRAMES) as [Timeframe, ...Timeframe[]]).optional(),
});

/** Accept ms or seconds. */
const ms = (x: number) => (x < 1e12 ? x * 1000 : x);

/**
 * GET /api/candles/:symbol?from&to&tf → { symbol, timeframe, bars: Bar[] }
 * Mark-price OHLC. from/to in ms (or s); default last 24 h. tf defaults to a size that keeps ≤ ~1500 bars.
 */
export async function GET(req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  return handle(async () => {
    const symbol = parse(zSymbol, decodeURIComponent((await params).symbol));
    const q = parse(Q, searchParams(req));
    const m = await getMarketConfig(symbol);
    if (!m) throw notFound(`Unknown market ${symbol}`);
    const to = q.to != null ? ms(q.to) : Date.now();
    const from = q.from != null ? ms(q.from) : to - 24 * 3600_000;
    if (!(to > from)) throw badRequest("`to` must be after `from`");
    const timeframe = q.tf ?? timeframeFor(to - from);
    if ((to - from) / TIMEFRAMES[timeframe] > 5000) throw badRequest("Range too large for this timeframe");
    const bars = await getMarkBars(m.symbol, from, to, timeframe);
    const live = to > Date.now() - TIMEFRAMES[timeframe];
    return json({ symbol: m.symbol, timeframe, bars }, { maxAge: live ? 5 : 300 });
  });
}
