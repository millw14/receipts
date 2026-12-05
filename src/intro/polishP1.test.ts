/**
 * src/intro/polishP1.test.ts — introP polish 1 on the ERRATA 2026-12-05 09:15 round (introPc's
 * must-fix and POLISH items): the parts a pure function or a source read can pin. The renders
 * carry the rest (kback.mjs: nav rows and Shift+Tab back out of the plies at 390 and 360; the
 * band's inert edge against its CTA; the B3 note's rag at 1440 / 1920 / 1366).
 *
 *   band close   a band leaving the late chapters (a jump out of 7b) is shut on that frame
 *   B3 rag       "— Phoenix, / on a live call." (the phrase after a dash-led comma never parts)
 *   Shift+Tab    a story stop focused from past the ladder's end jumps back to its chapter
 *   flow edge    the flow's leading edge carries the bands' serration on phones
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChapterId } from '@/stage/types';
import { createLadder } from '@/stage/timeline/ladder';
import { B1_WINDOW, BAND_FREEZE_FROM, bandFrame, spikeBandOpen } from './bandSchedule';
import { chapterIndex, keepFrom, wordsOf } from './Marginalia';
import { FLOW_TEETH_PX } from './MobileBand';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
const MOBILE = createLadder('mobile');
const span = (id: ChapterId) => {
  const c = MOBILE.chapters.find((x) => x.id === id);
  if (!c) throw new Error(`no chapter ${id}`);
  return c;
};
const late = (ch: ChapterId) => chapterIndex(ch) >= chapterIndex(BAND_FREEZE_FROM);

/**
 * useBandToggle's frame loop, minus the DOM: per Director frame, the band's open state and whether
 * `data-snap` is set on that frame (a close under data-snap is shut on the frame).
 */
function run(cfg: Parameters<typeof bandFrame>[0], frames: ReadonlyArray<readonly [ChapterId, number]>) {
  let open = false;
  let wasLate = false;
  return frames.map(([ch, p]) => {
    const l = late(ch);
    const step = bandFrame(cfg, { open, late: wasLate }, ch, p, l);
    const closed = open && !step.open;
    wasLate = l;
    open = step.open;
    return { ch, p, open: step.open, snap: step.snap, closed };
  });
}

describe('polish 1 — a band leaving 7b by a jump is shut on the frame (introPc must-fix)', () => {
  const SPIKE = { chapters: new Set<string>(['7c', '7b']), openAt: spikeBandOpen };
  it('the spike band is open at the ladder\'s end, where the plies start', () => {
    expect(spikeBandOpen('7b', 1)).toBe(true);
    expect(MOBILE.at(MOBILE.totalV).chapter).toBe('7b');
  });
  for (const to of ['1b', '6', '5b'] as const) {
    it(`from 7b p 1 to ${to} (a nav row or a Shift+Tab): shut on the landing frame, no feed-down`, () => {
      const f = run(SPIKE, [['7b', 1], ['7b', 1], [to, 0.5], [to, 0.5], [to, 0.52]]);
      expect(f[1]).toMatchObject({ open: true, snap: true });
      // the landing frame: the close and the snap together
      expect(f[2]).toMatchObject({ ch: to, open: false, snap: true, closed: true });
      // the next frame lets the snap go (the band is already down; nothing left to animate)
      expect(f[3]).toMatchObject({ open: false, snap: false, closed: false });
      expect(f[4]).toMatchObject({ open: false, snap: false });
    });
  }
  it('the same from the plies through the ladder (V past the end → ① and ⑤ by V)', () => {
    const frames = [MOBILE.totalV + 0.85, MOBILE.totalV + 0.85, span('1b').v0 + 0.05, span('6').v0 + 0.1]
      .map((V) => { const s = MOBILE.at(V); return [s.chapter, s.p] as const; });
    const f = run(SPIKE, frames.slice(0, 3));
    expect(f[2]).toMatchObject({ ch: '1b', open: false, snap: true });
    const g = run(SPIKE, [frames[0], frames[1], frames[3]]);
    expect(g[2]).toMatchObject({ ch: '6', open: false, snap: true });
  });
  it('a band that stays open across the jump (7b → 7c\'s pre-show) does not snap', () => {
    const f = run(SPIKE, [['7b', 0.9], ['7c', 0.7]]);
    expect(f[1]).toMatchObject({ open: true, snap: false });
  });
  it('inside 7b the close below the return is shut on the frame, as before', () => {
    const f = run(SPIKE, [['7b', 0.8], ['7b', 0.76]]);
    expect(f[1]).toMatchObject({ open: false, snap: true, closed: true });
  });
  it('before 7b nothing changes: a band leaving its window feeds down (no snap)', () => {
    const B1 = { chapters: new Set<string>(['1a', '1b', '2a']), openAt: B1_WINDOW };
    const f = run(B1, [['1b', 0.5], ['2a', 0.7]]);
    expect(f[1]).toMatchObject({ open: false, snap: false, closed: true });
    const g = run(B1, [['1b', 0.5], ['5b', 0.5]]);
    expect(g[1]).toMatchObject({ open: false, snap: false, closed: true });
  });
  it('MobileBand drives the frame through bandFrame', () => {
    const src = read('intro', 'MobileBand.tsx');
    expect(src).toContain('const step = bandFrame(cfg, { open: isOpen, late: wasLate }, s.chapter, s.p, late);');
    expect(src).toContain("if (step.snap !== snapped) { snapped = step.snap; el.toggleAttribute('data-snap', step.snap); }");
    expect(src).toContain('const want = step.open;');
  });
});

