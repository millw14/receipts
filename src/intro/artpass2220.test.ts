/**
 * src/intro/artpass2220.test.ts — introO on the art pass of 2026-12-04 22:20 ("Intro DOM, for the
 * round after introN") and ERRATA 2026-12-05 01:10 (the focus pill, the B5 band). What a pure
 * function or a source read can pin; the renders and the sweeps carry the rest (the nav gutter,
 * the band switches against the picture, the K7 column, the hand-off's rAF log).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChapterId } from '@/stage/types';
import { CANDLE_31_T } from '@/stage/timeline/chapters';
import { CUT_OPEN_P, createLadder, vOfT } from '@/stage/timeline/ladder';
import { EXAMPLE_SOURCE, LIVE_SOURCE } from '@/stage/kit/example';
import {
  AERIAL_WINDOW, B1_WINDOW, B2_WINDOW, B3_WINDOW, B4_RESULT_DESKTOP, B4_RESULT_MOBILE_V, B4_WINDOW, B5_WINDOW,
  BAND_FREEZE_FROM, BAND_SWITCH_P, SPIKE_YIELD_P, bandWindow, spikeBandOpen, spikeBandYield,
} from './bandSchedule';
import { EXAMPLE_MARK, exampleValues, lineValue } from './fx/introCopy';
import { SPIKE_BEATS, SPIKE_IN } from './SpikeCard';
import { HANDOFF_LABEL_CLEAR_S, HANDOFF_STAMP_S, HANDOFF_T } from './Handoff';
import { NAV_INSET_ATTR, holdNavInset } from './NavCard';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
const MOBILE = createLadder('mobile');
const DESKTOP = createLadder('desktop');
const chapter = (ld: ReturnType<typeof createLadder>, id: ChapterId) => {
  const c = ld.chapters.find((x) => x.id === id);
  if (!c) throw new Error(`no chapter ${id}`);
  return c;
};

/** Every [open, close) V interval of a band, scanning the mobile ladder the way the band does:
 *  open only inside its trigger chapters, and there only where its window says so. */
function openSpans(trigger: ChapterId[], openAt: (ch: ChapterId, p: number) => boolean): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let from: number | null = null;
  for (let i = 0; i <= MOBILE.totalV * 1000; i += 1) {
    const s = MOBILE.at(i / 1000);
    const on = trigger.includes(s.chapter) && openAt(s.chapter, s.p);
    if (on && from === null) from = s.V;
    if (!on && from !== null) { spans.push([from, s.V]); from = null; }
  }
  if (from !== null) spans.push([from, MOBILE.totalV]);
  return spans;
}
const at60 = (id: ChapterId) => { const c = chapter(MOBILE, id); return c.v0 + BAND_SWITCH_P * (c.v1 - c.v0); };

