/**
 * domA: the paper window's geometry, the feed's state machine and the HUD's server render.
 * `.ts`, not `.tsx` — vitest includes `src/**\/*.test.ts` only — so elements are built with
 * `createElement`.
 */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTRO_FALLBACK, INTRO_SHOT, type IntroData } from '@/stage/types';
import { HudTape, type HudTapeCopy, adoptSlot, tickSlot } from './HudTape';
import { FEED_PITCH_U, feedOffset, holeHeight, insetsFor, type WindowMetrics } from './paperWindow';
import { INITIAL_FEED, type IntroFeed, markOf, reduceFeed } from './useIntroData';

// /api/intro's upstreams, switchable per test (the route block at the bottom). Hoisted by vitest
// above the imports; nothing else in this file imports these modules.
const up = vi.hoisted(() => ({ mark: true, slot: true, price: 68.71, calls: 0 }));
vi.mock('@/lib/server/phoenix', () => ({
  getMarkPrice: vi.fn(async () => {
    up.calls += 1;
    if (!up.mark) throw new Error('Phoenix API unreachable');
    return { symbol: 'SOL', price: up.price, slot: 477_000_000 };
  }),
  getMarkBars: vi.fn(async () => []),
}));
vi.mock('@/lib/server/solana', () => ({
  rpcCall: vi.fn(async () => {
    up.calls += 1;
    if (!up.slot) throw new Error('RPC getSlot failed');
    return 477_000_123;
  }),
}));
vi.mock('@/lib/server/store', () => ({ allCalls: vi.fn(async () => []), getProfiles: vi.fn(async () => new Map()) }));
vi.mock('@/lib/server/views', () => ({ viewRows: vi.fn(async () => []) }));

const COPY: HudTapeCopy = {
  slot: 'SLOT',
  mark: 'SOL-PERP',
  slotAbsent: 'Solana slot unavailable',
  markAbsent: 'SOL-PERP mark unavailable',
  chip: { loading: 'SYNC', live: 'LIVE', cache: 'CACHED', fallback: 'FALLBACK', error: 'OFFLINE' },
  locked: 'LOCKED',
  time: 'T',
  price: 'P',
};

const dashes = (html: string) => (html.match(/class="[^"]*\br-num-dash\b/g) ?? []).length;

const LIVE: IntroData = {
  ...INTRO_FALLBACK,
  slot: 312_447_901,
  solMark: 142.31,
  source: 'live',
};
const liveFeed: IntroFeed = { data: LIVE, phase: 'live', okAt: 1, failures: 0, polls: 1, liveMark: 142.31 };
const digits = (html: string, n: string) => html.replace(/<[^>]*>/g, '').includes(n);

describe('HudTape server render (JS off)', () => {
  it('prints the absent mark ———.—— before the first poll: 3 + 2 dash spans', () => {
    const html = renderToString(createElement(HudTape, { side: 'R', copy: COPY }));
    expect(dashes(html)).toBe(5);
    expect(html).toContain('data-phase="loading"');
    expect(html).toContain('SOL-PERP mark unavailable');
  });

  it('prints the absent slot ———,———,——— before the first poll: 9 dash spans', () => {
    const html = renderToString(createElement(HudTape, { side: 'L', copy: COPY }));
    expect(dashes(html)).toBe(9);
    expect(html).toContain('Solana slot unavailable');
  });

  it('positive control: a live feed prints digits and no dash at all', () => {
    const r = renderToString(createElement(HudTape, { side: 'R', copy: COPY, feed: liveFeed }));
    const l = renderToString(createElement(HudTape, { side: 'L', copy: COPY, feed: liveFeed }));
    expect(dashes(r)).toBe(0);
    expect(dashes(l)).toBe(0);
    expect(r).toContain('data-phase="live"');
  });
});

