"use client";

import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useNavClick } from "@/components/ui/useNavClick";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { PaperButton } from "@/design/PaperButton";
import { PaperLink } from "@/design/PaperLink";
import { fetchCandles } from "@/lib/client/api";
import { fmtUtc, horizonWords } from "@/lib/client/format";
import { explorerTx, solscanTx } from "@/lib/client/links";
import { closedFlat, FLAT_MIN_LEVEL_PCT, FLAT_MAX_LEVEL_FACTOR, flatWhy, type FlatWhy } from "@/lib/flat";
import { useApi } from "@/lib/client/useApi";
import type { Bar, BarTimeframe, CallView } from "@/lib/types";
import { entryCandle, entryInCandle, firstTouch, needsStampFetch, stampMinute, touchBuckets } from "./entryCheck";
import { NumText, Price } from "./NumText";
import { s } from "./styles";

// "Don't trust, verify" (DESIGN §8.2 `call/VerifyPanel`): four checks stacked on
// one vertical rule — the receipt spike, in 2D. A passing check has its tick
// written on in --r-violet; a mismatch is a --r-graphite cross; a check still
// waiting on data is an empty ring.

/** What a check on a SEEDED demo row says in place of a verdict it cannot give (app8). */
export const SEEDED_STATE = "Seeded demo row · not on chain";
/** The edit check is the design, not a computed pass (honesty audit): it says so, with no tick. */
export const NOTE_STATE = "By design · not a test";
/**
 * A flat close this page cannot re-run (r21): the receipt's levels pass the entry rules, so the
 * index closed it on Phoenix's word that the market was not trading, which is not on the page.
 */
export const UNCHECKED_STATE = "Not checkable here";

/** The rule a flat call's level broke, in words (lib/flat.ts `flatWhy`), at the server's distance when given. */
export const flatRule = (kind: FlatWhy["kind"], minPct: number = FLAT_MIN_LEVEL_PCT): string =>
  kind === "past" ? "was already at or past" : kind === "close" ? `sat closer than ${minPct} % to` : `sat more than ${FLAT_MAX_LEVEL_FACTOR}x from`;

function Check({
  ok,
  title,
  bodyRef,
  children,
}: {
  /**
   * `"seeded"`: the check is about the chain, and a seeded demo row was never on it. `"note"`: how
   * Receipts works, not a test this page ran, so it gets the footnote mark and no pass.
   */
  ok: boolean | null | "seeded" | "note" | "unchecked";
  title: string;
  /** Set when the sentence can be handed focus (see `useRetryFocus`). */
  bodyRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const mark = ok === "seeded" || ok === "note" || ok === "unchecked";
  const k = mark ? "d" : ok == null ? "-" : ok ? "1" : "0";
  const word =
    ok === "seeded"
      ? SEEDED_STATE
      : ok === "note"
        ? NOTE_STATE
        : ok === "unchecked"
          ? UNCHECKED_STATE
          : ok == null
            ? "pending"
            : ok
              ? "passes"
              : "fails";
  return (
    <li className={s.check}>
      <span className={s.hole} data-ok={k} aria-label={word} role="img">
        {mark ? (
          <Glyph name="asterisk" size={14} />
        ) : ok == null ? (
          <Glyph name="ring" size={14} />
        ) : ok ? (
          <Glyph name="tick" size={18} draw drawMs={520} />
        ) : (
          <Glyph name="cross" size={16} />
        )}
      </span>
      <div className={s.checkCard}>
        <div className={s.checkHead} data-ok={k}>
          <p className={s.checkTitle}>{title}</p>
          <span className={s.checkState} data-ok={k} aria-hidden="true">
            {word}
          </span>
        </div>
        <div className={s.checkBody} ref={bodyRef} tabIndex={bodyRef ? -1 : undefined}>
          {children}
        </div>
      </div>
    </li>
  );
}

const minute = (ms: number) => Math.floor(ms / 60_000) * 60_000;
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** A price inside a sentence: Martian 12.5, ink. */
function P({ v }: { v: number | null | undefined }) {
  return (
    <span className={s.mono}>
      <Price v={v} size={12.5} burn={false} />
    </span>
  );
}

/** The spacing of a bar series, in ms (the detail route picks a coarser timeframe for a longer span). */
function stepOf(bars: Bar[], timeframe: BarTimeframe | undefined): number | null {
  if (timeframe) return TF_MS[timeframe];
  let step = Infinity;
  for (let i = 1; i < bars.length; i++) step = Math.min(step, bars[i].t - bars[i - 1].t);
  return Number.isFinite(step) ? step : null;
}
const TF_MS: Record<BarTimeframe, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};

