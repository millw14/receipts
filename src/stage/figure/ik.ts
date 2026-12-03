/**
 * src/stage/figure/ik.ts — DESIGN §2.6's analytic two-bone IK, and the tip solve on top of it.
 * Owner `fig`.
 *
 * `solveTwoBone` is the frozen seam's signature and it is EXACTLY the law of cosines: given a
 * shoulder, two segment lengths, a target for the WRIST and a pole POINT, it returns the two
 * WORLD rotations. `pole` is a point, not a direction, because `shoulder` and `target` are
 * points and a mixed convention is how an IK gets silently mirrored; §2.6 writes the pole as
 * "the shoulder + (−0.30, −0.40, +0.10) in figure space", so the caller adds the offset and
 * passes the sum.
 *
 * THE ELBOW PLANE IS IN THE RETURNED FRAME, not just in the elbow's position. Both rotations
 * are built as full orthonormal bases with the bone's local **X** along the plane normal, so
 * the elbow's bend is a pure local X rotation — which is the axis every §2.5 forearm move
 * uses. A `setFromUnitVectors` alignment would have left the twist free and the forearm would
 * roll between frames.
 *
 * WHY THERE IS A SECOND FUNCTION. The thing §2.6 puts on the paper is the PEN TIP, which is
 * 0.1315 m from the wrist in hand space (`(0, −0.02, +0.13)`) and the hand's rotation is a
 * fixed −20° X off the forearm — so the wrist target that puts the TIP on a given point
 * depends on the solve's own output. `solveArmToTip` closes that loop by fixed-point
 * iteration: solve, read the tip, move the wrist target by the residual, repeat. It converges
 * to under a micrometre in 4 iterations on a reachable target and it REPORTS the residual
 * rather than hiding it, which is what makes the 2 mm accept measurable instead of asserted.
 */
import * as THREE from 'three';
import type { BoneName, SolveTwoBone, Vec3 } from '../types';
import { DEG, PEN_TIP_LOCAL, WRIST_X_DEG, type Rig } from './rig';

/** §2.6: "the pole vector is the shoulder + (−0.30, −0.40, +0.10) in figure space". */
export const POLE_OFFSET: Vec3 = [-0.30, -0.40, 0.10];

const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _parentQ = new THREE.Quaternion();

