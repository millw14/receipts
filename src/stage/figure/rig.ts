/**
 * src/stage/figure/rig.ts — the 19-bone skeleton, the seven sockets and the bind pose.
 * Owner `fig`. DESIGN §2.2.
 *
 * REAL `THREE.Bone`s, not plain Object3Ds, and one `THREE.Skeleton` for the whole figure
 * rather than one per chain: the five chains of §2.3 are five `SkinnedMesh`es and they all
 * bind to the SAME skeleton, so a torso rotation moves the arm meshes too and there is one
 * bone-matrix upload per frame instead of five.
 *
 * THE BIND POSE IS THE REST OFFSETS WITH NO ROTATIONS — deliberately, and this is the one
 * subtlety in the file. `skin.ts` generates its rings from the bind matrices, so the geometry
 * is authored around a straight, unposed figure and every pose afterwards (including the
 * seated rest of §2.2, which bends the knee 92°) is skinning. Baking the seated rest into the
 * bind pose would have made the standing Auditor the deformed one.
 *
 * The chain order below is the order `types.ts` lists the bones, which is also parent-before-
 * child, so one pass builds the hierarchy.
 */
import * as THREE from 'three';
import type { BoneName, FigureSpec, SocketName, Vec3 } from '../types';
import { AUDITOR_THIGH_X, PELVIS_SEATED_Y, REST_OFFSET, SEGMENT, boneRadiusAt } from './cast';

export const DEG = Math.PI / 180;

/** DESIGN §2.2's parent column. */
export const PARENT: Record<Exclude<BoneName, 'root'>, BoneName> = {
  pelvis: 'root', spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck',
  clavL: 'chest', clavR: 'chest',
  upperArmL: 'clavL', upperArmR: 'clavR',
  forearmL: 'upperArmL', forearmR: 'upperArmR',
  handL: 'forearmL', handR: 'forearmR',
  thighL: 'pelvis', thighR: 'pelvis',
  shinL: 'thighL', shinR: 'thighR',
  footL: 'shinL', footR: 'shinR',
};

export const BONE_ORDER = Object.keys(PARENT) as Array<Exclude<BoneName, 'root'>>;
export const ALL_BONES = ['root', ...BONE_ORDER] as BoneName[];

/** DESIGN §2.3's five chains. Each is one `SkinnedMesh`; the order is tube order. */
export const CHAINS = {
  torso: ['pelvis', 'spine', 'chest', 'neck', 'head'],
  armL: ['clavL', 'upperArmL', 'forearmL', 'handL'],
  armR: ['clavR', 'upperArmR', 'forearmR', 'handR'],
  legL: ['thighL', 'shinL', 'footL'],
  legR: ['thighR', 'shinR', 'footR'],
} as const satisfies Record<string, ReadonlyArray<Exclude<BoneName, 'root'>>>;
export type ChainName = keyof typeof CHAINS;
export const CHAIN_NAMES = Object.keys(CHAINS) as ChainName[];

/**
 * DESIGN §2.2's sockets. `head.eyes` (+0.06 y, +0.08 z) is the only one §2.2 gives numerically;
 * the other six are placed from the geometry they serve and are the SAME numbers
 * `stub/figure.ts` published in Wave 0, so nothing that already attached to one moves:
 *   - `head.top` is the head segment's tip (0.24), which is the crown;
 *   - `head.ear.R` is the right headphone/pencil axis, at the ring radius 0.085 on −X;
 *   - `handR.pen` is §2.6's pen-tip offset from the hand, (0, −0.02, +0.13), NOT a guess —
 *     the pen's own tip is this socket's origin, which is what makes `penTipWorld()` one
 *     matrix read;
 *   - `handR.phone`, `handL.mug` sit in the palm at −0.09 y. fig5 (ERRATA 12-04 03:39) moved
 *     `handL.mug` from z +0.030 to +0.022: the palm's surface there is z +0.0131, so a handle
 *     mounted ON the socket origin is 8.9 mm off the mitten (measured surface distance; it was
 *     16.9 mm), inside 03:39's 10 mm. Nothing attached to it before fig5 (grepped);
 *   - `chest.pocket` is the waistcoat pocket, left of centre on the figure's own left.
 *
 * `handR.pen` is the pen TIP. It moved from the stub's (0, −0.12, +0.02) to §2.6's
 * (0, −0.02, +0.13), and ERRATA 12-04 03:36 re-ruled it to (0, −0.11, +0.10): the tip of a pen
 * held in a curled mitten that rests on its edge, not one standing 0.13 m off a flat palm. The
 * 4 mm pen accept is measured through it.
 */
