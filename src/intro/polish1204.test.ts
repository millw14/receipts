/**
 * src/intro/polish1204.test.ts — the pure halves of the 2026-12-04 intro polish round. Owner `introfx`.
 *
 *   04:40 (b)  the document under the loader is inert until the loader lets go (`loaderHoldsDoc`),
 *              and IntroExperience hangs both halves of that document on the one answer
 *   19:04      the mobile aerial caption docks 8 px under the HUD tape (`aerialMobileTop`), and the
 *              tape's px it assumes are the ones intro.css sets
 *   04:34      the mobile caption's tear goes over that tape: its hole layer is one layer over
 *              the HUD while the tear runs (`aerialTearing`), on the mobile artboard only
 *   04:33      the slit's line is inset by each HUD tape's width, and its label and its tick are
 *              on separate runs of the line; on mobile it is seated from the hole's own two edges,
 *              8 px clear of the tape at every hole height
 *   04:30      the HUD's figure keeps the word LIVE: since ERRATA 2026-12-06 21:36 the chip never
 *              locks, so the chip carries it and the separate tag (and its rule) are retired
 *
 * The measured halves are the harness's: Tab × 2, × 6 and × 14 under the loader leave scrollY at
 * 0 with focus on the skip link and the loader's own skip (and the same Tab after the loader
 * reaches the ladder, the control); the HUD-to-caption and HUD-to-slit gaps in px.
 *
 * It reads source text and runs no DOM, so it needs no jsdom environment.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AERIAL_FEED_LIFT_PCT, AERIAL_HUD_GAP_PX, MOBILE_HUD_PX, aerialFeedLiftPct, aerialMobileTop, aerialTearing } from './AerialCaption';
import { HUD } from './fx/introCopy';
import { loaderHoldsDoc } from './fx/scroll';

const src = (name: string): string => readFileSync(join(process.cwd(), 'src', 'intro', name), 'utf8');
const CSS = src('intro.css');
/** The body of the stylesheet's `@media (max-width: 1239.98px)` block that holds `needle`. */
function mobileBlockWith(needle: string): string {
  const open = '@media (max-width: 1239.98px) {';
  for (let i = CSS.indexOf(open); i >= 0; i = CSS.indexOf(open, i + 1)) {
    let depth = 0;
    let end = -1;
    for (let k = i + open.length - 1; k < CSS.length; k += 1) {
      if (CSS[k] === '{') depth += 1;
      else if (CSS[k] === '}') { depth -= 1; if (depth === 0) { end = k; break; } }
    }
    const body = CSS.slice(i, end + 1);
    if (body.includes(needle)) return body;
  }
  return '';
}

