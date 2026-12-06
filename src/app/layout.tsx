import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, Doto, Martian_Mono, Nanum_Pen_Script, Newsreader } from 'next/font/google';
import "@/design/tokens.css";
import { siteUrl } from "@/lib/site";
import "./globals.css";

/*
 * Five of the six families (DESIGN §5.3, §5.8). The sixth, Host Grotesk, is
 * declared in `src/app/(app)/layout.tsx` instead: it is the app's body face and
 * never appears in the intro, so declaring it in the app group keeps it out of
 * the intro's bundle while still preloading it for every app route.
 *
 * The `variable:` names are the whole type system's resolution path — CSS reads
 * them and so does canvas text through `--r-ff-*` (§5.10) — which is why
 * `tokens.css` deliberately does NOT declare them: next/font emits them on
 * <html> and a `:root` rule there would race the generated one.
 *
 * Preloading is on for exactly Doto, Newsreader and Martian Mono, the three
 * families on the loader's PAPER line (§5.3). Stencil and the hand swap in.
 * Three preloads is a greppable acceptance, so keep the literal out of here.
 */
const doto = Doto({
  subsets: ["latin"],
  variable: "--r-ff-doto",
  axes: ["ROND"],
  preload: true,
  display: "swap",
});
const news = Newsreader({
  subsets: ["latin"],
  variable: "--r-ff-news",
  style: ["normal", "italic"],
  axes: ["opsz"],
  preload: true,
  display: "swap",
});
const martian = Martian_Mono({
  subsets: ["latin"],
  variable: "--r-ff-mono",
  axes: ["wdth"],
  preload: true,
  display: "swap",
});
const stencil = Big_Shoulders_Stencil({
  subsets: ["latin"],
  variable: "--r-ff-stencil",
  weight: ["800"],
  preload: false,
  display: "swap",
  adjustFontFallback: false,
});
const hand = Nanum_Pen_Script({
  subsets: ["latin"],
  variable: "--r-ff-hand",
  weight: "400",
  preload: false,
  display: "swap",
});

/*
 * Every absolute og:/twitter: URL is built on this. NEXT_PUBLIC_SITE_URL first, then the Vercel
 * production domain, then the deployment's Vercel URL, and localhost only off Vercel (app10): an
 * unset variable on a Vercel deploy no longer points every unfurl at localhost:3000.
 */
const site = siteUrl();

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
      className={`${doto.variable} ${news.variable} ${martian.variable} ${stencil.variable} ${hand.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <div id="r-grain" aria-hidden="true" />
      </body>
    </html>
  );
}
