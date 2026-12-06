"use client";

import { Fragment, useEffect, useState, type CSSProperties } from "react";
import { EmptyReceipt } from "@/components/ui/EmptyReceipt";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { ExampleRule, exampleStart } from "@/components/ui/ExampleRule";
import { couldntLoad } from "@/components/ui/errorCopy";
import { endHandoff, LoadingSlot } from "@/components/ui/LoadingSlot";
import { SectionHead } from "@/components/ui/SectionHead";
import { Glyph as Icon } from "@/design/glyphs/Glyph";
import { Hand } from "@/design/Hand";
import { fetchFeed } from "@/lib/client/api";
import { isFresh, useApi, useNow } from "@/lib/client/useApi";
import type { CallView } from "@/lib/types";
import { CallCard, CallRow } from "./CallCard";
import "./feed.css";

/**
 * feed/Tape.tsx — the tape (DESIGN §8.2, ERRATA 2026-12-04 03:56). Owner `app3`.
 *
 * The section head in Doto with the ballpoint aside, the ticket-stub filters,
 * the Receipts | Ledger toggle, then the 6 px slot bar the receipts hang from.
 * No hero, no market chips: the fetch, the filter keys and their predicates are
 * exactly as before; `Live` is relabelled `Open` (§8.2) and `Winners` is kept,
 * because dropping a working filter is not a re-skin.
 *
 * NEVER AN EMPTY FIRST IMPRESSION (ERRATA 2026-12-04 22:20). With no demo flag, while the live tape
 * is thin, the API returns the live rows and then the seeded demo rows (`fill`). The tape prints
 * them in that order and draws the example rule (`ui/ExampleRule`) above the first demo row, in the
 * receipts grid and in the ledger alike; each demo receipt keeps its own DEMO overprint. A filter
 * keeps the order, so the rule moves with the first demo row that passes it.
 */
const FILTERS = [
  { key: "all", label: "All" },
  { key: "live", label: "Open" },
  { key: "settled", label: "Settled" },
  { key: "winners", label: "Winners" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const VIEWS = [
  { key: "receipts", label: "Receipts", icon: "logo" },
  { key: "ledger", label: "Ledger", icon: "menu" },
] as const;
type ViewKey = (typeof VIEWS)[number]["key"];

function pass(c: CallView, f: FilterKey) {
  switch (f) {
    case "live":
      return c.status === "open" || c.status === "pending";
    case "settled":
      return c.status === "target" || c.status === "stopped" || c.status === "closed";
    case "winners":
      return (c.returnPct ?? 0) > 0;
    default:
      return true;
  }
}

/** The tape refreshes every 20 s. */
const FEED_POLL_MS = 20_000;

export function Tape({ idx = "{T}", caller, title = "The tape" }: { idx?: string; caller?: string; title?: string }) {
  const key = caller ? `feed:${caller}` : "feed:latest";
  const feed = useApi(key, () => fetchFeed({ limit: 24, caller }), { refreshMs: FEED_POLL_MS });
  const { data, error, loading, refresh } = feed;
  const [f, setF] = useState<FilterKey>("all");
  const [view, setView] = useState<ViewKey>("receipts");
  const now = useNow(30_000);
  const live = !!data && (now == null ? !error : isFresh(feed, now, FEED_POLL_MS));
  const calls = (data?.calls ?? []).filter((c) => pass(c, f));
  // The first example row (the API put every one after every live row), or -1.
  const ex = exampleStart(calls, data?.fill ?? false);
  // /app's tape is where the intro's hand-off lands: once it has mounted the hand-off is over, even
  // when cached data meant no LoadingSlot drew (and spent the flag). Its LoadingSlot, if any, has
  // already read the flag in its first render: effects run after the whole tree has rendered.
  useEffect(() => {
    if (!caller) endHandoff();
  }, [caller]);

  let body;
  if (error && !data) {
    body = (
      <div className="feed-state">
        <ErrorVoid message={couldntLoad("the tape", error.message)} onRetry={() => void refresh()} />
      </div>
    );
  } else if (loading) {
    body = (
      <div className="feed-state">
        <LoadingSlot variant={view === "ledger" ? "rows" : "cards"} count={6} label="Loading the tape" />
      </div>
    );
  } else if (calls.length === 0) {
    body = (
      <>
        <div className="feed-slot" aria-hidden="true" />
        <div className="feed-state">
          {f === "all" ? (
            <EmptyReceipt
              line="nothing on the tape yet."
              head="Today’s tape · no entries"
              cta={{ label: "Post a call", href: "/new" }}
            />
          ) : (
            <EmptyReceipt line="nothing here yet. try another filter." head="Today’s tape · filtered" />
          )}
        </div>
      </>
    );
  } else if (view === "ledger") {
    body = (
      <>
        <div className="feed-slot" aria-hidden="true" />
        <div className="fl-sheet">
          <div className="fl-scroll scroll-thin">
            <table className="fl-table">
              <caption className="sr-only">The tape as a ledger, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Caller</th>
                  <th scope="col">Market</th>
                  <th scope="col">Side</th>
                  <th scope="col" data-num>
                    Entry
                  </th>
                  <th scope="col" data-num>
                    Now / exit
                  </th>
                  <th scope="col" data-num className="fl-pnl">
                    PnL
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col" data-num>
                    Copies
                  </th>
                </tr>
              </thead>
              <tbody>
                {calls.map((c, i) => (
                  <Fragment key={c.id}>
                    {i === ex ? (
                      <tr className="fl-exr">
                        <td colSpan={9}>
                          <ExampleRule />
                        </td>
                      </tr>
                    ) : null}
                    <CallRow call={c} now={now} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <div className="feed-slot" aria-hidden="true" />
        <div className="feed-grid">
          {calls.map((c, i) => (
            <Fragment key={c.id}>
              {i === ex ? <ExampleRule className="feed-exr" /> : null}
              <div className="feed-in" style={{ "--feed-delay": `${Math.min(i, 8) * 0.06}s` } as CSSProperties}>
                <CallCard call={c} now={now} />
              </div>
            </Fragment>
          ))}
        </div>
      </>
    );
  }

  return (
    <section id="tape" className="feed scroll-mt-20" data-view={view}>
      <SectionHead
        idx={idx}
        title={title}
        className="feed-shead"
        right={
          // "Updates live" only while it does (app10, HON-05): a failed refresh keeps the last
          // tape on screen, and the chip says when that tape was read instead.
          live ? (
            <>
              <span className="live-dot" aria-hidden="true" />
              <span>Updates live</span>
            </>
          ) : data && feed.okAt ? (
            <span>Not updating · as of {new Date(feed.okAt).toISOString().slice(11, 16)} UTC</span>
          ) : null
        }
      />
      <div className="feed-controls">
        <div className="feed-filters" role="group" aria-label="Filter the tape">
          {FILTERS.map((x) => (
            <button key={x.key} type="button" className="chip" aria-pressed={f === x.key} onClick={() => setF(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="feed-aside">
          <Hand voice="caller">every call, losers included ↓</Hand>
        </p>
        <div className="feed-views" role="group" aria-label="Show the tape as">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => setView(v.key)}>
              <Icon name={v.icon} size={13} />
              {v.label}
            </button>
          ))}
        </div>
      </div>
      {body}
    </section>
  );
}
