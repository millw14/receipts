/**
 * src/stage/timeline/chapters.test.ts — the two numbers in `chapters.ts` that a frame cannot
 * show you. Added at the Wave 1b-b merge, because `overshoot()` shipped as a NO-OP and nothing
 * on the branch could have caught it: the hinge still rose, it just never went past its final
 * angle, so §3.2's "8 % overshoot" and "12 % overshoot" were invisible rather than wrong.
 */
import { describe, expect, it } from 'vitest';
import { BOARD_OVERSHOOT, CANDLE_31_T, CANDLE_STAGGER, CANDLE_T0, GATE_OVERSHOOT, overshoot } from './chapters';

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
  it('keeps the candle schedule DESIGN §4.8 states', () => {
    expect(CANDLE_T0).toBe(28.4);
    expect(CANDLE_STAGGER).toBe(0.094);
    expect(CANDLE_31_T).toBe(31.3);
  });

  /**
   * A §4.8 CONFLICT FOUND AT THE WAVE 1b-b MERGE, recorded as arithmetic rather than smoothed
   * over. §4.8 says candles "pop from T 28.4 at a 0.094 path-s stagger", which puts candle 31's
   * own pop at 28.4 + 31 × 0.094 = 31.314, and separately that "at T 31.3 candle 31's high
   * crosses the target" and the ribbon flashes. The snap therefore fires 14 ms BEFORE the
   * candle that causes it starts moving, and 250 ms before it finishes (each pop "scales y from
   * its low over 0.25 path-s", so 31.314 → 31.564). Either the stagger, CANDLE_31_T, or the
   * reading of "crosses" has to move; all three are §4.8's, so this is filed for the
   * orchestrator and not patched here. If the schedule is fixed, this test fails and says so.
   */
  it('RECORDS §4.8\'s 14 ms inversion: candle 31 pops at 31.314, after the 31.3 snap', () => {
    const pop31 = CANDLE_T0 + 31 * CANDLE_STAGGER;
    expect(pop31).toBeCloseTo(31.314, 10);
    expect(pop31).toBeGreaterThan(CANDLE_31_T);
    expect((pop31 - CANDLE_31_T) * 1000).toBeCloseTo(14, 6);
    // The rest of the series is consistent: candle 0 pops exactly at §4.8's T 28.4.
    expect(CANDLE_T0 + 0 * CANDLE_STAGGER).toBe(28.4);
  });
});
