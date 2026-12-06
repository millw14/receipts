'use client';
/**
 * src/intro/useIntroData.ts — the intro's one live-data feed. Owner `domA`. DESIGN §4.2, §5.8.
 *
 * ONE POLL FOR THE WHOLE PAGE. The HUD tapes, the loader's CLOCK and MARK lines and every beat
 * card read the same module store, so two tapes never issue two fetches and a beat card can never
 * print a different mark from the HUD above it. `useIntroData()` is `useSyncExternalStore` over
 * that store; the first subscriber starts the 5 s poll and the last one to leave stops it.
 *
 * THE STATES, each of which the HUD chip draws as a deliberate state, not an accident:
 *
 *   phase       data                                         when
 *   loading     INTRO_FALLBACK (slot 0 → printed as dashes)   before the first poll lands; SSR
 *   live        the response                                  the server read upstream
 *   cache       the response, or the last good values         Phoenix missed and the server held
 *                                                             its last live read, or ONE client
 *                                                             poll failed
 *   fallback    the response, or INTRO_FALLBACK's values      the server has no live read to stand
 *                                                             on, or TWO client polls failed in a
 *                                                             row after a good one (§5.8 rule 2)
 *   error       INTRO_FALLBACK                                every poll so far failed: the page
 *                                                             has never reached /api/intro
 *
 * `?shot` issues NO fetch and pins INTRO_SHOT (§5.8 rule 4), so acceptance stills are stable.
 *
 * THE SOL MARK IS NOT `data.solMark` (ERRATA 2026-12-03 19:10). The product never prints a price it
 * did not read live, so every consumer asks `markOf(feed)`, never the payload:
 *
 *   phase      markOf               printed as
 *   live       the live mark         the figure, in ink
 *   cache      the LAST live mark    the figure in --r-ink-2 + a STALE tag; a dash if no live
 *                                    answer has landed yet
 *   fallback   —                     a dash (DotoNum's absent state)
 *   error      —                     a dash
 *   loading    —                     a dash
 *
 * `liveMark` is the last mark a `live` ANSWER carried. A `cache` answer's own `solMark` is never
 * adopted — the server's word for "cache" is not a live read on this page — and a fallback (two
 * missed polls, or the server's own) forgets it, so a stale figure cannot outlive the break.
 * `INTRO_SHOT` is labelled `fallback`, so `?shot` stills print the dash too. The beat cards, the
 * board, the composer and the tape do not read the feed's mark at all: they print the EXAMPLE
 * call's own numbers under the EXAMPLE tag (ERRATA 2026-12-04 04:30), a real Phoenix call read
 * from src/stage/exampleCall.ts (ERRATA 2026-12-06 01:55). So no card, board or tape prints the
 * feed's `solMark`; only the HUD and the loader print the feed's mark, a live answer's, through
 * `markOf`.
 *
 * TWO CADENCES (§5.8): slot and mark adopt every poll; `featuredId` and `top5` adopt at most
 * every 30 s, so a leaderboard row does not reshuffle under a reader's eye; `ridge` adopts from
 * the first good response only, because the horizon is geometry and must not re-shape mid-scroll.
 *
 * `ridge: []` is the "no live series" sentinel (REQUESTS line 12): pass `seedRidge` to substitute
 * the seeded 120-point series. `kit/horizon.ts` is not on this tree yet, so nothing is imported
 * for it here; the option is the seam.
 *
 * THE BOARD (ERRATA 2026-12-05 09:15). The LEADERBOARD ply never prints "No settled calls yet"
 * while /api/intro is slow or failing: an empty `top5` is the server's word only when the answer
 * also says no example fill was due. Until then the ply draws skeleton rows (`boardOf` →
 * 'skeleton') and the poll retries on a bounded backoff:
 *
 *   board      what the ply prints            when
 *   pending    skeleton rows                  before the first answer; while polls fail (two in a
 *                                             row revert to the fallback column, §5.8 rule 2); an
 *                                             answer with 0 rows that cannot rule out a fill
 *   answered   the rows, or the empty line    an answer with rows, or with 0 rows and fill off
 *
 * "Fill off" is the answer's own `fill: false` (the example fill was not due on that read). The
 * route does not send `fill` yet (scr/out/app9/intro-fill.patch adds it, with `null` when its board
 * read failed); without it only a `?demo=0` / `?demo=1` read is fill off, since those never fill.
 * A 0-row answer that cannot be confirmed never replaces rows already printed, and neither it nor
 * a pending board spends the 30 s slow-adoption window: the next confirmed answer lands at once.
 *
 * OPEN (asked of the orchestrator, round r8 polish): on a default read (no `?demo`) of a board with
 * no live call AND no seeded caller (an unseeded deploy) the empty line can never print, with or
 * without the patch: the route answers `fill: true` whenever fewer than 6 live calls exist, so its
 * 0 rows carry `fill: true`, which the letter of 09:15 ("0 rows with fill off") does not accept, and
 * the ply holds its skeleton. A seeded deploy never reaches that state (the fill prints the seeded
 * callers). If `fill: true` with 0 rows is ruled the server's word (examples were due and none
 * exist), `confirmsEmpty` takes any boolean (scr/out/app9/p/confirms-fill.patch).
 *
 * Retries: a failed poll retries after 1, 2, 4, then 8 s (`nextPollIn`), each attempt's timeout
 * growing 4 → 10 → 16 s (`fetchTimeoutFor`) so a server that answers in 8 s is still heard; an
 * answered-but-unconfirmed board re-asks after 1, 2, 4, then every 5 s. Nothing gives up while
 * the page is open and visible.
 *
 * STAND-INS (`?autoplay=1`, ERRATA 2026-12-05 15:40 "Autoplay data", §4.16 amended). The demo
 * recording reads this same poll, so it prints exactly what `/` prints: the live Phoenix mark and
 * the live slot under the LIVE chip. `setIntroStandIn(INTRO_SHOT)` stands in
 * only while /api/intro has never answered (`standInFeed`): the pinned slot, clock and mark, read
 * FALLBACK (the phase is `fallback`, never `live`), so pinned data is never labelled LIVE and the
 * mark under it prints the dash, as a `?shot` still does. Once any answer has landed, the run
 * prints the poll's own feed, dashes and all, as `/` does. The poll itself (its retries, the
 * board's skeleton until the server's word) is untouched: `getIntroFeedRaw()` is the poll's own
 * feed. autoplay.ts relabels a never-reached feed FALLBACK only after the loader's CLOCK line has
 * given its verdict on it (`setIntroStandIn(pin, { relabel: false })`, then `setIntroStandIn(pin)`;
 * autoplay's `standInBehindClock`).
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { INTRO_FALLBACK, INTRO_SHOT } from '@/stage/types';
import type { IntroData, LeaderRow } from '@/stage/types';
import { demoMode, demoParam, type DemoChoice } from '@/lib/client/demo';

export type IntroPhase = 'loading' | 'live' | 'cache' | 'fallback' | 'error';

export interface IntroFeed {
  data: IntroData;
  phase: IntroPhase;
  /** `performance.now()` of the last good response, or null. */
  okAt: number | null;
  /** Consecutive failed polls. */
  failures: number;
  /** Polls attempted. */
  polls: number;
  /**
   * The last SOL mark a `live` answer carried, or null: before one has landed, and again after any
   * fallback. The only number a SOL mark may print (read it through `markOf`).
   */
  liveMark: number | null;
  /**
   * Whether `data.top5` is the server's word (`answered`) or not yet (`pending`); read it through
   * `boardOf`. Absent on a feed built outside the poll (a pinned still, a test, a dev harness):
   * its `top5` is then taken as given, except in the loading and never-reached states.
   */
  board?: BoardStatus;
  /** Consecutive answers whose 0-row board could not be confirmed (drives the board's retry). */
  boardMisses?: number;
}

