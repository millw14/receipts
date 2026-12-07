/**
 * src/stage/kit/horizon.spur.test.ts — the K4 spur (ERRATA 2026-12-05 05:15, "K4 upper third,
 * closes 22:20 camera (4)"). Owner `kitA`.
 *
 * "kitA raises a ridge silhouette in K4's azimuth to hole fy <= .30 at 1440, 1920 and 1366, with a
 * ~40 px haze skirt in groundFar so no hard horizontal step reads; the ridge breaks no other key."
 * ERRATA 2026-12-05 10:40: "the 12 px clearance to the HUD tapes is binding at every pointer
 * position (§3.3 parallax) at 1366, 1920, 1440 and 1280 … the vitest parallax check rises to
 * >= 12 px", and "the haze skirt becomes 2 – 3 stepped flat paper tones from the groundFar family
 * (no gradient fog)".
 *
 * Every row is graded through the SHIPPED rig (`createCameraRig`), parked on K4 the way a page
 * parks it, and every row has a positive control: the same measurement on the frame WITHOUT the
 * spur (what the art pass saw) fails it. The rendered frames are graded in
 * $SCR/out/kitA7 (step.mjs: the band-step metric on the PNGs, before and after).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  RIDGE, RIDGE_SEED, RIDGE_SKIRT, RIDGE_STEP, SPUR, SPUR_EYE, SPUR_GROUND_HALF, SPUR_STEPS,
  hazedRidgeColor, mergeRingAndSpur, normaliseRidge, ridgeHaze, spurBandAt, spurBands, spurColor, spurEdge, spurEyes,
  SPUR_GATE, createHorizon, spurDrawsFor, spurGeometry, spurGroundLine, spurTones,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import { HOLE_CELLS, KEYS, holeCellsPerWidth } from '../camera/keys';
import { PARALLAX_PITCH, PARALLAX_SCALE, PARALLAX_YAW, createCameraRig } from '../camera/rig';
import { createLadder } from '../timeline/ladder';
import type { Mats, Mode } from '../types';

const unit = normaliseRidge(RIDGE_SEED);
/** RoadWorld's scaffold ground: GROUND_SIZE 600, centred on the origin (DESIGN §1.3). */
const GROUND_HALF = 300;
/** The four desktop artboards; the ruling names 1440, 1920 and 1366. */
const DESKTOP: Array<[number, number]> = [[1440, 900], [1920, 1080], [1366, 768], [1280, 800]];
const MOBILE: Array<[number, number]> = [[390, 844], [360, 640], [768, 1024], [1024, 768]];

