/**
 * src/stage/kit/coins.ts — THE BUILDER FEE, MADE LITERAL. Owner `kitC`. DESIGN §1.3, §4.9, P1.
 *
 * ```
 * Count   6, r 1.0 x 0.15
 * Path    roll from (4.8, 1.0, 30) to the Caller's desk along a 2-SEGMENT path
 * When    T 35.8-37.2 (§4.9's P1 line); the Caller lifts her mug to them
 * Budget  0.5k tris, one instanced draw
 * ```
 *
 * A coin on edge has its axle HORIZONTAL, so the cylinder's own +Y axis is rotated onto the
 * travel direction's right vector and then spun about it by `s / r` — arc length over radius,
 * which is what makes a rolling coin look rolled rather than slid. `setRoll` is pure in `k`:
 * the same `k` always gives the same six transforms, so a still is a still.
 *
 * THE 2-SEGMENT PATH, and where its corner is. §1.3 says "Roll from (4.8, 1.0, 30) to the
 * Caller's desk along a 2-segment path". The desk is at (−8.40, 0, 8.36) and the mug she
 * lifts is at (−7.95, 0.75, 9.15) (§2.5), so the coins must finish beside the desk and not
 * inside it: the run ends at (−7.00, 1.0, 9.90), one coin-radius clear of the mug's own
 * z. The corner at (3.20, 1.0, 14.50) keeps the first leg on the road's own side before the
 * turn, which is what makes the turn read as a turn.
 */
import * as THREE from 'three';
import { BITE } from '../materials/InkPaperMaterial';
import type { CoinsProp, CreateCoins, Mats } from '../types';

/** DESIGN §1.3: 6 coins, r 1.0 × 0.15. */
export const COIN_COUNT = 6;
export const COIN_R = 1.0;
export const COIN_T = 0.15;
/** 20 radial segments: at K5 (f 55 mm, 12 m) a 2 m coin is 190 px and 20 sides read round. */
export const COIN_SEGMENTS = 20;

/** DESIGN §1.3's two-segment path. Metres, world space. */
export const COIN_PATH: ReadonlyArray<readonly [number, number, number]> = [
  [4.8, COIN_R, 30.0],
  [3.2, COIN_R, 14.5],
  [-7.0, COIN_R, 9.9],
];

/** DESIGN §4.9: the coins roll over T 35.8–37.2. */
export const COIN_T0 = 35.8;
export const COIN_T1 = 37.2;

/** The stagger between coins, in `k`: six coins spread over the last 43 % of the run. */
export const COIN_STAGGER = 0.086;

/** §1.8's `hiWorld` row: `#E9E64A` with the EXPLICIT shade `#9C9A3A`, uBite 0.42. */
export const COIN_LIT = '#E9E64A';
export const COIN_SHADE = '#9C9A3A';

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** The segment lengths and the total, from `COIN_PATH`. Pure, so vitest reads the same path. */
export function pathLengths(): { seg: number[]; total: number } {
  const seg: number[] = [];
  for (let i = 1; i < COIN_PATH.length; i += 1) {
    const a = COIN_PATH[i - 1];
    const b = COIN_PATH[i];
    seg.push(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return { seg, total: seg.reduce((x, y) => x + y, 0) };
}

export interface CoinPose {
  /** Arc length travelled, metres. */
  s: number;
  pos: [number, number, number];
  /** The unit travel direction at `s`. */
  dir: [number, number, number];
  /** The roll angle about the axle, radians: `s / r`. */
  spin: number;
  /** Which of the two segments the coin is on. */
  segment: 0 | 1;
}

/** The pose at a fraction `u` of the whole path. Pure. */
export function poseAt(u: number): CoinPose {
  const { seg, total } = pathLengths();
  const s = clamp01(u) * total;
  let acc = 0;
  for (let i = 0; i < seg.length; i += 1) {
    if (s <= acc + seg[i] || i === seg.length - 1) {
      const a = COIN_PATH[i];
      const b = COIN_PATH[i + 1];
      const t = seg[i] <= 0 ? 0 : Math.min((s - acc) / seg[i], 1);
      const dir: [number, number, number] = [
        (b[0] - a[0]) / seg[i], (b[1] - a[1]) / seg[i], (b[2] - a[2]) / seg[i],
      ];
      return {
        s,
        pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
        dir,
        spin: s / COIN_R,
        segment: i as 0 | 1,
      };
    }
    acc += seg[i];
  }
  const last = COIN_PATH[COIN_PATH.length - 1];
  return { s, pos: [last[0], last[1], last[2]], dir: [0, 0, -1], spin: s / COIN_R, segment: 1 };
}

export interface KitCCoinsProp extends CoinsProp {
  rows(): Array<{ i: number; u: number } & CoinPose>;
  state(): { roll: number; coins: number; draws: number; triangles: number; pathLength: number };
}

export const createCoins = ((m: Mats): KitCCoinsProp => {
  const root = new THREE.Object3D();
  root.name = 'coins';

  const geo = new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_T, COIN_SEGMENTS, 1, false);
  const mat = m.make({
    lit: COIN_LIT,
    shade: COIN_SHADE,                 // explicit shade: §1.8's `hiWorld` row
    bite: BITE.highlighter,
    receiveShadow: true,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, COIN_COUNT);
  mesh.name = 'coins.disc';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);

  const pos = geo.getAttribute('position');
  const trisPer = geo.index ? geo.index.count / 3 : pos.count / 3;

  const mx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qAxle = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const Y = new THREE.Vector3(0, 1, 0);
  const dirV = new THREE.Vector3();
  const axle = new THREE.Vector3();

  let roll = 0;
  const poses: Array<{ i: number; u: number } & CoinPose> = [];

  const apply = () => {
    poses.length = 0;
    root.visible = roll > 0;
    for (let i = 0; i < COIN_COUNT; i += 1) {
      const u = clamp01(roll - i * COIN_STAGGER);
      const p = poseAt(u);
      poses.push({ i, u, ...p });
      dirV.set(p.dir[0], p.dir[1], p.dir[2]).normalize();
      // The axle is horizontal and square to travel; the disc plane holds `dir` and up.
      axle.copy(Y).cross(dirV).normalize();
      if (axle.lengthSq() < 1e-9) axle.set(1, 0, 0);
      qAxle.setFromUnitVectors(Y, axle);
      qSpin.setFromAxisAngle(axle, -p.spin);
      q.copy(qSpin).multiply(qAxle);
      mx.compose(new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]), q, one);
      mesh.setMatrixAt(i, mx);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  const setRoll = (k: number) => {
    roll = clamp01(k);
    apply();
  };
  setRoll(0);

  const prop: KitCCoinsProp = {
    root,
    anchors: {} as CoinsProp['anchors'],
    outlines: null,
    setRoll,
    rows: () => poses.map((p) => ({ ...p })),
    state: () => ({
      roll,
      coins: COIN_COUNT,
      draws: 1,
      triangles: trisPer * COIN_COUNT,
      pathLength: pathLengths().total,
    }),
    dispose() {
      geo.dispose();
      mesh.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateCoins;
