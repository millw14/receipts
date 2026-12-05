/**
 * src/stage/kit/horizon.foothill.test.ts — the K4 foothill (ERRATA 2026-12-05 10:40, "K4 middle
 * band"). Owner `kitA`.
 *
 * "The haze skirt becomes 2 – 3 stepped flat paper tones from the groundFar family (no gradient
 * fog), and a lower hatched paper foothill fills the pale band between the skirt and the chart's
 * top rail at 1440, 1920 and 1366; the crest rule above still holds."
 *
 * The skirt's rows are in horizon.spur.test.ts. Here: the hill's solid, its paper and ink, its
 * place in K4's frame through the SHIPPED rig (parked, at the parallax extremes, through the 4b
 * hold), and that it draws for K4's camera and no other. Every row has a positive control. The
 * rendered frames are graded in $SCR/out/kitA8 (d2/, ab/).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FOOTHILL, RIDGE_SEED, SPUR, SPUR_EYE, createFoothill, foothillColors, foothillCrest, foothillDrawsFor, foothillGeometry,
  normaliseRidge, spurEdge,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import { OUTLINE_HEX } from '../materials/EdgeLines';
import { HOLE_CELLS, KEYS, holeCellsPerWidth } from '../camera/keys';
import { createCameraRig } from '../camera/rig';
import { createLadder } from '../timeline/ladder';
import { POLE_X, TARGET_Y, Z0, Z1 } from './finishTapes';
import type { Mats, Mode } from '../types';

const unit = normaliseRidge(RIDGE_SEED);
const GROUND_HALF = 300;
const DESKTOP: Array<[number, number]> = [[1440, 900], [1920, 1080], [1366, 768], [1280, 800]];
const MOBILE: Array<[number, number]> = [[390, 844], [360, 640], [768, 1024], [1024, 768], [1133, 744], [1200, 700]];

const lab = (c: THREE.Color): [number, number, number] => {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = (0.4124 * c.r + 0.3576 * c.g + 0.1805 * c.b) / 0.95047;
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const z = (0.0193 * c.r + 0.1192 * c.g + 0.9505 * c.b) / 1.08883;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};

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
/** §3.3's parallax at K4 (× 0.4): a pivot orbit about the look point. */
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

