/**
 * src/stage/kit/horizon.spur.test.ts — the K4 spur (ERRATA 2026-12-05 05:15, "K4 upper third,
 * closes 22:20 camera (4)"). Owner `kitA`.
 *
 * "kitA raises a ridge silhouette in K4's azimuth to hole fy <= .30 at 1440, 1920 and 1366, with a
 * ~40 px haze skirt in groundFar so no hard horizontal step reads; the ridge breaks no other key."
 *
 * Every row is graded through the SHIPPED rig (`createCameraRig`), parked on K4 the way a page
 * parks it, and every row has a positive control: the same measurement on the frame WITHOUT the
 * spur (what the art pass saw) fails it. The rendered frames are graded in
 * $SCR/out/kitA7 (step.mjs: the band-step metric on the PNGs, before and after).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  RIDGE, RIDGE_SEED, RIDGE_SKIRT, RIDGE_STEP, SPUR, SPUR_HAZE,
  hazedRidgeColor, mergeRingAndSpur, normaliseRidge, ridgeHaze, spurColor, spurColorAt, spurEdge, spurGeometry, spurRows,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import { HOLE_CELLS, KEYS, holeCellsPerWidth } from '../camera/keys';
import { createCameraRig } from '../camera/rig';
import { createLadder } from '../timeline/ladder';
import type { Mode } from '../types';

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

/**
 * The skirt's colour AS DRAWN at world height `y` under every crest: `spurGeometry` writes
 * `spurColorAt` at its rows (`spurRows`) and the rasteriser interpolates LINEARLY between them, so
 * between two rows the card is the lerp of the two rows' colours, not the smoothstep itself.
 */
