/**
 * src/stage/kit/horizon.foothill.test.ts — the K4 foothill (ERRATA 2026-12-05 10:40, "K4 middle
 * band"). Owner `kitA`.
 *
 * "The haze skirt becomes 2 – 3 stepped flat paper tones from the groundFar family (no gradient
 * fog), and a lower hatched paper foothill fills the pale band between the skirt and the chart's
 * top rail at 1440, 1920 and 1366; the crest rule above still holds."
 *
 * The skirt's rows are in horizon.spur.test.ts. Here: the hill's solid, its paper and ink, its
 * hachure rows, its place in K4's frame through the SHIPPED rig (parked, at the parallax extremes,
 * through the 4b hold) — under the spur, over the rail, the plain under its foot and the strip
 * under the skirt — and that it draws for K4's camera and no other. Every row has a positive
 * control; the frame rows' control is the first cut (954910b: a polar hill, foot R 332, crest the
 * series on 6.5 – 11 m at R 356), whose foot left 29 – 40 px of plain over the rail and whose crest
 * left a 23 – 27 px strip under the skirt (the r8 verifier's column scans). Rendered frames:
 * $SCR/out/kitA8p.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FOOTHILL, RIDGE_SEED, SPUR, SPUR_EYE, createFoothill, foothillColors, foothillCrest, foothillDrawsFor, foothillGeometry, hachureRows,
  foothillPoint, normaliseRidge, pchip, spurBands, spurColor, spurEdge,
} from './horizon';
import { SKY } from '../materials/SkyDome';
import { HOLE_CELLS, KEYS, holeCellsPerWidth } from '../camera/keys';
import { createCameraRig } from '../camera/rig';
import { createLadder } from '../timeline/ladder';
import { POLE_X, TARGET_Y, Z0, Z1 } from './finishTapes';
import type { Mats, Mode } from '../types';

const unit = normaliseRidge(RIDGE_SEED);
const GROUND_HALF = 300;
const DESKTOP: Array<[number, number]> = [[1440, 900], [1920, 1080], [1366, 768], [1280, 800]];
const MOBILE: Array<[number, number]> = [[390, 844], [360, 640], [768, 1024], [1024, 768], [1133, 744], [1200, 700]];
const D2R = Math.PI / 180;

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
/** K4 parked, at its eight parallax extremes, and through the 4b hold (V 9.4 – 10.8). */
function k4Cams(w: number, h: number): Array<{ tag: string; c: THREE.PerspectiveCamera }> {
  const base = k4(w, h);
  const out = [{ tag: 'rest', c: base }];
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) out.push({ tag: `p${a},${b}`, c: orbit(base, a * SPUR_EYE.yaw, b * SPUR_EYE.pitch) });
  const rig = rigAt('desktop', w, h);
  for (let V = 9.4; V <= 10.8 + 1e-9; V += 0.2) { rig.setTime(V * 3, 'desktop'); rig.camera.updateMatrixWorld(true); out.push({ tag: `V${V.toFixed(1)}`, c: rig.camera.clone() }); }
  return out;
}
function holeOf(w: number, h: number) {
  const c = HOLE_CELLS.textL; const cell = w / holeCellsPerWidth(w);
  return { x: c.left * cell, y: (c.top ?? 0) * cell, w: w - (c.left + c.right) * cell, h: h - ((c.top ?? 0) + (c.bottom ?? 0)) * cell };
}

