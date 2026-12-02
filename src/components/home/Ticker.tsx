"use client";

import { fetchMarkets } from "@/lib/client/api";
import { fmtPct, fmtPrice } from "@/lib/client/format";
import { useApi } from "@/lib/client/useApi";
import type { MarketView } from "@/lib/types";

const FIRST = ["SOL", "BTC", "ETH", "NVDA", "TSLA", "XAU", "GOLD", "SPY", "QQQ", "AAPL", "JUP", "HYPE"];

function order(ms: MarketView[]) {
  const rank = (s: string) => {
    const i = FIRST.indexOf(s.toUpperCase());
    return i === -1 ? 100 : i;
  };
  return [...ms]
    .filter((m) => m.markPrice != null)
    .sort((a, b) => rank(a.symbol) - rank(b.symbol))
    .slice(0, 28);
}

export function Ticker() {
  const { data } = useApi("markets", fetchMarkets, { refreshMs: 30_000 });
  const items = data ? order(data) : [];
  if (!items.length) {
    return <div className="h-11 border-b border-hair" aria-hidden="true" />;
  }
  const row = (dup: boolean) =>
    items.map((m) => (
      <a
        key={(dup ? "d" : "") + m.symbol}
        href={`/new?market=${encodeURIComponent(m.symbol)}`}
        className="flex items-center gap-2.5 border-r border-hair px-5 transition-colors hover:bg-ink-2"
        aria-hidden={dup || undefined}
        tabIndex={dup ? -1 : undefined}
      >
        {m.logoUri && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.logoUri} alt="" width={14} height={14} className="h-3.5 w-3.5 rounded-full" loading="lazy" />
        )}
        <span className="mono text-[11px] tracking-[0.04em] text-bone">{m.symbol}</span>
        <span className="mono text-[11px] text-bone-2 tnum">{fmtPrice(m.markPrice)}</span>
        <span
          className={`mono text-[10.5px] tnum ${
            m.change24hPct == null ? "text-bone-4" : m.change24hPct >= 0 ? "text-long" : "text-short"
          }`}
        >
          {fmtPct(m.change24hPct)}
        </span>
      </a>
    ));
  return (
    <div className="marquee relative h-11 overflow-hidden border-b border-hair" aria-label="Live Phoenix marks">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-ink to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-ink to-transparent" />
      <div className="marquee-track h-full">
        <div className="flex h-full items-stretch">{row(false)}</div>
        <div className="flex h-full items-stretch">{row(true)}</div>
      </div>
    </div>
  );
}
