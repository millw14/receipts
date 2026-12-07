"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, use, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { fromCall } from "@/components/receipt/model";
import { Printer } from "@/components/receipt/Printer";
import { Receipt } from "@/components/receipt/Receipt";
import { useDemoOn } from "@/components/chrome/DemoPill";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { ExampleRule } from "@/components/ui/ExampleRule";
import { couldntLoad } from "@/components/ui/errorCopy";
import { Glyph } from "@/components/ui/Glyph";
import { SectionHead } from "@/components/ui/SectionHead";
import { copyAnnouncement, useCopy } from "@/components/ui/useCopy";
import { DotoNum } from "@/design/DotoNum";
import { Hand } from "@/design/Hand";
import { PaperLink, PaperLinkButton } from "@/design/PaperLink";
import { StampMark } from "@/design/StampMark";
import { fetchCall, fetchMarkets, type CallDetail } from "@/lib/client/api";
import { fmtHorizon, fmtPrice, fmtUsd, shortAddr, timeAgo } from "@/lib/client/format";
import { siteOrigin, xIntent } from "@/lib/client/links";
import { closedFlat, FLAT_HOW, FLAT_SUB, FLAT_WORD, flatNote, fmtRet, retSign } from "@/lib/flat";
import { siteUrl } from "@/lib/site";
import { isFresh, useApi, useNow } from "@/lib/client/useApi";
import type { Bar, CallView } from "@/lib/types";
import { CallChart, CallChartTable } from "./CallChart";
import { CallLoading } from "./CallLoading";
import { candleWords, tfStepMs } from "./entryCheck";
import { Duration, NumText, Price, dotoEm, durationEm } from "./NumText";
import { callImagePath, isCallId } from "./shareImage";
import { TakePanel } from "./TakePanel";
import { VerifyPanel } from "./VerifyPanel";
import { s } from "./styles";

/** The example rule's line over a seeded receipt met outside demo mode (the rule's word: EXAMPLE). */
export const EXAMPLE_RECEIPT_LINE = "Seeded demo receipt. Not a real call, not on chain.";

/** The receipt's poll: also the clock its "live" chips are measured against. */
const CALL_POLL_MS = 15_000;
/**
 * A settled receipt's figures are final; only its "Copied by" list can still grow, so it is read
 * once a minute, not every 15 s (perf audit: a settled /c re-read its whole detail four times a minute).
 */
const SETTLED_POLL_MS = 60_000;
const isSettled = (st: string | undefined) => st === "target" || st === "stopped" || st === "closed";

/** Receipt ids this tab has already printed: the Printer feeds once per id, on first view (§8.2). */
const printedIds = new Set<string>();

/** The API's words for "there is no such receipt": 404, and 400 for a malformed id (ERRATA 2026-12-04 05:34). */
const NO_SUCH = /not.?found|404|invalid call id/i;

export function statusWord(c: CallView, left: number | null) {
  switch (c.status) {
    case "pending":
      return "Pricing";
    case "open":
      // A seeded demo row is open, never "Live": nothing about it is live activity (app8).
      return left != null && left <= 0 ? "Settling" : c.demo ? "Open" : "Live";
    case "target":
      return "Target hit";
    case "stopped":
      return "Stopped out";
    case "closed":
      // closed flat the moment its entry locked (lib/flat.ts): never "Expired" (ERRATA 2026-12-07 16:31)
      return closedFlat(c) ? FLAT_WORD : "Expired";
  }
}

/** What the X intent says. A seeded receipt says so first, so a seeded result is never posted as a track record (HON-07). */
export function shareText(c: CallView) {
  const side = c.dir === "long" ? "LONG" : "SHORT";
  const levels = [c.tp != null ? `target ${fmtPrice(c.tp)}` : null, c.sl != null ? `stop ${fmtPrice(c.sl)}` : null]
    .filter(Boolean)
    .join(" / ");
  const demo = c.demo ? "DEMO (seeded example, not a real call): " : "";
  if (c.status === "target" || c.status === "stopped" || c.status === "closed") {
    const how =
      c.status === "target" ? "target hit" : c.status === "stopped" ? "stopped out" : closedFlat(c) ? FLAT_HOW : "closed at expiry";
    return `${demo}Called ${side} $${c.market} at ${fmtPrice(c.entry)}: ${how}, ${fmtRet(c.returnPct)}. The receipt:`;
  }
  return `${demo}${side} $${c.market} at ${fmtPrice(c.entry)}${levels ? `, ${levels}` : ""}, ${fmtHorizon(c.horizonSecs)}. On the record:`;
}

