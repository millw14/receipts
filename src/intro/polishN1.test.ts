/**
 * src/intro/polishN1.test.ts — introN polish 1 on ERRATA 2026-12-04 19:45. What a pure function, a
 * render or a source read can pin; the renders carry the rest (the 7b tear scans at 1240–1920,
 * the 6h band at 390 × 844 and 360 × 640, the focus rings).
 *
 *   7b desktop   the leader heads give up dots, never the tails; a row breaks at its clause;
 *                each row is inset by what its own depth swings (swingReach)
 *   6h band      the aerial caption prints in a MobileBand below 1240; the card is desktop-only
 *   focus        the doc pill rides above the band; the mobile nav rings are inset
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AERIAL, MANIFESTO } from './copy';
import { DOC_CSS } from './fx/IntroDoc';
import { SWING_MARGIN_PX, TEAR, splitClause, splitLeader, swingReach } from './ManifestoTape';
import { MobileAerialBand } from './MobileBand';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
const unescape = (s: string) =>
  s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const LEADERS = MANIFESTO.filter((l) => /\.{4,}/.test(l));

describe('7b — leader rows: a narrower roll prints fewer dots', () => {
  it('splits every leader row into a head and a tail that join back verbatim', () => {
    expect(LEADERS).toHaveLength(5);
    for (const l of LEADERS) {
      const { head, tail } = splitLeader(l);
      expect(head + tail).toBe(l);
      expect(head).toMatch(/\.{4,}$/);
      expect(tail).toMatch(/^ (by|for) /);
    }
  });
  it('gives every head the same length, so the tails (and "by") start on one column', () => {
    const heads = new Set(LEADERS.map((l) => splitLeader(l).head.length));
    expect([...heads]).toEqual([21]);
    expect(Math.max(...LEADERS.map((l) => splitLeader(l).tail.length))).toBe(15); // " by the candles"
  });
  it('rounds the block DOWN to whole glyphs and clips only the head', () => {
    const mf = read('intro', 'ManifestoTape.tsx');
    expect(mf).toContain('round(down, 100% - var(--m-sw), 1ch)');
    expect(mf).toContain('@supports (width: round(down, 100%, 1ch))');
    expect(mf).toContain('.r-mf-lh { flex: 1 1 0; min-width: 0; overflow: hidden; }');
    expect(mf).toContain('.r-mf-lt { flex: none; width: calc(var(--m-tail-ch, 15) * 1ch); }');
  });
});

describe('7b — a wrapped row breaks at its clause', () => {
  it('binds the clause after the comma and keeps the row verbatim', () => {
    expect(splitClause("If you weren't, so will everyone else.")).toEqual({ head: "If you weren't,", clause: 'so will everyone else.' });
    expect(splitClause("RECEIPTS, OR IT DIDN'T HAPPEN.")).toEqual({ head: 'RECEIPTS,', clause: "OR IT DIDN'T HAPPEN." });
    expect(splitClause('Posts get deleted.')).toEqual({ head: 'Posts get deleted.', clause: null });
    for (const l of MANIFESTO) {
      const { head, clause } = splitClause(l);
      expect(clause === null ? head : `${head} ${clause}`).toBe(l);
    }
  });
  it('sets the clause nowrap, and loosens it where the measure is narrower than the clause', () => {
    const mf = read('intro', 'ManifestoTape.tsx');
    expect(mf).toContain('.r-mf-clause { white-space: nowrap; }');
    expect(mf).toContain('.r-mf-text[data-loose] .r-mf-clause { white-space: inherit; }');
  });
});

describe('7b — the swing, row by row (swingReach)', () => {
  const lin = (t: number) => t;
  // 1240 × 800, measured: slot line y 129.3, hole bottom 779.3, the printed tape 534 px.
  const G = { slotY: 129.3, holeB: 779.3, tapeH: 534 };
  const reach = (bottom: number, toss = lin) => swingReach(bottom, bottom - 10, G.slotY, G.holeB, G.tapeH, toss);

  it('is §4.12 mirrored: 5° over the first 0.12, then 9° and +120 %', () => {
    expect(TEAR).toEqual({ deg: [5, 9], knee: 0.12, dropShare: 1.2 });
    const mf = read('intro', 'ManifestoTape.tsx');
    expect(mf).toContain('{ rotation: -d0, duration: knee, ease: \'none\' }, B.hang1)');
    expect(mf).toContain('{ yPercent: TEAR.dropShare * 100, duration: tear - knee, ease: toss }, B.hang1 + knee)');
    expect(mf).toContain('{ rotation: -d1, duration: tear - knee, ease: toss }, B.hang1 + knee)');
  });
  it('is never more than the full 9° swing, and never less than the 5° knee for a row that is still inside', () => {
    for (const d of [40, 150, 300, 480]) {
      expect(reach(d)).toBeLessThanOrEqual(d * Math.sin((9 * Math.PI) / 180) + 1e-9);
      expect(reach(d)).toBeGreaterThanOrEqual(d * Math.sin((5 * Math.PI) / 180) - 1e-9);
    }
  });
  it('grows with depth', () => {
    let last = 0;
    for (let d = 20; d <= 520; d += 20) { const r = reach(d); expect(r).toBeGreaterThanOrEqual(last - 1e-9); last = r; }
  });
  it('stops counting once the row has left the hole', () => {
    // a line that starts below the hole's bottom edge is never inside: no reach
    expect(swingReach(700, 690, G.slotY, G.holeB, G.tapeH, lin)).toBe(0);
  });
  it('keeps 2 px of air at the hole edge', () => { expect(SWING_MARGIN_PX).toBe(2); });
});

describe('6h — the aerial caption prints in a MobileBand below 1240 (ERRATA 19:45, Mobile bands)', () => {
  it('renders §4.10\'s three lines, verbatim, with no CTA and no eyebrow', () => {
    const html = unescape(renderToString(createElement(MobileAerialBand, { trigger: '6h' })));
    expect(html).toContain('data-beat="aerial"');
    expect(html).toContain('data-trigger="6h"');
    expect(html).toContain(AERIAL.line1);
    for (const o of AERIAL.outcomes) expect(html).toContain(o.label);
    expect(html).toContain(AERIAL.line3);
    const body = html.slice(html.indexOf('<section'));
    expect(body).not.toContain('class="mb-cta"');
    expect(body).not.toContain('class="mb-eyebrow"');
    expect(body).not.toMatch(/<a |<button/);
  });
  it('names the scorecard when the older roads are cut', () => {
    const html = unescape(renderToString(createElement(MobileAerialBand, { trigger: '6h', roadsCut: true })));
    expect(html).toContain(AERIAL.line1Cut);
  });
  it('is mounted on 6h, before the spike band; the card is desktop-only', () => {
    const ix = read('intro', 'IntroExperience.tsx');
    // ERRATA 2026-12-04 22:20: it holds from 6h until 7c's switch point, where the spike band opens
    const a = ix.indexOf("<MobileAerialBand trigger={['6h', '7c']} openAt={AERIAL_WINDOW} />");
    const b = ix.indexOf("<MobileBand trigger={['7c', '7b']}");
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(read('intro', 'AerialCaption.tsx')).toContain('@media (max-width: 1239.98px){.r-ac-dock{display:none}}');
  });
  it('takes its own height, not the beats\' shared edge, and types its two label lines on', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('.mb-aerial .mb-sheet { min-height: 0; }');
    expect(band).toContain('useBandToggle(root, key, openAt, undefined, false);');
    expect(band).toMatch(/\.mb-title\.mb-ac1 \{[^}]*font-size: var\(--r-fs-caption\);/);
  });
});

describe('focus below 1240', () => {
  it('lifts the doc pill above the open band', () => {
    // ERRATA 2026-12-05 01:10: max(the hole's bottom inset, the open band's height) + 12, so the
    // pill clears a band that is already open over a hole still lerping (the dive, 1a)
    expect(DOC_CSS).toContain('@media (max-width:1239.98px){.r-doc-cta a:focus-visible{bottom:calc(max(var(--r-win-b, 0px), var(--r-band-b, 0px)) + 12px)}}');
  });
  it('insets the mobile nav brand and CTA rings, as the Menu\'s', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('.r-navcard-brand:focus-visible { outline-offset: -2px; }');
    // intro19 r19: the CTA's ring clears its own ink border (it lay on it at −2 px)
    expect(css).toContain('.r-navcard-cta .btn:focus-visible { outline-offset: -5px; }');
  });
});
