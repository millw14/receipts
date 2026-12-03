/**
 * src/stage/kit/coins.ts — THE BUILDER FEE, MADE LITERAL. Owner `kitC`. DESIGN §1.3, §4.9, P1.
 *
 * ```
 * Count   6, r 1.0 x 0.15
 * Path    roll from (4.8, 1.0, 30) to the Caller's desk along a 2-SEGMENT path
 * When    T 35.8-37.2 (§4.9's P1 line); the Caller lifts her mug to them
 * Budget  ~0.4k tris a coin at 48 sides; 3 instanced draws (rim, face, print) + 1 merged line
 * ```
 *
 * Polished in Wave 1b-b-r (art direction BLOCKER "coins"):
 *
 *   1. A COIN, NOT A FELT DISC. 48 sides (the 20-gon's chords read at K5), the printer body's
 *      CLEAN grain (`GRAIN.clean`) instead of paper grain, a FACE — a printInk ring at 0.82 r
 *      and "5" over "BPS" in the mono face, in printInk — and a RIM drawn in the explicit shade
 *      `#9C9A3A` with 24 milling ticks. THE PRINT IS ITS OWN ALPHA-TESTED DRAW, not mat's
 *      PRINT_DECAL: with an explicit shade the ink-paper law returns `uShade` verbatim, so a
 *      decal vanishes on any face turned from the sun — every face on the first leg at K5
 *      (shot co2-k5-T362) — and a coin that is blank half the time has no face. The overlay
 *      is oldRoads' imprint pattern: one instanced disc per face, `alphaTest`, still opaque.
 *   2. OUTLINED like every other prop (§1.7): one merged LineSegments2 at the 1.1 px prop
 *      width carries both rim circles and the 24 ticks of all six coins, rewritten in place
 *      on every `setRoll` (the `candles.ts` pattern), so it stays one draw.
 *   3. NEVER INTERPENETRATING. The six coins share the first leg and the corner, spaced
 *      COIN_SPACING_M of path apart at constant speed, which keeps every pair of centres
 *      >= COIN_MIN_GAP_M apart in 3-D even across the corner (the chord across a 65–76° turn
 *      is >= 0.79 of the path distance; 3.1 × 0.79 = 2.45). After the corner each coin takes
 *      ITS OWN straight lane to its own berth, so the second segment of every coin's path is
 *      still one straight leg — DESIGN §1.3's 2-segment path holds coin by coin.
 *   4. OFF THE TAPE AT k = 1. The berths are a short row from z 9.9 to 12.4 (the art pass's
 *      own example) at x −10.5, beside the desk and wholly outside the tape's |x| <= 4. NOT at
 *      the example's x −7.0: from K5 (11.26, 1.40, 41.97) the sight line to the desk passes
 *      (−7.0, 11.35), so a row there stood squarely in front of her desk (shot co1-k5-T372);
 *      at x −10.5 it rests to her right-front, 2.8 m clear of that line. In
 *      the row the coins stand 0.5 m apart, which is closer than (3)'s 2.3 m: the row is the
 *      rest state the art pass asked for, so (3) is graded on the roll and the row is graded
 *      by a stricter test that two discs can never touch (`discClearance`).
 *
 * A coin on edge has its axle HORIZONTAL, square to travel, and turns about it by `s / r` —
 * arc length over radius, which is what makes a rolling coin look rolled rather than slid. A
 * per-coin phase makes the face land UPRIGHT (within ±14°) at rest, so the "5" reads at the
 * B5 hold. `setRoll` is pure in `k`: the same `k` always gives the same six transforms.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, OUTLINE_RENDER_ORDER, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CoinsProp, CreateCoins, Mats } from '../types';

/** DESIGN §1.3: 6 coins, r 1.0 × 0.15. */
export const COIN_COUNT = 6;
export const COIN_R = 1.0;
export const COIN_T = 0.15;
/** 48 sides: at K5 (f 55, ~12 m) a 2 m coin is ~190 px and a 20-gon's chords were visible. */
export const COIN_SEGMENTS = 48;
/** Milling ticks on the rim. */
export const COIN_TICKS = 24;
/** The printed ring on the face, as a fraction of r. */
export const COIN_RING = 0.82;

