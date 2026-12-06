/**
 * src/intro/hudlock.test.ts — ERRATA 2026-12-06 21:36 "The HUD lock after the re-pin" (lane intro10,
 * polish r2). Amends DESIGN §4.2 "The LIVE chip" (T 24.6 LOCKED) and §4.7's "the HUD flips LIVE →
 * LOCKED".
 *
 * The HUD's right tape never prints LOCKED beside a live mark: through T 24.6-37.2 its chip stays
 * LIVE (or STALE, or beside the dashes) and its digits keep following the feed. The lock of that
 * beat is the example's (the board's brackets around the example entry, `EXAMPLE · ENTRY MARK`).
 * The HUD's LOCKED clone, its yellow chip, the figure's stand-in tag and the dev specimen's
 * `locked` prop are retired.
 *
 * The measured half (every 100 ms of a production /?autoplay=1 run at 1440 and 390, with the feed
 * moved 0.37 on every poll) is scr/out/intro10/p2/t/lock.mjs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { INTRO_FALLBACK } from '@/stage/types';
import * as Hud from './HudTape';
import { COPY } from './copy';
import { HUD } from './fx/introCopy';
import type { IntroFeed } from './useIntroData';

const read = (...p: string[]): string => readFileSync(join(process.cwd(), 'src', ...p), 'utf8');
/** The tape's text, tags stripped (DotoNum prints a read-aloud copy of its figure beside the drawn runs). */
const text = (html: string) => html.replace(/<[^>]*>/g, '');
/** Source with its comments dropped: the header still tells the story of the retired lock. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const live: IntroFeed = {
  data: { ...INTRO_FALLBACK, slot: 478_000_001, solMark: 68.71, source: 'live' },
  phase: 'live', okAt: 1, failures: 0, polls: 1, liveMark: 68.71,
};
const stale: IntroFeed = { ...live, data: { ...live.data, source: 'cache', solMark: 142.31 }, phase: 'cache', polls: 2 };
const tape = (feed: IntroFeed) => renderToString(createElement(Hud.HudTape, { side: 'R', copy: HUD, feed }));

describe('ERRATA 2026-12-06 21:36 — the HUD tape never locks', () => {
  it('prints the live figure beside its LIVE chip and nothing that says LOCKED', () => {
    const html = tape(live);
    expect(text(html).startsWith('SOL-PERP')).toBe(true);
    expect(text(html)).toContain('68.71');
    expect(text(html).endsWith(COPY.hud.live)).toBe(true);
    expect(html).not.toMatch(/LOCKED|data-locked|r-hud-frozen|r-hud-tag|r-hud-chip-lock/);
    // one chip word (the retired tag repeated the word beside the figure)
    expect(text(html).match(/LIVE/g)).toHaveLength(1);
  });

  it('a cache answer keeps the last live figure beside STALE, once', () => {
    const t = text(tape(stale));
    expect(t).toContain('68.71');
    expect(t).not.toContain('142');
    expect(t.endsWith('STALE')).toBe(true);
    expect(t.match(/STALE/g)).toHaveLength(1);
  });

  it('has no lock clock, no lock prop and no LOCKED copy left to call', () => {
    expect('LOCK_T0' in Hud).toBe(false);
    expect('LOCK_T1' in Hud).toBe(false);
    expect('locked' in COPY.hud).toBe(false);
    expect(Object.keys(HUD).sort()).toEqual(['chip', 'mark', 'markAbsent', 'markRegion', 'price', 'slot', 'slotAbsent', 'slotRegion', 'time']);
    const src = code(read('intro', 'HudTape.tsx'));
    expect(src).not.toMatch(/setLock|freeze|dataset\.locked|locked\?: boolean|copy\.locked|LOCK/);
    const css = code(read('intro', 'intro.css'));
    expect(css).not.toMatch(/data-locked|\.r-hud-frozen|\.r-hud-tag|\.r-hud-chip-lock|\.r-hud-chip::before/);
    // the dev state matrix shows feed phases only
    const dev = code(read('app', '(dev)', 'dev', '_views', 'domA.tsx'));
    expect(dev).not.toMatch(/locked[=:]/);
  });

  it('control: the frame still writes the tape\'s rest flag and the crosshair (what the frame callback kept)', () => {
    const src = code(read('intro', 'HudTape.tsx'));
    const at = src.indexOf('useFrame((s: FrameState) => {');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('\n  });', at));
    expect(body).toContain("root.current.dataset.rest = rest ? '1' : '0';");
    expect(body).toContain('if (crossOn) drawCrosshair(s);');
    expect(body).not.toMatch(/LOCK|lock/);
  });
});
