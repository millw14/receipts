import type { Metadata } from "next";
import Link from "next/link";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { Glyph } from "@/design/glyphs/Glyph";
import { NAV } from "@/design/tokens";
import "@/design/paper.css";

export const metadata: Metadata = { title: "No such page" };

/** The nav's wordmark type (`NAV`: Doto at wght 850, ROND 40). */
const WORDMARK = { fontFamily: "var(--r-ff-doto), ui-monospace, monospace", fontWeight: 850, fontVariationSettings: '"ROND" 40' };

/**
 * The root not-found, for any URL no route matches (DESIGN §8.2 "New route
 * file", §8.4). Owner `og2` (was `app2`; Wave 3 "root 404 polish").
 *
 * It is the app's not-found receipt — `ErrorVoid`'s torn blank sheet, the
 * words stencilled on it, **Back to the tape** → `/app` — with the words
 * saying what is actually missing: a page, not a receipt.
 *
 * It renders in the ROOT layout, outside `(app)/layout.tsx`, so there is no Nav,
 * Footer or JS grain here, and none is imported: Next ships the root
 * `not-found.js` with EVERY route, the intro included, and loads the client
 * components it imports there (Next 16 docs, file-conventions/not-found). The
 * Nav is a client tree (wallet, slot HUD) and `chrome.css` is 27 KB, so the
 * masthead is the wordmark alone, drawn from the same tokens as the nav's brand
 * (`NAV`: 64 / 48 px strip, 24 / 16 px gutter, 22 px glyph, Doto 20 at wght
 * 850, ROND 40) and linking home; the footer is the Footer's perforated rule
 * and one line of plain links; and the grain is `paper.css`'s static tile on
 * `[data-route="not-found"]`. `ErrorVoid` was already this file's import, and
 * `Glyph` already reaches every route through its `PaperButton`, so none of it
 * adds a client module.
 *
 * `ErrorVoid` sets its words as an h2, so the page's h1 is a visually hidden
 * one with the same words.
 */
export default function NotFound() {
  return (
    <div className="r-app flex flex-1 flex-col" data-route="not-found">
      {/* NAV.h / NAV.padX from 1240 px, NAV.hCompact / NAV.padXMobile below it (chrome.css's breakpoint). */}
      <header className="mx-auto flex h-12 w-full max-w-[1440px] shrink-0 items-center px-4 min-[1240px]:h-16 min-[1240px]:px-6">
        {/* No prefetch into the intro (r18, PERF18-F7), as Nav.tsx's brand link: prefetching `/` from
            a 404 pulled the intro's whole world (three, gsap, lenis; 733 KB) 230 ms after load. */}
        <Link
          href="/"
          prefetch={false}
          aria-label="Receipts — home"
          className="inline-flex min-h-11 items-center gap-[9px] text-(--r-ink) no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--r-ink)"
        >
          <Glyph name="logo" size={NAV.logoGlyph} />
          <span className="whitespace-nowrap leading-none" style={{ ...WORDMARK, fontSize: NAV.brandSize }}>
            Receipts
          </span>
        </Link>
      </header>
      <main className="shell flex flex-1 flex-col justify-center pb-28 pt-8 md:pt-12 [&_.r-void-msg]:mt-2!">
        <ErrorVoid notFound words="No such page" message="No page at that address. Check the link, or browse the tape." />
      </main>
      <footer className="r-nf-foot">
        <div className="r-nf-foot-row mx-auto w-full max-w-[1440px] px-4 min-[1240px]:px-6">
          <Link href="/" prefetch={false} className="r-nf-link r-nf-brand">
            {/* Doto's floor is 18 px (ART-12): the footer mark sits one step under the header's 20. */}
            <Glyph name="logo" size={18} />
            <span className="whitespace-nowrap leading-none" style={{ ...WORDMARK, fontSize: 18 }}>
              Receipts
            </span>
          </Link>
          <nav aria-label="Receipts" className="r-nf-foot-nav">
            <Link href="/app" className="r-nf-link">
              The tape
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/leaderboard" className="r-nf-link">
              Leaderboard
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