/** DESIGN §1.3's start, and the corner of its 2-segment path. Metres, world space. */
export const COIN_START: readonly [number, number, number] = [4.8, COIN_R, 30.0];
export const COIN_CORNER: readonly [number, number, number] = [3.2, COIN_R, 14.5];
/** The berths: a short row beside the desk at x −10.5, z 9.9 → 12.4, wholly off the tape. */
export const COIN_ROW_X = -10.5;
export const COIN_ROW_Z: readonly [number, number] = [9.9, 12.4];
/** The tape's print rectangle, which no coin may rest in (art direction BLOCKER, (6)). */
export const TAPE_PRINT_RECT = { halfW: 4, z0: 4, z1: 24.5 } as const;

/** Path spacing between consecutive coins while they roll, metres. See (3) in the header. */
export const COIN_SPACING_M = 3.1;
/** The art pass's clearance between any two rolling coins' centres, metres. */
export const COIN_MIN_GAP_M = 2.3;
/** Each coin brakes to rest over the last metres of its own lane. */
export const COIN_BRAKE_M = 2.0;
/** A coin is dealt in: it grows from nothing at the start over its first metres of roll. */
export const COIN_GROW_M = 1.2;
/** The face's tilt at rest, degrees per coin — upright, never square. */
export const COIN_REST_TILT_DEG: readonly number[] = [-8, 12, -14, 6, -4, 10];

/** DESIGN §4.9: the coins roll over T 35.8–37.2. */
export const COIN_T0 = 35.8;
export const COIN_T1 = 37.2;

/** §1.8's `hiWorld` row: `#E9E64A` with the EXPLICIT shade `#9C9A3A`. */
export const COIN_LIT = '#E9E64A';
export const COIN_SHADE = '#9C9A3A';

type V3 = [number, number, number];
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: readonly number[]): number => Math.hypot(a[0], a[1], a[2]);

/** Coin i's berth. Coin 0 (the first to arrive) rests nearest the mug. */
export function coinSlot(i: number): V3 {
  const z = COIN_ROW_Z[0] + ((COIN_ROW_Z[1] - COIN_ROW_Z[0]) * i) / (COIN_COUNT - 1);
  return [COIN_ROW_X, COIN_R, z];
}

/** Coin i's 2-segment path: start → corner → its own berth. */
export function coinPath(i: number): [V3, V3, V3] {
  return [[...COIN_START] as V3, [...COIN_CORNER] as V3, coinSlot(i)];
}

/** The two leg lengths and the total, for coin i. Pure. */
export function pathLengths(i = 0): { seg: [number, number]; total: number } {
  const [a, b, c] = coinPath(i);
  const seg: [number, number] = [len(sub(b, a)), len(sub(c, b))];
  return { seg, total: seg[0] + seg[1] };
}

/**
 * The roll speed in metres per unit of `k`, and the start stagger in `k`. Every coin starts
 * COIN_SPACING_M of path behind the one before it and must come to rest by k = 1, so the
 * speed is the least that lets the LAST of them finish: `i·spacing + L_i + brake` for the
 * worst i (a braking coin covers its last `brake` metres in the time of `2·brake`).
 */
export function rollSpeed(): { v: number; stagger: number } {
  let v = 0;
  for (let i = 0; i < COIN_COUNT; i += 1) v = Math.max(v, i * COIN_SPACING_M + pathLengths(i).total + COIN_BRAKE_M);
  return { v, stagger: COIN_SPACING_M / v };
}

export interface CoinPose {
  i: number;
  /** Arc length travelled along this coin's own path, metres. */
  s: number;
  /** 0 before the coin is dealt, rising to 1 over COIN_GROW_M. */
  scale: number;
  /** The coin's centre. */
  pos: V3;
  /** The unit travel direction. */
  dir: V3;
  /** The unit axle: horizontal, square to travel; the face with the print points along it. */
  axle: V3;
  /** The roll angle about the axle, radians: phase + s / r. */
  spin: number;
  /** Which of the two segments the coin is on. */
  segment: 0 | 1;
  /** True once the coin is in its last COIN_SPACING_M of lane, i.e. arriving in the row. */
  berthing: boolean;
  /** True once it has stopped. */
  atRest: boolean;
}

