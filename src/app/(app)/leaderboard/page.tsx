import type { Metadata } from "next";
import { SITE_OG_IMAGE } from "@/lib/og";
import { LeaderTable } from "@/components/leaderboard/LeaderTable";
import { SectionHead } from "@/components/ui/SectionHead";
import { Hand } from "@/design/Hand";
import "@/components/leaderboard/board.css";

const description = "Callers ranked by settled, unlevered returns, scored on Phoenix one-minute mark candles.";
export const metadata: Metadata = {
  title: "Leaderboard",
  description,
  openGraph: { title: "Leaderboard · Receipts", description, images: [SITE_OG_IMAGE] },
};

/**
 * /leaderboard (DESIGN §8.2 "The two unspecified page heads"). Owner `app3`.
 * `SectionHead` with the `{R}` ring, "Ranked by receipts." in Doto at a fixed
 * 56 px (44 px below 768), the ballpoint aside, the method paragraphs as they
 * were, then the board.
 */
export default function LeaderboardPage() {
  return (
    // `overflow-x-clip`: the deal throws its slips in from a wider angle than
    // they land at, and Chrome kept the throw's first frame as scrollable
    // overflow until the next layout (measured at 360: the page scrolled 1 px
    // sideways, 334 px of slip after any relayout, 345 before). Clipped at
    // the shell's own edges, which are the viewport's, so no landed slip is cut.
    <div className="shell overflow-x-clip pt-10 md:pt-12">
      <header className="lb-page-head">
        <h1 className="sr-only">Leaderboard</h1>
        <SectionHead idx="{R}" title="Ranked by receipts." className="lb-shead" />
        <div className="lb-page-sub">
          <div className="lb-page-copy">
            <p>
              Every number here comes from settled calls: unlevered return from the Phoenix mark at the slot the call
              landed to the first touch of its target or stop, or the close at expiry.
            </p>
            <p className="lb-page-quiet">No self-reported PnL. No screenshots. No deleted tweets.</p>
          </div>
          <p className="lb-page-aside">
            <Hand voice="caller">every call counts. losers too.</Hand>
          </p>
        </div>
      </header>
      <LeaderTable />
    </div>
  );
}
