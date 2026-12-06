import type { Metadata } from "next";
import Link from "next/link";
import { PostCallCard } from "@/components/feed/PostCallCard";
import { Tape } from "@/components/feed/Tape";
import { Ticker } from "@/components/home/Ticker";
import { LeaderTable } from "@/components/leaderboard/LeaderTable";
import { SITE_OG_IMAGE } from "@/lib/og";

const description = "Trade calls on the record, each priced at Phoenix’s mark and scored by its candles.";
/** The tab says which page it is (HON-15): not the root's "Receipts — trade calls on the record". */
export const metadata: Metadata = {
  title: "Today’s tape",
  description,
  openGraph: { title: "Today’s tape · Receipts", description, images: [SITE_OG_IMAGE] },
};

/**
 * /app — the tape (DESIGN §8.2 "/app's composition", ERRATA 2026-12-04 03:56).
 * Owner `app3`.
 *
 * Top to bottom: `<Tape title="Today’s tape." />` — its slot bar, then the
 * receipt columns — beside the right rail, at >= 1280 px only, which holds
 * `<Ticker variant="rail" />`, `<LeaderTable limit={5} showSorts={false} />`
 * and the "Post a call" card. No hero: the intro at `/` carries the pitch, so
 * `home/Hero`, `home/HowItWorks` and `home/Proof` are unmounted, and there is
 * no separate leaderboard section below the feed.
 */
export default function Home() {
  return (
    // `data-route="app-feed"` is DESIGN §8.1/§8.2's greppable marker for this
    // route: the feed itself is client-rendered, so the proxy acceptance needs
    // something in the SSR'd markup to assert on.
    <div data-route="app-feed" className="shell pt-10 md:pt-12">
      <h1 className="sr-only">Receipts: the tape</h1>
      <div className="grid grid-cols-1 gap-x-10 gap-y-14 xl:grid-cols-[minmax(0,1fr)_336px]">
        <Tape title="Today’s tape." />
        <aside className="r-app-rail hidden xl:flex xl:flex-col xl:gap-10 xl:pt-1" aria-label="Marks, top callers and a new call">
          <Ticker variant="rail" />
          <section aria-labelledby="rail-board">
            <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-r-ink pb-2.5">
              <h2 id="rail-board" className="label text-r-ink">
                Leaderboard
              </h2>
              <Link href="/leaderboard" className="label hover:text-r-ink">
                Full board →
              </Link>
            </div>
            <LeaderTable limit={5} showSorts={false} />
          </section>
          <PostCallCard />
        </aside>
      </div>
    </div>
  );
}
