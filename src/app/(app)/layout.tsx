import type { ReactNode } from "react";
import { DemoPill } from "@/components/chrome/DemoPill";
import { Footer } from "@/components/chrome/Footer";
import { Grain } from "@/components/chrome/Grain";
import { HandoffFade } from "@/components/chrome/HandoffFade";
import { Nav } from "@/components/chrome/Nav";
import { Providers } from "@/components/Providers";
import { RING_MASK_VARS } from "@/components/ui/ringMask";
// The dsys aliases (`.btn`, `.stamp`, `.r-num`, `.perf`, `.ico`, `.ticket`,
// `.deboss`) on every app route, whether or not a page renders the component
// that would otherwise import them: this is globals.css's re-export (§8.0).
import "@/design/paper.css";
// Every app route's own sheet, loaded once by the shell (ERRATA 2026-12-04
// 14:55). A `<Link>` prefetch hints the TARGET route's stylesheets as
// `<link rel=preload as=style>`: on /c that was the tape's, the board's, /new's
// and /u's, never applied there, so the production console logged "preloaded
// but not used within a few seconds" for each one, on every route. The browser
// fetched them anyway (every page links to the others), so applying them here
// costs a parse, not a byte, and a navigation then waits on no sheet. Each is
// namespaced (`r-`/`rc-`, `ru-`, `fl-`/`cc-`, `tk-`, `lb-`, `rn-`), and the
// order keeps the bases (ui, receipt) ahead of the sheets that set receipts in
// context, as every page imported them.
import "@/components/ui/ui.css";
import "@/components/receipt/receipt.css";
import "@/components/feed/feed.css";
import "@/components/home/home.css";
import "@/components/leaderboard/board.css";
import "@/components/caller/caller.css";
import "@/components/call/call.css";
import "@/components/new/new.css";

/*
 * The sixth family (DESIGN §5.3, §5.8). Host Grotesk is the app's body face and
 * never appears in the intro, so it is declared here rather than in the root
 * layout: the intro route group never loads it, while `preload: true` still
 * keeps the app's first paint unflashed.
 *
 * The import and the call share one physical line on purpose. BUILD-PLAN §5's
 * font-placement acceptance greps this file for the family's identifier and
 * expects ONE matching line, and none in the root layout; `grep -c` counts
 * lines, not occurrences. next/font rejects a namespace import outright ("Font
 * loaders can't have namespace imports", verified against this tree), and an
 * aliased import would hide the identifier from the sibling check that counts
 * six family constructors across the two layouts. One line satisfies both.
 * Keep it on one line, and keep the identifier out of these comments.
 */
// prettier-ignore
import { Host_Grotesk } from 'next/font/google'; const ui = Host_Grotesk({ subsets: ["latin"], variable: "--r-ff-ui", preload: true, display: "swap" });

/**
 * The app route group's layout (DESIGN §8.1, BUILD-PLAN §3).
 *
 * Providers, Nav, Footer and DemoPill moved here out of the root layout, so the
 * intro route group renders none of the app chrome. Route groups do not appear
 * in a URL, so `/app`, `/c/[id]`, `/u/[wallet]`, `/new` and `/leaderboard` keep
 * the paths they had before the move.
 *
 * The flex column that used to be on `<body>` is reproduced here as
 * `flex flex-1 flex-col` inside the root layout's `flex min-h-full flex-col`
 * body, so `<main className="flex-1">` still pushes the Footer to the bottom of
 * a short page exactly as it did before.
 *
 * The page is `.r-app`: `--r-paper` with the 16 px dot grid (§8.1), plus the
 * §5.7 grain on the root layout's `#r-grain`, attached here. `font-sans` sits
 * on this element because `--r-ff-ui` is declared here, below <body>. The §6
 * hand ring's mask is set here too, built from dsys's `ring` path (ui/ringMask).
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${ui.variable} r-app font-sans flex flex-1 flex-col`} style={RING_MASK_VARS}>
      <Grain />
      <Providers>
        {/* After the intro's hand-off: fades in what its sheet did not print (ERRATA 2026-12-05 01:10). */}
        <HandoffFade />
        {/* The first stop on every app page (A11Y-10): past the menu, wallet, brand and demo pill. */}
        <a className="r-app-skip" href="#main">
          Skip to content
        </a>
        <Nav />
        <main id="main" tabIndex={-1} className="flex-1">
          {children}
        </main>
        <Footer />
        <DemoPill />
      </Providers>
    </div>
  );
}
