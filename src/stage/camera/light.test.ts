/**
 * src/stage/camera/light.test.ts — owner `cam`. ERRATA 2026-12-04 22:20 "Colour pop": "the sun's
 * crossing of the board's plane happens while the board moves (T 21.0 – 22.2) or as it locks
 * (T 24.2 – 24.6), never across a held frame; one wheel notch never flips the gate and board from
 * violet shade to lit paper". Graded on the shipped `sunAt` / `azimuthClock` (AZ_PIN).
 *
 * Polish r2 (the verifier's must-fixes on r1):
 *   - THE PLANE (az −90°: inkpaper.glsl's `back` and the backlit glow switch there, so the
 *     RECEIPTS / TRADE CALL panel goes L* 94 → 40 and every +Z face steps in one frame) falls while
 *     the board is VISIBLY rising (its hinge between 5 % and 95 % of its 90°) AND on a frame where
 *     the camera moves: after the 3a move's start on both ladders (T 21.15 desktop, 21.11
 *     mobile). Polish r1's 21.02 (still camera) and 03:43 c's 21.514 (board already upright) are
 *     the failing controls.
 *   - THE BOARD rises and stops: chapters.ts drives `overshoot(u, 0.12)`, and kit/board.ts clamps
 *     the raise to [0, 1], so the panel is upright from T 21.43 and a +Z face from there on.
 *   - THE WALK (the +Z terminator) runs once the board stands, on the 3a move's frames: "one notch
 *     never flips" is graded as the worst 72 px of scroll (0.24 T at 1440 × 900) carrying at most a
 *     THIRD of the change in L*, on the gate (+Z) and on the board's face (its hinge included).
 *     03:43 c (52 %) and the first 22:20 cut (54 %) fail it; a walk inside T 21.0 – 22.2 cannot
 *     pass it with the plane on a moving frame under kitA's rate bound (proved below).
 *   - THE RATE stays under kitA's 14.2°/T bound (horizon.test.ts), and the held frames around the
 *     move turn no faster than 03:43 c's did.
 */
import { describe, expect, it } from 'vitest';
import { TERMINATOR, TERMINATOR_WIDTH } from '../materials/inkpaper.glsl';
import { BOARD_OVERSHOOT, overshoot } from '../timeline/chapters';
import { createLadder } from '../timeline/ladder';
import {
  AZ_0, AZ_1, AZ_PIN, AZ_PLANE_DRIFT_T, azimuthClock, DRIFT_T0, DRIFT_T1, driftEase, driftTimeOfAz, sunAt,
  sunDirection, WALK_L, walkMix, walkProgress,
} from './light';
import { createCameraRig } from './rig';

const BOARD_RISE: [number, number] = [21.0, 22.2];
/** One wheel notch: 72 CSS px of scroll at 1440 × 900, where T = scroll / 300. */
const NOTCH_T = 72 / 300;
/** The ruling's "one notch never flips": no notch carries more than a third of the flip. */
const NOTCH_MAX = 1 / 3;
const DEG = Math.PI / 180;

