/**
 * src/stage/kit/horizon.test.ts — kitC's four props, every part that is pure. Owner `kitC`.
 *
 * `vitest.config.ts` runs `environment: "node"`, so nothing here may construct `oldRoads`
 * (its imprint atlas calls `document.createElement`). The crowd's and the coins' geometry is
 * plain three.js and runs fine without a DOM, so their triangle budgets ARE graded here.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CLOUD, CLOUD_CURL, CLOUD_CURLS, CLOUD_DRIFT, CLOUD_SHADE, CLOUD_TABLE, CLOUD_TEAR, CLOUD_WRAP, DAY_T0, DAY_T1, HORIZON_SEED, RIDGE,
  RIDGE_BACK_SHIFT, RIDGE_FRONT_SHIFT, RIDGE_HAZE_STRENGTH, RIDGE_HAZE_TARGET,
  RIDGE_SAMPLES, RIDGE_SEED, RIDGE_STEP, SPINDLE, SPINDLE_TABLE, SPINDLE_TIP,
  CLOUD_EDGE, CLOUD_FOLDS, SILO, SILO_CORE_R, SILO_SHEET_DEG, SILO_SINK, SILO_SPIRAL, SILO_TABLE, SILO_YAW_DEG, SPINDLE_BASE, SPINDLE_PILE,
  SPINDLE_RIM, SPINDLE_YAW,
  closeTheta, cloudBands, cloudCurl, cloudOutline, cloudStrip, cloudWrapT, cloudX, curlOutline, hazedRidgeColor, normaliseRidge,
  ridgeContrast, ridgeEdge, ridgeHaze, ridgeHazeLaw, siloLinePoints, siloMatrix, siloPlaces, spindleSlipExtent, spindleSlipPanels, spindleSlipPoses,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import {
  CLEARANCE_MIN, IMPRINT_ACROSS, IMPRINT_DROPOUT, OUTCOME_INKS, ROAD_COUNT, ROAD_L0, ROAD_W, ROAD_Y, SCORE_END_CLEAR, SCORE_PITCH,
  SCORE_STAMP_CLEAR, TEAR_DEPTH, TEAR_TEETH,
  ROAD_PATCH_ANCHORS, patchRoadShader,
  roadClearance, roadEndShift, roadGeometry, roadMatrix, roadOutline2D, roadRows, roadToWorld, roadY, scoreLinesAt, speckleAlpha,
  stampHalfLength,
} from './oldRoads';
import {
  AZ_0, AZ_1, AZ_PIN, DRIFT_T0, DRIFT_T1, ELEV_0, ELEV_1, azimuthClock, driftEase, sunAt, sunDirection, sunDirectionAt,
} from '../camera/light';
import { CUT_CLOSE_P, CUT_OPEN_P, CUT_SETKEY_P, createLadder } from '../timeline/ladder';
import { INKPAPER_FRAG, INKPAPER_VERT, TERMINATOR, TERMINATOR_WIDTH } from '../materials/inkpaper.glsl';
import { FILM_GAUGE, HOLE_CELLS, KEYS, aspectLens, holeCellsPerWidth, upOf } from '../camera/keys';
import { lcg } from '../textures/worley';
import { CROWN_Y, DEPTH, FRONT_TOP_Y, HALF_W } from './printer';
import {
  CROWD_PAIR, CROWD_PAIR_GAP_M, CROWD_YAW_JITTER_DEG, CROWD_Z, CROWD_Z_JITTER, DOLL_A, DOLL_B,
  createCrowd, crowdRows, dollOutline, dollTriangles,
} from './crowd';
import type { Mats } from '../types';
import {
  COIN_COUNT, COIN_CORNER, COIN_MIN_GAP_M, COIN_R, COIN_REST_TILT_DEG, COIN_RING, COIN_ROW_X,
  COIN_ROW_Z, COIN_SEGMENTS, COIN_START, COIN_T, COIN_TICKS, TAPE_PRINT_RECT, centreGap, coinPath,
  coinPose, coinSlot, discClearance, pathLengths,
} from './coins';

describe('horizon: the P0 ridge profile', () => {
  it('ships 120 seeded closes and normalises them onto 0..1 with both ends reached', () => {
    expect(RIDGE_SEED).toHaveLength(RIDGE_SAMPLES);
    const unit = normaliseRidge(RIDGE_SEED);
    expect(unit).toHaveLength(RIDGE_SAMPLES);
    expect(Math.min(...unit)).toBeCloseTo(0, 12);
    expect(Math.max(...unit)).toBeCloseTo(1, 12);
  });

  it('is deterministic: the same seed gives the same series', () => {
    expect(normaliseRidge(RIDGE_SEED)).toEqual(normaliseRidge(RIDGE_SEED));
  });

  it('normalises a FLAT series to 0.5, not to a wall at `lo`', () => {
    const flat = normaliseRidge(new Array<number>(120).fill(7));
    expect(new Set(flat)).toEqual(new Set([0.5]));
  });

  it('resamples a series of the wrong length to 120 points', () => {
    expect(normaliseRidge([1, 2, 3, 4])).toHaveLength(RIDGE_SAMPLES);
    expect(normaliseRidge([])).toHaveLength(RIDGE_SAMPLES);
  });

  it('keeps every ridge height inside its DESIGN §1.5 band', () => {
    const unit = normaliseRidge(RIDGE_SEED);
    for (const u of unit) {
      const f = RIDGE.front.lo + (RIDGE.front.hi - RIDGE.front.lo) * u;
      const b = RIDGE.back.lo + (RIDGE.back.hi - RIDGE.back.lo) * u;
      expect(f).toBeGreaterThanOrEqual(RIDGE.front.lo);
      expect(f).toBeLessThanOrEqual(RIDGE.front.hi);
      expect(b).toBeGreaterThanOrEqual(RIDGE.back.lo);
      expect(b).toBeLessThanOrEqual(RIDGE.back.hi);
    }
  });
});

describe('horizon: the ring-radius haze', () => {
  it('keeps DESIGN §1.5\'s LAW at both radii', () => {
    expect(ridgeHazeLaw(700)).toBeCloseTo(1 - Math.exp(-640 / 1700), 15);
    expect(ridgeHazeLaw(900)).toBeCloseTo(1 - Math.exp(-840 / 1700), 15);
  });

  /** ERRATA 2026-12-03 18:18: strength and target re-tuned for the two ridge rings ONLY. */
  it('scales the law by the re-tuned strength and pulls toward sky.haze', () => {
    expect(RIDGE_HAZE_STRENGTH).toBe(0.1);
    expect(RIDGE_HAZE_TARGET).toBe(SKY.haze);
    expect(ridgeHaze(700)).toBeCloseTo(RIDGE_HAZE_STRENGTH * ridgeHazeLaw(700), 15);
    expect(ridgeHaze(900)).toBeCloseTo(RIDGE_HAZE_STRENGTH * ridgeHazeLaw(900), 15);
  });

  it('leaves the §1.8 ridge tokens untouched', () => {
    expect(RIDGE.front.lit).toBe('#C8C1D8');
    expect(RIDGE.back.lit).toBe('#AFA7C6');
  });

  it('is 0 at R 60 and never negative inside it', () => {
    expect(ridgeHaze(60)).toBe(0);
    expect(ridgeHaze(0)).toBe(0);
  });

  it('pulls the FARTHER ridge harder, which is what shrinks the delta', () => {
    expect(ridgeHaze(900)).toBeGreaterThan(ridgeHaze(700));
    const front = hazedRidgeColor('front');
    const back = hazedRidgeColor('back');
    expect(front.r).toBeGreaterThan(back.r);
  });

  /**
   * §1.8's delta row, which its table states is "what the palette above produces" — a TOKEN
   * property. It is MET, and the tabulated 1.32 : 1 / 9.2 is the token line to two digits in
   * WCAG form. The second half of this test records what the haze does to the pair as drawn;
   * that is a §1.5 consequence and not a failure against §1.8.
   */
  it('§1.8 ridgeFront/ridgeBack is a TOKEN row and the tokens MEET >= 1.20:1 / >= 7', () => {
    const { token } = ridgeContrast();
    const wcag = (token.frontY + 0.05) / (token.backY + 0.05);
    expect(token.ratio).toBeGreaterThanOrEqual(1.2);
    expect(token.dL).toBeGreaterThanOrEqual(7);
    // The two tabulated figures, to the precision §1.8 prints them.
    expect(wcag).toBeCloseTo(1.32, 2);
    expect(token.dL).toBeCloseTo(9.2, 1);
  });

  /**
   * ERRATA 2026-12-03 18:18 grades the pair AS DRAWN after haze. The as-drawn instrument read
   * front L* 79.620 / back L* 70.766 off the K0 framebuffer; the JS model must agree with it,
   * and it must clear the rows (WCAG form, as §1.8 tabulates).
   */
  it('the re-tuned haze keeps the pair AS DRAWN >= 1.20:1 and dL* >= 7', () => {
    const { hazed } = ridgeContrast();
    const wcag = (hazed.frontY + 0.05) / (hazed.backY + 0.05);
    expect(wcag).toBeGreaterThanOrEqual(1.2);
    expect(hazed.dL).toBeGreaterThanOrEqual(7);
    // The framebuffer is 8-bit sRGB, so model and pixel agree to a few tenths of an L*.
    expect(Math.abs(hazed.frontL - 79.62)).toBeLessThan(0.5);
    expect(Math.abs(hazed.backL - 70.77)).toBeLessThan(0.5);
  });

  /** The same check fails on the 1b-b haze (full strength, toward sky.hor) — it is not vacuous. */
  it('POSITIVE CONTROL: the 1b-b full-strength haze fails the same rows', () => {
    const Y = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;   // linear
    const old = (id: 'front' | 'back') => new THREE.Color(RIDGE[id].lit)
      .lerp(new THREE.Color(SKY.hor), ridgeHazeLaw(RIDGE[id].R));
    expect((Y(old('front')) + 0.05) / (Y(old('back')) + 0.05)).toBeLessThan(1.2);
  });
});

/** CIELAB from an sRGB hex, D65 — the same numbers the as-drawn instrument reports. */
function lab(hex: string): { L: number; C: number; h: number } {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const X = (0.4124564 * v[0] + 0.3575761 * v[1] + 0.1804375 * v[2]) / 0.95047;
  const Yv = 0.2126729 * v[0] + 0.7151522 * v[1] + 0.072175 * v[2];
  const Z = (0.0193339 * v[0] + 0.119192 * v[1] + 0.9503041 * v[2]) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const L = 116 * f(Yv) - 16;
  const a = 500 * (f(X) - f(Yv));
  const b = 200 * (f(Yv) - f(Z));
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

/**
 * The 1b-b P0 series (a geometric random walk, ±3.1 % a day with a +0.22 % drift, from the same
 * seed), kept HERE as the positive control for the slope floor that replaced it.
 */
const WALK_1BB: readonly number[] = (() => {
  const rnd = lcg(HORIZON_SEED);
  const out: number[] = [];
  let p = 118;
  for (let i = 0; i < RIDGE_SAMPLES; i += 1) {
    p *= 1 + 0.0022 + (rnd() - 0.5) * 0.062;
    out.push(p);
  }
  return out;
})();

const ARTBOARDS: Array<[number, number]> = [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]];

/**
 * K0 at an artboard, dollied toward its look point, through the production aspect lens (the
 * 16:9 zoom also at ERRATA 21:16's k 1.155 when `k` is given).
 */
function k0Cam(w: number, h: number, dolly: number, k?: number): THREE.PerspectiveCamera {
  const key = KEYS.K0;
  const cam = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
  cam.filmGauge = FILM_GAUGE;
  cam.setFocalLength(key.f);
  const look = new THREE.Vector3(...key.look);
  cam.position.copy(new THREE.Vector3(...key.pos).sub(look).multiplyScalar(dolly).add(look));
  cam.lookAt(look);
  cam.updateMatrixWorld(true);
  const lens = aspectLens('K0', w, h);
  cam.zoom = k !== undefined && lens.zoom !== 1 ? 1 / k : lens.zoom;
  if (lens.shiftY !== 0) cam.setViewOffset(cam.aspect, 1, 0, lens.shiftY, cam.aspect, 1);
  cam.updateProjectionMatrix();
  return cam;
}

/** Every K0 frame the slope floor is graded in: 4 artboards × dolly 1 / 0.97 (× k 1.155 at 16:9). */
function k0Frames(): Array<{ w: number; h: number; cam: THREE.PerspectiveCamera }> {
  const out: Array<{ w: number; h: number; cam: THREE.PerspectiveCamera }> = [];
  for (const [w, h] of ARTBOARDS) for (const d of [1, 0.97]) {
    out.push({ w, h, cam: k0Cam(w, h, d) });
    if (aspectLens('K0', w, h).zoom !== 1) out.push({ w, h, cam: k0Cam(w, h, d, 1.155) });
  }
  return out;
}

/** A ring's closes in CSS px through `cam` (dpr 1: one CSS px is one device px), with view depth. */
function ringOnScreen(cam: THREE.PerspectiveCamera, w: number, h: number, R: number, ys: readonly number[]): number[][] {
  return ys.map((y, i) => {
    const t = closeTheta(i);
    const v = new THREE.Vector3(R * Math.sin(t), y, R * Math.cos(t));
    const depth = -v.clone().applyMatrix4(cam.matrixWorldInverse).z;
    v.project(cam);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, depth];
  });
}

/**
 * The longest run, in CSS px at dpr 1, that a 50 %-coverage edge can hold on one pixel row along
 * this polyline inside [0, w]: 1 / slope on a segment that continues the same way, and
 * 1 / s_left + 1 / s_right at an extremum, where both segments share their top (or bottom) row.
 * A REAL flat close (two equal consecutive closes) is excluded, as ERRATA 21:27 says.
 */
function longestRun(P: readonly number[][], w: number): number {
  const inFrame = (a: number[], b: number[]) => a[2] > 0 && b[2] > 0
    && Math.min(w, Math.max(a[0], b[0])) > Math.max(0, Math.min(a[0], b[0]));
  const run = (a: number[], b: number[]) => Math.abs(b[0] - a[0]) / Math.abs(b[1] - a[1]);
  let worst = 0;
  for (let i = 0; i < P.length - 1; i += 1) {
    const a = P[i]; const b = P[i + 1];
    if (!inFrame(a, b) || a[1] === b[1]) continue;
    worst = Math.max(worst, run(a, b));
    if (i + 2 < P.length) {
      const c = P[i + 2];
      const turns = Math.sign(b[1] - a[1]) === -Math.sign(c[1] - b[1]) && c[1] !== b[1];
      if (turns && inFrame(b, c)) worst = Math.max(worst, run(a, b) + run(b, c));
    }
  }
  return worst;
}

