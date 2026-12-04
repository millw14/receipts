import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { ogFonts } from "@/components/og/fonts";
import { siteHost } from "@/components/og/host";
import { NotFoundCard, ReceiptCard } from "@/components/og/ReceiptCard";
import { callDetail } from "@/lib/server/views";

export const alt = "A trade call receipt, stamped on Solana and priced by Phoenix";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const host = siteHost();

/**
 * A missing or malformed id still answers 200 with a 1200 × 630 PNG: the
 * NO SUCH RECEIPT card, never an HTML 404, so a dead link unfurls as this
 * product instead of as a broken image.
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [detail, fonts] = await Promise.all([callDetail(id).catch(() => null), ogFonts()]);
  const settled = !!detail && ["target", "stopped", "closed"].includes(detail.call.status);
  return new ImageResponse(
    detail ? <ReceiptCard call={detail.call} caller={detail.caller ?? null} host={host} /> : <NotFoundCard host={host} />,
    {
      ...size,
      fonts,
      headers: {
        // Settled receipts never change; live ones refresh about once a minute for unfurlers.
        "cache-control": settled ? "public, max-age=86400, immutable" : "public, max-age=60, s-maxage=60",
      },
    },
  );
}