/**
 * The one-minute mark candle of the stamp's minute: the candle the entry check is about
 * (ERRATA 2026-12-04 19:45). The call's detail carries one-minute bars only while its span is
 * under a day; past that its bars are 5 or 15 minutes wide, and the check used to fall through to
 * the FIRST of those bars after the stamp, a different candle (measured on the demo seed: 11 of 15
 * receipts checked against a :00 bar for a :57 stamp, 3 of them failing). So when the detail has
 * no one-minute candle for a stamp minute that has closed, that candle is read from the candles
 * route, and the check says so while it reads and, with a Retry, when it could not.
 */
function useStampCandle(call: CallView, bars: Bar[], timeframe: BarTimeframe | undefined, now: number | null, pending: boolean) {
  const t0 = new Date(call.createdAt).getTime();
  const m = stampMinute(t0);
  const detail = stepOf(bars, timeframe) === 60_000 ? bars : [];
  const { data, error, refresh } = useApi<Bar[]>(
    !pending && needsStampFetch(t0, now, detail) ? `candle1m:${call.market}:${m}` : null,
    () => fetchCandles(call.market, m, m + 60_000),
    { maxAgeMs: 10 * 60_000 },
  );
  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    if (retrying) return;
    setRetrying(true);
    void Promise.resolve(refresh()).finally(() => setRetrying(false));
  };
  return {
    state: entryCandle({ stampMs: t0, now, detail, fetched: { data, error, busy: retrying } }),
    minute: m,
    retry,
    retrying,
  };
}

/**
 * Keyboard focus through a Retry (app7 polish 2). The Retry stays mounted while its read is in
 * flight, so focus stays on it and a failed read hands the same button back. A read that lands
 * takes the button away; focus then moves to the check's sentence, which now says what was read,
 * instead of dropping to the page.
 */
function useRetryFocus(landed: boolean) {
  const retryRef = useRef<HTMLSpanElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const markRetry = () => {
    held.current = !!retryRef.current?.contains(document.activeElement);
  };
  useEffect(() => {
    if (!landed || !held.current) return;
    held.current = false;
    // Only focus the button's unmount dropped: never take it from where the reader has moved it.
    const active = document.activeElement;
    if (active && active !== document.body) return;
    bodyRef.current?.focus({ preventScroll: true });
  }, [landed]);
  return { retryRef, bodyRef, markRetry };
}

/**
 * The first touch, on ONE-MINUTE candles whatever the detail's bar width (app10, HON-03). The
 * detail serves 5- or 15-minute bars for a call that ran longer than a day, and the panel used to
 * cite one of those as "the first candle to reach the target": the wrong minute, with another
 * bar's high and low, beside a settle() that scored the call on one-minute candles. The coarse
 * bars find the bucket (`touchBuckets`, from the bucket that holds the stamp); that bucket's
 * one-minute candles are read from the candles route, and the touch is taken from them, with the
 * next touching bucket read when the stamp's own bucket touched only before the stamp. A touch is
 * cited only from one-minute bars.
 *
 * `missed`: the candles were read and none from the stamp on reaches an exit. It is said as that,
 * not as a failed read (app10 r1: it printed "Couldn't read Phoenix's one-minute candles").
 */
function useFirstTouch(call: CallView, sorted: Bar[], timeframe: BarTimeframe | undefined, t0: number) {
  const settledByTouch = call.status === "target" || call.status === "stopped";
  // The first minute settle() scores: the one after the stamp minute, for every call, even one stamped
  // exactly on the minute (lib/server/score.ts firstScoredMs, r20 core20). The stamp minute's candle
  // holds the entry and is never scored, so it is never cited as the touch.
  const from = minute(t0) + 60_000;
  const step = stepOf(sorted, timeframe) ?? 60_000;
  const refine = settledByTouch && step > 60_000;
  const buckets = refine ? touchBuckets(sorted, call, t0, step) : [];
  const read = (bucket: number | undefined) => () => fetchCandles(call.market, bucket ?? 0, (bucket ?? 0) + step);
  const fineTouch = (data: Bar[] | undefined) =>
    data ? firstTouch([...data].sort((a, b) => a.t - b.t), call, from) : null;

  const first = useApi<Bar[]>(buckets[0] != null ? `candle1m:${call.market}:${buckets[0]}:${step}` : null, read(buckets[0]), {
    maxAgeMs: 10 * 60_000,
  });
  const firstHit = fineTouch(first.data);
  // the stamp's own bucket touched only before the stamp: the next touching bucket holds the touch
  const needNext = buckets[1] != null && !!first.data && firstHit == null;
  const next = useApi<Bar[]>(needNext ? `candle1m:${call.market}:${buckets[1]}:${step}` : null, read(buckets[1]), {
    maxAgeMs: 10 * 60_000,
  });
  const nextHit = needNext ? fineTouch(next.data) : null;

  if (!settledByTouch) return { touch: null, reading: null, unread: false, missed: false };
  if (!refine) {
    const touch = firstTouch(sorted, call, from);
    return { touch, reading: null, unread: false, missed: touch == null && sorted.some((b) => b.t >= from) };
  }
  const touch = firstHit ?? nextHit;
  const loading = (buckets[0] != null && !first.data && !first.error) || (needNext && !next.data && !next.error);
  return {
    touch,
    /** The bucket being read, while it is. */
    reading: touch == null && loading ? (needNext ? buckets[1] : buckets[0]) : null,
    unread: touch == null && !loading && (!!first.error || (needNext && !!next.error)),
    missed:
      touch == null &&
      !loading &&
      !first.error &&
      !(needNext && next.error) &&
      (buckets.length > 0 ? !!first.data : sorted.some((b) => b.t >= from)),
  };
}