// ---- screen polylines -----------------------------------------------------------------------
const toScreen = (c: THREE.PerspectiveCamera, w: number, h: number, pts: THREE.Vector3[]) => pts.map((p) => {
  const v = p.clone().project(c); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
}).sort((a, b) => a[0] - b[0]);
const yAt = (pts: number[][], x: number): number | null => {
  for (let i = 0; i + 1 < pts.length; i += 1) {
    if (x >= pts[i][0] && x <= pts[i + 1][0]) return pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * (x - pts[i][0])) / (pts[i + 1][0] - pts[i][0] || 1e-9);
  }
  return null;
};
/** The hill as world polylines: its crest (the mesh's closes) and the line its slope meets the plain on. */
interface HillLines { top: THREE.Vector3[]; foot: THREE.Vector3[] }
function shippedHill(): HillLines {
  const c = foothillCrest();
  const foot: THREE.Vector3[] = [];
  for (let d = FOOTHILL.az0; d <= FOOTHILL.az1 + 1e-9; d += 0.25) foot.push(foothillPoint(FOOTHILL.footX, d * D2R, 0));
  return { top: c.az.map((a, j) => foothillPoint(FOOTHILL.crestX, a, c.y[j])), foot };
}
/** CONTROL: the first cut (954910b), rebuilt from its constants: polar about K4's ground point. */
function firstCutHill(): HillLines {
  const at = (r: number, a: number, y: number) => new THREE.Vector3(FOOTHILL.cx + r * Math.cos(a), y, FOOTHILL.cz + r * Math.sin(a));
  const smooth = (x: number) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };
  const top: THREE.Vector3[] = []; const foot: THREE.Vector3[] = [];
  for (let j = 0; j < 19; j += 1) {
    const deg = -8 + 2 * j;
    const e = smooth((deg + 8) / 4) * smooth((28 - deg) / 4);
    top.push(at(356, deg * D2R, -0.4 + (6.5 + 4.5 * unit[(101 + j) % unit.length] + 0.4) * e));
  }
  for (let d = -8; d <= 28; d += 0.25) foot.push(at(332, d * D2R, 0));
  return { top, foot };
}
/** The plain's far edge, the chart's target ribbon (the higher of the two), the spur's crest and its skirt's first step. */
function frameLines(c: THREE.PerspectiveCamera, w: number, h: number) {
  const edge: THREE.Vector3[] = []; for (let z = -150; z <= GROUND_HALF; z += 2) edge.push(new THREE.Vector3(GROUND_HALF, 0, z));
  const ribbon: number[][] = [];
  for (let z = Z0; z <= Z1 + 1e-9; z += 0.5) {
    const [a] = toScreen(c, w, h, [new THREE.Vector3(POLE_X, TARGET_Y, z)]);
    const [b] = toScreen(c, w, h, [new THREE.Vector3(-POLE_X, TARGET_Y, z)]);
    ribbon.push(a[1] < b[1] ? a : b);
  }
  ribbon.sort((p, q) => p[0] - q[0]);
  const s = spurEdge(unit); const b = spurBands(unit);
  const ring = (ys: number[]) => s.theta.map((t, j) => new THREE.Vector3(SPUR.R * Math.sin(t), ys[j], SPUR.R * Math.cos(t)));
  return { edge: toScreen(c, w, h, edge), ribbon, spur: toScreen(c, w, h, ring(s.y)), step: toScreen(c, w, h, ring(b.tops[0])) };
}
interface Fit {
  spans: boolean;
  /** The hill's crest under the spur's, min over the hole, CSS px. */
  under: number;
  /** The same per column (aligned with `strip` / `az`). */
  unders: number[];
  /** Plain showing between the hill's foot and the rail (0 where the foot is under the rail), max, CSS px. */
  plainUnderFoot: number;
  /** Flat `groundFar` between the skirt's first step and the hill's crest (0 where the crest is over the step), per column. */
  strip: number[];
  /** The azimuth (about the hill's centre, degrees) of each `strip` column. */
  az: number[];
}
/** Across K4's hole, 2 CSS px apart. */
function fitIn(c: THREE.PerspectiveCamera, w: number, h: number, hill: HillLines = shippedHill()): Fit {
  const H = holeOf(w, h);
  const top = toScreen(c, w, h, hill.top); const foot = toScreen(c, w, h, hill.foot);
  const F = frameLines(c, w, h);
  // A column's azimuth about the hill's centre, read off the crest's own projection.
  const azs = hill.top.map((p) => [toScreen(c, w, h, [p])[0][0], Math.atan2(p.z - FOOTHILL.cz, p.x - FOOTHILL.cx) / D2R]).sort((p, q) => p[0] - q[0]);
  let under = Infinity; let plainUnderFoot = -Infinity; let spans = true; const strip: number[] = []; const az: number[] = []; const unders: number[] = [];
  for (let x = Math.ceil(H.x); x <= H.x + H.w; x += 2) {
    const t = yAt(top, x); const f = yAt(foot, x); const sp = yAt(F.spur, x); const st = yAt(F.step, x); const r = yAt(F.ribbon, x);
    if (t === null || f === null || sp === null || st === null) { spans = false; continue; }
    under = Math.min(under, t - sp);
    if (r !== null) plainUnderFoot = Math.max(plainUnderFoot, r - f);
    strip.push(Math.max(0, t - st));
    unders.push(t - sp);
    az.push(yAt(azs, x) ?? NaN);
  }
  return { spans, under, unders, plainUnderFoot: Math.max(0, plainUnderFoot), strip, az };
}
const fracAtMost = (xs: number[], v: number) => xs.filter((s) => s <= v).length / xs.length;

