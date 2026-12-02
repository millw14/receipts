// Pages that set their own `openGraph` replace the layout's object, which also
// drops the root opengraph-image. Spread this back in.
export const SITE_OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Receipts: trade calls stamped on Solana at Phoenix's mark price",
};