export type BoardStatus = 'pending' | 'answered';

/** What the LEADERBOARD ply draws: skeleton rows, the rows, or the one empty line. */
export type BoardView = 'skeleton' | 'rows' | 'empty';

/** ERRATA 2026-12-05 09:15: the one way the ply reads the board out of the feed. */
export function boardOf(feed: IntroFeed): BoardView {
  if ((feed.data.top5?.length ?? 0) > 0) return 'rows';
  if (feed.board === 'pending') return 'skeleton';
  if (feed.board === 'answered') return 'empty';
  return feed.phase === 'loading' || feed.phase === 'error' ? 'skeleton' : 'empty';
}

/** What the board's live region says: nothing, the wait, or the end of a wait the reader met. */
export type BoardSay = '' | 'wait' | 'done';

/**
 * The LEADERBOARD ply's `role=status` line (checker r2, accessibility). The region is mounted
 * empty for the board's whole life and speaks only to a reader who has REACHED the ply: the page
 * loads ~16 000 px above it, so a "loaded" said then is heard at the hero, about nothing on screen.
 * A reader who arrives while the board waits hears the wait, then its end (rows or the empty line);
 * a board that printed before the reader arrived says nothing, its rows are there to read. A drop
 * back to the skeleton after the reader arrived (§5.8 rule 2) is a wait they meet, so it speaks.
 *
 * `metWait`: the board has shown its skeleton since the reader reached it (the ply keeps it).
 */