/** The worst `longestRun` over both rings and every K0 frame, for a series read at the shipped shifts. */
function worstRidgeRun(series: readonly number[]): number {
  const unit = normaliseRidge(series);
  const ring = (id: 'front' | 'back', shift: number) =>
    unit.map((_, i) => RIDGE[id].lo + (RIDGE[id].hi - RIDGE[id].lo) * unit[(i + shift) % RIDGE_SAMPLES]);
  let worst = 0;
  for (const { w, h, cam } of k0Frames()) {
    worst = Math.max(worst, longestRun(ringOnScreen(cam, w, h, RIDGE.front.R, ring('front', RIDGE_FRONT_SHIFT)), w));
    worst = Math.max(worst, longestRun(ringOnScreen(cam, w, h, RIDGE.back.R, ring('back', RIDGE_BACK_SHIFT)), w));
  }
  return worst;
}

/** The slope floor's two numbers over the CYCLIC move list (the 119 moves and the wrap 119 -> 0). */
function slopeFloor(unit: readonly number[]): { moves: number; minMove: number; worstApex: number; turns: number } {
  const n = unit.length;
  const cyc = unit.map((_, i) => unit[(i + 1) % n] - unit[i]);
  let worstApex = 0;
  let turns = 0;
  for (let i = 0; i < n; i += 1) {
    const a = cyc[i]; const b = cyc[(i + 1) % n];
    if (Math.sign(a) !== -Math.sign(b)) continue;
    turns += 1;
    worstApex = Math.max(worstApex, 1 / Math.abs(a) + 1 / Math.abs(b));
  }
  return { moves: cyc.length, minMove: Math.min(...cyc.map(Math.abs)), worstApex, turns };
}

/** The series' LEGS: maximal runs of same-signed close-to-close moves; `size` in fractions of the range. */
function legsOf(unit: readonly number[]): Array<{ dir: number; n: number; size: number }> {
  const out: Array<{ dir: number; n: number; size: number }> = [];
  for (let i = 1; i < unit.length; i += 1) {
    const m = unit[i] - unit[i - 1];
    const last = out[out.length - 1];
    if (last && Math.sign(m) === last.dir) { last.n += 1; last.size += Math.abs(m); }
    else out.push({ dir: Math.sign(m), n: 1, size: Math.abs(m) });
  }
  return out;
}

/**
 * Lag-k autocorrelation of the 119 close-to-close moves about their mean: the kitC3 verifier's
 * instrument (legs.test.ts `moveACF`), which measured −0.52 on the 21:27 series.
 */
function moveAcf(unit: readonly number[], k = 1): number {
  const m = unit.slice(1).map((v, i) => v - unit[i]);
  const mean = m.reduce((a, b) => a + b, 0) / m.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < m.length; i += 1) {
    den += (m[i] - mean) ** 2;
    if (i >= k) num += (m[i] - mean) * (m[i - k] - mean);
  }
  return num / den;
}

/** Two legs are NEAR-IDENTICAL when they have the same number of moves and sizes within 0.07 of the range. */
const alikeLegs = (a: { n: number; size: number }, b: { n: number; size: number }): boolean =>
  a.n === b.n && Math.abs(a.size - b.size) < 0.07;

/** The longest run of near-identical legs, each compared with the leg `step` before it (1: its neighbour; 2: the last leg the same way). */
function longestAlikeRun(legs: ReadonlyArray<{ n: number; size: number }>, step: 1 | 2): number {
  let run = 1;
  let worst = 1;
  for (let k = step; k < legs.length; k += 1) {
    run = alikeLegs(legs[k], legs[k - step]) ? run + 1 : 1;
    worst = Math.max(worst, run);
  }
  return worst;
}

/**
 * TRENDING STRETCHES: runs in which three successive highs AND the three lows between and
 * around them all step the same way by more than 0.04 of the range (a stair, not a zigzag).
 */
function trendingStretches(unit: readonly number[]): { up: number; down: number } {
  const legs = legsOf(unit);
  const highs: number[] = [];
  const lows: number[] = [];
  let u = unit[0];
  legs.forEach((l, k) => {
    u += l.dir * l.size;
    if (k === legs.length - 1) return;      // the last pivot is the series' end, not a turn
    (l.dir > 0 ? highs : lows).push(u);
  });
  const count = (sgn: number): number => {
    let n = 0;
    let run = 0;
    for (let k = 1; k < Math.min(highs.length, lows.length); k += 1) {
      const ok = sgn * (highs[k] - highs[k - 1]) > 0.04 && sgn * (lows[k] - lows[k - 1]) > 0.04;
      run = ok ? run + 1 : 0;
      if (run === 2) n += 1;
    }
    return n;
  };
  return { up: count(1), down: count(-1) };
}

/**
 * ERRATA 2026-12-03 21:27's P0 series, kept HERE as the positive control for 01:14: one steep
 * move (0.45–0.68) beside one slow leg (2–4 moves of 0.15–0.26) all the way round, from the same
 * seed. It meets the slope floor and reads as a saw blade.
 */
const SAW_2127: readonly number[] = (() => {
  const rnd = lcg(HORIZON_SEED);
  const min = 0.15; const slowEnd = 0.22; const slow = [0.15, 0.26]; const steep = [0.45, 0.68];
  const NEXT = 0.48;
  const lowest = (n: number) => (n === 1 ? steep[0] : 2 * slowEnd + (n - 2) * min);
  const highest = (n: number) => (n === 1 ? steep[1] : n * slow[1]);
  const moves: number[] = [];
  let u = 0.5;
  let dir = rnd() < 0.5 ? 1 : -1;
  let prevSlow = false;
  while (moves.length < RIDGE_SAMPLES - 1) {
    const room = dir > 0 ? 1 - u : u;
    const need = dir > 0 ? NEXT - u : u - (1 - NEXT);
    const fits = (n: number) => Math.max(lowest(n), need) <= Math.min(highest(n), room);
    let n = 1;
    if (!prevSlow && rnd() < 0.68) {
      const ok = [2, 3, 4].filter(fits);
      if (ok.length > 0) n = ok[Math.floor(rnd() * ok.length)];
    }
    const lo = Math.max(lowest(n), need);
    const hi = Math.min(highest(n), room);
    const size = lo + (hi - lo) * rnd();
    const leg: number[] = [];
    if (n === 1) leg.push(size);
    else {
      for (let k = 0; k < n; k += 1) leg.push(k === 0 || k === n - 1 ? slowEnd : min);
      let rest = size - lowest(n);
      for (let pass = 0; pass < 3 * n && rest > 1e-12; pass += 1) {
        const k = Math.floor(rnd() * n);
        const add = Math.min(rest, slow[1] - leg[k]) * (0.35 + 0.65 * rnd());
        leg[k] += add;
        rest -= add;
      }
      for (let k = 0; k < n && rest > 1e-12; k += 1) {
        const add = Math.min(rest, slow[1] - leg[k]);
        leg[k] += add;
        rest -= add;
      }
    }
    for (const m of leg) {
      if (moves.length >= RIDGE_SAMPLES - 1) break;
      moves.push(dir * m);
      u += dir * m;
    }
    prevSlow = n > 1;
    dir = -dir;
  }
  const unit = [0.5];
  for (const m of moves) unit.push(unit[unit.length - 1] + m);
  return unit;
})();

describe('horizon: the P0 ridge reads as PRICES, not serration (ERRATA 2026-12-04 01:14)', () => {
  const unit = normaliseRidge(RIDGE_SEED);
  const legs = legsOf(unit);
  const sizes = legs.map((l) => l.size);
  const saw = normaliseRidge(SAW_2127);
  const sd = (a: readonly number[]): number => {
    const mu = a.reduce((x, y) => x + y, 0) / a.length;
    return Math.sqrt(a.reduce((x, y) => x + (y - mu) ** 2, 0) / a.length);
  };

  it('holds the lag-1 autocorrelation of the daily moves inside −0.25 .. +0.35, by three conventions', () => {
    const acf = moveAcf(unit);
    expect(acf).toBeGreaterThanOrEqual(-0.25);
    expect(acf).toBeLessThanOrEqual(0.35);
    expect(acf).toBeCloseTo(-0.1476, 3);     // the number the lane reports
    // about zero instead of about the mean, and round the ring (the wrap move included)
    const m = unit.slice(1).map((v, i) => v - unit[i]);
    const aboutZero = m.slice(1).reduce((a, b, i) => a + b * m[i], 0) / m.reduce((a, b) => a + b * b, 0);
    const cyc = [...m, unit[0] - unit[unit.length - 1]];
    const mu = cyc.reduce((a, b) => a + b, 0) / cyc.length;
    const round = cyc.reduce((a, b, i) => a + (b - mu) * (cyc[(i + 1) % cyc.length] - mu), 0)
      / cyc.reduce((a, b) => a + (b - mu) ** 2, 0);
    for (const v of [aboutZero, round]) {
      expect(v).toBeGreaterThanOrEqual(-0.25);
      expect(v).toBeLessThanOrEqual(0.35);
    }
  });

  it('varies the rhythm: legs of 1, 2, 3 and 4 moves, no count more than 40 % of the legs', () => {
    expect(legs).toHaveLength(58);
    const hist = [1, 2, 3, 4].map((n) => legs.filter((l) => l.n === n).length);
    expect(hist).toEqual([20, 19, 15, 4]);
    for (const h of hist.slice(0, 3)) expect(h / legs.length).toBeLessThanOrEqual(0.4);
  });

  it('varies the amplitude: leg sizes 0.29–0.94 of the range, sd >= 0.18, with sub-half-range swings', () => {
    expect(Math.min(...sizes)).toBeGreaterThan(0.28);
    expect(Math.max(...sizes)).toBeGreaterThan(0.9);
    expect(sd(sizes)).toBeGreaterThanOrEqual(0.18);
    expect(sizes.filter((s) => s < 0.5).length).toBe(20);          // sub-half-range swings
    expect(sizes.filter((s) => s < 0.5).length / sizes.length).toBeGreaterThanOrEqual(0.3);
    expect(sizes.filter((s) => s > 0.75).length).toBe(16);         // and whole-range ones beside them
  });

  it('has no run of more than 3 near-identical legs, against the neighbour or the last leg the same way', () => {
    expect(longestAlikeRun(legs, 1)).toBeLessThanOrEqual(3);
    expect(longestAlikeRun(legs, 2)).toBeLessThanOrEqual(3);
    expect(Math.max(longestAlikeRun(legs, 1), longestAlikeRun(legs, 2))).toBe(2);
  });

  it('has trending stretches both ways: three highs and three lows in step', () => {
    const t = trendingStretches(unit);
    expect(t.up).toBeGreaterThanOrEqual(2);
    expect(t.down).toBeGreaterThanOrEqual(2);
  });

  it('POSITIVE CONTROL: the 21:27 saw meets the floor and fails every one of these', () => {
    const f = slopeFloor(saw);
    expect(f.minMove).toBeGreaterThanOrEqual(RIDGE_STEP.min);
    const sawLegs = legsOf(saw);
    expect(sawLegs).toHaveLength(69);
    expect(moveAcf(saw)).toBeLessThan(-0.5);                       // −0.516: the verifier's −0.52
    expect(sawLegs.filter((l) => l.n === 1).length / sawLegs.length).toBeGreaterThan(0.4);
    expect(sd(sawLegs.map((l) => l.size))).toBeLessThan(0.18);
    expect(longestAlikeRun(sawLegs, 2)).toBeGreaterThan(3);
    const t = trendingStretches(saw);
    expect(t.up + t.down).toBeLessThan(2);
  });
});

describe('horizon: the ridge edge is the LINE chart and nothing else (ERRATA 21:27)', () => {
  const unit = normaliseRidge(RIDGE_SEED);
  const heights = unit.map((u) => RIDGE.front.lo + (RIDGE.front.hi - RIDGE.front.lo) * u);
  const edge = ridgeEdge(RIDGE.front.R, heights);

  it('is one vertex per close, at the close\'s own arc angle, ON the line: no deckle', () => {
    expect(edge.theta).toHaveLength(RIDGE_SAMPLES);
    expect(edge.y).toHaveLength(RIDGE_SAMPLES);
    for (let i = 0; i < RIDGE_SAMPLES; i += 1) {
      expect(edge.closeAt[i]).toBe(i);
      expect(edge.theta[i]).toBe(closeTheta(i));
      expect(edge.y[i]).toBe(heights[i]);
      expect(edge.line[i]).toBe(heights[i]);
    }
  });

  it('builds the P0 series to the slope floor: every move >= RIDGE_STEP.min and every turn within RIDGE_STEP.apex, the wrap included', () => {
    const f = slopeFloor(unit);
    expect(f.moves).toBe(RIDGE_SAMPLES);     // 119 closes-to-close and the wrap, which both rings draw
    expect(f.minMove).toBeGreaterThanOrEqual(RIDGE_STEP.min);
    expect(f.worstApex).toBeLessThanOrEqual(RIDGE_STEP.apex);
    expect(f.turns).toBeGreaterThan(20);     // a skyline, not a ramp
    expect(RIDGE_STEP.apex).toBeCloseTo(1 / 0.45 + 1 / 0.22, 12);
  });

  it('POSITIVE CONTROL: the 1b-b walk breaks both halves of the floor', () => {
    const f = slopeFloor(normaliseRidge(WALK_1BB));
    expect(f.minMove).toBeLessThan(RIDGE_STEP.min);
    expect(f.worstApex).toBeGreaterThan(RIDGE_STEP.apex);
  });

  it('holds every in-frame segment and apex to <= 8 CSS px a row at dpr 1, both rings, every K0 frame', () => {
    expect(k0Frames()).toHaveLength(12);
    expect(worstRidgeRun(RIDGE_SEED)).toBeLessThanOrEqual(8);
  });

  it('POSITIVE CONTROL: the 1b-b random walk, drawn without its deckle, fails the same 8 px rule', () => {
    expect(worstRidgeRun(WALK_1BB)).toBeGreaterThan(8);
  });

  it('POSITIVE CONTROL: the apex rule catches a zigzag whose every segment alone passes', () => {
    const zig = Array.from({ length: 20 }, (_, i) => [6 * i, i % 2 === 0 ? 100 : 101, 1]);
    const lone = zig.slice(0, 2);
    expect(longestRun(lone, 1000)).toBeLessThanOrEqual(8);
    expect(longestRun(zig, 1000)).toBeGreaterThan(8);
  });

  it('POSITIVE CONTROL: a REAL flat close is excluded, a near-flat one is not', () => {
    expect(longestRun([[0, 100, 1], [400, 100, 1]], 1000)).toBe(0);
    expect(longestRun([[0, 100, 1], [400, 101, 1]], 1000)).toBe(400);
  });
});