/**
 * ERRATA 2026-12-05 22:45, "K4 foothill pockets": a 6 px margin under the spur's notches. Where the
 * spur's crest falls to its own first step (its two valleys in K4's hole, closes 7 and 13, θ 67.3° /
 * 77.9°, and a third, close 17, θ 85°, just past the hole's left edge that the parallax brings in) the
 * hill's crest may stand within NOTCH_MARGIN_PX of the spur's — no closer — instead of r10's 20 px,
 * which left a pocket of far plain under each notch. NOTCHES are the azimuths (about the hill's
 * centre) where the crest comes within 20 px; POCKETS those where the strip under the skirt still
 * exceeds 6 px at rest or a parallax corner. Both are pinned to what the shipped crest does.
 */
const NOTCH_MARGIN_PX = 6;
const NOTCHES: Array<[number, number]> = [[1.5, 2.0], [4.75, 7.5], [11.5, 15.25]];
const POCKETS: Array<[number, number]> = [[1.5, 2.5], [5.5, 8.0], [11.5, 15.0]];
const inNotch = (deg: number) => NOTCHES.some(([a, b]) => deg >= a && deg <= b);
const inPocket = (deg: number) => POCKETS.some(([a, b]) => deg >= a && deg <= b);
/** CONTROL: r10's crest (e5a70d8), 20 px under the spur at every column. */
const R10_CREST: ReadonlyArray<readonly [number, number]> = [
  [-4, 4.6], [-1, 4.4], [1.75, 4.12], [2.4, 4.95], [3.5, 5.75], [4.75, 5.2], [5.25, 4.1], [5.75, 3.0], [6.25, 2.36],
  [6.75, 3.4], [7.25, 4.35], [7.75, 4.95], [9.6, 5.6], [11.25, 4.95], [11.75, 4.35], [12.25, 3.6],
  [12.75, 2.55], [13.4, 1.32], [14.25, 2.9], [14.75, 4.1], [15.25, 4.75], [15.75, 5.4], [17.2, 6.0],
  [18.25, 5.38], [21, 5.0], [24, 4.8],
];
/** The shipped hill's lines with another crest table (the same closes, taper and feet). */
function crestHill(table: ReadonlyArray<readonly [number, number]>): HillLines {
  const shipped = FOOTHILL.crest;
  (FOOTHILL as { crest: ReadonlyArray<readonly [number, number]> }).crest = table;
  try { return shippedHill(); } finally { (FOOTHILL as { crest: ReadonlyArray<readonly [number, number]> }).crest = shipped; }
}

