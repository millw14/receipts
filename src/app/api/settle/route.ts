import { handle, json, searchParams } from "@/lib/server/http";
import { refreshOpenCalls } from "@/lib/server/settle";

export const maxDuration = 60;

/** GET /api/settle → { checked, settled, errors }: score open calls now (cron-friendly, throttled). */
export async function GET(req: Request) {
  return handle(async () => {
    const force = searchParams(req).force === "1";
    const out = await refreshOpenCalls({ force });
    return json({
      checked: out.length,
      settled: out.filter((o) => o.final).map((o) => o.id),
      errors: out.filter((o) => o.error).map((o) => ({ id: o.id, error: o.error })),
    });
  });
}