export function boardSay(view: BoardView, reached: boolean, metWait: boolean): BoardSay {
  if (!reached) return '';
  if (view === 'skeleton') return 'wait';
  return metWait ? 'done' : '';
}

/**
 * Whether a 0-row answer is the server's word that the board is empty: its `fill` is false (no
 * example fill was due). `true` means examples were due and none came; `null` (the patched route's
 * "the board read failed") and a missing `fill` on an auto read prove nothing. A `?demo=0` or
 * `?demo=1` read never fills, so without the field those two may confirm.
 */
export function confirmsEmpty(fill: boolean | null | undefined, demo: DemoChoice): boolean {
  // Ruled (orchestrator, after r8): any boolean is the server's word. `true` with 0 rows means the
  // examples were due and none exist (an unseeded deploy): the board is empty, not unread.
  if (fill === true || fill === false) return true;
  if (fill === null) return false;
  return demo !== 'auto';
}

/** What a SOL mark prints: a live figure, the last live figure tagged STALE, or the absent dash. */
export interface MarkRead {
  value: number | null;
  state: 'live' | 'stale' | 'absent';
}

/** ERRATA 19:10: the one way any consumer reads the SOL mark out of the feed. */
export function markOf(feed: IntroFeed): MarkRead {
  if (feed.liveMark === null) return { value: null, state: 'absent' };
  if (feed.phase === 'live') return { value: feed.liveMark, state: 'live' };
  if (feed.phase === 'cache') return { value: feed.liveMark, state: 'stale' };
  return { value: null, state: 'absent' };
}

export const INTRO_URL = '/api/intro';

/**
 * The poll carries the tab's demo choice (src/lib/client/demo.ts), as every app read does: `demo=1`
 * (demo mode: seeded callers ranked in with the live ones), `demo=0` (live only), or nothing — then
 * /api/intro fills a thin board with the seeded callers AFTER the live ones, flagged for the
 * LEADERBOARD ply's example rule (ERRATA 2026-12-04 22:20). Read per poll, never at import.
 */
export function introUrl(base: string = INTRO_URL): string {
  const d = typeof window === 'undefined' ? null : demoParam();
  return d ? `${base}${base.includes('?') ? '&' : '?'}demo=${d}` : base;
}
export const POLL_MS = 5000;
export const SLOW_ADOPT_MS = 30_000;
export const FETCH_TIMEOUT_MS = 4000;
/** The retry backoff's first step and its ceiling (ERRATA 2026-12-05 09:15). */
export const RETRY_BASE_MS = 1000;
export const RETRY_MAX_MS = 8000;
/** The longest a retry waits for an answer. */
export const FETCH_TIMEOUT_MAX_MS = 16_000;

/**
 * When to poll next: on the cadence when all is well; after a failure, 1, 2, 4, then every 8 s;
 * while an answered board stays unconfirmed, 1, 2, 4, then the cadence.
 */
export function nextPollIn(feed: IntroFeed, intervalMs: number = POLL_MS): number {
  if (feed.failures > 0) return Math.min(RETRY_BASE_MS * 2 ** (feed.failures - 1), RETRY_MAX_MS);
  const m = feed.boardMisses ?? 0;
  if (m > 0) return Math.min(RETRY_BASE_MS * 2 ** (m - 1), intervalMs);
  return intervalMs;
}

