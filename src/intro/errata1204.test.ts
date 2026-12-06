/**
 * src/intro/errata1204.test.ts — the pure halves of the 2026-12-04 intro rulings. Owner `introfx`.
 *
 *   03:50  the torn card's throw clears the viewport by 48 px (`tearThrowPx`)
 *   03:51  the wallet line is the same string on two rows, key over names (`walletLines`)
 *   04:30  the example call quotes its own numbers, never the live mark (`fx/introCopy`)
 *   04:34  the aerial caption prints over V 14.3 – 14.6 (`aerialPrintLegs`)
 *   04:35  the flat gate and board are not drawn until 0.3 s of T before their raise (`drawnFlat`)
 *   04:40  (a) a `--r-vh` rewrite keeps the reader's V (`keepVPx`, `installRvh().onChange`)
 *
 * The measured halves (px on screen at the opacity cut, opacities, z-index) are the harness's.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLadder } from '@/stage/timeline/ladder';
import { BOARD_DRAW_T, GATE_DRAW_T, drawnFlat, raises } from '@/stage/worlds/RoadWorld';
import { AERIAL_PRINT_V, aerialPrintLegs } from './AerialCaption';
import { TEAR_CLEAR_PX, TEAR_ROT_DEG, tearSwingPx, tearThrowPx } from './BeatCard';
import { walletLines } from './ComposerCard';
import { B1, B2, B3, B4, B5, COMPOSER } from './copy';
import {
  END_OF_ROLL, EXAMPLE, EXAMPLE_CALL, EXAMPLE_DATE, EXAMPLE_TAG, FEEDING, FOOTER_COPY, HUD,
  beatProps, composerExampleLine, exampleData, exampleStory, exampleValues, quotesExample, scorerExampleCaption,
} from './fx/introCopy';
import { RVH_MIN_DH, installRvh, keepVPx } from './fx/scroll';
import { INTRO_SHOT } from '@/stage/types';
import { EXAMPLE_PIN } from '@/stage/exampleCall';

// REPIN (ERRATA 2026-12-06 01:55): the example's numbers are written only in src/stage/exampleCall.ts
// (and its test); here they are derived from it. Entry = the stamp minute's close; the target keeps
// its +8 % (round2, the intro's display convention, REPIN Critic M3).
const ENTRY = EXAMPLE_PIN.stampCandle.c.toFixed(2);
const TP = (Math.round(EXAMPLE_PIN.stampCandle.c * 108) / 100).toFixed(2);
const DAY = EXAMPLE_PIN.stamp.slice(0, 10);

describe('ERRATA 03:50 — the torn card is thrown clear of the viewport', () => {
  it('throws by everything the card paints below the viewport top, plus 48 px', () => {
    // well top 92, tear 480 tall, paper foot overhang 6, shadow 4
    expect(tearThrowPx(92, 480, 6)).toBe(92 + 480 + 6 + 4 + TEAR_CLEAR_PX);
    expect(TEAR_CLEAR_PX).toBe(48);
  });
  it('leaves the lowest painted px at least 48 px above the viewport at the end of the throw', () => {
    for (const [top, h, over] of [[92, 480, 6], [0, 300, 0], [140.5, 612.25, 9.5]] as const) {
      const lowest = top + h + over + 4;
      expect(lowest - tearThrowPx(top, h, over)).toBeLessThanOrEqual(-TEAR_CLEAR_PX);
    }
  });
  it("adds the corner the 4° turn swings down: a left card's far corner, never a right card's", () => {
    expect(TEAR_ROT_DEG).toBe(4);
    expect(tearSwingPx('R', 420)).toBe(0);
    expect(tearSwingPx('L', 420)).toBeCloseTo(420 * Math.sin((4 * Math.PI) / 180), 9);   // 29.3 px
    expect(tearThrowPx(92, 480, 6, tearSwingPx('L', 420)) - tearThrowPx(92, 480, 6)).toBeCloseTo(29.298, 2);
  });
  it('never throws less than the card height + 48, even from a well above the viewport', () => {
    expect(tearThrowPx(-200, 400, 0)).toBeGreaterThanOrEqual(400 + TEAR_CLEAR_PX);
  });
});

describe('ERRATA 03:51 — the wallet line', () => {
  it('is set as its key over its three names, and is the same string again when joined', () => {
    const [a, b] = walletLines(COMPOSER.footer[0]);
    expect(a).toBe('SIGN IN');
    expect(b).toBe('SOLFLARE · PHANTOM · BACKPACK');
    expect(`${a} ${b}`).toBe(COMPOSER.footer[0]);
  });
  it('leaves no separator at the end of a row or at the start of one', () => {
    for (const row of walletLines(COMPOSER.footer[0])) {
      expect(row.trim()).toBe(row);
      expect(row.startsWith('·')).toBe(false);
      expect(row.endsWith('·')).toBe(false);
    }
  });
  it('leaves a line with no list, or with no key before its list, whole', () => {
    expect(walletLines('SIGN IN SOLFLARE')).toEqual(['SIGN IN SOLFLARE', '']);
    expect(walletLines('SOLFLARE · PHANTOM')).toEqual(['SOLFLARE · PHANTOM', '']);
  });
});

describe('ERRATA 04:30 — the example call', () => {
  it('is tagged EXAMPLE with its own date', () => {
    expect(EXAMPLE).toBe('EXAMPLE');
    expect(EXAMPLE_DATE).toBe(DAY);
    expect(EXAMPLE_TAG).toBe(`EXAMPLE · ${DAY}`);
  });
  it("quotes the example's own entry / target / +8.00 % (REPIN: one source, exampleCall.ts)", () => {
    const v = exampleValues(INTRO_SHOT.slot);
    expect(v.mark).toBe(ENTRY);
    expect(v.tp).toBe(TP);
    expect(v.ret).toBe('+8.00%');
    expect(composerExampleLine(v)).toBe(`ENTRY ${ENTRY} · TARGET ${TP} · +8.00%`);
    expect(scorerExampleCaption(v)).toContain(EXAMPLE_TAG);
    expect(scorerExampleCaption(v)).toContain(ENTRY);
    // The candles are the example's real Phoenix one-minute candles now, and the caption says so.
    expect(scorerExampleCaption(v)).toContain('PHOENIX 1-MIN CANDLES');
    expect(scorerExampleCaption(v)).not.toMatch(/ILLUSTRATIVE/);
  });
  it('never computes against the live mark, nor prints the live slot (ERRATA 2026-12-06 01:55)', () => {
    const a = exampleValues(1);
    const b = exampleValues(999_999_999);
    // amended 01:55: the example's slot is the example's, so the cards are the same whatever the feed
    expect(a).toEqual(b);
    expect(a.slot).toBe(EXAMPLE_CALL.slot.toLocaleString('en-US'));
    // positive control: a card on live values prints the live slot it is given
    expect(exampleValues(1, false).slot).not.toBe(exampleValues(999_999_999, false).slot);
    // The stage is fed the example's mark and clock whatever the feed says.
    const live = { ...INTRO_SHOT, solMark: 63.5, at: '2027-01-01T00:00:00.000Z', slot: 7 };
    const d = exampleData(live);
    expect(d.solMark).toBe(EXAMPLE_CALL.mark);
    expect(d.at).toBe(EXAMPLE_CALL.at);
    expect(d.slot).toBe(7);
    expect(exampleStory().tp.toFixed(2)).toBe(TP);
  });
  it('tags every beat card that quotes it, and no other', () => {
    // ERRATA 2026-12-06 01:55: B2's SLOT row prints the example's slot, so B2 is tagged too
    expect([B1, B2, B3, B4, B5].map((b) => quotesExample(b))).toEqual([false, true, true, true, false]);
    expect([B1, B2, B3, B4, B5].map((b) => quotesExample(b, false))).toEqual([false, false, true, true, false]);
    const v = exampleValues(INTRO_SHOT.slot);
    const tagOf = (b: typeof B1 | typeof B2 | typeof B3 | typeof B4 | typeof B5) => beatProps(b, 'R', '1a', '1b', v, null).example;
    expect(tagOf(B3)).toBe(EXAMPLE_TAG);
    expect(tagOf(B4)).toBe(EXAMPLE_TAG);
    expect(tagOf(B2)).toBe(EXAMPLE_TAG);
    expect(tagOf(B1)).toBeUndefined();
    expect(tagOf(B5)).toBeUndefined();
    // and the rows a tagged card prints are the example's numbers
    const rows = [B2, B3, B4].flatMap((b) => beatProps(b, 'R', '1a', '1b', v, null).lines.map((l) => l.value)).join(' | ');
    expect(rows).not.toMatch(/\{[a-z0-9]+\}/i);
  });
  it("says LIVE beside the HUD's live mark and STALE beside a cache answer's (the chip, at every T: ERRATA 2026-12-06 21:36)", () => {
    expect(HUD.chip.live).toBe('LIVE');
    expect(HUD.chip.cache).toBe('STALE');
  });
});

describe('ERRATA 04:33 / 04:40 (d) — the two new printed lines', () => {
  it('are FEEDING PAPER and END OF ROLL', () => {
    expect(FEEDING).toBe('FEEDING PAPER');
    expect(END_OF_ROLL).toBe('END OF ROLL');
    expect(FOOTER_COPY.endOfRoll).toBe('END OF ROLL');
  });
  it('04:33: every feed cut keeps its 0.4 V, on the desktop and the mobile ladder', () => {
    for (const mode of ['desktop', 'mobile'] as const) {
      const cuts = createLadder(mode).chapters.filter((c) => c.cut);
      expect(cuts.map((c) => c.id)).toEqual(['4c', '5c', '7c']);
      for (const c of cuts) expect(c.v1 - c.v0).toBeCloseTo(0.4, 9);
    }
  });
});

describe('ERRATA 04:34 — the aerial caption prints over V 14.3 – 14.6', () => {
  const ladder = createLadder('desktop');
  const legs = aerialPrintLegs();
  it('is authored as that window', () => {
    expect(AERIAL_PRINT_V).toEqual([14.3, 14.6]);
  });
  it('covers the window exactly, chapter by chapter, in order', () => {
    let v = AERIAL_PRINT_V[0];
    let share = 0;
    for (const leg of legs) {
      const c = ladder.chapters.find((x) => x.id === leg.ch);
      expect(c).toBeDefined();
      if (!c) continue;
      const span = c.v1 - c.v0;
      expect(c.v0 + leg.range[0] * span).toBeCloseTo(v, 6);
      v = c.v0 + leg.range[1] * span;
      share += leg.share;
    }
    expect(v).toBeCloseTo(AERIAL_PRINT_V[1], 6);
    expect(share).toBeCloseTo(1, 6);
  });
  it('gives each chapter the share of the print its V span is', () => {
    const total = AERIAL_PRINT_V[1] - AERIAL_PRINT_V[0];
    for (const leg of legs) {
      const c = ladder.chapters.find((x) => x.id === leg.ch);
      if (!c) continue;
      expect(leg.share).toBeCloseTo(((leg.range[1] - leg.range[0]) * (c.v1 - c.v0)) / total, 6);
    }
  });
  it('ends before the hold does, so the caption holds printed through V 15.0', () => {
    const last = legs[legs.length - 1];
    expect(last.ch).toBe('6h');
    expect(last.range[1]).toBeLessThan(1);
  });
});

describe('ERRATA 04:35 — the flat gate and board are not drawn ahead of their raise', () => {
  it('draws each from 0.3 s of T before its raise starts', () => {
    expect(GATE_DRAW_T).toBe(13.3);
    expect(BOARD_DRAW_T).toBe(20.7);
    // the raise starts where `raises` first leaves 0
    expect(raises(13.6).gate).toBe(0);
    expect(raises(13.61).gate).toBeGreaterThan(0);
    expect(raises(21.0).board).toBe(0);
    expect(raises(21.01).board).toBeGreaterThan(0);
    expect(13.6 - GATE_DRAW_T).toBeCloseTo(0.3, 9);
    expect(21.0 - BOARD_DRAW_T).toBeCloseTo(0.3, 9);
  });
  it('is off before, on from the draw T', () => {
    expect(drawnFlat(0)).toEqual({ gate: false, board: false });
    expect(drawnFlat(13.29)).toEqual({ gate: false, board: false });
    expect(drawnFlat(13.3)).toEqual({ gate: true, board: false });
    expect(drawnFlat(20.69)).toEqual({ gate: true, board: false });
    expect(drawnFlat(20.7)).toEqual({ gate: true, board: true });
  });
  it('changes visibility only: the raise curve is what it was', () => {
    expect(raises(14.5).gate).toBeCloseTo(0.5, 6);
    expect(raises(21.6).board).toBeCloseTo(0.5, 6);
    expect(raises(27.6)).toEqual({ gate: 0, board: 0, cleared: true });
  });
});

describe('ERRATA 04:40 (a) — a --r-vh rewrite keeps the reader on their V', () => {
  const totalV = createLadder('desktop').totalV;
  it('on the ladder, the same V in the new height', () => {
    // V 8 at 900 px → V 8 at 1100 px
    expect(keepVPx(8 * 900, 900, 1100, totalV)).toBeCloseTo(8 * 1100, 6);
    expect(keepVPx(4.056 * 900, 900, 720, totalV) / 720).toBeCloseTo(4.056, 6);
  });
  it('past the ladder, the px scrolled into the flow are kept', () => {
    const y = totalV * 900 + 640;
    expect(keepVPx(y, 900, 1100, totalV)).toBeCloseTo(totalV * 1100 + 640, 6);
  });
  it('is continuous where the ladder meets the flow', () => {
    const at = keepVPx(totalV * 900, 900, 1100, totalV);
    const past = keepVPx(totalV * 900 + 0.001, 900, 1100, totalV);
    expect(past - at).toBeLessThan(0.01);
  });
  it('leaves the top, an unchanged height and a nonsense height alone', () => {
    expect(keepVPx(0, 900, 1100, totalV)).toBe(0);
    expect(keepVPx(3000, 900, 900, totalV)).toBe(3000);
    expect(keepVPx(3000, 0, 900, totalV)).toBe(3000);
    expect(keepVPx(-5, 900, 1100, totalV)).toBe(0);
  });

  describe('installRvh().onChange', () => {
    afterEach(() => { vi.unstubAllGlobals(); });
    function stub(w: number, h: number) {
      const props = new Map<string, string>();
      const listeners = new Set<() => void>();
      const win = {
        innerWidth: w,
        innerHeight: h,
        addEventListener: (_: string, fn: () => void) => { listeners.add(fn); },
        removeEventListener: (_: string, fn: () => void) => { listeners.delete(fn); },
      };
      vi.stubGlobal('window', win);
      vi.stubGlobal('document', {
        documentElement: { style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) } },
      });
      return { win, props, resize: (nw: number, nh: number) => { win.innerWidth = nw; win.innerHeight = nh; for (const fn of [...listeners]) fn(); } };
    }
    it('fires on a height change of 120 px or more, with the new and the old px, and not under it', () => {
      const env = stub(1440, 900);
      const rvh = installRvh();
      const seen: Array<[number, number]> = [];
      const off = rvh.onChange((next, prev) => { seen.push([next, prev]); });
      expect(seen).toEqual([]);                           // never on the first write
      env.resize(1440, 900 + RVH_MIN_DH - 1);             // the URL bar
      expect(seen).toEqual([]);
      expect(rvh.px()).toBe(900);
      env.resize(1440, 900 + RVH_MIN_DH);
      expect(seen).toEqual([[1020, 900]]);
      expect(env.props.get('--r-vh')).toBe('1020px');
      env.resize(1280, 1020);                             // a width change at the same height rewrites, V unchanged
      expect(seen).toEqual([[1020, 900]]);
      off();
      env.resize(1280, 700);
      expect(seen).toEqual([[1020, 900]]);
      rvh.dispose();
    });
  });
});