/**
 * Copy link · Post on X · Receipt image. Copy link is an action, so it is a button in the link's
 * ink (Space works, a screen reader hears a button), and how it went is said in a polite live
 * region that is on the page, empty, from the first paint (A11Y-04, WK-14). `r-hit` grows each
 * control's hit area to 44 x 44 without moving the type (ERRATA 2026-12-03 19:14).
 */
function ShareRow({ call, className = "" }: { call: CallView; className?: string }) {
  const [state, copy] = useCopy();
  const url = `${useShareOrigin()}/c/${call.id}`;
  return (
    <div className={`${s.share} ${className}`}>
      <PaperLinkButton className="r-hit" onClick={() => void copy(url)}>
        {state === "copied" ? "Link copied ✓" : state === "failed" ? "Couldn’t copy" : "Copy link"}
      </PaperLinkButton>
      <PaperLink className="r-hit" href={xIntent(shareText(call), url)} external>
        Post on X
      </PaperLink>
      <PaperLink className="r-hit" href={callImagePath(call.id)} external>
        Receipt image
      </PaperLink>
      <span className="sr-only" aria-live="polite">
        {copyAnnouncement(state, "Link", `The link is ${url}`)}
      </span>
    </div>
  );
}

const noSubscribe = () => () => {};
/**
 * The origin the share row links with: the page's own (`siteOrigin`) once hydrated, and
 * `siteUrl()` in the server's paint and the hydration render, so the server-rendered "Post on X"
 * href hydrates unchanged and only then takes the page's origin (r19: an open receipt now hydrates
 * from the server's HTML, and on a host other than the site URL its href mismatched).
 */
function useShareOrigin(): string {
  return useSyncExternalStore(noSubscribe, siteOrigin, siteUrl);
}

/** "3h ago" with its numeral through DotoNum (sizes < 18 print in Martian). */
function Ago({ iso, now }: { iso: string | null; now: number | null }) {
  if (now == null) return null;
  return <NumText text={timeAgo(iso, now)} size={11} />;
}

/**
 * Observe an element's content width (0 until measured). The first measure is
 * taken as the element attaches, in the commit, so the first paint is already
 * at the measured size; the ResizeObserver keeps it current after that.
 */
function useWidth() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [w, setW] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    setEl(node);
    if (node) setW(node.getBoundingClientRect().width);
  }, []);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, w] as const;
}

/**
 * The receipt column's height, written to `--rcpt-col-h` on the column itself.
 * call.css pins the column with it: by its top while it fits under the nav, by
 * its BOTTOM edge once it is taller than the viewport, so the OUTCOME stamp,
 * the barcode, the QR and the share row come up into view and stay there
 * instead of sitting below the fold for the whole scroll. A style write, not
 * React state: the page does not re-render when the receipt finishes printing.
 */
function usePinHeight() {
  return useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const write = () => node.style.setProperty("--rcpt-col-h", `${Math.ceil(node.offsetHeight)}px`);
    write();
    const ro = new ResizeObserver(write);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
}

/**
 * The numbers row before it is measured (r19): `useWidth` reads 0 on the server and in the
 * hydration render, and an open receipt now paints well before its script runs (the mark streams
 * in later), so the row is laid out by the stylesheet from its container. call.css prints it two by
 * two, each figure at (half the row − 32) / em (18–56 px); this one rule, with this row's own
 * threshold, prints it four across from the width at which Figures would (`fit(4) >= 44`, i.e.
 * a row of 4 × (44 em + 32) px). Hydration then measures the same width and prints the same row.
 */
