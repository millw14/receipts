import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, Doto, Host_Grotesk, Martian_Mono } from "next/font/google";
import "@/design/tokens.css";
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
  themeColor: "#ECEAE4",
  colorScheme: "light",
};

/**
 * The root layout (DESIGN v1.1 §8.1, BUILD-PLAN §3).
 *
 * It keeps four things and nothing else: `<html>`, `<body>`, the font
 * declarations, and the DOM grain host. Providers, Nav, Footer and DemoPill
 * live in `src/app/(app)/layout.tsx` so the intro group renders no app chrome.
 *
 * `colorScheme` is `'light'` and `themeColor` is `--r-paper` `#ECEAE4`: a dark
 * colour scheme on a paper page inverts the native form controls and the
 * scrollbar.
 *
 * `tokens.css` is imported BEFORE `globals.css` so every `--r-*` has resolved
 * by the time the app's `@theme` alias layer reads it (§8.0).
 *
 * `#r-grain` is the host element for the runtime-generated grain tile of §5.7.
 * It carries no styling here on purpose: `src/design/grain.ts` (owner `dsys`,
 * Wave 1a) sets its position, blob background and `pointer-events: none` when
 * it attaches, so an unmounted grain layer is inert rather than a stray
 * full-viewport overlay.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${host.variable} ${martian.variable} ${doto.variable} ${stencil.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <div id="r-grain" aria-hidden="true" />
      </body>
    </html>
  );
}
