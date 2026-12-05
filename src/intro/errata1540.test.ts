/**
 * src/intro/errata1540.test.ts — ERRATA 2026-12-05 15:40 and the intro rows of 10:40, the parts a
 * pure function, a server render or a source read can pin. The renders carry the rest (the stills
 * at 844 × 390, 932 × 430, 667 × 375 and 740 × 360, the rotation, the band's per-frame type-on,
 * the arrow's gap over V 0–0.3, the stub crops, the board's block with 0/1/3/5 live callers).
 *
 *   short landscape  a phone held sideways takes the stills, with the hint; tablets keep the scene
 *   hero arrow       C2 moved off the subline
 *   band type-on     the band's receipt line is whole when the approach arrives
 *   pen-start        the marginalia glyph has no ink before its note writes
 *   LEADERBOARD stub the label's overhang sits inside the masked box
 *   the board        a hidden reserve holds the rule and five rows
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HERO, MANIFESTO } from './copy';
import { SHORT_LANDSCAPE_MQ, readGate } from './gate';
import { MOBILE_HERO_TOP, MOBILE_HERO_TOP_SHORT, shortLandscapeSize } from './paperWindow';
import { B2_ARRIVE_V, B3_ARRIVE_V, MOBILE_LADDER, arriveV } from './bandSchedule';
import { MANIFESTO_SPLIT } from './ManifestoTape';
import { DOC_CSS } from './fx/IntroDoc';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('ERRATA 10:40 — short landscape viewports take the stills', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('the size test: the four phones held sideways are in, the four tablets and a portrait phone are out', () => {
    for (const [w, h] of [[844, 390], [932, 430], [667, 375], [740, 360]]) expect(shortLandscapeSize(w, h), `${w}x${h}`).toBe(true);
    for (const [w, h] of [[1024, 768], [1133, 744], [1180, 820], [1366, 768], [390, 844], [600, 450]]) expect(shortLandscapeSize(w, h), `${w}x${h}`).toBe(false);
  });

  it('the media query is the same test (landscape, ≤ 500 px tall, ≥ 16 : 9)', () => {
    expect(SHORT_LANDSCAPE_MQ).toBe('(orientation: landscape) and (max-height: 500px) and (min-aspect-ratio: 16/9)');
  });

  it('readGate sends a matching viewport to the stills in their motion form, reason short-landscape', () => {
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === SHORT_LANDSCAPE_MQ }) });
    expect(readGate('')).toEqual({ path: 'stills', mode: 'low', reason: 'short-landscape' });
  });

  it('positive control: a non-matching viewport is not sent there for that reason', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(readGate('').reason).not.toBe('short-landscape');
  });

  it('reduced motion still wins (its stills lose the time-based reveals too)', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    expect(readGate('')).toEqual({ path: 'stills', mode: 'reduced', reason: 'reduced-motion' });
  });

  it('the hint is one line of the hero copy, and the stills hero prints it only on that reason', () => {
    expect(HERO.turn).toBe('Turn your phone for the full story.');
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain("const turn = boot.gate.reason === 'short-landscape' ? HERO.turn : undefined;");
  });

  it('the hole opens at 52 % sideways and the stills hero band is the same 52 %', () => {
    expect(MOBILE_HERO_TOP).toBe(0.42);
    expect(MOBILE_HERO_TOP_SHORT).toBe(0.52);
    expect(DOC_CSS).toContain(`@media ${SHORT_LANDSCAPE_MQ}{`);
    expect(DOC_CSS).toContain('height:calc(52% - 48px)');
  });

  it('a turn renews the visit (WebGL ⇄ stills), the old tree unmounting whole', () => {
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain('renewIntroBoot(turnEntry(short ? \'stills\' : \'webgl\'))');
    const boot = read('intro', 'fx', 'introBoot.ts');
    expect(boot).toMatch(/export function renewIntroBoot\(entry: Entry\): void \{\n {2}if \(!current\) return;\n {2}close\?\.\(\);/);
  });

  it('sideways the manifesto is a two-stub ticket, broken before its first leader row', () => {
    expect(MANIFESTO[MANIFESTO_SPLIT]).toMatch(/^SIGNED /);
    expect(MANIFESTO[MANIFESTO_SPLIT - 1]).toMatch(/^-+$/);
  });
});

describe('ERRATA 10:40 — the tablet band types its value inside the arrival', () => {
  it('a band arrives at its approach\'s hold-out on the mobile ladder', () => {
    const c3a = MOBILE_LADDER.chapters.find((c) => c.id === '3a');
    const c2a = MOBILE_LADDER.chapters.find((c) => c.id === '2a');
    expect(B3_ARRIVE_V).toBeCloseTo((c3a?.v1 ?? 0) - 0.2, 9);
    expect(B2_ARRIVE_V).toBeCloseTo((c2a?.v1 ?? 0) - 0.2, 9);
    // 3a is V 6.1–7.3 on the mobile ladder; its hold-out (the settle) is V 7.1–7.3
    expect(B3_ARRIVE_V).toBeCloseTo(7.1, 6);
    expect(arriveV('nope' as never)).toBe(Infinity);
  });

  it('past the arrival an open band prints its receipt line whole (no stepped wipe left to run)', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('.mb[data-open="1"][data-arrived] .mb-rcpt,');
    expect(band).toContain("el.toggleAttribute('data-arrived', a)");
  });
});

describe('ERRATA 15:40 — the marginalia pen-start', () => {
  it('the glyph path is hidden until its note starts writing', () => {
    const src = read('intro', 'Marginalia.tsx');
    expect(src).toMatch(/\.r-mg-glyph path\{[^}]*visibility:hidden/);
    expect(src).toContain("tl.fromTo(gp, { visibility: 'hidden' }, { visibility: 'visible', duration: 0 }, t);");
  });
});

describe('ERRATA 15:40 — the LEADERBOARD stub prints its whole label', () => {
  it('the masked box carries 4 px each side of padding beyond the label\'s room', () => {
    const src = read('intro', 'Plies.tsx');
    expect(src).toContain('left: calc(var(--left) - 4px);');
    expect(src).toContain('right: calc(var(--right) - 4px);');
    expect(src).toContain('padding-inline: 4px;');
  });
});

describe('ERRATA 15:40 — the board reserves the rule and five rows', () => {
  it('the skeleton sits over a hidden reserve of the blank rule and five rows', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const html = renderToString(createElement(Plies, { leaderboard: [], copy: PLIES_COPY }));
    const rsv = html.slice(html.indexOf('class="r-ply-rsv"'), html.indexOf('class="r-ply-tbin"'));
    expect(rsv).toContain('aria-hidden="true"');
    expect((rsv.match(/class="r-ply-row r-ply-rsvr"/g) ?? []).length).toBe(5);
    expect(rsv).toContain('data-blank=""');
    expect(html).toContain('.r-ply-tb>*{grid-area:1/1;min-width:0}');
  });

  it('rows keep the same reserve under them', async () => {
    const { Plies } = await import('./Plies');
    const { PLIES_COPY } = await import('./fx/introCopy');
    const row = { rank: 1, wallet: 'A1b2C3d4E5f6G7h8J9k1M2n3P4q5R6s7T8u9V1w2X3y4', calls: 3, winRate: 0.67, avgReturn: 0.012, last10: ['W', 'L', 'W'] as ('W' | 'L')[] };
    const html = renderToString(createElement(Plies, { leaderboard: [row], copy: PLIES_COPY }));
    expect(html).toContain('data-board="rows"');
    expect((html.match(/class="r-ply-row r-ply-rsvr"/g) ?? []).length).toBe(5);
  });
});

describe('ERRATA 10:40 — the hero arrow', () => {
  it('C2 is (1120, 280)', () => {
    expect(read('intro', 'Hero.tsx')).toContain('export const ARROW = { p0: [1520, 228], c1: [1360, 214], c2: [1120, 280], p3: [1032, 442] } as const;');
  });
});