export function figsFourRule(em: number): string {
  const four = (4 * (44 * em + 32)).toFixed(2);
  const r = '.rc-figsBox > .rc-figs[data-cols="0"]';
  return (
    `@container rc-figs (min-width: ${four}px){` +
    `${r}{--cols:4}` +
    `${r} .rc-fig:nth-child(3)::before{content:""}` +
    `${r} .rc-fig:nth-child(n + 3){background:none}` +
    `${r} .rc-fig:nth-child(odd){padding-left:16px}` +
    `${r} .rc-fig:first-child{padding-left:0}` +
    `${r} .rc-figVal .r-num{--r-fs:clamp(18px, (25cqw - 32px) / var(--fig-em), 56px) !important}` +
    `@supports (width: round(down, 1.5px, 1px)){` +
    `${r} .rc-figVal .r-num{--r-fs:round(down, clamp(18px, (25cqw - 32px) / var(--fig-em), 56px), 1px) !important}` +
    `}` +
    `}`
  );
}

/**
 * The numbers row: ENTRY · NOW/EXIT · PnL · TIME LEFT (§8.2), `DotoNum` at 56 px
 * in stamp ink. One size for the whole row, stepped down only as far as the
 * longest figure needs to fit its cell (BTC prints nine glyphs, SOL six), and
 * the row folds to 2 × 2 when four across would cost it more than a quarter.
 */