describe('horizon: the K4 foothill (ERRATA 2026-12-05 10:40)', () => {
  const { paper, shade, hatch, ink } = foothillColors();
  const geo = foothillGeometry(paper);
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  const idx = geo.getIndex()!;
  const crest = foothillCrest();
  const m = crest.az.length;
  const segs = m - 1;
  const slopeVerts = segs * 3 * 4;              // per segment three quads (paper, crest ink, back), 4 vertices each
  const strokes = geo.userData.strokes as number;
  const run = FOOTHILL.crestX - FOOTHILL.footX;

  it('is a solid hill on the plain: closes on rays from K4\'s ground point, its crest the monotone cubic through `crest`, both ends down to the plain', () => {
    expect(FOOTHILL.cx).toBe(KEYS.K4.pos[0]);
    expect(FOOTHILL.cz).toBe(KEYS.K4.pos[2]);
    expect(m).toBe(Math.round((FOOTHILL.az1 - FOOTHILL.az0) / FOOTHILL.step) + 1);
    expect(crest.y[0]).toBeCloseTo(0, 12);
    expect(crest.y[m - 1]).toBeCloseTo(0, 12);
    const lo = Math.min(...FOOTHILL.crest.map((p) => p[1])); const hi = Math.max(...FOOTHILL.crest.map((p) => p[1]));
    for (let j = 0; j < m; j += 1) {
      const deg = FOOTHILL.az0 + j * FOOTHILL.step;
      expect(crest.y[j]).toBeLessThanOrEqual(hi + 1e-9);
      if (deg - FOOTHILL.az0 >= FOOTHILL.taper && FOOTHILL.az1 - deg >= FOOTHILL.taper) {
        expect(crest.y[j]).toBeCloseTo(pchip(FOOTHILL.crest, deg), 12);
        expect(crest.y[j]).toBeGreaterThanOrEqual(lo - 1e-9);    // monotone: no undershoot between control points
      }
    }
    // pchip passes through its points and never overshoots a neighbour (a dip stays a dip).
    for (const [x, y] of FOOTHILL.crest) expect(pchip(FOOTHILL.crest, x)).toBeCloseTo(y, 12);
    for (let i = 0; i + 1 < FOOTHILL.crest.length; i += 1) {
      const [x0, y0] = FOOTHILL.crest[i]; const [x1, y1] = FOOTHILL.crest[i + 1];
      for (let k = 1; k < 10; k += 1) {
        const y = pchip(FOOTHILL.crest, x0 + ((x1 - x0) * k) / 10);
        expect(y).toBeGreaterThanOrEqual(Math.min(y0, y1) - 1e-9);
        expect(y).toBeLessThanOrEqual(Math.max(y0, y1) + 1e-9);
      }
    }
    // Every vertex stands on the 600 m plain, under the crest band; the slope meets the plain on x = footX.
    for (let i = 0; i < pos.count; i += 1) {
      expect(Math.abs(pos.getX(i))).toBeLessThan(GROUND_HALF);
      expect(Math.abs(pos.getZ(i))).toBeLessThan(GROUND_HALF);
      expect(pos.getY(i)).toBeLessThanOrEqual(hi + FOOTHILL.lift + 1e-4);
    }
    for (let j = 0; j < segs; j += 1) {
      const F = new THREE.Vector3().fromBufferAttribute(pos, j * 12);       // the paper quad's first vertex: the front foot
      const I = new THREE.Vector3().fromBufferAttribute(pos, j * 12 + 1);   // and the crest-ink line's foot
      const xAt0 = F.x + ((I.x - F.x) * (0 - F.y)) / (I.y - F.y || 1e-9);
      if (crest.y[j] > 0.5) expect(xAt0).toBeCloseTo(FOOTHILL.footX, 1);
      expect(F.y).toBeLessThanOrEqual(0);                                  // under the plain: no seam
      if (crest.y[j] > 0.5) expect(F.y).toBeLessThan(0);
    }
  });

  it('faces K4: the front slope (paper, crest ink) and every tick toward K4\'s eye and up, the back slope away from it', () => {
    const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
    const eye = new THREE.Vector3(...KEYS.K4.pos);
    let front = 0; let back = 0;
    for (let q = 0; q < segs * 3; q += 1) {
      for (const t of [0, 1]) {
        const k = (q * 2 + t) * 3;
        a.fromBufferAttribute(pos, idx.getX(k)); b.fromBufferAttribute(pos, idx.getX(k + 1)); c.fromBufferAttribute(pos, idx.getX(k + 2));
        const n = b.clone().sub(a).cross(c.clone().sub(a));
        if (n.lengthSq() < 1e-10) continue;
        expect(n.y).toBeGreaterThan(0);
        const j = Math.floor(q / 3);
        if (crest.y[j] < 0.5 || crest.y[j + 1] < 0.5) continue;           // the tapered ends
        const toEye = eye.clone().sub(a);
        if (q % 3 === 2) { expect(n.dot(toEye)).toBeLessThan(0); back += 1; } else { expect(n.dot(toEye)).toBeGreaterThan(0); front += 1; }
      }
    }
    expect(front).toBeGreaterThan(4 * (segs - 30));
    expect(back).toBeGreaterThan(2 * (segs - 30));
    // The ticks face K4 too: every tick triangle after the slopes' 18 indices per segment.
    for (let k = segs * 18; k < idx.count; k += 3) {
      a.fromBufferAttribute(pos, idx.getX(k)); b.fromBufferAttribute(pos, idx.getX(k + 1)); c.fromBufferAttribute(pos, idx.getX(k + 2));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      expect(n.y).toBeGreaterThan(0);
      expect(n.dot(eye.clone().sub(a))).toBeGreaterThan(0);
    }
  });

  it('is the skirt\'s paper, not white: darker than the plain, lighter than the spur, inked in the world\'s violet at low strength', () => {
    const gf = new THREE.Color(SKY.groundFar);
    const L = { paper: lab(paper)[0], shade: lab(shade)[0], hatch: lab(hatch)[0], ink: lab(ink)[0], gf: lab(gf)[0], spur: lab(spurColor())[0] };
    // The air-and-distance order the skirt prints: the plain (groundFar), then the hill, then the ridge.
    expect(L.paper).toBeLessThan(L.gf - 3);
    expect(L.paper).toBeGreaterThan(L.spur + 3);
    expect(L.shade).toBeLessThan(L.paper);
    // The pen: hachures a quiet step under the paper, the crest line a firmer one; both on the violet axis (b* < paper's).
    expect(L.paper - L.hatch).toBeGreaterThanOrEqual(8);
    expect(L.paper - L.hatch).toBeLessThanOrEqual(16);
    expect(L.hatch - L.ink).toBeGreaterThanOrEqual(6);
    expect(lab(hatch)[2]).toBeLessThan(lab(paper)[2] - 3);
    expect(ink.equals(paper.clone().lerp(new THREE.Color('#3E2F8F'), 0.5))).toBe(true);
    const found = new Set<string>();
    for (let i = 0; i < col.count; i += 1) {
      const c = new THREE.Color(col.getX(i) * paper.r, col.getY(i) * paper.g, col.getZ(i) * paper.b);
      const k = [paper, shade, hatch, ink].findIndex((p) => Math.abs(p.r - c.r) + Math.abs(p.g - c.g) + Math.abs(p.b - c.b) < 1e-5);
      expect(k).toBeGreaterThanOrEqual(0);
      found.add(['paper', 'shade', 'hatch', 'ink'][k]);
      if (i >= slopeVerts) expect(k).toBe(2);                   // every tick is hachure ink
    }
    expect([...found].sort()).toEqual(['hatch', 'ink', 'paper', 'shade']);
  });

  it('spreads a close\'s rows down the whole fall line: the first and the last always, the rest evenly between', () => {
    const c = FOOTHILL.rows.count;
    expect(hachureRows(1, c)).toEqual([0]);
    expect(hachureRows(3, 6)).toEqual([0, 3, 5]);
    expect(hachureRows(4, 6)).toEqual([0, 2, 3, 5]);
    expect(hachureRows(6, 6)).toEqual([0, 1, 2, 3, 4, 5]);
    for (let n = 2; n <= c; n += 1) {
      const r = hachureRows(n, c);
      expect(r.length).toBe(n);
      expect(new Set(r).size).toBe(n);
      expect(r[0]).toBe(0);
      expect(r[n - 1]).toBe(c - 1);
    }
    expect(FOOTHILL.rows.min).toBeGreaterThanOrEqual(3);
  });

  it('hatches its slope in rows: ticks on the slope, heads on contour rows, fanning with the slope, varied, gathered under the humps and down to the foot', () => {
    expect(pos.count).toBe(slopeVerts + strokes * 10);
    const R = FOOTHILL.rows;
    const tOf = (i: number) => (FOOTHILL.crestX - pos.getX(i)) / run;          // 0 crest → 1 foot
    const azOf = (i: number) => Math.atan2(pos.getZ(i) - FOOTHILL.cz, pos.getX(i) - FOOTHILL.cx) / D2R;
    const crestAt = (deg: number) => {
      const f = (deg - FOOTHILL.az0) / FOOTHILL.step; const j = Math.min(m - 2, Math.max(0, Math.floor(f)));
      return crest.y[j] + (f - j) * (crest.y[j + 1] - crest.y[j]);
    };
    const climb = (deg: number) => {
      const s = FOOTHILL.step;
      return (crestAt(Math.min(FOOTHILL.az1, deg + s)) - crestAt(Math.max(FOOTHILL.az0, deg - s))) / (2 * s);
    };
    const tMin = (FOOTHILL.inkRun + 0.6) / run;
    const heads: number[] = []; const lens: number[] = []; let deepest = 0;
    const perDeg = new Map<number, number>(); const inkDeg = new Map<number, number>();
    const ticks: Array<{ az: number; tHead: number; tTail: number; row: number; lean: number }> = [];
    for (let k = 0; k < strokes; k += 1) {
      const v0 = slopeVerts + k * 10;
      const tHead = (tOf(v0) + tOf(v0 + 1)) / 2; const tTail = (tOf(v0 + 8) + tOf(v0 + 9)) / 2;
      heads.push(tHead); lens.push(tTail - tHead); deepest = Math.max(deepest, tTail);
      // On the slope (lifted along its normal) and under the crest's ink line.
      for (let q = 0; q < 10; q += 1) {
        const i = v0 + q; const t = tOf(i);
        const ySlope = crestAt(azOf(i)) * (1 - t);
        expect(Math.abs(pos.getY(i) - ySlope)).toBeLessThan(FOOTHILL.lift + 0.02);
        expect(t).toBeGreaterThanOrEqual(tMin - R.jitter);
      }
      expect(tTail).toBeGreaterThan(tHead);
      // It leans with the slope: degrees of azimuth over the whole fall line (+ = "/", the tail at a
      // smaller azimuth, screen-left in K4) = the pen's slant × 0.6 – 1.4 + fan × the crest's climb.
      const azHead = (azOf(v0) + azOf(v0 + 1)) / 2; const azTail = (azOf(v0 + 8) + azOf(v0 + 9)) / 2;
      const lean = (azHead - azTail) / (tTail - tHead);
      const fan = Math.max(-FOOTHILL.fanMax, Math.min(FOOTHILL.fanMax, FOOTHILL.fan * climb(azHead)));
      expect(lean).toBeGreaterThan(0.6 * FOOTHILL.slant + fan - 0.03);
      expect(lean).toBeLessThan(1.4 * FOOTHILL.slant + fan + 0.03);
      // A tapered tick: the head pair wider than the tail pair.
      const w = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i).distanceTo(new THREE.Vector3().fromBufferAttribute(pos, i + 1));
      expect(w(v0 + 8)).toBeLessThan(w(v0));
      const bin = Math.floor(azOf(v0));
      perDeg.set(bin, (perDeg.get(bin) ?? 0) + 1);
      inkDeg.set(bin, (inkDeg.get(bin) ?? 0) + (tTail - tHead));
      ticks.push({ az: azHead, tHead, tTail, row: Math.round((tHead - tMin) / R.step), lean });
    }
    // ... fanning: "/" up a hump's left flank, "\" down its right flank, converging into each dip
    // (the dip at 13.5°: "\" on the half-degree before, "/" on the half-degree after; the first dip,
    // at 6.25°, is filled to within 0.25 m of its humps since the 6 px notch margin, ERRATA 22:45,
    // so its ticks lean with the pen there) ...
    const meanLean = (set: typeof ticks, a: number, b: number) => {
      const l = set.filter((t) => t.az >= a && t.az < b).map((t) => t.lean);
      return l.reduce((s, v) => s + v, 0) / l.length;
    };
    for (const dip of [13.5]) {
      expect(meanLean(ticks, dip - 0.75, dip - 0.1)).toBeLessThan(-0.2);
      expect(meanLean(ticks, dip + 0.1, dip + 0.75)).toBeGreaterThan(0.5);
    }
    // (14 % of the ticks lean "\" since the 6 px notch margin filled the first dip; 15 %+ before)
    expect(ticks.filter((t) => t.lean < 0).length / ticks.length).toBeGreaterThan(0.1);
    // POSITIVE CONTROL: the same ticks with the fan taken out (the r8 pen: one "/" for every tick)
    // lean "/" into each dip from the left too, and the check fails there.
    const unfanned = ticks.map((t) => ({ ...t, lean: t.lean - Math.max(-FOOTHILL.fanMax, Math.min(FOOTHILL.fanMax, FOOTHILL.fan * climb(t.az))) }));
    for (const dip of [13.5]) expect(meanLean(unfanned, dip - 0.75, dip - 0.1)).toBeGreaterThan(0);
    expect(unfanned.every((t) => t.lean > 0)).toBe(true);
    // ... and every half-degree of the hole (2° – 18°) hatched from under the crest to the foot, the
    // dips included: >= 3 rows, the deepest tick past 0.9 of the fall line (r8 verifier: the dips at
    // 1440 stopped 61 – 113 px over the rail, rows only under their crests) ...
    const reachIn = (set: typeof ticks, a: number) => {
      const bin = set.filter((t) => t.az >= a && t.az < a + 0.5);
      return { rows: new Set(bin.map((t) => t.row)).size, deepest: Math.max(0, ...bin.map((t) => t.tTail)) };
    };
    let worst = 1; let fewest: number = R.count;
    for (let a = 2; a < 18; a += 0.5) {
      const r = reachIn(ticks, a);
      worst = Math.min(worst, r.deepest); fewest = Math.min(fewest, r.rows);
      expect(r.rows).toBeGreaterThanOrEqual(3);
      expect(r.deepest).toBeGreaterThan(0.9);
    }
    console.log(`per half-degree of the hole: deepest tick >= ${worst.toFixed(3)} of the fall line, >= ${fewest} rows`);
    // POSITIVE CONTROL: the same check on the hill without its foot row under the dip at 13.4°
    // (what the r8 rows drew: a dip hatched only under its crest) fails there.
    const bare = ticks.filter((t) => !(t.row === R.count - 1 && t.az >= 13 && t.az < 14));
    expect(reachIn(bare, 13).deepest).toBeLessThan(0.9);
    // Every head sits on one of the rows (± jitter / 2): contour rows, not a scatter ...
    for (const t of heads) {
      const k = Math.round((t - tMin) / R.step);
      expect(Math.abs(t - (tMin + k * R.step))).toBeLessThanOrEqual(R.jitter / 2 + 0.002);   // + the lift's run
    }
    // ... with varied starts and lengths (not one comb hung from the crest) ...
    expect(new Set(heads.map((t) => Math.round((t - tMin) / R.step))).size).toBe(R.count);
    const sorted = [...lens].sort((a, b) => a - b);
    expect(sorted[sorted.length - 1] / sorted[0]).toBeGreaterThan(1.5);
    // ... reaching the foot under the humps ...
    expect(deepest).toBeGreaterThan(0.9);
    // ... and gathered under the humps: per degree, the hump at 9.6° carries > 1.3× the ticks and
    // the ink of the dip at 13.5°, and between the two end rows (which every close keeps, so the dip
    // reads down to its foot) > 1.8× the ticks: the dip's middle is hatched sparsely. (r10's dip
    // stood 1.32 m high and took 1.5× / 1.5× / 3×; the 6 px notch margin, ERRATA 2026-12-05 22:45,
    // raises it to 3.36 m, so its slope takes more rows: 35 / 25 ticks, 3.72 / 2.61 ink, 22 / 11.)
    const humpDeg = 9; const dipDeg = 13;
    expect(crestAt(humpDeg + 0.5)).toBeGreaterThan(crestAt(dipDeg + 0.5) + 2);
    const middle = (deg: number) => ticks.filter((t) => Math.floor(t.az) === deg && t.row > 0 && t.row < R.count - 1).length;
    console.log(`ticks per degree: hump ${perDeg.get(humpDeg)} dip ${perDeg.get(dipDeg)} (middle rows ${middle(humpDeg)} / ${middle(dipDeg)}); fall line inked: hump ${inkDeg.get(humpDeg)?.toFixed(2)} dip ${inkDeg.get(dipDeg)?.toFixed(2)}`);
    expect(perDeg.get(humpDeg) ?? 0).toBeGreaterThan(1.3 * (perDeg.get(dipDeg) ?? 0));
    expect(inkDeg.get(humpDeg) ?? 0).toBeGreaterThan(1.3 * (inkDeg.get(dipDeg) ?? 0));
    expect(middle(humpDeg)).toBeGreaterThan(1.8 * middle(dipDeg));
  });

  it('sits in K4\'s band at 1440, 1920, 1366 and 1280: under the spur by >= 20 px, >= 6 px at its notches, its foot under the rail (<= 8 px of plain at every parallax corner), parked, at every parallax extreme and through the 4b hold (POSITIVE CONTROL: the first cut)', () => {
    const lows: string[] = [];
    for (const [w, h] of DESKTOP) {
      for (const { tag, c } of k4Cams(w, h)) {
        const f = fitIn(c, w, h);
        expect(f.spans, `${w} ${tag}`).toBe(true);                      // the hill runs the whole hole width
        // "lower": every point of its crest under the spur's — by NOTCH_MARGIN_PX at the notches, 20 px elsewhere
        expect(f.under, `${w} ${tag}`).toBeGreaterThanOrEqual(NOTCH_MARGIN_PX);
        f.unders.forEach((u, i) => {
          if (u < 20) lows.push(`${w} ${tag} ${f.az[i].toFixed(2)}`);
          if (!inNotch(f.az[i])) expect(u, `${w} ${tag} az ${f.az[i].toFixed(2)}`).toBeGreaterThanOrEqual(20);
        });
        if (tag === 'rest' || tag.startsWith('p')) expect(f.plainUnderFoot, `${w} ${tag}`).toBeLessThanOrEqual(8);
      }
      // At rest the foot is 5 – 8 px under the rail across the hole, so the chart stands in front of it.
      const rest = fitIn(k4(w, h), w, h);
      expect(rest.plainUnderFoot).toBe(0);
      // CONTROL: the first cut's foot left 29 – 40 px of plain over the rail at rest (the verifier's scans).
      expect(fitIn(k4(w, h), w, h, firstCutHill()).plainUnderFoot).toBeGreaterThan(25);
    }
    const azs = lows.map((l) => +l.split(' ').pop()!);
    if (process.env.FOOTHILL_DBG) console.log(`under < 20 px: az ${Math.min(...azs).toFixed(2)} – ${Math.max(...azs).toFixed(2)}`, [...new Set(azs.map((a) => Math.floor(a * 4) / 4))].join(' '));
    // Positive control: the margin is what binds at the notches (the crest comes within 20 px there).
    expect(lows.length).toBeGreaterThan(0);
  });

  it('closes the strip under the skirt: <= 6 px over >= 89 % of the hole at rest (>= 60 % at the parallax corners), the rest in pockets under the spur\'s notches, where the 6 px margin binds (POSITIVE CONTROL: the first cut and the r10 crest)', () => {
    const report: string[] = [];
    const over: number[] = [];
    for (const [w, h] of DESKTOP) {
      const base = k4(w, h);
      const cams = [base];
      for (const a of [-1, 1]) for (const b of [-1, 1]) cams.push(orbit(base, a * SPUR_EYE.yaw, b * SPUR_EYE.pitch));
      cams.forEach((c, ci) => {
        const f = fitIn(c, w, h);
        expect(fracAtMost(f.strip, 6), `${w} cam ${ci}`).toBeGreaterThanOrEqual(ci === 0 ? 0.89 : 0.6);
        report.push(`${w} cam ${ci}: <= 6 px ${(100 * fracAtMost(f.strip, 6)).toFixed(1)} %, max ${Math.max(...f.strip).toFixed(1)}`);
        f.strip.forEach((s, i) => {
          if (s > 6) over.push(f.az[i]);
          if (s > 6) expect(inPocket(f.az[i]), `${w} cam ${ci} az ${f.az[i].toFixed(2)} strip ${s.toFixed(1)}`).toBe(true);
        });
        expect(Math.max(...f.strip)).toBeLessThanOrEqual(w === 1920 ? 17 : 14);
      });
      // CONTROL: the first cut left a strip under the skirt over most of the hole (23 – 27 px in the verifier's columns).
      const ctl = fitIn(base, w, h, firstCutHill());
      expect(fracAtMost(ctl.strip, 6)).toBeLessThan(0.35);
      // CONTROL: the r10 crest (20 px under the spur everywhere) left 61 – 66 % at rest and pockets of 23 – 33 px.
      const r10 = fitIn(base, w, h, crestHill(R10_CREST));
      expect(fracAtMost(r10.strip, 6)).toBeLessThan(0.7);
      expect(Math.max(...r10.strip)).toBeGreaterThan(20);
      report.push(`${w} CONTROL first cut: <= 6 px ${(100 * fracAtMost(ctl.strip, 6)).toFixed(0)} %; r10 crest ${(100 * fracAtMost(r10.strip, 6)).toFixed(1)} %, max ${Math.max(...r10.strip).toFixed(1)}`);
    }
    if (process.env.FOOTHILL_DBG) console.log('strip > 6 px at az', [...new Set(over.map((a) => Math.floor(a * 4) / 4))].sort((a, b) => a - b).join(' '));
    console.log(report.join('\n'));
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
    // Ungated sample points: the foot, the crest and the back foot at every 1°.
    const S: THREE.Vector3[] = [];
    for (let d = FOOTHILL.az0; d <= FOOTHILL.az1; d += 1) {
      const a = d * D2R; const y = pchip(FOOTHILL.crest, d);
      S.push(foothillPoint(FOOTHILL.footX, a, 0), foothillPoint(FOOTHILL.crestX, a, y), foothillPoint(FOOTHILL.crestX + FOOTHILL.back, a, 0));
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
    // CONTROL: without the gate it would be on screen off K4.
    expect(ungated.size).toBeGreaterThan(0);
    expect(foothillDrawsFor(k4pos.clone().add(new THREE.Vector3(0, 29.9, 0)))).toBe(true);
    expect(foothillDrawsFor(k4pos.clone().add(new THREE.Vector3(30.1, 0, 0)))).toBe(false);
    hill.dispose();
  });
});
