"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { IntNum, PctNum } from "@/components/receipt/nums";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { ExampleRule, exampleStart, rankOf } from "@/components/ui/ExampleRule";
import { couldntLoad } from "@/components/ui/errorCopy";
import { Glyph } from "@/components/ui/Glyph";
import { LoadingSlot } from "@/components/ui/LoadingSlot";
import { DotoNum, groupsFrom1000 } from "@/design/DotoNum";
import { Glyph as Icon } from "@/design/glyphs/Glyph";
import { fetchLeaderboard } from "@/lib/client/api";
import { shortAddr } from "@/lib/client/format";
import { useApi } from "@/lib/client/useApi";
import { FLAT_STREAK_SUB } from "@/lib/flat";
import type { CallerStats } from "@/lib/types";
import { orderBoard, SORTS, type SortKey } from "./boardSort";
import "@/components/receipt/receipt.css";
import "./board.css";

/**
 * leaderboard/LeaderTable.tsx — the board (DESIGN §8.2, §8.4). Owner `app3`.
 *
 * Same fetch, same sorts, same `limit` / `showSorts` / `minSettled` props and
 * the same numbers as before. The full board deals the top three as receipts
 * (−5° / 0° raised 24 px / +4°, DotoNum rank numerals) above a 40 px ledger of
 * the field with fanfold bands every three rows; the rail mount
 * (`limit` with sorts hidden) prints a short two-line board that fits 336 px.
 *
 * NEVER AN EMPTY FIRST IMPRESSION (ERRATA 2026-12-04 22:20). With no demo flag, while the live tape
 * is thin, the API returns every live caller and then the seeded demo callers (`fill`), each ranked
 * on its own rows. The board keeps them apart: a sort reorders each segment on its own, only the
 * live callers are ranked (1..n; an example prints the absent dash in the rank column, and a dealt
 * example slip says EXAMPLE and carries the DEMO overprint where the numeral would be), the deal
 * holds live callers only (or, with none, the example three under the rule), and the example rule
 * (`ui/ExampleRule`) sits above the first demo caller in the deal, the field or the rail. Each
 * demo caller keeps its DEMO tag.
 *
 * Every sort keeps the server's first rule: a caller with a settled call ranks above callers with
 * none (`./boardSort`, ERRATA 2026-12-07 15:19).
 */
export type { SortKey };

const HEADS = ["#", "Caller", "Calls", "Win rate", "Avg / call", "Total", "Best", "Streak", "Copied vol."];
/**
 * The field's column classes, one per head (board.css sets their widths): the table is laid out
 * fixed, so the spare width goes to CALLER, not into a gap between BEST and STREAK (r18, ART18-11).
 */
const COLS = ["rank", "who", "calls", "win", "avg", "total", "best", "streak", "vol"];

/**
 * What the board's copied volume is (r18, honesty): the notional Flight logged for a copy routed
 * through it, otherwise the copier's ticket (margin × leverage), which is bounded but not read
 * from a fill. Beside "No self-reported PnL." the figure carries its source.
 */
export const COPIED_VOLUME_NOTE =
  "Copied volume: Flight’s logged notional for a copy routed through Flight, otherwise the copy ticket’s margin × leverage.";

/** "4 · 3 settled": calls, then how many of them have settled (r18, ART18-11; "4 / 3" read as a score). */
function CallsCount({ s }: { s: CallerStats }) {
  return (
    <>
      <IntNum n={s.calls} />
      <span className="lb-of">
        {" · "}
        <IntNum n={s.settled} /> settled
      </span>
    </>
  );
}

/**
 * A caller's TOTAL: the sum of its settled returns, or, with nothing settled, the absent dash
 * (read "no settled calls"), as AVG / CALL and BEST already print. Nothing settled is not a 0 %
 * return, and a real flat 0.00 % (a call closed flat at entry) must not look like it (r20).
 */
function TotalNum({ s, size }: { s: CallerStats; size: number }) {
  if (s.settled > 0) return <PctNum x={s.totalReturnPct} size={size} />;
  return <DotoNum value={null} absentWhole={1} frac={2} unit="%" size={size} label="no settled calls" />;
}

/** The dagger that points copied volume at its note. */
const Dagger = () => (
  <sup className="lb-dagger" aria-hidden="true">
    †
  </sup>
);

function WinBar({ rate }: { rate: number | null }) {
  if (rate == null) return <DotoNum value={null} absentWhole={1} size={12} label="no settled calls" className="lb-none" />;
  return (
    <span className="lb-win">
      <span className="lb-win-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(rate * 100)}%` }} />
      </span>
      <DotoNum value={Math.round(rate * 100)} frac={0} unit="%" size={12} />
    </span>
  );
}

