import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { ogFonts } from "@/components/og/fonts";
import { siteHost } from "@/components/og/host";
import { NotFoundCard, ReceiptCard } from "@/components/og/ReceiptCard";
import { HttpError, zCallId } from "@/lib/server/http";
import { callCard } from "@/lib/server/views";

// Neutral on purpose (HON-07): the alt is one static string for every receipt, seeded demo rows
// included, so it makes no "stamped on Solana" claim; the card itself says which kind it is. It
// also names the NO SUCH RECEIPT card (r18, A18-13): a dead link's page carries this same alt, and
// file-based metadata cannot be overridden per page, so the one string says both cards.
export const alt = "A Receipts card: the call’s market, side, levels and return, or NO SUCH RECEIPT when no call has this number";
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
    return await callCard(parsed.data);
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
        // A settled receipt's own numbers never change, but its caller line (win rate,
        // settled count) does, so it is not "immutable" (perf-07): a CDN keeps it an hour
        // and serves the old card for a day while it refreshes. Live ones (and a confirmed
        // miss, which a pending call can become) refresh about once a minute for unfurlers.
        "cache-control": settled
          ? "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
          : "public, max-age=60, s-maxage=60",
      },
    },
  );
}