/** How long an attempt waits, after `failures` failed polls in a row: 4, 10, then 16 s. */
export function fetchTimeoutFor(failures: number): number {
  return Math.min(FETCH_TIMEOUT_MS + Math.max(0, failures) * 6000, FETCH_TIMEOUT_MAX_MS);
}

export const INITIAL_FEED: IntroFeed = Object.freeze({
  data: INTRO_FALLBACK,
  phase: 'loading',
  okAt: null,
  failures: 0,
  polls: 0,
  liveMark: null,
  board: 'pending',
  boardMisses: 0,
}) as IntroFeed;

// ---------------------------------------------------------------------------
// Pure state machine (tested in useIntroData.test.ts)
// ---------------------------------------------------------------------------

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPrice = (v: unknown): v is number => isNum(v) && v > 0;

/** An answer as parsed: the frozen payload plus the board's `fill` flag when the route sends it. */
export interface IntroAnswer extends IntroData {
  /** `true`/`false`: whether the example fill was due on this read; `null`: the board read failed. */
  fill?: boolean | null;
}

/** A response is adopted only if every field the intro prints is the right type. */
export function parseIntro(v: unknown): IntroAnswer | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!isNum(o.slot) || !isNum(o.solMark) || typeof o.at !== 'string') return null;
  if (o.source !== 'live' && o.source !== 'cache' && o.source !== 'fallback') return null;
  const ridge = Array.isArray(o.ridge) && o.ridge.every(isNum) ? (o.ridge as number[]) : [];
  const top5 = Array.isArray(o.top5) ? (o.top5 as LeaderRow[]).slice(0, 5) : [];
  const out: IntroAnswer = {
    slot: Math.max(0, Math.floor(o.slot)),
    solMark: o.solMark,
    at: o.at,
    source: o.source,
    featuredId: typeof o.featuredId === 'string' ? o.featuredId : null,
    top5,
    ridge,
  };
  if (typeof o.fill === 'boolean' || o.fill === null) out.fill = o.fill;
  return out;
}

export interface ReduceCtx {
  now: number;
  /** When `featuredId` / `top5` were last adopted. */
  slowAt: number | null;
  /** The ridge already adopted (first good response), or null. */
  ridge: number[] | null;
  seedRidge?: readonly number[];
  /** The read's demo choice (src/lib/client/demo.ts); decides a 0-row answer without `fill`. */
  demo?: DemoChoice;
}

