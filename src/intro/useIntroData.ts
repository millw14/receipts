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
 * `INTRO_SHOT` is labelled `fallback`, so `?shot` stills print the dash too; the illustrative beat
 * numbers derive from `markOf(feed).value ?? INTRO_FALLBACK.solMark` and print under
 * "ILLUSTRATIVE CALL", which is the one place a made-up mark is allowed to stand.
 *
 * TWO CADENCES (§5.8): slot and mark adopt every poll; `featuredId` and `top5` adopt at most
 * every 30 s, so a leaderboard row does not reshuffle under a reader's eye; `ridge` adopts from
 * the first good response only, because the horizon is geometry and must not re-shape mid-scroll.
 *
 * `ridge: []` is the "no live series" sentinel (REQUESTS line 12): pass `seedRidge` to substitute
 * the seeded 120-point series. `kit/horizon.ts` is not on this tree yet, so nothing is imported
 * for it here; the option is the seam.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { INTRO_FALLBACK, INTRO_SHOT } from '@/stage/types';
import type { IntroData, LeaderRow } from '@/stage/types';
import { demoParam } from '@/lib/client/demo';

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

export const INITIAL_FEED: IntroFeed = Object.freeze({
  data: INTRO_FALLBACK,
  phase: 'loading',
  okAt: null,
  failures: 0,
  polls: 0,
  liveMark: null,
}) as IntroFeed;

// ---------------------------------------------------------------------------
// Pure state machine (tested in useIntroData.test.ts)
// ---------------------------------------------------------------------------

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPrice = (v: unknown): v is number => isNum(v) && v > 0;

/** A response is adopted only if every field the intro prints is the right type. */
export function parseIntro(v: unknown): IntroData | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!isNum(o.slot) || !isNum(o.solMark) || typeof o.at !== 'string') return null;
  if (o.source !== 'live' && o.source !== 'cache' && o.source !== 'fallback') return null;
  const ridge = Array.isArray(o.ridge) && o.ridge.every(isNum) ? (o.ridge as number[]) : [];
  const top5 = Array.isArray(o.top5) ? (o.top5 as LeaderRow[]).slice(0, 5) : [];
  return {
    slot: Math.max(0, Math.floor(o.slot)),
    solMark: o.solMark,
    at: o.at,
    source: o.source,
    featuredId: typeof o.featuredId === 'string' ? o.featuredId : null,
    top5,
    ridge,
  };
}

export interface ReduceCtx {
  now: number;
  /** When `featuredId` / `top5` were last adopted. */
  slowAt: number | null;
  /** The ridge already adopted (first good response), or null. */
  ridge: number[] | null;
  seedRidge?: readonly number[];
}

/** One poll's outcome folded into the feed. Returns the next feed and the next slow-adoption time. */
export function reduceFeed(
  prev: IntroFeed,
  res: IntroData | null,
  ctx: ReduceCtx,
): { feed: IntroFeed; slowAt: number | null; ridge: number[] | null } {
  const polls = prev.polls + 1;
  if (res) {
    const adoptSlow = ctx.slowAt === null || ctx.now - ctx.slowAt >= SLOW_ADOPT_MS;
    const ridge = ctx.ridge ?? (res.ridge.length > 0 ? res.ridge : ctx.seedRidge ? [...ctx.seedRidge] : []);
    const data: IntroData = {
      ...res,
      featuredId: adoptSlow ? res.featuredId : prev.data.featuredId,
      top5: adoptSlow ? res.top5 : prev.data.top5,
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
      feed: { data, phase, okAt: ctx.now, failures: 0, polls, liveMark },
      slowAt: adoptSlow ? ctx.now : ctx.slowAt,
      ridge,
    };
  }
  const failures = prev.failures + 1;
  if (prev.okAt === null) {
    // Never reached the server: print the absent state honestly.
    return { feed: { data: INTRO_FALLBACK, phase: 'error', okAt: null, failures, polls, liveMark: null }, slowAt: ctx.slowAt, ridge: ctx.ridge };
  }
  if (failures === 1) {
    // One miss: keep the last good values, say they are not fresh. The last live mark holds, STALE.
    return { feed: { ...prev, data: { ...prev.data, source: 'cache' }, phase: 'cache', failures, polls }, slowAt: ctx.slowAt, ridge: ctx.ridge };
  }
  // §5.8 rule 2: two in a row revert to the fallback values; the horizon keeps its shape.
  return {
    feed: {
      data: { ...INTRO_FALLBACK, ridge: prev.data.ridge },
      phase: 'fallback',
      okAt: prev.okAt,
      failures,
      polls,
      liveMark: null,
    },
    slowAt: ctx.slowAt,
    ridge: ctx.ridge,
  };
}

// ---------------------------------------------------------------------------
// The module store
// ---------------------------------------------------------------------------

let feed: IntroFeed = INITIAL_FEED;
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

function setFeed(next: IntroFeed): void {
  feed = next;
  emit();
}

export function getIntroFeed(): IntroFeed {
  return feed;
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
  const kill = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  let res: IntroData | null = null;
  try {
    res = parseIntro(await (opts.fetcher ?? defaultFetcher)(introUrl(opts.url ?? INTRO_URL), ac.signal));
  } catch {
    res = null;
  } finally {
    clearTimeout(kill);
  }
  if (inflight !== ac || pinned) return;
  inflight = null;
  const out = reduceFeed(feed, res, { now: performance.now(), slowAt, ridge, seedRidge: opts.seedRidge });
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
    void pollOnce().finally(() => { if (users > 0 && !pinned) schedule(opts.intervalMs ?? POLL_MS); });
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
      setFeed({ data: INTRO_SHOT, phase: INTRO_SHOT.source, okAt: null, failures: 0, polls: 0, liveMark: null });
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
