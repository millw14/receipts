import Link from "next/link";
import { Tape } from "@/components/feed/Tape";
import { Hero } from "@/components/home/Hero";
import { HowItWorks } from "@/components/home/HowItWorks";
import { Proof } from "@/components/home/Proof";
import { Ticker } from "@/components/home/Ticker";
import { LeaderTable } from "@/components/leaderboard/LeaderTable";
import { SectionHead } from "@/components/ui/SectionHead";

export default function Home() {
  return (
    // `data-route="app-feed"` is DESIGN §8.1/§8.2's greppable marker for this
    // route: the feed itself is client-rendered, so the proxy acceptance needs
    // something in the SSR'd markup to assert on. An unstyled block wrapper
    // changes no geometry.
    <div data-route="app-feed">
      <Hero />
      <Ticker />
      <Tape />
      <HowItWorks />
      <Proof idx="03" />
      <section className="shell pt-28">
        <SectionHead
          idx="04"
          title="Leaderboard"
          right={
            <Link href="/leaderboard" className="hover:text-bone">
              Full board →
            </Link>
          }
        />
        <div className="mt-6">
          <LeaderTable limit={5} showSorts={false} />
        </div>
      </section>
    </div>
  );
}
