import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, Doto, Host_Grotesk, Martian_Mono } from "next/font/google";
import { DemoPill } from "@/components/chrome/DemoPill";
import { Footer } from "@/components/chrome/Footer";
import { Nav } from "@/components/chrome/Nav";
import { Providers } from "@/components/Providers";
import "./globals.css";

const host = Host_Grotesk({ subsets: ["latin"], variable: "--ff-host", display: "swap" });
const martian = Martian_Mono({
  subsets: ["latin"],
  variable: "--ff-martian",
  axes: ["wdth"],
  display: "swap",
});
const doto = Doto({ subsets: ["latin"], variable: "--ff-doto", display: "swap" });
const stencil = Big_Shoulders_Stencil({
  subsets: ["latin"],
  variable: "--ff-stencil",
  weight: ["800"],
  display: "swap",
  adjustFontFallback: false,
});

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: {
    default: "Receipts — trade calls on the record",
    template: "%s · Receipts",
  },
  description:
    "Post a trade call stamped on Solana at Phoenix's mark price. Followers copy it in one tap on Phoenix perps. Scorecards nobody can edit.",
  applicationName: "Receipts",
  openGraph: {
    type: "website",
    siteName: "Receipts",
    title: "Receipts — trade calls on the record",
    description: "Calls stamped on Solana. Copied on Phoenix. Scored by candles nobody controls.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a09",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${host.variable} ${martian.variable} ${doto.variable} ${stencil.variable} h-full`}
    >
      <body className="flex min-h-full flex-col bg-ink text-bone antialiased">
        <Providers>
          <Nav />
          <main className="flex-1">{children}</main>
          <Footer />
          <DemoPill />
        </Providers>
      </body>
    </html>
  );
}