function drawnSkirtColorAt(y: number): THREE.Color {
  const rows = spurRows(SPUR.hi);
  for (let k = 0; k + 1 < rows.length; k += 1) {
    if (y >= rows[k] && y <= rows[k + 1]) return spurColorAt(rows[k]).lerp(spurColorAt(rows[k + 1]), (y - rows[k]) / (rows[k + 1] - rows[k]));
  }
  return spurColorAt(y);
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
function hitSpur(o: THREE.Vector3, r: THREE.Vector3): { t: number; y: number } | null {
  let best: { t: number; y: number } | null = null;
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
    if (!best || t < best.t) best = { t, y };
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

interface Column { fx: number; edgeFy: number; crestFy: number | null; edgeHit: { t: number; y: number } | null; ringAtEdge: boolean; rampPx: number }
/** Columns across K4's hole: the ground's far edge, the spur's crest, what sits just over the edge. */
function columns(c: THREE.PerspectiveCamera, w: number, h: number, n = 60): Column[] {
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
    let crestFy: number | null = null; let y0Fy: number | null = null; let y1Fy: number | null = null;
    for (let fy = -0.2; fy < edgeFy; fy += 0.0005) {
      const hs = hitSpur(c.position, ray(fx, fy));
      if (!hs) continue;
      if (crestFy === null) crestFy = fy;
      if (y1Fy === null && hs.y <= SPUR_HAZE.y1) y1Fy = fy;
      if (y0Fy === null && hs.y <= SPUR_HAZE.y0) { y0Fy = fy; break; }
    }
    const above = ray(fx, edgeFy - 1 / H.h);   // one CSS px over the ground's far edge
    out.push({
      fx, edgeFy, crestFy,
      edgeHit: hitSpur(c.position, above),
      ringAtEdge: hitsFrontRing(c.position, above),
      rampPx: y1Fy !== null ? ((y0Fy ?? edgeFy) - y1Fy) * H.h : 0,
    });
  }
  return out;
}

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

  it('is ridgeBack hazed at its radius, and its skirt is groundFar exactly below y0', () => {
    const want = new THREE.Color(RIDGE.back.lit).lerp(new THREE.Color(SKY.haze), ridgeHaze(SPUR.R));
    expect(spurColor().equals(want)).toBe(true);
    const gf = new THREE.Color(SKY.groundFar);
    for (const y of [-RIDGE_SKIRT, -50, SPUR_HAZE.y0]) expect(spurColorAt(y).equals(gf)).toBe(true);
    for (const y of [SPUR_HAZE.y1, SPUR_HAZE.y1 + 1, SPUR.hi]) expect(dE(spurColorAt(y), spurColor())).toBeLessThan(1e-9);
    // A smoothstep: monotone in L*, flat at both ends.
    let prev = Infinity;
    for (let y = SPUR_HAZE.y0; y <= SPUR_HAZE.y1 + 1e-9; y += 0.05) { const L = labOf(spurColorAt(y))[0]; expect(L).toBeLessThanOrEqual(prev + 1e-9); prev = L; }
    expect(dE(spurColorAt(SPUR_HAZE.y0 + 0.1), gf)).toBeLessThan(0.1);
    // Darker than the ridgeFront body it stands in front of in K4 (aerial perspective): ΔL* >= 7.
    expect(labOf(hazedRidgeColor('front'))[0] - labOf(spurColor())[0]).toBeGreaterThanOrEqual(7);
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
    // uLit × colour is the spur's own colour at every spur vertex, channel by channel (linear).
    for (let i = 4; i < pos.count; i += 1) {
      const want = spurColorAt(pos.getY(i));
      expect(base.r * col.getX(i)).toBeCloseTo(want.r, 6);
      expect(base.g * col.getY(i)).toBeCloseTo(want.g, 6);
      expect(base.b * col.getZ(i)).toBeCloseTo(want.b, 6);
    }
    // Rows foot → crest, clamped under the crest, the haze rows between y0 and y1.
    const rows = spurRows(SPUR.hi);
    expect(rows[0]).toBe(-RIDGE_SKIRT);
    expect(rows[1]).toBe(SPUR_HAZE.y0);
    expect(rows[SPUR_HAZE.rows]).toBe(SPUR_HAZE.y1);
    expect(rows[rows.length - 1]).toBe(SPUR.hi);
    expect(Math.max(...spurRows(SPUR.lo))).toBe(SPUR.lo);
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
        const cols = columns(orbit(base, yaw, pitch), w, h, 40);
        const crest = cols.map((c) => c.crestFy);
        expect(crest.every((f) => f !== null)).toBe(true);
        const lo = Math.min(...(crest as number[])); const hi = Math.max(...(crest as number[]));
        expect(hi).toBeLessThanOrEqual(0.30);
        expect(lo).toBeGreaterThanOrEqual(yaw === 0 && pitch === 0 ? 0.04 : 0.015);
        if (yaw === 0 && pitch === 0) report.push(`${w}: crest fy ${lo.toFixed(3)}–${hi.toFixed(3)}`);
      }
    }
    expect(report).toHaveLength(4);
  });

  it('meets the ground\'s far edge in groundFar: no step in any column (POSITIVE CONTROL: the ring\'s step)', () => {
    const gf = new THREE.Color(SKY.groundFar);
    for (const [w, h] of DESKTOP) {
      const base = k4(w, h);
      for (const [yaw, pitch] of [[0, 0], [0.014, 0], [-0.014, 0], [0, 0.008], [0, -0.008]]) {
        for (const col of columns(orbit(base, yaw, pitch), w, h, 40)) {
          // The ray one CSS px over the ground's far edge lands on the spur, low in its skirt ...
          expect(col.edgeHit).not.toBeNull();
          // ... where the card AS DRAWN (vertex colours, linear between the skirt's rows) is
          // groundFar to within ΔE76 1 — half the ruling's 2 — and 0.5 at rest (exactly groundFar
          // at y0 and below it, where most of the hole's edge rays land). Measured: 0.38 at rest
          // (edge hit y −3.72 at 1366), 0.51 at the parallax extreme (y −3.51).
          const step = dE(drawnSkirtColorAt(col.edgeHit!.y), gf);
          expect(step).toBeLessThan(yaw === 0 && pitch === 0 ? 0.5 : 1);
          // CONTROL: without the spur the same ray meets the R 700 ring's body, ΔE76 >= 3 off groundFar.
          expect(col.ringAtEdge).toBe(true);
        }
      }
    }
    expect(dE(hazedRidgeColor('front'), gf)).toBeGreaterThanOrEqual(3);
  });

  it('clears the HUD tapes through K4\'s hold: crest >= 12 CSS px under the chip strip at 1366, 1440, 1920, 1280 (POSITIVE CONTROL: the first cut\'s band)', () => {
    // The two HUD tapes (SLOT left; SOL-PERP … LOCKED right) hang in the hole's top, 48u in from its
    // corners. Their bottom edges and spans, CSS px, read from the DOM (`.r-hud` rects) at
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
    const firstCut = edge.y.map((y) => y + 3);   // CONTROL: h 1–12 m, the band kitA7v failed
    const report: string[] = [];
    let ctlRest = Infinity; let ctlPar = Infinity; let par = Infinity;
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
        }
      }
    }
    expect(par).toBeGreaterThanOrEqual(0);
    // CONTROLS: the first cut's band fails both — 1.1 px under LOCKED at 1366 at rest, as kitA7v
    // measured, and under a tape at the parallax extremes.
    expect(ctlRest).toBeLessThan(12);
    expect(ctlPar).toBeLessThan(0);
    expect(report).toHaveLength(4);
  });

  it('draws its haze skirt ~40 CSS px tall (30 – 60 at 1440, 1920, 1366)', () => {
    const med: Record<number, number> = {};
    for (const [w, h] of DESKTOP.slice(0, 3)) {
      const px = columns(k4(w, h), w, h, 40).map((c) => c.rampPx).filter((v) => v > 0).sort((a, b) => a - b);
      med[w] = px[px.length >> 1];
      expect(med[w]).toBeGreaterThanOrEqual(30);
      expect(med[w]).toBeLessThanOrEqual(60);
    }
    expect(med[1440]).toBeGreaterThanOrEqual(35);
    expect(med[1440]).toBeLessThanOrEqual(48);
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
    const offKey: string[] = []; let atK4 = 0; let wideOff = 0;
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
          if (seenAt(c, keyFar, shipped)) { if (onK4) atK4 += 1; else offKey.push(`${mode} ${w} V ${(T / 3).toFixed(2)}`); }
          if (!onK4 && seenAt(c, keyFar, wide)) wideOff += 1;
        }
      }
    }
    expect(offKey).toEqual([]);
    expect(atK4).toBeGreaterThan(50);
    expect(wideOff).toBeGreaterThan(0);
  });
});
