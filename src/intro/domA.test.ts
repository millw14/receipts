/**
 * domA: the paper window's geometry, the feed's state machine and the HUD's server render.
 * `.ts`, not `.tsx` — vitest includes `src/**\/*.test.ts` only — so elements are built with
 * `createElement`.
 */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { INTRO_FALLBACK, type IntroData } from '@/stage/types';
import { HudTape, type HudTapeCopy } from './HudTape';
import { FEED_PITCH_U, feedOffset, holeHeight, insetsFor, type WindowMetrics } from './paperWindow';
import { INITIAL_FEED, type IntroFeed, reduceFeed } from './useIntroData';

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
const liveFeed: IntroFeed = { data: LIVE, phase: 'live', okAt: 1, failures: 0, polls: 1 };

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

  it('every cell state is its HOLE_CELLS count × the cell, at 1440 × 900', () => {
    const m = at(1440, 900);
    for (const s of ['hero', 'nav', 'textL', 'textR'] as const) {
      const c = HOLE_CELLS[s];
      expect(insetsFor(s, m)).toEqual({
        top: (c.top ?? 0) * 12, right: c.right * 12, bottom: (c.bottom ?? 0) * 12, left: c.left * 12,
      });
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
