/**
 * copy.test.ts — pins every intro string (DESIGN §4) and the composer's derived timing.
 * Owner `domB`.
 *
 * The snapshot is the pin; the explicit assertions name the strings BUILD-PLAN's accept calls
 * out, and the code-point checks catch the substitutions an editor or a formatter makes
 * silently (a middle dot typed as a period, an ellipsis as three dots, a curly apostrophe).
 * The verbatim comparison against DESIGN.md itself is a script outside the repo, because
 * DESIGN.md is not in the repo; this file pins what that script verified.
 */
import { describe, expect, it } from 'vitest';
import { COMPOSER_TIMING } from './ComposerCard';
import { AERIAL, B1, B2, B3, B4, B5, COMPOSER, COPY, HERO, TICKET, fill, inlineRuns } from './copy';

/** True when `s` contains the code point `cp` (written as a number, so no editor can retype it). */
const hasCp = (s: string, cp: number): boolean => [...s].some((c) => c.codePointAt(0) === cp);

/** Every leaf string in an object, depth-first, with its path. */
function leaves(v: unknown, path = 'COPY', out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => leaves(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, `${path}.${k}`, out);
  return out;
}

describe('copy.ts — DESIGN §4 verbatim', () => {
  it('pins the whole object', () => {
    expect(COPY).toMatchSnapshot();
  });

  it('carries the hero strap and the composer footer exactly', () => {
    expect(HERO.strap).toBe('PRICES FROM PHOENIX · SIGNED IN YOUR WALLET · SCORED FROM CHAIN');
    expect(COMPOSER.footer).toEqual(['SIGN IN SOLFLARE · PHANTOM · BACKPACK', 'ILLUSTRATIVE CALL · LIVE SLOT & MARK']);
  });

  it('names Solflare in beat 1 and keeps World ID out of every claim', () => {
    expect(COMPOSER.footer[0].startsWith('SIGN IN SOLFLARE')).toBe(true);
    const world = leaves(COPY).filter(([, s]) => /world id/i.test(s));
    // Roadmap only: the one FAQ answer that calls it the next step.
    expect(world.length).toBeLessThanOrEqual(1);
    for (const [path, s] of world) {
      expect(path).toMatch(/^COPY\.faq\[/);
      expect(s).toMatch(/next|roadmap|not yet|planned|later/i);
    }
  });

  it('uses the typographic code points DESIGN prints', () => {
    expect(hasCp(HERO.strap, 0x00b7)).toBe(true);            // middle dot
    expect(hasCp(COMPOSER.signer, 0x2026)).toBe(true);       // ellipsis
    expect(hasCp(B3.marginalia.text, 0x2014)).toBe(true);    // em dash
    expect(hasCp(B5.lines[1].value, 0x2192)).toBe(true);     // arrow
    for (const [path, s] of leaves(COPY)) {
      expect([path, /[\u2018\u2019\u201C\u201D]/.test(s)]).toEqual([path, false]);   // DESIGN has no curly quotes
      expect([path, /\.\.\.(?!\.)/.test(s) && !/ \.{3,} /.test(s) && !/\.{4,}/.test(s)]).toEqual([path, false]);
    }
  });

  it('beat titles keep --n <= 10 and the cards their eyebrow numerals', () => {
    for (const b of [B1, B2, B3, B4, B5]) {
      for (const line of b.title) expect([...line].length).toBeLessThanOrEqual(10);
      expect([...b.eyebrow][0]).toBe('①②③④⑤'[b.n - 1]);
    }
    expect(B2.cta.fallback).toEqual({ label: 'Open the app', href: '/app' });
  });

  it('the ticket shows the app presets and 3x', () => {
    expect(TICKET.amounts).toBe('10 · 25 · 50 · 100 USDC');
    expect(TICKET.presets).toEqual([10, 25, 50, 100]);
    expect(TICKET.ticks[TICKET.ticks.indexOf('3×')]).toBe('3×');
    expect(TICKET.lev).toBe(3);
  });

  it('the composer field fills, and inline marks split', () => {
    expect(fill(COMPOSER.field, { tp: '153.69', sl: '136.62' })).toBe('LONG SOL · TP 153.69 · SL 136.62 · 24H');
    expect(inlineRuns(B1.marginalia.text)).toEqual([
      { t: 'text', s: 'anyone can ' },
      { t: 'em', s: 'say' },
      { t: 'text', s: ' that.' },
    ]);
    expect(AERIAL.outcomes.map((o) => o.tone)).toEqual(['long', 'short', 'void', 'violet']);
  });
});

describe('ComposerCardProps timing (DESIGN §4.5)', () => {
  it('carries exactly typeP [0.05, 0.85], signP 0.88, tearP [0.94, 1.0]', () => {
    expect(COMPOSER_TIMING).toMatchInlineSnapshot(`
      {
        "signP": 0.88,
        "tearP": [
          0.94,
          1,
        ],
        "typeP": [
          0.05,
          0.85,
        ],
      }
    `);
    expect(COMPOSER_TIMING).toEqual({ typeP: [0.05, 0.85], signP: 0.88, tearP: [0.94, 1.0] });
  });

  it('orders write, then sign, then tear', () => {
    const { typeP, signP, tearP } = COMPOSER_TIMING;
    expect(typeP[1]).toBeLessThan(signP);
    expect(signP).toBeLessThan(tearP[0]);
    expect(tearP[1]).toBe(1);
    // T = 9.0 + 3.6 p on the hold: the press lands at T 12.17, after the pen's T 12.03.
    expect(Number((9.0 + 3.6 * signP).toFixed(2))).toBe(12.17);
    expect(9.0 + 3.6 * signP).toBeGreaterThan(12.03);
  });
});