/**
 * The last ten settled calls as ✓ / ✕ mini stamps, oldest left, newest right.
 *
 * The board reports a caller's run, not their history: `streak` is the count of
 * consecutive wins or losses newest-first, and the result that ended the run is
 * by construction the other one, or a flat close (`streakEndsFlat`). A flat
 * close (0 %, a settled non-win) is neither a win nor a loss: it prints as an
 * ink stamp with a dash, never red (ERRATA 2026-12-07 16:31), and a caller whose
 * newest result is flat has no run (streak 0 with calls settled). So the last
 * `min(|streak|, 10)` results are known, plus the one that ended the run, and
 * anything older is printed as a hollow ring at 40 % ink — settled, outcome not
 * on this board — never guessed and never filled; a slot with no call yet stays
 * blank. Only a real outcome carries ink.
 */
type Mark = "w" | "l" | "f" | "u" | "n";
function lastTen(s: CallerStats): Mark[] {
  const newest: Mark[] = [];
  const run = Math.min(Math.abs(s.streak), 10);
  const win = s.streak > 0;
  for (let i = 0; i < run; i++) newest.push(win ? "w" : "l");
  if (s.settled > run && newest.length < 10) newest.push(s.streak === 0 || s.streakEndsFlat ? "f" : win ? "l" : "w");
  while (newest.length < Math.min(s.settled, 10)) newest.push("u");
  while (newest.length < 10) newest.push("n");
  return newest.reverse();
}

function lastTenWords(s: CallerStats) {
  if (!s.settled) return "No settled calls";
  if (!s.streak) return `the ${FLAT_STREAK_SUB}`;
  const n = Math.abs(s.streak);
  const run = `${n} ${s.streak > 0 ? (n === 1 ? "win" : "wins") : n === 1 ? "loss" : "losses"} in a row`;
  if (s.settled <= n) return run;
  return `${run}, after a ${s.streakEndsFlat ? "flat close" : s.streak > 0 ? "loss" : "win"}`;
}

function Streak({ s, showLast = true, none = "—" }: { s: CallerStats; showLast?: boolean; none?: string }) {
  const n = s.streak;
  return (
    <span className="lb-streak">
      {showLast ? (
        <span className="lb-last" role="img" aria-label={`Latest settled calls: ${lastTenWords(s)}`}>
          {lastTen(s).map((m, i) => (
            <i key={i} data-r={m}>
              {m === "w" ? <Icon name="check" size={9} /> : m === "l" ? <Icon name="x" size={9} /> : null}
            </i>
          ))}
        </span>
      ) : null}
      {n ? (
        <span className="lb-streak-n" data-win={n > 0 ? "1" : "0"}>
          {n > 0 ? "W" : "L"}
          {Math.abs(n)}
        </span>
      ) : (
        <span className="lb-streak-n lb-none">{none}</span>
      )}
    </span>
  );
}

function Tags({ s }: { s: CallerStats }) {
  return (
    <>
      {s.demo && (
        <span title="Seeded demo wallet. Not a real caller.">
          <span className="lb-demo" aria-hidden="true">
            DEMO
          </span>
          <span className="sr-only">Demo: seeded demo wallet, not a real caller.</span>
        </span>
      )}
      {s.builderRegistered && <span className="lb-fees">Earns fees</span>}
    </>
  );
}

/**
 * The table's spoken title (HON-14). "The field, from rank N" only over ranked rows: over a block of
 * seeded examples it says they are examples, so a screen reader never hears a rank over a row
 * that is announced "Example, not ranked". `ex` is exampleStart's answer (-1: no examples).
 */
export function fieldCaption(offset: number, ex: number): string {
  if (ex >= 0 && ex <= offset) return "Examples, not ranked: seeded demo callers";
  const head = offset ? `The field, from rank ${offset + 1}` : "Callers ranked by settled, unlevered returns";
  return ex > offset ? `${head}, then examples, not ranked` : head;
}

function Who({ s, seal = 26 }: { s: CallerStats; seal?: number }) {
  return (
    <Link href={`/u/${s.wallet}`} className="lb-who r-hit">
      <Glyph seed={s.wallet} size={seal} />
      <span>{shortAddr(s.wallet, 5)}</span>
    </Link>
  );
}

function Usd({ x, size = 12 }: { x: number; size?: number }) {
  return (
    <>
      ${/* the copied volume in whole dollars, grouped from 1,000 */}
      <DotoNum value={Math.round(x)} frac={0} group={groupsFrom1000(x, 0)} size={size} />
    </>
  );
}

