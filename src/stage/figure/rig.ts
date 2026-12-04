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
 *   - `handR.phone`, `handL.mug` sit in the palm at −0.09 y;
 *   - `chest.pocket` is the waistcoat pocket, left of centre on the figure's own left.
 *
 * `handR.pen` MOVED from the stub's (0, −0.12, +0.02) to §2.6's (0, −0.02, +0.13). The stub's
 * value was a placeholder in the stub's own words ("what is missing is the SKIN … and the
 * IK"); §2.6 states the offset outright and the 4 mm pen accept is measured through it.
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
  'handR.pen': { bone: 'handR', at: [0, -0.02, 0.13] },
  'handR.phone': { bone: 'handR', at: [0, -0.09, 0.03] },
  'handL.mug': { bone: 'handL', at: [0, -0.09, 0.03] },
  'chest.pocket': { bone: 'chest', at: [-0.09, 0.10, 0.06] },
};

/** DESIGN §2.6: the pen tip's offset from the hand, in hand space. */
export const PEN_TIP_LOCAL: Vec3 = [0, -0.02, 0.13];

/** DESIGN §2.6: "The wrist keeps hand X −20° relative to the forearm." */
export const WRIST_X_DEG = -20;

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