function Figures({
  call,
  settled,
  word,
  left,
  now,
  live,
  reading,
  minLevelPct,
}: {
  call: CallView;
  settled: boolean;
  word: string;
  left: number | null;
  now: number | null;
  /** The server's level distance rule (MIN_LEVEL_DISTANCE_PCT) when the route passes it: which flat note applies. */
  minLevelPct?: number;
  /** The detail answered on its last poll and carries a mark: only then is the mark "live" (HON-05/06). */
  live: boolean;
  /**
   * The server is still reading this open call's live mark (r19): the mark and the return print
   * the dashes, the line under the mark says it is being read (never "unavailable" while it is
   * only being read), and the row is sized as it will be once the mark lands, so nothing moves.
   */
  reading: boolean;
}) {
  const [ref, w] = useWidth();
  const cur = settled ? call.exitPrice : call.markPrice;
  const ret = call.returnPct;
  const retTone = ret == null || ret === 0 ? "ink" : ret > 0 ? "long" : "short";
  // while the mark is read, its cell and the return's are sized for what they will print: the
  // mark as wide as the entry (the same market), the return as "+0.00 %"
  const ems = [
    dotoEm(fmtPrice(call.entry)),
    dotoEm(fmtPrice(reading && cur == null ? call.entry : cur)),
    ret == null ? (reading ? dotoEm("+0.00", 1) : 2.4) : dotoEm(`+${Math.abs(ret).toFixed(2)}`, 1),
    !settled && left != null && left > 0 ? durationEm(left) : 2.4,
  ];
  const em = Math.max(2.4, ...ems);
  const PAD = 32;
  const fit = (cols: number) => (w / cols - PAD) / em;
  const cols = w === 0 || fit(4) >= 44 ? 4 : 2;
  const size = w === 0 ? 56 : Math.max(18, Math.min(56, Math.floor(fit(cols))));
  const stampTone = call.status === "target" ? "long" : call.status === "stopped" ? "short" : "void";
  const flat = closedFlat(call);
  // unmeasured (the server's paint, until hydration measures the row): the stylesheet lays the row
  // out from its container by the same rule, so the first paint is the measured layout (r19)
  const measured = w > 0;

  return (
    <div ref={ref} className={measured ? undefined : s.figsBox}>
      {!measured && <style>{figsFourRule(em)}</style>}
      <dl
        className={s.figs}
        data-cols={measured ? cols : 0}
        style={{ ["--cols" as string]: measured ? cols : undefined, ["--fig-em" as string]: em }}
      >
        <div className={s.fig}>
          {/* a seeded entry is no mark: the line under it says "seeded" (18:15) */}
          <dt className="label">{call.demo ? "Entry" : "Entry · mark"}</dt>
          <dd className={s.figVal}>
            <Price v={call.entry} size={size} />
          </dd>
          <dd className={s.figSub}>
            {call.entrySlot ? (
              <NumText text={`slot ${call.entrySlot.toLocaleString("en-US")}`} size={11} />
            ) : call.demo ? (
              // the seed chose it inside the real candle; Phoenix never stamped it (18:15)
              "seeded"
            ) : (
              "Phoenix mark"
            )}
          </dd>
        </div>
        <div className={s.fig}>
          <dt className="label">{settled ? "Exit" : "Mark now"}</dt>
          <dd className={s.figVal}>
            <Price v={cur} size={size} label={reading ? "reading" : undefined} />
          </dd>
          <dd className={s.figSub}>
            {flat ? (
              // exit = entry: it closed where it was stamped
              FLAT_SUB
            ) : settled ? (
              "final"
            ) : call.markPrice == null && reading ? (
              // still reading it: not "unavailable", which would be a claim about Phoenix (r19)
              "reading Phoenix mark…"
            ) : call.markPrice == null ? (
              // Phoenix gave no mark: dashes above, and the line says why (HON-06)
              "Phoenix mark unavailable"
            ) : live ? (
              <>
                <span className="live-dot" aria-hidden="true" />
                Phoenix mark, live
              </>
            ) : (
              "last Phoenix mark, not updating"
            )}
          </dd>
        </div>
        <div className={s.fig}>
          <dt className="label">Return</dt>
          <dd className={s.figVal}>
            <DotoNum value={ret ?? null} frac={2} sign={retSign(ret)} unit="%" size={size} tone={retTone} label={ret == null && reading ? "reading" : undefined} />
          </dd>
          <dd className={s.figSub}>unlevered</dd>
        </div>
        <div className={s.fig}>
          <dt className="label">{settled ? "Status" : "Time left"}</dt>
          <dd className={s.figVal}>
            {settled ? (
              <StampMark label={word} tone={stampTone} size="sm" seed={call.id} className={s.cellStamp} />
            ) : left == null ? (
              // no clock yet (no server time to stand in): the dashes, read as "reading" like the mark
              <DotoNum value={null} absentWhole={2} size={size} label="reading" />
            ) : left > 0 ? (
              <Duration ms={left} size={size} />
            ) : (
              <span className={`${s.figWord} text-r-violet`} style={{ fontSize: Math.round(size * 0.6) }}>
                {word}
              </span>
            )}
          </dd>
          <dd className={s.figSub}>
            {settled ? (
              <>
                settled&nbsp;
                <Ago iso={call.exitAt} now={now} />
              </>
            ) : left == null || left > 0 ? (
              // with no clock yet (a client-fetched receipt before its first tick) the call is still
              // open: never "awaiting final candle" for a call with days left (r19); the server's
              // paint has the server's clock, so a call past its horizon prints Settling there too
              <NumText text={`${word} · ${fmtHorizon(call.horizonSecs)} horizon`} size={11} />
            ) : (
              "awaiting final candle"
            )}
          </dd>
        </div>
      </dl>
      {/* A flat close explains itself where its 0.00 % is read, in ink: it is not an expiry and
          not a loss (ERRATA 2026-12-07 16:31). Which rule: a level's when its numbers break one,
          else the market's, so the line never contradicts Verify's settle row (r21 polish). */}
      {flat && <p className={s.flatNote}>{flatNote(call, minLevelPct)}</p>}
    </div>
  );
}

/**
 * The torn NO SUCH RECEIPT sheet under the `{?}` id row: what /c/<id> shows for an id that is
 * malformed or that no call has. The page draws it for an id the server found missing (ERRATA
 * 2026-12-04 19:45), and this screen's client fallback for one the API calls missing: one sheet.
 * `children` replaces the sheet (the VOID slip of a load that failed).
 */