describe('HudTape: only a live answer prints a SOL mark (ERRATA 19:10)', () => {
  const r = (feed: IntroFeed) => renderToString(createElement(HudTape, { side: 'R', copy: COPY, feed }));
  // 142.31 is the fallback constant; 68.71 stands for a real read. A figure is "printed" when its
  // digits appear in the text content (DotoNum splits runs into spans, so tags are stripped first).
  const CACHE_PAYLOAD: IntroData = { ...LIVE, solMark: 142.31, source: 'cache' };

  it('a fallback payload carrying 142.31 prints the dash, not 142.31', () => {
    const html = r({ data: { ...INTRO_FALLBACK, slot: 477_000_123 }, phase: 'fallback', okAt: 1, failures: 0, polls: 1, liveMark: null });
    expect(dashes(html)).toBe(5);
    expect(digits(html, '142')).toBe(false);
    expect(html).toContain('data-mark="absent"');
  });

  it('a cache answer on a page that never saw a live one prints the dash, not the payload', () => {
    const html = r({ data: CACHE_PAYLOAD, phase: 'cache', okAt: 1, failures: 0, polls: 1, liveMark: null });
    expect(dashes(html)).toBe(5);
    expect(digits(html, '142')).toBe(false);
    // …and its chip does not call a dash stale.
    expect(html).toContain('FALLBACK');
    expect(html).not.toContain('CACHED');
  });

  it('a cache answer prints the page\'s LAST LIVE mark with the STALE tag, never the payload\'s', () => {
    const html = r({ data: CACHE_PAYLOAD, phase: 'cache', okAt: 1, failures: 0, polls: 2, liveMark: 68.71 });
    expect(dashes(html)).toBe(0);
    expect(digits(html, '68')).toBe(true);
    expect(digits(html, '142')).toBe(false);
    expect(html).toContain('data-mark="stale"');
    expect(html).toContain('CACHED'); // COPY.chip.cache here; the intro passes STALE
  });

  it('?shot (INTRO_SHOT, labelled fallback) prints the dash for the mark and keeps its slot', () => {
    const feed: IntroFeed = { data: INTRO_SHOT, phase: 'fallback', okAt: null, failures: 0, polls: 0, liveMark: null };
    expect(dashes(r(feed))).toBe(5);
    const l = renderToString(createElement(HudTape, { side: 'L', copy: COPY, feed }));
    expect(dashes(l)).toBe(0);
  });

  it('positive control: a live answer prints its figure in the live state', () => {
    const html = r({ ...liveFeed, data: { ...LIVE, solMark: 68.71 }, liveMark: 68.71 });
    expect(dashes(html)).toBe(0);
    expect(digits(html, '68')).toBe(true);
    expect(html).toContain('data-mark="live"');
  });
});

describe('reduceFeed: the live mark', () => {
  const ctx = { now: 1000, slowAt: null, ridge: null };
  const ans = (source: IntroData['source'], solMark: number): IntroData => ({ ...LIVE, source, solMark });

  it('only a live answer writes it; a cache answer holds the page\'s own; a fallback forgets it', () => {
    const a = reduceFeed(INITIAL_FEED, ans('live', 68.71), ctx).feed;
    expect(markOf(a)).toEqual({ value: 68.71, state: 'live' });
    const b = reduceFeed(a, ans('cache', 142.31), ctx).feed;
    expect(markOf(b)).toEqual({ value: 68.71, state: 'stale' });
    const c = reduceFeed(b, ans('fallback', 142.31), ctx).feed;
    expect(markOf(c)).toEqual({ value: null, state: 'absent' });
    const d = reduceFeed(c, ans('cache', 70.02), ctx).feed;
    expect(markOf(d)).toEqual({ value: null, state: 'absent' });
  });

  it('a first cache answer, before any live one, is the dash', () => {
    const f = reduceFeed(INITIAL_FEED, ans('cache', 142.31), ctx).feed;
    expect(f.phase).toBe('cache');
    expect(markOf(f)).toEqual({ value: null, state: 'absent' });
  });

  it('one missed poll holds the live mark as STALE; the second is the dash', () => {
    const a = reduceFeed(INITIAL_FEED, ans('live', 68.71), ctx).feed;
    const one = reduceFeed(a, null, ctx).feed;
    expect(markOf(one)).toEqual({ value: 68.71, state: 'stale' });
    const two = reduceFeed(one, null, ctx).feed;
    expect(markOf(two)).toEqual({ value: null, state: 'absent' });
  });

  it('a live label on a non-price is not a live mark', () => {
    const f = reduceFeed(INITIAL_FEED, ans('live', 0), ctx).feed;
    expect(f.phase).toBe('fallback');
    expect(markOf(f).value).toBeNull();
  });

  it('loading, error and the pinned INITIAL_FEED are the dash', () => {
    expect(markOf(INITIAL_FEED).value).toBeNull();
    expect(markOf(reduceFeed(INITIAL_FEED, null, ctx).feed).value).toBeNull();
  });
});