describe('horizon: the front ring shift (art direction POLISH "RIDGE_FRONT_SHIFT")', () => {
  const ARTS: Array<[number, number]> = [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]];
  const k0 = (w: number, h: number, dolly: number): THREE.PerspectiveCamera => {
    const k = KEYS.K0;
    const cam = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
    cam.filmGauge = FILM_GAUGE;
    cam.setFocalLength(k.f);
    const look = new THREE.Vector3(...k.look);
    cam.position.copy(new THREE.Vector3(...k.pos).sub(look).multiplyScalar(dolly).add(look));
    cam.lookAt(look);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    return cam;
  };
  const ringH = (band: { lo: number; hi: number }, shift: number, series: readonly number[] = RIDGE_SEED): number[] => {
    const unit = normaliseRidge(series);
    return unit.map((_, i) => band.lo + (band.hi - band.lo) * unit[(i + shift) % RIDGE_SAMPLES]);
  };
  const screen = (cam: THREE.PerspectiveCamera, w: number, h: number, R: number, ys: number[]): number[][] =>
    ys.map((y, i) => {
      const t = closeTheta(i);
      const v = new THREE.Vector3(R * Math.sin(t), y, R * Math.cos(t)).project(cam);
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, v.z];
    });
  /** The printer's CSS-x span at this frame (DESIGN §2: 14.5 wide, 19 deep, 12.5 tall). */
  const printerSpan = (cam: THREE.PerspectiveCamera, w: number): [number, number] => {
    const xs: number[] = [];
    for (const x of [-7.25, 7.25]) for (const z of [-19, 0]) for (const y of [0, 12.5]) {
      xs.push(((new THREE.Vector3(x, y, z).project(cam).x + 1) / 2) * w);
    }
    return [Math.min(...xs), Math.max(...xs)];
  };
  /** Longest in-frame close-to-close front segment within ±1.5° of level, printer span removed. */
  const longestLevel = (shift: number, series: readonly number[] = RIDGE_SEED): number => {
    let worst = 0;
    for (const [w, h] of ARTS) for (const d of [1, 0.97]) {
      const cam = k0(w, h, d);
      const P = screen(cam, w, h, RIDGE.front.R, ringH(RIDGE.front, shift, series));
      const [p0, p1] = printerSpan(cam, w);
      for (let i = 0; i < RIDGE_SAMPLES - 1; i += 1) {
        const a = P[i]; const b = P[i + 1];
        if (Math.abs(a[2]) > 1 || Math.abs(b[2]) > 1) continue;
        const x0 = Math.max(0, Math.min(a[0], b[0])); const x1 = Math.min(w, Math.max(a[0], b[0]));
        if (x1 <= x0) continue;
        const deg = (Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180) / Math.PI;
        const lap = Math.max(0, Math.min(x1, p1) - Math.max(x0, p0));
        if (deg <= 1.5) worst = Math.max(worst, x1 - x0 - lap);
      }
    }
    return worst;
  };
  /** Fewest CSS columns, over every frame, where the front crest stands above the back ring. */
  const fewestSkyCols = (shift: number): number => {
    let fewest = Infinity;
    for (const [w, h] of ARTS) for (const d of [1, 0.97]) {
      const cam = k0(w, h, d);
      const F = screen(cam, w, h, RIDGE.front.R, ringH(RIDGE.front, shift));
      const B = screen(cam, w, h, RIDGE.back.R, ringH(RIDGE.back, RIDGE_BACK_SHIFT));
      const yAt = (Q: number[][], x: number): number => {
        for (let i = 0; i < Q.length - 1; i += 1) {
          const a = Q[i]; const b = Q[i + 1];
          if (Math.abs(a[2]) > 1 || Math.abs(b[2]) > 1) continue;
          if (x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && a[0] !== b[0]) {
            return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
          }
        }
        return NaN;
      };
      let n = 0;
      for (let x = 0; x < w; x += 1) if (yAt(F, x) < yAt(B, x) - 1) n += 1;
      fewest = Math.min(fewest, n);
    }
    return fewest;
  };

  it('leaves no front run over 120 CSS px within ±1.5° of level in the K0 hole, 1280–1920 × dolly 1/0.97', () => {
    expect(longestLevel(RIDGE_FRONT_SHIFT)).toBeLessThanOrEqual(120);
  });

  it('POSITIVE CONTROL: the 1b-b walk\'s unshifted front ring held a 141 px level run', () => {
    expect(longestLevel(0, WALK_1BB)).toBeGreaterThan(140);
  });

  it('keeps the front crest above the back ring in >= 280 columns of every K0 frame', () => {
    expect(fewestSkyCols(RIDGE_FRONT_SHIFT)).toBeGreaterThanOrEqual(280);
  });

  it('POSITIVE CONTROL: reading the back ring\'s own rotation, the front crest meets the sky nowhere', () => {
    expect(fewestSkyCols(RIDGE_BACK_SHIFT)).toBe(0);
  });
});

describe('horizon: the clouds (ERRATA 18:20)', () => {
  it('shade is a paper-family violet: L* 78–88 on the world ink\'s hue axis', () => {
    const shade = lab(CLOUD_SHADE);
    const ink = lab('#3E2F8F');                     // DESIGN §1.8 `world.ink`
    expect(shade.L).toBeGreaterThanOrEqual(78);
    expect(shade.L).toBeLessThanOrEqual(88);
    expect(shade.L).toBeCloseTo(82.39, 2);
    expect(Math.abs(shade.h - ink.h)).toBeLessThan(1);
    expect(shade.C).toBeGreaterThan(8);             // a violet, not a grey
  });

  it('shade is lighter than both ridges AS DRAWN (the JS model of the as-drawn pair)', () => {
    const { hazed } = ridgeContrast();
    expect(lab(CLOUD_SHADE).L).toBeGreaterThan(hazed.frontL);
    expect(lab(CLOUD_SHADE).L).toBeGreaterThan(hazed.backL);
  });

  it('POSITIVE CONTROL: the void 1b-b grey #848286 fails the L* band', () => {
    expect(lab('#848286').L).toBeLessThan(78);
  });

  for (const w of [CLOUD.wMin, (CLOUD.wMin + CLOUD.wMax) / 2, CLOUD.wMax]) {
    it(`outline of a ${w} m cloud stays inside its strip, clockwise, with TORN ends`, () => {
      const pts = cloudOutline(w, HORIZON_SEED ^ 0xc10);
      // Bounds: the strip's half-length plus the longest outward tooth; half-height plus drift;
      // plus the curl, whose outer (lower) edge swings out and up by < 2 m at 15°.
      for (const [x, y] of pts) {
        expect(Math.abs(x)).toBeLessThanOrEqual(w / 2 + CLOUD_TEAR.teeth[1] + 2);
        expect(Math.abs(y)).toBeLessThanOrEqual(CLOUD.h / 2 + 1.4 + 2);
      }
      // Clockwise in (x, y): negative shoelace area.
      let a = 0;
      for (let k = 0; k < pts.length; k += 1) {
        const [x0, y0] = pts[k];
        const [x1, y1] = pts[(k + 1) % pts.length];
        a += x0 * y1 - x1 * y0;
      }
      expect(a).toBeLessThan(0);
      // Torn, not square-cut: the right half's outermost points (the tear) spread >= 1 m in x
      // and no two consecutive tear points share an x.
      const ends = pts.filter(([x]) => x > w / 2 - CLOUD_TEAR.slant[1] - CLOUD_TEAR.bite[1] - 0.5);
      const xs = ends.map(([x]) => x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(1);
      for (let k = 1; k < xs.length; k += 1) expect(xs[k]).not.toBe(xs[k - 1]);
    });
  }

  it('curls ONE end of every cloud by 8–15°: the shipped ones as authored, any other seeded', () => {
    expect(CLOUD_CURLS).toHaveLength(CLOUD.count);
    for (let i = 0; i < CLOUD.count; i += 1) {
      for (const c of [CLOUD_CURLS[i], cloudCurl(HORIZON_SEED ^ (0xc10 + i * 0x101))]) {
        expect([-1, 1]).toContain(c.end);
        expect(c.deg).toBeGreaterThanOrEqual(CLOUD_CURL.deg[0]);
        expect(c.deg).toBeLessThanOrEqual(CLOUD_CURL.deg[1]);
      }
    }
    // The two K0 clouds (1 low left, 2 high right) curl their outer ends, by different amounts.
    expect([CLOUD_CURLS[1].end, CLOUD_CURLS[2].end]).toEqual([-1, 1]);
    expect(Math.abs(CLOUD_CURLS[1].deg - CLOUD_CURLS[2].deg)).toBeGreaterThanOrEqual(3);
  });

  it('bends the last 15 % along an arc: tip tangent turned by deg, length kept, the rest untouched', () => {
    const w = 80; const deg = 12;
    const line: Array<[number, number]> = Array.from({ length: 801 }, (_, k) => [-w / 2 + (k * w) / 800, 0]);
    const bent = curlOutline(line, w, 1, deg);
    // Untouched up to the pivot at x = w/2 − 0.15 w.
    const pivot = w / 2 - CLOUD_CURL.span * w;
    line.forEach(([x], k) => { if (x <= pivot) expect(bent[k]).toEqual(line[k]); });
    // The tip's tangent has turned by `deg`, upward.
    const [a, b] = [bent[799], bent[800]];
    expect((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI).toBeCloseTo(deg, 1);
    // Arc length preserved.
    let len = 0; for (let k = 1; k < bent.length; k += 1) len += Math.hypot(bent[k][0] - bent[k - 1][0], bent[k][1] - bent[k - 1][1]);
    expect(len).toBeCloseTo(w, 3);
  });

  it('POSITIVE CONTROL: curling the right end leaves the left end where it was', () => {
    const w = 80;
    const line: Array<[number, number]> = [[-40, 0], [-35, 0], [35, 0], [40, 0]];
    const bent = curlOutline(line, w, 1, 15);
    expect(bent[0]).toEqual(line[0]);
    expect(bent[3][1]).toBeGreaterThan(0.5);
  });

  it('POSITIVE CONTROL: a square-cut bar fails the torn-end spread', () => {
    const w = 60;
    const bar: Array<[number, number]> = [[-30, 3], [30, 3], [30, 0], [30, -3], [-30, -3]];
    const ends = bar.filter(([x]) => x > w / 2 - CLOUD_TEAR.slant[1] - CLOUD_TEAR.bite[1] - 0.5);
    const xs = ends.map(([x]) => x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(1);
  });

  it('is deterministic in its seed', () => {
    expect(cloudOutline(70, 3)).toEqual(cloudOutline(70, 3));
  });
});

describe('horizon: the cloud wrap', () => {
  it('drifts +X at 0.6 m per path-s', () => {
    expect(cloudX(0, 10) - cloudX(0, 0)).toBeCloseTo(CLOUD_DRIFT * 10, 12);
  });

  it('wraps over exactly 1600 m and stays inside the band', () => {
    for (let T = 0; T < 4000; T += 7) {
      const x = cloudX(-520, T);
      expect(x).toBeGreaterThanOrEqual(-CLOUD_WRAP / 2);
      expect(x).toBeLessThanOrEqual(CLOUD_WRAP / 2);
    }
    expect(cloudX(0, 0)).toBeCloseTo(cloudX(0, CLOUD_WRAP / CLOUD_DRIFT), 9);
  });

  it('puts every shipped cloud\'s wrap seam far outside the piece\'s T 0..51', () => {
    for (const [x0] of CLOUD_TABLE) {
      expect(cloudWrapT(x0)).toBeGreaterThan(1000);
    }
  });

  /**
   * The POSITIVE CONTROL for the "no pop" accept, in arithmetic: a cloud whose x0 is chosen
   * to cross the seam inside the window DOES jump the full wrap distance in one step, so the
   * absence of a jump in T 0..45 is a fact about the placement and not about the instrument.
   */
  it('a cloud placed ON the seam jumps the full 1600 m across one step', () => {
    const x0 = CLOUD_WRAP / 2 - CLOUD_DRIFT * 10;   // crosses at T = 10
    const before = cloudX(x0, 9.99);
    const after = cloudX(x0, 10.01);
    expect(Math.abs(after - before)).toBeGreaterThan(CLOUD_WRAP * 0.99);
  });
});

describe('horizon: the cloud placements (art direction POLISH "cloud re-seed")', () => {
  const ARTS: Array<[number, number]> = [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]];
  /** `lens`: the page's aspect lens (`aspectLens`: zoom, and the view offset where it shifts). */
  type Ref = { dolly?: number; pan?: number; tilt?: number; lens?: boolean };
  type Box = { x0: number; x1: number; y0: number; y1: number; behind: boolean };
  const cam = (id: keyof typeof KEYS, w: number, h: number, r: Ref = {}): THREE.PerspectiveCamera => {
    const k = KEYS[id];
    const c = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
    c.filmGauge = FILM_GAUGE;
    c.setFocalLength(k.f);
    const up = upOf(k);
    c.up.set(up[0], up[1], up[2]);
    const look = new THREE.Vector3(...k.look);
    c.position.copy(new THREE.Vector3(...k.pos).sub(look).multiplyScalar(r.dolly ?? 1).add(look));
    c.lookAt(look);
    if (r.pan) c.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (r.pan * Math.PI) / 180);
    if (r.tilt) c.rotateX((r.tilt * Math.PI) / 180);
    c.updateMatrixWorld(true);
    if (r.lens) {
      const lens = aspectLens(id, w, h);
      c.zoom = lens.zoom;
      if (lens.shiftY !== 0) c.setViewOffset(c.aspect, 1, 0, lens.shiftY, c.aspect, 1);
    }
    c.updateProjectionMatrix();
    return c;
  };
  const corners = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): THREE.Vector3[] => {
    const o: THREE.Vector3[] = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) o.push(new THREE.Vector3(cx + a * hx, cy + b * hy, cz + d * hz));
    return o;
  };
  const box = (c: THREE.PerspectiveCamera, w: number, h: number, pts: THREE.Vector3[]): Box => {
    const b: Box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, behind: false };
    for (const p of pts) {
      if (p.clone().applyMatrix4(c.matrixWorldInverse).z > -1) { b.behind = true; continue; }
      const s = p.clone().project(c);
      const X = ((s.x + 1) / 2) * w; const Y = ((1 - s.y) / 2) * h;
      b.x0 = Math.min(b.x0, X); b.x1 = Math.max(b.x1, X); b.y0 = Math.min(b.y0, Y); b.y1 = Math.max(b.y1, Y);
    }
    return b;
  };
  /** A cloud's bounding box: its length, the strip's 6 m plus the 1.4 m centre-line drift, 0.5 m deep. */
  const cloudPts = (row: readonly number[], T: number) => corners(cloudX(row[0], T), row[1], row[2], row[3] / 2, 4.4, 0.25);
  const status = (b: Box, w: number, h: number, m: number): 'in' | 'out' | 'cut' => {
    if (!b.behind && b.x0 >= m && b.x1 <= w - m && b.y0 >= m && b.y1 <= h - m) return 'in';
    if (b.behind && !Number.isFinite(b.x0)) return 'out';
    if (!b.behind && (b.x1 < 0 || b.x0 > w || b.y1 < 0 || b.y0 > h)) return 'out';
    return 'cut';
  };
  const lap = (a: Box, b: Box, m: number) => !(a.x1 + m < b.x0 || b.x1 + m < a.x0 || a.y1 + m < b.y0 || b.y1 + m < a.y0);
  const OLD_1BB = [[-520, 120, -760, 90], [-190, 160, -1000, 75], [140, 200, -1240, 60]] as const;
  /** Min over the four artboards of |Δ screen-y| between the two K0-visible clouds, and max length ratio. */
  const k0Pair = (rows: ReadonlyArray<readonly number[]>): { dy: number; ratio: number; inside: number[][] } => {
    let dy = Infinity; let ratio = 0; const inside: number[][] = [];
    for (const [w, h] of ARTS) {
      const c = cam('K0', w, h);
      const bs = rows.map((r) => box(c, w, h, cloudPts(r, 0)));
      const ins = bs.map((b, i) => (status(b, w, h, 16) === 'in' ? i : -1)).filter((i) => i >= 0);
      inside.push(ins);
      if (ins.length !== 2) continue;
      const [a, b] = ins.map((i) => bs[i]);
      dy = Math.min(dy, Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2));
      const la = a.x1 - a.x0; const lb = b.x1 - b.x0;
      ratio = Math.max(ratio, Math.min(la, lb) / Math.max(la, lb));
    }
    return { dy, ratio, inside };
  };

  it('shows exactly two clouds at K0, wholly in frame, at all four artboards × dolly 1/0.97 × T 0/2.4', () => {
    for (const [w, h] of ARTS) for (const d of [1, 0.97]) for (const T of [0, 2.4]) {
      const c = cam('K0', w, h, { dolly: d });
      const st = CLOUD_TABLE.map((r) => status(box(c, w, h, cloudPts(r, T)), w, h, 16));
      expect(st).toEqual(['out', 'in', 'in']);
    }
  });

  it('separates the two K0 clouds by >= 60 CSS px in height and >= 30 % in length', () => {
    const p = k0Pair(CLOUD_TABLE);
    expect(p.dy).toBeGreaterThanOrEqual(60);
    expect(p.ratio).toBeLessThanOrEqual(0.7);
  });

  it('POSITIVE CONTROL: the 1b-b spread put its two K0 clouds < 60 px apart in height', () => {
    expect(k0Pair(OLD_1BB).dy).toBeLessThan(60);
  });

  it('cuts no cloud at M0\'s frame edge at T 0 (wholly out, or >= 24 px inside)', () => {
    const c = cam('M0', 390, 844);
    for (const r of CLOUD_TABLE) expect(status(box(c, 390, 844, cloudPts(r, 0)), 390, 844, 24)).not.toBe('cut');
  });

  it('POSITIVE CONTROL: the 1b-b cloud 1 WAS cut at M0\'s left edge', () => {
    const c = cam('M0', 390, 844);
    expect(status(box(c, 390, 844, cloudPts(OLD_1BB[1], 0)), 390, 844, 24)).toBe('cut');
  });

  const SPIN_SHOTS: Array<[keyof typeof KEYS, number, Ref]> = [
    ['K2', 17.7, {}], ['K2', 20.7, { pan: 1 }], ['K2', 20.7, { pan: -1 }],
    ['K3', 24.0, {}], ['K3', 27.0, { tilt: -6 }],
    ['K5', 33.6, {}], ['K5', 37.2, { dolly: 0.97, tilt: -0.8 }],
    ['K7', 46.2, {}], ['K7', 51.0, {}],
  ];
  // The spindle's upper half, pile top and point included, 3 m over the point for margin; the
  // half-width is the 1b-b slip's 8.6 m reach, which the kitC4 folded slip (8.54 m) sits inside.
  const tops = (lo: number, hi: number, table: ReadonlyArray<readonly number[]> = SPINDLE_TABLE) =>
    table.map(([x, z]) => corners(x, (lo + hi) / 2, z, 8.6, (hi - lo) / 2, 8.6));
  const spinTops = tops(SPINDLE.h / 2, SPINDLE.h + SPINDLE_TIP);
  /** The 1b-b spindles where they stood (rows 0 and 2 were moved in the kitC4 polish)... */
  const SPIN_1BB = [[-175.76, -250], [261.68, -375], [-292.9, -500]] as const;
  /** ...and their 60 m top half (y 30–63): what the cloud table was first solved against. */
  const spinTops60 = tops(30, 63, SPIN_1BB);
  const spindleHits = (rows: ReadonlyArray<readonly number[]>, spinTops_ = spinTops): string[] => {
    const hits: string[] = [];
    for (const [id, T, r] of SPIN_SHOTS) for (const [w, h] of ARTS) {
      const c = cam(id, w, h, r);
      rows.forEach((row, i) => {
        const b = box(c, w, h, cloudPts(row, T));
        if (b.behind) return;
        spinTops_.forEach((st, j) => { const sb = box(c, w, h, st); if (!sb.behind && lap(b, sb, 16)) hits.push(`${id}@${T} ${w} cloud${i}/spindle${j}`); });
      });
    }
    return hits;
  };

  it('keeps every cloud >= 16 px clear of the spindle tops at K2, K3, K5 and K7 across their holds', () => {
    expect(spindleHits(CLOUD_TABLE)).toEqual([]);
  });

  it('...and rows 1 and 2 of the 60 m spindle tops the table was first solved against', () => {
    // Row 0 was re-solved in kitC4 polish 2 against the spindles as they stand (the test above): it
    // now crosses where the 1b-b spindle 0 stood at (−175.76, −250), which the first polish moved.
    expect(spindleHits(CLOUD_TABLE.slice(1), spinTops60)).toEqual([]);
  });

  it('POSITIVE CONTROL: the 1b-b spread put a cloud on a (60 m) spindle top', () => {
    expect(spindleHits(OLD_1BB, spinTops60).length).toBeGreaterThan(0);
  });

  /** The smallest angle, degrees, between the T 0 sun and any point of a cloud's box, from K0's eye. */
  const sunGap = (row: readonly number[]): number => {
    const eye = new THREE.Vector3(...KEYS.K0.pos);
    const sun = sunDirectionAt(0);
    let min = Infinity;
    for (let i = 0; i <= 10; i += 1) for (const dy of [-4.4, 4.4]) {
      const d = new THREE.Vector3(row[0] - row[3] / 2 + (row[3] * i) / 10, row[1] + dy, row[2]).sub(eye).normalize();
      min = Math.min(min, (Math.acos(Math.min(1, d.dot(sun))) * 180) / Math.PI);
    }
    return min;
  };

  it('keeps every cloud >= 5° off the K0 sun (ERRATA 01:13: az −15.4°, el 8.2°)', () => {
    for (const r of CLOUD_TABLE) expect(sunGap(r)).toBeGreaterThanOrEqual(5);
    expect(sunGap(CLOUD_TABLE[1])).toBeGreaterThan(9.5);
  });

  it('POSITIVE CONTROL: cloud 1 where it stood before the polish (x0 −360) was under 2° from the sun', () => {
    expect(sunGap([-360, 200, -1500, 60])).toBeLessThan(2);
  });

  /**
   * ERRATA 2026-12-04 18:10: under cam4's K2, cloud 2 stands clear of the window's LEFT edge (the
   * textL hole's 40 cells), wholly on one side of it, at K2's hold ends (T 17.7, and T 20.7 with
   * the ±1° pan envelope), through the page's aspect lens, at the four artboards. The gap in CSS
   * px; negative when the cloud straddles the edge.
   */
  const k2EdgeGap = (row: readonly number[]): number => {
    let gap = Infinity;
    for (const [w, h] of ARTS) for (const [T, r] of [[17.7, {}], [20.7, { pan: 1 }], [20.7, { pan: -1 }]] as Array<[number, Ref]>) {
      const b = box(cam('K2', w, h, { ...r, lens: true }), w, h, cloudPts(row, T));
      const edge = (HOLE_CELLS[KEYS.K2.hole].left * w) / holeCellsPerWidth(w);
      gap = Math.min(gap, b.x1 <= edge ? edge - b.x1 : b.x0 >= edge ? b.x0 - edge : -Math.min(edge - b.x0, b.x1 - edge));
    }
    return gap;
  };

  it('stands cloud 2 >= 40 CSS px clear of K2\'s window left edge, wholly outside it (ERRATA 18:10)', () => {
    expect(k2EdgeGap(CLOUD_TABLE[2])).toBeGreaterThanOrEqual(40);
  });

  it('POSITIVE CONTROL: cloud 2 at (60, 200, −1100, 90) straddled that edge', () => {
    expect(k2EdgeGap([60, 200, -1100, 90])).toBeLessThan(0);
  });

  it('stays inside DESIGN §1.5\'s 60–90 m length and y 120–200', () => {
    for (const [, y, , w] of CLOUD_TABLE) {
      expect(w).toBeGreaterThanOrEqual(CLOUD.wMin);
      expect(w).toBeLessThanOrEqual(CLOUD.wMax);
      expect(y).toBeGreaterThanOrEqual(CLOUD.yMin);
      expect(y).toBeLessThanOrEqual(CLOUD.yMax);
    }
    expect(CLOUD_TABLE).toHaveLength(CLOUD.count);
  });
});