describe('mobile bands never run ahead of the picture (art pass 22:20)', () => {
  it('opens each beat band at 60 % of its approach chapter and holds it to the next one', () => {
    const cases: Array<[ChapterId[], (ch: ChapterId, p: number) => boolean, ChapterId, ChapterId | null]> = [
      [['1a', '1b', '2a'], B1_WINDOW, '1a', '2a'],
      [['2a', '2b', '3a'], B2_WINDOW, '2a', '3a'],
      [['3a', '3b', '4c'], B3_WINDOW, '3a', '4c'],
      [['4c', '4b', '5c'], B4_WINDOW, '4c', '5c'],
      [['5c', '5b'], B5_WINDOW, '5c', null],
    ];
    for (const [trigger, win, approach, next] of cases) {
      const spans = openSpans(trigger, win);
      expect(spans).toHaveLength(1);
      expect(spans[0][0]).toBeCloseTo(at60(approach), 2);
      expect(spans[0][1]).toBeCloseTo(next ? at60(next) : chapter(MOBILE, '6').v0, 2);
    }
  });
  it('hands each band to the next at the same V: no blank lower band between beats', () => {
    const b1 = openSpans(['1a', '1b', '2a'], B1_WINDOW)[0];
    const b2 = openSpans(['2a', '2b', '3a'], B2_WINDOW)[0];
    const b4 = openSpans(['4c', '4b', '5c'], B4_WINDOW)[0];
    const b5 = openSpans(['5c', '5b'], B5_WINDOW)[0];
    expect(b2[0]).toBeCloseTo(b1[1], 3);
    expect(b5[0]).toBeCloseTo(b4[1], 3);
  });
  it('holds the aerial band from 6h to the spike band\'s switch at 7c p 0.6', () => {
    const aerial = openSpans(['6h', '7c'], AERIAL_WINDOW);
    const spike = openSpans(['7c', '7b'], spikeBandOpen);
    expect(aerial).toHaveLength(1);
    expect(aerial[0][0]).toBeCloseTo(chapter(MOBILE, '6h').v0, 3);
    expect(aerial[0][1]).toBeCloseTo(at60('7c'), 2);
    expect(spike[0][0]).toBeCloseTo(aerial[0][1], 3);
  });
  it('closes the spike band\'s pre-show inside 7c, before 7b starts (introO r6); its one return is after the manifesto (ERRATA 2026-12-05 09:15)', () => {
    const spike = openSpans(['7c', '7b'], spikeBandOpen);
    expect(spike).toHaveLength(2);
    const c7 = chapter(MOBILE, '7c');
    const c = chapter(MOBILE, '7b');
    expect(spike[0][1]).toBeCloseTo(c7.v0 + SPIKE_YIELD_P * (c7.v1 - c7.v0), 2);
    expect(spike[0][1]).toBeLessThan(c.v0);
    // the 0.4 s yield fits in what is left of 7c at the sweep rate the checker used (0.01 V / ~87 ms)
    expect(read('intro', 'MobileBand.tsx')).toContain('export const MOBILE_BAND_YIELD_S = 0.4;');
    expect((1 - SPIKE_YIELD_P) * (c7.v1 - c7.v0)).toBeGreaterThan((0.4 / 0.087) * 0.01);
    // nothing opens in 7b while the manifesto prints, hangs or drops
    for (const p of [0, 0.05, 0.1, 0.2, 0.5, 0.75, 0.765]) expect(spikeBandOpen('7b', p)).toBe(false);
    for (const p of [0.77, 0.8, 0.97, 1]) expect(spikeBandOpen('7b', p)).toBe(true);
    expect(spike[1][0]).toBeGreaterThan(c.v0 + 0.76 * (c.v1 - c.v0));
    expect(spike[1][1]).toBeCloseTo(MOBILE.totalV, 3);
    expect(spikeBandYield('7c')).toBe(true);
    expect(spikeBandYield('7b')).toBe(false);
    expect(BAND_FREEZE_FROM).toBe('7b');
  });
  it('snaps a band shut when it closes at or past 7b (a jump from 5b leaves nothing under the manifesto)', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('const late = chapterIndex(s.chapter) >= snapAt;');
    expect(band).toContain('.mb[data-snap][data-open="0"]');
  });
  it('reads the window rule the same way for any pair', () => {
    const w = bandWindow('2a', '3a');
    expect(w('2a', 0.59)).toBe(false);
    expect(w('2a', 0.6)).toBe(true);
    expect(w('2b', 0)).toBe(true);
    expect(w('3a', 0.59)).toBe(true);
    expect(w('3a', 0.6)).toBe(false);
  });
});