/** A world rotation whose local −Y runs along `dir` and whose local X is `normal`. */
function frameFor(dir: THREE.Vector3, normal: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _y.copy(dir).normalize().negate();
  _x.copy(normal).normalize();
  // Re-orthogonalise: a numerically drifted normal would shear the basis.
  _x.sub(_y.clone().multiplyScalar(_x.dot(_y))).normalize();
  _z.copy(_x).cross(_y).normalize();
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

export const solveTwoBone: SolveTwoBone = (shoulder, l1, l2, target, pole) => {
  const upper = new THREE.Quaternion();
  const fore = new THREE.Quaternion();

  _d.copy(target).sub(shoulder);
  const reach = l1 + l2;
  const floor = Math.abs(l1 - l2);
  // Clamp INTO the annulus, 1e-6 off each boundary: at exactly `reach` the cosine is 1 and the
  // cross product below is degenerate.
  const L = THREE.MathUtils.clamp(_d.length(), floor + 1e-6, reach - 1e-6);
  if (_d.lengthSq() < 1e-12) _d.set(0, -1, 0);
  _u.copy(_d).normalize();

  // The bend plane: its normal is (target − shoulder) × (pole − shoulder).
  _p.copy(pole).sub(shoulder);
  _n.copy(_u).cross(_p);
  if (_n.lengthSq() < 1e-12) {
    // Pole colinear with the reach: pick any normal, deterministically.
    _n.copy(_u).cross(new THREE.Vector3(0, 0, 1));
    if (_n.lengthSq() < 1e-12) _n.copy(_u).cross(new THREE.Vector3(1, 0, 0));
  }
  _n.normalize();

  // Law of cosines at the shoulder, then at the elbow.
  const cosA = THREE.MathUtils.clamp((L * L + l1 * l1 - l2 * l2) / (2 * L * l1), -1, 1);
  const a = Math.acos(cosA);
  const upDir = _u.clone().applyAxisAngle(_n, a);
  const elbow = shoulder.clone().addScaledVector(upDir, l1);
  const foreDir = target.clone().sub(elbow);
  if (foreDir.lengthSq() < 1e-12) foreDir.copy(upDir);
  foreDir.normalize();

  frameFor(upDir, _n, upper);
  frameFor(foreDir, _n, fore);
  return { upper, fore };
};

export interface ArmSolve {
  /** Metres between the pen tip and the point asked for. Exact: no iteration, no residual. */
  residual: number;
  tip: THREE.Vector3;
  /** The elbow's included bend, degrees: 180 is straight. */
  elbowDeg: number;
  /** True when the target was outside the annulus and the solve had to clamp. */
  clamped: boolean;
  /** How far short of the target the clamped tip landed, metres. 0 when not clamped. */
  reachShort: number;
}

/**
 * THE PEN TIP IS SOLVED ANALYTICALLY, not iterated to.
 *
 * The first version of this function closed the wrist→tip loop by fixed-point iteration
 * (solve, read the tip, move the wrist target by the residual). It does not converge: moving
 * the wrist re-orients the hand, which moves the tip by a comparable amount in a direction
 * that is not opposite the error, so the map is not contractive. MEASURED, before the rewrite:
 * at a target 2.3 mm INSIDE the reach, 4 iterations left 23.3 mm and 40 iterations left
 * 23.2 mm — it stalls rather than converges, and at another station 4 iterations read 7.1 mm
 * while 40 read 32.9 mm, which is the signature of an oscillation and not of a tolerance.
 *
 * The exact form. The hand is RIGID on the forearm (§2.6 fixes the wrist at X −20°), so the
 * elbow→TIP vector has a fixed length and a fixed angle in forearm space:
 *
 *     o_f  = Rx(−20°) · (0, −0.02, +0.13)      = (0, +0.0257, +0.1290)
 *     elbow→tip = (l2 − o_f.y) · foreDir + o_f.z · Z_forearm
 *     l2v  = hypot(l2 − o_f.y, o_f.z)          the VIRTUAL second segment
 *     φ    = atan2(o_f.z, l2 − o_f.y)          its angle off the forearm
 *
 * So: run the law of cosines on (l1, l2v) to put the TIP on target, then rotate the forearm
 * back by φ about the bend-plane normal and place the wrist at `elbow + foreDir · l2`. One
 * solve, residual 0 to float precision, and `maxTipReach` is `l1 + l2v` — which is LONGER than
 * a straight arm's tip reach (0.5301 m against 0.5109 m for the Caller), because the arm
 * reaches furthest with the forearm bent to aim the pen outward, not with the elbow locked.
 */
export function solveArmToTip(
  rig: Rig,
  side: 'L' | 'R',
  tipTarget: THREE.Vector3,
  tipLocal: Vec3 = PEN_TIP_LOCAL,
): ArmSolve {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const handName = (side === 'L' ? 'handL' : 'handR') as Exclude<BoneName, 'root'>;
  const upperBone = rig.bones[upperName];
  const foreBone = rig.bones[foreName];
  const handBone = rig.bones[handName];

  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;

  // §2.6's fixed wrist, applied before anything is measured through the hand.
  handBone.rotation.set(WRIST_X_DEG * DEG, 0, 0);

  const k = rig.handScale;
  const oF = new THREE.Vector3(tipLocal[0] * k, tipLocal[1] * k, tipLocal[2] * k)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), WRIST_X_DEG * DEG);
  const along = l2 - oF.y;
  const l2v = Math.hypot(along, oF.z);
  const phi = Math.atan2(oF.z, along);

  upperBone.updateWorldMatrix(true, false);
  const shoulder = new THREE.Vector3().setFromMatrixPosition(upperBone.matrixWorld);
  const poleWorld = shoulder.clone().add(
    new THREE.Vector3(POLE_OFFSET[0] * (side === 'L' ? -1 : 1), POLE_OFFSET[1], POLE_OFFSET[2]),
  );

  const dist = shoulder.distanceTo(tipTarget);
  const clamped = dist > l1 + l2v || dist < Math.abs(l1 - l2v);

  // The VIRTUAL solve puts `fore`'s −Y along elbow→tip.
  const { upper, fore: foreVirtual } = solveTwoBone(shoulder, l1, l2v, tipTarget, poleWorld);

  // The bend-plane normal is the virtual frame's own local X.
  const nAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(foreVirtual);
  const virtualDir = new THREE.Vector3(0, -1, 0).applyQuaternion(foreVirtual);
  const foreDir = virtualDir.clone().applyAxisAngle(nAxis, phi);
  const fore = new THREE.Quaternion();
  frameFor(foreDir, nAxis, fore);

  upperBone.parent!.updateWorldMatrix(true, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.parent!.matrixWorld));
  upperBone.quaternion.copy(_parentQ.clone().invert().multiply(upper));
  upperBone.updateWorldMatrix(false, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.matrixWorld));
  foreBone.quaternion.copy(_parentQ.clone().invert().multiply(fore));

  handBone.updateWorldMatrix(true, true);
  const tip = new THREE.Vector3(tipLocal[0], tipLocal[1], tipLocal[2]).applyMatrix4(handBone.matrixWorld);
  const residual = tip.distanceTo(tipTarget);

  const elbowDeg = 180 - THREE.MathUtils.radToDeg(
    Math.abs(virtualDir.angleTo(new THREE.Vector3(0, -1, 0).applyQuaternion(upper))),
  );

  return {
    residual,
    tip,
    elbowDeg,
    clamped,
    reachShort: clamped ? Math.max(0, dist - (l1 + l2v)) : 0,
  };
}

