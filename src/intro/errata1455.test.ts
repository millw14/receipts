/**
 * src/intro/errata1455.test.ts — ERRATA 2026-12-04 14:55 and the 04:31 leftover, the parts a
 * source read or a pure function can pin. The renders carry the rest (bands at every mobile stop,
 * the hand-off's two frames, the slit and tear scans).
 *
 *   NAV at 360   below 380 px the CTA gives the row its width back; the Menu target never shrinks
 *   7c tear      the mobile aerial caption is gone before the shutting hole brings the tape to it
 *   hand-off     the sheet's strip is /app's tones and breakpoint, its body /app's LoadingSlot
 *   --r-endroll  the root token is the footer's violet tint; the footer no longer re-points it
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AERIAL_MOBILE_TEAR, aerialMobileTearEndV } from './AerialCaption';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

/** The body of the first `@media (<query>) {` block in `css` that contains `needle`. */
function blockWith(css: string, query: string, needle: string): string {
  const open = `@media (${query}) {`;
  for (let i = css.indexOf(open); i >= 0; i = css.indexOf(open, i + 1)) {
    let depth = 0;
    for (let k = i + open.length - 1; k < css.length; k += 1) {
      if (css[k] === '{') depth += 1;
      else if (css[k] === '}') {
        depth -= 1;
        if (depth === 0) {
          const body = css.slice(i, k + 1);
          if (body.includes(needle)) return body;
          break;
        }
      }
    }
  }
  return '';
}

describe('ERRATA 14:55 — the intro nav row fits a 360 px screen', () => {
  const css = read('intro', 'intro.css');
  // ERRATA 19:45 moved the breakpoint to 400 px and the 8 px right pad into the whole mobile block.
  const narrow = blockWith(css, 'max-width: 399.98px', '.r-navcard');
  it('shrinks the CTA below 400 px and keeps an 8 px right margin', () => {
    const mobile = blockWith(css, 'max-width: 1239.98px', '.r-navcard-in {');
    expect(mobile).toContain('.r-navcard-in { grid-template-columns: 1fr auto; gap: 2px; padding: 0 8px 0 16px; }');
    expect(narrow).toContain('.r-navcard-cta .btn { --r-btn-pad: 8px; }');
    expect(narrow).toContain('.r-navcard-cta .btn-ico { width: 40px; flex-basis: 40px; }');
  });
  it('never touches the Menu target or the pill height', () => {
    expect(narrow).not.toContain('.r-navcard-menu');
    expect(narrow).not.toContain('--r-k');
    expect(narrow).not.toContain('height');
    // the 44 x 44 target is still the mobile block's
    const mobile = blockWith(css, 'max-width: 1239.98px', '.r-navcard-menu {');
    expect(mobile).toMatch(/\.r-navcard-menu \{[^}]*width: 44px;[^}]*height: 44px;/);
  });
});

describe('ERRATA 14:55 — the mobile aerial caption tears out before the tape reaches it', () => {
  it('ends hidden before V 14.12, inside the cut 7c', () => {
    const v = aerialMobileTearEndV();
    expect(v).toBeGreaterThan(14.05);
    expect(v).toBeLessThan(14.12);
    expect(v).toBeCloseTo(14.1148, 3);
  });
  it('peels down, away from the tape above it, and fades inside the peel', () => {
    expect(AERIAL_MOBILE_TEAR.dropPct).toBeGreaterThan(0);
    expect(AERIAL_MOBILE_TEAR.fadeAt).toBeGreaterThanOrEqual(0);
    expect(AERIAL_MOBILE_TEAR.fadeAt).toBeLessThan(AERIAL_MOBILE_TEAR.end);
    expect(AERIAL_MOBILE_TEAR.end).toBeLessThan(1);
  });
});

describe('ERRATA 04:31 / 14:55 — the hand-off sheet is /app\'s first frame', () => {
  const tsx = read('intro', 'Handoff.tsx');
  it('draws the strip in --r-paper-hi on the --r-paper ground, with /app\'s teeth and lift', () => {
    expect(tsx).toMatch(/\.r-ho-sheet\{[^}]*background-color:var\(--r-paper\);/);
    expect(tsx).toMatch(/\.r-ho-nav\{[^}]*background:var\(--r-paper-hi\);[^}]*filter:drop-shadow\(0 3px 0 rgb\(34 29 43 \/ \.08\)\)/);
    expect(tsx).toContain('mask:var(--r-teeth-down) 0 0 / var(--ho-tooth-p) 100% repeat-x');
    // no stretched 1440-wide serration path any more
    expect(tsx).not.toContain('viewBox={`0 0 1440');
  });
  it('turns compact where /app\'s strip does: 48 px, the Menu button, no CTA', () => {
    const app = read('components', 'chrome', 'chrome.css');
    expect(app).toContain('@media (max-width: 1239.98px) {\n  .r-nav,');
    expect(tsx).toMatch(/@media \(max-width:1239\.98px\)\{\s*\.r-ho-nav\{height:var\(--ho-h-c\)\}/);
    expect(tsx).toMatch(/\.r-ho-ctas\{display:none\}/);
    expect(tsx).toMatch(/\.r-ho-menu\{display:inline-flex;[^}]*width:40px;height:40px;border:1\.5px solid var\(--r-ink\)/);
  });
  it('carries /app\'s slot bar and three receipt-column skeletons', () => {
    expect(tsx).toContain("import { LoadingSlot } from '@/components/ui/LoadingSlot';");
    expect(tsx).toContain('<LoadingSlot variant="cards" count={3} />');
  });
});

describe('--r-endroll is the end-of-roll violet tint at the root', () => {
  it('sets the token once, in tokens.css, and the footer reads it unmodified', () => {
    const tokens = read('design', 'tokens.css');
    expect(tokens).toContain('--r-endroll: color-mix(in oklab, var(--r-violet) 15%, var(--r-paper));');
    expect(tokens).not.toContain('#D86A7C');
    const footer = read('intro', 'IntroFooter.tsx');
    expect(footer).not.toMatch(/--r-endroll\s*:/);
    expect(footer).toContain('background: var(--r-endroll);');
  });
});

describe('ERRATA 14:55 — a beat whose CTA needs the featured call falls back when there is none', () => {
  it('passes the feed\'s null through to BeatCard, which takes the fallback on null', async () => {
    const { beatProps, exampleValues } = await import('./fx/introCopy');
    const { B2 } = await import('./copy');
    const v = exampleValues(312_447_901);
    expect(beatProps(B2, 'L', '2a', '2b', v, null).cta.featuredId).toBeNull();
    expect(beatProps(B2, 'L', '2a', '2b', v, 'abc').cta.featuredId).toBe('abc');
    const card = read('intro', 'BeatCard.tsx');
    expect(card).toContain('const ctaLabel = cta.featuredId === null && cta.fallback ? cta.fallback.label : cta.label;');
  });
});
