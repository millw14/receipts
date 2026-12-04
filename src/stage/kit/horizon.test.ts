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
  closeTheta, cloudCurl, cloudOutline, cloudWrapT, cloudX, curlOutline, hazedRidgeColor, normaliseRidge, ridgeContrast,
  ridgeEdge, ridgeHaze, ridgeHazeLaw,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import {
  CLEARANCE_MIN, IMPRINT_DROPOUT, OUTCOME_INKS, ROAD_COUNT, ROAD_W, TEAR_DEPTH, TEAR_TEETH,
  roadClearance, roadOutline2D, roadRows, roadToWorld, speckleAlpha,
} from './oldRoads';
import { FILM_GAUGE, KEYS, aspectLens, upOf } from '../camera/keys';
import { lcg } from '../textures/worley';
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

  it('builds the P0 series to the slope floor: every move >= RIDGE_STEP.min, every turn has a steep side', () => {
    const moves = unit.slice(1).map((u, i) => u - unit[i]);
    for (const m of moves) expect(Math.abs(m)).toBeGreaterThanOrEqual(RIDGE_STEP.min - 1e-12);
    let turns = 0;
    for (let i = 1; i < moves.length; i += 1) {
      if (Math.sign(moves[i]) !== -Math.sign(moves[i - 1])) continue;
      turns += 1;
      const apex = 1 / Math.abs(moves[i - 1]) + 1 / Math.abs(moves[i]);
      expect(apex).toBeLessThanOrEqual(1 / RIDGE_STEP.steep[0] + 1 / RIDGE_STEP.slowEnd + 1e-9);
    }
    expect(turns).toBeGreaterThan(20);       // a skyline, not a ramp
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
  type Ref = { dolly?: number; pan?: number; tilt?: number };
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
  const topH = SPINDLE.h + SPINDLE_TIP;
  const spinTops = SPINDLE_TABLE.map(([x, z]) => corners(x, (30 + topH) / 2, z, 8.6, (topH - 30) / 2, 8.6));
  const spindleHits = (rows: ReadonlyArray<readonly number[]>): string[] => {
    const hits: string[] = [];
    for (const [id, T, r] of SPIN_SHOTS) for (const [w, h] of ARTS) {
      const c = cam(id, w, h, r);
      rows.forEach((row, i) => {
        const b = box(c, w, h, cloudPts(row, T));
        if (b.behind) return;
        spinTops.forEach((st, j) => { const sb = box(c, w, h, st); if (!sb.behind && lap(b, sb, 16)) hits.push(`${id}@${T} ${w} cloud${i}/spindle${j}`); });
      });
    }
    return hits;
  };

  it('keeps every cloud >= 16 px clear of the spindle tops at K2, K3, K5 and K7 across their holds', () => {
    expect(spindleHits(CLOUD_TABLE)).toEqual([]);
  });

  it('POSITIVE CONTROL: the 1b-b spread put a cloud on a spindle top', () => {
    expect(spindleHits(OLD_1BB).length).toBeGreaterThan(0);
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