/**
 * fig2: `head.eyes` and `head.ear.R` are CENTRE-relative, like every other head-local number
 * in §2.3 (see `accessories.ts`' header): the bone origin is the chin, so §2.2's "+0.06 y"
 * read from it put the eyes on the jaw, and the stub's ear at y 0.04 put the Auditor's pencil
 * on his jawline. Both now sit about `HEAD_CENTRE_Y`. The ear is moved out to clear his crop
 * (0.081 half-width) and down to clear the visor ring's bottom (+0.085). Neither socket is
 * read outside `figure/*` (grepped: `head.ear.R` and `head.eyes` appear only in `types.ts`'s
 * union and the stub); `head.top`, the crown, was already right and does not move.
 */
export const SOCKET: Record<SocketName, { bone: BoneName; at: Vec3 }> = {
  'head.top': { bone: 'head', at: [0, 0.24, 0] },
  'head.eyes': { bone: 'head', at: [0, 0.11 + 0.06, 0.08] },
  'head.ear.R': { bone: 'head', at: [-0.082, 0.11 + 0.066, -0.012] },
  'handR.pen': { bone: 'handR', at: [0, -0.11, 0.10] },
  'handR.phone': { bone: 'handR', at: [0, -0.09, 0.03] },
  'handL.mug': { bone: 'handL', at: [0, -0.09, 0.022] },
  'chest.pocket': { bone: 'chest', at: [-0.09, 0.10, 0.06] },
};

/** DESIGN §2.6: the pen tip's offset from the hand, in hand space. */
export const PEN_TIP_LOCAL: Vec3 = [0, -0.11, 0.10];

/** DESIGN §2.6: "The wrist keeps hand X −20° relative to the forearm." */
export const WRIST_X_DEG = -20;

/**
 * fig5 (ERRATA 12-04 03:35 / 03:36): the writing hand is ROLLED about its own length, degrees,
 * before §2.6's X −20 is applied in the hand's own axes — the mitten rests on its little-finger
 * edge, palm across the pad, the way a hand holds a pen.
 *
 * The IK's bone frames put a hand's palm normal (+Z) on the INSIDE of the elbow's bend: with the
 * elbow hanging on §2.6's pole and no roll, the wrist solves UNDER the pen tip and the mitten
 * inside the desk. Until fig5 the hand floor repaired that with a swivel about shoulder→tip that
 * carried the elbow ABOVE the shoulder — the raised wing that put her shoulders at ear height.
 *
 * MEASURED on the 03:35 seat over the write (T 7.4–12.02, 232 samples, floors on, tip residual 0
 * and no clamp at every roll). Roll → the largest floor swivel, the elbow's highest point against
 * the shoulder, the wrist's least height over the paper:
 *
 *       0°   138.0°   +75 mm   63 mm   (13.4 mm of the floor still unmet)
 *      45°    95.0°   +27 mm   34 mm
 *      70°    47.7°   −96 mm   34 mm
 *      88°    16.8°  −161 mm   44 mm
 *     100°     0.0°  −189 mm   58 mm
 *     120°     0.0°  −189 mm   85 mm   (palm normal 63° off level: the hand turns over)
 *
 * 88 was where 03:36's own grades met on that table: the barrel 44.1° / 47.6° / 46.7° off the pad
 * at T 9.0 / 9.5 / 11.8 ("~45°"), the mitten's low point 0.4 mm clear of the paper.
 *
 * fig5 POLISH: 81. At 88 the writing ELBOW JOINT hung inside the desk (y 0.761–0.776 over the
 * hold at K1, 0.7345 after her turn; the verifier counted 13,020 + 19,124 forearm and upper-arm
 * vertex-samples in the top slab over T 0–51). `buildPaper.ts` `HANDR_ELBOW_FLOOR` now holds the
 * joint on the desk top with more of the same swivel, and a swivel tips the rigid hand with it:
 * at 88 the barrel stood 52.0° / 52.1° / 56.1° and the mitten hovered up to 9.1 mm over the paper
 * with the nib down. Scanned with the floor ON over the 133 pen-down samples of the write
 * (roll → barrel min–max, the mitten's highest low point, the largest swivel):
 *
 *      78°   49.3–51.5°   0.66 mm   34.8°
 *      81°   48.6–51.2°   1.41 mm   29.6°
 *      84°   48.6–52.4°   4.68 mm   24.4°
 *      88°   49.3–56.5°   9.05 mm   17.5°
 *
 * 81 is the largest roll at which the mitten still rests on the paper as it did (1.38 mm before
 * the floor), with the barrel at 46.1° / 49.5° / 49.0° at T 9.0 / 9.5 / 11.8 and the elbow 0.167–
 * 0.181 m under the shoulder. The floor's cost, whatever the roll: the barrel stands 1.7° steeper
 * on average (48.2° → 49.9°) and the palm normal 3.1° further below level (29.9° → 33.0° mean;
 * 27.8° / 32.0° / 30.8° at the three frames, 24.8° / 28.8° / 27.3° before).
 * §2.6 does not name the forearm's roll, so the value is reported for the write-back.
 */