function Row({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="rc-row">
      <span className="rc-k">{k}</span>
      <span className="rc-lead" aria-hidden="true" />
      <span className="rc-v">{v}</span>
    </div>
  );
}

/** The rank column of a field or rail row: the live rank, or an example's absent dash. */
function RankNum({ rank, size }: { rank: number | null; size: number }) {
  return rank == null ? (
    <DotoNum value={null} absentWhole={1} frac={0} size={size} tone="ink-3" label="Example, not ranked" />
  ) : (
    <DotoNum value={rank} frac={0} size={size} label={`Rank ${rank}`} />
  );
}

/**
 * The short board's figure under a sort, and the name it goes by: the ledger's own column head.
 * Under 600 px the field is this list, and it printed the total, unnamed, whatever the sort:
 * sorted by win rate the rows moved and the number beside each stayed the total (r18 appF polish).
 * The name heads the list once, as the ledger's column does ('#  CALLER ....... WIN RATE'); a name
 * on every line pushed the caller's address onto two lines at 390.
 */
const FIGURE_K: Record<SortKey, string> = { total: "Total", win: "Win rate", avg: "Avg / call", volume: "Copied vol." };

/** The field list's column head: rank, caller, and the figure the board is sorted by. */
function ListHead({ sort }: { sort: SortKey }) {
  return (
    <div className="lb-li lb-li-head" aria-hidden="true">
      <span className="lb-li-rank">#</span>
      <span className="lb-li-who">Caller</span>
      <span className="lb-li-total">
        {FIGURE_K[sort]}
        {sort === "volume" && <Dagger />}
      </span>
    </div>
  );
}

function ListFigure({ s, sort }: { s: CallerStats; sort: SortKey }) {
  if (sort === "win") {
    return s.winRate == null ? (
      <DotoNum value={null} absentWhole={1} size={18} label="no settled calls" className="lb-none" />
    ) : (
      <DotoNum value={Math.round(s.winRate * 100)} frac={0} unit="%" size={18} />
    );
  }
  if (sort === "avg") return <PctNum x={s.avgReturnPct} size={18} />;
  if (sort === "volume") return <Usd x={s.followersVolumeUsd} size={18} />;
  return <TotalNum s={s} size={18} />;
}

/**
 * One line of the short board: rank, caller (with its DEMO tag), its figure, and the last results.
 * The rail (no sorts) prints the total as it always has; the field's list under 600 px passes its
 * `sort`, and the line prints that sort's figure, named for a screen reader ('Win rate 67%') under
 * the list's visible head.
 */
export function ListRow({ s, rank, sort }: { s: CallerStats; rank: number | null; sort?: SortKey }) {
  return (
    <li className="lb-li" data-demo={s.demo || undefined}>
      <span className="lb-li-rank">
        <RankNum rank={rank} size={22} />
      </span>
      {s.demo ? (
        // The short board's one demo mark: the board's DEMO tag beside the wallet.
        <span className="lb-li-who">
          <Who s={s} seal={20} />
          <Tags s={{ ...s, builderRegistered: false }} />
        </span>
      ) : (
        <Who s={s} seal={20} />
      )}
      <span className="lb-li-total">
        {sort ? (
          <>
            <span className="sr-only">{FIGURE_K[sort]} </span>
            <ListFigure s={s} sort={sort} />
          </>
        ) : (
          <TotalNum s={s} size={18} />
        )}
      </span>
      {/* The short board prints no CALLS column, so a caller with nothing settled says so where its
          streak would be: under any sort it ranks below every settled caller (boardSort), and
          "0 settled" is why a big figure can sit under a small one. */}
      <Streak s={s} none={s.settled === 0 ? "0 settled" : undefined} />
    </li>
  );
}

/**
 * One of the three dealt slips. `pos` is its place in the deal (the slip's angle, centre raised);
 * `example`: a seeded caller dealt because the board has no live one. An example slip is not
 * ranked: its head says EXAMPLE where a live slip says RANKED BY RECEIPTS, and the rank numeral's
 * place takes the DEMO overprint the tape strikes into a demo receipt's barcode, so the podium
 * reads as example data even cropped out of the page.
 */
