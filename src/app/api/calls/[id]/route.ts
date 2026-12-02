import { handle, json, parse, zCallId } from "@/lib/server/http";
import { callDetail } from "@/lib/server/views";

export const maxDuration = 30;

/** GET /api/calls/:id → CallDetailResponse (+ timeframe of bars). Scores the call first if stale. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    void req.url; // request-time route
    const id = parse(zCallId, (await params).id);
    const detail = await callDetail(id);
    const settled = detail.call.status !== "open" && detail.call.status !== "pending";
    return json(detail, { maxAge: settled ? 60 : 3, swr: settled ? 600 : 10 });
  });
}
