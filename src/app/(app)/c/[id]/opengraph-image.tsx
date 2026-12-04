import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { ogFonts } from "@/components/og/fonts";
import { siteHost } from "@/components/og/host";
import { NotFoundCard, ReceiptCard } from "@/components/og/ReceiptCard";
import { HttpError, zCallId } from "@/lib/server/http";
import { callDetail } from "@/lib/server/views";

export const alt = "A trade call receipt, stamped on Solana and priced by Phoenix";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const host = siteHost();

/**
 * The call, or `null` only on a CONFIRMED miss: an id that cannot be a call id,
 * or a lookup that answers 404. Any other failure (a database or upstream
 * error) throws, so the route answers 5xx, uncached, and the unfurler retries
 * instead of caching a real call as NO SUCH RECEIPT.
 */
async function lookup(id: string) {
  const parsed = zCallId.safeParse(id);
  if (!parsed.success) return null;
  try {
    return await callDetail(parsed.data);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
}

/**
 * A missing or malformed id still answers 200 with a 1200 × 630 PNG: the
 * NO SUCH RECEIPT card, never an HTML 404, so a dead link unfurls as this
 * product instead of as a broken image.
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [detail, fonts] = await Promise.all([lookup(id), ogFonts()]);
  const settled = !!detail && ["target", "stopped", "closed"].includes(detail.call.status);
  return new ImageResponse(
    detail ? <ReceiptCard call={detail.call} caller={detail.caller ?? null} host={host} /> : <NotFoundCard host={host} />,
    {
      ...size,
      fonts,
      headers: {
        // Settled receipts never change; live ones (and a confirmed miss, which
        // a pending call can become) refresh about once a minute for unfurlers.
        "cache-control": settled ? "public, max-age=86400, immutable" : "public, max-age=60, s-maxage=60",
      },
    },
  );
}