describe('horizon: the spindles are receipt spikes, not masts (ERRATA 2026-12-04 01:18 e)', () => {
  const poses = spindleSlipPoses();
  const { reach, drop } = spindleSlipExtent();
  const rad = (deg: number) => (deg * Math.PI) / 180;
  /** How far a tilted slip's long edge lifts or sinks over half its depth. */
  const lift = (p: { tiltDeg: number }) => Math.sin(rad(Math.abs(p.tiltDeg))) * (SPINDLE_PILE.d / 2);

  it('is shortened under the ruling\'s 30 m: 24 m to the point, where the 1b-b mast stood 60', () => {
    expect(SPINDLE.h).toBe(24);
    expect(SPINDLE.h).toBeLessThan(30);
    expect(SPINDLE.h + SPINDLE_TIP).toBeLessThan(30);
  });

  it('piles nine slips 1.25 m apart on the pin\'s lower two thirds and leaves the pin bare above', () => {
    expect(poses).toHaveLength(SPINDLE.slips);
    expect(SPINDLE.slips).toBe(9);
    for (let j = 1; j < poses.length; j += 1) expect(poses[j].y - poses[j - 1].y).toBeCloseTo(SPINDLE_PILE.pitch, 12);
    // A tilted slip's highest corner is its middle panel's lifted edge; its lowest, a wing end's sunk edge.
    const top = Math.max(...poses.map((p) => p.y + lift(p)));
    const bottom = Math.min(...poses.map((p) => p.y - drop - lift(p)));
    expect(bottom).toBeGreaterThan(SPINDLE_BASE.h + 0.5);     // the lowest wing end clears the base disc
    expect(top).toBeLessThan(SPINDLE.h * (2 / 3));
    // The bare pin and its point: at least a third of the spindle.
    expect((SPINDLE.h - top) / SPINDLE.h).toBeGreaterThan(1 / 3);
  });

  it('folds every slip over the pin, so it shows paper and not an edge, and every wing hangs past the slip below', () => {
    const panels = spindleSlipPanels();
    expect(panels).toHaveLength(3);
    expect(panels[0]).toEqual({ len: SPINDLE_PILE.mid, x: 0, y: 0, rollDeg: 0, outer: 0 });
    for (const side of [1, -1] as const) {
      const w = panels.find((q) => q.outer === side)!;
      const a = rad(w.rollDeg);
      // The wing's inner end is ON the middle panel's end (the fold), its outer end `drop` below it.
      const end = (s: number) => ({ x: w.x + s * (w.len / 2) * Math.cos(a), y: w.y + s * (w.len / 2) * Math.sin(a) });
      expect(end(-side).x).toBeCloseTo(side * SPINDLE_PILE.mid / 2, 9);
      expect(end(-side).y).toBeCloseTo(0, 9);
      expect(end(side).y).toBeCloseTo(-drop, 9);
      expect(Math.abs(end(side).x)).toBeCloseTo(SPINDLE_PILE.mid / 2 + SPINDLE_PILE.wing * Math.cos(rad(SPINDLE_PILE.fold)), 9);
    }
    // Seen from the side a slip stands `drop` tall: more than 10 × the card's own edge.
    expect(drop).toBeCloseTo(2.2795, 3);
    expect(drop / SPINDLE_PILE.t).toBeGreaterThan(10);
    // ...and hangs past the next slip down: a pile, not yards.
    expect(drop).toBeGreaterThan(SPINDLE_PILE.pitch * 1.5);
  });

  it('POSITIVE CONTROL: a FLAT slip (the first kitC4 pile, fold 0) hangs nowhere and shows only its edge', () => {
    const flat = spindleSlipExtent({ mid: 6, wing: 3.5, fold: 0, d: 6.5 });
    expect(flat.drop).toBe(0);
    expect(flat.drop).toBeLessThan(2);                        // the 34 m pile's own 2 m pitch: gaps, not a pile
    for (const q of spindleSlipPanels({ mid: 6, wing: 3.5, fold: 0 })) { expect(q.y).toBeCloseTo(0, 12); expect(Math.abs(q.rollDeg)).toBe(0); }
  });

  it('POSITIVE CONTROL: the 1b-b mast spaced its 4 slips 12.5 m apart to its top — the "yards"', () => {
    const y1bb = [0, 1, 2, 3].map((j) => 8 + j * 12.5);
    const pitch = y1bb[1] - y1bb[0];
    expect(pitch / 10).toBeGreaterThan(1);                    // gap > the slip's own 10 m depth
    expect(SPINDLE_PILE.pitch / SPINDLE_PILE.d).toBeLessThan(0.35);
    expect(y1bb[3] / 60).toBeGreaterThan(2 / 3);              // slips to within the top third
  });

  it('follows §1.3\'s spike law: yaw 18°·j ± 7°, tilt steepening up the pile', () => {
    poses.forEach((p, j) => {
      expect(Math.abs(p.yawDeg - SPINDLE_PILE.yawStep * j)).toBeLessThanOrEqual(SPINDLE_PILE.yawJitter);
      expect(p.tiltDeg).toBeCloseTo(SPINDLE_PILE.tilt0 + SPINDLE_PILE.tiltStep * j, 12);
    });
    expect(spindleSlipPoses()).toEqual(poses);
  });

  it('stays inside the 1b-b silhouette: no slip reaches past the old 8.6 m, and each spindle is turned differently', () => {
    expect(reach).toBeLessThan(8.6);
    expect(reach).toBeGreaterThan(SPINDLE_BASE.r);            // the pile overhangs its base, as a bill spike's does
    expect(new Set(SPINDLE_YAW).size).toBe(SPINDLE.count);
    expect(SPINDLE_YAW).toHaveLength(SPINDLE_TABLE.length);
  });

  it('rims every slip in a strip that survives a pixel at the near spindle and stands proud of both faces', () => {
    expect(SPINDLE_RIM.proud).toBeGreaterThan(0);
    expect(SPINDLE_RIM.w).toBeGreaterThan(SPINDLE_RIM.score);
    expect(SPINDLE_RIM.w * 2).toBeLessThan(SPINDLE_PILE.d * 0.1);
  });

  it('stands every spindle at DESIGN §1.5\'s 250–500 m and every roll 380–800 m from the origin, ONE reading (ERRATA 2026-12-04 22:20)', () => {
    for (const [x, z] of SPINDLE_TABLE) { const r = Math.hypot(x, z); expect(r).toBeGreaterThanOrEqual(SPINDLE.near); expect(r).toBeLessThanOrEqual(SPINDLE.far); }
    // "one reading for all five rows, horizontal distance from the origin, band 380–800 m": every row
    // is read the same way, the horizontal (xz) distance from the origin.
    expect([SILO.near, SILO.far]).toEqual([380, 800]);
    const r = SILO_TABLE.map(([x, z]) => Math.hypot(x, z));
    for (const d of r) { expect(d).toBeGreaterThanOrEqual(SILO.near); expect(d).toBeLessThanOrEqual(SILO.far); }
    [619.7, 781.8, 480.1].forEach((d, i) => expect(r[i]).toBeCloseTo(d, 1));
    expect(SPINDLE_TABLE).toHaveLength(SPINDLE.count);
    expect(SILO_TABLE).toHaveLength(SILO.count);
  });

  it('POSITIVE CONTROL: the band can fail — row 1 is outside §1.5\'s old 380–620 m, and a row 820 m out is outside 380–800', () => {
    const band = (d: number, lo: number, hi: number) => d >= lo && d <= hi;
    expect(band(Math.hypot(...SILO_TABLE[1]), 380, 620)).toBe(false);          // 781.8 m: why the band was amended
    expect(band(Math.abs(SILO_TABLE[1][1]), 380, 620)).toBe(true);              // ...and why the old |z| reading hid it (601.3)
    expect(band(Math.hypot(820 * Math.sin(1), 820 * Math.cos(1)), SILO.near, SILO.far)).toBe(false);
  });

  it('is THREE rolls (ERRATA 2026-12-04 22:20): rows (558, −160) and (439, −31), in no frame, are deleted', () => {
    expect(SILO.count).toBe(3);
    expect(SILO_TABLE).toHaveLength(3);
    expect(SILO_YAW_DEG).toHaveLength(SILO.count);
    expect(SILO_SHEET_DEG).toHaveLength(SILO.count);
    for (const gone of [[558, -160], [439, -31]]) expect(SILO_TABLE.some(([x, z]) => x === gone[0] && z === gone[1])).toBe(false);
    // The kept three are kit5's rows 0, 1 and 3: the hero roll, the west roll and the K3 roll.
    expect(SILO_TABLE[1]).toEqual([-499.6, -601.3]);
    expect(SILO_TABLE[2]).toEqual([-407.1, -254.4]);
  });
});

