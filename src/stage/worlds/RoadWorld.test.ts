/**
 * src/stage/worlds/RoadWorld.test.ts — the glue RoadWorld owns, measured in node. Owner `road`.
 */
import { describe, expect, it } from 'vitest';
import { KEYS } from '@/stage/camera/keys';
import { printFrontAt } from '@/stage/kit/tape';
import { ANCHOR_ALIASES } from '@/stage/types';
import { FADE, IMPRINT_T, groundFade, raises } from './RoadWorld';

describe('ground fade (ERRATA 01:18 b)', () => {
  it('ends before every desktop key far plane, so the plane never shows a hard edge', () => {
    for (const id of ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'] as const) {
      const far = KEYS[id].far;
      const f = groundFade(far);
      expect(f.end, id).toBeLessThan(far);
      expect(f.start, id).toBeLessThan(f.end);
      expect(f.end, id).toBeLessThanOrEqual(FADE.end);
    }
  });
  it('keeps DESIGN §1.3s 120 → 250 m when the far plane allows it', () => {
    expect(groundFade(420)).toEqual({ start: 120, end: 250 });
  });
  it('a positive control: the unclamped fade WOULD end past K1s far plane', () => {
    expect(FADE.end).toBeGreaterThan(KEYS.K1.far);
  });
});

describe('visibility rules', () => {
  it('the gate and board stand from their rise to the fold, then vanish', () => {
    expect(raises(12).gate).toBe(0);
    expect(raises(15.4).gate).toBe(1);
    expect(raises(22.2).board).toBe(1);
    const after = raises(27.6);
    expect(after.cleared).toBe(true);
    expect(after.gate).toBe(0);
    expect(after.board).toBe(0);
  });

  it('snaps the float tail of the fold at the matrix stop (V 9.2 → T 27.599999…) to flat', () => {
    const T = 9.2 * 3;
    expect(T).not.toBe(27.6); // the float tail is real, or this test proves nothing
    expect(raises(T).gate).toBe(0);
    expect(raises(T).board).toBe(0);
    // Positive control: mid-fold is still standing.
    expect(raises(27.3).gate).toBeGreaterThan(0.4);
  });

  it('the imprint ramps over the slam, contact at 18.9', () => {
    expect(IMPRINT_T).toEqual([18.9, 19.4]);
  });
});

describe('print front', () => {
  it('reads ≈ 15 m at the dive (T 5.7) and clamps at 24.5 m', () => {
    expect(printFrontAt(5.7)).toBeGreaterThan(10);
    expect(printFrontAt(5.7)).toBeLessThan(20);
    expect(printFrontAt(51)).toBeCloseTo(24.5, 6);
  });
});

describe('anchor aliases', () => {
  it('the seven RoadWorld registers', () => {
    expect(Object.keys(ANCHOR_ALIASES).sort()).toEqual(
      ['audHead', 'c31top', 'callerHead', 'pad', 'phone', 'printerSlot', 'spikeTop'],
    );
  });
});