// ---- colour arithmetic --------------------------------------------------------------------
const lin2xyz = (c: THREE.Color): [number, number, number] => [
  (0.4124 * c.r + 0.3576 * c.g + 0.1805 * c.b) / 0.95047,
  0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b,
  (0.0193 * c.r + 0.1192 * c.g + 0.9505 * c.b) / 1.08883,
];
const labOf = (c: THREE.Color): [number, number, number] => {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = lin2xyz(c);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};
const dE = (a: THREE.Color, b: THREE.Color): number => {
  const p = labOf(a); const q = labOf(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

const bands = spurBands(unit);
const tones = spurTones();
/**
 * The card's colour AS DRAWN at height `y` on the chord from close j to j + 1 at `s`: every vertex
 * of a band carries the band's tone (`spurGeometry`), so the rasteriser has nothing to interpolate
 * and the colour is the tone of the band the point lies in, its boundaries linear along the chord.
 */
function drawnColorAt(j: number, s: number, y: number): THREE.Color {
  return tones[spurBandAt(bands, j, s, y)].clone();
}
/** CONTROL: the 05:15 skirt as kitA7 drew it — groundFar → ridge on a smoothstep over y −4.3 … 2.2, 9 rows. */
function smoothSkirtAt(y: number): THREE.Color {
  const t = Math.min(1, Math.max(0, (y + 4.3) / 6.5));
  return new THREE.Color(SKY.groundFar).lerp(spurColor(), t * t * (3 - 2 * t));
}

// ---- the shipped rig, parked like a page ---------------------------------------------------
const g = globalThis as { window?: { innerWidth: number; innerHeight?: number } };
let savedWindow: typeof g.window;
beforeAll(() => { savedWindow = g.window; });
afterAll(() => { g.window = savedWindow; });

function rigAt(mode: Mode, w: number, h: number) {
  g.window = { innerWidth: w, innerHeight: h };
  const rig = createCameraRig(createLadder(mode));
  rig.camera.aspect = w / h;
  rig.camera.updateProjectionMatrix();
  return rig;
}
function k4(w: number, h: number): THREE.PerspectiveCamera {
  const rig = rigAt('desktop', w, h);
  rig.setKey('K4');
  rig.camera.updateMatrixWorld(true);
  return rig.camera;
}
/**
 * §3.3's parallax at K4 (× 0.4): a pivot orbit about the look point, ±0.035 × 0.4 rad of yaw and
 * ±0.020 × 0.4 rad of pitch — the four extremes, applied to a copy of the parked camera.
 */
function orbit(c: THREE.PerspectiveCamera, yaw: number, pitch: number): THREE.PerspectiveCamera {
  const o = c.clone();
  const look = new THREE.Vector3(...KEYS.K4.look);
  const off = o.position.clone().sub(look);
  off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const side = new THREE.Vector3().crossVectors(off, new THREE.Vector3(0, 1, 0)).normalize();
  off.applyAxisAngle(side, pitch);
  o.position.copy(look).add(off);
  o.lookAt(look);
  o.updateMatrixWorld(true);
  return o;
}
function holeOf(w: number, h: number) {
  const c = HOLE_CELLS.textL; const cell = w / holeCellsPerWidth(w);
  return { x: c.left * cell, y: (c.top ?? 0) * cell, w: w - (c.left + c.right) * cell, h: h - ((c.top ?? 0) + (c.bottom ?? 0)) * cell };
}

// ---- ray geometry ---------------------------------------------------------------------------
const edge = spurEdge(unit);
/** The first hit of a ray on the spur card (its quads between closes, crest to −RIDGE_SKIRT). */
function hitSpur(o: THREE.Vector3, r: THREE.Vector3): { t: number; y: number; j: number; s: number } | null {
  let best: { t: number; y: number; j: number; s: number } | null = null;
  for (let j = 0; j < edge.theta.length - 1; j += 1) {
    const ax = SPUR.R * Math.sin(edge.theta[j]); const az = SPUR.R * Math.cos(edge.theta[j]);
    const bx = SPUR.R * Math.sin(edge.theta[j + 1]); const bz = SPUR.R * Math.cos(edge.theta[j + 1]);
    const ex = bx - ax; const ez = bz - az;
    const det = -r.x * ez + r.z * ex;
    if (Math.abs(det) < 1e-12) continue;
    const dx = ax - o.x; const dz = az - o.z;
    const t = (-dx * ez + dz * ex) / det;
    const s = (r.x * dz - r.z * dx) / det;
    if (t <= 0 || s < 0 || s > 1) continue;
    const y = o.y + t * r.y;
    const top = edge.y[j] + s * (edge.y[j + 1] - edge.y[j]);
    if (y > top || y < -RIDGE_SKIRT) continue;
    if (!best || t < best.t) best = { t, y, j, s };
  }
  return best;
}
/** The R 700 ring's body under its crest: what K4's upper band was before the spur. */
function hitsFrontRing(o: THREE.Vector3, r: THREE.Vector3): boolean {
  const a = r.x * r.x + r.z * r.z; const b = 2 * (o.x * r.x + o.z * r.z); const c = o.x * o.x + o.z * o.z - RIDGE.front.R ** 2;
  const t = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
  const y = o.y + t * r.y;
  return y < RIDGE.front.lo && y > -RIDGE_SKIRT;
}

interface Column {
  fx: number; edgeFy: number; crestFy: number | null; edgeHit: { t: number; y: number; j: number; s: number } | null; ringAtEdge: boolean;
  /** The drawn bands from the crest down to the ground's far edge, as runs of CSS px. */
  runs: Array<{ band: number; px: number }>;
  /** CONTROL: distinct 8-bit colours the 05:15 smoothstep skirt drew down the same column. */
  smoothColours: number;
}
/** Columns across K4's hole: the ground's far edge, the spur's crest, what sits just over the edge. */
/**
 * `scan` (scene9, ERRATA 2026-12-05 22:45 "parallax tests under load"): 'full' walks every column
 * at a quarter CSS px for the bands; 'crest' stops at the column's first spur hit (all the crest
 * rows read); 'edge' skips the walk (the far-edge rows read only the ray over the ground's edge).
 * Same columns, same cameras: only the work no assertion reads is skipped.
 */
function columns(c: THREE.PerspectiveCamera, w: number, h: number, n = 60, scan: 'full' | 'crest' | 'edge' = 'full'): Column[] {
  const H = holeOf(w, h);
  const ray = (fx: number, fy: number) => new THREE.Vector3(((H.x + fx * H.w) / w) * 2 - 1, -((H.y + fy * H.h) / h) * 2 + 1, 0.5)
    .unproject(c).sub(c.position).normalize();
  const out: Column[] = [];
  for (let i = 0; i <= n; i += 1) {
    const fx = i / n;
    let edgeFy = 1;
    for (let fy = -0.2; fy <= 1; fy += 0.0005) {
      const r = ray(fx, fy); if (r.y >= 0) continue;
      const p = c.position.clone().addScaledVector(r, -c.position.y / r.y);
      if (Math.abs(p.x) <= GROUND_HALF && Math.abs(p.z) <= GROUND_HALF) { edgeFy = fy; break; }
    }
    let crestFy: number | null = null;
    const runs: Array<{ band: number; px: number }> = [];
    const smooth = new Set<string>();
    const step = 0.25 / H.h;   // a quarter CSS px
    // 'crest': a 2 px stride to the first hit, then the quarter-px walk resumes one stride back, so
    // the crest found is the same quarter-px sample (the card under its crest is many px tall).
    let from = -0.2;
    if (scan === 'crest') {
      for (let fy = -0.2; fy < edgeFy; fy += 8 * step) { if (hitSpur(c.position, ray(fx, fy))) break; from = fy; }
    }
    for (let fy = from; scan !== 'edge' && fy < edgeFy; fy += step) {
      const hs = hitSpur(c.position, ray(fx, fy));
      if (!hs) continue;
      if (crestFy === null) crestFy = fy;
      if (scan === 'crest') break;
      const band = spurBandAt(bands, hs.j, hs.s, hs.y);
      if (runs.length && runs[runs.length - 1].band === band) runs[runs.length - 1].px += 0.25;
      else runs.push({ band, px: 0.25 });
      smooth.add(smoothSkirtAt(hs.y).getHexString());
    }
    const above = ray(fx, edgeFy - 1 / H.h);   // one CSS px over the ground's far edge
    out.push({
      fx, edgeFy, crestFy,
      edgeHit: hitSpur(c.position, above),
      ringAtEdge: hitsFrontRing(c.position, above),
      runs,
      smoothColours: smooth.size,
    });
  }
  return out;
}

/**
 * The two parallax rows sweep every pointer extreme at four artboards: ~0.3 s idle with `scan`
 * trimmed, but a box running other lanes' WebGL (load 30) can stretch them past vitest's 5 s
 * default. They get their own ceiling, so a slow box fails on a measurement and never on the clock.
 */
const PARALLAX_TIMEOUT_MS = 60_000;

describe('horizon: the K4 spur (ERRATA 2026-12-05 05:15)', () => {
  it('is a ring segment past the ground\'s far edge, in the rings\' language: a line chart of the same series', () => {
    expect(edge.theta).toHaveLength(SPUR.n);
    expect((edge.theta[0] * 180) / Math.PI).toBeCloseTo(SPUR.th0, 9);
    expect((edge.theta[SPUR.n - 1] * 180) / Math.PI).toBeCloseTo(SPUR.th1, 9);
    for (let j = 1; j < SPUR.n; j += 1) expect(edge.theta[j]).toBeGreaterThan(edge.theta[j - 1]);
    for (const y of edge.y) { expect(y).toBeGreaterThanOrEqual(SPUR.lo - 1e-9); expect(y).toBeLessThanOrEqual(SPUR.hi + 1e-9); }
    // Every close stands outside the 600 m ground in K4's azimuth (θ 60–84° is K4's hole).
    for (const t of edge.theta) if (t >= (60 * Math.PI) / 180 && t <= (84 * Math.PI) / 180) expect(SPUR.R * Math.sin(t)).toBeGreaterThan(GROUND_HALF);
    // The crest IS the series: close j reads series close shift + (n − 1 − j), on [lo, hi].
    for (let j = 0; j < SPUR.n; j += 1) {
      expect(edge.y[j]).toBeCloseTo(SPUR.lo + (SPUR.hi - SPUR.lo) * unit[(SPUR.shift + SPUR.n - 1 - j) % unit.length], 12);
    }
    // ... every move on the slope floor (the series is drawn to it).
    for (let j = 1; j < SPUR.n; j += 1) expect(Math.abs(edge.y[j] - edge.y[j - 1]) / (SPUR.hi - SPUR.lo)).toBeGreaterThanOrEqual(RIDGE_STEP.min - 1e-9);
  });

  it('is ridgeBack hazed at its radius, printed in four flat inks: groundFar, two steps of the groundFar family, the ridge', () => {
    const want = new THREE.Color(RIDGE.back.lit).lerp(new THREE.Color(SKY.haze), ridgeHaze(SPUR.R));
    expect(spurColor().equals(want)).toBe(true);
    const gf = new THREE.Color(SKY.groundFar);
    expect(tones).toHaveLength(4);
    expect(tones[0].equals(gf)).toBe(true);
    expect(tones[3].equals(spurColor())).toBe(true);
    // The two steps lie ON the line from groundFar to the ridge colour (no new hue), in order.
    SPUR_STEPS.tones.forEach((t, k) => expect(dE(tones[k + 1], gf.clone().lerp(spurColor(), t))).toBeLessThan(1e-9));
    const L = tones.map((c) => labOf(c)[0]);
    for (let k = 1; k < 4; k += 1) expect(L[k]).toBeLessThan(L[k - 1]);
    // Each step is a visible paper edge, not fog and not a hard band: ΔE76 2 – 8 between neighbours.
    const steps = [1, 2, 3].map((k) => dE(tones[k], tones[k - 1]));
    for (const d of steps) { expect(d).toBeGreaterThanOrEqual(2); expect(d).toBeLessThanOrEqual(8); }
    // Darker than the ridgeFront body it stands in front of in K4 (aerial perspective): ΔL* >= 7.
    expect(labOf(hazedRidgeColor('front'))[0] - labOf(spurColor())[0]).toBeGreaterThanOrEqual(7);
  });

  it('stacks its bands foot to crest at every close, the groundFar band clear of K4\'s ground line', () => {
    for (let j = 0; j < SPUR.n; j += 1) {
      const [f, b1, b2] = [bands.tops[0][j], bands.tops[1][j], bands.tops[2][j]];
      expect(f).toBeLessThanOrEqual(b1);
      expect(b1).toBeLessThanOrEqual(b2);
      expect(b2).toBeLessThanOrEqual(bands.crest[j] + 1e-12);
      // The groundFar band's top stands >= gap.lo over the ground line, or the close is groundFar to its crest.
      const g = spurGroundLine(bands.theta[j]);
      if (bands.crest[j] > g + SPUR_STEPS.gap.lo) expect(f - g).toBeGreaterThanOrEqual(SPUR_STEPS.gap.lo - 1e-9);
    }
  });

  it('fits its foot to K4 as keys.ts and rig.ts have it: the eye, the parallax, the plain\'s edge', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(SPUR_EYE.pos[i]).toBeCloseTo(KEYS.K4.pos[i], 6);
      expect(SPUR_EYE.look[i]).toBeCloseTo(KEYS.K4.look[i], 6);
    }
    expect(SPUR_EYE.yaw).toBeCloseTo(PARALLAX_YAW * (PARALLAX_SCALE.K4 ?? 1), 12);
    expect(SPUR_EYE.pitch).toBeCloseTo(PARALLAX_PITCH * (PARALLAX_SCALE.K4 ?? 1), 12);
    expect(SPUR_GROUND_HALF).toBe(GROUND_HALF);
    const eyes = spurEyes();
    expect(eyes).toHaveLength(9);
    expect(eyes[4].distanceTo(new THREE.Vector3(...KEYS.K4.pos))).toBeLessThan(1e-9);
    // spurGroundLine against a brute-force march: the ray from each eye through the card point at
    // height y meets the plain inside the square iff y is under the line.
    for (const deg of [62, 70, 78, 84]) {
      const th = (deg * Math.PI) / 180; const g = spurGroundLine(th, eyes);
      const P = (y: number) => new THREE.Vector3(SPUR.R * Math.sin(th), y, SPUR.R * Math.cos(th));
      const hidden = (y: number) => eyes.some((e) => {
        const d = P(y).sub(e); const t = -e.y / d.y; if (!(t > 0 && t < 1)) return false;
        const x = e.x + d.x * t; const z = e.z + d.z * t; return Math.abs(x) <= GROUND_HALF && Math.abs(z) <= GROUND_HALF;
      });
      expect(hidden(g - 0.01)).toBe(true);
      expect(hidden(g + 0.01)).toBe(false);
    }
  });

  it('rides in the back ring\'s ONE draw: the ring keeps colour (1,1,1), the spur draws its own colour', () => {
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1]), 3));
    ringGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(12), 3));
    ringGeo.setIndex([0, 1, 3, 0, 3, 2]);
    const base = hazedRidgeColor('back');
    const spur = spurGeometry(unit, base);
    const m = mergeRingAndSpur(ringGeo, spur);
    const col = m.getAttribute('color');
    const pos = m.getAttribute('position');
    expect(pos.count).toBe(4 + spur.getAttribute('position').count);
    for (let i = 0; i < 4; i += 1) { expect(col.getX(i)).toBe(1); expect(col.getY(i)).toBe(1); expect(col.getZ(i)).toBe(1); }
    expect(Array.from(m.getIndex()!.array.slice(0, 6))).toEqual([0, 1, 3, 0, 3, 2]);
    expect(Math.min(...Array.from(m.getIndex()!.array.slice(6)))).toBe(4);
    // Per close four bands of two vertices (bottom, top), every vertex in its band's flat tone:
    // uLit × colour is the tone exactly, channel by channel (linear) — nothing to interpolate.
    expect(spur.getAttribute('position').count).toBe(SPUR.n * 8);
    for (let i = 4; i < pos.count; i += 1) {
      const k = Math.floor(((i - 4) % 8) / 2);
      const want = tones[k];
      expect(base.r * col.getX(i)).toBeCloseTo(want.r, 6);
      expect(base.g * col.getY(i)).toBeCloseTo(want.g, 6);
      expect(base.b * col.getZ(i)).toBeCloseTo(want.b, 6);
    }
    // Close j's bands: foot at −RIDGE_SKIRT, the three boundaries, the crest on top.
    for (let j = 0; j < SPUR.n; j += 1) {
      const y = (e: number) => pos.getY(4 + j * 8 + e);
      expect(y(0)).toBe(-RIDGE_SKIRT);
      expect(y(1)).toBeCloseTo(bands.tops[0][j], 5); expect(y(2)).toBeCloseTo(bands.tops[0][j], 5);
      expect(y(3)).toBeCloseTo(bands.tops[1][j], 5); expect(y(4)).toBeCloseTo(bands.tops[1][j], 5);
      expect(y(5)).toBeCloseTo(bands.tops[2][j], 5); expect(y(6)).toBeCloseTo(bands.tops[2][j], 5);
      expect(y(7)).toBeCloseTo(edge.y[j], 5);
    }
    // Wound like ridgeRing: the face normal points toward the axis (every camera is inside R 400).
    const p = spur.getAttribute('position'); const idx = spur.getIndex()!;
    const a = new THREE.Vector3().fromBufferAttribute(p, idx.getX(0));
    const b = new THREE.Vector3().fromBufferAttribute(p, idx.getX(1));
    const c = new THREE.Vector3().fromBufferAttribute(p, idx.getX(2));
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    expect(n.dot(a.clone().setY(0).negate())).toBeGreaterThan(0);
  });

  it('stands in K4\'s upper band at 1440, 1920, 1366 and 1280: crest at hole fy .04 – .30, under parallax too', () => {
    const report: string[] = [];
    for (const [w, h] of DESKTOP) {
      const base = k4(w, h);
      for (const [yaw, pitch] of [[0, 0], [0.014, 0], [-0.014, 0], [0, 0.008], [0, -0.008]]) {
        const cols = columns(orbit(base, yaw, pitch), w, h, 40, 'crest');
        const crest = cols.map((c) => c.crestFy);
        expect(crest.every((f) => f !== null)).toBe(true);
        const lo = Math.min(...(crest as number[])); const hi = Math.max(...(crest as number[]));
        expect(hi).toBeLessThanOrEqual(0.30);
        expect(lo).toBeGreaterThanOrEqual(yaw === 0 && pitch === 0 ? 0.04 : 0.015);
        if (yaw === 0 && pitch === 0) report.push(`${w}: crest fy ${lo.toFixed(3)}–${hi.toFixed(3)}`);
      }
    }
    expect(report).toHaveLength(4);
  }, PARALLAX_TIMEOUT_MS);

  it('meets the ground\'s far edge in groundFar exactly: no step in any column, any pointer position, the whole hold (POSITIVE CONTROL: the ring\'s step)', () => {
    const gf = new THREE.Color(SKY.groundFar);
    let worst = 0; let rays = 0;
    for (const [w, h] of DESKTOP) {
      const base = k4(w, h);
      const cams: THREE.PerspectiveCamera[] = [];
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) cams.push(orbit(base, a * SPUR_EYE.yaw, b * SPUR_EYE.pitch));
      // ... and the shipped rig through the 4b hold (V 9.4 – 10.8), wherever it drifts.
      const rig = rigAt('desktop', w, h);
      for (let V = 9.4; V <= 10.8 + 1e-9; V += 0.2) { rig.setTime(V * 3, 'desktop'); rig.camera.updateMatrixWorld(true); cams.push(rig.camera.clone()); }
      for (const c of cams) {
        for (const col of columns(c, w, h, 30, 'edge')) {
          // The ray one CSS px over the ground's far edge lands on the spur ...
          expect(col.edgeHit).not.toBeNull();
          // ... in its lowest band, which IS groundFar: the plain and the card meet in one colour.
          const hit = col.edgeHit!;
          worst = Math.max(worst, dE(drawnColorAt(hit.j, hit.s, hit.y), gf));
          rays += 1;
          // ... and the first step (groundFar → the lighter tone) stands >= 0.5 m over that ray's
          // landing, so it never runs along the plain's edge.
          const f = bands.tops[0][hit.j] + hit.s * (bands.tops[0][hit.j + 1] - bands.tops[0][hit.j]);
          expect(f - hit.y).toBeGreaterThanOrEqual(0.5);
          // CONTROL: without the spur the same ray meets the R 700 ring's body, ΔE76 >= 3 off groundFar.
          expect(col.ringAtEdge).toBe(true);
        }
      }
    }
    expect(rays).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(1e-9);
    expect(dE(hazedRidgeColor('front'), gf)).toBeGreaterThanOrEqual(3);
  }, PARALLAX_TIMEOUT_MS);

  it('clears the HUD tapes through K4\'s hold: crest >= 12 CSS px under the chip strip at 1366, 1440, 1920, 1280 (POSITIVE CONTROL: the first cut\'s band)', () => {
    // The two HUD tapes (SLOT left; the LIVE tape right, which never locks since ERRATA 2026-12-06
    // 21:36) hang in the hole's top, 48u in from its corners. Their bottom edges and spans, CSS px, read from the DOM (`.r-hud` rects) at
    // /?shot=1, V 10.1, dpr 1 ($SCR/out/kitA7p/t/chips.js): the strip's bottom is hole.y + 35 at
    // 1280–1440 but hole.y + 46 at 1920, so the strip is the LOWER of the two.
    const TAPES: Record<number, { bottom: number; L: [number, number]; R: [number, number] }> = {
      1440: { bottom: 118.5, L: [516, 689.4], R: [1088.3, 1356] },
      1920: { bottom: 158, L: [688, 902.2], R: [1500.8, 1808] },
      1366: { bottom: 115, L: [489.1, 660.7], R: [1020.9, 1286.4] },
      1280: { bottom: 113.3, L: [458.3, 627.8], R: [942.4, 1205.4] },
    };
    // Live, the right tape carries a figure and its LIVE tag where ?shot prints dashes; it is
    // anchored right, so it grows LEFT. 100 px covers it.
    const LIVE_MARK = 100;
    /** The crest's highest screen point (smallest y, CSS px) over columns [x0, x1]: the closes' polyline. */
    const crestTop = (c: THREE.PerspectiveCamera, w: number, h: number, ys: readonly number[], x0: number, x1: number): number => {
      const pts = edge.theta.map((t, j) => {
        const v = new THREE.Vector3(SPUR.R * Math.sin(t), ys[j], SPUR.R * Math.cos(t)).project(c);
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      }).sort((a, b) => a[0] - b[0]);
      let top = Infinity;
      for (let x = Math.ceil(x0); x <= x1; x += 1) {
        for (let i = 0; i + 1 < pts.length; i += 1) {
          const [a, b] = [pts[i], pts[i + 1]];
          if (x >= a[0] && x <= b[0]) { top = Math.min(top, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])); break; }
        }
      }
      return top;
    };
    // CONTROLS, re-based by scene10: K4's look rose 0.83 m (keys.ts, c0 / c39 onto DESIGN's K4
    // row), which lowers the whole K4 frame ~14 CSS px at 1366, so the shipped crest clears the
    // strip by more (1366 at rest 32.3 -> 46.4 px, parallax 15.2 -> 29.3 px) and the two old
    // control bands now PASS (15.2 / 15.0 px). Each control is its old band lifted 2.5 m, which
    // fails by the margins it failed by on the old look: at rest 0.80 px (was 1.02) and under
    // parallax 0.76 px (was 0.87), both at 1366 ($SCR/out/scene10/hud.txt).
    const firstCut = edge.y.map((y) => y + 5.5 + 2.5);   // CONTROL: the band kitA7v failed (h 1–12 m), + 2.5 m
    const kitA7 = edge.y.map((y) => y + 2.5 + 2.5);      // CONTROL: the band 10:40 re-ruled (h −2–9 m), + 2.5 m
    const report: string[] = [];
    let ctlRest = Infinity; let ctlPar = Infinity; let ctlA7 = Infinity; let par = Infinity;
    for (const [w, h] of DESKTOP) {
      const H = holeOf(w, h); const T = TAPES[w];
      const strip = Math.max(H.y + 35, T.bottom);
      // At rest through the whole 4b hold (V 9.4–10.8; the ruling's window is 9.6–10.43), across
      // the WHOLE hole width, so a wider tape or a moved one is covered too.
      const rig = rigAt('desktop', w, h);
      let gap = Infinity; let gapCtl = Infinity;
      for (let V = 9.4; V <= 10.8 + 1e-9; V += 0.05) {
        rig.setTime(V * 3, 'desktop');
        rig.camera.updateMatrixWorld(true);
        expect(rig.camera.position.distanceTo(new THREE.Vector3(...KEYS.K4.pos))).toBeLessThan(10);
        gap = Math.min(gap, crestTop(rig.camera, w, h, edge.y, H.x, H.x + H.w) - strip);
        gapCtl = Math.min(gapCtl, crestTop(rig.camera, w, h, firstCut, H.x, H.x + H.w) - strip);
      }
      expect(gap).toBeGreaterThanOrEqual(12);
      ctlRest = Math.min(ctlRest, gapCtl);
      report.push(`${w}: ${gap.toFixed(1)} px (first cut ${gapCtl.toFixed(1)})`);
      // Under §3.3's parallax at its extremes the crest never reaches a tape's columns.
      const base = k4(w, h);
      for (const [yaw, pitch] of [[0.014, 0.008], [-0.014, 0.008], [0.014, -0.008], [-0.014, -0.008], [0, 0.008]]) {
        const o = orbit(base, yaw, pitch);
        for (const [x0, x1] of [T.L, [T.R[0] - LIVE_MARK, T.R[1]]]) {
          par = Math.min(par, crestTop(o, w, h, edge.y, x0, x1) - T.bottom);
          ctlPar = Math.min(ctlPar, crestTop(o, w, h, firstCut, x0, x1) - T.bottom);
          ctlA7 = Math.min(ctlA7, crestTop(o, w, h, kitA7, x0, x1) - T.bottom);
        }
      }
    }
    // ERRATA 2026-12-05 10:40: binding at every pointer position. Measured 15.2 px (1366) on the
    // old look; 29.3 px on scene10's.
    expect(par).toBeGreaterThanOrEqual(12);
    // CONTROLS: the first cut's band fails both — 1.1 px under the right tape's chip at 1366 at rest,
    // as kitA7v measured (when that chip still read LOCKED), and under a tape at the parallax
    // extremes — and kitA7's band (2.5 m higher than this one) fails the 10:40 parallax rule: 0.9 px
    // at 1366. (Both + 2.5 m since scene10: 0.80 and 0.76 px.)
    expect(ctlRest).toBeLessThan(12);
    expect(ctlPar).toBeLessThan(0);
    expect(ctlA7).toBeLessThan(12);
    expect(report).toHaveLength(4);
  });

  it('draws its skirt as stepped flat paper, no gradient: 2 – 3 tones over the plain, each a visible band (POSITIVE CONTROL: the 05:15 smoothstep)', () => {
    for (const [w, h] of DESKTOP) {
      const cols = columns(k4(w, h), w, h, 40);
      const seen = new Map<number, number[]>();
      let maxRuns = 0; const smooth: number[] = [];
      for (const c of cols) {
        // Crest → plain the bands only ever step DOWN toward groundFar: one run per band at most.
        for (let i = 1; i < c.runs.length; i += 1) expect(c.runs[i].band).toBeLessThan(c.runs[i - 1].band);
        maxRuns = Math.max(maxRuns, c.runs.length);
        for (const r of c.runs) seen.set(r.band, [...(seen.get(r.band) ?? []), r.px]);
        // The band the plain meets is groundFar, >= 4 CSS px tall: the first step is never on the plain's edge.
        const last = c.runs[c.runs.length - 1];
        expect(last.band).toBe(0);
        expect(last.px).toBeGreaterThanOrEqual(4);
        smooth.push(c.smoothColours);
      }
      // Each column draws at most the four flat inks; the skirt's two steps both show in the hole,
      // each a band a median >= 6 CSS px tall where it shows.
      expect(maxRuns).toBeLessThanOrEqual(4);
      for (const k of [1, 2]) {
        const px = (seen.get(k) ?? []).sort((a, b) => a - b);
        expect(px.length).toBeGreaterThan(10);
        expect(px[px.length >> 1]).toBeGreaterThanOrEqual(6);
      }
      // CONTROL: the 05:15 skirt drew a ramp — a median >= 8 distinct 8-bit colours down a column
      // (only the columns whose crest sinks under its foot drew one).
      smooth.sort((a, b) => a - b);
      expect(smooth[smooth.length >> 1]).toBeGreaterThanOrEqual(8);
    }
  });

  it('keeps §1.5\'s slope floor in K4\'s frame: no run on one pixel row past 8 CSS px at dpr 1', () => {
    for (const [w, h] of DESKTOP) {
      const c = k4(w, h); const H = holeOf(w, h);
      const scr = edge.theta.map((t, j) => {
        const v = new THREE.Vector3(SPUR.R * Math.sin(t), edge.y[j], SPUR.R * Math.cos(t)).project(c);
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
      });
      let seen = 0;
      for (let j = 0; j < scr.length - 1; j += 1) {
        const [a, b] = [scr[j], scr[j + 1]];
        if (Math.max(a[0], b[0]) < H.x || Math.min(a[0], b[0]) > H.x + H.w) continue;
        seen += 1;
        const s1 = Math.abs((b[1] - a[1]) / (b[0] - a[0]));
        expect(1 / s1).toBeLessThanOrEqual(8);
        if (j > 0 && (a[1] - scr[j - 1][1]) * (b[1] - a[1]) < 0) {
          const s0 = Math.abs((a[1] - scr[j - 1][1]) / (a[0] - scr[j - 1][0]));
          expect(1 / s0 + 1 / s1).toBeLessThanOrEqual(8);
        }
      }
      // 12–13 closes across the hole: the rings' density (K0 holds 12.1).
      expect(seen).toBeGreaterThanOrEqual(11);
      expect(seen).toBeLessThanOrEqual(14);
    }
  });

  it('is on screen in K4\'s hold and NOWHERE else, at every T of both ladders (POSITIVE CONTROL: a wider arc is)', () => {
    // The card sampled 3 columns per segment at 4 heights; a point counts when it is inside the
    // viewport (bg pass: near 10, far 2000) and the drawn ground does not cover it.
    const sample = (th0: number, th1: number): THREE.Vector3[] => {
      const out: THREE.Vector3[] = [];
      const n = Math.round((th1 - th0) / 0.6);
      for (let i = 0; i <= n; i += 1) {
        const t = ((th0 + ((th1 - th0) * i) / n) * Math.PI) / 180;
        for (const y of [SPUR.hi, 0, -20, -RIDGE_SKIRT]) out.push(new THREE.Vector3(SPUR.R * Math.sin(t), y, SPUR.R * Math.cos(t)));
      }
      return out;
    };
    const shipped = sample(SPUR.th0, SPUR.th1);
    const wide = sample(40, 125);   // CONTROL: an arc 15° wider each way
    const v = new THREE.Vector3(); const fwd = new THREE.Vector3(); const d = new THREE.Vector3(); const gp = new THREE.Vector3();
    const k4pos = new THREE.Vector3(...KEYS.K4.pos);
    const seenAt = (c: THREE.PerspectiveCamera, keyFar: number, pts: THREE.Vector3[]): boolean => {
      fwd.set(0, 0, -1).applyQuaternion(c.quaternion);
      for (const p of pts) {
        v.copy(p).project(c);
        if (v.z >= 1 || v.z <= -1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
        d.copy(p).sub(c.position);
        if (d.dot(fwd) <= 0) continue;
        const len = d.length(); d.normalize();
        if (d.y < 0) {
          const t = -c.position.y / d.y;
          gp.copy(c.position).addScaledVector(d, t);
          if (t < len && Math.abs(gp.x) <= GROUND_HALF && Math.abs(gp.z) <= GROUND_HALF && gp.clone().sub(c.position).dot(fwd) <= keyFar) continue;
        }
        return true;
      }
      return false;
    };
    const offKey: string[] = []; const ungated: string[] = []; let atK4 = 0; let wideOff = 0;
    const m4pos = new THREE.Vector3(...KEYS.M4.pos); let m4Identity = 0; let m4IdentityDrawn = 0;
    for (const [mode, boards] of [['desktop', DESKTOP.slice(0, 3)], ['mobile', MOBILE]] as Array<[Mode, Array<[number, number]>]>) {
      for (const [w, h] of boards) {
        const rig = rigAt(mode, w, h);
        const lad = createLadder(mode);
        const Tmax = lad.totalV * 3;
        for (let T = 0; T <= Tmax + 1e-9; T += 0.1) {
          rig.setTime(T, mode);
          const c = rig.camera; const keyFar = c.far;
          c.near = 10; c.far = 2000; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
          const onK4 = c.position.distanceTo(k4pos) < 10;
          // The back ring draws the spur only for an eye inside `spurDrawsFor` (scene10).
          const drawn = spurDrawsFor(c.position);
          if (seenAt(c, keyFar, shipped)) {
            if (onK4) atK4 += 1; else if (drawn) offKey.push(`${mode} ${w} V ${(T / 3).toFixed(2)}`);
            if (!onK4) ungated.push(`${mode} ${w}`);
          }
          if (!onK4 && seenAt(c, keyFar, wide)) wideOff += 1;
          if (onK4) expect(drawn).toBe(true);
          // CONTROL for the gate: M4's hold on the landscape board through the IDENTITY lens (the
          // frame before scene10's M4 tablet lens) reaches the spur's θ 55° end.
          if (mode === 'mobile' && w === 1024 && c.position.distanceTo(m4pos) < 1e-3) {
            c.zoom = 1; c.clearViewOffset(); c.updateProjectionMatrix();
            if (seenAt(c, keyFar, shipped)) { m4Identity += 1; if (drawn) m4IdentityDrawn += 1; }
          }
        }
      }
    }
    expect(offKey).toEqual([]);
    expect(atK4).toBeGreaterThan(50);
    expect(wideOff).toBeGreaterThan(0);
    // scene10 polish: with M4's landscape tablet lens (keys.ts MOBILE_LANDSCAPE_LENS, zoom 1.2) no
    // frame off K4 reaches the spur at all, gated or not; the gate stays as belt and braces.
    expect(ungated).toEqual([]);
    // CONTROL for the gate (scene10): through the identity lens M4's re-aimed frame on the landscape
    // mobile board (1024 x 768, 72° across) reaches the spur's θ 55° end through M4's hold (the
    // build measured 54 samples, T 27.6 – 32.9), and the gate keeps the spur out of every one.
    expect(m4Identity).toBeGreaterThan(30);
    expect(m4IdentityDrawn).toBe(0);
  });
  it('the back ring draws the spur for K4\'s camera alone, at every T of both ladders, in the same one draw (scene10; POSITIVE CONTROL: ungated is every index)', () => {
    const stub = { make: () => new THREE.ShaderMaterial() } as unknown as Mats;
    const hz = createHorizon(stub, null, 1);
    let back: THREE.Mesh | null = null;
    hz.root.traverse((o) => { if (o.name === 'horizon.ridgeBack') back = o as THREE.Mesh; });
    expect(back).not.toBeNull();
    const mesh = back as unknown as THREE.Mesh;
    const g2 = mesh.geometry;
    const all = g2.getIndex()!.count;
    // The ring's own index count: its vertices are the ones at colour (1, 1, 1), and its index
    // runs first (the merge test above); everything past it is the spur.
    const col = g2.getAttribute('color');
    let nr = 0; while (nr < col.count && col.getX(nr) === 1 && col.getY(nr) === 1 && col.getZ(nr) === 1) nr += 1;
    const idx = g2.getIndex()!.array;
    let ringIdx = 0; while (ringIdx < idx.length && idx[ringIdx] < nr) ringIdx += 1;
    expect(ringIdx).toBeGreaterThan(0);
    expect(all - ringIdx).toBe((SPUR.n - 1) * 4 * 6);
    const fire = (c: THREE.Camera): number => {
      mesh.onBeforeRender({} as THREE.WebGLRenderer, {} as THREE.Scene, c, g2, mesh.material as THREE.Material, {} as THREE.Group);
      return Math.min(g2.drawRange.start + g2.drawRange.count, all) - g2.drawRange.start;
    };
    // POSITIVE CONTROL: before any camera fires it, the range is three's default — every index.
    expect(Math.min(g2.drawRange.start + g2.drawRange.count, all)).toBe(all);
    const k4pos = new THREE.Vector3(...KEYS.K4.pos);
    let atK4 = 0; let off = 0; const wrong: string[] = [];
    for (const [mode, boards] of [['desktop', DESKTOP.slice(0, 3)], ['mobile', MOBILE]] as Array<[Mode, Array<[number, number]>]>) {
      for (const [w, h] of boards) {
        const rig = rigAt(mode, w, h);
        const Tmax = createLadder(mode).totalV * 3;
        for (let T = 0; T <= Tmax + 1e-9; T += 0.1) {
          rig.setTime(T, mode);
          const c = rig.camera; c.updateMatrixWorld(true);
          const onK4 = c.position.distanceTo(k4pos) < 10;
          const n = fire(c);
          if (onK4) { atK4 += 1; if (n !== all) wrong.push(`${mode} ${w} T ${T.toFixed(1)} K4 without its spur`); }
          else { off += 1; if (n !== ringIdx) wrong.push(`${mode} ${w} T ${T.toFixed(1)} draws ${n} of ${all}`); }
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(atK4).toBeGreaterThan(50);
    expect(off).toBeGreaterThan(1000);
    // K4's nine parallax eyes are all inside the gate; every other key's eye is far outside it.
    for (const e of spurEyes()) expect(spurDrawsFor(e)).toBe(true);
    for (const [id, k] of Object.entries(KEYS)) {
      if (id === 'K4') continue;
      expect(new THREE.Vector3(...k.pos).distanceTo(k4pos), id).toBeGreaterThan(SPUR_GATE * 2);
    }
    hz.dispose();
  });
});
