/**
 * src/stage/timeline/chapters.test.ts — the two numbers in `chapters.ts` that a frame cannot
 * show you. Added at the Wave 1b-b merge, because `overshoot()` shipped as a NO-OP and nothing
 * on the branch could have caught it: the hinge still rose, it just never went past its final
 * angle, so §3.2's "8 % overshoot" and "12 % overshoot" were invisible rather than wrong.
 */
import { describe, expect, it } from 'vitest';
import { STAGGER } from '@/design/tokens';
import { POP_DUR, POP_STAGGER, POP_T0 } from '../kit/candles';
import { CANDLE_COUNT, FIRST_TOUCH } from '../story';
import type { World } from '../types';
import {
  BOARD_OVERSHOOT, CANDLE_31_T, CANDLE_END_T, CANDLE_POP_DUR, CANDLE_STAGGER, CANDLE_T0, GATE_OVERSHOOT,
  buildWorldTimeline, overshoot,
} from './chapters';
import { createLadder } from './ladder';

/** The curve's maximum and where it falls, on a fine grid of its own u. */
function peak(o: number): { max: number; at: number } {
  let max = -Infinity;
  let at = 0;
  for (let i = 0; i <= 200_000; i += 1) {
    const u = i / 200_000;
    const k = overshoot(u, o);
    if (k > max) { max = k; at = u; }
  }
  return { max, at };
}

describe('overshoot() — DESIGN §3.2\'s hinge follow-through', () => {
  it('pins the two authored overshoots', () => {
    expect(GATE_OVERSHOOT).toBe(0.08);
    expect(BOARD_OVERSHOOT).toBe(0.12);
  });

  it('lands k(0) = 0 and k(1) = 1 exactly, so neither endpoint moves', () => {
    for (const o of [0, GATE_OVERSHOOT, BOARD_OVERSHOOT]) {
      expect(overshoot(0, o), `k(0) at o ${o}`).toBe(0);
      expect(overshoot(1, o), `k(1) at o ${o}`).toBe(1);
      // And it clamps rather than extrapolating, which is what makes it safe as an ease.
      expect(overshoot(-0.5, o)).toBe(0);
      expect(overshoot(1.5, o)).toBe(1);
    }
  });

  /**
   * THE REGRESSION THIS FILE EXISTS FOR. The shipped curve was `rise + o · sin(πt)(1 − t)`,
   * whose maximum is EXACTLY 1.0 at u = 1 for both values — measured over 1 000 001 samples —
   * because the bump peaks near u 0.3 where the rise is still low and has decayed to nothing
   * by the time the rise approaches 1. The assertion below fails on that curve.
   */
  it('actually overshoots: the peak is 1 + o, not 1', () => {
    const g = peak(GATE_OVERSHOOT);
    const b = peak(BOARD_OVERSHOOT);
    expect(g.max).toBeCloseTo(1 + GATE_OVERSHOOT, 5);
    expect(b.max).toBeCloseTo(1 + BOARD_OVERSHOOT, 5);
    // Strictly past the final angle, which is the clause "overshoot" means.
    expect(g.max).toBeGreaterThan(1);
    expect(b.max).toBeGreaterThan(1);
    // The bigger overshoot peaks higher, and both peak INSIDE the move rather than at its end.
    expect(b.max).toBeGreaterThan(g.max);
    for (const p of [g, b]) {
      expect(p.at).toBeGreaterThan(0.4);
      expect(p.at).toBeLessThan(0.8);
    }
    // o = 0 is the plain smooth rise and must not overshoot at all.
    expect(peak(0).max).toBe(1);
  });

  it('rises monotonically to the peak and settles monotonically after it', () => {
    for (const o of [GATE_OVERSHOOT, BOARD_OVERSHOOT]) {
      const { at } = peak(o);
      let prev = -Infinity;
      for (let u = 0; u <= at; u += 0.001) {
        const k = overshoot(u, o);
        expect(k, `rise at u ${u.toFixed(3)}`).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = k;
      }
      prev = Infinity;
      for (let u = at; u <= 1; u += 0.001) {
        const k = overshoot(u, o);
        expect(k, `settle at u ${u.toFixed(3)}`).toBeLessThanOrEqual(prev + 1e-12);
        prev = k;
      }
    }
  });
});

