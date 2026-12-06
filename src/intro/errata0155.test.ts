/**
 * src/intro/errata0155.test.ts — the pure halves of the 2026-12-06 01:55 intro rulings and of
 * 2026-12-05 22:45 "Intro DOM after art8". Owner `intro` (r12).
 *
 *   01:55  short-landscape: the turn hint is a touch device's only (`TOUCH_MQ`, `isTouchDevice`)
 *   01:55  slots on one frame: a pinned loader slot is the example's, dimmed and tagged EXAMPLE
 *   01:55  (a) the LEADERBOARD skeleton's slot bar clears the header and prints only on a square sheet
 *   01:55  (b) the HUD slot never rolls while the page is at rest
 *   01:55  (d) `?autoplay=1` waits for the first poll up to AUTOPLAY_LINE_MS; unanswered is FALLBACK
 *   01:55  (e) an arriving band (B2, B3) types its receipt line after its eyebrow and its title
 *   22:45  (a) B1's note waits for 0.6 of the call; (b) a head's ring is ballpoint, with a gap;
 *          (c) M3 / M5 crop from the foot on a short portrait phone
 *
 * The measured halves (frames, per-frame progress, px) are the harnesses' in scr/out/introR.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { B2, B3, COMPOSER, fill } from './copy';
import { B3_ARRIVE_V, MOBILE_LADDER } from './bandSchedule';
import { LOADER, exampleValues } from './fx/introCopy';
import { TOUCH_MQ, isTouchDevice } from './gate';
import { HEAD_RING_TURNS, RING_REACH, isHeadAnchor, solveLeader } from './Marginalia';
import {
  ARRIVE_BURN_S, ARRIVE_EB_AT_S, ARRIVE_EB_MAX_S, ARRIVE_GLYPHS, ARRIVE_LINE2_S, ARRIVE_STAGGER_S,
  NOTE_AT_TYPED, RCPT_ARRIVE_AT_S, RCPT_ARRIVE_END_S,
} from './MobileBand';
import { shortLandscapeSize } from './paperWindow';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

afterEach(() => { vi.unstubAllGlobals(); });

describe('ERRATA 01:55 — short landscape: the stills for a short window, the hint for a phone', () => {
  it('the hint asks for a touch device: no hover and a coarse pointer', () => {
    expect(TOUCH_MQ).toBe('(hover: none) and (pointer: coarse)');
    expect(isTouchDevice()).toBe(false); // no window: the server render
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === TOUCH_MQ }) });
    expect(isTouchDevice()).toBe(true);
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    expect(isTouchDevice()).toBe(false);
  });

  it('a short desktop window takes the stills too (the hint is what differs)', () => {
    expect(shortLandscapeSize(1200, 480)).toBe(true);
    expect(shortLandscapeSize(800, 450)).toBe(true);
    expect(shortLandscapeSize(1280, 480)).toBe(false);
    const root = read('intro', 'IntroRoot.tsx');
    expect(root).toContain('const touch = useTouchDevice();');
  });
});

describe('ERRATA 01:55 — slots on one frame: a pinned loader slot is the example\'s', () => {
  it('prints the stand-in slot dimmed, tagged EXAMPLE at the line\'s end', () => {
    expect(LOADER.example).toBe('EXAMPLE');
    const loader = read('intro', 'Loader.tsx');
    expect(loader).toContain('const pinned = isExampleSlot(slot);');
    expect(loader).toContain("tone={pinned ? 'ink-3' : 'ink'}");
    expect(loader).toContain("{pinned ? <span className=\"r-loader-ex\">{copy.example ?? 'EXAMPLE'}</span> : null}");
    expect(read('intro', 'intro.css')).toMatch(/\.r-loader-ex \{[^}]*color: var\(--r-ink-3\)/);
  });
});

describe('ERRATA 01:55 (a) — the LEADERBOARD skeleton\'s slot bar', () => {
  it('sits on the first sheet under the header\'s rule from 1240 (where the header prints)', () => {
    const plies = read('intro', 'Plies.tsx');
    expect(plies).toContain('@media (min-width:1240px){.r-ply-skslot{top:max(calc(3 * var(--p-u)),2px)}}');
  });

  it('prints only once the sheet is within 0.5° of square', () => {
    const plies = read('intro', 'Plies.tsx');
    expect(plies).toContain("{ rotation: 2, '--ply-seat': 0 }, { rotation: 0, '--ply-seat': 1, duration: 0.15");
    expect(plies).toContain('opacity:clamp(0,calc(var(--ply-seat,1) * 4 - 3),1)');
    // the settle is linear: seat = 1 - rot / 2, so the bar's opacity is 0 above 0.5° and 1 at 0°
    const op = (rot: number) => Math.min(1, Math.max(0, (1 - rot / 2) * 4 - 3));
    expect(op(2)).toBe(0);
    expect(op(0.5)).toBe(0);
    expect(op(0.25)).toBeCloseTo(0.5, 9);
    expect(op(0)).toBe(1);
  });
});

describe('ERRATA 01:55 (b) — no HUD figure rolls at rest', () => {
  it('marks both tapes at rest from the frame, and the rest rule drops the roll', () => {
    const hud = read('intro', 'HudTape.tsx');
    expect(hud).toContain('const rest = s.V === lastV.current;');
    expect(hud).toContain("root.current.dataset.rest = rest ? '1' : '0';");
    // the mark tape too (introR checker r1: a 667 x 375 stills frame caught '59.1⁄' mid-roll)
    expect(hud).toContain('if (rest !== atRest.current && root.current) {');
    expect(hud).not.toContain("side === 'L' && rest !== atRest.current");
    expect(read('intro', 'intro.css')).toContain(
      '.r-hud[data-rest="1"] .r-hud-v .r-num .r-num-roll > .r-num-g { transform: none; transition: none; }',
    );
  });
});

describe('ERRATA 01:55 (d) — the autoplay loader\'s CLOCK and MARK lines', () => {
  it('wait up to 4.5 s under ?autoplay=1, and a first poll still unanswered there is FALLBACK', () => {
    const boot = read('intro', 'fx', 'introBoot.ts');
    expect(boot).toContain('export const AUTOPLAY_LINE_MS = 4500;');
    expect(boot).toContain("if (phase === 'error' || phase === 'loading') throw new Error('offline');");
    expect(boot).toContain("const autoplay = !short && new URLSearchParams(search).get('autoplay') === '1';");
    expect(boot).toContain("registry.add('CLOCK', poll, line);");
    expect(boot).toContain("registry.add('MARK', poll, line);");
  });
});

describe('ERRATA 01:55 (e) — an arriving band prints its line after its eyebrow and title', () => {
  const titleEnd = (glyphs: number, line2: boolean) =>
    (line2 ? ARRIVE_LINE2_S : 0) + (glyphs - 1) * ARRIVE_STAGGER_S + ARRIVE_BURN_S;

  it('B2\'s and B3\'s titles burn, and their eyebrows write, before the line starts', () => {
    for (const b of [B2, B3]) {
      const [l1, l2] = b.title;
      expect([...l1].length).toBeLessThanOrEqual(ARRIVE_GLYPHS);
      expect(titleEnd([...l1].length, false)).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
      if (l2) {
        expect([...l2].length).toBeLessThanOrEqual(ARRIVE_GLYPHS);
        expect(titleEnd([...l2].length, true)).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
      }
    }
    // the stagger rules cover a full line; the period dot and the eyebrow end before the line too
    expect(titleEnd(ARRIVE_GLYPHS, true)).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
    expect(2 * ARRIVE_BURN_S).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
    expect(ARRIVE_EB_AT_S + ARRIVE_EB_MAX_S).toBeLessThanOrEqual(RCPT_ARRIVE_AT_S);
  });

  it('and the line is still typed inside the arrival at reading pace (0.38 V/s)', () => {
    const c3a = MOBILE_LADDER.chapters.find((c) => c.id === '3a');
    const open = (c3a?.v0 ?? 0) + 0.6 * ((c3a?.v1 ?? 0) - (c3a?.v0 ?? 0));
    expect(open + RCPT_ARRIVE_END_S * 0.38).toBeLessThan(B3_ARRIVE_V);
  });

  it('runs on the short clock only on an arriving band, never under reduced motion', () => {
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain("data-arrive={arriveAt !== undefined ? '' : undefined}");
    expect(band).toContain('.mb[data-motion="full"][data-arrive][data-open="1"] .mb-tl .r-burn-g { transition-duration: ${ARRIVE_BURN_S}s; }');
    expect(band).toContain('.mb[data-motion="full"][data-arrive][data-open="1"][data-arrived] .mb-eyebrow-t { transition: none !important; }');
  });
});

describe('ERRATA 22:45 (a) — B1\'s note waits for the call', () => {
  it('is held until 0.6 of the call is typed', () => {
    expect(NOTE_AT_TYPED).toBe(0.6);
    // The band's call is the example's field (IntroExperience: fill(COMPOSER.field, { tp, sl })),
    // typed as MobileComposer sets it: two lines split after the middle ' · ', the space at the
    // break not typed. Its length derives from the example call (src/stage/exampleCall.ts, REPIN
    // Critic F7): 35 glyphs today, 21 + 14, so the note is held through glyph 20 and writes from
    // glyph 21, the end of line 1 (0.6 × 35 is exactly 21).
    const v = exampleValues(0);
    const groups = fill(COMPOSER.field, { tp: v.tp, sl: v.sl }).split(' · ');
    const cut = Math.ceil(groups.length / 2);
    const lines = [`${groups.slice(0, cut).join(' · ')} ·`, groups.slice(cut).join(' · ')];
    const n = lines.reduce((a, l) => a + [...l].length, 0);
    const first = Math.ceil(n * NOTE_AT_TYPED); // the first glyph count at which the note writes
    const held = (k: number) => k < n * NOTE_AT_TYPED;
    expect(held(first - 1)).toBe(true);
    expect(held(first)).toBe(false);
    expect(first).toBeGreaterThan(n / 2); // past half the call, whatever the example's numbers
    // the band splits the field exactly like this (MobileComposer)
    expect(read('intro', 'MobileBand.tsx')).toContain("const groups = text.split(' · ');");
    const band = read('intro', 'MobileBand.tsx');
    expect(band).toContain('const h = k < n * NOTE_AT_TYPED;');
    expect(band).toContain('.mb[data-open="1"][data-note-hold] .r-hand.mb-hand .r-hand-wipe { clip-path: inset(-0.3em 100% -0.3em -0.3em);');
    expect(band).toContain('.mb[data-note-go] { --mb-hand-at: 0.1s; }');
  });
});

describe('ERRATA 22:45 (b) — a ring round a head is ballpoint, with a gap', () => {
  const at = { x: 700, y: 400, visible: true } as Parameters<typeof solveLeader>[1];
  const lastPoint = (d: string) => {
    const pts = [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    return pts[pts.length - 1];
  };

  it('stops short of where the pen came in on a head, and overshoots elsewhere (control)', () => {
    vi.stubGlobal('window', { innerWidth: 1440, innerHeight: 900 });
    expect(isHeadAnchor('audHead')).toBe(true);
    expect(isHeadAnchor('callerHead')).toBe(true);
    expect(isHeadAnchor('pad')).toBe(false);
    const head = solveLeader('audHead', at, [400, 300], 'audHead:note');
    expect(head.turns).toBe(HEAD_RING_TURNS);
    expect(HEAD_RING_TURNS).toBeLessThan(0.9);
    const [ex, ey] = lastPoint(head.d);
    // the gap: the pen lifts at least 6 px short of its own lead-in
    expect(Math.hypot(ex - head.tip.x, ey - head.tip.y)).toBeGreaterThan(6);
    const pad = solveLeader('pad', at, [400, 300], 'pad:note');
    expect(pad.turns).toBeGreaterThan(1);
    // the head's ring stays inside the reach the composer card clears
    expect(1 + 0.05 + 0.025).toBeLessThanOrEqual(RING_REACH);
  });

  it('is violet and clean-edged (no graphite grain)', () => {
    const mg = read('intro', 'Marginalia.tsx');
    expect(mg).toContain('.r-mg-arrow[data-ink="ballpoint"] path{stroke:var(--r-violet)');
    expect(mg).toContain("data-ink={ballpoint ? 'ballpoint' : undefined}");
    expect(mg).toContain('filter={ballpoint ? undefined : `url(#${fid}-l)`}');
  });
});

describe('ERRATA 22:45 (c) — M3 and M5 on a short portrait phone', () => {
  it('crop from the foot, so the board\'s numerals and the RECEIPTS header stay in frame', () => {
    const sf = read('intro', 'StillsFallback.tsx');
    expect(sf).toContain('@media (orientation: portrait) and (max-height: 700px) {');
    expect(sf).toContain('.sf[data-still="K3"] img { object-position: 50% 0%; }');
    expect(sf).toContain('.sf[data-still="K5"] img { object-position: 50% 20%; }');
  });
});