describe('ERRATA 04:40 (b) — the document under the loader takes no focus', () => {
  it('is whole in the server render and the first client render, where the visit has not started', () => {
    expect(loaderHoldsDoc({ started: false, skipLoader: false, released: false })).toBe(false);
    expect(loaderHoldsDoc({ started: false, skipLoader: true, released: false })).toBe(false);
  });
  it('is held from the start of the visit until the loader lets go', () => {
    expect(loaderHoldsDoc({ started: true, skipLoader: false, released: false })).toBe(true);
    expect(loaderHoldsDoc({ started: true, skipLoader: false, released: true })).toBe(false);
  });
  it('is never held where there is no loader (?shot)', () => {
    expect(loaderHoldsDoc({ started: true, skipLoader: true, released: false })).toBe(false);
    expect(loaderHoldsDoc({ started: true, skipLoader: true, released: true })).toBe(false);
  });
  it('holds the ladder and the flow, and neither the skip link, the loader nor the nav card', () => {
    const tsx = src('IntroExperience.tsx');
    expect(tsx).toMatch(/const docHeld = loaderHoldsDoc\(/);
    expect(tsx).toMatch(/data-r-ladder="" inert=\{docHeld\}/);
    expect(tsx).toMatch(/data-r-flow="" inert=\{docHeld\}/);
    expect(tsx.match(/inert=\{docHeld\}/g)).toHaveLength(2);
    // The three that stay focusable are siblings set BEFORE the held document, not inside it.
    const ladderAt = tsx.indexOf('data-r-ladder=""');
    for (const tag of ['<SkipLink', '<Loader', '<NavCard']) {
      const at = tsx.indexOf(tag);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(ladderAt);
    }
    // Let go on the cue that unlocks the scroll, and on the short loader's `done`.
    expect(tsx.match(/setReleased\(true\)/g)).toHaveLength(2);
  });
});

describe('ERRATA 19:04 — the mobile aerial caption docks under the HUD tape, not behind it', () => {
  it('sets its top 8 px below the tape for any hole', () => {
    expect(AERIAL_HUD_GAP_PX).toBe(8);
    for (const top of [0, 64, 71.5]) {
      const hudBottom = top + MOBILE_HUD_PX.top + MOBILE_HUD_PX.height;
      expect(aerialMobileTop(top) - hudBottom).toBe(AERIAL_HUD_GAP_PX);
    }
    expect(aerialMobileTop(64)).toBe(110);   // 390 × 844: hole top 64, tape 74 – 102, caption from 110
  });
  it('feeds in from the tape\'s bottom edge on mobile, never from behind it, and by 18 % on desktop', () => {
    expect(AERIAL_FEED_LIFT_PCT).toBe(-18);
    expect(aerialFeedLiftPct(false, 178)).toBe(-18);
    // 178 px card (390 × 844): the lift is the 8 px gap, so its top edge starts ON the tape's bottom edge
    const lift = aerialFeedLiftPct(true, 178);
    expect((lift / 100) * 178).toBeCloseTo(-AERIAL_HUD_GAP_PX, 9);
    for (const h of [120, 178, 240, 400]) {
      const startTop = aerialMobileTop(64) + (aerialFeedLiftPct(true, h) / 100) * h;
      expect(startTop).toBeGreaterThanOrEqual(64 + MOBILE_HUD_PX.top + MOBILE_HUD_PX.height - 1e-9);
    }
    // a card too short for 8 px to be under 18 % keeps the desktop lift, and an unmeasured card too
    expect(aerialFeedLiftPct(true, 30)).toBe(-18);
    expect(aerialFeedLiftPct(true, 0)).toBe(-18);
  });
  it("assumes the tape's px that intro.css sets below 1240", () => {
    const hud = mobileBlockWith('.r-hud-tape');
    expect(hud).toContain(`top: calc(var(--r-win-t) + ${MOBILE_HUD_PX.top}px);`);
    expect(hud).toMatch(new RegExp(`\\.r-hud-tape \\{[^}]*height: ${MOBILE_HUD_PX.height}px;`));
  });
});

describe('ERRATA 04:34 — the mobile caption is torn out OVER the HUD tape it hangs under', () => {
  it('counts as tearing strictly between rest and hidden', () => {
    expect(aerialTearing(0)).toBe(false);       // hanging: the hole layer's own z, under the tape
    expect(aerialTearing(1)).toBe(false);       // ended hidden (autoAlpha 0): nothing left to lift
    for (const p of [1e-6, 0.39, 0.75, 0.999, 1 - 1e-9]) expect(aerialTearing(p)).toBe(true);
    // a jump pins the timeline at 0 or 1, never outside it
    expect(aerialTearing(-0.1)).toBe(false);
    expect(aerialTearing(1.1)).toBe(false);
  });
  it('lifts its own hole layer one layer over the HUD, under the nav card, on the mobile artboard only', () => {
    const tsx = src('AerialCaption.tsx');
    expect(tsx).toContain(
      '@media (max-width: 1239.98px){.r-hole-layer[data-torn="tearing"]{z-index:calc(var(--r-z-hud,14) + 1) !important}}',
    );
    // the one rule that names the attribute, so no desktop width ever reads it
    expect(tsx.match(/\.r-hole-layer\[data-torn/g)).toHaveLength(1);
    expect(tsx).toContain("if (tearing) layer.dataset.torn = 'tearing'; else delete layer.dataset.torn;");
    const z = (name: string): number => Number(new RegExp(`--r-z-${name}: (\\d+);`).exec(CSS)?.[1]);
    expect(z('hud')).toBe(14);
    expect(z('hud') + 1).toBeLessThan(z('nav'));
    // HoleLayer is the element that carries the class, with its resting z inline
    expect(src('Marginalia.tsx')).toMatch(/className="r-hole-layer" style=\{\{[^}]*zIndex: z,/);
  });
});

describe('ERRATA 04:33 — the slit line clears the HUD tapes, and its tick clears its label', () => {
  const rule = (sel: string): string => {
    const at = CSS.indexOf(`\n${sel} {`);
    return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}', at));
  };
  it("is inset on the desktop row by each tape's measured width", () => {
    const slit = rule('.r-slit');
    expect(slit).toMatch(/left: calc\([^;]*var\(--r-slit-tl, 0px\)[^;]*\);/);
    expect(slit).toMatch(/right: calc\([^;]*var\(--r-slit-tr, 0px\)[^;]*\);/);
    const tsx = src('CutSlit.tsx');
    expect(tsx).toContain("SLIT_TAPE_VAR = { L: '--r-slit-tl', R: '--r-slit-tr' }");
    expect(tsx).toContain('new ResizeObserver(');
  });
  it('seats the mobile line from the hole\'s own two edges, 8 px clear of the tape at every hole height', () => {
    const m = mobileBlockWith('.r-slit {');
    // the lower of: N u_m under the hole's bottom edge, or K px under its top edge
    const seat = /top: max\(calc\(100% - var\(--r-win-b\) \+ (\d+) \* var\(--u\)\), calc\(var\(--r-win-t\) \+ (\d+)px\)\);/.exec(m);
    expect(seat).not.toBeNull();
    const underBottomU = Number(seat?.[1]);
    const underTopPx = Number(seat?.[2]);
    expect(underBottomU).toBe(14);
    // 46 px: the tape's 10 px + 28 px, and the 8 px of air the aerial caption keeps under it too.
    expect(underTopPx).toBe(MOBILE_HUD_PX.top + MOBILE_HUD_PX.height + AERIAL_HUD_GAP_PX);
    expect(underTopPx).toBe(46);
    // the ramp it used to read is 72 DESKTOP u (14.6 px on a 390 px phone): the mobile seat no longer reads it
    expect(m.slice(m.indexOf('.r-slit {'), m.indexOf('}', m.indexOf('.r-slit {')))).not.toContain('--r-win-open');
    // The same arithmetic the stylesheet does, for every hole height on three phone widths and a tablet.
    for (const vw of [360, 390, 430, 1100]) {
      const um = vw / 390;
      for (const shutY of [256, 422]) {
        let prevTop = Number.NaN;
        for (let holeH = 400; holeH >= 0; holeH -= 0.5) {
          const holeTop = shutY - holeH / 2;
          const holeBottom = shutY + holeH / 2;
          const tapeBottom = holeTop + MOBILE_HUD_PX.top + MOBILE_HUD_PX.height;
          const lineTop = Math.max(holeBottom + underBottomU * um, holeTop + underTopPx);
          expect(lineTop - tapeBottom).toBeGreaterThanOrEqual(AERIAL_HUD_GAP_PX - 1e-9);
          expect(lineTop).toBeGreaterThanOrEqual(holeBottom + underBottomU * um - 1e-9);
          // no jump: a 0.5 px change in the hole never moves the line by more than that
          if (!Number.isNaN(prevTop)) expect(Math.abs(lineTop - prevTop)).toBeLessThanOrEqual(0.5 + 1e-9);
          prevTop = lineTop;
        }
        // shut: one row under the tape, 46 px under the shut line
        expect(prevTop).toBe(shutY + underTopPx);
      }
      // open by more than 46 px − 14 u_m, the line is where it always was: 14 u_m under the bottom edge
      const holeH = underTopPx - underBottomU * um + 0.01;
      expect(Math.max(holeH + underBottomU * um, underTopPx)).toBeCloseTo(holeH + underBottomU * um, 9);
    }
  });
  it('sets the label first and runs the tick on the rule after it', () => {
    const tsx = src('CutSlit.tsx');
    const k = tsx.indexOf('className="r-slit-k"');
    const r = tsx.indexOf('className="r-slit-rule"');
    const t = tsx.indexOf('className="r-slit-tick"');
    expect(k).toBeGreaterThan(0);
    expect(r).toBeGreaterThan(k);
    expect(t).toBeGreaterThan(r);
    expect(rule('.r-slit-k')).toContain('flex: none;');
    expect(rule('.r-slit-rule')).toContain('flex: 1 1 0;');
  });
});

describe('ERRATA 04:30 (amended 2026-12-06 21:36) — the HUD figure keeps the word LIVE', () => {
  it('in its chip, which never locks; the LOCKED chip and the figure\'s stand-in tag are retired', () => {
    expect(HUD.chip.live).toBe('LIVE');
    expect('locked' in HUD).toBe(false);
    expect('liveTag' in HUD).toBe(false);
    expect(CSS).not.toContain('.r-hud-tag');
    expect(CSS).not.toContain('data-locked');
    // control: the chip's own rules are still there to be read
    expect(CSS).toContain('.r-hud-chip[data-phase="cache"] .r-hud-dot');
  });
});
