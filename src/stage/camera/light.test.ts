/**
 * src/stage/camera/light.test.ts — owner `cam`. ERRATA 2026-12-04 22:20 "Colour pop": "the sun's
 * crossing of the board's plane happens while the board moves (T 21.0 – 22.2) or as it locks
 * (T 24.2 – 24.6), never across a held frame; one wheel notch never flips the gate and board from
 * violet shade to lit paper". Graded on the shipped `sunAt` / `azimuthClock` (AZ_PIN), with the
 * 03:43 c clock as the positive control.
 */
import { describe, expect, it } from 'vitest';
import {
  AZ_0, AZ_1, AZ_PIN, AZ_PLANE_DRIFT_T, azimuthClock, DRIFT_T0, DRIFT_T1, driftEase, sunAt, sunDirection,
} from './light';

const BOARD_RISE: [number, number] = [21.0, 22.2];
const BOARD_LOCK: [number, number] = [24.2, 24.6];
/** One wheel notch: 72 CSS px of scroll at 1440 × 900, where T = scroll / 300. */
const NOTCH_T = 72 / 300;

const driftAz = (d: number) => AZ_0 + (AZ_1 - AZ_0) * driftEase(Math.min(Math.max((d - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
/** The InkPaper terminator on a +Z face: smoothstep(.105, .125) of N·L = −cos(el)·cos(az). */
function mixAt(az: number, el: number): number {
  const r = Math.PI / 180;
  const nl = -Math.cos(el * r) * Math.cos(az * r);
  const u = Math.min(Math.max((nl - 0.105) / 0.02, 0), 1);
  return u * u * (3 - 2 * u);
}
const mixOn = (clock: (T: number) => number) => (T: number) => mixAt(driftAz(clock(T)), sunAt(T).elevDeg);

function firstAt(f: (T: number) => number, level: number, from: number, to: number): number {
  for (let T = from; T < to; T += 0.0005) if (f(T) < level && f(T + 0.0005) >= level) return T;
  return Number.NaN;
}
function worstNotch(f: (T: number) => number, from: number, to: number): number {
  let worst = 0;
  for (let T = from; T < to; T += 0.005) worst = Math.max(worst, Math.abs(f(T + NOTCH_T) - f(T)));
  return worst;
}
/** Every T in [from, to) where the azimuth crosses −90° (the sun in the board's plane). */
function planeCrossings(clock: (T: number) => number, from: number, to: number): number[] {
  const out: number[] = [];
  for (let T = from; T < to; T += 0.0005) {
    const a = driftAz(clock(T)) + 90;
    const b = driftAz(clock(T + 0.0005)) + 90;
    if (Math.sign(a) !== Math.sign(b)) out.push(T);
  }
  return out;
}

/** POSITIVE CONTROL: AZ_PIN as ERRATA 03:43 c shipped it (no plane knot), the same Hermite law. */
function clock0343(T: number): number {
  const lead = 20.7, dwell = [22.2, 23.5], band = [24.25, 24.8], t0 = 24.0, at = 25.6, cut = AZ_PIN.cut;
  const h = (s: number, p0: number, p1: number, m0: number, m1: number) =>
    (2 * s ** 3 - 3 * s ** 2 + 1) * p0 + (s ** 3 - 2 * s ** 2 + s) * m0 + (-2 * s ** 3 + 3 * s ** 2) * p1 + (s ** 3 - s ** 2) * m1;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  const slow = (band[1] - band[0]) / (dwell[1] - dwell[0]);
  if (T < dwell[0]) { const L = dwell[0] - lead; return h((T - lead) / L, lead, band[0], L, slow * L); }
  if (T <= dwell[1]) return band[0] + slow * (T - dwell[0]);
  const L = t0 - dwell[1];
  return h((T - dwell[1]) / L, band[1], at, slow * L, 0);
}

describe('AZ_PIN — ERRATA 2026-12-04 22:20, colour pop', () => {
  it('AZ_PLANE_DRIFT_T is where the drift puts the sun in the ±Z faces\' plane (az −90°, no z component)', () => {
    expect(AZ_PLANE_DRIFT_T).toBeCloseTo(22.7868, 4);
    expect(driftAz(AZ_PLANE_DRIFT_T)).toBeCloseTo(-90, 9);
    expect(Math.abs(sunDirection(-90, 25).z)).toBeLessThan(1e-12);
  });

  it('the sun crosses the board\'s plane exactly once, at T 21.7, while the board rises', () => {
    const x = planeCrossings(azimuthClock, 0, 51);
    expect(x.length).toBe(1);
    expect(x[0]).toBeGreaterThan(BOARD_RISE[0]);
    expect(x[0]).toBeLessThan(BOARD_RISE[1]);
    expect(azimuthClock(AZ_PIN.plane.T)).toBeCloseTo(AZ_PLANE_DRIFT_T, 12);
    expect(sunAt(AZ_PIN.plane.T).azDeg).toBeCloseTo(-90, 9);
  });

  it('the gate and board go from violet to lit paper as the board locks, never in one wheel notch', () => {
    const mix = mixOn(azimuthClock);
    const t10 = firstAt(mix, 0.1, 22.3, 27);
    const t50 = firstAt(mix, 0.5, 22.3, 27);
    const t90 = firstAt(mix, 0.9, 22.3, 27);
    // The mix itself: 24.1625 / 24.3595 / 24.5570, inside the lock's 24.2 – 24.6 but for its first
    // 0.04 T (weighted to L*, as light.ts models it: 24.180 / 24.390 / 24.575; rendered on the board
    // face at 1440 × 900: 24.213 / 24.421 / 24.586).
    expect(t10).toBeCloseTo(24.1625, 3);
    expect(t50).toBeCloseTo(24.3595, 3);
    expect(t90).toBeCloseTo(24.557, 3);
    expect(t10).toBeGreaterThan(BOARD_LOCK[0] - 0.04);
    expect(t90).toBeLessThan(BOARD_LOCK[1]);
    expect(mix(BOARD_RISE[1])).toBe(0);
    expect(mix(25.6)).toBe(1);
    // No 72 px of scroll carries the whole flip: 53 % of the mix at most (the rendered board face's
    // L* reads 58 %).
    const w = worstNotch(mix, 20, 27.5);
    expect(w).toBeLessThan(0.6);
    expect(w).toBeCloseTo(0.53, 2);
  });

  it('POSITIVE CONTROL: 03:43 c\'s clock walks the flip on the still board (T 22.2 – 24.2) and the instrument fails it', () => {
    const mix = mixOn(clock0343);
    const t50 = firstAt(mix, 0.5, 20, 27);
    expect(t50).toBeGreaterThan(BOARD_RISE[1]);
    expect(t50).toBeLessThan(BOARD_LOCK[0]);
    expect(t50).toBeCloseTo(22.682, 3);
    // Its plane crossing sat in the rise (T 21.514), where the shipped clock keeps one.
    const x = planeCrossings(clock0343, 0, 51);
    expect(x.length).toBe(1);
    expect(x[0]).toBeCloseTo(21.514, 3);
  });

  it('the clock is monotone, C0 but for the cut, T itself outside lead … cut, and held at `at` from t0', () => {
    let prev = -Infinity;
    for (let T = 0; T < 51; T += 0.001) {
      const c = azimuthClock(T);
      expect(c).toBeGreaterThanOrEqual(prev - 1e-12);
      if (Math.abs(T - AZ_PIN.cut) > 0.002) expect(Math.abs(azimuthClock(T + 0.001) - c)).toBeLessThan(0.01);
      if (T <= AZ_PIN.lead || T >= AZ_PIN.cut) expect(c).toBe(T);
      if (T >= AZ_PIN.t0 && T < AZ_PIN.cut) expect(c).toBe(AZ_PIN.at);
      prev = c;
    }
    // C1 at the plane knot and at both ends of the dwell.
    const slope = (T: number) => (azimuthClock(T + 1e-6) - azimuthClock(T - 1e-6)) / 2e-6;
    expect(slope(AZ_PIN.plane.T)).toBeCloseTo(AZ_PIN.plane.slope, 4);
    const slow = (AZ_PIN.band[1] - AZ_PIN.band[0]) / (AZ_PIN.dwell[1] - AZ_PIN.dwell[0]);
    expect(slope(AZ_PIN.dwell[0])).toBeCloseTo(slow, 4);
    expect(slope(AZ_PIN.dwell[1])).toBeCloseTo(slow, 4);
    expect(slope(AZ_PIN.lead + 1e-5)).toBeCloseTo(1, 3);
  });

  it('peaks at 10.8°/T of azimuth, in the rise, under 03:43 c\'s 14.04°/T', () => {
    let peak = 0;
    let at = 0;
    for (let T = 20; T < 27.5; T += 0.005) {
      const r = Math.abs(sunAt(T + 0.005).azDeg - sunAt(T).azDeg) / 0.005;
      if (r > peak && Math.abs(T - AZ_PIN.cut) > 0.01) { peak = r; at = T; }
    }
    expect(peak).toBeCloseTo(10.8, 1);
    expect(at).toBeGreaterThan(BOARD_RISE[0]);
    expect(at).toBeLessThan(BOARD_RISE[1]);
  });
});
