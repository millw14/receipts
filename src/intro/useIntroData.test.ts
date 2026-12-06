/**
 * useIntroData: the LEADERBOARD ply's board (ERRATA 2026-12-05 09:15). The ply never prints "No
 * settled calls yet" while /api/intro is slow or failing: it holds skeleton rows and retries on a
 * bounded backoff, and prints the empty line only when an answer says 0 rows with fill off.
 *
 * The pure parts (boardOf, confirmsEmpty, reduceFeed, nextPollIn, fetchTimeoutFor, parseIntro) are
 * tested directly; the store is driven end to end with a scripted fetcher on fake timers.
 */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_FALLBACK, INTRO_SHOT, type IntroData, type LeaderRow } from '@/stage/types';
import {
  FETCH_TIMEOUT_MS,
  INITIAL_FEED,
  POLL_MS,
  SLOW_ADOPT_MS,
  boardOf,
  boardSay,
  confirmsEmpty,
  fetchTimeoutFor,
  getIntroFeed,
  getIntroFeedRaw,
  markOf,
  nextPollIn,
  parseIntro,
  reduceFeed,
  resetIntroFeed,
  setIntroStandIn,
  standInFeed,
  startIntroFeed,
  subscribeIntro,
  type IntroAnswer,
  type IntroFeed,
  type ReduceCtx,
} from './useIntroData';

const row = (wallet: string, rank: number): LeaderRow => ({
  rank, wallet, calls: 4, winRate: 0.5, avgReturn: 0.01, last10: ['W', 'L'],
});
const ROWS = [row('A1', 1), row('B2', 2), row('C3', 3)];
const ROWS2 = [row('D4', 1), row('E5', 2)];

const answer = (top5: LeaderRow[], fill?: boolean | null, extra: Partial<IntroData> = {}): IntroAnswer => {
  const a: IntroAnswer = {
    slot: 312_447_901, solMark: 68.71, at: '2026-12-05T09:15:00.000Z', source: 'live',
    featuredId: top5.length ? 'call-1' : null, top5, ridge: [], ...extra,
  };
  if (fill !== undefined) a.fill = fill;
  return a;
};

/** Fold a script of answers (`null` = a failed poll) through reduceFeed, 5 s apart. */
function run(steps: Array<IntroAnswer | null>, demo: ReduceCtx['demo'] = 'auto', from: IntroFeed = INITIAL_FEED) {
  let feed = from;
  let slowAt: number | null = null;
  let ridge: number[] | null = null;
  const views: string[] = [];
  steps.forEach((res, i) => {
    const out = reduceFeed(feed, res, { now: 1000 + i * POLL_MS, slowAt, ridge, demo });
    feed = out.feed; slowAt = out.slowAt; ridge = out.ridge;
    views.push(boardOf(feed));
  });
  return { feed, views };
}

describe('boardOf: what the ply draws', () => {
  it('before the first poll (and in the server render) the board is skeleton rows, not the empty line', () => {
    expect(boardOf(INITIAL_FEED)).toBe('skeleton');
  });
  it('rows are rows whatever the board says', () => {
    expect(boardOf({ ...INITIAL_FEED, data: { ...INTRO_FALLBACK, top5: ROWS } })).toBe('rows');
  });
  it('0 rows: pending is the skeleton, answered is the empty line', () => {
    expect(boardOf({ ...INITIAL_FEED, board: 'pending' })).toBe('skeleton');
    expect(boardOf({ ...INITIAL_FEED, phase: 'live', board: 'answered' })).toBe('empty');
  });
  it('a feed built outside the poll (no board field): its top5 stands, except loading and error', () => {
    const shot: IntroFeed = { data: INTRO_SHOT, phase: 'fallback', okAt: null, failures: 0, polls: 0, liveMark: null };
    expect(boardOf(shot)).toBe('empty'); // ?shot's designed empty row (§5.8 rule 4) is unchanged
    expect(boardOf({ ...shot, phase: 'error' })).toBe('skeleton');
    expect(boardOf({ ...shot, phase: 'loading' })).toBe('skeleton');
  });
  it('tolerates a mocked feed with no top5', () => {
    expect(boardOf({ ...INITIAL_FEED, data: {} as IntroData, board: undefined, phase: 'live' })).toBe('empty');
  });
});