describe('horizon: polish 2 placements (the hero roll at M0, cloud 0 at K3)', () => {
  /** A key's camera as the rig poses it at a hold (zoom 1: phones and the 16:10 desktops). */
  const cam = (id: keyof typeof KEYS, w: number, h: number, dolly = 1): THREE.PerspectiveCamera => {
    const k = KEYS[id];
    const c = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
    c.filmGauge = FILM_GAUGE;
    c.setFocalLength(k.f);
    const up = upOf(k);
    c.up.set(up[0], up[1], up[2]);
    const look = new THREE.Vector3(...k.look);
    c.position.copy(new THREE.Vector3(...k.pos).sub(look).multiplyScalar(dolly).add(look));
    c.lookAt(look);
    c.updateMatrixWorld(true);
    c.updateProjectionMatrix();
    return c;
  };
  type Box = { x0: number; x1: number; y0: number; y1: number };
  const box = (c: THREE.PerspectiveCamera, w: number, h: number, pts: THREE.Vector3[]): Box => {
    const b: Box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of pts) {
      const s = p.clone().project(c);
      const X = ((s.x + 1) / 2) * w; const Y = ((1 - s.y) / 2) * h;
      b.x0 = Math.min(b.x0, X); b.x1 = Math.max(b.x1, X); b.y0 = Math.min(b.y0, Y); b.y1 = Math.max(b.y1, Y);
    }
    return b;
  };
  /**
   * A roll: both end rims of the r 15 × 25 cylinder, sunk SILO_SINK, 64 points each, turned `yawDeg`
   * about its centre through the prop's own `siloMatrix` (the hero roll's SILO_YAW_DEG by default).
   */
  const roll = ([x, z]: readonly number[], yawDeg = x === SILO_TABLE[0][0] && z === SILO_TABLE[0][1] ? SILO_YAW_DEG[0] : 0): THREE.Vector3[] => {
    const o: THREE.Vector3[] = [];
    const mx = siloMatrix({ x, y: SILO.r - SILO_SINK, z, yawDeg });
    for (const dz of [-SILO.len / 2, SILO.len / 2]) for (let i = 0; i < 64; i += 1) {
      const a = (i / 64) * Math.PI * 2;
      o.push(new THREE.Vector3(Math.cos(a) * SILO.r, Math.sin(a) * SILO.r, dz).applyMatrix4(mx));
    }
    return o;
  };
  /** The printer body's box: x ±HALF_W, y 0 → the crown, z −DEPTH → the front face at 0. */
  const printerBox = (): THREE.Vector3[] => {
    const o: THREE.Vector3[] = [];
    for (const x of [-HALF_W, HALF_W]) for (const y of [0, CROWN_Y]) for (const z of [-DEPTH, 0]) o.push(new THREE.Vector3(x, y, z));
    return o;
  };
  const PHONES: Array<[number, number]> = [[375, 812], [390, 844], [430, 932]];
  /** CSS px the roll's right edge stands inside the printer's front-right edge at M0 (negative: it peeks). */
  const m0Inset = (row: readonly number[], yawDeg?: number): number => {
    let min = Infinity;
    for (const [w, h] of PHONES) for (const d of [1, 0.97]) {
      const c = cam('M0', w, h, d);
      const r = box(c, w, h, roll(row, yawDeg));
      const edge = box(c, w, h, [new THREE.Vector3(HALF_W, 0, 0), new THREE.Vector3(HALF_W, FRONT_TOP_Y, 0)]);
      expect(r.y0).toBeGreaterThan(edge.y0);           // the whole roll is under the printer's front top edge
      min = Math.min(min, edge.x0 - r.x1);
    }
    return min;
  };

  it('hides the hero roll, YAWED, behind the printer at M0 (375, 390 and 430 px wide; the hold\'s 3 % dolly)', () => {
    // 3.7 px on these key poses with the 25° yaw at (52.1, −617.5); square at (55.1, −617.5) it was 3.8.
    expect(m0Inset(SILO_TABLE[0])).toBeGreaterThanOrEqual(3);
  });

  it('POSITIVE CONTROL: the roll at (52.2, −498.5) peeked past the printer\'s right edge at M0', () => {
    expect(m0Inset([52.2, -498.5], 0)).toBeLessThan(-5);              // −13.7 px: the 10 px of spiral the page showed
  });

  it('POSITIVE CONTROL: yawed 25° where it stood square, (55.1, −617.5), the hero roll\'s rim peeked at M0', () => {
    expect(m0Inset([55.1, -617.5], 0)).toBeGreaterThanOrEqual(3);    // 3.8 px square
    expect(m0Inset([55.1, -617.5], 25)).toBeLessThan(0);              // −0.55 px: why the row moved 3 m west
  });

  it('keeps the hero roll the K0 roll: wholly in frame and >= 40 px clear of the printer at 1440 and 1280', () => {
    for (const [w, h] of [[1440, 900], [1280, 800]] as const) {
      const c = cam('K0', w, h);
      const r = box(c, w, h, roll(SILO_TABLE[0])); const p = box(c, w, h, printerBox());
      expect(r.x0 - p.x1).toBeGreaterThanOrEqual(40);                // 172 px at 1440, 153 at 1280
      expect(r.x1).toBeLessThanOrEqual(w - 88);                       // 153 px from the edge at 1440, 136 at 1280
    }
  });

  /** Degrees between the hero roll's cap normal and the horizontal ray to the K0 eye; + the −X flank's facing. */
  const capOff = (row: readonly number[], yawDeg: number): { deg: number; flank: number } => {
    const t = (yawDeg * Math.PI) / 180;
    const eye = new THREE.Vector3(...KEYS.K0.pos);
    const v = eye.sub(new THREE.Vector3(row[0], 0, row[1])).setY(0).normalize();
    const cap = new THREE.Vector3(Math.sin(t), 0, Math.cos(t));
    const flankX = new THREE.Vector3(-Math.cos(t), 0, Math.sin(t));    // the local −X flank, turned
    return { deg: (Math.acos(cap.dot(v)) * 180) / Math.PI, flank: flankX.dot(v) };
  };

  it('yaws the hero roll 20–30° (ERRATA 2026-12-04 22:20), so K0 sees its cap >= 20° off square and its −X flank', () => {
    expect(SILO_YAW_DEG[0]).toBeGreaterThanOrEqual(20);
    expect(SILO_YAW_DEG[0]).toBeLessThanOrEqual(30);
    expect(SILO_YAW_DEG.slice(1)).toEqual([0, 0]);
    const o = capOff(SILO_TABLE[0], SILO_YAW_DEG[0]);
    expect(o.deg).toBeGreaterThanOrEqual(20);                         // 28.3°
    // The flank the sheet's free end is ruled on (SILO_SHEET_DEG 152°, cos < 0) faces the eye.
    expect(o.flank).toBeGreaterThan(0.4);                             // 0.47
    expect(Math.cos((SILO_SHEET_DEG[0] * Math.PI) / 180)).toBeLessThan(0);
  });

  it('POSITIVE CONTROL: square to +Z the hero roll\'s cap stood 3.6° off the K0 eye — the end-on "target"', () => {
    const o = capOff([55.1, -617.5], 0);
    expect(o.deg).toBeLessThan(5);                                    // 3.57°
    expect(o.flank).toBeLessThan(0.1);                                // 0.06: no side to read
  });

  /** Cloud 0's box at T, against the printer's, at the K3 hold. */
  const k3Gap = (row: readonly number[]): number => {
    let min = Infinity;
    for (const [w, h] of [[1440, 900], [1280, 800]] as const) for (const T of [24, 25.6, 27]) {
      const c = cam('K3', w, h);
      const x = cloudX(row[0], T);
      const cl = box(c, w, h, [-1, 1].flatMap((a) => [-4.4, 4.4].map((b) => new THREE.Vector3(x + (a * row[3]) / 2, row[1] + b, row[2]))));
      const p = box(c, w, h, printerBox());
      // the horizontal gap if they share rows, else the vertical one; negative when the boxes overlap
      const gx = Math.max(p.x0 - cl.x1, cl.x0 - p.x1); const gy = Math.max(p.y0 - cl.y1, cl.y0 - p.y1);
      min = Math.min(min, Math.max(gx, gy));
    }
    return min;
  };

  it('stands cloud 0 clear of the printer at the K3 hold, not half behind it (the old stub beside the gate leg)', () => {
    expect(k3Gap(CLOUD_TABLE[0])).toBeGreaterThanOrEqual(200);      // 264 px
  });

  it('POSITIVE CONTROL: cloud 0 at (−620, 120, −1500, 90) overlapped the printer at K3', () => {
    expect(k3Gap([-620, 120, -1500, 90])).toBeLessThan(0);          // −50 px
  });

  /** cam4's K2 as the page frames it: the key pose through the page's aspect lens. */
  const k2Cam = (w: number, h: number): THREE.PerspectiveCamera => {
    const c = cam('K2', w, h);
    const lens = aspectLens('K2', w, h);
    c.zoom = lens.zoom;
    if (lens.shiftY !== 0) c.setViewOffset(c.aspect, 1, 0, lens.shiftY, c.aspect, 1);
    c.updateProjectionMatrix();
    return c;
  };
  const K2_ARTS = [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]] as const;
  /** CSS px the roll's box stands INSIDE the printer body's box at K2, worst side, worst artboard (negative: it shows). */
  const k2Behind = (row: readonly number[], yawDeg?: number): number => {
    let min = Infinity;
    for (const [w, h] of K2_ARTS) {
      const c = k2Cam(w, h);
      const r = box(c, w, h, roll(row, yawDeg)); const p = box(c, w, h, printerBox());
      min = Math.min(min, r.x0 - p.x0, p.x1 - r.x1, r.y0 - p.y0, p.y1 - r.y1);
    }
    return min;
  };

  it('keeps the yawed hero roll wholly behind the printer at cam4\'s K2, at all four artboards', () => {
    // 10.9 px at 1280 and 1366 (the left edge binds); 12.3 at 1440, 15.4 at 1920.
    expect(k2Behind(SILO_TABLE[0])).toBeGreaterThanOrEqual(8);
  });

  it('POSITIVE CONTROL: at (51.1, −617.5), 4 m west of the square row, the yawed roll stood within 9 px of the printer\'s left edge at K2', () => {
    const yaw = SILO_YAW_DEG[0];
    expect(k2Behind([51.1, -617.5], yaw)).toBeLessThan(k2Behind(SILO_TABLE[0]));
    expect(k2Behind([51.1, -617.5], yaw)).toBeLessThan(9);            // 8.8 px
    expect(k2Behind([11.1, -617.5], yaw)).toBeLessThan(0);            // and 40 m further west it shows
  });

  it('keeps cloud 0 inside the drift band, so the wrap never moves it during the intro', () => {
    expect(CLOUD_TABLE[0][0]).toBeGreaterThanOrEqual(-CLOUD_WRAP / 2);
    expect(cloudX(CLOUD_TABLE[0][0], 51)).toBeCloseTo(CLOUD_TABLE[0][0] + CLOUD_DRIFT * 51, 9);
  });
});