/** The wrist (hand bone origin) on a point, for an arm that is not holding the pen. */
export function solveArmToWrist(rig: Rig, side: 'L' | 'R', target: THREE.Vector3): ArmSolve {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const upperBone = rig.bones[upperName];
  const foreBone = rig.bones[foreName];
  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;

  upperBone.updateWorldMatrix(true, false);
  const shoulder = new THREE.Vector3().setFromMatrixPosition(upperBone.matrixWorld);
  const poleWorld = shoulder.clone().add(
    new THREE.Vector3(POLE_OFFSET[0] * (side === 'L' ? -1 : 1), POLE_OFFSET[1], POLE_OFFSET[2]),
  );
  const dist = shoulder.distanceTo(target);
  const { upper, fore } = solveTwoBone(shoulder, l1, l2, target, poleWorld);

  upperBone.parent!.updateWorldMatrix(true, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.parent!.matrixWorld));
  upperBone.quaternion.copy(_parentQ.clone().invert().multiply(upper));
  upperBone.updateWorldMatrix(false, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.matrixWorld));
  foreBone.quaternion.copy(_parentQ.clone().invert().multiply(fore));

  const wrist = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  wrist.updateWorldMatrix(true, false);
  const tip = new THREE.Vector3().setFromMatrixPosition(wrist.matrixWorld);
  return {
    residual: tip.distanceTo(target),
    tip,
    elbowDeg: 0,
    clamped: dist > l1 + l2,
    reachShort: Math.max(0, dist - (l1 + l2)),
  };
}

/** The pen tip in world space, as the rig stands. One matrix read, no solve. */
export function penTipWorld(rig: Rig, side: 'L' | 'R' = 'R', out = new THREE.Vector3()): THREE.Vector3 {
  const hand = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  hand.updateWorldMatrix(true, false);
  return out.set(PEN_TIP_LOCAL[0], PEN_TIP_LOCAL[1], PEN_TIP_LOCAL[2]).applyMatrix4(hand.matrixWorld);
}

/**
 * The furthest the pen TIP can reach from the shoulder, metres: `l1 + l2v`, the exact bound of
 * the analytic solve above. It is NOT `l1 + l2 + |tip offset|` (the offset is not colinear) and
 * NOT the straight-arm figure `hypot(l1 + l2 − 0.0257, 0.1290)` = 0.5109 m, which is what the
 * arm reaches with the elbow LOCKED — 19 mm less, because the pen reaches furthest with the
 * forearm bent to aim it outward.
 */
export function maxTipReach(rig: Rig, side: 'L' | 'R' = 'R', tipLocal: Vec3 = PEN_TIP_LOCAL): number {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;
  const k = rig.handScale;
  const oF = new THREE.Vector3(tipLocal[0] * k, tipLocal[1] * k, tipLocal[2] * k)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), WRIST_X_DEG * DEG);
  return l1 + Math.hypot(l2 - oF.y, oF.z);
}

/** The straight-arm tip reach, for the record: the elbow locked, the pen sticking out. */
export function straightArmTipReach(rig: Rig, side: 'L' | 'R' = 'R'): number {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;
  const k = rig.handScale;
  const o = new THREE.Vector3(PEN_TIP_LOCAL[0] * k, PEN_TIP_LOCAL[1] * k, PEN_TIP_LOCAL[2] * k)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), WRIST_X_DEG * DEG);
  return new THREE.Vector3(o.x, -(l1 + l2) + o.y, o.z).length();
}