export function MissingReceipt({ id, children }: { id: string; children?: ReactNode }) {
  return (
    <div className="shell py-16 lg:py-24">
      <div className="mb-10 flex items-center justify-between gap-3 sm:gap-4">
        <p className="label min-w-0 [overflow-wrap:anywhere]">
          <span className="label-idx" aria-hidden="true">{"{?}"}</span>&nbsp;&nbsp;<span className="max-[399.98px]:sr-only">Receipt </span>
          <span className="normal-case tracking-normal">{id}</span>
        </p>
        <Link href="/app" className="label r-hit shrink-0 whitespace-nowrap hover:text-bone">
          ← The tape
        </Link>
      </div>
      {children ?? <ErrorVoid notFound message="No receipt with that number. Check the link, or browse the tape." />}
    </div>
  );
}

/**
 * The chart's bars (r18, PERF18-F3). While the shown detail is the server's first read, they are
 * the promise the server streams behind the receipt, read here inside the caller's Suspense
 * boundary, so the receipt above never waits on Phoenix; after that, the detail's own. One
 * component either way, so the chart and the checks keep their state when the first poll lands.
 * `null` is the server giving up on the read; the screen then asks /api/calls/<id> once
 * (`onLate`), which finds the same Phoenix read in the candle cache.
 */
function Bars({
  late,
  bars,
  onLate,
  children,
}: {
  late: Promise<Bar[] | null> | null;
  bars: Bar[];
  onLate: () => void;
  children: (bars: Bar[] | null) => ReactNode;
}) {
  const b = late ? use(late) : bars;
  useEffect(() => {
    if (b === null) onLate();
  }, [b, onLate]);
  return children(b);
}

/**
 * An open receipt's checked read (r19, the PERF18-F3 follow-up): the server streams it behind the
 * receipt, re-scored and priced at Phoenix's live mark, and the screen shows it in place of its
 * first read (the row as last scored, the mark still reading). `null` is the server giving up on
 * it; the screen then asks /api/calls/<id> once (`onLate`), as for the bars.
 */
function Fresh({
  late,
  onFresh,
  onLate,
}: {
  late: Promise<CallDetail | null>;
  onFresh: (d: CallDetail) => void;
  onLate: () => void;
}) {
  const d = use(late);
  useEffect(() => {
    if (d) onFresh(d);
    else onLate();
  }, [d, onFresh, onLate]);
  return null;
}

/**
 * `initial` is the server's read of this receipt (c/[id]/page.tsx, perf-01): with it the receipt is
 * in the server's HTML and paints before hydration, where it used to wait for hydration and then
 * its own /api/calls fetch. Without it (a slow or failed server read) the screen fetches as before.
 * `lateBars` is the chart's half of that read, streaming behind the receipt (PERF18-F3): it is read
 * while the shown detail is still `initial`; the first poll's answer carries its own bars.
 * `lateFresh` is an open receipt's checked read (r19), shown in place of `initial` once it lands,
 * until the first poll answers.
 */
