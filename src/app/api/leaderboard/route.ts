import { z } from "zod";
import { background, demoMode, handle, json, parse, searchParams } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";
import { leaderboard } from "@/lib/server/views";

const Q = z.object({
  sort: z.enum(["return", "winrate", "followers", "calls"]).default("return"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** GET /api/leaderboard?sort=return|winrate|followers|calls&limit&demo → LeaderboardResponse + `fill` (views.leaderboard) */
export async function GET(req: Request) {
  return handle(async () => {
    const raw = searchParams(req);
    const q = parse(Q, raw);
    const body = await leaderboard(q.sort, q.limit, demoMode(raw));
    background(() => refreshOpenCalls());
    return json(body, { maxAge: 10, swr: 60 });
  });
}
