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
  CLOUD, CLOUD_DRIFT, CLOUD_SHADE, CLOUD_TEAR, CLOUD_WRAP, DAY_T0, DAY_T1, HORIZON_SEED, RIDGE,
  RIDGE_DECKLE_M, RIDGE_DECKLE_MIN_M, RIDGE_DECKLE_STEP_M, RIDGE_HAZE_STRENGTH, RIDGE_HAZE_TARGET,
  RIDGE_SAMPLES, RIDGE_SEED,
  closeTheta, cloudOutline, cloudWrapT, cloudX, hazedRidgeColor, normaliseRidge, ridgeContrast,
  ridgeEdge, ridgeHaze, ridgeHazeLaw,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import {
  CLEARANCE_MIN, OUTCOME_INKS, ROAD_COUNT, roadClearance, roadRows,
} from './oldRoads';
import { DOLL_A, DOLL_B, dollOutline, dollTriangles } from './crowd';
import { COIN_PATH, COIN_R, COIN_COUNT, pathLengths, poseAt } from './coins';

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

describe('horizon: the ridge edge is a LINE chart with a torn deckle (ERRATA 18:18)', () => {
  const unit = normaliseRidge(RIDGE_SEED);
  const heights = unit.map((u) => RIDGE.front.lo + (RIDGE.front.hi - RIDGE.front.lo) * u);
  const edge = ridgeEdge(RIDGE.front.R, heights, HORIZON_SEED ^ 0x0f);

  it('passes EXACTLY through all 120 closes, at their own arc angles', () => {
    expect(edge.closeAt).toHaveLength(RIDGE_SAMPLES);
    for (let i = 0; i < RIDGE_SAMPLES; i += 1) {
      expect(edge.y[edge.closeAt[i]]).toBe(heights[i]);
      expect(edge.theta[edge.closeAt[i]]).toBe(closeTheta(i));
    }
  });

  it('is piecewise-LINEAR between closes, not a step', () => {
    for (let i = 0; i < RIDGE_SAMPLES - 1; i += 1) {
      const j0 = edge.closeAt[i];
      const j1 = edge.closeAt[i + 1];
      for (let j = j0 + 1; j < j1; j += 1) {
        const u = (edge.theta[j] - edge.theta[j0]) / (edge.theta[j1] - edge.theta[j0]);
        expect(edge.line[j]).toBeCloseTo(heights[i] + (heights[i + 1] - heights[i]) * u, 9);
      }
    }
  });

  it('deckles inside [0.24, 0.40] m, alternating up/down, with theta ascending', () => {
    expect(RIDGE_DECKLE_M).toBeLessThanOrEqual(0.4);
    const closes = new Set(edge.closeAt);
    let last = 0;
    let n = 0;
    for (let j = 0; j < edge.y.length; j += 1) {
      if (j > 0) expect(edge.theta[j]).toBeGreaterThan(edge.theta[j - 1]);
      if (closes.has(j)) continue;
      const off = edge.y[j] - edge.line[j];
      expect(Math.abs(off)).toBeGreaterThanOrEqual(RIDGE_DECKLE_MIN_M - 1e-12);
      expect(Math.abs(off)).toBeLessThanOrEqual(RIDGE_DECKLE_M + 1e-12);
      if (last !== 0) expect(Math.sign(off)).toBe(-last);
      last = Math.sign(off);
      n += 1;
    }
    expect(n).toBeGreaterThan(1000);
  });

  it('spaces its vertices <= 1.175 m of arc, which is what bounds the flat run', () => {
    const R = RIDGE.front.R;
    let max = 0;
    for (let j = 1; j < edge.theta.length; j += 1) max = Math.max(max, R * (edge.theta[j] - edge.theta[j - 1]));
    expect(max).toBeLessThanOrEqual(RIDGE_DECKLE_STEP_M[1] + RIDGE_DECKLE_STEP_M[0] / 2 + 1e-9);
  });

  it('is deterministic in its seed and differs across seeds', () => {
    expect(ridgeEdge(700, heights, 7)).toEqual(ridgeEdge(700, heights, 7));
    expect(ridgeEdge(700, heights, 7).y).not.toEqual(ridgeEdge(700, heights, 8).y);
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
      // Bounds: the strip's half-length plus the longest outward tooth; half-height plus drift.
      for (const [x, y] of pts) {
        expect(Math.abs(x)).toBeLessThanOrEqual(w / 2 + CLOUD_TEAR.teeth[1] + 1e-9);
        expect(Math.abs(y)).toBeLessThanOrEqual(CLOUD.h / 2 + 1.4 + 1e-9);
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

  it('puts every shipped cloud\'s wrap seam far outside T 0..45', () => {
    for (const x0 of [-520, -190, 140]) {
      expect(cloudWrapT(x0)).toBeGreaterThan(45);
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

describe('coins: the two-segment path', () => {
  it('starts where §1.3 says and ends beside the desk', () => {
    expect(COIN_PATH[0]).toEqual([4.8, COIN_R, 30.0]);
    expect(COIN_PATH).toHaveLength(3);          // 3 points = 2 segments
  });

  it('is monotonic in arc length and spins by s / r', () => {
    const { total } = pathLengths();
    let last = -1;
    for (let u = 0; u <= 1.0001; u += 0.05) {
      const p = poseAt(u);
      expect(p.s).toBeGreaterThanOrEqual(last);
      expect(p.spin).toBeCloseTo(p.s / COIN_R, 12);
      last = p.s;
    }
    expect(poseAt(1).s).toBeCloseTo(total, 9);
  });

  it('crosses from segment 0 to segment 1 exactly once', () => {
    const segs: number[] = [];
    for (let u = 0; u <= 1.0001; u += 0.01) segs.push(poseAt(u).segment);
    const flips = segs.filter((v, i) => i > 0 && v !== segs[i - 1]).length;
    expect(flips).toBe(1);
  });

  it('staggers six coins so no two share a position at a mid-roll k', () => {
    const xs = new Set<number>();
    for (let i = 0; i < COIN_COUNT; i += 1) xs.add(poseAt(0.6 - i * 0.086).s);
    expect(xs.size).toBe(COIN_COUNT);
  });
});
