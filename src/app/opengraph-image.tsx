import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { ogFonts } from "@/components/og/fonts";
import { HomeCard } from "@/components/og/ReceiptCard";
import { specimen } from "@/components/receipt/model";

export const alt = "Receipts: trade calls stamped on Solana at Phoenix's mark price, with a specimen receipt";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  // Render at request time. Under Cache Components a static ImageResponse is
  // round-tripped through Flight before satori sees it, and in Next 16.4 that
  // path produced a blank PNG for this card. Crawlers cache the result anyway.
  await connection();
  const s = specimen(null);
  // A settled specimen reads better as a share card; it is overprinted SPECIMEN.
  const sample = {
    ...s,
    status: "target" as const,
    exitPrice: s.tp,
    returnPct: s.entry && s.tp ? ((s.tp - s.entry) / s.entry) * 100 : null,
  };
  const host = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").host;
  return new ImageResponse(<HomeCard sample={sample} host={host} />, {
    ...size,
    fonts: await ogFonts(),
    headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
  });
}