// ---- the hill as polylines ------------------------------------------------------------------
const crest = foothillCrest(unit);
const at = (r: number, a: number, y: number) => new THREE.Vector3(FOOTHILL.cx + r * Math.cos(a), y, FOOTHILL.cz + r * Math.sin(a));
/** The front foot (radius `R`, y 0 where it leaves the plain) and the crest, as world polylines. */
function hillLines(R: number = FOOTHILL.R): { foot: THREE.Vector3[]; top: THREE.Vector3[] } {
  const foot: THREE.Vector3[] = [];
  for (let d = FOOTHILL.az0; d <= FOOTHILL.az1 + 1e-9; d += 0.25) foot.push(at(R, (d * Math.PI) / 180, 0));
  return { foot, top: crest.az.map((a, j) => at(R + FOOTHILL.run, a, crest.y[j])) };
}
const toScreen = (c: THREE.PerspectiveCamera, w: number, h: number, pts: THREE.Vector3[]) => pts.map((p) => {
  const v = p.clone().project(c); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
}).sort((a, b) => a[0] - b[0]);
const yAt = (pts: number[][], x: number): number | null => {
  for (let i = 0; i + 1 < pts.length; i += 1) {
    if (x >= pts[i][0] && x <= pts[i + 1][0]) return pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * (x - pts[i][0])) / (pts[i + 1][0] - pts[i][0]);
  }
  return null;
};
/** The plain's far edge, the chart's target ribbon (the higher of the two, z 33.5 – 80) and the spur's crest. */
function frameLines(c: THREE.PerspectiveCamera, w: number, h: number) {
  const edge: THREE.Vector3[] = []; for (let z = -150; z <= GROUND_HALF; z += 2) edge.push(new THREE.Vector3(GROUND_HALF, 0, z));
  const ribbon: number[][] = [];
  for (let z = Z0; z <= Z1 + 1e-9; z += 0.5) {
    const [a] = toScreen(c, w, h, [new THREE.Vector3(POLE_X, TARGET_Y, z)]);
    const [b] = toScreen(c, w, h, [new THREE.Vector3(-POLE_X, TARGET_Y, z)]);
    ribbon.push(a[1] < b[1] ? a : b);
  }
  ribbon.sort((p, q) => p[0] - q[0]);
  const s = spurEdge(unit);
  const spur = s.theta.map((t, j) => new THREE.Vector3(SPUR.R * Math.sin(t), s.y[j], SPUR.R * Math.cos(t)));
  return { edge: toScreen(c, w, h, edge), ribbon, spur: toScreen(c, w, h, spur) };
}
interface Fit { hillUnderSpur: number; footOverRibbon: number; coverMedian: number; coverMin: number; spans: boolean }
/** Across K4's hole, 2 CSS px apart: how the hill sits between the spur, the plain's edge and the ribbon. */
function fitIn(c: THREE.PerspectiveCamera, w: number, h: number, R: number = FOOTHILL.R): Fit {
  const H = holeOf(w, h);
  const L = hillLines(R); const foot = toScreen(c, w, h, L.foot); const top = toScreen(c, w, h, L.top);
  const F = frameLines(c, w, h);
  let hillUnderSpur = Infinity; let footOverRibbon = Infinity; const cover: number[] = []; let spans = true;
  for (let x = Math.ceil(H.x); x <= H.x + H.w; x += 2) {
    const t = yAt(top, x); const f = yAt(foot, x); const sp = yAt(F.spur, x); const e = yAt(F.edge, x); const r = yAt(F.ribbon, x);
    if (t === null || f === null) { spans = false; continue; }
    if (sp !== null) hillUnderSpur = Math.min(hillUnderSpur, t - sp);
    if (r !== null && e !== null) {
      footOverRibbon = Math.min(footOverRibbon, r - f);
      cover.push(Math.max(0, Math.min(f, r) - Math.max(t, e)) / (r - e));
    }
  }
  cover.sort((a, b) => a - b);
  return { hillUnderSpur, footOverRibbon, coverMedian: cover[cover.length >> 1], coverMin: cover[0], spans };
}