/** One poll's outcome folded into the feed. Returns the next feed and the next slow-adoption time. */
export function reduceFeed(
  prev: IntroFeed,
  res: IntroAnswer | null,
  ctx: ReduceCtx,
): { feed: IntroFeed; slowAt: number | null; ridge: number[] | null } {
  const polls = prev.polls + 1;
  if (res) {
    const { fill, ...answer } = res;
    // The board (ERRATA 2026-12-05 09:15): rows are always the server's word; 0 rows only with
    // fill off. Printed rows keep the 30 s cadence; a pending board or the empty line takes the
    // next confirmed answer at once (that is not a reshuffle under the reader's eye).
    const confirmed = answer.top5.length > 0 || confirmsEmpty(fill, ctx.demo ?? 'auto');
    const printed = prev.data.top5.length > 0;
    const adoptSlow = confirmed && (ctx.slowAt === null || ctx.now - ctx.slowAt >= SLOW_ADOPT_MS || !printed);
    // Not adopted: the board keeps what it printed (rows, or an empty line the server confirmed).
    const board: BoardStatus = adoptSlow ? 'answered' : prev.board ?? (printed ? 'answered' : 'pending');
    const ridge = ctx.ridge ?? (answer.ridge.length > 0 ? answer.ridge : ctx.seedRidge ? [...ctx.seedRidge] : []);
    const data: IntroData = {
      ...answer,
      featuredId: adoptSlow ? answer.featuredId : prev.data.featuredId,
      top5: adoptSlow ? answer.top5 : prev.data.top5,
      ridge,
    };
    // Only a `live` answer writes the mark; `cache` keeps the page's own last live one; a fallback
    // forgets it (ERRATA 19:10).
    const liveMark = res.source === 'live'
      ? (isPrice(res.solMark) ? res.solMark : null)
      : res.source === 'cache' ? prev.liveMark : null;
    // A `live` label on a non-price cannot print as live.
    const phase: IntroPhase = res.source === 'live' && liveMark === null ? 'fallback' : res.source;
    return {
      feed: {
        data, phase, okAt: ctx.now, failures: 0, polls, liveMark, board,
        boardMisses: confirmed ? 0 : (prev.boardMisses ?? 0) + 1,
      },
      slowAt: adoptSlow ? ctx.now : ctx.slowAt,
      ridge,
    };
  }
  const failures = prev.failures + 1;
  if (prev.okAt === null) {
    // Never reached the server: print the absent state honestly; the board waits (skeleton).
    return {
      feed: { data: INTRO_FALLBACK, phase: 'error', okAt: null, failures, polls, liveMark: null, board: 'pending', boardMisses: 0 },
      slowAt: ctx.slowAt,
      ridge: ctx.ridge,
    };
  }
  if (failures === 1) {
    // One miss: keep the last good values, say they are not fresh. The last live mark holds, STALE.
    return { feed: { ...prev, data: { ...prev.data, source: 'cache' }, phase: 'cache', failures, polls }, slowAt: ctx.slowAt, ridge: ctx.ridge };
  }
  // §5.8 rule 2: two in a row revert to the fallback values; the horizon keeps its shape. Ruled
  // (orchestrator, after r8): a board already printed stays printed through the outage (it is a
  // settled record, not a live price); only the mark, the slot and the source revert. A board
  // never printed is not the server's word, so the ply draws its skeleton until one lands.
  const held = prev.data.top5.length > 0;
  return {
    feed: {
      data: {
        ...INTRO_FALLBACK,
        ridge: prev.data.ridge,
        ...(held ? { top5: prev.data.top5, featuredId: prev.data.featuredId } : {}),
      },
      phase: 'fallback',
      okAt: prev.okAt,
      failures,
      polls,
      liveMark: null,
      board: held ? 'answered' : 'pending',
      boardMisses: 0,
    },
    slowAt: ctx.slowAt,
    ridge: ctx.ridge,
  };
}

/**
 * The feed a reader sees when `pin` stands in for what the live read failed to bring (`?autoplay=1`
 * pins `INTRO_SHOT`). Only while /api/intro has never answered, and never under a LIVE chip:
 *
 *   raw feed                         what stands in                              phase shown
 *   error (never reached; okAt null) the pinned slot, clock and mark (the mark   fallback
 *                                    prints the dash); the board and the ridge
 *                                    stay the poll's (skeleton until the
 *                                    server's word)
 *   anything else                    nothing: the feed itself, as `/` prints it  its own
 *
 * Once the poll has had an answer (`okAt !== null`) nothing pinned stands in (auto2 checker r1):
 *  - an outage after live reads (two missed polls, §5.8 rule 2) prints the dashes, as `/` does,
 *    never a pinned slot 165 M slots behind the live one the tape just printed;
 *  - a `cache` feed keeps the poll's own values under STALE: a pinned slot there would say it was
 *    once read live;
 *  - the server's own `fallback` answer prints its own slot (a real chain slot, or the dashes).
 *
 * The board (`top5`, `featuredId`, `board`) and the ridge are always the poll's own: a pinned
 * `top5: []` would print "No settled calls yet" (ERRATA 2026-12-05 15:40 "Autoplay board"). Pure;
 * returns `raw` itself when nothing stands in.
 *
 * `relabel: false` keeps the never-reached feed's own `error` phase under the pinned values (see
 * `setIntroStandIn`): a reader of the data at the first settle (IntroExperience's story) gets the
 * pinned values, and a reader of the phase (the loader's CLOCK verdict) still hears that
 * /api/intro was never reached.
 */
export function standInFeed(raw: IntroFeed, pin: IntroData, relabel = true): IntroFeed {
  if (raw.phase !== 'error' || raw.okAt !== null) return raw;
  return {
    ...raw,
    data: { ...pin, featuredId: raw.data.featuredId, top5: raw.data.top5, ridge: raw.data.ridge },
    phase: relabel ? 'fallback' : 'error',
    liveMark: null,
  };
}

// ---------------------------------------------------------------------------
// The module store
// ---------------------------------------------------------------------------