export function CallScreen({
  id,
  initial,
  lateFresh,
  lateBars,
  serverNow,
  minLevelPct,
}: {
  id: string;
  initial?: CallDetail;
  lateFresh?: Promise<CallDetail | null>;
  lateBars?: Promise<Bar[] | null>;
  /** The server's clock when it read `initial` (r19): the clock until the client's own first tick. */
  serverNow?: number;
  /**
   * The server's MIN_LEVEL_DISTANCE_PCT (an env value), when the route passes it (r21): the flat
   * note and Verify cite the rule the index ran. Unset, lib/flat.ts's 0.25 default.
   */
  minLevelPct?: number;
}) {
  const params = useSearchParams();
  const fresh = params.get("fresh") === "1";
  const wellFormed = isCallId(id);
  // The id the API has already said does not exist: it is not polled again. A
  // missing receipt stays missing, and re-asking every 15 s logged a 404 each time.
  const [goneId, setGoneId] = useState<string | null>(null);
  const [finalId, setFinalId] = useState<string | null>(() => (isSettled(initial?.call.status) ? id : null));
  const detail = useApi<CallDetail>(wellFormed ? `call:${id}` : null, () => fetchCall(id), {
    refreshMs: goneId === id ? undefined : finalId === id ? SETTLED_POLL_MS : CALL_POLL_MS,
    maxAgeMs: 2_000,
    initial,
  });
  // the server's checked read of an open receipt, shown over its first read until the poll answers
  const [served, setServed] = useState<CallDetail | null>(null);
  const first = !!initial && detail.data === initial;
  const data = first && served ? served : detail.data;
  // still reading the mark: the checked read has not landed (or, given up on, the client's own
  // read is in flight); a read that fails says so through `detail.error`, as any poll does
  const markReading = !!lateFresh && first && !served && !detail.error;
  const failed = !!detail.error && !detail.data;
  const noSuch = !wellFormed || (failed && NO_SUCH.test(detail.error?.message ?? ""));
  if (noSuch && wellFormed && goneId !== id) setGoneId(id);
  if (isSettled(data?.call.status) && finalId !== id) setFinalId(id);
  const markets = useApi("markets", fetchMarkets, { refreshMs: 30_000 });
  const now = useNow(1000);
  // The clock the receipt is printed against: the client's, and before its first tick (the
  // server's paint and the hydration render) the server's, so both print the same time left,
  // status and chart axis (r19). "Live" and the stamp check read the client's own clock only.
  const clock = now ?? serverNow ?? null;
  const pin = usePinHeight();
  const [firstView] = useState(() => !printedIds.has(id));
  const inDemoMode = useDemoOn();
  const loaded = !!detail.data;
  useEffect(() => {
    if (loaded) printedIds.add(id);
  }, [id, loaded]);

  if (noSuch || failed) {
    // a malformed id is the same NO SUCH RECEIPT as a missing one (ERRATA 2026-12-04 05:34)
    return noSuch ? (
      <MissingReceipt id={id} />
    ) : (
      <MissingReceipt id={id}>
        <ErrorVoid message={couldntLoad("this receipt", detail.error?.message)} onRetry={detail.refresh} />
      </MissingReceipt>
    );
  }

  if (!data) return <CallLoading id={id} />;

  const { call, caller, takes, bars } = data;
  const market = markets.data?.find((m) => m.symbol.toUpperCase() === call.market.toUpperCase());
  const left = clock != null ? new Date(call.expiresAt).getTime() - clock : null;
  const settled = call.status === "target" || call.status === "stopped" || call.status === "closed";
  const word = statusWord(call, left);
  const print = fresh || firstView;
  const long = call.dir === "long";
  // A seeded demo row reached outside demo mode (an example card on the tape, an example caller on
  // the board): the page says what it is in its first frame, under the id row, before the receipt
  // (ERRATA 2026-12-04 22:20). In demo mode the demo note and its header tab already say it.
  const example = call.demo === true && !inDemoMode;
  // "live" only while the 15 s poll is answering (HON-05): a dropped connection stops the dot; and
  // not before the mark has been read at all (r19)
  const live = !markReading && (now == null ? !detail.error : isFresh(detail, now, CALL_POLL_MS));
  const candles = `${candleWords(tfStepMs(data.timeframe))} candles`;
  const tf = data.timeframe;
  // the server's streamed bars, while the detail shown is still the server's (no bars of its own)
  const late = lateBars && first ? lateBars : null;
  // still reading: the server's stream, or (after it gave up) the client's own read, until that fails
  const reading = (b: Bar[] | null) => b === null && !detail.error;
  const chart = (b: Bar[] | null) => (
    <>
      <div className={s.sheetBody}>
        <CallChart call={call} bars={b ?? []} now={clock} timeframe={tf} pending={reading(b)} />
      </div>
      {b && <CallChartTable call={call} bars={b} timeframe={tf} />}
    </>
  );
  const verify = (b: Bar[] | null) => (
    <VerifyPanel call={call} bars={b ?? []} timeframe={tf} now={now} pending={reading(b)} minLevelPct={minLevelPct} />
  );

  return (
    <div className="shell pt-8 lg:pt-12">
      {lateFresh && first && !served && (
        <Suspense fallback={null}>
          <Fresh late={lateFresh} onFresh={setServed} onLate={detail.refresh} />
        </Suspense>
      )}
      {/* One line at 360: the word "Receipt" steps out below 400 px (the {R}
          ring already says it; a screen reader still hears it), the gap
          closes to 12 px, and the way back never breaks. At 360 the row needs
          337 px of 328 with the word, and the id wrapped under the ring. */}
      <div className={`${example ? "mb-4" : "mb-8"} flex items-center justify-between gap-3 sm:gap-4`}>
        <p className="label min-w-0 [overflow-wrap:anywhere]">
          <span className="label-idx" aria-hidden="true">{"{R}"}</span>&nbsp;&nbsp;<span className="max-[399.98px]:sr-only">Receipt </span>
          {/* base58 is case-sensitive: the id keeps its own case under the caps label (ART-03) */}
          <span className="normal-case tracking-normal">{call.id}</span>
        </p>
        <Link href="/app" className="label r-hit shrink-0 whitespace-nowrap hover:text-bone">
          ← The tape
        </Link>
      </div>
      {example && <ExampleRule className="mb-8" line={EXAMPLE_RECEIPT_LINE} />}

      {fresh && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.6, duration: 0.5 }}
          className={`${s.sheet} mb-10 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}
          style={{ boxShadow: "inset 3px 0 0 var(--r-violet), inset 0 0 0 1px var(--r-hair), var(--r-sh-2)" }}
        >
          <div>
            <p className="text-[20px] font-semibold leading-[26px] text-r-ink">Stamped. Your call is on the record.</p>
            <p className="mt-1 text-[14px] leading-[20px] text-r-ink-2">
              Share the link: anyone can verify it and copy it on Phoenix.
            </p>
          </div>
          <ShareRow call={call} />
        </motion.div>
      )}

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
        {/* the receipt, fed from the printer slot */}
        <div className="min-w-0 lg:col-span-5">
          <div ref={pin} className={s.pin}>
            <Printer printKey={call.id} duration={print ? 2.2 : 0.001} delay={print ? 0.25 : 0}>
              <Receipt data={fromCall(call)} stampDelay={print ? 2.45 : null} markReading={markReading} serverNow={serverNow} />
            </Printer>
            {!fresh && <ShareRow call={call} className="-mt-6 justify-center" />}
          </div>
        </div>

        {/* the story */}
        <div className="min-w-0 space-y-14 lg:col-span-7">
          <header className={`${s.lede} space-y-6`}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <StampMark label={long ? "Long" : "Short"} tone={long ? "long" : "short"} size="sm" seed={call.id} className={s.sideTag} />
              <span className="label">
                Called <Ago iso={call.createdAt} now={clock} />
              </span>
              <span className="label">
                <NumText text={`${fmtHorizon(call.horizonSecs)} horizon`} size={11} />
              </span>
              {/* The share row again, in the first viewport: beside the receipt its own
                  copy sits under a 1,200 px column, below the fold on a laptop. Two
                  columns only; on one column the receipt's row is directly above. */}
              {!fresh && <ShareRow call={call} className={s.ledeShare} />}
            </div>
            <h1 className={s.ticker} style={{ ["--rc-n" as string]: call.market.length + 5 }}>
              <span className="sr-only">{long ? "Long" : "Short"} </span>
              {call.market}
              <span className={s.perp}>-PERP</span>
            </h1>
            {/* r-hit: the 36 px caller block reaches 44 (app10 r1, 2.5.8 at 390). */}
            <Link href={`/u/${call.caller}`} className="r-hit group inline-flex items-center gap-3">
              <Glyph seed={call.caller} size={30} />
              <span>
                <span className="block font-mono text-[13px] text-r-ink group-hover:text-r-violet">{shortAddr(call.caller, 5)}</span>
                <span className="block text-[12px] leading-[16px] text-r-ink-3">
                  {caller ? (
                    <NumText
                      text={`${caller.calls.toLocaleString("en-US")} calls · ${
                        caller.winRate != null ? `${Math.round(caller.winRate * 100)}% win rate` : "no settled calls yet"
                      }`}
                      size={12}
                    />
                  ) : (
                    "caller"
                  )}
                </span>
              </span>
            </Link>
            {call.note && (
              <figure className={s.quote}>
                <figcaption className="label">Note</figcaption>
                <blockquote className={s.noteText}>“{call.note}”</blockquote>
              </figure>
            )}
          </header>

          <section className="space-y-8">
            <Figures
              call={call}
              settled={settled}
              word={word}
              left={left}
              now={clock}
              live={live}
              reading={markReading}
              minLevelPct={minLevelPct}
            />
            <div className={s.sheet}>
              <div className={s.sheetHead}>
                <span className="label">Phoenix mark · {candles}</span>
                {!settled && (
                  <span className="label flex items-center gap-2 text-r-violet">
                    {live && <span className="live-dot" aria-hidden="true" />}
                    {live || markReading ? word : "Not updating"}
                  </span>
                )}
              </div>
              <Suspense fallback={chart(null)}>
                <Bars late={late} bars={bars} onLate={detail.refresh}>
                  {chart}
                </Bars>
              </Suspense>
            </div>
          </section>

          <section id="copy">
            <TakePanel
              call={call}
              market={market}
              onTaken={detail.refresh}
              markReading={markReading}
              pastHorizon={left != null && left <= 0}
            />
          </section>

          <section>
            <SectionHead
              idx="T"
              title={call.demo ? "Copied by (seeded examples)" : "Copied by"}
              right={
                <NumText
                  text={`${call.takes.toLocaleString("en-US")} ${call.takes === 1 ? "trader" : "traders"} · ${fmtUsd(call.takersVolumeUsd, true)}`}
                  size={11}
                />
              }
            />
            {takes.length === 0 ? (
              <p className="py-6 text-[20px]">
                {/* A seeded receipt can never be copied (the ticket stops before the wallet), so it
                    never promises a first copy (app10 r1). */}
                <Hand voice="auditor">
                  {call.demo
                    ? "No seeded copies on this example."
                    : settled
                      ? "Nobody copied this one."
                      : "No copies yet. The first one shows up here."}
                </Hand>
              </p>
            ) : (
              <ul>
                {takes.slice(0, 20).map((t) => (
                  <li key={t.sig} className={s.takeRow}>
                    <Glyph seed={t.taker} size={22} />
                    {call.demo ? (
                      // a seeded copier is a made-up key with no scorecard: no link to a wallet page
                      // that would read as a real, empty account (art/missed, HON-10)
                      <span className="font-mono text-[12px] text-r-ink-2">{shortAddr(t.taker)}</span>
                    ) : (
                      <Link href={`/u/${t.taker}`} className="r-hit font-mono text-[12px] text-r-ink-2 hover:text-r-violet">
                        {shortAddr(t.taker)}
                      </Link>
                    )}
                    <span className="r-lead" aria-hidden="true" />
                    <span className="flex items-baseline gap-1 text-r-ink-3">
                      <span className="font-mono text-[13px]">$</span>
                      <DotoNum value={t.notionalUsd} frac={2} group size={18} />
                    </span>
                    <span className="w-14 text-right">
                      <DotoNum value={t.leverage} frac={0} unit="×" size={18} tone="ink-2" />
                    </span>
                    <span className={`label w-20 text-right ${s.takeAge}`}>
                      <Ago iso={t.createdAt} now={clock} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionHead
              idx="V"
              title="Don’t trust, verify"
              right={
                <span>
                  <NumText text="4 checks" size={11} />
                </span>
              }
            />
            <Suspense fallback={verify(null)}>
              <Bars late={late} bars={bars} onLate={detail.refresh}>
                {verify}
              </Bars>
            </Suspense>
          </section>
        </div>
      </div>
    </div>
  );
}