describe('the result waits for candle 31 (art pass 22:20)', () => {
  it('releases the mobile result band at T 31.3 on the mobile ladder', () => {
    expect(B4_RESULT_MOBILE_V).toBeCloseTo(vOfT(MOBILE, CANDLE_31_T), 9);
    expect(B4_RESULT_MOBILE_V).toBeCloseTo(9.3857, 3);
    const c = chapter(MOBILE, '4b');
    expect(B4_RESULT_MOBILE_V).toBeGreaterThan(c.v0);
    expect(B4_RESULT_MOBILE_V).toBeLessThan(c.v1);
  });
  it('types the desktop RESULT from T 31.3 (V 10.4333), and the note after it', () => {
    const c = chapter(DESKTOP, '4b');
    const v0 = c.v0 + B4_RESULT_DESKTOP.typeP[0] * (c.v1 - c.v0);
    expect(v0).toBeCloseTo(vOfT(DESKTOP, CANDLE_31_T), 9);
    expect(v0).toBeCloseTo(10.4333, 3);
    expect(B4_RESULT_DESKTOP.line).toBe(1);
    expect(B4_RESULT_DESKTOP.writeP[0]).toBeGreaterThanOrEqual(B4_RESULT_DESKTOP.typeP[1]);
    expect(B4_RESULT_DESKTOP.writeP[1]).toBeLessThan(1);
  });
  it('wires the held row on the desktop card and the held band on the phone', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    expect(ix).toContain('result={B4_RESULT_DESKTOP}');
    expect(ix).toContain('resultAt={B4_RESULT_MOBILE_V}');
    expect(read('intro', 'BeatCard.tsx')).toContain("'.r-bc-row[data-held] .r-bc-val'");
    expect(read('intro', 'MobileBand.tsx')).toContain(".mb[data-pend] .mb-rcpt[data-held] .mb-rcpt-v { clip-path: inset(-2px 100% -2px 0);");
  });
  it('types the composer over 1b on the desktop composer\'s own schedule, scrubbed', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('composerSchedule(COMPOSER_TIMING');
    expect(read('intro', 'IntroExperience.tsx')).toContain('typeIn="1b"');
  });
});

describe('beat 3 names its source honestly (ERRATA 18:15, art pass 22:20)', () => {
  it('prints EXAMPLE MARK on the example and PHOENIX MARK on live values', () => {
    expect(EXAMPLE_MARK).toBe('EXAMPLE MARK');
    expect(lineValue('PHOENIX MARK', exampleValues(312447901, true))).toBe('EXAMPLE MARK');
    // ERRATA 2026-12-06 18:06 (intro10): the live branch prints the example's mark, so EXAMPLE MARK too.
    expect(lineValue('PHOENIX MARK', exampleValues(312447901, false))).toBe('EXAMPLE MARK');
    expect(lineValue('PHOENIX MARK', { src: EXAMPLE_SOURCE })).toBe('EXAMPLE MARK');
    expect(lineValue('PHOENIX MARK', { src: LIVE_SOURCE })).toBe('PHOENIX MARK');
    // nothing else in a value is touched
    expect(lineValue('{mark} · PHOENIX', { mark: '142.31', src: EXAMPLE_SOURCE })).toBe('142.31 · PHOENIX');
  });
  it('decides from the data the stage was booted with', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    expect(ix).toContain('const onExample = isExampleData(stageData);');
    expect(ix).toContain('exampleValues(slot, onExample)');
  });
});

describe('the K7 column keeps the proof card through V 17.0 (art pass 22:20)', () => {
  it('deals the sheet in on 7c\'s reopen and has it printed as 7c ends', () => {
    expect(SPIKE_IN.gate0).toBe(CUT_OPEN_P);
    expect(SPIKE_IN.in0).toBe(CUT_OPEN_P);
    expect(SPIKE_IN.in1).toBeLessThan(1);
    expect(SPIKE_IN.ink0).toBeGreaterThan(SPIKE_IN.in0);
    expect(SPIKE_IN.ink1).toBe(1);
    expect(SPIKE_BEATS.write0).toBeGreaterThan(0);
  });
  it('has no tear: nothing on the 7b track takes the sheet away', () => {
    const src = read('intro', 'SpikeCard.tsx');
    expect(src).toContain("useChapterTrack<HTMLDivElement>('7c', FULL_RANGE, buildIn)");
    expect(src).toContain("useChapterTrack<HTMLDivElement>('7b', FULL_RANGE, buildHold)");
    expect(src).not.toMatch(/yPercent: -118/);
    expect(src).not.toContain('NOTE_ERASED');
    expect(src).toContain('clip-path: inset(-100vh calc(100% - var(--r-win-l, 100%)) -100vh -100vw)');
  });
  it('is fed in after a jump that skips 7c (parked by chapter order, not only on leaving)', () => {
    const src = read('intro', 'SpikeCard.tsx');
    expect(src).not.toMatch(/useIntroTrack</);
    expect(src).not.toMatch(/import \{[^}]*useIntroTrack/);
    const m = read('intro', 'Marginalia.tsx');
    expect(m).toMatch(/if \(d < 0\) tl\.progress\(0\);\s*else if \(d > 0\) tl\.progress\(1\);/);
  });
});

