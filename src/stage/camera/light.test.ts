/**
 * src/stage/camera/light.test.ts — owner `cam`. ERRATA 2026-12-04 22:20 "Colour pop": "the sun's
 * crossing of the board's plane happens while the board moves (T 21.0 – 22.2) or as it locks
 * (T 24.2 – 24.6), never across a held frame; one wheel notch never flips the gate and board from
 * violet shade to lit paper". Graded on the shipped `sunAt` / `azimuthClock` (AZ_PIN).
 *
 * Polish r1: the walk moved into the board's RISE (T 21.0 – 22.2) and is walked straight in L*.
 * "Never flips in one notch" is graded as: the worst 72 px of scroll (0.24 T at 1440 × 900) carries
 * at most a THIRD of the +Z faces' violet → paper change in L*, so the flip takes three notches or
 * more. POSITIVE CONTROLS, which this instrument must fail: 03:43 c's clock (52 %) and the first
 * 22:20 cut (the previous AZ_PIN, 54 %), whose flip the verifier rendered on a gate leg in one notch.
 *
 * Rendered at 1440 × 900, K3's still (scr/out/cam6p flip.mjs / flipan.mjs, L* of the gate's left
 * leg and both board posts, 0.04 T steps): leg 10 / 50 / 90 % at T 21.022 / 21.702 / 22.149, worst
 * notch 23.5 %; posts 21.317 / 21.743 / 22.169 (29.4 %) and 21.284 / 21.736 / 22.180 (27.9 %); every
 * sample still to ±0.5 L* from T 22.36 to 25.7. The previous AZ_PIN, rendered the same way: leg
 * 24.112 / 24.270 / 24.501, worst notch 57.8 %; posts 56.0 %.
 */
import { describe, expect, it } from 'vitest';
import { TERMINATOR, TERMINATOR_WIDTH } from '../materials/inkpaper.glsl';
import {
  AZ_0, AZ_1, AZ_PIN, AZ_PLANE_DRIFT_T, azimuthClock, DRIFT_T0, DRIFT_T1, driftEase, driftTimeOfAz, sunAt,
  sunDirection, WALK_L, walkMix, walkProgress,
} from './light';

const BOARD_RISE: [number, number] = [21.0, 22.2];
/** One wheel notch: 72 CSS px of scroll at 1440 × 900, where T = scroll / 300. */
const NOTCH_T = 72 / 300;
/** The ruling's "one notch never flips": no notch carries more than a third of the flip. */
const NOTCH_MAX = 1 / 3;

