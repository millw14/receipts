/**
 * src/intro/errata0915.test.ts — the introP round on ERRATA 2026-12-05 09:15: the parts a constant,
 * a pure function or a source read can pin. The renders carry the rest (band.mjs / fz.py at 390 and
 * 360, the B3 note boxes at seven widths, the Tab walks, the reduced gap sweep, the hand-off rAF log).
 *
 *   spike band   one return in 7b, after the manifesto's screen span, read from the ladder
 *   B3 note      the example wording while SOURCE reads EXAMPLE MARK or the band is captioned
 *   FAQ ring     8 px of scroll padding at the foot, on the nav's own attribute
 *   reduced      the stills path's mobile hole follows its live card (`rest`)
 *   hand-off     no hover tape once html[data-r-ho] is set
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChapterId } from '@/stage/types';
import { createLadder } from '@/stage/timeline/ladder';
import { EXAMPLE_SOURCE, LIVE_SOURCE } from '@/stage/kit/example';
import { B1, B2, B3, B4, B5 } from './copy';
import { BAND_FREEZE_FROM, SPIKE_RETURN_P, spikeBandOpen, spikeBandYield } from './bandSchedule';
import { MANIFESTO_SCREEN_P } from './ManifestoTape';
import { EXAMPLE_MARK, beatProps, exampleValues, noteOf } from './fx/introCopy';
import { MOBILE_BAND_DEFAULT, MOBILE_TOP_PX, insetsFor, type WindowMetrics } from './paperWindow';
import { STILLS_CARD_SEL, stillsRestInset } from './stillsBand';
import { wordsOf } from './Marginalia';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
const MOBILE = createLadder('mobile');
const ch = (id: ChapterId) => {
  const c = MOBILE.chapters.find((x) => x.id === id);
  if (!c) throw new Error(`no chapter ${id}`);
  return c;
};

describe('ERRATA 09:15 — the spike band returns once after the manifesto (option (a))', () => {
  it('returns at the tape\'s screen-span end, a p of 7b', () => {
    expect(SPIKE_RETURN_P).toBe(MANIFESTO_SCREEN_P[1]);
    expect(SPIKE_RETURN_P).toBeCloseTo(0.77, 10);
    expect(BAND_FREEZE_FROM).toBe('7b');
  });
  it('has exactly one rising edge and no falling edge inside 7b, sampled at 0.005 V', () => {
    const c = ch('7b');
    let prev = spikeBandOpen('7b', 0);
    let rises = 0;
    let falls = 0;
    let firstOpenV: number | null = null;
    for (let V = c.v0; V <= c.v1 + 1e-9; V += 0.005) {
      const s = MOBILE.at(V);
      if (s.chapter !== '7b') continue;
      const on = spikeBandOpen('7b', s.p);
      if (on && !prev) { rises += 1; firstOpenV ??= V; }
      if (!on && prev) falls += 1;
      prev = on;
    }
    expect(rises).toBe(1);
    expect(falls).toBe(0);
    // the rise is within one 0.005 V step of the chapter's own p 0.77
    expect(firstOpenV).not.toBeNull();
    expect(Math.abs((firstOpenV as number) - (c.v0 + SPIKE_RETURN_P * (c.v1 - c.v0)))).toBeLessThan(0.0051);
    // and stays open to the ladder's end, where the flow takes over
    expect(spikeBandOpen('7b', 1)).toBe(true);
    expect(c.v1).toBeCloseTo(MOBILE.totalV, 6);
  });
  it('keeps the 7c pre-show and its yield', () => {
    expect(spikeBandOpen('7c', 0.59)).toBe(false);
    expect(spikeBandOpen('7c', 0.6)).toBe(true);
    expect(spikeBandOpen('7c', 0.86)).toBe(false);
    expect(spikeBandYield('7c')).toBe(true);
    expect(spikeBandYield('7b')).toBe(false);
  });
  it('takes a band out of the Tab order while the flow is on screen (the spike band now stays open under it)', () => {
    const src = read('intro', 'MobileBand.tsx');
    expect(src).toContain("const settleInert = () => el.toggleAttribute('inert', !isOpen || covered);");
    expect(src).toContain("const flow = document.querySelector('[data-r-flow]');");
    // inert once the flow's top passes the CTA's foot (the root's foot pulled up by the CTA's
    // inset), not as soon as the flow enters the viewport (introPc: 60 px of a visible, dead CTA)
    expect(src).toContain('}, { rootMargin: `0px 0px ${-b}px 0px` });');
    expect(src).toContain('io.observe(flow);');
    expect(src).toContain('return () => { off(); unfit(); ro?.disconnect(); io?.disconnect(); close(); };');
  });
  it('mounts the spike band frozen from 7b, so the return is printed, not typed', () => {
    const src = read('intro', 'IntroExperience.tsx');
    expect(src).toContain('<MobileBand trigger={[\'7c\', \'7b\']} openAt={spikeBandOpen} yieldAt={spikeBandYield} freezeFrom="7b" beat={SPIKE_BAND} />');
  });
});

describe('ERRATA 09:15 — B3 Auditor note, example and live', () => {
  const EX = 'says who? — Phoenix, on a live call.';
  const LIVE = 'says who? — oh. Phoenix.';
  it('authors both wordings verbatim, the em dash U+2014', () => {
    expect(B3.marginalia.text).toBe(LIVE);
    expect(B3.marginalia.example).toBe(EX);
    expect([...EX].filter((c) => c === '—')).toHaveLength(1);
    for (const b of [B1, B2, B4, B5]) expect(b.marginalia.example).toBeUndefined();
  });
  it('noteOf picks the example wording only in the example state; same anchor', () => {
    expect(noteOf(B3, true)).toEqual({ text: EX, anchor: 'audHead' });
    expect(noteOf(B3, false)).toEqual({ text: LIVE, anchor: 'audHead' });
    for (const b of [B1, B2, B4, B5]) expect(noteOf(b, true).text).toBe(b.marginalia.text);
  });
  it('the desktop card pairs EXAMPLE MARK with the example note, PHOENIX MARK with the live one', () => {
    const ex = beatProps(B3, 'R', '3a', '3b', exampleValues(312447901, true), null);
    expect(ex.lines[1].value).toBe(EXAMPLE_MARK);
    expect(ex.marginalia?.text).toBe(EX);
    // ERRATA 2026-12-06 18:06 (intro10, r17): exampleValues' live branch still prints the example's
    // mark, so it keeps the EXAMPLE label and note; only a live source prints PHOENIX MARK.
    const exLive = beatProps(B3, 'R', '3a', '3b', exampleValues(312447901, false), null);
    expect(exLive.lines[1].value).toBe(EXAMPLE_MARK);
    expect(exLive.marginalia?.text).toBe(EX);
    expect(exampleValues(1, false).src).toBe(EXAMPLE_SOURCE);
    const live = beatProps(B3, 'R', '3a', '3b', { ...exampleValues(312447901, false), src: LIVE_SOURCE }, null);
    expect(live.lines[1].value).toBe('PHOENIX MARK');
    expect(live.marginalia?.text).toBe(LIVE);
  });
  it('a captioned band reads the example note (it has no SOURCE row)', () => {
    const src = read('intro', 'IntroExperience.tsx');
    expect(src).toContain('const note = noteOf(b, caption !== undefined || v.src === EXAMPLE_SOURCE);');
    expect(read('app', '(dev)', 'dev', '_views', 'domB.tsx')).toContain('return beatProps(b, side, chapterIn, chapterHold, src === EXAMPLE_SOURCE ? VALUES : LIVE_VALUES,');
  });
  it('opens the answer with its dash (no dash alone on a line, no dash-led pair kept past the column)', () => {
    expect(wordsOf(EX).map((w) => w.s)).toEqual(['says', 'who?', '\u2014\u00a0Phoenix,', 'on', 'a', 'live', 'call.']);
    expect(wordsOf(LIVE).map((w) => w.s)).toEqual(['says', 'who?', '\u2014\u00a0oh.', 'Phoenix.']);
    expect(wordsOf('a \u2014').map((w) => w.s)).toEqual(['a', '\u2014']);
    const src = read('intro', 'Marginalia.tsx');
    expect(src).toContain('const k = keepFrom(shapes);');
    // the space after the arrow's first word is outside its no-wrap span (a break may follow it)
    expect(src).toContain("<span className=\"r-mg-keep\">{aim}{word(shapes[0], 0, false)}</span>{' '}");
    expect(wordsOf('anyone can *say* that.').map((w) => [w.s, w.em])).toEqual([
      ['anyone', false], ['can', false], ['say', true], ['that.', false],
    ]);
  });
});

describe('ERRATA 09:15 — FAQ focus ring at the viewport foot', () => {
  it('pads the root scroller\'s foot by 8 px while the nav card holds its inset', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('html[data-r-nav] { scroll-padding-top: calc(var(--r-gutter-y) + 52px); scroll-padding-bottom: 8px; }');
  });
});

describe('ERRATA 09:15 — reduced phones: the stills window follows its card', () => {
  const m = (h: number, rest: number | null, band: number | null = null): WindowMetrics => ({
    w: 390, h, u: 390 / 1920, cell: 390 / 120, mcell: 16, band, rest,
  });
  it('puts the mobile hole\'s foot on the card; the band, when one reports, still wins', () => {
    expect(insetsFor('mobile', m(844, null)).bottom).toBeCloseTo(844 * MOBILE_BAND_DEFAULT, 6);
    expect(insetsFor('mobile', m(844, 280)).bottom).toBe(280);
    expect(insetsFor('mobile', m(844, 280, 0)).bottom).toBe(0);
    expect(insetsFor('mobile', m(844, 280, 300)).bottom).toBe(300);
    // a card taller than the paper shuts the hole, never inverts it
    const tall = insetsFor('mobile', m(640, 620));
    expect(tall.top).toBe(MOBILE_TOP_PX);
    expect(tall.bottom).toBe(640 - MOBILE_TOP_PX);
    // the hero keeps its own state
    expect(insetsFor('mobileHero', m(844, 280)).bottom).toBe(insetsFor('mobileHero', m(844, null)).bottom);
  });
  it('reads the live, unyielded card\'s top as a bottom inset', () => {
    const scope = (top: number | null, height = 300) => ({
      querySelector: (sel: string) => {
        expect(sel).toBe(STILLS_CARD_SEL);
        return top === null ? null : { getBoundingClientRect: () => ({ top, height }) };
      },
    }) as unknown as ParentNode;
    expect(stillsRestInset(scope(500), 844)).toBe(344);
    expect(stillsRestInset(scope(null), 844)).toBeNull();
    expect(stillsRestInset(scope(500, 0), 844)).toBeNull();
    expect(stillsRestInset(scope(-20), 640)).toBe(640);
    expect(STILLS_CARD_SEL).toContain('[data-live]:not([data-yield])');
  });
  it('is wired on the stills path only', () => {
    const pw = read('intro', 'PaperWindow.tsx');
    expect(pw).toContain("closest<HTMLElement>('[data-r-stills-path]')");
    expect(read('intro', 'IntroExperience.tsx')).not.toContain('data-r-stills-path');
  });
});

describe('ERRATA 09:15 — the pressed CTA shows no hover tape once the hand-off starts', () => {
  it('hides every intro tape on the frame data-r-ho is set, with no toss', () => {
    const css = read('intro', 'intro.css');
    const i = css.indexOf('html[data-r-ho] :is(.r-intro, .r-handoff) .btn-tape {');
    expect(i).toBeGreaterThan(-1);
    const block = css.slice(i, css.indexOf('}', i));
    expect(block).toContain('opacity: 0 !important;');
    expect(block).toContain('visibility: hidden !important;');
    expect(block).toContain('transition: none !important;');
  });
});