/** Coin i's pose at roll k. Pure. */
export function coinPose(i: number, k: number): CoinPose {
  const { v, stagger } = rollSpeed();
  const { seg, total } = pathLengths(i);
  const [a, b, c] = coinPath(i);
  const tau = (clamp01(k) - i * stagger) * v;            // metres at full speed since its start
  const brakeAt = total - COIN_BRAKE_M;
  let s: number;
  if (tau <= 0) s = 0;
  else if (tau <= brakeAt) s = tau;
  else {
    const x = Math.min(tau - brakeAt, 2 * COIN_BRAKE_M);
    s = brakeAt + x - (x * x) / (4 * COIN_BRAKE_M);   // uniform deceleration from v to 0
  }
  const segment: 0 | 1 = s <= seg[0] ? 0 : 1;
  const from = segment === 0 ? a : b;
  const to = segment === 0 ? b : c;
  const L = segment === 0 ? seg[0] : seg[1];
  const t = segment === 0 ? s / seg[0] : (s - seg[0]) / seg[1];
  const dir = sub(to, from).map((d) => d / L) as V3;
  const scale = clamp01(s / COIN_GROW_M);
  // On edge, sitting on the ground: a coin being dealt grows about its contact point.
  const pos: V3 = [from[0] + (to[0] - from[0]) * t, COIN_R * scale, from[2] + (to[2] - from[2]) * t];
  const axle: V3 = [dir[2], 0, -dir[0]];                 // up × dir
  const tilt = (COIN_REST_TILT_DEG[i % COIN_REST_TILT_DEG.length] * Math.PI) / 180;
  const spin = tilt - total / COIN_R + s / COIN_R;       // lands at `tilt` when s = total
  return {
    i, s, scale, pos, dir, axle, spin, segment,
    berthing: s >= total - COIN_SPACING_M,
    atRest: s >= total - 1e-9,
  };
}

/** The 3-D centre distance of two coins. */
export const centreGap = (p: CoinPose, q: CoinPose): number => len(sub(p.pos, q.pos));

/**
 * A SUFFICIENT test that two discs cannot touch, in metres of clearance (> 0 means apart).
 * Disc q's points lie within `r·sin θ + t/2` of its own mid-plane's offset along p's axle,
 * where θ is the angle between the axles; p occupies |d| <= t/2 about its own mid-plane.
 * So the gap is at least |(q − p)·axle_p| − r·sin θ − t. Symmetrised by taking the larger
 * of the two one-sided bounds (either one proves separation).
 */
export function discClearance(p: CoinPose, q: CoinPose): number {
  const one = (a: CoinPose, b: CoinPose) => {
    const d = sub(b.pos, a.pos);
    const D = Math.abs(d[0] * a.axle[0] + d[1] * a.axle[1] + d[2] * a.axle[2]);
    const cos = Math.abs(a.axle[0] * b.axle[0] + a.axle[2] * b.axle[2]);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    return D - COIN_R * b.scale * sin - COIN_T;
  };
  return Math.max(one(p, q), one(q, p));
}

// ---------------------------------------------------------------------------
// The face decal.
// ---------------------------------------------------------------------------

const FACE_PX = 256;