describe('horizon: the silos\' cut edges and sheet ends (ERRATA 2026-12-04 04:41)', () => {
  // The prop's own places, the hero roll's 25° yaw included; every check reads a point in its
  // roll's OWN frame (axis +Z, cap at +len/2), through the inverse of the mesh's `siloMatrix`.
  const places = siloPlaces();
  const pts = siloLinePoints(places);
  const perSilo = SILO_SPIRAL.turns * 72 + 128 + 48 + 2;
  const inv = places.map((p) => siloMatrix(p).invert());
  /** Segment k's end o (0 or 1) in roll n's own frame. */
  const local = (n: number, k: number, o: 0 | 1) => new THREE.Vector3(pts[k * 6 + o * 3], pts[k * 6 + o * 3 + 1], pts[k * 6 + o * 3 + 2]).applyMatrix4(inv[n]);

  it('is one segment list: spiral, rim, core mouth and sheet end for each of the three', () => {
    expect(pts.length).toBe(perSilo * 6 * SILO.count);
    expect(pts.every(Number.isFinite)).toBe(true);
  });

  it('keeps every cap line on the cap, inside the body\'s radius, on the YAWED cap too', () => {
    places.forEach((_, n) => {
      for (let k = n * perSilo; k < (n + 1) * perSilo - 2; k += 1) {
        for (const o of [0, 1] as const) {
          const q = local(n, k, o);
          expect(q.z).toBeCloseTo(SILO.len / 2 + 0.06, 9);
          expect(Math.hypot(q.x, q.y)).toBeLessThan(SILO.r);
        }
      }
    });
  });

  it('POSITIVE CONTROL: the hero roll\'s lines drawn square (no yaw) leave its yawed cap by metres', () => {
    const square = siloLinePoints(places.map((p) => ({ ...p, yawDeg: 0 })));
    const q = new THREE.Vector3(square[0], square[1], square[2]).applyMatrix4(inv[0]);
    expect(Math.abs(q.z - (SILO.len / 2 + 0.06))).toBeGreaterThan(1);
  });

  it('draws the rim within 0.1 m of the cap\'s edge and the mouth on the core tube', () => {
    const k0 = SILO_SPIRAL.turns * 72;
    const r = (k: number) => { const q = local(0, k, 0); return Math.hypot(q.x, q.y); };
    for (let k = k0; k < k0 + 128; k += 1) { expect(r(k)).toBeGreaterThan(SILO.r - 0.1); expect(r(k)).toBeLessThan(SILO.r); }
    for (let k = k0 + 128; k < k0 + 176; k += 1) expect(r(k)).toBeCloseTo(SILO_CORE_R, 9);
  });

  it('runs the sheet\'s end from the spiral\'s outer end out to the rim and back the whole length of the body', () => {
    places.forEach((_, n) => {
      const a = (SILO_SHEET_DEG[n] * Math.PI) / 180;
      const k = (n + 1) * perSilo - 2;
      // The spiral's first point is where the radial stroke starts.
      expect(local(n, n * perSilo, 0).x).toBeCloseTo(Math.cos(a) * SILO_SPIRAL.rOut, 9);
      expect(local(n, k, 0).x).toBeCloseTo(Math.cos(a) * SILO_SPIRAL.rOut, 9);
      const out = local(n, k, 1);
      expect(Math.hypot(out.x, out.y)).toBeGreaterThan(SILO.r);
      // The second stroke: along the roll's own axis only, cap to back.
      const s0 = local(n, k + 1, 0); const s1 = local(n, k + 1, 1);
      expect(s0.x).toBeCloseTo(s1.x, 9);
      expect(s0.y).toBeCloseTo(s1.y, 9);
      expect(Math.abs(s1.z - s0.z)).toBeCloseTo(SILO.len + 0.06, 9);
    });
  });

  it('puts each sheet end on the flank the keys see, above the land line, each at its own height', () => {
    expect(SILO_SHEET_DEG).toHaveLength(SILO.count);
    expect(new Set(SILO_SHEET_DEG).size).toBe(SILO.count);
    SILO_TABLE.forEach(([x], n) => {
      const a = (SILO_SHEET_DEG[n] * Math.PI) / 180;
      // A roll right of the axis shows its −X flank, one left of it its +X flank.
      expect(Math.sign(Math.cos(a))).toBe(x > 0 ? -1 : 1);
      // Above the ground (the roll is sunk 3 m) and below the roll's own top.
      const y = SILO.r - SILO_SINK + Math.sin(a) * SILO.r;
      expect(y).toBeGreaterThan(SILO.r - SILO_SINK + 4);
      expect(Math.sin(a)).toBeLessThan(0.75);
    });
  });
});

describe('horizon: the clouds\' cut edge and folds (ERRATA 2026-12-04 04:41)', () => {
  const rows = CLOUD_TABLE.map(([, , , w], i) => ({ w, seed: HORIZON_SEED ^ (0xc10 + i * 0x101), curl: CLOUD_CURLS[i] }));

  it('tells the two slits of the outline apart without changing the outline', () => {
    for (const r of rows) {
      const strip = cloudStrip(r.w, r.seed, r.curl);
      expect(strip.outline).toEqual(cloudOutline(r.w, r.seed, r.curl));
      // 8 torn points close each end, so the two slits and the two tears are the whole ring.
      expect(strip.top[0]).toBe(0);
      expect(strip.bottom[0]).toBe(strip.top[1] + 9);
      expect(strip.outline).toHaveLength(strip.bottom[1] + 9);
      // Top runs left → right above the bottom, which runs right → left.
      expect(strip.outline[strip.top[1]][0]).toBeGreaterThan(strip.outline[strip.top[0]][0]);
      expect(strip.outline[strip.bottom[1]][0]).toBeLessThan(strip.outline[strip.bottom[0]][0]);
    }
  });

  it('lays a lit band under the top slit, a shade band over the bottom slit, and two lit + shade folds', () => {
    for (const r of rows) {
      const strip = cloudStrip(r.w, r.seed, r.curl);
      const b = cloudBands(strip, r.w);
      const quads = (strip.top[1] - strip.top[0]) + (strip.bottom[1] - strip.bottom[0]) + 2 * CLOUD_FOLDS.length;
      expect(b.pos.length).toBe(quads * 6 * 3);
      expect(b.nor.length).toBe(b.pos.length);
      let up = 0; let down = 0;
      for (let v = 0; v < b.nor.length; v += 3) {
        expect(b.nor[v]).toBe(0); expect(b.nor[v + 2]).toBe(0);
        if (b.nor[v + 1] === 1) up += 1; else if (b.nor[v + 1] === -1) down += 1;
      }
      expect(up).toBe(((strip.top[1] - strip.top[0]) + CLOUD_FOLDS.length) * 6);
      expect(down).toBe(((strip.bottom[1] - strip.bottom[0]) + CLOUD_FOLDS.length) * 6);
      // Proud of the front face, and never outside the strip's own box.
      const xs = strip.outline.map((q) => q[0]); const ys = strip.outline.map((q) => q[1]);
      for (let v = 0; v < b.pos.length; v += 3) {
        expect(b.pos[v + 2]).toBeGreaterThan(CLOUD.d / 2);
        expect(b.pos[v]).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-9);
        expect(b.pos[v]).toBeLessThanOrEqual(Math.max(...xs) + 1e-9);
        expect(b.pos[v + 1]).toBeGreaterThanOrEqual(Math.min(...ys) - CLOUD_EDGE.band);
        expect(b.pos[v + 1]).toBeLessThanOrEqual(Math.max(...ys) + CLOUD_EDGE.band);
      }
    }
  });

  it('winds every band counter-clockwise seen from +Z, where every key eye stands', () => {
    for (const r of rows) {
      const b = cloudBands(cloudStrip(r.w, r.seed, r.curl), r.w);
      for (let t = 0; t < b.pos.length; t += 9) {
        const ax = b.pos[t + 3] - b.pos[t]; const ay = b.pos[t + 4] - b.pos[t + 1];
        const bx = b.pos[t + 6] - b.pos[t]; const by = b.pos[t + 7] - b.pos[t + 1];
        expect(ax * by - ay * bx).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('keeps the +Y band lit and the −Y band in shade at every sun of the piece', () => {
    // InkPaper's law: lit above N·L 0.125, shade below 0.105. N = ±Y, so N·L = ±sin(elevation).
    for (const el of [8.2, 17.96, 28.79, 37]) {
      expect(Math.sin((el * Math.PI) / 180)).toBeGreaterThan(0.125);
      expect(-Math.sin((el * Math.PI) / 180)).toBeLessThan(0.105);
    }
  });

  it('POSITIVE CONTROL: a 6° sun would drop the lit band into shade', () => {
    expect(Math.sin((6 * Math.PI) / 180)).toBeLessThan(0.125);
  });

  it('folds each cloud clear of its curl (the last 15 % of either end)', () => {
    for (const u of CLOUD_FOLDS) expect(Math.abs(u)).toBeLessThan(0.5 - CLOUD_CURL.span - 0.05);
    expect(CLOUD_FOLDS.length).toBe(2);
  });
});

describe('horizon: the day mix window', () => {
  it('opens at beat 3 and closes with the light drift', () => {
    expect(DAY_T0).toBe(24);
    expect(DAY_T1).toBe(34);
  });
});

describe('oldRoads: the fixed seed table', () => {
  it('is six roads', () => {
    expect(roadRows()).toHaveLength(ROAD_COUNT);
  });

  it('holds DESIGN §1.3\'s >= 14 m clearance from the hero road on every road', () => {
    for (const r of roadRows()) {
      expect(r.clearance).toBeGreaterThanOrEqual(CLEARANCE_MIN);
    }
  });

  it('carries all four of §4.10\'s outcomes and their swatch inks', () => {
    const labels = new Set(roadRows().map((r) => r.label));
    expect([...labels].sort()).toEqual(['EXPIRED', 'ON RECORD', 'STOPPED OUT', 'TARGET HIT']);
    for (const r of roadRows()) expect(r.ink).toBe(OUTCOME_INKS[r.label]);
  });

  it('keeps every length inside §1.3\'s 40–90 m band', () => {
    for (const r of roadRows()) {
      expect(r.len).toBeGreaterThanOrEqual(40);
      expect(r.len).toBeLessThanOrEqual(90);
    }
  });

  /** The clearance measure itself: a yaw must COST clearance, or it is not measuring the yaw. */
  it('a yawed road has less clearance than the same road square to the axis', () => {
    expect(roadClearance(27, 62, 0)).toBeGreaterThan(roadClearance(27, 62, 7));
  });

  it('keeps every yaw inside ±12.5°', () => {
    for (const r of roadRows()) expect(Math.abs(r.yawDeg)).toBeLessThanOrEqual(12.5);
  });

  // The footprint rectangle (the serrated tear lies inside it, so its gaps are lower bounds).
  type P = [number, number];
  const rect = (r: { x: number; z: number; len: number; yawDeg: number }): P[] =>
    ([[-ROAD_W / 2, -r.len / 2], [ROAD_W / 2, -r.len / 2], [ROAD_W / 2, r.len / 2], [-ROAD_W / 2, r.len / 2]] as P[])
      .map(([dx, dz]) => roadToWorld(r, dx, dz));
  const segDist = (p: P, a: P, b: P) => {
    const dx = b[0] - a[0]; const dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
  };
  /** Separating-axis overlap test, then the vertex-to-edge distance both ways. −1 = overlap. */
  const polyGap = (A: P[], B: P[]): number => {
    for (const poly of [A, B]) {
      for (let i = 0; i < 4; i += 1) {
        const e = [poly[(i + 1) % 4][0] - poly[i][0], poly[(i + 1) % 4][1] - poly[i][1]];
        const n = [-e[1], e[0]];
        const pa = A.map((p) => p[0] * n[0] + p[1] * n[1]); const pb = B.map((p) => p[0] * n[0] + p[1] * n[1]);
        if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) {
          let g = Infinity;
          for (const p of A) for (let j = 0; j < 4; j += 1) g = Math.min(g, segDist(p, B[j], B[(j + 1) % 4]));
          for (const p of B) for (let j = 0; j < 4; j += 1) g = Math.min(g, segDist(p, A[j], A[(j + 1) % 4]));
          return g;
        }
      }
    }
    return -1;
  };

  it('keeps every pair of roads >= 2 m apart — no two footprints merge', () => {
    const rows = roadRows();
    for (let i = 0; i < rows.length; i += 1) {
      for (let j = i + 1; j < rows.length; j += 1) expect(polyGap(rect(rows[i]), rect(rows[j]))).toBeGreaterThanOrEqual(2);
    }
  });

  // r1 checker POLISH (scene9): rows 3 and 5 share the top right at 6h; at 2.5 m they read as one
  // crowded strip. They now run parallel, about 3 m apart.
  it('stands rows 3 (EXPIRED) and 5 (STOPPED OUT) >= 3 m apart, the 6h top-right pair', () => {
    const rows = roadRows();
    expect(polyGap(rect(rows[3]), rect(rows[5]))).toBeGreaterThanOrEqual(3);
  });

  it('POSITIVE CONTROL: the scene9 3d row 3 (x 25.6, yaw 4.0) stood 2.5 m off row 5', () => {
    const g = polyGap(rect({ x: 25.6, z: 98.0, len: 50, yawDeg: 4.0 }), rect(roadRows()[5]));
    expect(g).toBeGreaterThan(2);
    expect(g).toBeLessThan(2.6);
  });

  it('POSITIVE CONTROL: the 1b-b rows 0 and 2 overlapped', () => {
    expect(polyGap(rect({ x: -27, z: 38, len: 62, yawDeg: -7 }), rect({ x: -34, z: 71, len: 86, yawDeg: 11 }))).toBe(-1);
  });

  /** 'out' if every corner lies beyond ONE side plane turned `m` degrees outward. */
  const k0Class = (r: { x: number; z: number; len: number; yawDeg: number }, w: number, h: number, dolly: number, m = 2): string => {
    const k = KEYS.K0;
    const cam = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
    cam.filmGauge = FILM_GAUGE;
    cam.setFocalLength(k.f);
    const look = new THREE.Vector3(...k.look);
    cam.position.copy(new THREE.Vector3(...k.pos).sub(look).multiplyScalar(dolly).add(look));
    cam.lookAt(look);
    cam.updateMatrixWorld(true);
    const hx = Math.atan(FILM_GAUGE / 2 / k.f) + (m * Math.PI) / 180;
    const vx = Math.atan(FILM_GAUGE / 2 / k.f / (w / h)) + (m * Math.PI) / 180;
    const pts = rect(r).map(([x, z]) => new THREE.Vector3(x, 0.015, z).applyMatrix4(cam.matrixWorldInverse));
    const planes = [[Math.cos(hx), 0, -Math.sin(hx)], [-Math.cos(hx), 0, -Math.sin(hx)], [0, Math.cos(vx), -Math.sin(vx)], [0, -Math.cos(vx), -Math.sin(vx)]];
    for (const n of planes) if (pts.every((p) => n[0] * p.x + n[1] * p.y + n[2] * p.z < 0)) return 'out';
    return 'cut-or-in';
  };
  const ARTBOARDS: Array<[number, number]> = [[1280, 800], [1366, 768], [1440, 900], [1920, 1080]];

  it('lies WHOLLY outside the K0 frustum with >= 2° to spare, at all four artboards and the hold dolly', () => {
    for (const r of roadRows()) {
      for (const [w, h] of ARTBOARDS) for (const d of [1, 0.97]) expect(k0Class(r, w, h, d)).toBe('out');
    }
  });

  it('POSITIVE CONTROL: the 1b-b row 0 (the white streak at CSS x 0–80) is not out', () => {
    expect(k0Class({ x: -27, z: 38, len: 62, yawDeg: -7 }, 1440, 900, 1)).toBe('cut-or-in');
  });

  it('ends each road in the hero tape\'s serrated tear: 16 teeth, 0.35 m deep, both ends', () => {
    expect([TEAR_TEETH, TEAR_DEPTH]).toEqual([16, 0.35]);
    const len = 50;
    const ring = roadOutline2D(len);
    const far = ring.filter(([, dz]) => dz > 0);
    const near = ring.filter(([, dz]) => dz < 0);
    expect(far.filter(([, dz]) => dz === len / 2)).toHaveLength(16);
    expect(near.filter(([, dz]) => dz === -len / 2)).toHaveLength(16);
    expect(Math.min(...far.map(([, dz]) => dz))).toBeCloseTo(len / 2 - 0.35, 12);
    expect(Math.max(...near.map(([, dz]) => dz))).toBeCloseTo(-len / 2 + 0.35, 12);
    expect(Math.max(...ring.map(([dx]) => Math.abs(dx)))).toBe(ROAD_W / 2);
  });
});

describe('oldRoads: ONE instanced draw (ERRATA 2026-12-04 04:37)', () => {
  it('moves each end of the 90 m outline in, and reproduces every road\'s own outline exactly', () => {
    const ring0 = roadOutline2D(ROAD_L0);
    for (const r of roadRows()) {
      const want = roadOutline2D(r.len);
      expect(ring0).toHaveLength(want.length);
      ring0.forEach(([dx, dz], k) => {
        expect(dx).toBe(want[k][0]);
        expect(roadEndShift(r.len, dz)).toBeCloseTo(want[k][1], 12);
      });
    }
  });

  it('POSITIVE CONTROL: scaling the outline instead would stretch the tear with the road', () => {
    const len = 40;
    const scaled = roadOutline2D(ROAD_L0).map(([, dz]) => dz * (len / ROAD_L0));
    const depth = Math.max(...scaled) - Math.max(...scaled.filter((dz) => dz < Math.max(...scaled) - 1e-9));
    expect(depth).toBeCloseTo(TEAR_DEPTH * (len / ROAD_L0), 9);
    expect(depth).toBeLessThan(TEAR_DEPTH * 0.5);
    const shifted = roadOutline2D(ROAD_L0).map(([, dz]) => roadEndShift(len, dz));
    expect(Math.max(...shifted) - Math.max(...shifted.filter((dz) => dz < Math.max(...shifted) - 1e-9))).toBeCloseTo(TEAR_DEPTH, 9);
  });

  it('places each instance where `roadToWorld` puts the road', () => {
    const v = new THREE.Vector3();
    for (const r of roadRows()) {
      const mx = roadMatrix(r);
      for (const [dx, dz] of [[0, 0], [ROAD_W / 2, r.len / 2], [-ROAD_W / 2, -r.len / 2], [1.5, -7]] as const) {
        v.set(dx, 0, dz).applyMatrix4(mx);
        const [wx, wz] = roadToWorld(r, dx, dz);
        expect(v.x).toBeCloseTo(wx, 9);
        expect(v.z).toBeCloseTo(wz, 9);
        expect(v.y).toBeCloseTo(roadY(r.i), 12);
      }
    }
  });

  it('lays the six tapes within 2 mm of §1.3\'s y 0.015, each at its own height', () => {
    const ys = roadRows().map((r) => roadY(r.i));
    expect(new Set(ys).size).toBe(ROAD_COUNT);
    for (const y of ys) { expect(y).toBeLessThanOrEqual(ROAD_Y); expect(y).toBeGreaterThan(ROAD_Y - 0.0021); }
  });

  it('builds one flat outline: 66 vertices, 64 triangles, every one facing +Y, bounds at 90 m', () => {
    const g = roadGeometry();
    const p = g.getAttribute('position');
    expect(p.count).toBe(2 * (2 * TEAR_TEETH + 1));
    expect(g.index!.count / 3).toBe(p.count - 2);
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
    let area = 0;
    for (let t = 0; t < g.index!.count; t += 3) {
      a.fromBufferAttribute(p, g.index!.getX(t)); b.fromBufferAttribute(p, g.index!.getX(t + 1)); c.fromBufferAttribute(p, g.index!.getX(t + 2));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      expect(n.y).toBeGreaterThan(0);
      area += n.y / 2;
    }
    // The band less the two tears' triangular notches (half a tooth-depth off each end on average).
    expect(area).toBeCloseTo(ROAD_W * (ROAD_L0 - TEAR_DEPTH), 3);   // float32 positions
    expect(g.boundingBox!.max.z).toBe(ROAD_L0 / 2);
    expect(g.boundingBox!.min.z).toBe(-ROAD_L0 / 2);
    g.dispose();
  });
});

describe('oldRoads: the score lines (ERRATA 2026-12-04 04:41)', () => {
  // A stamp's half length: the atlas ink boxes are ~2.9:1 at most, never over 34 % of the tape.
  const half = (len: number) => stampHalfLength(len, { w: 600, h: 220 });

  it('folds every road, a whole number of pitches from its near end: twice where the stamp is centred, once on road 0 whose stamp slid (sceneF polish r1)', () => {
    for (const r of roadRows()) {
      const lines = scoreLinesAt(r.len, half(r.len), r.stampDz);
      expect(lines.length, `road ${r.i}`).toBeGreaterThanOrEqual(r.stampDz === 0 ? 2 : 1);
      for (const dz of lines) {
        const along = dz + r.len / 2;
        expect(along / SCORE_PITCH).toBeCloseTo(Math.round(along / SCORE_PITCH), 9);
      }
    }
  });

  it('scores no fold through a stamp, where the stamp lies, or within 3 m of a tear', () => {
    for (const r of roadRows()) {
      for (const dz of scoreLinesAt(r.len, half(r.len), r.stampDz)) {
        expect(Math.abs(dz - r.stampDz)).toBeGreaterThanOrEqual(half(r.len) + SCORE_STAMP_CLEAR);
        expect(r.len / 2 - Math.abs(dz)).toBeGreaterThanOrEqual(SCORE_END_CLEAR);
      }
    }
  });

  it('follows a slid stamp: road 0 (stamp 7 m toward its far end) keeps only the near-end fold; POSITIVE CONTROL: centred it kept two', () => {
    const r0 = roadRows()[0];
    expect(r0.stampDz).toBe(7);
    expect(scoreLinesAt(r0.len, half(r0.len), r0.stampDz)).toEqual([-11]);
    expect(scoreLinesAt(r0.len, half(r0.len))).toEqual([-11, 11]);
  });

  it('POSITIVE CONTROL: a stamp 20 m long would swallow both folds of a 44 m road', () => {
    expect(scoreLinesAt(44, half(44))).toEqual([-11, 11]);
    expect(scoreLinesAt(44, 10)).toEqual([]);
    // ...and a tear clearance of 12 m would take them too: the rule is the constant, not the pitch.
    expect(scoreLinesAt(66, half(66)).filter((dz) => 33 - Math.abs(dz) < 12)).toEqual([-22, 22]);
  });

  it('never stretches a stamp: its length follows its ink box up to 34 % of the tape', () => {
    expect(stampHalfLength(90, { w: 600, h: 220 })).toBeCloseTo((IMPRINT_ACROSS / 2) * (600 / 220), 12);
    expect(stampHalfLength(40, { w: 2000, h: 220 })).toBeCloseTo(40 * 0.34, 12);
  });
});

describe('oldRoads: the imprint speckle (art direction MAJOR "imprints")', () => {
  // A synthetic stencil: three 18 px strokes, the scale of the atlas's glyph strokes.
  const W = 256; const H = 128;
  const stencil = () => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 30; y < 98; y += 1) {
      for (let x = 0; x < W; x += 1) if ((x % 60) >= 20 && (x % 60) < 38) px[(y * W + x) * 4 + 3] = 255;
    }
    return px;
  };
  const inked = (px: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 127) n += 1; return n; };

  it('drops ~15 % of the inked texels', () => {
    const px = stencil();
    const before = inked(px);
    const share = speckleAlpha(px, W, H, 7, IMPRINT_DROPOUT);
    expect(share).toBeGreaterThan(0.14);
    expect(share).toBeLessThan(0.16);
    expect(1 - inked(px) / before).toBeCloseTo(share, 9);
  });

  it('erodes the EDGES first: the outermost 2 px lose a larger share than the interior', () => {
    const px = stencil();
    const orig = stencil();
    speckleAlpha(px, W, H, 7, IMPRINT_DROPOUT);
    let edgeN = 0; let edgeD = 0; let inN = 0; let inD = 0;
    for (let y = 30; y < 98; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const i = (y * W + x) * 4 + 3;
        if (orig[i] < 128) continue;
        const u = x % 60;
        const edge = u < 22 || u >= 36 || y < 32 || y >= 96;
        if (edge) { edgeN += 1; if (px[i] < 128) edgeD += 1; } else { inN += 1; if (px[i] < 128) inD += 1; }
      }
    }
    expect(edgeD / edgeN).toBeGreaterThan(2 * (inD / inN));
    expect(inD).toBeGreaterThan(0);              // holes inside the stroke too, not only a trim
  });

  it('POSITIVE CONTROL: a zero fraction leaves the stencil whole', () => {
    const px = stencil();
    const before = inked(px);
    expect(speckleAlpha(px, W, H, 7, 0)).toBe(0);
    expect(inked(px)).toBe(before);
  });
});

