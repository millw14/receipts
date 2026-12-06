import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { ogFonts } from "@/components/og/fonts";
import { siteHost } from "@/components/og/host";
import { HomeCard } from "@/components/og/ReceiptCard";
import { specimen } from "@/components/receipt/model";
import { EXAMPLE_ENTRY, EXAMPLE_PIN } from "@/stage/exampleCall";
import { FIRST_TOUCH } from "@/stage/story";
import { exampleStory } from "@/stage/kit/example";

export const alt = "Receipts: trade calls stamped on Solana at Phoenix's mark price, with a specimen receipt";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  // Render at request time. Under Cache Components a static ImageResponse is
  // round-tripped through Flight before satori sees it, and in Next 16.4 that
  // path produced a blank PNG for this card. Crawlers cache the result anyway.
  await connection();
  // The card's specimen is the intro's example call (ERRATA 2026-12-06 17:00 "One example
  // everywhere"): real Phoenix SOL-PERP history, read from the one source, settled at its first
  // touch and still overprinted SPECIMEN. No number is written here.
  const s = specimen(EXAMPLE_ENTRY);
  const story = exampleStory();
  const stampMs = Date.parse(EXAMPLE_PIN.stamp);
  const sample = {
    ...s,
    entry: story.entry,
    tp: story.tp,
    sl: story.sl,
    horizonSecs: EXAMPLE_PIN.horizonH * 3600,
    createdAt: EXAMPLE_PIN.stamp,
    expiresAt: new Date(stampMs + EXAMPLE_PIN.horizonH * 3600_000).toISOString(),
    slot: EXAMPLE_PIN.slot,
    status: "target" as const,
    exitPrice: story.tp,
    exitAt: new Date(EXAMPLE_PIN.bars[FIRST_TOUCH].t).toISOString(),
    returnPct: ((story.tp - story.entry) / story.entry) * 100,
    markPrice: story.tp,
  };
  return new ImageResponse(<HomeCard sample={sample} host={siteHost()} />, {
    ...size,
    fonts: await ogFonts(),
    headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
  });
}
