/**
 * src/stage/kit/horizon.test.ts — kitC's four props, every part that is pure. Owner `kitC`.
 *
 * `vitest.config.ts` runs `environment: "node"`, so nothing here may construct `oldRoads`
 * (its imprint atlas calls `document.createElement`). The crowd's and the coins' geometry is
 * plain three.js and runs fine without a DOM, so their triangle budgets ARE graded here.
 */
import { describe, expect, it } from 'vitest';
import {
  CLOUD_DRIFT, CLOUD_WRAP, DAY_T0, DAY_T1, RIDGE, RIDGE_SAMPLES, RIDGE_SEED,
  cloudWrapT, cloudX, hazedRidgeColor, normaliseRidge, ridgeContrast, ridgeHaze,
} from './horizon';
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
  it('is DESIGN §1.5\'s formula at both radii', () => {
    expect(ridgeHaze(700)).toBeCloseTo(1 - Math.exp(-640 / 1700), 15);
    expect(ridgeHaze(900)).toBeCloseTo(1 - Math.exp(-840 / 1700), 15);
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

  it('the haze compresses the pair AS DRAWN, which §1.8 does not grade', () => {
    const { hazed } = ridgeContrast();
    expect(hazed.ratio).toBeLessThan(1.2);
    expect(hazed.dL).toBeLessThan(7);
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
