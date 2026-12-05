/**
 * src/intro/errata1945.test.ts — the introN round on ERRATA 2026-12-04 19:45: the parts a source
 * read or a constant can pin. The renders carry the rest (the 7b scans at 1440 and 1920, the
 * reduced phone frames, the 16-stop glyph matrix at 360, the hand-off's two frames at dpr 1).
 *
 *   7b desktop   text rows clear the tear's swing; the column's bar sits 16u under the HUD tape
 *   reduced      the stills path's 7b panel yields over the reduced tape's own span
 *   bands        bodies set 'pretty'; hidden text lays out inside the screen
 *   hand-off     the landed sheet leaves its compositor layer
 *   NAV          the small CTA below 400 px, 8 px to the edge at every mobile width
 *   pen tip      the comment names the paper.css pair the hero's outranks
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MANIFESTO_BEATS, MANIFESTO_REDUCED_P, MANIFESTO_SCREEN_P } from './ManifestoTape';
import { DOC_CSS } from './fx/IntroDoc';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('ERRATA 19:45 — reduced 7b: the panel yields over the tape\'s own span', () => {
  it('is print0 to hang1 + 0.02, the reduced tape\'s cut-in and fade-out', () => {
    expect(MANIFESTO_REDUCED_P[0]).toBe(MANIFESTO_BEATS.print0);
    expect(MANIFESTO_REDUCED_P[1]).toBeCloseTo(MANIFESTO_BEATS.hang1 + 0.02, 10);
    expect(MANIFESTO_REDUCED_P[0]).toBeCloseTo(0.125, 10);
    expect(MANIFESTO_REDUCED_P[1]).toBeCloseTo(0.61375, 10);
    // inside the full-motion screen span, which it replaces on the stills path only
    expect(MANIFESTO_REDUCED_P[0]).toBeGreaterThan(MANIFESTO_SCREEN_P[0]);
    expect(MANIFESTO_REDUCED_P[1]).toBeLessThan(MANIFESTO_SCREEN_P[1]);
  });
  it('drives both the yield and the reduced timeline from the same constant', () => {
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain("s.chapter === '7b' && s.p >= MANIFESTO_REDUCED_P[0] && s.p <= MANIFESTO_REDUCED_P[1];");
    expect(root).not.toContain('MANIFESTO_SCREEN_P');
    const mf = read('intro', 'ManifestoTape.tsx');
    // a cut at print0 (no fade-in a scroll could stop inside), the 0.02-p fade from hang1
    expect(mf).toContain("{ autoAlpha: 1, duration: 0, ease: 'none' }, MANIFESTO_REDUCED_P[0])");
    expect(mf).toContain("{ autoAlpha: 0, duration: MANIFESTO_REDUCED_P[1] - B.hang1, ease: 'none' }, B.hang1)");
  });
});

describe('ERRATA 19:45 — desktop 7b: the manifesto clears the swing and the tape', () => {
  const mf = read('intro', 'ManifestoTape.tsx');
  it('sets text rows at least 2.5em in from each side on desktop, the full print width on a phone', () => {
    expect(mf).toContain('<p key={i} className="r-mf-row r-mf-text">');
    expect(mf).toContain('<p key={i} className="r-mf-row r-mf-lead">');
    expect(mf).toContain('.r-mf-print { --m-swing: 2.5em; }');
    expect(mf).toContain('.r-mf-text { padding-inline: max(var(--m-swing), var(--m-swing-row, 0px)); }');
    expect(mf).toContain('.r-mf-print { --m-swing: 0px; }');
  });
  it('keeps the leader and signing block whole, clear of the swing on its right', () => {
    expect(mf).toMatch(/\.r-mf-lead, \.r-mf-sig \{[^}]*white-space: pre;/);
    expect(mf).toContain('margin-left: max(0px, min((100% - var(--m-lead-w)) / 2, 100% - var(--m-lead-w) - var(--m-sw)));');
    expect(mf).toContain('--m-sw: max(var(--m-swing), var(--m-swing-lead, 0px));');
  });
});

describe('ERRATA 19:45 — mobile bands', () => {
  const band = read('intro', 'MobileBand.tsx');
  it('sets the band body pretty', () => {
    expect(band).toMatch(/\.mb-body \{[^}]*text-wrap: pretty;/);
  });
  it('lays hidden text out from its box\'s top-left at its width, wrapped', () => {
    expect(band).toMatch(/\.mb-sr \{[^}]*left: 0; top: 0; width: 100%;[^}]*clip-path: inset\(50%\); white-space: normal;/);
    expect(DOC_CSS).toContain('.r-doc-sr,.r-doc-cta a{position:absolute;left:0;top:0;width:100%;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:normal;border:0}');
    // the focus pill does not inherit the hidden box's top or wrap
    expect(DOC_CSS).toMatch(/\.r-doc-cta a:focus-visible\{position:fixed;left:24px;top:auto;bottom:24px;width:auto;height:auto;white-space:nowrap;/);
    const css = read('intro', 'intro.css');
    expect(css).toContain('.r-hud .r-num .sr-only { left: 0; top: 0; width: 100%; margin: 0; white-space: normal; }');
  });
});

describe('ERRATA 19:45 — the hand-off sheet lands on /app\'s raster', () => {
  const ho = read('intro', 'Handoff.tsx');
  it('drops will-change and its transform once the feed lands', () => {
    expect(ho).toContain('.r-ho-sheet[data-landed]{will-change:auto}');
    expect(ho).toMatch(/onComplete: \(\) => \{\s*gsap\.set\(sheet, \{ clearProps: 'transform' \}\);\s*sheet\.setAttribute\('data-landed', ''\);/);
  });
});

describe('ERRATA 19:45 — the intro nav from 360 to 400 px', () => {
  const css = read('intro', 'intro.css');
  it('applies the small CTA below 400 px, not 380', () => {
    expect(css).toContain('@media (max-width: 399.98px) {\n  .r-navcard-cta .btn { --r-btn-pad: 8px; }');
    expect(css).not.toContain('max-width: 379.98px');
  });
  it('keeps the Menu 8 px inside the edge at every mobile width', () => {
    expect(css).toContain('.r-navcard-in { grid-template-columns: 1fr auto; gap: 2px; padding: 0 8px 0 16px; }');
  });
});

describe('ERRATA 19:45 — the pen-tip comment names the right selector', () => {
  it('cites paper.css\'s own pair, which exists there', () => {
    const css = read('intro', 'intro.css');
    expect(css).toContain('`.r-hand[data-pen="1"][data-revealed="1"] .r-hand-tip` pair (4)');
    const paper = read('design', 'paper.css');
    expect(paper).toContain('.r-hand[data-pen="1"][data-revealed="1"] .r-hand-tip {');
  });
});