/** The face: ring at 0.82 r and "5" over "BPS". Alpha is ink; the material owns the colour. */
export function drawCoinFace(canvas: HTMLCanvasElement): void {
  canvas.width = FACE_PX;
  canvas.height = FACE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const c = FACE_PX / 2;
  ctx.clearRect(0, 0, FACE_PX, FACE_PX);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';
  // The cap's uv circle has radius 0.5, i.e. c px; the ring sits at 0.82 of it.
  ctx.lineWidth = FACE_PX * 0.022;
  ctx.beginPath();
  ctx.arc(c, c, c * COIN_RING, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = canvasFont('mono', 600, Math.round(FACE_PX * 0.42));
  ctx.fillText('5', c, c + FACE_PX * 0.08);
  ctx.font = canvasFont('mono', 500, Math.round(FACE_PX * 0.13));
  ctx.fillText('BPS', c, c + FACE_PX * 0.27);
}

// ---------------------------------------------------------------------------
// The prop.
// ---------------------------------------------------------------------------

export interface KitCCoinsProp extends CoinsProp {
  rows(): CoinPose[];
  state(): {
    roll: number; coins: number; draws: number; triangles: number; pathLength: number;
    outlineSegments: number; minRollingGap: number; minRestClearance: number;
  };
}

/** One coin's outline in its OWN frame (axle = +Y): two rim circles and the milling ticks. */
function coinOutlineLocal(): Float32Array {
  const out: number[] = [];
  const r = COIN_R * 1.004;          // a hair proud of the surface, so depth never eats it
  const h = (COIN_T / 2) * 1.004;
  for (const y of [-h, h]) {
    for (let j = 0; j < COIN_SEGMENTS; j += 1) {
      const a0 = (j / COIN_SEGMENTS) * Math.PI * 2;
      const a1 = ((j + 1) / COIN_SEGMENTS) * Math.PI * 2;
      out.push(r * Math.sin(a0), y, r * Math.cos(a0), r * Math.sin(a1), y, r * Math.cos(a1));
    }
  }
  for (let j = 0; j < COIN_TICKS; j += 1) {
    const a = ((j + 0.5) / COIN_TICKS) * Math.PI * 2;
    out.push(r * Math.sin(a), -h, r * Math.cos(a), r * Math.sin(a), h, r * Math.cos(a));
  }
  return new Float32Array(out);
}

/**
 * Both faces' print discs in the coin's OWN frame (axle = +Y), a hair proud of each cap, with
 * the cap's own uv law (three's CylinderGeometry: u = ½ + ½ z/r, v = ½ ± ½ x/r), so the text's
 * up is local +X and its right local +Z on both faces, and neither face reads mirrored.
 */
export function coinPrintGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const h = COIN_T / 2 + 0.002;
  for (const sign of [1, -1]) {
    const base = pos.length / 3;
    pos.push(0, sign * h, 0); uv.push(0.5, 0.5); nrm.push(0, sign, 0);
    for (let j = 0; j <= COIN_SEGMENTS; j += 1) {
      const a = (j / COIN_SEGMENTS) * Math.PI * 2;
      const x = COIN_R * Math.sin(a);
      const z = COIN_R * Math.cos(a);
      pos.push(x, sign * h, z);
      uv.push(0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * sign * Math.sin(a));
      nrm.push(0, sign, 0);
    }
    for (let j = 1; j <= COIN_SEGMENTS; j += 1) {
      // Wound to face +Y on the top and −Y on the bottom (three's cap order).
      if (sign > 0) idx.push(base + j, base + j + 1, base);
      else idx.push(base + j + 1, base + j, base);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export const createCoins = ((m: Mats): KitCCoinsProp => {
  const root = new THREE.Object3D();
  root.name = 'coins';

  // The cylinder, its groups merged to TWO: the rim (torso) and both faces (the caps are
  // contiguous in three's index order, top then bottom), so the mesh is two draws, not three.
  const geo = new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_T, COIN_SEGMENTS, 1, false);
  {
    const g = geo.groups;
    const torso = g.find((x) => x.materialIndex === 0)!;
    const caps = g.filter((x) => x.materialIndex !== 0);
    const capStart = Math.min(...caps.map((x) => x.start));
    const capCount = caps.reduce((n, x) => n + x.count, 0);
    geo.clearGroups();
    geo.addGroup(torso.start, torso.count, 0);
    geo.addGroup(capStart, capCount, 1);
  }

  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const faceMap = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
  if (canvas) {
    drawCoinFace(canvas);
    faceMap.colorSpace = THREE.SRGBColorSpace;
    faceMap.generateMipmaps = true;
    faceMap.minFilter = THREE.LinearMipmapLinearFilter;
    faceMap.anisotropy = 4;
    // Drawn before the canvas families resolve; redraw once they have (oldRoads' pattern).
    void ensureCanvasFonts().then(() => { drawCoinFace(canvas); faceMap.needsUpdate = true; });
  }

  const rimMat = m.make({
    lit: COIN_SHADE,                   // the rim IS the explicit shade, lit or not
    shade: COIN_SHADE,
    bite: BITE.highlighter,
    grain: GRAIN.clean,
    receiveShadow: true,
  });
  const faceMat = m.make({
    lit: COIN_LIT,
    shade: COIN_SHADE,                 // explicit shade: §1.8's `hiWorld` row
    bite: BITE.highlighter,
    grain: GRAIN.clean,                // the printer body's clean grain, not paper's
    receiveShadow: true,
  });
  const mesh = new THREE.InstancedMesh(geo, [rimMat, faceMat], COIN_COUNT);
  mesh.name = 'coins.disc';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;          // instances move far from the geometry's own sphere
  root.add(mesh);

  // ---- the print: both faces of every coin, one alpha-tested instanced draw -----------
  const printGeo = coinPrintGeometry();
  const printMat = new THREE.MeshBasicMaterial({
    map: faceMap,
    color: new THREE.Color(PRINT_INK),
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const print = new THREE.InstancedMesh(printGeo, printMat, COIN_COUNT);
  print.name = 'coins.print';
  print.castShadow = false;
  print.receiveShadow = false;
  print.frustumCulled = false;
  root.add(print);

  // ---- the outline: one merged LineSegments2, rewritten in place ------------------------
  const local = coinOutlineLocal();
  const segsPer = local.length / 6;
  const outlinePos = new Float32Array(local.length * COIN_COUNT);
  const outlineGeo = new LineSegmentsGeometry();
  outlineGeo.setPositions(outlinePos);
  const outlines = new LineSegments2(outlineGeo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
  outlines.name = 'coins.outline';
  outlines.renderOrder = OUTLINE_RENDER_ORDER;
  outlines.frustumCulled = false;
  outlines.castShadow = false;
  outlines.receiveShadow = false;
  root.add(outlines);
  const outlineBuf = (outlineGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
  const ov = outlineBuf.array as Float32Array;

  const pos = geo.getAttribute('position');
  const trisPer = geo.index ? geo.index.count / 3 : pos.count / 3;

  const mx = new THREE.Matrix4();
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const U = new THREE.Vector3(0, 1, 0);
  const D = new THREE.Vector3();
  const v = new THREE.Vector3();

  let roll = 0;
  let poses: CoinPose[] = [];

  const apply = () => {
    poses = [];
    root.visible = roll > 0;
    for (let i = 0; i < COIN_COUNT; i += 1) {
      const p = coinPose(i, roll);
      poses.push(p);
      // Basis: local +Y is the axle; local +X (the face's "up") is world-up turned by `spin`
      // toward travel, which is exactly rolling without slip (ω = (v / r)·axle); +Z = X × Y.
      Y.set(p.axle[0], p.axle[1], p.axle[2]);
      D.set(p.dir[0], p.dir[1], p.dir[2]);
      X.copy(U).multiplyScalar(Math.cos(p.spin)).addScaledVector(D, Math.sin(p.spin));
      Z.crossVectors(X, Y);
      const sc = Math.max(p.scale, 1e-4);
      mx.makeBasis(X.multiplyScalar(sc), Y.multiplyScalar(sc), Z.multiplyScalar(sc));
      mx.setPosition(p.pos[0], p.pos[1], p.pos[2]);
      mesh.setMatrixAt(i, mx);
      print.setMatrixAt(i, mx);
      for (let j = 0; j < local.length; j += 3) {
        v.set(local[j], local[j + 1], local[j + 2]).applyMatrix4(mx);
        const o = i * local.length + j;
        ov[o] = v.x; ov[o + 1] = v.y; ov[o + 2] = v.z;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    print.instanceMatrix.needsUpdate = true;
    outlineBuf.needsUpdate = true;
    outlineGeo.computeBoundingSphere();
  };

  const setRoll = (k: number) => {
    roll = clamp01(k);
    apply();
  };
  setRoll(0);

  const prop: KitCCoinsProp = {
    root,
    anchors: {} as CoinsProp['anchors'],
    outlines,
    setRoll,
    rows: () => poses.map((p) => ({ ...p })),
    state: () => {
      let minRollingGap = Infinity;
      let minRestClearance = Infinity;
      for (let a = 0; a < poses.length; a += 1) {
        for (let b = a + 1; b < poses.length; b += 1) {
          const p = poses[a]; const q = poses[b];
          if (p.scale <= 0 || q.scale <= 0) continue;
          if (p.berthing && q.berthing) minRestClearance = Math.min(minRestClearance, discClearance(p, q));
          else minRollingGap = Math.min(minRollingGap, centreGap(p, q));
        }
      }
      return {
        roll,
        coins: COIN_COUNT,
        draws: 4,                        // rim, face, print, outline
        triangles: trisPer * COIN_COUNT,
        pathLength: pathLengths(0).total,
        outlineSegments: segsPer * COIN_COUNT,
        minRollingGap,
        minRestClearance,
      };
    },
    dispose() {
      geo.dispose();
      printGeo.dispose();
      printMat.dispose();
      faceMap.dispose();
      outlineGeo.dispose();
      mesh.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateCoins;
