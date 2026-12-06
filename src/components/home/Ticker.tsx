"use client";

import { PctNum, PriceNum } from "@/components/receipt/nums";
import { fetchMarkets } from "@/lib/client/api";
import { isFresh, useApi, useNow } from "@/lib/client/useApi";
import type { MarketView } from "@/lib/types";
import "./home.css";

/**
 * home/Ticker.tsx — the live-marks tape (DESIGN §8.2). Owner `app3`.
 *
 * `variant="rail"` is the strip in /app's right rail: a `--r-paper-hi` tape
 * with serrated short ends, one market a line, the mark through
 * `DotoNum size={20}` and the 24 h change in its stamp ink. The default is the
 * same data as a horizontal marquee. Same fetch, same order, same links.
 */
const FIRST = ["SOL", "BTC", "ETH", "NVDA", "TSLA", "XAU", "GOLD", "SPY", "QQQ", "AAPL", "JUP", "HYPE"];
/** The rail prints the head of the same ordered list: one tape's worth. */
const RAIL_ROWS = 8;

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

function Logo({ m }: { m: MarketView }) {
  if (!m.logoUri) return <span className="tk-logo" aria-hidden="true" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={m.logoUri} alt="" width={16} height={16} className="tk-logo" loading="lazy" />
  );
}

const MARKETS_POLL_MS = 30_000;

export function Ticker({ variant }: { variant?: "rail" } = {}) {
  const markets = useApi("markets", fetchMarkets, { refreshMs: MARKETS_POLL_MS });
  const { data } = markets;
  const items = data ? order(data) : [];
  // "Live" only while the marks are (app10, HON-05/06): a failed refresh or an answer older than
  // two polls drops the LED and says STALE over the held marks; no answer at all says so.
  const now = useNow(10_000);
  const live = now == null ? !!data && !markets.error : isFresh(markets, now, MARKETS_POLL_MS);
  const down = !data && !!markets.error;

  if (variant === "rail") {
    const rows = items.slice(0, RAIL_ROWS);
    return (
      <section className="tk-rail" aria-label={live ? "Live Phoenix marks" : "Phoenix marks"} data-stale={(!live && !!data) || undefined}>
        <header className="tk-rail-hd">
          {live ? <span className="live-dot" aria-hidden="true" /> : null}
          <span className="label">{live ? "Live marks" : down ? "Marks unavailable" : data ? "Marks · stale" : "Marks"}</span>
          <span className="label tk-rail-src">Phoenix · 24h</span>
        </header>
        {down ? (
          <p className="tk-rail-down">Phoenix didn’t answer. The marks come back on the next poll.</p>
        ) : rows.length ? (
          <ul className="tk-rail-list">
            {rows.map((m) => (
              <li key={m.symbol}>
                <a href={`/new?market=${encodeURIComponent(m.symbol)}`} className="tk-rail-row">
                  <Logo m={m} />
                  <span className="tk-sym">{m.symbol}</span>
                  <PriceNum p={m.markPrice} size={20} className="tk-px" />
                  <PctNum x={m.change24hPct} size={11} className="tk-chg" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="tk-rail-list" aria-hidden="true">
            {Array.from({ length: RAIL_ROWS }, (_, i) => (
              <li key={i} className="tk-rail-row tk-rail-blank">
                <span className="tk-logo" />
                <span className="tk-bar" />
                <span className="tk-bar" />
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (!items.length) {
    return <div className="tk-tape" aria-hidden="true" />;
  }
  const row = (dup: boolean) =>
    items.map((m) => (
      <a
        key={(dup ? "d" : "") + m.symbol}
        href={`/new?market=${encodeURIComponent(m.symbol)}`}
        className="tk-item"
        aria-hidden={dup || undefined}
        tabIndex={dup ? -1 : undefined}
      >
        <Logo m={m} />
        <span className="tk-sym">{m.symbol}</span>
        <PriceNum p={m.markPrice} size={18} className="tk-px" />
        <PctNum x={m.change24hPct} size={11} className="tk-chg" />
      </a>
    ));
  return (
    <div className="marquee tk-tape" aria-label="Live Phoenix marks">
      <div className="marquee-track h-full">
        <div className="flex h-full items-stretch">{row(false)}</div>
        <div className="flex h-full items-stretch">{row(true)}</div>
      </div>
    </div>
  );
}