/** The poll's own feed. Consumers read `view` (the same object unless a stand-in is set). */
let feed: IntroFeed = INITIAL_FEED;
let view: IntroFeed = INITIAL_FEED;
let standIn: IntroData | null = null;
let standInRelabel = true;
const listeners = new Set<() => void>();
let users = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: AbortController | null = null;
let slowAt: number | null = null;
let ridge: number[] | null = null;
let pinned = false;
let opts: FeedOptions = {};

export interface FeedOptions {
  url?: string;
  intervalMs?: number;
  seedRidge?: readonly number[];
  /** Pin `INTRO_SHOT` and never fetch. Defaults to `?shot` in the query string. */
  shot?: boolean;
  fetcher?: (url: string, signal: AbortSignal) => Promise<unknown>;
}

function emit(): void {
  for (const fn of [...listeners]) fn();
}

/** Derive what consumers see; the same object whenever nothing stands in (snapshot stability). */
function refreshView(): void {
  view = standIn ? standInFeed(feed, standIn, standInRelabel) : feed;
}

function setFeed(next: IntroFeed): void {
  feed = next;
  refreshView();
  emit();
}

/** What every consumer prints: the poll's feed, with `?autoplay=1`'s stand-ins when set. */
export function getIntroFeed(): IntroFeed {
  return view;
}

/** The poll's own feed, before any stand-in: did /api/intro answer at all (`phase !== 'error'`)? */
export function getIntroFeedRaw(): IntroFeed {
  return feed;
}

/**
 * Let `pin` stand in for what the live read fails to bring (`standInFeed`); null removes it. The
 * poll keeps running either way: this is not `pinIntroFeed`.
 *
 * `relabel: false` (autoplay.ts, until the loader's CLOCK line has given its verdict) stands the
 * pinned values in but leaves a never-reached feed's phase `error`: introBoot's CLOCK line asks
 * `getIntroFeed().phase === 'error'` once, at the first settle, and must hear the truth. The
 * relabel to `fallback` (the FALLBACK chip) follows in the same task, before any paint.
 */
export function setIntroStandIn(pin: IntroData | null, o: { relabel?: boolean } = {}): void {
  const relabel = o.relabel ?? true;
  if (pin === standIn && relabel === standInRelabel) return;
  standIn = pin;
  standInRelabel = relabel;
  const before = view;
  refreshView();
  if (view !== before) emit();
}

