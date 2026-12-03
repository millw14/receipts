/**
 * src/stage/story.test.ts — owner `core`.
 * BUILD-PLAN §5 Wave 0 `core`, acceptance group 1, verbatim:
 *   storyFrom(142.31, …) gives tp 153.69, sl 136.62; candle 31 high/entry = 1.0804;
 *   every high for i < 31 ≤ 1.076; every low ≥ 0.968; ret 0.08; firstTouch 31.
 */
import { describe, expect, it } from 'vitest';
import { anchorPct, CANDLE_COUNT, mulberry32, STORY_SEED, storyFrom } from './story';

const MARK = 142.31;
/** BUILD-PLAN §1 rule 7's fixed clock. */
const NOW = Date.parse('2026-12-02T14:40:00Z');

describe('storyFrom — the acceptance numbers', () => {
  const s = storyFrom(MARK, NOW);

  it('prices the target at +8 % and the stop at −4 %, rounded to the cent', () => {
    expect(s.tp).toBe(153.69);
    expect(s.sl).toBe(136.62);
    expect(s.entry).toBe(MARK);
  });

  it('returns +8.00 % and first-touches at candle 31', () => {
    expect(s.ret).toBe(0.08);
    expect(s.firstTouch).toBe(31);
  });

  it("forces candle 31's high to 1.0804 × entry", () => {
    expect(s.candles[31].h / s.entry).toBeCloseTo(1.0804, 12);
    expect(s.h31).toBe(s.candles[31].h);
  });

  it('closes candle 31 exactly at the target, so the exit is the target', () => {
    expect(s.candles[31].c / s.entry).toBeCloseTo(1.08, 12);
  });

  it('clamps every high below candle 31 to ≤ 1.076 × entry', () => {
    for (const c of s.candles) {
      if (c.i < 31) expect(c.h / s.entry).toBeLessThanOrEqual(1.076 + 1e-12);
    }
  });

  it('never touches the stop: every low ≥ 0.968 × entry', () => {
    for (const c of s.candles) expect(c.l / s.entry).toBeGreaterThanOrEqual(0.968 - 1e-12);
  });
});

describe('storyFrom — shape and determinism', () => {
  it('builds forty candles, open-chained, with the body inside the wicks', () => {
    const s = storyFrom(MARK, NOW);
    expect(s.candles).toHaveLength(CANDLE_COUNT);
    for (let i = 0; i < CANDLE_COUNT; i += 1) {
      const c = s.candles[i];
      expect(c.i).toBe(i);
      expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c) - 1e-9);
      expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c) + 1e-9);
      if (i > 0) expect(c.o).toBeCloseTo(s.candles[i - 1].c, 12);
    }
    expect(s.candles[0].o).toBe(s.entry);
  });

  it('marks 32–39 post-exit and nothing at or before 31', () => {
    const s = storyFrom(MARK, NOW);
    expect(s.candles.filter((c) => c.post).map((c) => c.i)).toEqual([32, 33, 34, 35, 36, 37, 38, 39]);
  });

  it('labels candles (load time − 40 min + i min) in UTC', () => {
    const s = storyFrom(MARK, NOW);
    expect(s.candles[0].t).toBe('14:00');
    expect(s.candles[31].t).toBe('14:31');
    expect(s.t31).toBe('14:31');
    expect(s.candles[39].t).toBe('14:39');
  });

  it('is pure in (mark, nowMs, seed)', () => {
    const a = storyFrom(MARK, NOW);
    const b = storyFrom(MARK, NOW);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const other = storyFrom(MARK, NOW, 0x53504b45);
    expect(other.candles[5].c).not.toBe(a.candles[5].c);
    // The forced values survive any seed.
    expect(other.candles[31].h / other.entry).toBeCloseTo(1.0804, 12);
  });

  it('scales with the live mark', () => {
    const s = storyFrom(200, NOW);
    expect(s.tp).toBe(216);
    expect(s.sl).toBe(192);
    expect(s.candles[31].h / 200).toBeCloseTo(1.0804, 12);
  });
});

describe('the anchor curve and the PRNG', () => {
  it('passes through DESIGN §4.8’s seven control points', () => {
    expect(anchorPct(0)).toBe(0);
    expect(anchorPct(9)).toBeCloseTo(-2.4, 12);
    expect(anchorPct(18)).toBeCloseTo(2.0, 12);
    expect(anchorPct(24)).toBeCloseTo(4.6, 12);
    expect(anchorPct(28)).toBeCloseTo(6.1, 12);
    expect(anchorPct(31)).toBeCloseTo(7.4, 12);
    expect(anchorPct(39)).toBeCloseTo(6.0, 12);
  });

  it('interpolates linearly between them and holds past the ends', () => {
    expect(anchorPct(13.5)).toBeCloseTo((-2.4 + 2.0) / 2, 12);
    expect(anchorPct(-5)).toBe(0);
    expect(anchorPct(99)).toBeCloseTo(6.0, 12);
  });

  it('mulberry32 is deterministic and in [0, 1)', () => {
    const a = mulberry32(STORY_SEED);
    const b = mulberry32(STORY_SEED);
    for (let i = 0; i < 64; i += 1) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