const driftAz = (d: number) => AZ_0 + (AZ_1 - AZ_0) * driftEase(Math.min(Math.max((d - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
/** The sun direction (toward the sun) under `clock`, the elevation on the drift at T. */
const sunOn = (clock: (T: number) => number) => (T: number): [number, number, number] => {
  const az = driftAz(clock(T)) * DEG;
  const el = sunAt(T).elevDeg * DEG;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
};
/**
 * The board's hinge at T as the page draws it (+90° lays it flat, 0 stands): chapters.ts calls
 * `setRaise(overshoot(u, BOARD_OVERSHOOT))` over the rise and kit/board.ts's setRaise CLAMPS k to
 * [0, 1] (`hinge.rotation.x = (1 − k) · π / 2`), so the overshoot never swings it past upright.
 * Rendered at 1440 × 900 (polish r2): 1.4703 / 0.6515 / 0.0510 / 0.0122 / 0 rad at T 21.02 / 21.2
 * / 21.4 / 21.42 / 21.44 — this function to 4 digits.
 */
const hingeAt = (T: number) => {
  const k = overshoot(Math.min(Math.max((T - BOARD_RISE[0]) / (BOARD_RISE[1] - BOARD_RISE[0]), 0), 1), BOARD_OVERSHOOT);
  return (1 - Math.min(Math.max(k, 0), 1)) * (Math.PI / 2);
};
/** The board's hinge is VISIBLY moving: between 5 % and 95 % of its 90° travel. */
const midRise = (T: number) => hingeAt(T) > 0.05 * (Math.PI / 2) && hingeAt(T) < 0.95 * (Math.PI / 2);
/** N·L of a +Z face (the gate's fronts), and of the board's face (local +Z under the hinge's rotation about x). */
const nlGate = (clock: (T: number) => number) => (T: number) => sunOn(clock)(T)[2];
const nlBoard = (clock: (T: number) => number) => (T: number) => {
  const s = sunOn(clock)(T);
  const th = hingeAt(T);
  return -Math.sin(th) * s[1] + Math.cos(th) * s[2];
};
const smooth = (nl: number) => { const u = Math.min(Math.max((nl - TERMINATOR) / TERMINATOR_WIDTH, 0), 1); return u * u * (3 - 2 * u); };
/** The mix as the fraction of the faces' L* change (the shader mixes linear light). */
const lstar = (y: number) => (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
const yOf = (L: number) => ((L + 16) / 116) ** 3;
const lOf = (nl: (T: number) => number) => (T: number) => {
  const [l0, l1] = WALK_L;
  return (lstar(yOf(l0) + (yOf(l1) - yOf(l0)) * smooth(nl(T))) - l0) / (l1 - l0);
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
/** Every T in [from, to) where the azimuth crosses −90° (the sun in the ±Z faces' plane). */
function planeCrossings(clock: (T: number) => number, from: number, to: number): number[] {
  const out: number[] = [];
  for (let T = from; T < to; T += 0.0005) {
    const a = driftAz(clock(T)) + 90;
    const b = driftAz(clock(T + 0.0005)) + 90;
    if (Math.sign(a) !== Math.sign(b)) out.push(T);
  }
  return out;
}
/** The largest |Δaz| / ΔT over [from, to) in 0.005 T steps (°/T). */
function peakRate(clock: (T: number) => number, from: number, to: number): number {
  let m = 0;
  for (let T = from; T < to; T += 0.005) m = Math.max(m, Math.abs(driftAz(clock(T + 0.005)) - driftAz(clock(T))) / 0.005);
  return m;
}
/** The 3a move on `mode`'s ladder, as the shipped rig draws it: the first and last T (0.001 steps) whose pose differs from the frame before. */
function move3a(mode: 'desktop' | 'mobile'): [number, number] {
  const g = globalThis as { window?: { innerWidth: number; innerHeight: number } };
  const before = g.window;
  try {
    const [w, h] = mode === 'desktop' ? [1440, 900] : [390, 844];
    g.window = { innerWidth: w, innerHeight: h };
    const ladder = createLadder(mode);
    const ch = ladder.chapters.find((c) => c.id === '3a')!;
    const rig = createCameraRig(ladder);
    rig.camera.aspect = w / h;
    let first = Number.NaN;
    let last = Number.NaN;
    let prev: number[] | null = null;
    for (let T = ch.t0; T <= ch.t1; T += 0.001) {
      rig.setTime(T, mode);
      const now = [...rig.camera.position.toArray(), ...rig.camera.quaternion.toArray()];
      if (prev && now.some((v, i) => Math.abs(v - prev![i]) > 1e-9)) { if (Number.isNaN(first)) first = T - 0.001; last = T; }
      prev = now;
    }
    return [first, last];
  } finally { if (before === undefined) delete g.window; else g.window = before; }
}

const hermite = (s: number, p0: number, p1: number, m0: number, m1: number) =>
  (2 * s ** 3 - 3 * s ** 2 + 1) * p0 + (s ** 3 - 2 * s ** 2 + s) * m0 + (-2 * s ** 3 + 3 * s ** 2) * p1 + (s ** 3 - s ** 2) * m1;
/** POSITIVE CONTROL: AZ_PIN as ERRATA 03:43 c shipped it (c293fb9; no plane knot). */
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
/** POSITIVE CONTROL: the first 22:20 cut: plane knot mid-rise, the band walked at a constant drift rate as the board locks. */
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
/** POSITIVE CONTROL: polish r1 (74c883e): the plane at T 21.02 on still frames, the walk in the rise. */
/**
 * Polish r2's clock (cam6, shipped on df2167e), for the 05:15 control: lead 19.2, plane 21.25 at
 * slope 1.6, settle −91.6° at 21.45 / 2.4, then joined to today's walk and ease-out (df2167e walked
 * T 22.0 – 23.3; the control's assertions — 2b's rate, the plane at 21.25 — fall at T <= 21.45, where the two agree). Spans are light.ts's
 * smooth trapezoids.
 */
function clockR2(T: number): number {
  const lead = 19.2, plane = { T: 21.25, slope: 1.6 }, settle = { T: 21.45, az: -91.6, slope: 2.4 }, ramp = 0.3;
  const w0 = AZ_PIN.walk[0];
  if (T <= lead) return T;
  if (T >= w0) return azimuthClock(T);
  const trap = (T0: number, T1: number, c0: number, c1: number, v0: number, v1: number, x: number) => {
    const len = T1 - T0, r = ramp * len;
    const cruise = (c1 - c0 - (r * v0) / 2 - (r * v1) / 2) / (len - r);
    const up = c0 + (r * (v0 + cruise)) / 2, down = up + (len - 2 * r) * cruise;
    const ease = (u: number, a: number, b: number) => r * (a * u + (b - a) * (u * u * u - (u * u * u * u) / 2));
    if (x < T0 + r) return c0 + ease((x - T0) / r, v0, cruise);
    if (x < T1 - r) return up + (x - T0 - r) * cruise;
    return down + ease((x - (T1 - r)) / r, cruise, v1);
  };
  const cS = driftTimeOfAz(settle.az);
  const b0 = azimuthClock(w0), m0 = (azimuthClock(w0 + 1e-5) - b0) / 1e-5;
  if (T < plane.T) return trap(lead, plane.T, lead, AZ_PLANE_DRIFT_T, 1, plane.slope, T);
  if (T < settle.T) return trap(plane.T, settle.T, AZ_PLANE_DRIFT_T, cS, plane.slope, settle.slope, T);
  return trap(settle.T, w0, cS, b0, settle.slope, m0, T);
}
function clockR1(T: number): number {
  const lead = 20.0, plane = { T: 21.02, slope: 6.0 }, walk = [21.26, 22.34], ease = 0.12, t0 = 23.45, at = 25.6, cut = AZ_PIN.cut;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  const wc = (t: number) => {
    const m = walkMix((t - walk[0]) / (walk[1] - walk[0]), ease);
    const u = 0.5 - Math.sin(Math.asin(1 - 2 * m) / 3);
    const nl = TERMINATOR + u * TERMINATOR_WIDTH;
    return driftTimeOfAz(-Math.acos(Math.min(Math.max(-nl / Math.cos(sunAt(t).elevDeg * DEG), -1), 1)) / DEG);
  };
  const h = 1e-5;
  const b0 = wc(walk[0]), b1 = wc(walk[1]);
  const m0 = (wc(walk[0] + h) - b0) / h, m1 = (b1 - wc(walk[1] - h)) / h;
  if (T < plane.T) { const L = plane.T - lead; return hermite((T - lead) / L, lead, AZ_PLANE_DRIFT_T, L, plane.slope * L); }
  if (T < walk[0]) { const L = walk[0] - plane.T; return hermite((T - plane.T) / L, AZ_PLANE_DRIFT_T, b0, plane.slope * L, m0 * L); }
  if (T <= walk[1]) return wc(T);
  const L = t0 - walk[1];
  return hermite((T - walk[1]) / L, b1, at, m1 * L, 0);
}

describe('AZ_PIN — ERRATA 2026-12-04 22:20, colour pop (polish r2)', () => {
  it('AZ_PLANE_DRIFT_T is where the drift puts the sun in the ±Z faces\' plane (az −90°, no z component)', () => {
    expect(AZ_PLANE_DRIFT_T).toBeCloseTo(22.7868, 4);
    expect(driftAz(AZ_PLANE_DRIFT_T)).toBeCloseTo(-90, 9);
    expect(Math.abs(sunDirection(-90, 25).z)).toBeLessThan(1e-12);
    expect(driftTimeOfAz(-90)).toBeCloseTo(AZ_PLANE_DRIFT_T, 9);
    expect(driftTimeOfAz(driftAz(24.4))).toBeCloseTo(24.4, 6);
  });

  it('the 3a move: the camera is still on K2 until T 21.15 (desktop) / 21.11 (mobile) and lands on K3 by T 23.40 / 23.45', () => {
    const d = move3a('desktop');
    const m = move3a('mobile');
    expect(d[0]).toBeCloseTo(21.15, 2);
    expect(m[0]).toBeCloseTo(21.112, 2);
    expect(d[1]).toBeCloseTo(23.40, 2);
    expect(m[1]).toBeCloseTo(23.45, 2);
  });

  it('the board rises and stops: upright from T 21.43 (board.ts clamps the overshoot), a +Z face from there on', () => {
    expect(hingeAt(21.0)).toBeCloseTo(Math.PI / 2, 12);
    for (const [T, rad] of [[21.02, 1.4703], [21.1, 1.0827], [21.2, 0.6515], [21.3, 0.3034], [21.4, 0.051], [21.42, 0.0122], [21.44, 0]] as const) {
      expect(hingeAt(T)).toBeCloseTo(rad, 4);
    }
    let up = Number.NaN;
    for (let T = 21.0; T < 22.2; T += 0.0005) if (hingeAt(T) === 0) { up = T; break; }
    expect(up).toBeCloseTo(21.43, 2);
    for (let T = up; T < 24.2; T += 0.01) expect(hingeAt(T)).toBe(0);
    // POSITIVE CONTROL: without the clamp the 12 % overshoot would lean it 10.8° back (face up).
    let lean = 0;
    for (let T = 21.0; T < 22.2; T += 0.001) lean = Math.max(lean, (overshoot((T - 21.0) / 1.2, BOARD_OVERSHOOT) - 1) * 90);
    expect(lean).toBeCloseTo(10.8, 1);
  });

  it('the sun crosses the plane once, at plane.T, while the board is visibly rising AND on a moving frame of both ladders', () => {
    const x = planeCrossings(azimuthClock, 0, 51);
    expect(x.length).toBe(1);
    expect(x[0]).toBeCloseTo(AZ_PIN.plane.T, 3);
    expect(x[0]).toBeCloseTo(21.375, 3);
    expect(azimuthClock(AZ_PIN.plane.T)).toBeCloseTo(AZ_PLANE_DRIFT_T, 12);
    expect(sunAt(AZ_PIN.plane.T).azDeg).toBeCloseTo(-90, 9);
    expect(midRise(x[0])).toBe(true);
    // cam7 (ERRATA 2026-12-05 05:15, the run-up off K2's held frames): still rising. Polish r1 (cam7):
    // the plane 0.015 T later (21.36 -> 21.375) and slower through it, so mat7's +Z band runs on more
    // moving frames; the board is then 6.0° short of upright (was 8.0°), mid-rise (≥ 5 % of it).
    expect(hingeAt(x[0]) / DEG).toBeCloseTo(6.0, 1);
    for (const mode of ['desktop', 'mobile'] as const) {
      const [a, b] = move3a(mode);
      expect(x[0]).toBeGreaterThan(a + 0.05);
      expect(x[0]).toBeLessThan(b);
    }
    // POSITIVE CONTROLS: polish r1 crossed at T 21.02, while the camera stood still on K2 (desktop
    // 20.7 – 21.15); 03:43 c at T 21.514, with the camera moving but the board already upright.
    const r1 = planeCrossings(clockR1, 0, 51);
    expect(r1.length).toBe(1);
    expect(r1[0]).toBeCloseTo(21.02, 2);
    expect(midRise(r1[0])).toBe(true);
    expect(r1[0]).toBeLessThan(move3a('desktop')[0]);
    expect(r1[0]).toBeLessThan(move3a('mobile')[0]);
    const c3 = planeCrossings(clock0343, 0, 51);
    expect(c3.length).toBe(1);
    expect(c3[0]).toBeGreaterThan(move3a('desktop')[0] + 0.05);
    expect(midRise(c3[0])).toBe(false);
    expect(hingeAt(c3[0])).toBe(0);
  });

  it('the board\'s face flips behind the gate\'s while it rises and with it once upright; never lit before the walk', () => {
    const g = nlGate(azimuthClock);
    const f = nlBoard(azimuthClock);
    for (let T = BOARD_RISE[0]; T < 24.2; T += 0.001) {
      expect(f(T)).toBeLessThanOrEqual(g(T) + 1e-12);
      if (hingeAt(T) === 0) expect(f(T)).toBeCloseTo(g(T), 12);
    }
    for (let T = BOARD_RISE[0]; T < AZ_PIN.walk[0]; T += 0.001) expect(smooth(f(T))).toBe(0);
    // Its own back -> shade step (N·L through 0, the 0.62 × of inkpaper.glsl's `back`) comes in its
    // rise, after the gate's, on the camera's move.
    const zero = firstAt(f, 0, BOARD_RISE[0], 23);
    expect(zero).toBeGreaterThan(AZ_PIN.plane.T);
    expect(hingeAt(zero)).toBeGreaterThan(0);
    expect(zero).toBeCloseTo(21.417, 3);
  });

  it('the gate and the standing board go violet → lit paper on the 3a move\'s frames, a third of the way per notch at most', () => {
    for (const [name, nl] of [['gate', nlGate(azimuthClock)], ['board', nlBoard(azimuthClock)]] as const) {
      const L = lOf(nl);
      const t10 = firstAt(L, 0.1, 20, 27);
      const t50 = firstAt(L, 0.5, 20, 27);
      const t90 = firstAt(L, 0.9, 20, 27);
      expect(hingeAt(t10 - 0.5), name).toBe(0);
      for (const mode of ['desktop', 'mobile'] as const) {
        const [a, b] = move3a(mode);
        expect(t10, `${name} ${mode}`).toBeGreaterThan(a);
        expect(t90, `${name} ${mode}`).toBeLessThan(b);
      }
      // cam7 polish r1: the walk starts at T 22.25 (was 22.0; 10 / 50 / 90 % at 22.182 / 22.650 / 23.118),
      // so mat7's +Z band (N·L −0.01 → 0.10) gets T 21.32 – 22.19 of the 3a move's frames before it.
      expect(t10, name).toBeCloseTo(22.397, 2);
      expect(t50, name).toBeCloseTo(22.775, 2);
      expect(t90, name).toBeCloseTo(23.153, 2);
      const w = worstNotch(L, 20, 27.5);
      expect(w, name).toBeLessThanOrEqual(NOTCH_MAX);
      expect(w, name).toBeCloseTo(0.254, 2);
    }
    // The bound holds for every shade / lit pair the rendered +Z faces show (1440 × 900, polish r2,
    // $SCR/out/cam6q flip2.mjs FEATS2=1), not only WALK_L's: the gate's leg, the board's posts at
    // DPR 1 and 2, the TRADE CALL panel's paper.
    const shares: number[] = [];
    for (const [a, b] of [[38.5, 80.0], [37.5, 74.0], [39.5, 70.5], [29.0, 94.8]] as const) {
      const f = (T: number) => (lstar(yOf(a) + (yOf(b) - yOf(a)) * smooth(nlGate(azimuthClock)(T))) - a) / (b - a);
      shares.push(worstNotch(f, 20, 27.5));
    }
    // The walk's 1.05 T (was 1.3 T) raises the worst pair from 0.247 to 0.303 of its L* per notch,
    // still under the third (NOTCH_MAX); that margin is what bought mat7's band its moving frames.
    expect(Math.max(...shares)).toBeLessThanOrEqual(NOTCH_MAX);
    expect(Math.max(...shares)).toBeCloseTo(0.303, 2);
    expect(smooth(nlGate(azimuthClock)(AZ_PIN.walk[0]))).toBeCloseTo(0, 9);
    expect(smooth(nlGate(azimuthClock)(AZ_PIN.walk[1]))).toBeCloseTo(1, 9);
    // The whole flip (mix 0 → 1) lands before the camera does.
    expect(AZ_PIN.walk[1]).toBeLessThan(move3a('desktop')[1]);
    for (let T = AZ_PIN.walk[1]; T < AZ_PIN.cut; T += 0.01) expect(smooth(nlGate(azimuthClock)(T))).toBeCloseTo(1, 12);
  });

  it('WHY NOT INSIDE T 21.0 – 22.2: from a plane on a moving frame, under 14.2°/T, a walk ending by 22.2 carries over a third per notch', () => {
    // The 10 % point of the L* flip: the mix whose L* is 10 % of WALK_L's way, the smoothstep
    // inverted to N·L, and the azimuth that gives it at the rise's elevation.
    const [l0, l1] = WALK_L;
    const m10 = (yOf(l0 + 0.1 * (l1 - l0)) - yOf(l0)) / (yOf(l1) - yOf(l0));
    const u10 = 0.5 - Math.sin(Math.asin(1 - 2 * m10) / 3);
    const nl10 = TERMINATOR + u10 * TERMINATOR_WIDTH;
    const az10 = (T: number) => -Math.acos(-nl10 / Math.cos(sunAt(T).elevDeg * DEG)) / DEG;
    const gap = -90 - az10(21.6);
    expect(gap).toBeGreaterThan(6.4);
    // Fastest legal: the plane 0.05 T (15 px) into the move, as the plane row asks, then 14.2°/T
    // flat out with no ramps (a C1 clock only does worse).
    const t10 = move3a('desktop')[0] + 0.05 + gap / 14.2;
    expect(t10).toBeGreaterThan(21.65);
    // Then 10 → 90 % (80 % of the L*) before 22.2, at best L*-linear: one notch's share.
    const share = (0.8 * NOTCH_T) / (BOARD_RISE[1] - t10);
    expect(share).toBeGreaterThan(NOTCH_MAX);
    expect(gap).toBeCloseTo(6.79, 1);
    expect(share).toBeCloseTo(0.368, 2);
  });

  it('POSITIVE CONTROL: 03:43 c flips on the still board and in under three notches; the instrument fails it', () => {
    const L = lOf(nlGate(clock0343));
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
    const L = lOf(nlGate(clock2220a));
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

  it('the clock is monotone, C0 but for the cut, C1 at every knot, T itself outside lead … cut, and held at `at` from t0', () => {
    let prev = -Infinity;
    for (let T = 0; T < 51; T += 0.001) {
      const c = azimuthClock(T);
      expect(c).toBeGreaterThanOrEqual(prev - 1e-12);
      if (Math.abs(T - AZ_PIN.cut) > 0.002) expect(Math.abs(azimuthClock(T + 0.001) - c)).toBeLessThan(0.01);
      if (T <= AZ_PIN.lead || T >= AZ_PIN.cut) expect(c).toBe(T);
      if (T >= AZ_PIN.t0 && T < AZ_PIN.cut) expect(c).toBe(AZ_PIN.at);
      prev = c;
    }
    const h = 1e-6;
    const left = (T: number) => (azimuthClock(T) - azimuthClock(T - h)) / h;
    const right = (T: number) => (azimuthClock(T + h) - azimuthClock(T)) / h;
    const knots = [AZ_PIN.lead, AZ_PIN.hold.T, AZ_PIN.plane.T, AZ_PIN.settle.T, AZ_PIN.walk[0], AZ_PIN.walk[1], AZ_PIN.t0, AZ_PIN.dwell[0], AZ_PIN.dwell[1]];
    for (const T of knots) expect(Math.abs(left(T) - right(T))).toBeLessThan(2e-3);
    expect(right(AZ_PIN.lead)).toBeCloseTo(1, 3);
    expect(right(AZ_PIN.hold.T)).toBeCloseTo(AZ_PIN.hold.slope, 3);
    expect(sunAt(AZ_PIN.hold.T).azDeg).toBeCloseTo(AZ_PIN.hold.az, 6);
    expect(right(AZ_PIN.plane.T)).toBeCloseTo(AZ_PIN.plane.slope, 3);
    expect(right(AZ_PIN.settle.T)).toBeCloseTo(AZ_PIN.settle.slope, 3);
    expect(sunAt(AZ_PIN.settle.T).azDeg).toBeCloseTo(AZ_PIN.settle.az, 6);
    expect(left(AZ_PIN.t0)).toBeCloseTo(0, 3);
    expect(azimuthClock(AZ_PIN.dwell[0])).toBeCloseTo(AZ_PIN.band[0], 12);
    expect(azimuthClock(AZ_PIN.dwell[1])).toBeCloseTo(AZ_PIN.band[1], 12);
    expect(AZ_PIN.dwell[0]).toBeCloseTo(AZ_PIN.walk[0] - AZ_PIN.pad, 12);
    expect(AZ_PIN.dwell[1]).toBeCloseTo(AZ_PIN.walk[1] + AZ_PIN.pad, 12);
  });

  it('turns at most 13.7°/T (kitA\'s bound 14.2), fastest on moving frames; on the still frames around 3a no faster than 03:43 c', () => {
    const [d0, d1] = move3a('desktop');
    let peak = 0;
    let at = 0;
    for (let T = 17; T < 27.5; T += 0.005) {
      const r = Math.abs(sunAt(T + 0.005).azDeg - sunAt(T).azDeg) / 0.005;
      if (r > peak && Math.abs(T - AZ_PIN.cut) > 0.01) { peak = r; at = T; }
    }
    expect(peak).toBeLessThan(14.2);
    expect(peak).toBeCloseTo(12.94, 1);
    expect(at).toBeGreaterThan(d0);
    expect(at).toBeLessThan(d1);
    // K2's held frames (T 17.7 – 21.15: 2b and 3a's still hold-in) and K3's first frames (23.40 – 24.0):
    // 8.5°/T at most (K3's ease-out, unchanged), where 03:43 c reached 12.8°/T at 21.15 and polish r1 36.4°/T.
    const held = Math.max(peakRate(azimuthClock, 17.7, d0), peakRate(azimuthClock, d1, AZ_PIN.cut - 0.01));
    expect(held).toBeLessThan(peakRate(clock0343, 19.2, d0));
    expect(held).toBeCloseTo(8.42, 1);
    expect(peakRate(clockR1, 19.2, d0)).toBeGreaterThan(30);
    // 3a's still hold-in (T 20.7 – 21.15) turns less than 03:43 c's 4.1° (polish r1: 10.9°; polish r2: 3.5°).
    const turn = (clock: (T: number) => number, a: number, b: number) => driftAz(clock(a)) - driftAz(clock(b));
    expect(turn(azimuthClock, 20.7, d0)).toBeLessThan(turn(clock0343, 20.7, d0));
    expect(turn(azimuthClock, 20.7, d0)).toBeCloseTo(2.58, 1);
    // ...and nothing turns across K3's hold once the sun has eased out (T 24.0 to the cut).
    for (let T = AZ_PIN.t0; T < AZ_PIN.cut - 0.005; T += 0.005) expect(sunAt(T + 0.005).azDeg).toBe(sunAt(T).azDeg);
  });

  it('ERRATA 2026-12-05 05:15: across K2\'s held frames (2b, T 17.7 – 20.7) the azimuth turns at most 6°/T; the run-up is on 3a\'s move', () => {
    const [d0, d1] = move3a('desktop');
    const [m0] = move3a('mobile');
    const r2b = peakRate(azimuthClock, 17.7, 20.7);
    expect(r2b).toBeLessThanOrEqual(6);
    expect(r2b).toBeCloseTo(5.96, 1);
    // 3a's still hold-in (T 20.7 – 21.15) too, and the clock leaves the drift no earlier than 2b's start.
    expect(peakRate(azimuthClock, 20.7, Math.min(d0, m0))).toBeLessThanOrEqual(6);
    expect(AZ_PIN.lead).toBeGreaterThanOrEqual(17.7);
    // The run-up past the hold — hold.T to the plane — and its peak rate fall on the camera's move.
    expect(AZ_PIN.hold.T).toBeCloseTo(d0, 3);
    expect(peakRate(azimuthClock, AZ_PIN.hold.T, d1)).toBeLessThan(14.2);
    // POSITIVE CONTROL: polish r2's clock (lead 19.2, plane 21.25 / 1.6, settle 21.45 / −91.6° / 2.4,
    // the same walk) ran 8.49°/T over 2b; the instrument fails it.
    const r2 = peakRate(clockR2, 17.7, 20.7);
    expect(r2).toBeGreaterThan(6);
    expect(r2).toBeCloseTo(8.49, 1);
    expect(planeCrossings(clockR2, 0, 51)[0]).toBeCloseTo(21.25, 3);
  });
});