describe('reduceFeed', () => {
  const ctx = { now: 1000, slowAt: null, ridge: null };

  it('loading → live on the first good poll', () => {
    const { feed } = reduceFeed(INITIAL_FEED, LIVE, ctx);
    expect(feed.phase).toBe('live');
    expect(feed.data.slot).toBe(312_447_901);
  });

  it('a first miss keeps the last good values as cache; a second reverts to the fallback column', () => {
    const one = reduceFeed(liveFeed, null, ctx).feed;
    expect(one.phase).toBe('cache');
    expect(one.data.slot).toBe(312_447_901);
    const two = reduceFeed(one, null, ctx).feed;
    expect(two.phase).toBe('fallback');
    expect(two.data.slot).toBe(0);
  });

  it('never reaching the server is error, with the absent slot', () => {
    const { feed } = reduceFeed(INITIAL_FEED, null, ctx);
    expect(feed.phase).toBe('error');
    expect(feed.data.slot).toBe(0);
  });
});

describe('paper window geometry (DESIGN §3.1)', () => {
  const at = (w: number, h: number): WindowMetrics => ({
    w, h, u: w / 1920, cell: w / 120, mcell: w / 24.375, band: null,
  });

  // Typed by hand from DESIGN §3.1's table, NOT read from HOLE_CELLS: the engine's own table on
  // both sides of an equality could never fail (the verifier set hero.top to 20 and it passed).
  const SPEC = {
    hero: { top: 26, right: 4, bottom: 2, left: 4 },
    nav: { top: 7, right: 4, bottom: 2, left: 4 },
    textL: { top: 7, right: 4, bottom: 2, left: 40 },
    textR: { top: 7, right: 40, bottom: 2, left: 4 },
  } as const;

  it('every cell state is DESIGN §3.1\'s cell count × the cell, at 1440 × 900 (cell 12 px)', () => {
    const m = at(1440, 900);
    for (const s of ['hero', 'nav', 'textL', 'textR'] as const) {
      const c = SPEC[s];
      expect(insetsFor(s, m)).toEqual({ top: c.top * 12, right: c.right * 12, bottom: c.bottom * 12, left: c.left * 12 });
    }
  });

  it('slot and closed are shut: hole height 0', () => {
    const m = at(1440, 900);
    expect(holeHeight(insetsFor('slot', m), m)).toBe(0);
    expect(holeHeight(insetsFor('closed', m), m)).toBe(0);
  });

  it('the feed offset is periodic in the 16u dot pitch and never leaves (−16u, 0]', () => {
    const u = 0.75;
    const pitch = FEED_PITCH_U * u;
    for (const y of [0, 1, 7, 23.9, 24, 900, 12345.6]) {
      const f = feedOffset(y, u);
      expect(f).toBeLessThanOrEqual(0);
      expect(f).toBeGreaterThan(-pitch - 1e-9);
      expect(feedOffset(y + 2 * pitch, u)).toBeCloseTo(f, 9);
    }
  });
});