describe('crowd: the two archetypes', () => {
  it('carries §2.7\'s measured rows', () => {
    expect([DOLL_A.h, DOLL_A.heads, DOLL_A.width, DOLL_A.slopeDeg, DOLL_A.stance])
      .toEqual([1.58, 6.6, 0.94, 14, 0.26]);
    expect([DOLL_B.h, DOLL_B.heads, DOLL_B.width, DOLL_B.slopeDeg, DOLL_B.stance])
      .toEqual([1.74, 7.0, 0.80, 7, 0.19]);
    expect([DOLL_A.count, DOLL_B.count]).toEqual([6, 4]);
    expect([DOLL_A.tone, DOLL_B.tone]).toEqual(['#6F6A9E', '#5B5590']);
  });

  it('is within §2.7\'s 120-triangle budget for each doll', () => {
    expect(dollTriangles(DOLL_A)).toBeLessThanOrEqual(120);
    expect(dollTriangles(DOLL_B)).toBeLessThanOrEqual(120);
  });

  it('reaches its stated height and shoulder width, and no further', () => {
    for (const s of [DOLL_A, DOLL_B]) {
      const pts = dollOutline(s);
      const maxY = Math.max(...pts.map((p) => p[1]));
      const maxX = Math.max(...pts.map((p) => Math.abs(p[0])));
      expect(maxY).toBeCloseTo(s.h, 6);
      // Doll-B's raised arm and phone reach past the shoulder; Doll-A's silhouette does not.
      if (s.armUp) expect(maxX).toBeGreaterThan(s.width / 2);
      else expect(maxX).toBeCloseTo(s.width / 2, 6);
    }
  });

  it('gives Doll-B a phone bump and a raised arm that Doll-A does not have', () => {
    expect(dollOutline(DOLL_B).length).toBeGreaterThan(dollOutline(DOLL_A).length);
  });
});