export function VerifyPanel({
  call,
  bars,
  timeframe,
  now,
  pending = false,
  minLevelPct,
}: {
  call: CallView;
  bars: Bar[];
  timeframe?: BarTimeframe;
  /** The server's MIN_LEVEL_DISTANCE_PCT when the route passes it (r21): the rule a flat call is checked by. */
  minLevelPct?: number;
  /** The screen's clock (`useNow`), null before it first ticks. */
  now: number | null;
  /**
   * The detail's bars are still streaming from the server (r18, PERF18-F3): the checks that need
   * them read as reading, and nothing is asked of the candles route that the bars may answer.
   */
  pending?: boolean;
}) {
  const toCaller = useNavClick(`/u/${call.caller}`);
  // A seeded demo row (scripts/seed-demo.ts): the two checks about the chain say it was never on it.
  // The entry and scoring checks still run, on real Phoenix candles (ERRATA 2026-12-04 19:45).
  const seeded = call.demo === true;
  const t0 = new Date(call.createdAt).getTime();
  const sorted = [...bars].sort((a, b) => a.t - b.t);
  const stamp = useStampCandle(call, sorted, timeframe, now, pending);
  const entryBar = stamp.state.kind === "bar" ? stamp.state.bar : null;
  const { retryRef, bodyRef, markRetry } = useRetryFocus(entryBar != null);
  const entryInBar = call.entry != null && entryBar ? entryInCandle(call.entry, entryBar) : null;

  const touchState = useFirstTouch(call, sorted, timeframe, t0);
  const touch = touchState.touch;
  const touchMatches = touch ? touch.kind === call.status.replace("stopped", "stop") : null;
  // closed flat the moment its entry locked (lib/flat.ts): no expiry and no touch settled it. The
  // check re-runs the entry rules on the receipt's own entry and levels (ERRATA 2026-12-07 16:31).
  const flat = closedFlat(call);
  const why = flat ? flatWhy(call, minLevelPct) : null;

  return (
    <ol className={s.spike}>
      {/* A seeded demo row was never signed or sent: its signature is the seed's, so the check
          says so instead of passing, and links to no explorer (app8, ERRATA 2026-12-04 22:20). */}
      {seeded ? (
        <Check ok="seeded" title="Signed by the caller, on Solana">
          No wallet signed this one. The demo seed wrote it straight into this site’s database, so there is no
          transaction to look up.
        </Check>
      ) : (
        <Check ok={!!call.sig} title="Signed by the caller, on Solana">
          The receipt is a transaction signed by <span className={s.mono}>{call.caller.slice(0, 8)}…</span> at slot{" "}
          <span className={s.mono}>
            <DotoNum value={call.slot} group size={12.5} burn={false} />
          </span>
          , <NumText text={fmtUtc(call.createdAt)} size={12.5} className="whitespace-nowrap" />.{" "}
          <span className="inline-flex flex-wrap gap-x-3">
            <PaperLink href={solscanTx(call.sig)} external>
              Solscan
            </PaperLink>
            <PaperLink href={explorerTx(call.sig)} external>
              Explorer
            </PaperLink>
          </span>
        </Check>
      )}
      <Check ok={entryInBar} title="Entry matches Phoenix’s mark at that minute" bodyRef={bodyRef}>
        {call.entry == null ? (
          "Entry is still being priced."
        ) : entryBar ? (
          <>
            Entry <P v={call.entry} />
            {call.entrySlot ? (
              <>
                {" "}
                read at Phoenix slot{" "}
                <span className={s.mono}>
                  <DotoNum value={call.entrySlot} group size={12.5} burn={false} />
                </span>
              </>
            ) : null}{" "}
            {/* the sentence follows the verdict: a failed check printed "sits inside" beside FAILS */}
            {entryInBar ? "sits inside" : "falls outside"} the <NumText text={hhmm(entryBar.t)} size={12.5} /> UTC
            one-minute mark candle (low <P v={entryBar.l} />, high <P v={entryBar.h} />
            ).
          </>
        ) : stamp.state.kind === "waiting" ? (
          "Waiting for the first one-minute candle to close."
        ) : stamp.state.kind === "reading" && !stamp.retrying ? (
          <>
            Reading the <NumText text={hhmm(stamp.minute)} size={12.5} /> UTC one-minute candle…
          </>
        ) : (
          // One branch for "could not read" and for the read its Retry started, so the button is
          // the same element throughout and keeps keyboard focus (a click on it is a no-op until
          // the read answers).
          <>
            {stamp.retrying ? (
              <>
                Reading the <NumText text={hhmm(stamp.minute)} size={12.5} /> UTC one-minute candle…
              </>
            ) : (
              <>
                Couldn’t read Phoenix’s <NumText text={hhmm(stamp.minute)} size={12.5} /> UTC candle.
              </>
            )}
            <span className={s.checkRetry} ref={retryRef} aria-busy={stamp.retrying || undefined}>
              <PaperButton
                label="Retry"
                icon="arrow-hook"
                variant="secondary"
                scale="app"
                onClick={() => {
                  markRetry();
                  stamp.retry();
                }}
              />
            </span>
          </>
        )}
      </Check>
      <Check
        ok={
          call.status === "open" || call.status === "pending"
            ? null
            : flat
              ? why
                ? true
                : "unchecked"
              : call.status === "closed"
                ? true
                : touchMatches
        }
        title={
          call.status === "open"
            ? `Scoring: first touch within ${horizonWords(call.horizonSecs)}`
            : flat
              ? "Closed flat at entry"
              : call.status === "closed"
                ? "Closed at expiry"
                : `${call.status === "target" ? "Target" : "Stop"} touched first`
        }
      >
        {call.status === "open" || call.status === "pending" ? (
          <>
            Settles on Phoenix one-minute mark candles: the first candle whose wick reaches the target or the stop
            decides it (both in one candle counts as the stop). Otherwise it closes at the mark when time runs out.
          </>
        ) : flat ? (
          <>
            {why ? (
              <>
                Its {why.level} at <P v={why.price} /> {flatRule(why.kind, minLevelPct)} the <P v={call.entry} /> entry when the call
                landed, so the entry rules closed it at once
              </>
            ) : (
              <>
                Its levels pass the entry rules against the <P v={call.entry} /> entry, so it closed because Phoenix
                reported its market as not trading when the entry locked, which this page can’t re-read. It closed at once
              </>
            )}
            {" "}
            at its entry, <P v={call.exitPrice} />{" "}
            {/* the date and its brackets break as one (an orphaned "(" ended a line at 1440, r21) */}
            <span className="whitespace-nowrap">
              (<NumText text={fmtUtc(call.exitAt)} size={12.5} />
              ):
            </span>{" "}
            flat at 0 %, a settled non-win. Later candles don’t score it.
          </>
        ) : call.status === "closed" ? (
          <>
            Neither exit was touched; closed at <P v={call.exitPrice} /> at expiry (
            <NumText text={fmtUtc(call.exitAt)} size={12.5} className="whitespace-nowrap" />
            ).
          </>
        ) : touch ? (
          <>
            The <NumText text={hhmm(touch.bar.t)} size={12.5} /> UTC one-minute candle (high <P v={touch.bar.h} />, low{" "}
            <P v={touch.bar.l} />) is the first to reach the {touch.kind} at <P v={touch.level} />.
          </>
        ) : touchState.reading ? (
          <>
            Reading the one-minute candles from <NumText text={hhmm(touchState.reading)} size={12.5} /> UTC…
          </>
        ) : touchState.unread ? (
          "Couldn’t read Phoenix’s one-minute candles for the touch. Reload to try again."
        ) : touchState.missed ? (
          <>
            None of Phoenix’s candles since the <NumText text={hhmm(minute(t0))} size={12.5} /> UTC stamp reaches the
            target or the stop, so this can’t confirm the touch.
          </>
        ) : (
          "Candle data for the touch isn’t loaded yet."
        )}
      </Check>
      {seeded ? (
        <Check ok="seeded" title="Can’t be edited or deleted">
          A live receipt is rebuilt from its wallet’s own transaction history on the{" "}
          <PaperLink href={`/u/${call.caller}`} onClick={toCaller}>
            caller’s scorecard
          </PaperLink>
          . A seeded row has no history behind it: it lives only in this site’s database.
        </Check>
      ) : (
        <Check ok="note" title="Can’t be edited or deleted">
          Receipts only reads the chain. Every call by this wallet is rebuilt from its own transaction history on the{" "}
          <PaperLink href={`/u/${call.caller}`} onClick={toCaller}>
            caller’s scorecard
          </PaperLink>
          , so a losing call can’t quietly vanish.
        </Check>
      )}
    </ol>
  );
}