describe('horizon: the K4 foothill (ERRATA 2026-12-05 10:40)', () => {
  const { paper, shade, ink } = foothillColors();
  const geo = foothillGeometry(unit, paper);
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const idx = geo.getIndex()!;
  const segs = FOOTHILL.n - 1;

  it('is a solid hill on the plain: a ring segment about K4\'s ground point, its crest the series, both ends down to its feet', () => {
    expect(FOOTHILL.cx).toBe(KEYS.K4.pos[0]);
    expect(FOOTHILL.cz).toBe(KEYS.K4.pos[2]);
    expect(crest.az).toHaveLength(FOOTHILL.n);
    expect(crest.y[0]).toBeCloseTo(FOOTHILL.footY, 12);
    expect(crest.y[FOOTHILL.n - 1]).toBeCloseTo(FOOTHILL.footY, 12);
    // Away from the tapered ends the crest IS the series, close j reading series close shift + j, on [lo, hi].
    for (let j = 0; j < FOOTHILL.n; j += 1) {
      const deg = FOOTHILL.az0 + (j * (FOOTHILL.az1 - FOOTHILL.az0)) / (FOOTHILL.n - 1);
      expect(crest.y[j]).toBeLessThanOrEqual(FOOTHILL.hi + 1e-9);
      if (deg - FOOTHILL.az0 >= FOOTHILL.taper && FOOTHILL.az1 - deg >= FOOTHILL.taper) {
        expect(crest.y[j]).toBeCloseTo(FOOTHILL.lo + (FOOTHILL.hi - FOOTHILL.lo) * unit[(FOOTHILL.shift + j) % unit.length], 12);
      }
    }
    // Every vertex stands on the 600 m plain, between its feet and its crest band.
    for (let i = 0; i < pos.count; i += 1) {
      expect(Math.abs(pos.getX(i))).toBeLessThan(GROUND_HALF);
      expect(Math.abs(pos.getZ(i))).toBeLessThan(GROUND_HALF);
      expect(pos.getY(i)).toBeGreaterThanOrEqual(FOOTHILL.footY - 1e-4);
      expect(pos.getY(i)).toBeLessThanOrEqual(FOOTHILL.hi + FOOTHILL.lift + 1e-4);
    }
  });

  it('faces K4: the front slope (paper, crest ink) toward the arc\'s centre and up, the back slope away and up', () => {
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
    const centre = new THREE.Vector3(FOOTHILL.cx, 0, FOOTHILL.cz);
    // Per segment the mesh writes front paper, crest ink, back shade: 3 quads, 6 triangles, in order.
    let front = 0; let back = 0;
    for (let q = 0; q < segs * 3; q += 1) {
      for (const t of [0, 1]) {
        const k = (q * 2 + t) * 3;
        a.fromBufferAttribute(pos, idx.getX(k)); b.fromBufferAttribute(pos, idx.getX(k + 1)); c.fromBufferAttribute(pos, idx.getX(k + 2));
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        if (n.lengthSq() < 1e-10) continue;   // the tapered ends' flat triangles
        const out = a.clone().sub(centre).setY(0);
        // Every face is seen from above (none is upside down), the tapered ends included ...
        expect(n.y).toBeGreaterThan(0);
        // ... and between the tapers the front slope faces the centre, the back slope away from it.
        const j = Math.floor(q / 3);
        const deg = (i: number) => FOOTHILL.az0 + (i * (FOOTHILL.az1 - FOOTHILL.az0)) / (FOOTHILL.n - 1);
        if (deg(j) - FOOTHILL.az0 < FOOTHILL.taper || FOOTHILL.az1 - deg(j + 1) < FOOTHILL.taper) continue;
        if (q % 3 === 2) { expect(n.dot(out)).toBeGreaterThan(0); back += 1; } else { expect(n.dot(out)).toBeLessThan(0); front += 1; }
      }
    }
    expect(front).toBe(4 * (segs - 4));   // 14 inner segments × (paper + ink) × 2 triangles
    expect(back).toBe(2 * (segs - 4));
  });

  it('is paper and ink: three flat colours, the paper over the plain\'s groundFar, the ink the world\'s outline seen through the same air', () => {
    const gf = new THREE.Color(SKY.groundFar);
    const L = { paper: lab(paper)[0], shade: lab(shade)[0], ink: lab(ink)[0], gf: lab(gf)[0] };
    expect(L.paper).toBeGreaterThan(L.gf);
    expect(L.paper - L.gf).toBeLessThan(8);         // paper laid into the plain's air, not a white card
    expect(L.shade).toBeLessThan(L.paper);
    expect(L.paper - L.ink).toBeGreaterThanOrEqual(20);   // the hatching reads
    expect(ink.equals(new THREE.Color(OUTLINE_HEX).lerp(gf, 0.55))).toBe(true);
    const found = new Set<string>();
    for (let i = 0; i < col.count; i += 1) {
      const c = new THREE.Color(col.getX(i) * paper.r, col.getY(i) * paper.g, col.getZ(i) * paper.b);
      const k = [paper, shade, ink].findIndex((p) => Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) < 1e-5);
      expect(k).toBeGreaterThanOrEqual(0);
      found.add(['paper', 'shade', 'ink'][k]);
    }
    expect([...found].sort()).toEqual(['ink', 'paper', 'shade']);
  });

  it('hatches its front slope: "/" strokes hung from the crest line, on the slope, thinning down it', () => {
    const strokes = geo.userData.strokes as number;
    const span = ((FOOTHILL.az1 - FOOTHILL.az0) * Math.PI) / 180 * (FOOTHILL.R + FOOTHILL.run * 0.6);
    expect(strokes).toBeGreaterThan(0.8 * (span / FOOTHILL.pitch));
    // Each stroke: 5 pairs of vertices (top → bottom), ink, its tops under the crest at its azimuth.
    const first = segs * 3 * 4;   // the slopes' vertices come first, 4 per quad
    expect(pos.count).toBe(first + strokes * 10);
    const azOf = (i: number) => Math.atan2(pos.getZ(i) - FOOTHILL.cz, pos.getX(i) - FOOTHILL.cx);
    const crestAt = (a: number) => {
      const j = Math.min(FOOTHILL.n - 2, Math.max(0, Math.floor(((a - crest.az[0]) / (crest.az[FOOTHILL.n - 1] - crest.az[0])) * (FOOTHILL.n - 1))));
      const s = (a - crest.az[j]) / (crest.az[j + 1] - crest.az[j]);
      return crest.y[j] + s * (crest.y[j + 1] - crest.y[j]);
    };
    for (let k = 0; k < strokes; k += 1) {
      const v0 = first + k * 10;
      const yTop = (pos.getY(v0) + pos.getY(v0 + 1)) / 2;
      const yBot = (pos.getY(v0 + 8) + pos.getY(v0 + 9)) / 2;
      expect(yTop).toBeLessThan(crestAt(azOf(v0)) + FOOTHILL.lift);
      expect(yBot).toBeLessThan(yTop);
      // "/": the bottom stands at a smaller azimuth (screen-left in K4) than the top.
      expect(azOf(v0 + 8) + azOf(v0 + 9)).toBeLessThan(azOf(v0) + azOf(v0 + 1));
      // Thinning: the top pair is w0 apart, the bottom pair w1.
      const w = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i).distanceTo(new THREE.Vector3().fromBufferAttribute(pos, i + 1));
      expect(w(v0)).toBeCloseTo(FOOTHILL.w0, 4);
      expect(w(v0 + 8)).toBeCloseTo(FOOTHILL.w1, 4);
    }
  });

  it('fills K4\'s pale band at 1440, 1920, 1366 and 1280, under the spur and over the ribbon, parked, at every parallax extreme and through the 4b hold (POSITIVE CONTROL: the first cut\'s R 315)', () => {
    const report: string[] = [];
    for (const [w, h] of DESKTOP) {
      const base = k4(w, h);
      const cams = [base];
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) cams.push(orbit(base, a * SPUR_EYE.yaw, b * SPUR_EYE.pitch));
      const rig = rigAt('desktop', w, h);
      for (let V = 9.4; V <= 10.8 + 1e-9; V += 0.2) { rig.setTime(V * 3, 'desktop'); rig.camera.updateMatrixWorld(true); cams.push(rig.camera.clone()); }
      for (const c of cams) {
        const f = fitIn(c, w, h);
        expect(f.spans).toBe(true);                       // the hill runs the whole hole width
        expect(f.hillUnderSpur).toBeGreaterThanOrEqual(20); // "lower": every point of its crest under the spur's
        expect(f.footOverRibbon).toBeGreaterThanOrEqual(10); // a strip of plain stays over the chart's top rail
        expect(f.coverMedian).toBeGreaterThanOrEqual(0.6);  // it fills the band
        expect(f.coverMin).toBeGreaterThanOrEqual(0.5);
      }
      const rest = fitIn(base, w, h);
      report.push(`${w}: under spur ${rest.hillUnderSpur.toFixed(1)} px, over ribbon ${rest.footOverRibbon.toFixed(1)} px, cover ${rest.coverMedian.toFixed(2)} (min ${rest.coverMin.toFixed(2)})`);
      // CONTROL: the first cut's foot (R 315) sat 2.4 – 3.3 px over the ribbon at rest.
      expect(fitIn(base, w, h, 315).footOverRibbon).toBeLessThan(10);
    }
    expect(report).toHaveLength(4);
  });

  it('draws for K4\'s camera and no other, at every T of both ladders (POSITIVE CONTROL: ungated it is on screen at M4 and the M6 tablets)', () => {
    const stub = { make: () => new THREE.ShaderMaterial() } as unknown as Mats;
    const hill = createFoothill(stub);
    const g2 = hill.mesh.geometry;
    const n = g2.getIndex()!.count;
    const fire = (c: THREE.Camera) => {
      hill.mesh.onBeforeRender({} as THREE.WebGLRenderer, {} as THREE.Scene, c, g2, hill.mesh.material as THREE.Material, {} as THREE.Group);
      // three's renderBufferDirect draws (and counts a call for) end − start index entries when >= 0.
      const r = g2.drawRange; const end = Math.min(r.start + r.count, n);
      return end - Math.max(r.start, 0) >= 0 ? end - Math.max(r.start, 0) : -1;
    };
    const k4pos = new THREE.Vector3(...KEYS.K4.pos);
    // Ungated sample points: the feet and the crest at every 1°.
    const S: THREE.Vector3[] = [];
    for (let d = FOOTHILL.az0; d <= FOOTHILL.az1; d += 1) {
      const a = (d * Math.PI) / 180; const j = Math.min(FOOTHILL.n - 2, Math.floor((d - FOOTHILL.az0) / ((FOOTHILL.az1 - FOOTHILL.az0) / (FOOTHILL.n - 1))));
      for (const [r, y] of [[FOOTHILL.R, 0], [FOOTHILL.R + FOOTHILL.run, crest.y[j]], [FOOTHILL.R + FOOTHILL.run + FOOTHILL.back, 0]] as Array<[number, number]>) S.push(at(r, a, y));
    }
    let atK4 = 0; const wrong: string[] = []; const ungated = new Set<string>();
    for (const [mode, boards] of [['desktop', DESKTOP.slice(0, 3)], ['mobile', MOBILE]] as Array<[Mode, Array<[number, number]>]>) {
      for (const [w, h] of boards) {
        const rig = rigAt(mode, w, h);
        const Tmax = createLadder(mode).totalV * 3;
        for (let T = 0; T <= Tmax + 1e-9; T += 0.1) {
          rig.setTime(T, mode);
          const c = rig.camera; c.updateMatrixWorld(true);
          const onK4 = c.position.distanceTo(k4pos) < 10;
          const drawn = fire(c);
          if (onK4) { atK4 += 1; if (drawn !== n) wrong.push(`${mode} ${w} T ${T.toFixed(1)} K4 not drawn`); }
          else {
            if (drawn >= 0) wrong.push(`${mode} ${w} T ${T.toFixed(1)} drawn off K4`);
            const seen = S.some((p) => { const v = p.clone().project(c); return v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1; });
            if (seen) ungated.add(`${mode} ${w}x${h}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(atK4).toBeGreaterThan(50);
    // CONTROL: without the gate it would be on screen off K4 — at M4 and on the M6 tablets.
    expect([...ungated]).toEqual(expect.arrayContaining(['mobile 360x640', 'mobile 1024x768', 'mobile 1133x744', 'mobile 1200x700']));
    // foothillDrawsFor is the gate's own law: 30 m about K4's eye.
    expect(foothillDrawsFor(k4pos.clone().add(new THREE.Vector3(0, 29.9, 0)))).toBe(true);
    expect(foothillDrawsFor(k4pos.clone().add(new THREE.Vector3(30.1, 0, 0)))).toBe(false);
    hill.dispose();
  });
});
