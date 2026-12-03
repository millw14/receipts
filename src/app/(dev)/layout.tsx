/**
 * src/app/(dev)/layout.tsx — the dev harness shell. Owner `core` (scaffold).
 *
 * WHY THIS FILE EXISTS. A route group is not a new root: `app/(dev)/dev/stage` still nests
 * inside `app/layout.tsx`, so without this file the app's `<Nav>` and `<Footer>` render on top
 * of the stage canvas and every shot in the gate has chrome in it (BUILD-PLAN §2 item 5).
 * This layout paints an opaque full-viewport BACKDROP over the app chrome and puts the page
 * in a positioned wrapper above it, so a `/dev/*` page is the only thing on screen.
 *
 * It cannot replace the root layout without moving `app/layout.tsx` into a sibling route
 * group, which is `app1`'s file — see REQUESTS.
 *
 * THE WINDOW STILL SCROLLS. The backdrop is fixed; the wrapper is in normal flow. That is
 * deliberate: `road`'s and `domA`'s acceptances drive this harness with the shotkit's
 * `--scroll 0,900,2700,5400`, which moves `window.scrollY`, and the ladder reads V from it.
 * A fixed, internally-scrolling shell would have silently pinned every one of those shots to
 * V 0. `/dev/stage` adds its own `totalV × 100vh` spacer to give the window somewhere to go.
 *
 * PRODUCTION GATE. The whole group 404s unless `NEXT_PUBLIC_DEV_PAGES=1`. That is what lets
 * `/dev/glyphs` expose `window.__rcptGlyphs` with no query flag at all (BUILD-PLAN §2 item 5)
 * while `debug.ts`'s two handles still need `?dev`, `?shot` or `?stats`.
 *
 * The props type is written out rather than taken from the generated `LayoutProps<…>`: a
 * route-group layout shares its parent's pathname, so it has no distinct generated key.
 */
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';

/** `NEXT_PUBLIC_*` is inlined at build time, so this is a constant fold, not runtime data. */
const DEV_PAGES = process.env.NEXT_PUBLIC_DEV_PAGES === '1';

/** DESIGN §1.8's paper and outline, so a dev page reads on the same field as the intro. */
export const DEV_PAPER = '#ECEAE4';
export const DEV_INK = '#16112B';

export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production' && !DEV_PAGES) notFound();

  return (
    <>
      {/* Opaque backdrop: hides the app's nav, footer and ink field. Below the canvas. */}
      <div
        aria-hidden
        style={{ position: 'fixed', inset: 0, zIndex: 30, background: DEV_PAPER }}
      />
      <div
        data-rcpt-dev=""
        style={{
          position: 'relative',
          zIndex: 50,
          minHeight: '100vh',
          color: DEV_INK,
          font: '400 13px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        {children}
      </div>
    </>
  );
}