describe('crowd: placement and visibility (art direction MAJOR + POLISH)', () => {
  const rows = crowdRows(1);

  it('stands one PAIR 1.2 m apart on one side, which breaks the left/right alternation', () => {
    const [a, b] = CROWD_PAIR.map((i) => rows[i]);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(CROWD_PAIR_GAP_M, 9);
    expect(Math.sign(a.x)).toBe(Math.sign(b.x));
    const sides = rows.map((r) => Math.sign(r.x));
    expect(sides.some((v, i) => i > 0 && v === sides[i - 1])).toBe(true);
  });

  it('jitters z by up to ±2.5 m and yaw by up to ±15° about the facing', () => {
    let zDev = 0;
    let yDev = 0;
    rows.forEach((r, i) => {
      if (i === CROWD_PAIR[1]) return;
      const zc = CROWD_Z[0] + (CROWD_Z[1] - CROWD_Z[0]) * ((i + 0.5) / rows.length);
      const dz = Math.abs(r.z - zc);
      expect(dz).toBeLessThanOrEqual(CROWD_Z_JITTER);
      zDev = Math.max(zDev, dz);
    });
    for (const r of rows) {
      const dy = Math.abs(r.yawDeg - (r.x < 0 ? 18 : -18));
      expect(dy).toBeLessThanOrEqual(CROWD_YAW_JITTER_DEG);
      yDev = Math.max(yDev, dy);
    }
    expect(zDev).toBeGreaterThan(1.6);           // wider than the 1b-b ±1.6 m, in fact
    expect(yDev).toBeGreaterThan(11);            // wider than the 1b-b ±11°, in fact
  });

  it('draws NO doll until its own stand-up has begun', () => {
    const stub = { make: () => new THREE.MeshBasicMaterial() } as unknown as Mats;
    const crowd = createCrowd(stub, 1);
    const scaleOf = (mesh: THREE.InstancedMesh, i: number) => {
      const mx = new THREE.Matrix4();
      mesh.getMatrixAt(i, mx);
      return Math.abs(mx.determinant());
    };
    const meshes = crowd.root.children.filter((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
    crowd.setStanding(0);
    expect(crowd.root.visible).toBe(false);
    for (const m of meshes) for (let i = 0; i < m.count; i += 1) expect(scaleOf(m, i)).toBe(0);
    crowd.setStanding(3.5);
    expect(crowd.root.visible).toBe(true);
    expect(crowd.state().visible).toBe(4);
    let drawn = 0;
    for (const m of meshes) for (let i = 0; i < m.count; i += 1) if (scaleOf(m, i) > 0) drawn += 1;
    expect(drawn).toBe(4);                        // POSITIVE CONTROL: the risen four ARE drawn
    crowd.dispose();
  });
});

describe('coins: the two-segment path (art direction BLOCKER "coins")', () => {
  const K = Array.from({ length: 4001 }, (_, j) => j / 4000);

  it('starts where §1.3 says and every coin keeps a 2-segment path through the same corner', () => {
    expect(COIN_START).toEqual([4.8, COIN_R, 30.0]);
    expect(COIN_CORNER).toEqual([3.2, COIN_R, 14.5]);
    for (let i = 0; i < COIN_COUNT; i += 1) {
      const p = coinPath(i);
      expect(p).toHaveLength(3);                       // 3 points = 2 segments
      expect(p[0]).toEqual([...COIN_START]);
      expect(p[1]).toEqual([...COIN_CORNER]);
      expect(p[2]).toEqual(coinSlot(i));
    }
  });

  it('is a coin: 48 sides, 24 milling ticks, a ring at 0.82 r', () => {
    expect([COIN_SEGMENTS, COIN_TICKS, COIN_RING]).toEqual([48, 24, 0.82]);
  });

  it('rolls: s is monotonic per coin and the spin advances by exactly ds / r', () => {
    for (let i = 0; i < COIN_COUNT; i += 1) {
      let last = coinPose(i, 0);
      for (const k of K) {
        const p = coinPose(i, k);
        expect(p.s).toBeGreaterThanOrEqual(last.s - 1e-12);
        expect(p.spin - last.spin).toBeCloseTo((p.s - last.s) / COIN_R, 9);
        last = p;
      }
      expect(coinPose(i, 1).s).toBeCloseTo(pathLengths(i).total, 9);
    }
  });

  it('keeps every pair of rolling centres >= 2.3 m apart at EVERY k, the corner included', () => {
    let min = Infinity;
    let straddles = 0;
    for (const k of K) {
      const ps = Array.from({ length: COIN_COUNT }, (_, i) => coinPose(i, k)).filter((p) => p.scale > 0);
      for (let a = 0; a < ps.length; a += 1) {
        for (let b = a + 1; b < ps.length; b += 1) {
          if (ps[a].berthing && ps[b].berthing) continue;          // graded by the next row
          const g = centreGap(ps[a], ps[b]);
          if (ps[a].segment !== ps[b].segment) { straddles += 1; expect(g).toBeGreaterThanOrEqual(COIN_MIN_GAP_M); }
          min = Math.min(min, g);
        }
      }
    }
    expect(straddles).toBeGreaterThan(100);    // the corner really was sampled
    expect(min).toBeGreaterThanOrEqual(COIN_MIN_GAP_M);
  });

  it('two discs arriving in the row can never touch (sufficient separating test)', () => {
    let min = Infinity;
    for (const k of K) {
      const ps = Array.from({ length: COIN_COUNT }, (_, i) => coinPose(i, k)).filter((p) => p.scale > 0 && p.berthing);
      for (let a = 0; a < ps.length; a += 1) {
        for (let b = a + 1; b < ps.length; b += 1) min = Math.min(min, discClearance(ps[a], ps[b]));
      }
    }
    expect(min).toBeGreaterThanOrEqual(0.2);
  });

  it('POSITIVE CONTROL: the 1b-b single path with a 0.086 stagger fails the 2.3 m row', () => {
    const P = [[4.8, 30], [3.2, 14.5], [-7.0, 9.9]];
    const l0 = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]);
    const l1 = Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]);
    const at = (u: number) => {
      const s = Math.min(Math.max(u, 0), 1) * (l0 + l1);
      const [a, b, t] = s <= l0 ? [P[0], P[1], s / l0] : [P[1], P[2], (s - l0) / l1];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    let min = Infinity;
    for (const k of K) {
      for (let i = 1; i < COIN_COUNT; i += 1) {
        if (k - i * 0.086 <= 0) continue;
        const p = at(k - (i - 1) * 0.086); const q = at(k - i * 0.086);
        min = Math.min(min, Math.hypot(p[0] - q[0], p[1] - q[1]));
      }
    }
    expect(min).toBeLessThan(COIN_MIN_GAP_M);
  });

  it('at k = 1 all six rest in the row beside the desk, wholly OFF the tape', () => {
    for (let i = 0; i < COIN_COUNT; i += 1) {
      const p = coinPose(i, 1);
      expect(p.atRest).toBe(true);
      expect(p.pos[0]).toBeCloseTo(COIN_ROW_X, 9);
      expect(p.pos[2]).toBeGreaterThanOrEqual(COIN_ROW_Z[0] - 1e-9);
      expect(p.pos[2]).toBeLessThanOrEqual(COIN_ROW_Z[1] + 1e-9);
      // The disc's own reach in x: r along travel plus t/2 along the axle.
      const reach = COIN_R * Math.abs(p.dir[0]) + (COIN_T / 2) * Math.abs(p.axle[0]);
      expect(p.pos[0] + reach).toBeLessThan(-TAPE_PRINT_RECT.halfW);
    }
  });

  it('lands every face upright, inside its own small tilt', () => {
    for (let i = 0; i < COIN_COUNT; i += 1) {
      const spin = coinPose(i, 1).spin;
      const wrapped = Math.atan2(Math.sin(spin), Math.cos(spin));
      expect(wrapped).toBeCloseTo((COIN_REST_TILT_DEG[i] * Math.PI) / 180, 9);
      expect(Math.abs(COIN_REST_TILT_DEG[i])).toBeLessThanOrEqual(14);
    }
  });

  it('deals no coin before its turn: nothing stands stacked at the start', () => {
    for (const k of K) {
      const at = Array.from({ length: COIN_COUNT }, (_, i) => coinPose(i, k)).filter((p) => p.s === 0);
      for (const p of at) expect(p.scale).toBe(0);
    }
  });
});

describe('light: the 01:13 sun and the azimuth pin across K3', () => {
  const { lead, dwell, band, t0, at, cut } = AZ_PIN;
  /** N·L on a +Z face — the printer's front and the gate's — at path time T. */
  const nl = (T: number) => sunDirectionAt(T).z;
  const az = (T: number) => sunAt(T).azDeg;
  const drift = (T: number) => driftEase(Math.min(Math.max((T - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
  /** First T in [a, b] (step 0.001) at which f rises through `level`. */
  const rises = (f: (T: number) => number, level: number, a: number, b: number): number => {
    for (let T = a; T <= b; T += 0.001) if (f(T) < level && f(T + 0.001) >= level) return T + 0.001;
    return NaN;
  };

  it('starts at az −15.4°, el 8.2° and holds there through the hero', () => {
    expect(AZ_0).toBe(-15.4);
    expect(ELEV_0).toBe(8.2);
    for (const T of [0, 1.2, DRIFT_T0]) expect(sunAt(T)).toEqual({ azDeg: -15.4, elevDeg: 8.2 });
    const d = sunDirectionAt(0);
    expect(d.distanceTo(sunDirection(-15.4, 8.2))).toBeLessThan(1e-12);
    expect(sunAt(DRIFT_T1).azDeg).toBeCloseTo(AZ_1, 9);
    expect(sunAt(DRIFT_T1).elevDeg).toBeCloseTo(ELEV_1, 9);
  });

  it('is the plain drift outside the window: the clock is the identity for T <= lead and T >= cut', () => {
    for (const T of [0, 2.4, 9, 17.7, lead]) expect(azimuthClock(T)).toBe(T);
    for (const T of [cut, cut + 1e-9, 28.2, 34, 51]) expect(azimuthClock(T)).toBe(T);
    // ...and the elevation is never pinned: it is the drift at T itself, inside the window too.
    for (let T = 0; T <= 51; T += 0.37) expect(sunAt(T).elevDeg).toBeCloseTo(ELEV_0 + (ELEV_1 - ELEV_0) * drift(T), 12);
  });

  it('holds the azimuth still from K3\'s first frame to the feed cut\'s shut frame', () => {
    const held = az(t0);
    expect(held).toBeCloseTo(-102.3906, 3);
    for (let T = t0; T < cut; T += 0.01) { expect(azimuthClock(T)).toBe(at); expect(az(T)).toBe(held); }
    expect(az(cut - 1e-9)).toBe(held);
  });

  it('lets go ON the cut\'s setKey frame, while the window is shut, on both ladders', () => {
    for (const mode of ['desktop', 'mobile'] as const) {
      const ch = createLadder(mode).chapters.find((c) => c.id === '4c')!;
      const len = ch.t1 - ch.t0;
      expect(cut).toBeCloseTo(ch.t0 + CUT_SETKEY_P * len, 12);
      expect(cut).toBeGreaterThan(ch.t0 + CUT_CLOSE_P * len);
      expect(cut).toBeLessThan(ch.t0 + CUT_OPEN_P * len);
    }
    // One step, the size of the drift it skipped, and nothing left to catch up after it.
    expect(az(cut - 1e-9) - az(cut)).toBeCloseTo(8.68, 1);
    expect(az(cut)).toBeCloseTo(AZ_0 + (AZ_1 - AZ_0) * drift(cut), 12);
  });

  it('never runs backwards, and is C1 at every joint the viewer can see', () => {
    let prev = -Infinity;
    for (let T = 0; T <= 51; T += 0.005) { const c = azimuthClock(T); expect(c).toBeGreaterThanOrEqual(prev); prev = c; }
    const slope = (T: number, side: -1 | 1) => (azimuthClock(T + side * 1e-4) - azimuthClock(T)) / (side * 1e-4);
    for (const T of [lead, dwell[0], dwell[1], t0]) expect(Math.abs(slope(T, 1) - slope(T, -1))).toBeLessThan(2e-3);
    for (const T of [lead, dwell[0], dwell[1], t0]) expect(Math.abs(azimuthClock(T + 1e-9) - azimuthClock(T - 1e-9))).toBeLessThan(1e-6);
    expect(azimuthClock(dwell[0])).toBeCloseTo(band[0], 12);
    expect(azimuthClock(dwell[1])).toBeCloseTo(band[1], 12);
  });

  it('keeps the +Z fronts lit across K3: N·L above the terminator from T 24 to the cut', () => {
    let min = Infinity;
    for (let T = t0; T < cut; T += 0.01) min = Math.min(min, nl(T));
    expect(min).toBeGreaterThan(TERMINATOR + TERMINATOR_WIDTH);
    expect(min).toBeGreaterThan(0.18);
  });

  it('takes the terminator across the +Z fronts INSIDE the dwell, over >= 0.6 T (180 px of scroll at 900)', () => {
    const a = rises(nl, TERMINATOR, lead, t0);
    const b = rises(nl, TERMINATOR + TERMINATOR_WIDTH, lead, t0);
    expect(a).toBeGreaterThan(dwell[0]);
    expect(b).toBeLessThan(dwell[1]);
    expect(b - a).toBeGreaterThanOrEqual(0.6);
    expect(a).toBeCloseTo(22.251, 2);
    expect(b).toBeCloseTo(23.301, 2);
    // Once lit it stays lit: no second crossing before the cut.
    for (let T = b; T < cut; T += 0.005) expect(nl(T)).toBeGreaterThanOrEqual(TERMINATOR + TERMINATOR_WIDTH - 1e-9);
  });

  it('POSITIVE CONTROL: the first kitC4 pin (one Hermite, T 20.7 → 24) crossed it in under 0.2 T', () => {
    const hermite = (u: number, p0: number, p1: number, m0: number, m1: number) =>
      (2 * u ** 3 - 3 * u ** 2 + 1) * p0 + (u ** 3 - 2 * u ** 2 + u) * m0 + (-2 * u ** 3 + 3 * u ** 2) * p1 + (u ** 3 - u ** 2) * m1;
    const clock = (T: number) => (T <= 20.7 ? T : T >= 24 ? 25.6 : hermite((T - 20.7) / 3.3, 20.7, 25.6, 3.3, 0));
    const nlOld = (T: number) => {
      const azR = ((AZ_0 + (AZ_1 - AZ_0) * drift(clock(T))) * Math.PI) / 180;
      const elR = ((ELEV_0 + (ELEV_1 - ELEV_0) * drift(T)) * Math.PI) / 180;
      return -Math.cos(elR) * Math.cos(azR);
    };
    const a = rises(nlOld, TERMINATOR, 20.7, 24);
    const b = rises(nlOld, TERMINATOR + TERMINATOR_WIDTH, 20.7, 24);
    expect(b - a).toBeLessThan(0.2);
    expect(b - a).toBeGreaterThan(0.1);
  });

  it('bounds how fast the azimuth runs inside the window', () => {
    let inside = 0; let outside = 0;
    for (let T = 0; T < 51; T += 0.005) {
      if (T < cut && T + 0.005 >= cut) continue;              // the step behind the shut window
      const r = Math.abs(az(T + 0.005) - az(T)) / 0.005;
      if (T >= lead && T < cut) inside = Math.max(inside, r); else outside = Math.max(outside, r);
    }
    expect(outside).toBeLessThan(4.5);
    expect(inside).toBeLessThan(14.2);
    expect(inside).toBeGreaterThan(outside);
  });
});

describe('oldRoads: the shader patch cannot be dropped silently (kitC4 polish)', () => {
  const inVertex = (k: keyof typeof ROAD_PATCH_ANCHORS) => k === 'vertexMain' || k === 'beginVertex';
  const keys = Object.keys(ROAD_PATCH_ANCHORS) as Array<keyof typeof ROAD_PATCH_ANCHORS>;

  it('finds every anchor in the InkPaper shader it patches', () => {
    expect(keys).toHaveLength(5);
    for (const k of keys) expect((inVertex(k) ? INKPAPER_VERT : INKPAPER_FRAG).includes(ROAD_PATCH_ANCHORS[k])).toBe(true);
  });

  it('patches InkPaper\'s shipped shaders: every one of the five replacements lands', () => {
    const p = patchRoadShader(INKPAPER_VERT, INKPAPER_FRAG);
    // aRoad is (len, stamp half length, stamp centre dz): sceneF polish r1 slides road 0's stamp.
    for (const m of ['attribute vec3 aRoad;', 'attribute vec4 aCell;', 'attribute vec3 aInk;', 'varying vec2 vRoadP;', 'varying vec3 vRoadDim;']) expect(p.vertexShader).toContain(m);
    expect(p.fragmentShader).toContain('float sDz = vRoadP.y - vRoadDim.z;');
    for (const m of ['uniform sampler2D uRoadMap;', 'uniform vec3 uRoadStandIn;', 'uniform float uRoadOutcome;', 'uniform vec3 uRoadLine;', 'float gRoadEdge = 0.0;']) expect(p.fragmentShader).toContain(m);
    // The tape's line is mixed in on the line before the output, which is kept.
    const mixAt = p.fragmentShader.indexOf('color = mix(color, uRoadLine, gRoadEdge);');
    expect(mixAt).toBeGreaterThan(0);
    expect(p.fragmentShader.indexOf(ROAD_PATCH_ANCHORS.out)).toBeGreaterThan(mixAt);
    expect(p.fragmentShader.length).toBeGreaterThan(INKPAPER_FRAG.length);
    expect(p.vertexShader.length).toBeGreaterThan(INKPAPER_VERT.length);
    expect(p.vertexShader).toContain(ROAD_PATCH_ANCHORS.beginVertex);
  });

  it('POSITIVE CONTROL: throws, naming the anchor, when any one of the five is gone from the source', () => {
    for (const k of keys) {
      const gone = (src: string) => src.split(ROAD_PATCH_ANCHORS[k]).join('/* moved */');
      const v = inVertex(k) ? gone(INKPAPER_VERT) : INKPAPER_VERT;
      const f = inVertex(k) ? INKPAPER_FRAG : gone(INKPAPER_FRAG);
      expect(() => patchRoadShader(v, f)).toThrow(new RegExp(`\\(${k}\\)`));
    }
    expect(() => patchRoadShader(INKPAPER_VERT, INKPAPER_FRAG)).not.toThrow();
  });
});
