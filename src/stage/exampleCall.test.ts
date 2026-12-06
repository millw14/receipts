/**
 * src/stage/exampleCall.test.ts — the example call is real history, and it is ONE source.
 * ERRATA 2026-12-06 01:55 ("The example call next to a live mark"), scr/design/REPIN.md.
 *
 * This file and exampleCall.ts are the ONLY two places the example's numbers are written out:
 * re-pinning is a deliberate two-file change; everything else derives (and the guard at the end
 * fails on a hand-copied number anywhere else).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { entryInCandle, stampCandle } from '@/components/call/entryCheck';
import { returnPct, settle } from '@/lib/server/score';
import { EXAMPLE_ENTRY, EXAMPLE_PIN } from './exampleCall';
import { exampleStory } from './kit/example';
import { FIRST_TOUCH, STOP_PCT, TARGET_PCT, storyFromBars } from './story';
import { INTRO_SHOT } from './types';

const H = 3_600_000;
const MIN = 60_000;
const stampMs = Date.parse(EXAMPLE_PIN.stamp);
const bars = [EXAMPLE_PIN.stampCandle, ...EXAMPLE_PIN.bars].map((b) => ({ ...b }));

describe('REPIN: the pinned numbers (the final table)', () => {
  it('reads the stamp, the candle and the levels the table records', () => {
    expect(EXAMPLE_PIN.stamp).toBe('2026-11-23T13:54:17.000Z');
    expect(EXAMPLE_PIN.stampCandle).toEqual({ t: Date.parse('2026-11-23T13:54:00.000Z'), o: 72.34, h: 72.42, l: 72.32, c: 72.41 });
    expect(EXAMPLE_ENTRY).toBe(72.41);
    const s = exampleStory();
    expect([s.entry, s.tp, s.sl, s.t31, s.h31, s.ret]).toEqual([72.41, 78.2, 69.51, '14:26', 78.37, 0.08]);
    expect([s.candles[0].t, s.candles[39].t]).toEqual(['13:55', '14:34']);
    expect(EXAMPLE_PIN.slot).toBe(312_447_901); // the EXAMPLE-tagged stand-in (ERRATA 01:55 "Slots on one frame")
  });
  it('is what ?shot=1 pins', () => {
    expect(INTRO_SHOT.solMark).toBe(EXAMPLE_ENTRY);
    expect(INTRO_SHOT.at).toBe(EXAMPLE_PIN.stamp);
    expect(INTRO_SHOT.slot).toBe(EXAMPLE_PIN.slot);
  });
});

describe('REPIN: rerun the score with the app\'s own rules', () => {
  it('the entry is the stamp minute\'s one-minute close, inside that candle (entryCheck)', () => {
    expect(stampCandle(bars, stampMs)).toEqual(EXAMPLE_PIN.stampCandle);
    expect(EXAMPLE_ENTRY).toBe(EXAMPLE_PIN.stampCandle.c);
    expect(entryInCandle(EXAMPLE_ENTRY, EXAMPLE_PIN.stampCandle)).toBe(true);
  });
  it('settles TARGET at candle 31, +8.00 % printed, the stop never touched (score.ts settle)', () => {
    const s = exampleStory();
    const got = settle({ dir: 'long', entry: s.entry, tp: s.tp, sl: s.sl, startMs: stampMs, expiresMs: stampMs + EXAMPLE_PIN.horizonH * H }, bars, stampMs + 48 * H);
    expect(got.status).toBe('target');
    expect(got.exitPrice).toBe(s.tp);
    expect(got.exitAtMs).toBe(EXAMPLE_PIN.bars[FIRST_TOUCH].t);
    expect(got.returnPct).toBe(returnPct('long', s.entry, s.tp));
    expect(got.returnPct!.toFixed(2)).toBe((s.ret * 100).toFixed(2));
    expect(got.returnPct!.toFixed(2)).toBe(TARGET_PCT.toFixed(2));
    expect(Math.min(...EXAMPLE_PIN.bars.slice(0, FIRST_TOUCH + 1).map((b) => b.l))).toBeGreaterThan(s.sl);
    // the stamp candle itself is not scored (it opens before the receipt)
    expect(EXAMPLE_PIN.stampCandle.t).toBeLessThan(stampMs);
    expect(EXAMPLE_PIN.bars[0].t).toBe(EXAMPLE_PIN.stampCandle.t + MIN);
  });
  it('the levels keep their % distances (story.ts)', () => {
    const s = exampleStory();
    expect(s.tp).toBe(Math.round(EXAMPLE_ENTRY * (100 + TARGET_PCT)) / 100);
    expect(s.sl).toBe(Math.round(EXAMPLE_ENTRY * (100 + STOP_PCT)) / 100);
  });
});

describe('storyFromBars earns the contract\'s literals', () => {
  const real = EXAMPLE_PIN.bars;
  it('draws the real candles verbatim', () => {
    const s = storyFromBars(EXAMPLE_ENTRY, real);
    s.candles.forEach((c, i) => expect([c.o, c.h, c.l, c.c, c.post]).toEqual([real[i].o, real[i].h, real[i].l, real[i].c, i > FIRST_TOUCH]));
  });
  it('POSITIVE CONTROLS: refuses bars that would make the story a lie', () => {
    expect(() => storyFromBars(EXAMPLE_ENTRY, real.slice(1))).toThrow(/bars/);                           // 39 bars
    expect(() => storyFromBars(EXAMPLE_ENTRY, [...real.slice(1), { ...real[39], t: real[39].t + MIN }])).toThrow(); // shifted a minute: touch at 30
    expect(() => storyFromBars(EXAMPLE_ENTRY, real.map((b, i) => (i === 5 ? { ...b, l: 60 } : b)))).toThrow(/stop/);
    expect(() => storyFromBars(EXAMPLE_ENTRY, real.map((b, i) => (i === 31 ? { ...b, h: 78.1, c: 78.1 } : b)))).toThrow(/candle 31/);
    // the 13:53 neighbour (entry 72.34, its forty bars start at 13:54): first touch is its candle 32
    expect(() => storyFromBars(72.34, [EXAMPLE_PIN.stampCandle, ...real.slice(0, 39)])).toThrow(/candle 31/);
  });
});

describe('ONE SOURCE: no hand-copied example number outside exampleCall.ts (and this file)', () => {
  const root = path.resolve(__dirname, '../..');
  const s = exampleStory();
  const d = new Date(stampMs);
  // Every printed or scoring form of the example, derived (REPIN.md "Critic findings" F5): the 2-dp
  // prints, the unrounded levels the app's own seed path would store, the full stamp and its epoch,
  // the unrounded return, the first tick, and a Date.UTC spelling of the stamp day. The slot stand-in
  // is deliberately not a needle (F8: it stays where ERRATA 01:55 "Slots on one frame" put it).
  const needles = [
    s.entry.toFixed(2), s.tp.toFixed(2), String(s.tp), s.sl.toFixed(2), s.h31.toFixed(2),
    EXAMPLE_PIN.stamp.slice(0, 10), EXAMPLE_PIN.stamp.slice(11, 16), s.t31, String(EXAMPLE_PIN.stampCandle.t),
    EXAMPLE_PIN.stamp.slice(11, 19), String(stampMs), String(returnPct('long', s.entry, s.tp)),
    (s.entry * (1 + TARGET_PCT / 100)).toFixed(4), (s.entry * (1 + STOP_PCT / 100)).toFixed(4),
    s.candles[0].t, `Date.UTC(${d.getUTCFullYear()}, ${d.getUTCMonth()}, ${d.getUTCDate()}`,
  ];
  /** The needle as a token: not inside a longer number or clock, trailing zeros allowed (72.410, 78.200). */
  const token = (n: string) => new RegExp(`(?<![\\d.:-])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}0*(?![\\d:])`);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = path.join(dir, n);
      if (n === 'node_modules' || n.startsWith('.')) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|css|snap)$/.test(n) && !/\.test\.ts$/.test(n) && !p.endsWith(path.join('stage', 'exampleCall.ts'))) files.push(p);
    }
  };
  walk(path.join(root, 'src'));
  walk(path.join(root, 'scripts'));
  it('reads the needles it means to (derived, not typed)', () => {
    expect(needles).toEqual([
      '72.41', '78.20', '78.2', '69.51', '78.37', '2026-11-23', '13:54', '14:26', '1795442040000',
      '13:54:17', '1795442057000', '7.996133', '78.2028', '69.5136', '13:55', 'Date.UTC(2026, 10, 23',
    ]);
    expect(files.some((f) => f.endsWith('.snap'))).toBe(true);
  });
  it('finds every needle only in the source', () => {
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const n of needles) if (token(n).test(text)) hits.push(`${path.relative(root, f)}: ${n}`);
    }
    expect(hits).toEqual([]);
  });
  it('POSITIVE CONTROL: the guard sees a copy, in every form the critic listed', () => {
    const seen = (n: string, text: string) => token(n).test(text);
    expect(seen(needles[0], `const x = ${needles[0]};`)).toBe(true);
    expect(seen('72.41', 'fmtPrice gives 72.410')).toBe(true);                 // 3-dp form
    expect(seen('78.2', 'tp 78.200 stored')).toBe(true);
    expect(seen('13:54:17', 'stamped 2026-11-23 13:54:17 UTC')).toBe(true);
    expect(seen('Date.UTC(2026, 10, 23', 'Date.UTC(2026, 10, 23, 13, 54, 17)')).toBe(true);
    expect(seen('1795442057000', 'at: 1795442057000,')).toBe(true);
    // and not a longer number, a longer clock or a different day
    expect(seen('72.41', '72.4176')).toBe(false);
    expect(seen('72.41', '172.41')).toBe(false);
    expect(seen('13:54', '13:54:17')).toBe(false);
    expect(seen('Date.UTC(2026, 10, 23', 'Date.UTC(2026, 10, 2)')).toBe(false);
  });
});