export function subscribeIntro(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/**
 * `no-store` is load-bearing. /api/intro answers `max-age=0, s-maxage=5, stale-while-revalidate=25`
 * — right for the CDN, wrong for a poll: with the default cache mode the browser answers every
 * poll after the first from its own cache in ~1 ms (the PREVIOUS response) and revalidates in the
 * background, so the HUD printed one-tick-stale values under a LIVE chip and the wire carried two
 * requests per tick. Measured both ways in domAp/polls.mjs.
 */
const defaultFetcher = async (url: string, signal: AbortSignal): Promise<unknown> => {
  const r = await fetch(url, { signal, cache: 'no-store', headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

async function pollOnce(): Promise<void> {
  inflight?.abort();
  const ac = new AbortController();
  inflight = ac;
  // A slow server is waited for a little longer on each retry (4 → 10 → 16 s), or an answer that
  // takes 8 s would be cut off on every attempt and the board would never land.
  const kill = setTimeout(() => ac.abort(), fetchTimeoutFor(feed.failures));
  // The demo choice of THIS read: it is what the server answered for (see `confirmsEmpty`).
  const demo: DemoChoice = typeof window === 'undefined' ? 'auto' : demoMode();
  let res: IntroAnswer | null = null;
  try {
    res = parseIntro(await (opts.fetcher ?? defaultFetcher)(introUrl(opts.url ?? INTRO_URL), ac.signal));
  } catch {
    res = null;
  } finally {
    clearTimeout(kill);
  }
  if (inflight !== ac || pinned) return;
  inflight = null;
  const out = reduceFeed(feed, res, { now: performance.now(), slowAt, ridge, seedRidge: opts.seedRidge, demo });
  slowAt = out.slowAt;
  ridge = out.ridge;
  setFeed(out.feed);
}

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (users === 0 || pinned) return;
    if (typeof document !== 'undefined' && document.hidden) return; // resumes on visibilitychange
    void pollOnce().finally(() => {
      if (users > 0 && !pinned) schedule(nextPollIn(feed, opts.intervalMs ?? POLL_MS));
    });
  }, ms);
}

const onVisible = () => {
  if (!document.hidden && users > 0 && !pinned && !timer && !inflight) schedule(0);
};

/** Start the poll (ref-counted). Returns the release. */
export function startIntroFeed(o: FeedOptions = {}): () => void {
  users += 1;
  if (users === 1) {
    opts = o;
    const shot = o.shot ?? (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot'));
    if (shot) {
      pinned = true;
      // The pinned dataset is its own word: its `top5: []` is §8.4's designed empty row.
      setFeed({ data: INTRO_SHOT, phase: INTRO_SHOT.source, okAt: null, failures: 0, polls: 0, liveMark: null, board: 'answered' });
    } else if (!pinned) {
      document.addEventListener('visibilitychange', onVisible);
      schedule(0);
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users -= 1;
    if (users === 0) {
      if (timer) clearTimeout(timer);
      timer = null;
      inflight?.abort();
      inflight = null;
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

/**
 * Pin the store to a given feed and stop fetching (dev harness, `?data=` and the state matrix).
 * `null` unpins and restarts polling if anyone is subscribed.
 */
export function pinIntroFeed(next: IntroFeed | null): void {
  if (next) {
    pinned = true;
    if (timer) clearTimeout(timer);
    timer = null;
    inflight?.abort();
    inflight = null;
    setFeed(next);
    return;
  }
  pinned = false;
  feed = INITIAL_FEED;
  refreshView();
  slowAt = null;
  ridge = null;
  emit();
  if (users > 0) schedule(0);
}

/** For tests: forget everything. */
export function resetIntroFeed(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  inflight?.abort();
  inflight = null;
  users = 0;
  pinned = false;
  slowAt = null;
  ridge = null;
  opts = {};
  feed = INITIAL_FEED;
  standIn = null;
  standInRelabel = true;
  view = INITIAL_FEED;
  listeners.clear();
}

/** Run one poll now (dev harness "poll" button, tests). */
export function pollIntroNow(): Promise<void> {
  return pollOnce();
}

const serverFeed = () => INITIAL_FEED;

/**
 * The full feed: data, phase and counters. Starts the poll while mounted.
 *
 * The options are read ONCE, at mount: an inline `{ seedRidge }` literal is a new object every
 * render, and re-subscribing on identity would restart the poll — an immediate refetch — on every
 * commit of the consumer.
 */
export function useIntroFeed(o?: FeedOptions): IntroFeed {
  const first = useRef(o);
  useEffect(() => startIntroFeed(first.current), []);
  return useSyncExternalStore(subscribeIntro, getIntroFeed, serverFeed);
}

/** DESIGN §5.8's hook: `IntroData`, which is `INTRO_FALLBACK` until the first poll lands. */
export function useIntroData(o?: FeedOptions): IntroData {
  return useIntroFeed(o).data;
}

/** Read the feed WITHOUT starting a poll (a consumer that renders beside one that does). */
export function useIntroFeedPassive(): IntroFeed {
  return useSyncExternalStore(subscribeIntro, getIntroFeed, serverFeed);
}

const subscribeNever = () => () => {};
const fillReadNow = () => demoMode() === 'auto';
const fillReadServer = () => true;

/**
 * Whether this tab's board read is the default one (no `?demo` choice): its answer may hang the
 * rows under the example rule, so the ply's skeleton keeps the rule's place (it is the first
 * impression of a thin tape, ERRATA 2026-12-04 22:20). The server render assumes the default.
 */
export function useFillRead(): boolean {
  return useSyncExternalStore(subscribeNever, fillReadNow, fillReadServer);
}

const boardNow = () => boardOf(getIntroFeed());
const boardServer = () => boardOf(INITIAL_FEED);

/**
 * The LEADERBOARD ply's state, without starting a poll: a string, so the ply re-renders only when
 * it changes, not on every 5 s tick. The server render is the skeleton (INITIAL_FEED is pending).
 */
export function useIntroBoard(): BoardView {
  return useSyncExternalStore(subscribeIntro, boardNow, boardServer);
}
