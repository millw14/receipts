import type { Metadata } from "next";
import Link from "next/link";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { Glyph } from "@/design/glyphs/Glyph";
import { NAV } from "@/design/tokens";
import "@/design/paper.css";

export const metadata: Metadata = { title: "No such page" };

/**
 * The root not-found, for any URL no route matches (DESIGN §8.2 "New route
 * file", §8.4). Owner `og2` (was `app2`; Wave 3 "root 404 polish").
 *
 * It is the app's not-found receipt — `ErrorVoid`'s torn blank sheet, the
 * words stencilled on it, **Back to the tape** → `/app` — with the words
 * saying what is actually missing: a page, not a receipt.
 *
 * It renders in the ROOT layout, outside `(app)/layout.tsx`, so there is no Nav
 * or Footer here, and none is imported: Next ships the root `not-found.js` with
 * EVERY route, the intro included, and loads the client components it imports
 * there (Next 16 docs, file-conventions/not-found). The Nav is a client tree
 * (wallet, slot HUD) and `chrome.css` is 27 KB, so the masthead is the
 * wordmark alone, drawn from the same tokens as the nav's brand (`NAV`: 64 / 48
 * px strip, 24 / 16 px gutter, 22 px glyph, Doto 20 at wght 850, ROND 40) and
 * linking home. `ErrorVoid` was already this file's import, and `Glyph` already
 * reaches every route through its `PaperButton`, so the masthead adds no client
 * module.
 */
export default function NotFound() {
  return (
    <div className="r-app flex flex-1 flex-col" data-route="not-found">
      {/* NAV.h / NAV.padX from 1240 px, NAV.hCompact / NAV.padXMobile below it (chrome.css's breakpoint). */}
      <header className="mx-auto flex h-12 w-full max-w-[1440px] shrink-0 items-center px-4 min-[1240px]:h-16 min-[1240px]:px-6">
        <Link
          href="/"
          aria-label="Receipts — home"
          className="inline-flex min-h-11 items-center gap-[9px] text-(--r-ink) no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--r-ink)"
        >
          <Glyph name="logo" size={NAV.logoGlyph} />
          <span
            className="whitespace-nowrap leading-none"
            style={{
              fontFamily: "var(--r-ff-doto), ui-monospace, monospace",
              fontSize: NAV.brandSize,
              fontWeight: 850,
              fontVariationSettings: '"ROND" 40',
            }}
          >
            Receipts
          </span>
        </Link>
      </header>
      <main className="shell flex flex-1 flex-col justify-center pb-28 pt-8 md:pt-12 [&_.r-void-msg]:mt-2!">
        <ErrorVoid notFound words="No such page" message="No page at that address. Check the link, or browse the tape." />
      </main>
    </div>
  );
}
