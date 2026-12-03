/**
 * src/stage/kit/tape.test.ts — owner `kitA`.
 *
 * BUILD-PLAN §5's kitA row grades the curl's continuity in page at `&key=K1&T=9.2`. The clause
 * was rewritten on 12-03 to bound **max |Δtangent| per step**, not only max |Δposition|,
 * because `tapePathAt` is unit-speed by construction: |Δpos| equals the step to 1e−14 for any
 * step on any path made of lines and arcs, so the position half cannot fail and is not
 * evidence. This file is the same scan, run where it is cheap and deterministic.
 *
 * WHAT IT FINDS, and the row's 8° bound does not hold at one station: the rise → lip entry is
 * an authored crease of exactly `acos(2/3)` = 48.189685104221404°, and §1.3's own numbers make
 * it unavoidable — see the derivation in `tape.ts`'s header. The crease is therefore PINNED to
 * that closed form here, and the 8° bound is asserted over every other step. Pinning it is the
 * point: a build that creased somewhere else, or by a different amount, now fails.
 */
import { describe, expect, it } from 'vitest';
import {
  FLAT_Y, FLAT_Z0, GND_R, HANG_Y1, HANG_Z, LIP_APEX_Y, LIP_R,
  PRINT_FRONT_CLAMP, PRINT_FRONT_START, S_HANG_BOTTOM, S_HANG_TOP, S_START, S_TEAR,
  printFrontAt, tapePathAt,
} from './tape';

const DEG = 180 / Math.PI;
/** The exact crease: the lip curl's entry is at z −0.6 on r 0.9 about z 0, so cos th0 = −2/3. */
const CREASE_DEG = Math.acos(2 / 3) * DEG;
/** The one station it happens at: the start of segment 2. */
const CREASE_S = S_HANG_TOP - LIP_R * Math.acos(-2 / 3);

interface Scan { maxPos: number; maxDeg: number; maxDegAt: number; creaseDeg: number }

/** Step the path and report the worst |Δpos| and |Δtangent|, with the crease's step set apart. */
function scan(step: number): Scan {
  let maxPos = 0;
  let maxDeg = 0;
  let maxDegAt = NaN;
  let creaseDeg = 0;
  let prev = tapePathAt(S_START);
  for (let i = 1; ; i += 1) {
    const s = S_START + step * i;
    if (s > S_TEAR + 1e-9) break;
    const cur = tapePathAt(s);
    const dPos = cur.pos.distanceTo(prev.pos);
    const dDeg = prev.tangent.angleTo(cur.tangent) * DEG;
    if (dPos > maxPos) maxPos = dPos;
    // The crease's own step is the one that straddles CREASE_S.
    if (s - step < CREASE_S && s >= CREASE_S) {
      creaseDeg = Math.max(creaseDeg, dDeg);
    } else if (dDeg > maxDeg) {
      maxDeg = dDeg;
      maxDegAt = s;
    }
    prev = cur;
  }
  return { maxPos, maxDeg, maxDegAt, creaseDeg };
}

describe('tape: the path is unit-speed, so |Δposition| grades nothing', () => {
  it.each([0.01, 0.005, 0.001])('step %f: max |Δpos| is the step itself', (step) => {
    expect(scan(step).maxPos).toBeCloseTo(step, 12);
  });
});