function Dealt({ s, pos, example = false }: { s: CallerStats; pos: number; example?: boolean }) {
  return (
    <li data-rank={pos}>
      <article
        className="rc rc--compact lb-card"
        data-example={example || undefined}
        aria-label={example ? `Example, not ranked: ${shortAddr(s.wallet, 5)}` : `Rank ${pos}: ${shortAddr(s.wallet, 5)}`}
      >
        <div className="lb-card-top">
          <span>{example ? "Example" : "Ranked by receipts"}</span>
          <span>
            <IntNum n={s.settled} /> settled
          </span>
        </div>
        <div className="lb-card-head">
          <span className="lb-card-rank">
            {example ? (
              <span className="lb-card-over" aria-hidden="true">
                Demo
              </span>
            ) : (
              <>
                <span className="sr-only">Rank </span>
                <DotoNum value={pos} frac={0} size={64} label={String(pos)} />
              </>
            )}
          </span>
          <span className="lb-card-total">
            <span className="rc-label">Total</span>
            <TotalNum s={s} size={30} />
          </span>
        </div>
        <div className="lb-card-who">
          <Who s={s} seal={22} />
          <Tags s={s} />
        </div>
        <div className="rc-rule" aria-hidden="true" />
        <Row k="Calls" v={<CallsCount s={s} />} />
        <Row k="Win rate" v={<WinBar rate={s.winRate} />} />
        <Row k="Avg / call" v={<PctNum x={s.avgReturnPct} size={12} />} />
        <Row k="Best" v={<PctNum x={s.bestReturnPct} size={12} tone="ink-2" />} />
        <Row
          k={
            <>
              Copied vol.
              <Dagger />
            </>
          }
          v={<Usd x={s.followersVolumeUsd} />}
        />
        <div className="rc-rule" aria-hidden="true" />
        <Row k="Streak" v={<Streak s={s} />} />
      </article>
    </li>
  );
}