describe('confirmsEmpty: a 0-row answer is the server\'s word only with fill off', () => {
  it('fill: false confirms on every read', () => {
    for (const d of ['auto', 'on', 'off'] as const) expect(confirmsEmpty(false, d)).toBe(true);
  });
  it('fill: true (examples due, none exist: an unseeded board) confirms; null (the board read failed) never does', () => {
    for (const d of ['auto', 'on', 'off'] as const) {
      expect(confirmsEmpty(true, d)).toBe(true);
      expect(confirmsEmpty(null, d)).toBe(false);
    }
  });
  it('no fill field: only ?demo=0 / ?demo=1 reads, which never fill, confirm', () => {
    expect(confirmsEmpty(undefined, 'auto')).toBe(false);
    expect(confirmsEmpty(undefined, 'off')).toBe(true);
    expect(confirmsEmpty(undefined, 'on')).toBe(true);
  });
});

describe('reduceFeed: the board', () => {
  it('a first answer with rows prints them (answered)', () => {
    const { feed, views } = run([answer(ROWS)]);
    expect(views).toEqual(['rows']);
    expect(feed.board).toBe('answered');
    expect(feed.data.top5).toEqual(ROWS);
  });

  it('positive control: 0 rows with fill off prints the empty line at once', () => {
    expect(run([answer([], false)]).views).toEqual(['empty']);
    expect(run([answer([])], 'off').views).toEqual(['empty']); // ?demo=0 on today's route
  });

  it('an auto read answering 0 rows without fill holds the skeleton and spends no slow window', () => {
    const { feed, views } = run([answer([]), answer([]), answer(ROWS)]);
    expect(views).toEqual(['skeleton', 'skeleton', 'rows']);
    expect(feed.data.top5).toEqual(ROWS);
    expect(feed.data.featuredId).toBe('call-1'); // adopted with the board, 10 s after the first answer
  });

  it('null with 0 rows holds the skeleton; fill: true with 0 rows (an unseeded board, auto read) prints the empty line', () => {
    expect(run([answer([], null), answer([], null)]).views).toEqual(['skeleton', 'skeleton']);
    expect(run([answer([], null), answer([], true)]).views).toEqual(['skeleton', 'empty']);
  });

  it('never reaching the server is the skeleton, however many polls fail', () => {
    const { feed, views } = run([null, null, null, null]);
    expect(views).toEqual(['skeleton', 'skeleton', 'skeleton', 'skeleton']);
    expect(feed.phase).toBe('error');
  });

  it('failing, then recovering: skeleton through the failures, rows on the first good answer', () => {
    expect(run([null, null, null, answer(ROWS)]).views).toEqual(['skeleton', 'skeleton', 'skeleton', 'rows']);
  });

  it('after rows: misses keep the printed board; the mark and slot revert (§5.8 rule 2, as ruled)', () => {
    const { views, feed } = run([answer(ROWS), null, null, null]);
    expect(views).toEqual(['rows', 'rows', 'rows', 'rows']);
    expect(feed.phase).toBe('fallback');
    expect(feed.data.top5).toEqual(ROWS);
    expect(feed.data.slot).toBe(INTRO_FALLBACK.slot);
    expect(feed.liveMark).toBeNull();
  });
  it('a board never printed still reverts to the skeleton after two misses', () => {
    const { views } = run([answer([], null), null, null]);
    expect(views).toEqual(['skeleton', 'skeleton', 'skeleton']);
  });

  it('after the revert the next good answer lands at once, inside the 30 s window', () => {
    const { views } = run([answer(ROWS), null, null, answer(ROWS2)]);
    expect(views[3]).toBe('rows');
  });

  it('an unconfirmed 0-row answer never wipes rows already printed', () => {
    const { views, feed } = run([answer(ROWS), answer([]), answer([], null), answer([], true)]);
    expect(views).toEqual(['rows', 'rows', 'rows', 'rows']);
    expect(feed.data.top5).toEqual(ROWS);
  });

  it('printed rows keep the 30 s cadence: no reshuffle under the reader\'s eye', () => {
    let feed = reduceFeed(INITIAL_FEED, answer(ROWS), { now: 0, slowAt: null, ridge: null }).feed;
    const mid = reduceFeed(feed, answer(ROWS2), { now: SLOW_ADOPT_MS - 1, slowAt: 0, ridge: null });
    expect(mid.feed.data.top5).toEqual(ROWS);
    feed = reduceFeed(mid.feed, answer(ROWS2), { now: SLOW_ADOPT_MS, slowAt: 0, ridge: null }).feed;
    expect(feed.data.top5).toEqual(ROWS2);
  });

  it('a confirmed empty line holds through an unconfirmed answer, and gives way to rows at once', () => {
    const { views } = run([answer([], false), answer([]), answer([], null), answer(ROWS)]);
    expect(views).toEqual(['empty', 'empty', 'empty', 'rows']);
  });

  it('counts unconfirmed answers for the retry, and resets on a confirmed one', () => {
    const a = run([answer([]), answer([], null)]).feed;
    expect(a.boardMisses).toBe(2);
    expect(run([answer([]), answer(ROWS)]).feed.boardMisses).toBe(0);
  });

  it('the feed\'s data never carries the fill flag', () => {
    expect('fill' in run([answer(ROWS, true)]).feed.data).toBe(false);
  });

  it('a slow server (every other poll timing out) never shows the empty line', () => {
    const { views } = run([null, answer(ROWS), null, answer(ROWS), null, null, answer(ROWS)]);
    expect(views).not.toContain('empty');
  });
});

