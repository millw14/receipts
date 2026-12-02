"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { fromCall, specimen } from "@/components/receipt/model";
import { Printer } from "@/components/receipt/Printer";
import { Receipt } from "@/components/receipt/Receipt";
import { fetchFeed, fetchMarkets } from "@/lib/client/api";
import { useApi } from "@/lib/client/useApi";

const LINES = ["Receipts", "or it didn’t", "happen."];

export function Hero() {
  const feed = useApi("feed:latest", () => fetchFeed({ limit: 24 }), { refreshMs: 20_000 });
  const markets = useApi("markets", fetchMarkets, { refreshMs: 30_000 });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 1400);
    return () => clearTimeout(t);
  }, []);

  const calls = feed.data?.calls ?? [];
  const pick = calls.find((c) => c.status === "open" && c.entry != null) ?? calls.find((c) => c.entry != null);
  const sol = markets.data?.find((m) => m.symbol.toUpperCase() === "SOL");
  const ready = feed.data !== undefined || feed.error !== undefined || waited;
  const data = pick ? fromCall(pick) : specimen(sol?.markPrice ?? null);

  return (
    <section className="relative border-b border-hair">
      <div className="shell grid grid-cols-1 gap-y-10 pb-6 pt-10 lg:grid-cols-12 lg:gap-x-8 lg:pt-16">
        <div className="flex min-w-0 flex-col lg:col-span-7">
          <motion.p
            className="label"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
          >
            <span className="label-idx">{"{00}"}</span>&nbsp;&nbsp;Trade calls, on the record
          </motion.p>

          <h1 className="mt-6 text-[clamp(56px,9.2vw,148px)] font-light leading-[0.86] tracking-[-0.055em] text-bone">
            {LINES.map((l, i) => (
              <span key={l} className="block overflow-hidden pb-[0.06em]">
                <motion.span
                  className="block"
                  initial={{ y: "105%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 1.1, delay: 0.15 + i * 0.09, ease: [0.16, 1, 0.3, 1] }}
                >
                  {i === 2 ? (
                    <>
                      happen<span className="text-hi">.</span>
                    </>
                  ) : (
                    l
                  )}
                </motion.span>
              </span>
            ))}
          </h1>

          <motion.div
            className="mt-10 grid max-w-[620px] gap-8 sm:grid-cols-[1fr_auto] sm:items-end"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="text-[17px] leading-[1.5] text-bone-2">
              Post a trade call stamped on Solana at Phoenix&apos;s mark price. Anyone can copy it in one
              tap. Nobody can edit the scorecard, not even you.
            </p>
          </motion.div>

          <motion.div
            className="mt-8 flex flex-wrap items-center gap-3"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
          >
            <Link href="/new" className="btn btn-lg btn-hi">
              Post a call <span aria-hidden>→</span>
            </Link>
            <Link href="#tape" className="btn btn-lg">
              Read the tape
            </Link>
          </motion.div>

          <dl className="mt-16 grid max-w-[620px] grid-cols-3 border-t border-hair pt-5">
            {[
              ["Markets", markets.data ? String(markets.data.length) : "—", "Phoenix perps"],
              ["Pricing", "1-min", "mark candles"],
              ["Edits", "0", "allowed, ever"],
            ].map(([k, v, s]) => (
              <div key={k} className="min-w-0 border-l border-hair pl-3 first:border-l-0 first:pl-0 sm:pl-4">
                <dt className="label">{k}</dt>
                <dd className="mt-2 text-[24px] font-light leading-none tracking-[-0.03em] text-bone tnum sm:text-[28px]">{v}</dd>
                <dd className="mt-1.5 text-[11.5px] text-bone-3 sm:text-[12.5px]">{s}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative min-w-0 lg:col-span-5">
          <div className="mx-auto max-w-[460px] lg:mr-0">
            <div className="mb-3 flex items-center justify-between">
              <span className="label">
                {pick ? (
                  <>
                    <span className="live-dot mr-2 text-long" />
                    Latest receipt
                  </>
                ) : (
                  "Specimen receipt"
                )}
              </span>
              {pick && (
                <Link href={`/c/${pick.id}`} className="label hover:text-bone">
                  Open →
                </Link>
              )}
            </div>
            {ready ? (
              <Printer printKey={data.id ?? "specimen"}>
                {pick ? (
                  <Link href={`/c/${pick.id}`} aria-label="Open the latest receipt">
                    <Receipt data={data} stampDelay={2.5} />
                  </Link>
                ) : (
                  <Receipt data={data} stampDelay={2.5} />
                )}
              </Printer>
            ) : (
              <div className="slot mx-auto w-full max-w-[396px]" />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