describe('polish 1 — the B3 note\'s rag (introPc POLISH)', () => {
  const tail = (t: string) => { const w = wordsOf(t); return w.slice(keepFrom(w)).map((x) => x.s).join(' '); };
  it('example: the answer breaks at its comma, "on a live call." whole', () => {
    expect(tail('says who? — Phoenix, on a live call.')).toBe('on a live call.');
  });
  it('live: the dash-led pair may part ("— oh. / Phoenix.", the joke\'s beat)', () => {
    expect(tail('says who? — oh. Phoenix.')).toBe('Phoenix.');
  });
  it('every other note keeps its last two words', () => {
    expect(tail('anyone can *say* that.')).toBe('say that.');
    expect(tail('well, fine. it hit.')).toBe('it hit.');
    expect(tail('not you.')).toBe('not you.');
    expect(tail('one')).toBe('one');
    // a dash-led comma too far back hands nothing on: only the last two keep
    expect(tail('— so, one two three four five.')).toBe('four five.');
  });
});

describe('polish 1 — Shift+Tab out of the plies lands its stop in its chapter (introPc POLISH)', () => {
  it('jumps when the reader is past the chapter\'s span, though the Director still reads it', () => {
    const src = read('intro', 'IntroExperience.tsx');
    expect(src).toContain('if (getDirector().state.chapter === ch && (!span || V <= span.v1 + 0.005)) return;');
    expect(src).toContain('withControls((c) => c.jump(Math.round(ladder.vOf(ch, 0.5) * start.rvh.px())));');
  });
});

describe('polish 1 — the flow\'s leading edge on phones (introPc POLISH)', () => {
  it('carries the bands\' serration above its box, under 1240 px only', () => {
    const src = read('intro', 'IntroExperience.tsx');
    const i = src.indexOf('@media (max-width: 1239.98px) {\n  .r-intro-flow::before, .r-intro-flow::after {');
    expect(i).toBeGreaterThan(-1);
    expect(src).toContain(".r-intro-flow::before { bottom: 100%; background: var(--r-hair); }");
    expect(src).toContain('.r-intro-flow::after { bottom: calc(100% - 1px); background: var(--r-paper-lo); }');
    expect(src).toContain("const FLOW_TEETH = `url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M0 4.5L4 .5L8 4.5V5H0Z'/%3E%3C/svg%3E\")`;");
    expect(FLOW_TEETH_PX).toBe(4);
  });
});