describe('the retry: bounded backoff', () => {
  const f = (failures: number, boardMisses = 0): IntroFeed => ({ ...INITIAL_FEED, failures, boardMisses });
  it('failed polls retry after 1, 2, 4, then every 8 s', () => {
    expect([1, 2, 3, 4, 5, 9].map((n) => nextPollIn(f(n)))).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
  });
  it('an unconfirmed board re-asks after 1, 2, 4, then on the 5 s cadence', () => {
    expect([1, 2, 3, 4, 7].map((m) => nextPollIn(f(0, m)))).toEqual([1000, 2000, 4000, POLL_MS, POLL_MS]);
  });
  it('all well: the 5 s cadence (or the caller\'s interval)', () => {
    expect(nextPollIn(f(0))).toBe(POLL_MS);
    expect(nextPollIn(f(0), 2500)).toBe(2500);
  });
  it('each retry waits longer for its answer: 4, 10, then 16 s', () => {
    expect([0, 1, 2, 3, 8].map(fetchTimeoutFor)).toEqual([FETCH_TIMEOUT_MS, 10_000, 16_000, 16_000, 16_000]);
  });
});

describe('parseIntro: the fill flag', () => {
  const base = { slot: 1, solMark: 68.7, at: 'x', source: 'live', featuredId: null, top5: [], ridge: [] };
  it('passes true, false and null through, and leaves it out when absent or malformed', () => {
    expect(parseIntro({ ...base, fill: true })?.fill).toBe(true);
    expect(parseIntro({ ...base, fill: false })?.fill).toBe(false);
    expect(parseIntro({ ...base, fill: null })?.fill).toBeNull();
    expect('fill' in (parseIntro(base) ?? {})).toBe(false);
    expect('fill' in (parseIntro({ ...base, fill: 'no' }) ?? {})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The store, end to end: a scripted fetcher on fake timers
// ---------------------------------------------------------------------------

describe('the store: slow, failing, recovering', () => {
  type Step = { ms: number; body: unknown } | { ms: number; fail: true } | { hang: true };
  let script: Step[] = [];
  let calls: number[] = [];
  let views: string[] = [];
  let un: (() => void) | null = null;
  let release: (() => void) | null = null;

  const fetcher = (_url: string, signal: AbortSignal) => {
    calls.push(Date.now());
    const step = script.shift() ?? { hang: true as const };
    return new Promise<unknown>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      if ('hang' in step) return;
      setTimeout(() => ('fail' in step ? reject(new Error('HTTP 500')) : resolve(step.body)), step.ms);
    });
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    vi.stubGlobal('window', { location: { search: '' } });
    vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
    resetIntroFeed();
    calls = []; views = [];
    un = subscribeIntro(() => { views.push(boardOf(getIntroFeed())); });
  });
  afterEach(() => {
    release?.(); release = null;
    un?.(); un = null;
    resetIntroFeed();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const wire = (top5: LeaderRow[], fill?: boolean) => ({ ...answer(top5, fill) });

  it('an 8 s answer: the skeleton until it lands (the second attempt waits 10 s), never the empty line', async () => {
    script = [{ ms: 8000, body: wire(ROWS) }, { ms: 8000, body: wire(ROWS) }];
    release = startIntroFeed({ fetcher, shot: false });
    expect(boardOf(getIntroFeed())).toBe('skeleton');
    await vi.advanceTimersByTimeAsync(4000); // the first attempt times out at 4 s
    expect(getIntroFeed().phase).toBe('error');
    expect(boardOf(getIntroFeed())).toBe('skeleton');
    await vi.advanceTimersByTimeAsync(1000 + 8000); // retried 1 s later, answered 8 s after that
    expect(boardOf(getIntroFeed())).toBe('rows');
    expect(calls).toEqual([0, 5000]);
    expect(views).not.toContain('empty');
  });

  it('500s, then recovery: retries at 1, 2, 4, 8 s; rows on the first good answer', async () => {
    script = [
      { ms: 50, fail: true }, { ms: 50, fail: true }, { ms: 50, fail: true }, { ms: 50, fail: true },
      { ms: 50, body: wire(ROWS) },
    ];
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toEqual([0, 1050, 3100, 7150, 15_200]);
    expect(boardOf(getIntroFeed())).toBe('rows');
    expect(views).not.toContain('empty');
  });

  it('positive control: an answer of 0 rows with fill off prints the empty line on the first poll', async () => {
    script = [{ ms: 50, body: wire([], false) }];
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(100);
    expect(boardOf(getIntroFeed())).toBe('empty');
  });

  it('0 rows without fill on an auto read: the skeleton holds and the board re-asks 1, 2, 4, 5 s later', async () => {
    script = Array.from({ length: 6 }, () => ({ ms: 10, body: wire([]) }));
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(17_100);
    // each answer takes 10 ms; the gap from an answer to the next ask is the backoff
    expect(calls.slice(1).map((t, i) => t - calls[i] - 10)).toEqual([1000, 2000, 4000, 5000, 5000]);
    expect(boardOf(getIntroFeed())).toBe('skeleton');
    expect(views).not.toContain('empty');
  });

  it('?shot pins the designed empty row and fetches nothing', async () => {
    release = startIntroFeed({ fetcher, shot: true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toEqual([]);
    expect(boardOf(getIntroFeed())).toBe('empty');
  });

  // ---- ?autoplay=1's stand-ins (ERRATA 2026-12-05 15:40 "Autoplay data") -----------------------

  const live = (top5: LeaderRow[], extra: Partial<IntroData> = {}) => ({ ...answer(top5, true, { slot: 477_921_271, solMark: 56.67, ...extra }) });

  it('autoplay polls like /: the live mark and slot under LIVE, the server\'s rows, the poll keeps going', async () => {
    script = [{ ms: 300, body: live(ROWS) }, { ms: 300, body: live(ROWS, { slot: 477_921_290, solMark: 56.71 }) }];
    setIntroStandIn(INTRO_SHOT);
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(400);
    const f = getIntroFeed();
    expect(f.phase).toBe('live');
    expect(markOf(f)).toEqual({ value: 56.67, state: 'live' });
    expect(f.data.slot).toBe(477_921_271);
    expect(boardOf(f)).toBe('rows');
    expect(f).toBe(getIntroFeedRaw()); // nothing stands in over a live read
    await vi.advanceTimersByTimeAsync(POLL_MS + 400);
    expect(calls).toEqual([0, 5300]);
    expect(markOf(getIntroFeed()).value).toBe(56.71);
  });

  it('autoplay with /api/intro unreachable: the pinned values stand in under FALLBACK, never LIVE; the board waits', async () => {
    script = Array.from({ length: 8 }, () => ({ ms: 20, fail: true as const }));
    setIntroStandIn(INTRO_SHOT);
    release = startIntroFeed({ fetcher, shot: false });
    expect(getIntroFeed().phase).toBe('loading'); // nothing stands in before the read has failed
    await vi.advanceTimersByTimeAsync(20_000);
    const f = getIntroFeed();
    expect(getIntroFeedRaw().phase).toBe('error');
    expect(f.phase).toBe('fallback');
    expect(f.data.slot).toBe(INTRO_SHOT.slot);
    expect(f.data.at).toBe(INTRO_SHOT.at);
    expect(markOf(f)).toEqual({ value: null, state: 'absent' });
    expect(boardOf(f)).toBe('skeleton');
    expect(views).not.toContain('empty');
    expect(calls.length).toBeGreaterThan(3); // still retrying
    // positive control: the same outage without a stand-in reads OFFLINE with the absent slot
    setIntroStandIn(null);
    expect(getIntroFeed().phase).toBe('error');
    expect(getIntroFeed().data.slot).toBe(0);
  });

  it('autoplay with only the board read failing: live mark and slot, skeleton rows, then rows when it answers', async () => {
    script = [{ ms: 20, body: { ...live([]), fill: null } }, { ms: 20, body: live(ROWS) }];
    setIntroStandIn(INTRO_SHOT);
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(100);
    expect(getIntroFeed().phase).toBe('live');
    expect(markOf(getIntroFeed()).value).toBe(56.67);
    expect(boardOf(getIntroFeed())).toBe('skeleton');
    await vi.advanceTimersByTimeAsync(1100); // an unconfirmed board re-asks 1 s later
    expect(boardOf(getIntroFeed())).toBe('rows');
    expect(views).not.toContain('empty');
  });

  it('autoplay, an outage after live reads (two missed polls): the dashes as on /, never the pinned slot', async () => {
    script = [{ ms: 20, body: live(ROWS) }, { ms: 20, fail: true }, { ms: 20, fail: true }, { hang: true }];
    setIntroStandIn(INTRO_SHOT);
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(100);
    expect(getIntroFeed().data.slot).toBe(477_921_271);
    const seen: number[] = [];
    const off = subscribeIntro(() => { seen.push(getIntroFeed().data.slot); });
    await vi.advanceTimersByTimeAsync(POLL_MS + 20); // miss 1: STALE, the live slot holds
    expect(getIntroFeed().phase).toBe('cache');
    expect(getIntroFeed().data.slot).toBe(477_921_271);
    await vi.advanceTimersByTimeAsync(1100); // miss 2 (1 s retry): §5.8 rule 2's revert
    off();
    const f = getIntroFeed();
    expect(getIntroFeedRaw().phase).toBe('fallback');
    expect(f).toBe(getIntroFeedRaw()); // nothing stands in once the poll has had an answer
    expect(f.data.slot).toBe(0); // the dashes, as / prints them
    expect(seen).not.toContain(INTRO_SHOT.slot); // the tape never rolled back to the pinned slot
    expect(markOf(f).value).toBeNull();
    expect(boardOf(f)).toBe('rows'); // the printed board holds (ERRATA 15:40)
    // positive control: the poll's own feed has the empty slot a per-field stand-in would fill
    expect(standInFeed({ ...f, phase: 'error', okAt: null }, INTRO_SHOT).data.slot).toBe(INTRO_SHOT.slot);
  });

  it('autoplay when Phoenix is down but the server answers: the live slot, the dash, FALLBACK', async () => {
    script = [{ ms: 20, body: live(ROWS, { source: 'fallback', solMark: 142.31 }) }];
    setIntroStandIn(INTRO_SHOT);
    release = startIntroFeed({ fetcher, shot: false });
    await vi.advanceTimersByTimeAsync(100);
    const f = getIntroFeed();
    expect(f.phase).toBe('fallback');
    expect(f.data.slot).toBe(477_921_271); // the live slot is not replaced by the pinned one
    expect(markOf(f).value).toBeNull();
    expect(boardOf(f)).toBe('rows');
  });
});

describe('standInFeed: the pinned values stand in per field, never under LIVE', () => {
  const base = (over: Partial<IntroFeed>, data: Partial<IntroData> = {}): IntroFeed => ({
    ...INITIAL_FEED, okAt: 1, polls: 1, board: 'answered',
    data: { ...INTRO_FALLBACK, at: '2026-12-05T21:00:00.000Z', top5: ROWS, featuredId: 'call-1', ridge: [1, 2], ...data },
    ...over,
  });
  it('loading and live: the feed itself, untouched (a slot of 0 under LIVE stays the dash)', () => {
    const loading = INITIAL_FEED;
    expect(standInFeed(loading, INTRO_SHOT)).toBe(loading);
    const l = base({ phase: 'live', liveMark: 56.6 }, { slot: 0, source: 'live', solMark: 56.6 });
    expect(standInFeed(l, INTRO_SHOT)).toBe(l);
  });
  it('error: the whole pinned set under fallback, with the poll\'s board and ridge', () => {
    const e = base({ phase: 'error', okAt: null, board: 'pending' }, { top5: [], featuredId: null, ridge: [] });
    const s2 = standInFeed(e, INTRO_SHOT);
    expect(s2.phase).toBe('fallback');
    expect(s2.liveMark).toBeNull();
    expect(s2.data).toEqual({ ...INTRO_SHOT, top5: [], featuredId: null, ridge: [] });
    expect(s2.board).toBe('pending');
    expect(boardOf(s2)).toBe('skeleton'); // never the pinned set's "No settled calls yet"
  });
  it('fallback after an answer: nothing stands in (the dashes, as on /), not the pinned slot or clock', () => {
    const withSlot = base({ phase: 'fallback' }, { slot: 477_000_001 });
    expect(standInFeed(withSlot, INTRO_SHOT)).toBe(withSlot);
    // §5.8 rule 2's revert after live reads: slot 0 and the absent epoch, the board held
    const reverted = base({ phase: 'fallback', failures: 2 }, { slot: 0, at: INTRO_FALLBACK.at });
    expect(standInFeed(reverted, INTRO_SHOT)).toBe(reverted);
    // the server's own fallback answer with no slot: its own dashes
    const serverFb = base({ phase: 'fallback', failures: 0 }, { slot: 0, source: 'fallback' });
    expect(standInFeed(serverFb, INTRO_SHOT)).toBe(serverFb);
  });
  it('cache: the poll\'s own values under STALE, never a pinned slot (it would claim a live read)', () => {
    const c = base({ phase: 'cache', liveMark: 56.6 }, { slot: 0, source: 'cache' });
    const s2 = standInFeed(c, INTRO_SHOT);
    expect(s2).toBe(c);
    expect(s2.data.slot).toBe(0);
    expect(markOf(s2)).toEqual({ value: 56.6, state: 'stale' });
  });
  it('positive control: the same empty slot with no answer yet (never reached) does take the pinned set', () => {
    const e = base({ phase: 'error', okAt: null, failures: 2, board: 'pending' }, { slot: 0, top5: [], featuredId: null });
    expect(standInFeed(e, INTRO_SHOT).data.slot).toBe(INTRO_SHOT.slot);
  });
});

describe('the ply\'s server render', () => {
  it('prints skeleton rows (hidden from screen readers, with a status line), not the empty line', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const html = renderToString(createElement(Plies, { leaderboard: [], copy: PLIES_COPY }));
    expect(html).toContain('data-board="skeleton"');
    expect((html.match(/data-skel=""/g) ?? []).length).toBe(1);
    expect(html).toContain('aria-busy="true"');
    // the live region is mounted, empty: it says nothing until the reader reaches the ply (boardSay)
    expect(html).toMatch(/<p class="sr-only" role="status"><\/p>/);
    expect(html).not.toContain('Loading the leaderboard');
    expect(html).not.toContain(PLIES_COPY.leaderboard.empty);
  });
  it('the skeleton is §8.4\'s wait: a slot bar with its print head over still sheets', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const html = renderToString(createElement(Plies, { leaderboard: [], copy: PLIES_COPY }));
    expect((html.match(/class="r-load-slot"/g) ?? []).length).toBe(1);
    expect((html.match(/class="r-load-head"/g) ?? []).length).toBe(1);
    // no breathing bars: the head is the only motion (the ply's sheet is in the render: control)
    expect(html).toContain('.r-ply-skslot{position:absolute');
    expect(html).not.toMatch(/@keyframes r-ply-sk|animation:r-ply-sk/);
  });
  it('a default read keeps the example rule\'s place (its words set blank) over five rows of three frames', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const html = renderToString(createElement(Plies, { leaderboard: [], copy: PLIES_COPY }));
    expect((html.match(/class="r-ply-row r-ply-sk"/g) ?? []).length).toBe(5);
    expect((html.match(/class="r-ply-skm"/g) ?? []).length).toBe(15);
    // the blank rule: the rule's own markup, hidden, and not counted as a rule
    expect(html).toMatch(/class="r-ply-exr r-ply-skx"><div class="r-exr" data-blank="" aria-hidden="true">/);
    expect(html).not.toContain('data-example-rule');
  });
  it('positive control: rows render as rows, under the same live region, still empty', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const html = renderToString(createElement(Plies, { leaderboard: ROWS, copy: PLIES_COPY }));
    expect(html).toContain('data-board="rows"');
    expect(html).not.toContain('data-skel');
    expect(html).not.toContain('r-load-slot');
    expect(html).toContain('A1');
    expect(html).toMatch(/<p class="sr-only" role="status"><\/p>/);
    expect(html).not.toContain('Leaderboard loaded');
  });
});

describe('boardSay: the board\'s live region speaks only to a reader at the ply (checker r2)', () => {
  it('says nothing before the reader reaches the ply, whatever the board does', () => {
    for (const v of ['skeleton', 'rows', 'empty'] as const) {
      expect(boardSay(v, false, false)).toBe('');
      expect(boardSay(v, false, true)).toBe('');
    }
  });
  it('a reader who arrives during the wait hears it, then its end (rows or the empty line)', () => {
    expect(boardSay('skeleton', true, true)).toBe('wait');
    expect(boardSay('rows', true, true)).toBe('done');
    expect(boardSay('empty', true, true)).toBe('done');
  });
  it('a board that printed before the reader arrived says nothing', () => {
    expect(boardSay('rows', true, false)).toBe('');
    expect(boardSay('empty', true, false)).toBe('');
  });
  it('a drop back to the skeleton after arrival (§5.8 rule 2) is a wait the reader meets', () => {
    // the ply sets metWait the render it sees skeleton with reached; the wait speaks either way
    expect(boardSay('skeleton', true, false)).toBe('wait');
  });
  it('walks a page load: hero (loads unseen), arrival on rows, a two-miss drop, recovery', () => {
    // the ply's own bookkeeping, replayed: metWait latches when reached and skeleton
    const steps: Array<[view: 'skeleton' | 'rows' | 'empty', reached: boolean]> = [
      ['skeleton', false], ['rows', false], ['rows', true], ['skeleton', true], ['rows', true],
    ];
    let met = false;
    const said = steps.map(([v, r]) => {
      if (r && v === 'skeleton') met = true;
      return boardSay(v, r, met);
    });
    expect(said).toEqual(['', '', '', 'wait', 'done']);
  });
});