describe('chapters.ts — DESIGN §1.3 / §4.8 schedules', () => {
  it('keeps the candle schedule: T0 28.4, the snap at 31.3, and ONE stagger everywhere', () => {
    expect(CANDLE_T0).toBe(28.4);
    expect(CANDLE_31_T).toBe(31.3);
    expect(CANDLE_POP_DUR).toBe(0.25);
    // ERRATA 2026-12-03 18:22: 0.0854, not §4.8's printed 0.094 — and every consumer reads it
    // from tokens.ts, so the prop and the timeline cannot drift apart again.
    expect(STAGGER.candle).toBe(0.0854);
    expect(CANDLE_STAGGER).toBe(STAGGER.candle);
    expect(POP_STAGGER).toBe(STAGGER.candle);
    expect(POP_T0).toBe(CANDLE_T0);
    expect(POP_DUR).toBe(CANDLE_POP_DUR);
  });

  /**
   * THE FIXED SCHEDULE. At the Wave 1b-b merge this case RECORDED §4.8's inversion: at a 0.094
   * stagger candle 31 started popping at 28.4 + 31 × 0.094 = 31.314, 14 ms AFTER the target
   * ribbon's snap at T 31.3 that it is supposed to cause, and landed 264 ms after it. The
   * orchestrator ruled the stagger the free variable (ERRATA 2026-12-03 18:22), because the
   * result print and B4's hold are timed off the snap. Set STAGGER.candle back to 0.094 and
   * every assertion below that names candle 31 fails.
   */
  it('candle 31 pops T 31.0474 → 31.2974 and lands BEFORE the T 31.3 snap it causes', () => {
    const pop31 = CANDLE_T0 + FIRST_TOUCH * CANDLE_STAGGER;
    const land31 = pop31 + CANDLE_POP_DUR;
    expect(FIRST_TOUCH).toBe(31);
    expect(pop31).toBeCloseTo(31.0474, 10);
    expect(land31).toBeCloseTo(31.2974, 10);
    expect(land31).toBeLessThan(CANDLE_31_T);
    // 2.6 ms of daylight between the candle landing and the ribbon snapping, not −14 ms.
    expect((CANDLE_31_T - land31) * 1000).toBeCloseTo(2.6, 6);
    // Candle 0 still pops exactly at §4.8's T 28.4.
    expect(CANDLE_T0 + 0 * CANDLE_STAGGER).toBe(28.4);
  });

  it('candle 39 lands at T 31.9806, inside B4\'s hold on both ladders', () => {
    const land39 = CANDLE_T0 + (CANDLE_COUNT - 1) * CANDLE_STAGGER + CANDLE_POP_DUR;
    expect(CANDLE_COUNT).toBe(40);
    expect(land39).toBeCloseTo(31.9806, 10);
    expect(CANDLE_END_T).toBeCloseTo(land39, 12);
    for (const mode of ['desktop', 'mobile'] as const) {
      const hold = createLadder(mode).chapters.find((c) => c.id === '4b');
      expect(hold, `${mode} 4b`).toBeDefined();
      if (!hold) continue;
      expect(hold.t0).toBe(28.2);
      expect(hold.t1).toBe(32.4);
      expect(CANDLE_T0).toBeGreaterThanOrEqual(hold.t0);
      expect(land39).toBeLessThanOrEqual(hold.t1);
    }
  });

  /**
   * The world timeline is the one production caller of `setPopped`, so the schedule has to
   * survive it. It used to end the candle tween at T0 + 40 × stagger — the 41st candle's
   * START — and a finished tween holds its last value, so candles 38 and 39 froze part-grown.
   */
  it('the world timeline drives setPopped through the END of candle 39\'s pop', () => {
    const seen: number[] = [];
    const candles = { setPopped: (T: number) => { seen.push(T); }, setOutcomeInk: () => {} };
    const world = { parts: {} } as unknown as World;
    const tl = buildWorldTimeline(world, createLadder('desktop'), { candles });
    expect((tl.data as { skipped: string[] }).skipped).not.toContain('candles.setPopped');

    tl.time(CANDLE_31_T);
    expect(seen.at(-1)).toBeCloseTo(CANDLE_31_T, 9);
    tl.time(40);
    const last = seen.at(-1) ?? 0;
    expect(last).toBeCloseTo(CANDLE_END_T, 9);
    // Candle 39's own pop progress at the last T the prop ever receives: 1, not part-grown.
    const u39 = (last - (CANDLE_T0 + 39 * CANDLE_STAGGER)) / CANDLE_POP_DUR;
    expect(u39).toBeGreaterThanOrEqual(1 - 1e-9);
    tl.kill();
  });
});
