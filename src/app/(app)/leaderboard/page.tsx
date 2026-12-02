import type { Metadata } from "next";
import { SITE_OG_IMAGE } from "@/lib/og";
import { LeaderTable } from "@/components/leaderboard/LeaderTable";

const description = "Callers ranked by settled, unlevered returns, scored on Phoenix one-minute mark candles.";
export const metadata: Metadata = {
  title: "Leaderboard",
  description,
  openGraph: { title: "Leaderboard · Receipts", description, images: [SITE_OG_IMAGE] },
};

export default function LeaderboardPage() {
  return (
    <div className="shell pt-12 lg:pt-16">
      <div className="mb-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="label">
            <span className="label-idx">{"{L}"}</span>&nbsp;&nbsp;Leaderboard
          </p>
          <h1 className="mt-5 text-[clamp(44px,6vw,88px)] font-light leading-[0.9] tracking-[-0.05em] text-bone">
            Ranked by receipts<span className="text-hi">.</span>
          </h1>
        </div>
        <div className="space-y-3 self-end text-[14.5px] leading-relaxed text-bone-3 lg:col-span-5">
          <p>
            Every number here comes from settled calls: unlevered return from the Phoenix mark at the slot the call
            landed to the first touch of its target or stop, or the close at expiry.
          </p>
          <p className="text-bone-4">No self-reported PnL. No screenshots. No deleted tweets.</p>
        </div>
      </div>
      <LeaderTable />
    </div>
  );
}
