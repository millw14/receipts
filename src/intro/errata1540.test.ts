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
import { FLOW_ANCHORS } from './fx/scroll';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('ERRATA 10:40 — short landscape viewports take the stills', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('the size test: the phones held sideways are in, the four tablets and a portrait phone are out', () => {
    // ERRATA 2026-12-06 01:55 amends the aspect to 16 : 9: 667 × 375 (1.7787) and 640 × 360 (exactly 16 : 9) are in
    for (const [w, h] of [[844, 390], [932, 430], [667, 375], [740, 360], [640, 360]]) expect(shortLandscapeSize(w, h), `${w}x${h}`).toBe(true);
    // ... and 16 : 10 windows (768 × 480, 800 × 500) and the first SE's 568 × 320 (1.775) are out
    for (const [w, h] of [[1024, 768], [1133, 744], [1180, 820], [1366, 768], [390, 844], [600, 450], [768, 480], [800, 500], [568, 320]]) expect(shortLandscapeSize(w, h), `${w}x${h}`).toBe(false);
  });

  it('a short DESKTOP window (devtools docked at the bottom) keeps the live scene', () => {
    for (const [w, h] of [[1280, 480], [1440, 450], [1536, 500], [1920, 500]]) expect(shortLandscapeSize(w, h), `${w}x${h}`).toBe(false);
    // positive control: the same heights on the mobile artboard are in
    expect(shortLandscapeSize(1239, 480)).toBe(true);
  });

  it('the media query is the same test (landscape, ≤ 500 px tall, < 1240 px wide, ≥ 16 : 9; 01:55)', () => {
    expect(SHORT_LANDSCAPE_MQ).toBe('(orientation: landscape) and (max-height: 500px) and (max-width: 1239.98px) and (min-aspect-ratio: 16/9)');
  });

  it('the stills path creates no WebGL context: the visit reads the gate before the stage mode', () => {
    const boot = read('intro', 'fx', 'introBoot.ts');
    // detectMode probes WebGL2 (quality.lowEndGate); only the WebGL path reads it
    expect(boot).toContain("mode: gate.path === 'webgl' ? detectMode(search) : 'reduced',");
    expect(boot.indexOf('const gate = readGate(search);')).toBeLessThan(boot.indexOf('detectMode(search)'));
    expect(boot).not.toMatch(/mode: detectMode\(search\),/);
  });

  it('sideways the cards\' body is clipped from sight, not from the accessibility tree', () => {
    expect(DOC_CSS).not.toContain('.r-rd-body{display:none}');
    expect(DOC_CSS).toContain('.r-rd-body{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}');
  });

  it('a turn past the ladder comes back at the flow anchor the reader was reading', () => {
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain("if (last && anchor) return { kind: 'hash', hash: anchor };");
    expect(root).toContain("const PLY_ANCHORS = ['#leaderboard', '#faq'] as const;");
    // each is a known flow anchor, so the hash entry resolves on both paths
    for (const h of ['#leaderboard', '#faq']) expect(FLOW_ANCHORS[h], h).toMatch(/^\.r-ply\[data-ply="\d"\]$/);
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

  it('the hint is one line of the hero copy, and the stills hero prints it only on that reason, on touch (01:55)', () => {
    expect(HERO.turn).toBe('Turn your phone for the full story.');
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain("const turn = boot.gate.reason === 'short-landscape' && touch ? HERO.turn : undefined;");
  });

  it('the hole opens at 52 % sideways and the stills hero band is the same 52 %', () => {
    expect(MOBILE_HERO_TOP).toBe(0.42);
    expect(MOBILE_HERO_TOP_SHORT).toBe(0.52);
    expect(DOC_CSS).toContain(`@media ${SHORT_LANDSCAPE_MQ}{`);
    expect(DOC_CSS).toContain('height:calc(52% - 48px)');
  });

  it('a turn renews the visit (WebGL ⇄ stills), the old tree unmounting whole', () => {
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain('renewIntroBoot(turnEntry(short ? \'stills\' : \'webgl\', anchor))');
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

  // Amended by ERRATA 2026-12-06 01:55 (e): the line now types AFTER the eyebrow and title, on the
  // arriving band's short clock, and is still done inside the arrival (0.68 s, V 7.08 at 0.38 V/s).
  it('an arriving band types its line inside the arrival, done 0.68 s after the open (V 7.08 at 0.38 V/s)', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('const RCPT_ARRIVE_AT_S = 0.38;');
    expect(band).toContain('const RCPT_ARRIVE_END_S = 0.68;');
    expect(band).toContain("'--mb-rcpt-at': `${(arriveAt !== undefined ? RCPT_ARRIVE_AT_S : RCPT_AT_S).toFixed(2)}s`,");
    expect(band).toContain('steps(var(--mb-rcpt-n), end) var(--mb-rcpt-at, ${RCPT_AT_S}s);');
    // 3a opens its band at p 0.6 and arrives 0.2 V before its end: 0.28 V, 0.74 s at 0.38 V/s
    const c3a = MOBILE_LADDER.chapters.find((c) => c.id === '3a');
    const open = (c3a?.v0 ?? 0) + 0.6 * ((c3a?.v1 ?? 0) - (c3a?.v0 ?? 0));
    expect(open + 0.68 * 0.38).toBeLessThan(B3_ARRIVE_V);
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