describe('the hand-off (art pass 22:20)', () => {
  it('clears the pressed CTA\'s label ~80 ms before the OPENING stamp lands', () => {
    const land = HANDOFF_T.close + HANDOFF_STAMP_S;
    expect(land).toBeCloseTo(0.3, 9);
    expect(land - HANDOFF_LABEL_CLEAR_S).toBeCloseTo(0.08, 9);
    const src = read('intro', 'Handoff.tsx');
    expect(src).toContain("from.querySelectorAll<HTMLElement>('.btn-label')");
    // Printed over the slam's old window (ERRATA 2026-12-06 21:36), not slammed.
    expect(src).toContain('printMarkIn(tl, stamp, T.close, HANDOFF_STAMP_S);');
    expect(src).not.toMatch(/easeOf\('slam'\)/);
  });
  it('keeps the flow seated (no drop uncovering the stale window) and never reverts a ply under its stub', () => {
    const src = read('intro', 'Handoff.tsx');
    // introO polish: the drop uncovered the last WebGL frame for 100–200 ms (checker, r6).
    expect(src).not.toMatch(/dropFlow/);
    expect(src).not.toMatch(/tl\.to\([^)]*flow/);
    expect(read('intro', 'IntroExperience.tsx')).toContain('for (const t of ScrollTrigger.getAll()) t.kill(false);');
  });
});

describe('the nav gutter never carries text (art pass 22:20)', () => {
  it('declares the gutter line at the nav card\'s bottom + 4 px on both artboards', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('--r-gutter-y: calc(24 * var(--r-u) + 64px + 4px);');
    expect(css).toContain('--r-gutter-y: 52px;');
  });
  it('cuts the fixed card layers at it, and the scrolling flow as it crosses it', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('animation-timeline: view(block var(--r-gutter-y) 0px);');
    // introO r6: a 40 px fade (the ruling's second option), its top edge on the gutter line
    expect(css).toContain('mask-size: 100% 40px, 100% 200%;');
    expect(css).toContain('animation-range: exit-crossing -80px exit-crossing 100%;');
    expect(css).toMatch(/@keyframes r-gcut \{\s*from \{ mask-position: 0 -80px, 0 -40px; \}\s*to \{ mask-position: 0 calc\(100% \+ 40px\), 0 calc\(-100% \+ 40px\); \}/);
    expect(read('intro', 'IntroExperience.tsx')).toContain('.r-intro :is(.r-bc, .r-spike, .r-mf, .r-hero-over, .r-rd-layer) { clip-path: inset(var(--r-gutter-y) 0 0 0); }');
    expect(read('intro', 'Plies.tsx')).toContain('r-ply-col r-gcut');
    expect(read('intro', 'IntroFooter.tsx')).toContain('r-foot-col r-gcut');
  });
});

describe('ERRATA 01:10 — the focus pill clears an open band during the dive', () => {
  it('publishes the open band\'s height for the pill to read', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    // r17: written on its one reader's host (each section's .r-doc-cta), not on <html>.
    expect(ix).toContain("for (const h of docCtas()) h.style.setProperty('--r-band-b', `${b}px`);");
    expect(ix).not.toContain("html.style.setProperty('--r-band-b'");
    expect(read('intro', 'MobileBand.tsx')).toContain('export function readOpenBandHeight(): number');
  });
});

