/**
 * src/intro/polish1455.test.ts — the introM polish round on ERRATA 2026-12-04 14:55: the parts a
 * source read can pin. The renders carry the rest (the continuous 7b scroll at 0.5 / 1.0 / 2.0 V/s,
 * the band fits at every phone size, the reduced phone frames, the hand-off's two frames).
 *
 *   7b           the spike's band yields at once and is pushed under the printing tape
 *   band body    a first sentence prints whole or not at all; B5's third line fits the 40 % cap
 *   1440 7b      the manifesto's column hangs under the right HUD tape
 *   reduced      below 1240 px the stills path takes the mobile window states
 *   leaderboard  the empty board is one row across the mobile grid
 *   hand-off     the sheet draws /app's Connect frame and puts the slot where /app's tape does
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MOBILE_BAND_YIELD_S } from './MobileBand';
import { HANDOFF_SLOT_TOPS, slotTopCss } from '@/components/ui/handoffSlots';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('7b — the spike band never covers the manifesto', () => {
  const band = read('intro', 'MobileBand.tsx');
  const exp = read('intro', 'IntroExperience.tsx');
  it('closes inside its own chapters as a yield: no hold, the paper feeds down at once', () => {
    expect(MOBILE_BAND_YIELD_S).toBeLessThanOrEqual(0.4);
    expect(band).toContain('if (want) open(); else close(inside && !!yields.current?.(s.chapter, s.p));');
    // ERRATA 2026-12-04 22:20 (the band freezes once 7b starts): the band yields to the manifesto
    // inside 7c, before 7b starts, and does not come back to re-type (introO r6)
    expect(read('intro', 'bandSchedule.ts')).toContain("export const spikeBandYield = (ch: ChapterId): boolean => ch === '7c';");
    expect(exp).toContain('yieldAt={spikeBandYield}');
    // r18 WK18-09: the `ink` fallback first, then the steps (a browser without linear() keeps the first).
    expect(band).toMatch(/\.mb\[data-motion="full"\]\[data-open="0"\]\[data-yield="1"\] \{\s*transition:\s*transform \$\{YIELD_S\}s \$\{FEED_OUT_FB\} 0s,\s*visibility 0s linear \$\{YIELD_S\}s;\s*transition:\s*transform \$\{YIELD_S\}s \$\{FEED_OUT\} 0s,/);
  });
  it('is pushed under the printed paper after the Director has seeked the tape', () => {
    expect(exp).toContain("document.querySelector<HTMLElement>('[data-r-mobile-band][data-beat=\"6\"]')");
    expect(exp).toContain('}, BUS_PRIORITY.director + 0.5);');
    expect(exp).toMatch(/paper \+ PUSH_GAP - \(r\.top - pushed\)/);
    // the hole follows the pushed band
    expect(exp).toMatch(/band\.style\.translate = [^;]+;\s*engine\.setBandHeight\(readMobileBandInset\(\)\);/);
    // a tape torn while the band still feeds out keeps carrying it off (2 V/s); a reopened band is let go
    expect(exp).toContain("(torn && band.getAttribute('data-open') !== '0')");
  });
});

describe('ERRATA 14:55 — a band body prints whole or not at all', () => {
  const band = read('intro', 'MobileBand.tsx');
  it('never ends a body on an ellipsis: too long or too tall leaves it out', () => {
    expect(band).toContain('--mb-body-max: 3;');
    expect(band).toContain('.mb[data-nobody] .mb-body { display: none; }');
    expect(band).toContain("el.setAttribute('data-nobody', '');");
    // the 1-line clamp of the 760 px tier is gone; the cap decides
    expect(band).not.toMatch(/-webkit-line-clamp: 1;/);
  });
  it('reads the cap before the measure lifts the 40 % guard', () => {
    expect(band).toContain('.mb[data-measure] { max-height: none !important; }');
    expect(band).toMatch(/const cap = parseFloat\(getComputedStyle\(el\)\.maxHeight\) - SERR_PX;\s*el\.setAttribute\('data-measure', ''\);/);
  });
  it('buys a third line back from the ticket (10u)', () => {
    expect(band).toMatch(/\.mb\[data-body-lines="3"\] \.mb-ticket \{\s*margin-top: var\(--s1\);\s*padding-block: calc\(6 \* var\(--r-um\)\);\s*gap: calc\(6 \* var\(--r-um\)\);/);
  });
});

describe('1440 × 900 7b — the manifesto hangs under the right HUD tape', () => {
  it('drops the column\'s bar 16u under the tape (ERRATA 19:45; was 8u), never above the hole', () => {
    const mf = read('intro', 'ManifestoTape.tsx');
    expect(mf).toContain('--m-hud-b: calc(max(calc(var(--m-hole-top) + 14 * var(--m-u)), calc(38 * var(--m-u) + 64px)) + max(calc(32 * var(--m-u)), 24px));');
    // the bar is the column's top less its 10u lip: 26u - 10u = 16u under the tape's bottom edge
    expect(mf).toContain('--m-top: max(var(--m-hole-top), calc(var(--m-hud-b) + 26 * var(--m-u)));');
    // the HUD's own rule, so the two cannot drift
    const css = read('intro', 'intro.css');
    expect(css).toContain('top: max(calc(var(--r-win-t) + 14 * var(--u)), calc(38 * var(--u) + 64px));');
    expect(css).toContain('height: max(calc(32 * var(--u)), 24px);');
  });
});

describe('reduced motion below 1240 px — the mobile window states', () => {
  it('maps the reduced ladder\'s desktop states onto mobileHero / mobile on a phone', () => {
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain("const stateFor = (s: WindowState): WindowState => (narrowNow() ? (s === 'hero' ? 'mobileHero' : 'mobile') : s);");
    expect(root).toContain('if (s) engine?.set(stateFor(s));');
    expect(root).toContain('engineRef.current?.setBandHeight(want ? 0 : null);');
  });
});

describe('the empty leaderboard on the mobile grid', () => {
  it('spans the row instead of the 40u rank track', () => {
    const plies = read('intro', 'Plies.tsx');
    expect(plies).toContain('.r-ply-empty { grid-template-columns: minmax(0, 1fr); grid-template-areas: none; }');
    expect(plies).toContain('.r-ply-empty > [role="cell"] { grid-column: 1 / -1; min-width: 0; }');
  });
});

describe('the hand-off sheet — Connect frame and /app\'s slot line', () => {
  const tsx = read('intro', 'Handoff.tsx');
  it('draws /app\'s Connect frame beside Post a call, 12 px apart', () => {
    expect(tsx).toContain('const CONNECT_W = 147.53;');
    expect(tsx).toContain('.r-ho-ctas{display:flex;align-items:center;gap:12px}');
    expect(tsx).toMatch(/<span className="r-ho-conn"><PaperButton label=\{APP_CTA\.connect\} icon="wallet" variant="secondary" scale="app" \/><\/span>\s*<PaperButton label=\{APP_CTA\.post\} href="\/new" scale="app" className="r-ho-cta" \/>/);
  });
  it('puts the slot where /app\'s tape does at each measured wrap', () => {
    // The sheet no longer carries its own table: it prints app8's shared constant (ERRATA 2026-12-05
    // 01:10, "hand-off slot tops"), so the slot and /app's tape read one source. The wraps measured
    // for this test still hold, to the 0.1 px the old table was written at.
    expect(tsx).toContain("import { slotTopCss } from '@/components/ui/handoffSlots';");
    expect(tsx).toContain("${slotTopCss('.r-ho-body')}");
    const tiers: Array<[number, number]> = [
      [816, 274.9],
      [767, 253.1],
      [568, 293.1],
      [543, 315.4],
      [408, 358.5],
    ];
    const css = slotTopCss('.r-ho-body');
    let at = 0;
    for (const [maxW, top] of tiers) {
      const row = HANDOFF_SLOT_TOPS.find((s) => s.maxW === maxW);
      expect(row, `a slot state ending at ${maxW} px`).toBeDefined();
      expect(Math.abs((row?.top ?? 0) - top)).toBeLessThanOrEqual(0.1);
      const i = css.indexOf(`@media (max-width:${maxW}.98px){.r-ho-body{top:${row?.top}px}}`);
      expect(i).toBeGreaterThan(at);
      at = i;
    }
  });
});