describe('HUD slot: interpolation ticks and polls', () => {
  const empty = { src: 0, v: null, n: 0, tick: false };

  it('a poll is adopted as a POLL (rolls), a tick as a TICK (swaps in place)', () => {
    const a = adoptSlot(empty, 1000);
    expect(a).toEqual({ src: 1000, v: 1000, n: 0, tick: false });
    const b = tickSlot(a);
    expect(b).toEqual({ src: 1000, v: 1001, n: 1, tick: true });
    const c = adoptSlot(b, 1013);
    expect(c).toEqual({ src: 1013, v: 1013, n: 0, tick: false });
  });

  it('the printed slot never runs backwards by a slot or two, and catches up with the chain', () => {
    let s = adoptSlot(empty, 1000);
    for (let i = 0; i < 12; i += 1) s = tickSlot(s);
    expect(s.v).toBe(1012);
    s = adoptSlot(s, 1011); // the interpolation ran one slot ahead of the chain
    expect(s.v).toBe(1012);
    s = tickSlot(s); // 1012: not ahead of what is printed yet
    expect(s.v).toBe(1012);
    s = tickSlot(s);
    expect(s.v).toBe(1013);
  });

  it('positive control: a large backwards jump IS adopted, and slot 0 is the absent state', () => {
    let s = adoptSlot(empty, 5000);
    s = adoptSlot(s, 1000);
    expect(s.v).toBe(1000);
    expect(adoptSlot(s, 0).v).toBeNull();
  });

  it('interpolation stops at 15 steps past the last poll', () => {
    let s = adoptSlot(empty, 1000);
    for (let i = 0; i < 40; i += 1) s = tickSlot(s);
    expect(s.v).toBe(1015);
  });
});

describe('GET /api/intro: the label is the mark\'s provenance (ERRATA 19:10)', () => {
  type Body = IntroData;
  const get = async (q = ''): Promise<Body> => {
    const { GET } = await import('@/app/api/intro/route');
    return (await GET(new Request(`http://localhost/api/intro${q}`))).json() as Promise<Body>;
  };
  const T0 = 1_780_000_000_000;
  let clock = T0;

  beforeEach(() => {
    vi.resetModules(); // a fresh route instance: no held read
    Object.assign(up, { mark: true, slot: true, price: 68.71, calls: 0 });
    clock = T0;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('FORCED FALLBACK: Phoenix down, RPC up, no live read yet → fallback, never cache', async () => {
    up.mark = false;
    const b = await get();
    expect(b.source).toBe('fallback');
    expect(b.slot).toBe(477_000_123); // the slot is still a real chain read
    expect(b.solMark).toBe(142.31); // the contract's column; every consumer prints it as a dash
  });

  it('Phoenix down AFTER a live read → cache carrying that live read, never 142.31', async () => {
    expect((await get()).source).toBe('live');
    up.mark = false;
    clock += 60_000;
    const b = await get();
    expect(b.source).toBe('cache');
    expect(b.solMark).toBe(68.71);
  });

  it('the held read expires after 5 minutes → fallback', async () => {
    await get();
    up.mark = false;
    clock += 5 * 60_000 + 1;
    const b = await get();
    expect(b.source).toBe('fallback');
  });

  it('RPC down, Phoenix up → live, with the slot the mark was observed at', async () => {
    up.slot = false;
    const b = await get();
    expect(b.source).toBe('live');
    expect(b.solMark).toBe(68.71);
    expect(b.slot).toBe(477_000_000);
  });

  it('both down → fallback with slot 0', async () => {
    up.mark = false;
    up.slot = false;
    const b = await get();
    expect(b.source).toBe('fallback');
    expect(b.slot).toBe(0);
  });

  it('?shot=1 issues no upstream call and answers fallback', async () => {
    const b = await get('?shot=1');
    expect(b.source).toBe('fallback');
    expect(up.calls).toBe(0);
  });

  it('positive control: both up → live with the price read', async () => {
    const b = await get();
    expect(b).toMatchObject({ source: 'live', solMark: 68.71, slot: 477_000_123 });
    expect(up.calls).toBe(2);
  });
});