describe('introO r6 polish (checker round 1)', () => {
  it('types the hand-off slit only where the slot line is on screen (not over the plies or the footer)', () => {
    const src = read('intro', 'Handoff.tsx');
    expect(src).toContain('shown = !flow || flow.getBoundingClientRect().top > y;');
    expect(src).toContain('onUpdate: () => { if (shown) slit.textContent = text.slice(0, Math.round(o.n)); },');
  });
  it('fades the hero print into the gutter line by how far it has scrolled, so the hero at rest is untouched', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('mask-image: linear-gradient(to bottom, transparent var(--r-gutter-y), #000 calc(var(--r-gutter-y) + var(--r-hf)));');
    expect(css).toContain("@property --r-hf { syntax: '<length>'; inherits: false; initial-value: 0px; }");
    expect(css).toMatch(/\.r-hero \{ animation: r-hero-fade linear both; animation-timeline: scroll\(root block\); animation-range: 0px 40px; \}/);
  });
  it('closes the footer column up on short phones so its title rests under the gutter fade', () => {
    const f = read('intro', 'IntroFooter.tsx');
    expect(f).toContain('@media (max-width: 1239.98px) and (max-height: 760px) {');
  });
  it('prints the slot on the reduced stills with the motion cards\' thin-space groups, the comma for a reader', () => {
    const doc = read('intro', 'fx', 'IntroDoc.tsx');
    expect(doc).toContain("v.replace(/(\\d),(?=\\d{3}(?!\\d))/g, '$1\\u2009')");
    expect(doc).toContain('<span className="r-sr">{v}</span>');
    const thin = '312,447,901'.replace(/(\d),(?=\d{3}(?!\d))/g, '$1 ');
    expect(thin).toBe('312 447 901');
    expect('———,———,———'.replace(/(\d),(?=\d{3}(?!\d))/g, '$1 ')).toBe('———,———,———');
  });
});

describe('introO r7 polish (checker round 2): keyboard focus never lands in the gutter fade', () => {
  it('keeps the root scroller\'s focus inset at the gutter line + the 40 px fade + the ring + air, on the intro page only', () => {
    const css = read('intro', 'intro.css');
    // ERRATA 2026-12-05 09:15 adds the foot's 8 px (errata0915.test.ts); the top inset is unchanged.
    expect(css).toContain('html[data-r-nav] { scroll-padding-top: calc(var(--r-gutter-y) + 52px); scroll-padding-bottom: 8px; }');
    // the fade it clears is the 40 px one pinned above
    expect(css).toContain('mask-size: 100% 40px, 100% 200%;');
    expect(NAV_INSET_ATTR).toBe('data-r-nav');
    expect(read('intro', 'NavCard.tsx')).toContain('useEffect(() => holdNavInset(), []);');
  });
  it('holds the inset while a nav card is mounted and drops it with the last one (counted, release idempotent)', () => {
    const attrs = new Set<string>();
    const html = { setAttribute: (k: string) => { attrs.add(k); }, removeAttribute: (k: string) => { attrs.delete(k); } };
    const g = globalThis as unknown as { document?: unknown };
    const prev = g.document;
    g.document = { documentElement: html };
    try {
      const a = holdNavInset();
      expect(attrs.has(NAV_INSET_ATTR)).toBe(true);
      const b = holdNavInset();
      a();
      a(); // a second release of the same hold changes nothing
      expect(attrs.has(NAV_INSET_ATTR)).toBe(true);
      b();
      expect(attrs.has(NAV_INSET_ATTR)).toBe(false);
    } finally {
      g.document = prev;
    }
  });
  it('stands a ply form settled while it holds keyboard focus, so the browser scrolls by the rect it keeps', () => {
    const src = read('intro', 'Plies.tsx');
    expect(src).toContain('.r-ply-form:has(:focus-visible) { transform: none !important; }');
    // pointer focus (a press on a feeding form) leaves the feed alone
    expect(src).not.toMatch(/\.r-ply-form:focus-within/);
  });
  it('gives the masked ply column room past its content box for a ring at its sides and foot, content box unchanged', () => {
    const src = read('intro', 'Plies.tsx');
    expect(src).toMatch(/\.r-ply-col \{\s*width: calc\(min\(var\(--r-content-w\), 100% - 32 \* var\(--p-u\)\) \+ 16px\);\s*margin: 0 auto -8px;\s*padding: 0 8px 8px;\s*\}/);
  });
});