export function LeaderTable({ limit, showSorts = true, minSettled = 0 }: { limit?: number; showSorts?: boolean; minSettled?: number }) {
  const { data, error, loading, refresh } = useApi("leaderboard", () => fetchLeaderboard(), { refreshMs: 60_000 });
  const [sort, setSort] = useState<SortKey>("total");
  const fill = data?.fill ?? false;
  const rows = useMemo(() => {
    const xs = (data?.callers ?? []).filter((s) => s.settled >= minSettled);
    // Settled callers above callers with none, on every sort, as the server ranks them (boardSort).
    return orderBoard(xs, fill, sort).slice(0, limit ?? xs.length);
  }, [data, fill, sort, limit, minSettled]);
  // The first example caller (every one after every live caller), or -1.
  const ex = exampleStart(rows, fill);

  // The rail mount is the one with a limit and no sort stubs: a 336 px column.
  const rail = limit != null && !showSorts;
  // The full board deals its top three; a limited board lists everyone it has. The deal never
  // mixes the segments: live callers only, or — when there is no live caller — the examples'.
  const dealN = limit == null && rows.length > 0 ? Math.min(3, ex > 0 ? ex : rows.length) : 0;
  const deal = rows.slice(0, dealN);
  const field = rows.slice(deal.length);
  const offset = deal.length;

  let body;
  if (error && !data) {
    body = <ErrorVoid message={couldntLoad("the leaderboard", error.message)} onRetry={() => void refresh()} />;
  } else if (loading) {
    body = (
      <>
        {/* The full board holds the deal's place while it loads: three blank
            slips at the dealt angles, still, so the table does not jump down
            by a card's height when the top three land. */}
        {limit == null && (
          <ol className="lb-deal lb-deal--skel" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <li key={n} data-rank={n}>
                <div className="r-skel-card lb-skel-card">
                  <span className="r-skel-bar" data-w="m" />
                  <span className="r-skel-bar" data-h="big" />
                  <span className="r-skel-bar" data-w="s" />
                  <span className="r-skel-rule" />
                  <span className="r-skel-bar" data-w="l" />
                  <span className="r-skel-bar" data-w="l" />
                  <span className="r-skel-bar" data-w="m" />
                  <span className="r-skel-bar" data-w="l" />
                  <span className="r-skel-bar" data-w="m" />
                  <span className="r-skel-rule" />
                  <span className="r-skel-bar" data-w="l" />
                </div>
              </li>
            ))}
          </ol>
        )}
        <LoadingSlot variant="rows" count={rail ? limit : 5} label="Loading the leaderboard" />
      </>
    );
  } else if (rail) {
    body = (
      <div className="lb-sheet">
        <ol className="lb-list">
          {rows.length === 0 ? (
            <li className="lb-li lb-li--empty">
              <Empty plain />
            </li>
          ) : (
            rows.map((s, i) => (
              <Fragment key={s.wallet}>
                {i === ex ? (
                  <li className="lb-li lb-li--exr">
                    <ExampleRule />
                  </li>
                ) : null}
                <ListRow s={s} rank={rankOf(i, ex)} />
              </Fragment>
            ))
          )}
        </ol>
      </div>
    );
  } else {
    body = (
      <>
        {ex === 0 && <ExampleRule className="lb-exr lb-exr--deal" />}
        {deal.length > 0 && (
          <ol className="lb-deal" data-n={deal.length} aria-label={ex === 0 ? "Top three, examples" : "Top three"}>
            {deal.map((s, i) => (
              <Dealt key={s.wallet} s={s} pos={i + 1} example={rankOf(i, ex) == null} />
            ))}
          </ol>
        )}
        {(field.length > 0 || rows.length === 0) && (
          <div className="lb-sheet lb-field-table">
            <div className="lb-scroll scroll-thin">
              <table className="lb-table">
                <caption className="sr-only">{fieldCaption(offset, ex)}</caption>
                <colgroup>
                  {COLS.map((c) => (
                    <col key={c} className={`lb-c-${c}`} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {HEADS.map((h, i) => (
                      <th key={h} scope="col" data-num={i >= 2 || undefined} className={i === 0 ? "lb-rank" : undefined}>
                        {h}
                        {i === HEADS.length - 1 && <Dagger />}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={9}>
                        <Empty />
                      </td>
                    </tr>
                  ) : (
                    field.map((s, i) => (
                      <Fragment key={s.wallet}>
                        {offset + i === ex && ex > 0 ? (
                          <tr className="lb-exr-row">
                            <td colSpan={9}>
                              <ExampleRule className="lb-exr" />
                            </td>
                          </tr>
                        ) : null}
                        <tr className="lb-row" data-demo={s.demo || undefined}>
                          <td className="lb-rank">
                            <RankNum rank={rankOf(offset + i, ex)} size={22} />
                          </td>
                          <td>
                            <span className="inline-flex items-center gap-3">
                              <Who s={s} />
                              <Tags s={s} />
                            </span>
                          </td>
                          <td data-num>
                            <CallsCount s={s} />
                          </td>
                          <td data-num>
                            <WinBar rate={s.winRate} />
                          </td>
                          <td data-num>
                            <PctNum x={s.avgReturnPct} size={12} />
                          </td>
                          <td data-num>
                            <TotalNum s={s} size={18} />
                          </td>
                          <td data-num>
                            <PctNum x={s.bestReturnPct} size={12} tone="ink-3" />
                          </td>
                          <td data-num>
                            <Streak s={s} />
                          </td>
                          <td data-num>
                            <Usd x={s.followersVolumeUsd} />
                          </td>
                        </tr>
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* Under 600 px the field is the short board's list, not a 900 px table scrolled sideways
            with TOTAL, the column it ranks by, off-screen (r18, ART18-12). One or the other shows
            (board.css), so a reader meets the field once. */}
        {field.length > 0 && (
          <div className="lb-sheet lb-field-list">
            <ListHead sort={sort} />
            <ol className="lb-list" aria-label={fieldCaption(offset, ex)}>
              {field.map((s, i) => (
                <Fragment key={s.wallet}>
                  {offset + i === ex && ex > 0 ? (
                    <li className="lb-li lb-li--exr">
                      <ExampleRule />
                    </li>
                  ) : null}
                  <ListRow s={s} rank={rankOf(offset + i, ex)} sort={sort} />
                </Fragment>
              ))}
            </ol>
          </div>
        )}
        {rows.length > 0 && (
          <p className="lb-note">
            <span aria-hidden="true">† </span>
            {COPIED_VOLUME_NOTE}
          </p>
        )}
      </>
    );
  }

  return (
    <div className="lb" data-rail={rail || undefined}>
      {showSorts && (
        <div className="lb-sorts" role="group" aria-label="Sort the board">
          <span className="label lb-sorts-k">
            <Icon name="sort" size={13} />
            Sort
          </span>
          {SORTS.map((s) => (
            <button key={s.key} type="button" className="chip" aria-pressed={sort === s.key} onClick={() => setSort(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {body}
    </div>
  );
}

/**
 * The one empty row (§8.4). The rail's copy is plain text: on an empty /app the
 * tape's own empty receipt carries the one "Post a call", and the rail's card
 * sits right under this row, so a third link here would only repeat them.
 */
function Empty({ plain = false }: { plain?: boolean }) {
  if (plain) return <p className="lb-empty lb-empty--plain">No settled calls yet.</p>;
  return (
    <Link href="/new" className="lb-empty">
      No settled calls yet. Be the first.
      <Icon name="arrow-straight" size={16} />
    </Link>
  );
}