export const WRIST_ROLL_DEG = 81;

/** The writing hand's fixed rotation on the forearm: the roll about its own length, then §2.6's X −20 in its own axes. */
export function wristQuat(out = new THREE.Quaternion()): THREE.Quaternion {
  return out.setFromAxisAngle(new THREE.Vector3(0, 1, 0), WRIST_ROLL_DEG * DEG)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), WRIST_X_DEG * DEG));
}

export interface Rig {
  root: THREE.Object3D;
  bones: Record<BoneName, THREE.Object3D>;
  boneList: THREE.Bone[];                 // skeleton order; index i is `boneList[i]`
  boneIndex: Record<BoneName, number>;
  skeleton: THREE.Skeleton;
  sockets: Record<SocketName, THREE.Object3D>;
  /** Scaled segment length and local direction, per bone — `skin.ts`'s ring placement. */
  segment: Record<Exclude<BoneName, 'root'>, { dir: THREE.Vector3; len: number }>;
  /** `boneScale.handR` — the thumb is not in §2.2's table and rides the hand's factor. */
  handScale: number;
  /** §2.3's ring radius at a fraction of a bone's segment. Accessories ride it. */
  ringRadius(bone: Exclude<BoneName, 'root'>, t: number): number;
}

/** The scaled rest offset of a bone, metres. `root` has none. */
export function restOffsetOf(spec: FigureSpec, b: Exclude<BoneName, 'root'>): Vec3 {
  const k = spec.boneScale[b] ?? 1;
  const off = REST_OFFSET[b];
  const y = b === 'pelvis' && spec.seated ? PELVIS_SEATED_Y : off[1];
  // auditor.svg note 8: his thighs hang flush with §2.0's hip width (cast.ts `AUDITOR_THIGH_X`).
  if (spec.id === 'auditor' && (b === 'thighL' || b === 'thighR')) return [Math.sign(off[0]) * AUDITOR_THIGH_X, y * k, off[2] * k];
  return [off[0] * k, y * k, off[2] * k];
}

/**
 * Build the skeleton in the BIND pose. `root` is a plain Object3D (the figure's world
 * placement), `pelvis` downward are `THREE.Bone`s.
 */
export function createRig(spec: FigureSpec): Rig {
  const root = new THREE.Object3D();
  root.name = `${spec.id}.root`;

  const bones = { root } as Record<BoneName, THREE.Object3D>;
  const boneList: THREE.Bone[] = [];
  const boneIndex = {} as Record<BoneName, number>;

  // `root` is index 0 of the skeleton so a vertex can be weighted to it, and so the two
  // index tables never need an offset between them.
  const rootBone = new THREE.Bone();
  rootBone.name = `${spec.id}.rootBone`;
  root.add(rootBone);
  bones.root = rootBone;
  boneList.push(rootBone);
  boneIndex.root = 0;

  for (const b of BONE_ORDER) {
    const o = new THREE.Bone();
    o.name = `${spec.id}.${b}`;
    const off = restOffsetOf(spec, b);
    o.position.set(off[0], off[1], off[2]);
    bones[PARENT[b]].add(o);
    bones[b] = o;
    boneIndex[b] = boneList.length;
    boneList.push(o);
  }

  const sockets = {} as Record<SocketName, THREE.Object3D>;
  for (const name of Object.keys(SOCKET) as SocketName[]) {
    const { bone, at } = SOCKET[name];
    const o = new THREE.Object3D();
    o.name = `${spec.id}.${name}`;
    const k = spec.boneScale[bone] ?? 1;
    o.position.set(at[0] * k, at[1] * k, at[2] * k);
    bones[bone].add(o);
    sockets[name] = o;
  }

  const segment = {} as Rig['segment'];
  for (const b of BONE_ORDER) {
    const k = spec.boneScale[b] ?? 1;
    const s = SEGMENT[b];
    segment[b] = {
      dir: new THREE.Vector3(s.dir[0], s.dir[1], s.dir[2]).normalize(),
      len: s.len * k,
    };
  }

  // Bind matrices are taken HERE, with every rotation at identity (see the header).
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);

  return {
    root, bones, boneList, boneIndex, skeleton, sockets, segment,
    handScale: spec.boneScale.handR ?? 1,
    ringRadius(bone, t) {
      const r = spec.rings[bone];
      if (!r) throw new Error(`figure(${spec.id}): spec.rings has no row for '${bone}'`);
      return boneRadiusAt(bone, r, t);
    },
  };
}

/** The world matrix of a bone, refreshed. Used by the IK and by every measurement. */
export function boneWorld(rig: Rig, b: BoneName, out = new THREE.Matrix4()): THREE.Matrix4 {
  rig.bones[b].updateWorldMatrix(true, false);
  return out.copy(rig.bones[b].matrixWorld);
}