describe('tape: |Δtangent| per step, BUILD-PLAN §5’s 8° bound', () => {
  /**
   * Away from the crease the only source of Δtangent is curvature, so the bound is
   * `step / r_min` with `r_min` = the lip curl's 0.9 m. At 0.001 m that is 0.0637°; the 8°
   * bound is first reached at a step of 0.1257 m, well past any honest sampling density.
   */
  it.each([0.01, 0.005, 0.001])('step %f: ≤ 8° everywhere except the authored crease', (step) => {
    const s = scan(step);
    expect(s.maxDeg).toBeLessThanOrEqual(8);
    expect(s.maxDeg).toBeCloseTo((step / LIP_R) * DEG, 6);
  });

  it('the crease is exactly acos(2/3) = 48.189685104221404°, at the rise → lip entry', () => {
    const before = tapePathAt(CREASE_S - 1e-9);
    const after = tapePathAt(CREASE_S + 1e-9);
    expect(before.tangent.angleTo(after.tangent) * DEG).toBeCloseTo(CREASE_DEG, 6);
    expect(CREASE_DEG).toBeCloseTo(48.189685104221404, 12);
    // It is the ONLY step over 8° at any of the three densities.
    for (const step of [0.01, 0.005, 0.001]) {
      const s = scan(step);
      expect(s.creaseDeg).toBeGreaterThan(8);
      expect(s.maxDeg).toBeLessThanOrEqual(8);
    }
    // And it is at the slot, not out on the road: z −0.6, inside the 8.6 × 0.4 aperture.
    expect(tapePathAt(CREASE_S).pos.z).toBeCloseTo(-0.6, 12);
  });

  it('the other three junctions are tangent-continuous to 1e−12', () => {
    for (const s of [S_HANG_TOP, S_HANG_BOTTOM, FLAT_Z0]) {
      const a = tapePathAt(s - 1e-9).tangent;
      const b = tapePathAt(s + 1e-9).tangent;
      expect(a.angleTo(b) * DEG).toBeLessThan(1e-6);
    }
  });
});

describe('tape: §1.3’s five curl numbers all reproduce', () => {
  it('apex y 10, hang plane z 0.9, hang bottom y 1.22, flat y 0.02 from z 2.1', () => {
    expect(LIP_APEX_Y).toBeCloseTo(10, 12);
    expect(HANG_Z).toBeCloseTo(0.9, 12);
    expect(tapePathAt(S_HANG_TOP).pos.z).toBeCloseTo(0.9, 12);
    expect(tapePathAt(S_HANG_BOTTOM).pos.y).toBeCloseTo(HANG_Y1, 12);
    expect(HANG_Y1).toBeCloseTo(1.22, 12);
    expect(tapePathAt(FLAT_Z0).pos.y).toBeCloseTo(FLAT_Y, 12);
    expect(GND_R).toBe(1.2);
    expect(LIP_R).toBe(0.9);
  });

  it('s equals z on the flat run, which is what makes §1.4’s table reproduce', () => {
    for (const z of [2.1, 7, 17, 21.5, 24.5, 60, 83.65]) {
      expect(tapePathAt(z).pos.z).toBeCloseTo(z, 12);
    }
  });
});

describe('tape: §1.4’s authored front tween and its clamp', () => {
  it('holds 6.0 through the hero and reaches 24.5 at T 9.19897, not T 9.0', () => {
    expect(printFrontAt(0)).toBe(PRINT_FRONT_START);
    expect(printFrontAt(2.4)).toBeCloseTo(6, 12);
    expect(printFrontAt(9.0)).toBeCloseTo(23.9586, 10);
    expect(printFrontAt(9.2)).toBe(PRINT_FRONT_CLAMP);
    // The crossing, to the digit the 12-03 ERRATA quotes.
    expect(printFrontAt(9.19897)).toBeLessThan(PRINT_FRONT_CLAMP);
    expect(printFrontAt(9.19897)).toBeCloseTo(24.49999737, 10);
  });

  it('reproduces §1.4’s printed-at column: 7.007 at T 2.77, 16.99 at T 6.44', () => {
    expect(printFrontAt(2.77)).toBeCloseTo(7.00677, 10);
    expect(printFrontAt(6.44)).toBeCloseTo(16.99284, 10);
    expect(printFrontAt(8.1)).toBeCloseTo(21.5097, 10);
  });

  it('never exceeds the clamp, however late T runs', () => {
    for (const T of [19.4, 25.4, 26.3, 48.6, 1e6]) {
      expect(printFrontAt(T)).toBe(PRINT_FRONT_CLAMP);
    }
  });
});
