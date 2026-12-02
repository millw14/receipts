import type { ReactNode } from "react";
import { DemoPill } from "@/components/chrome/DemoPill";
import { Footer } from "@/components/chrome/Footer";
import { Nav } from "@/components/chrome/Nav";
import { Providers } from "@/components/Providers";

/**
 * The app route group's layout (DESIGN v1.1 §8.1, BUILD-PLAN §3).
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
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <Providers>
        <Nav />
        <main className="flex-1">{children}</main>
        <Footer />
        <DemoPill />
      </Providers>
    </div>
  );
}