const driftAz = (d: number) => AZ_0 + (AZ_1 - AZ_0) * driftEase(Math.min(Math.max((d - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
/** The InkPaper terminator on a +Z face: smoothstep(TERMINATOR, + WIDTH) of N·L = −cos(el)·cos(az). */
function mixAt(az: number, el: number): number {
  const r = Math.PI / 180;
  const nl = -Math.cos(el * r) * Math.cos(az * r);
  const u = Math.min(Math.max((nl - TERMINATOR) / TERMINATOR_WIDTH, 0), 1);
  return u * u * (3 - 2 * u);
}
const mixOn = (clock: (T: number) => number) => (T: number) => mixAt(driftAz(clock(T)), sunAt(T).elevDeg);
/** The same mix as the fraction of the faces' L* change (the shader mixes linear light). */
const lstar = (y: number) => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
const yOf = (L: number) => ((L + 16) / 116) ** 3;
const lOn = (clock: (T: number) => number) => {
  const mix = mixOn(clock);
  const [l0, l1] = WALK_L;
  return (T: number) => (lstar(yOf(l0) + (yOf(l1) - yOf(l0)) * mix(T)) - l0) / (l1 - l0);
};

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

const hermite = (s: number, p0: number, p1: number, m0: number, m1: number) =>
  (2 * s ** 3 - 3 * s ** 2 + 1) * p0 + (s ** 3 - 2 * s ** 2 + s) * m0 + (-2 * s ** 3 + 3 * s ** 2) * p1 + (s ** 3 - s ** 2) * m1;
/** POSITIVE CONTROL: AZ_PIN as ERRATA 03:43 c shipped it (no plane knot). */
function clock0343(T: number): number {
  const lead = 20.7, dwell = [22.2, 23.5], band = [24.25, 24.8], t0 = 24.0, at = 25.6, cut = AZ_PIN.cut;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  const slow = (band[1] - band[0]) / (dwell[1] - dwell[0]);
  if (T < dwell[0]) { const L = dwell[0] - lead; return hermite((T - lead) / L, lead, band[0], L, slow * L); }
  if (T <= dwell[1]) return band[0] + slow * (T - dwell[0]);
  const L = t0 - dwell[1];
  return hermite((T - dwell[1]) / L, band[1], at, slow * L, 0);
}
/** POSITIVE CONTROL: the first 22:20 cut (the previous AZ_PIN): plane knot mid-rise, the band walked at a constant drift rate as the board locks. */
function clock2220a(T: number): number {
  const lead = 20.7, plane = { T: 21.7, slope: 1.8 }, dwell = [24.0, 24.72], band = [24.31, 24.65], t0 = 25.6, at = 25.6, cut = AZ_PIN.cut;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  const slow = (band[1] - band[0]) / (dwell[1] - dwell[0]);
  if (T < plane.T) { const L = plane.T - lead; return hermite((T - lead) / L, lead, AZ_PLANE_DRIFT_T, L, plane.slope * L); }
  if (T < dwell[0]) { const L = dwell[0] - plane.T; return hermite((T - plane.T) / L, AZ_PLANE_DRIFT_T, band[0], plane.slope * L, slow * L); }
  if (T <= dwell[1]) return band[0] + slow * (T - dwell[0]);
  const L = t0 - dwell[1];
  return hermite((T - dwell[1]) / L, band[1], at, slow * L, 0);
}

describe('AZ_PIN — ERRATA 2026-12-04 22:20, colour pop', () => {
  it('AZ_PLANE_DRIFT_T is where the drift puts the sun in the ±Z faces\' plane (az −90°, no z component)', () => {
    expect(AZ_PLANE_DRIFT_T).toBeCloseTo(22.7868, 4);
    expect(driftAz(AZ_PLANE_DRIFT_T)).toBeCloseTo(-90, 9);
    expect(Math.abs(sunDirection(-90, 25).z)).toBeLessThan(1e-12);
    expect(driftTimeOfAz(-90)).toBeCloseTo(AZ_PLANE_DRIFT_T, 9);
    expect(driftTimeOfAz(driftAz(24.4))).toBeCloseTo(24.4, 6);
  });

  it('the sun crosses the board\'s plane exactly once, at plane.T, while the board rises', () => {
    const x = planeCrossings(azimuthClock, 0, 51);
    expect(x.length).toBe(1);
    expect(x[0]).toBeGreaterThan(BOARD_RISE[0]);
    expect(x[0]).toBeLessThan(BOARD_RISE[1]);
    expect(x[0]).toBeCloseTo(AZ_PIN.plane.T, 3);
    expect(azimuthClock(AZ_PIN.plane.T)).toBeCloseTo(AZ_PLANE_DRIFT_T, 12);
    expect(sunAt(AZ_PIN.plane.T).azDeg).toBeCloseTo(-90, 9);
  });

  it('the gate and board go from violet to lit paper while the board rises, a third of the way per notch at most', () => {
    const L = lOn(azimuthClock);
    const t10 = firstAt(L, 0.1, 20, 27);
    const t50 = firstAt(L, 0.5, 20, 27);
    const t90 = firstAt(L, 0.9, 20, 27);
    expect(t10).toBeGreaterThan(BOARD_RISE[0]);
    expect(t90).toBeLessThan(BOARD_RISE[1]);
    expect(t10).toBeCloseTo(21.419, 2);
    expect(t50).toBeCloseTo(21.8, 2);
    expect(t90).toBeCloseTo(22.18, 2);
    expect(mixOn(azimuthClock)(AZ_PIN.dwell[0])).toBeCloseTo(0, 9);
    expect(mixOn(azimuthClock)(AZ_PIN.dwell[1])).toBeCloseTo(1, 9);
    for (let T = AZ_PIN.dwell[1]; T < AZ_PIN.cut; T += 0.01) expect(mixOn(azimuthClock)(T)).toBeCloseTo(1, 12);
    const w = worstNotch(L, 20, 27.5);
    expect(w).toBeLessThanOrEqual(NOTCH_MAX);
    expect(w).toBeCloseTo(0.253, 2);
    // The raw mix, for the record: 37.6 % (the L* walk spends its linear light early on purpose).
    expect(worstNotch(mixOn(azimuthClock), 20, 27.5)).toBeCloseTo(0.376, 2);
  });

  it('POSITIVE CONTROL: 03:43 c flips on the still board and in under three notches; the instrument fails it', () => {
    const L = lOn(clock0343);
    const t50 = firstAt(L, 0.5, 20, 27);
    expect(t50).toBeGreaterThan(BOARD_RISE[1]);
    expect(t50).toBeCloseTo(22.593, 2);
    const w = worstNotch(L, 20, 27.5);
    expect(w).toBeGreaterThan(NOTCH_MAX);
    expect(w).toBeCloseTo(0.518, 2);
    const x = planeCrossings(clock0343, 0, 51);
    expect(x.length).toBe(1);
    expect(x[0]).toBeCloseTo(21.514, 3);
  });

  it('POSITIVE CONTROL: the first 22:20 cut flips as the board locks, its 10 % on the held board, half the flip in one notch', () => {
    const L = lOn(clock2220a);
    const t10 = firstAt(L, 0.1, 22.3, 27);
    expect(t10).toBeLessThan(24.2);
    const w = worstNotch(L, 20, 27.5);
    expect(w).toBeGreaterThan(NOTCH_MAX);
    expect(w).toBeGreaterThan(0.5);
  });

  it('the walk: L*-linear between quadratic ends, peak rate 1 / (1 − ease), C1, 0 → 1', () => {
    const e = AZ_PIN.ease;
    expect(walkProgress(0)).toBe(0);
    expect(walkProgress(1)).toBeCloseTo(1, 12);
    expect(walkProgress(0.5)).toBeCloseTo(0.5, 12);
    let peak = 0;
    for (let s = 0; s < 1; s += 0.001) peak = Math.max(peak, (walkProgress(s + 0.001) - walkProgress(s)) / 0.001);
    expect(peak).toBeCloseTo(1 / (1 - e), 3);
    for (const s of [e, 1 - e]) expect(walkProgress(s + 1e-7) - walkProgress(s - 1e-7)).toBeCloseTo((2e-7) / (1 - e), 9);
    const [l0, l1] = WALK_L;
    for (const s of [0.2, 0.5, 0.8]) {
      const y = yOf(l0) + (yOf(l1) - yOf(l0)) * walkMix(s);
      expect((lstar(y) - l0) / (l1 - l0)).toBeCloseTo(walkProgress(s), 9);
    }
  });

  it('the clock is monotone, C0 but for the cut, C1 at its joints, T itself outside lead … cut, and held at `at` from t0', () => {
    let prev = -Infinity;
    for (let T = 0; T < 51; T += 0.001) {
      const c = azimuthClock(T);
      expect(c).toBeGreaterThanOrEqual(prev - 1e-12);
      if (Math.abs(T - AZ_PIN.cut) > 0.002) expect(Math.abs(azimuthClock(T + 0.001) - c)).toBeLessThan(0.02);
      if (T <= AZ_PIN.lead || T >= AZ_PIN.cut) expect(c).toBe(T);
      if (T >= AZ_PIN.t0 && T < AZ_PIN.cut) expect(c).toBe(AZ_PIN.at);
      prev = c;
    }
    const h = 1e-6;
    const left = (T: number) => (azimuthClock(T) - azimuthClock(T - h)) / h;
    const right = (T: number) => (azimuthClock(T + h) - azimuthClock(T)) / h;
    for (const T of [AZ_PIN.lead, AZ_PIN.plane.T, AZ_PIN.dwell[0], AZ_PIN.dwell[1], AZ_PIN.t0]) {
      expect(Math.abs(left(T) - right(T))).toBeLessThan(2e-3);
    }
    expect(right(AZ_PIN.plane.T)).toBeCloseTo(AZ_PIN.plane.slope, 3);
    expect(right(AZ_PIN.lead)).toBeCloseTo(1, 3);
    expect(left(AZ_PIN.t0)).toBeCloseTo(0, 3);
    expect(azimuthClock(AZ_PIN.dwell[0])).toBeCloseTo(AZ_PIN.band[0], 12);
    expect(azimuthClock(AZ_PIN.dwell[1])).toBeCloseTo(AZ_PIN.band[1], 12);
  });

  it('the azimuth turns fastest (36.4°/T) on the run from the plane to the walk, in the rise; still across K3\'s hold', () => {
    let peak = 0;
    let at = 0;
    for (let T = 17; T < 27.5; T += 0.005) {
      const r = Math.abs(sunAt(T + 0.005).azDeg - sunAt(T).azDeg) / 0.005;
      if (r > peak && Math.abs(T - AZ_PIN.cut) > 0.01) { peak = r; at = T; }
    }
    expect(peak).toBeCloseTo(36.44, 1);
    expect(at).toBeGreaterThan(BOARD_RISE[0]);
    expect(at).toBeLessThan(AZ_PIN.dwell[0]);
    for (let T = AZ_PIN.t0; T < AZ_PIN.cut - 0.005; T += 0.005) expect(sunAt(T + 0.005).azDeg).toBe(sunAt(T).azDeg);
  });
});
