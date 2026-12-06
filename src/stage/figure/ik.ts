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
 * off the wrist in hand space (`rig.ts` `PEN_TIP_LOCAL`: §2.6's (0, −0.02, +0.13) until ERRATA
 * 12-04 03:36, (0, −0.11, +0.10) since) and the hand is RIGID on the forearm (`wristQuat`) — so
 * the wrist target that puts the TIP on a given point depends on the solve's own output.
 * `solveArmToTip` solves that exactly (a virtual second segment, see its own comment) and
 * REPORTS the residual rather than hiding it, which is what makes the 2 mm accept measurable.
 *
 * AND A THIRD (fig5, ERRATA 12-04 03:39). `solveArmToGrip` is for a hand that must arrive at a
 * WORLD orientation — the mug hand, which has to keep the mug upright. There the hand is not
 * rigid on the forearm: the wrist point is the target minus the rotated grip offset, the arm is
 * solved to that wrist, and the hand's local rotation is whatever makes it `handWorld`.
 *
 * ---------------------------------------------------------------------------------------
 * THE WRIST FLOOR — A DEVIATION FROM §2.6'S POLE, ADDED AT THE WAVE 1b-b MERGE AND FILED.
 *
 * §2.6's pole offset alone puts the Caller's HAND INSIDE THE DESK for the whole write. The
 * solve only ever constrained the TIP, and the pen's 0.129 m forward reach is enough to bridge
 * the slab, so the arithmetic was satisfied with the wrist underneath the paper. Measured on
 * the shipped script, `handR`'s bone origin against `PAD_TOP_Y` 0.757: 55.202 mm BELOW it at
 * rest and 93.345 / 98.719 / 98.068 / 100.310 / 100.041 mm below at T 7.8 / 9.5 / 10.38 /
 * 11.8 / 12.02, while the pen tip sat correctly on 0.757. Over a 0.01 s sweep of T 7.4–12.02
 * the worst clearance was −100.4807 mm and the forearm axis intersected `kit/desk.ts`'s own
 * top slab (AABB [−9.05, 0.71, 8.675] … [−7.75, 0.75, 9.325]) in 463 of 463 frames.
 *
 * `minWristY` closes it with the LEAST SWIVEL about the shoulder→tip axis. That axis passes
 * through the pen tip, so the rotation cannot move the tip and cannot change the elbow's
 * included angle — only the elbow PLANE turns, which is the one thing §2.6's pole was choosing.
 * With the floor at the paper: wrist exactly on 0.757 at every sample, worst tip residual
 * 4.047e-15 mm (it was 1.1e-13 mm before), 0 of 463 frames in the slab, max |swivel| 53.312°,
 * elbow y 0.826–0.838 against a shoulder at 0.9226. The same instrument with the floor OFF
 * still reads −100.4807 mm and 463/463, which is the positive control.
 *
 * WHAT WAS FILED: §2.6 authors the pole as "the shoulder + (−0.30, −0.40, +0.10)", and this
 * overrode it by up to 53.312° (139° once fig4's mitten floor joined it) whenever that pole would
 * bury the hand; the alternative offered was re-pointing §2.6's hand frame. ERRATA 12-04 03:36 is
 * that ruling. On the rolled wrist (`rig.ts` `WRIST_ROLL_DEG`) the pole alone keeps the wrist
 * 38 mm over the paper and the forearm out of the slab in every frame, and the floors only steer
 * the mitten's edge: 17.5° of swivel at most (`figure.test.ts`, "never puts the hand through the
 * desk"). The numbers above are the flat hand's, kept as the record of why the floor exists.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import type { BoneName, SolveTwoBone, Vec3 } from '../types';
import { DEG, PEN_TIP_LOCAL, wristQuat, type Rig } from './rig';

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
  /** The wrist (hand bone origin) world y the solve ended on. */
  wristY: number;
  /** Degrees of swivel about shoulder→tip the `minWristY` constraint had to add. 0 when none. */
  swivelDeg: number;
  /** Metres of `minWristY` the swivel could NOT reach, when the circle never gets that high. */
  wristShort: number;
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
 *
 * fig5: the worked numbers above are §2.6's flat hand. The solve itself is general in the hand's
 * fixed rotation (`handQuat`, default `wristQuat`) and in the tip offset: with a ROLLED wrist the
 * tip also sits `o_f.x` off the bend plane, along the elbow's hinge, and the hinge is tipped out
 * of the shoulder–elbow–tip plane to carry it (the body's "THE HINGE"). With no roll that term is
 * 0 and the closed form is the one above, bit for bit.
 */
export function solveArmToTip(
  rig: Rig,
  side: 'L' | 'R',
  tipTarget: THREE.Vector3,
  tipLocal: Vec3 = PEN_TIP_LOCAL,
  /**
   * The floor the WRIST must clear, world y. Omitted, the solve is §2.6's pole alone and the
   * hand may end up under the desk — see `swivelForWristY` and this file's header.
   */
  minWristY?: number,
  /**
   * fig4 (the round-2 art pass's MAJOR, ERRATA 18:26's own test — "ONLY if hand geometry is
   * visibly clipped by the desk"): a floor for EVERY point of the mitten, not just the wrist.
   * `points` are hand-local (the mitten's and thumb's own vertices, `handLocalPoints`). With
   * it, the swivel is the least one about shoulder→tip that clears BOTH floors; without it the
   * wrist's closed form below runs unchanged.
   */
  handFloor?: HandFloor,
  /**
   * ERRATA 23:37: a swivel about shoulder→tip GIVEN rather than searched — `buildPaper`'s
   * rate-limited envelope of this function's own least swivels (`SWIVEL_RATE_DEG_S`). The tip
   * stays exact (the axis passes through it); the floors are the caller's responsibility.
   */
  forceSwivelDeg?: number,
  /**
   * fig5: the hand's fixed rotation on the forearm. Omitted, it is the writing hand's
   * (`wristQuat`: rolled onto its edge, then §2.6's X −20). The tests pass the pre-fig5 hand
   * (X −20 alone) as their control. The mug hand does not come through here at all: it is held
   * at a WORLD orientation, `solveArmToGrip`.
   */
  handQuat?: THREE.Quaternion,
): ArmSolve {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const handName = (side === 'L' ? 'handL' : 'handR') as Exclude<BoneName, 'root'>;
  const upperBone = rig.bones[upperName];
  const foreBone = rig.bones[foreName];
  const handBone = rig.bones[handName];

  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;

  // §2.6's fixed wrist (rolled, fig5: `rig.ts` `wristQuat`), applied before anything is
  // measured through the hand.
  const wq = handQuat ?? wristQuat();
  handBone.quaternion.copy(wq);

  const k = rig.handScale;
  const oF = new THREE.Vector3(tipLocal[0] * k, tipLocal[1] * k, tipLocal[2] * k).applyQuaternion(wq);
  const along = l2 - oF.y;
  // fig5: `rho` is the virtual second segment IN the forearm's own bend plane (the header's
  // `l2v`); a rolled wrist also carries the tip `oF.x` out of that plane, along the elbow's hinge.
  const rho = Math.hypot(along, oF.z);
  const l2v = Math.hypot(rho, oF.x);
  const phi = Math.atan2(oF.z, along);

  upperBone.updateWorldMatrix(true, false);
  const shoulder = new THREE.Vector3().setFromMatrixPosition(upperBone.matrixWorld);
  const poleWorld = shoulder.clone().add(
    new THREE.Vector3(POLE_OFFSET[0] * (side === 'L' ? -1 : 1), POLE_OFFSET[1], POLE_OFFSET[2]),
  );

  const dist = shoulder.distanceTo(tipTarget);
  const clamped = dist > l1 + l2v || dist < Math.abs(l1 - l2v);

  // The VIRTUAL solve puts `fore`'s −Y along elbow→tip.
  const { upper: upperPlane, fore: foreVirtual } = solveTwoBone(shoulder, l1, l2v, tipTarget, poleWorld);

  // The normal of the shoulder–elbow–tip plane is the virtual frame's own local X.
  const planeN = new THREE.Vector3(1, 0, 0).applyQuaternion(foreVirtual);
  const virtualDir = new THREE.Vector3(0, -1, 0).applyQuaternion(foreVirtual);
  const upDir = new THREE.Vector3(0, -1, 0).applyQuaternion(upperPlane);

  // THE HINGE. The elbow turns about one axis, perpendicular to the upper arm, and the tip sits
  // `oF.x` along it. So the hinge is the unit vector X with X·upDir = 0 and X·(elbow→tip) = oF.x:
  // the plane normal tipped by α toward `inPlane` (the in-plane perpendicular of the upper arm),
  // sin α = oF.x / (elbow→tip · inPlane). With no roll, oF.x is 0, α is 0 and this is the plane
  // normal itself — the closed form of every round before fig5, bit for bit.
  const inPlane = new THREE.Vector3().crossVectors(planeN, upDir).normalize();
  const lever = l2v * inPlane.dot(virtualDir);
  const sinA = Math.abs(lever) < 1e-9 ? 0 : THREE.MathUtils.clamp(oF.x / lever, -1, 1);
  const nAxis = planeN.clone().multiplyScalar(Math.sqrt(1 - sinA * sinA)).addScaledVector(inPlane, sinA).normalize();
  const upper = sinA === 0 ? upperPlane : frameFor(upDir, nAxis, new THREE.Quaternion());
  // What is left of elbow→tip in the forearm's own plane, then the header's φ about the hinge.
  const inFore = virtualDir.clone().multiplyScalar(l2v).addScaledVector(nAxis, -oF.x).normalize();
  const foreDir = inFore.applyAxisAngle(nAxis, phi);
  const fore = new THREE.Quaternion();
  frameFor(foreDir, nAxis, fore);

  upperBone.parent!.updateWorldMatrix(true, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.parent!.matrixWorld));
  upperBone.quaternion.copy(_parentQ.clone().invert().multiply(upper));
  upperBone.updateWorldMatrix(false, false);
  _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.matrixWorld));
  foreBone.quaternion.copy(_parentQ.clone().invert().multiply(fore));

  handBone.updateWorldMatrix(true, true);
  let tip = new THREE.Vector3(tipLocal[0], tipLocal[1], tipLocal[2]).applyMatrix4(handBone.matrixWorld);

  // ---- the wrist-above-the-paper constraint -------------------------------
  let swivelDeg = 0;
  let wristShort = 0;
  if (forceSwivelDeg !== undefined || minWristY !== undefined || handFloor) {
    const s = forceSwivelDeg !== undefined
      ? {
        deg: forceSwivelDeg,
        rot: new THREE.Quaternion().setFromAxisAngle(tip.clone().sub(shoulder).normalize(), forceSwivelDeg * DEG),
        short: 0,
      }
      : handFloor
      ? swivelForHandFloor(rig, side, shoulder, tip, minWristY ?? -Infinity, handFloor)
      : swivelForWristY(rig, side, shoulder, tip, minWristY!);
    swivelDeg = s.deg;
    wristShort = s.short;
    if (s.deg !== 0) {
      // Re-point ONLY the upper arm. A rigid rotation about an axis through the shoulder
      // leaves every local quaternion below it unchanged, so the forearm and hand follow.
      upperBone.parent!.updateWorldMatrix(true, false);
      _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.parent!.matrixWorld));
      const worldUp = new THREE.Quaternion().setFromRotationMatrix(
        _m.extractRotation(upperBone.matrixWorld),
      );
      upperBone.quaternion.copy(
        _parentQ.clone().invert().multiply(s.rot.clone().multiply(worldUp)),
      );
      handBone.updateWorldMatrix(true, true);
      tip = new THREE.Vector3(tipLocal[0], tipLocal[1], tipLocal[2]).applyMatrix4(handBone.matrixWorld);
    }
  }

  const residual = tip.distanceTo(tipTarget);
  const wristY = new THREE.Vector3().setFromMatrixPosition(handBone.matrixWorld).y;

  const elbowDeg = 180 - THREE.MathUtils.radToDeg(
    Math.abs(virtualDir.angleTo(new THREE.Vector3(0, -1, 0).applyQuaternion(upper))),
  );

  return {
    residual,
    tip,
    elbowDeg,
    clamped,
    reachShort: clamped ? Math.max(0, dist - (l1 + l2v)) : 0,
    wristY,
    swivelDeg,
    wristShort,
  };
}

/**
 * THE LEAST SWIVEL THAT LIFTS THE WRIST TO `minY`, solved in closed form.
 *
 * A rotation by θ about the unit axis û through the shoulder carries the wrist round a circle,
 * so its height is `a + b·cos θ + c·sin θ` with
 *
 *     d = wrist − shoulder,  a = shoulder.y + (d·û)·û.y,
 *     b = (d − (d·û)û).y,    c = (û × d).y
 *
 * Setting that equal to `minY` is `hypot(b, c)·cos(θ − atan2(c, b)) = minY − a`, which has two
 * roots when the circle reaches `minY` at all; this returns whichever has the smaller |θ|, and
 * 0 when the wrist already clears the plane. When the circle never reaches it, θ goes to the
 * circle's own maximum (`atan2(c, b)`) and `short` reports what is left.
 *
 * The PEN TIP IS ON THE AXIS, so this rotation cannot move it: measured residual after the
 * swivel is ≤ 2.6e-12 mm over every sample of §2.6's three strokes, against 1e-13 mm before.
 * The elbow's included angle is a rigid invariant of it and does not change at all.
 */
function swivelForWristY(
  rig: Rig,
  side: 'L' | 'R',
  shoulder: THREE.Vector3,
  tip: THREE.Vector3,
  minY: number,
): { deg: number; rot: THREE.Quaternion; short: number } {
  const handName = (side === 'L' ? 'handL' : 'handR') as Exclude<BoneName, 'root'>;
  const wrist = new THREE.Vector3().setFromMatrixPosition(rig.bones[handName].matrixWorld);
  return leastSwivelToY(wrist, shoulder, tip, minY);
}

/** A floor for the whole mitten: hand-local sample points, and the world y none may go under. */
export interface HandFloor {
  y: number;
  points: readonly THREE.Vector3[];
  /**
   * fig5 polish: the world y the ELBOW JOINT may not go under — the desk top + the forearm's ring
   * radius at its elbow end, the writing arm's twin of `solveArmToWrist`'s `minElbowY`. One more
   * row of the same scan: the elbow rides the same shoulder→tip axis, so the tip cannot move.
   */
  elbowY?: number;
}

/** The scan step and the boundary tolerance of `swivelForHandFloor`, degrees. */
export const HAND_FLOOR_SCAN_DEG = 0.5;
const HAND_FLOOR_TOL_DEG = 1e-4;

/**
 * fig4: THE LEAST SWIVEL THAT CLEARS THE WRIST FLOOR AND THE MITTEN FLOOR TOGETHER.
 *
 * Same axis and same invariants as `leastSwivelToY` (the pen tip is on the axis, so nothing
 * here can move it, and the elbow's included angle is untouched). Each point's height is
 * `a + b·cos θ + c·sin θ`, so the coefficients are taken once and θ is scanned outward from 0
 * in `HAND_FLOOR_SCAN_DEG` steps, nearer side first, then bisected onto the boundary. When no
 * θ clears both, θ goes to the best compromise (the largest worst slack) and `short` reports
 * the worst slack still missing.
 */
function swivelForHandFloor(
  rig: Rig,
  side: 'L' | 'R',
  shoulder: THREE.Vector3,
  tip: THREE.Vector3,
  minWristY: number,
  floor: HandFloor,
): { deg: number; rot: THREE.Quaternion; short: number } {
  const handName = (side === 'L' ? 'handL' : 'handR') as Exclude<BoneName, 'root'>;
  const hm = rig.bones[handName].matrixWorld;
  const axis = tip.clone().sub(shoulder);
  const none = { deg: 0, rot: new THREE.Quaternion(), short: 0 };
  if (axis.lengthSq() < 1e-12) return none;
  axis.normalize();
  // Rows: [a, b, c, floor] per constrained point, the wrist first — FLAT, four numbers a row.
  // ERRATA 2026-12-05 15:40 ("Frame pacing"): `slack` runs up to ~730 times a solve, on every
  // setTime of the Caller, and destructuring a row per call allocated 228 KB a call in page (11.8
  // of the autoplay's 17.6 MB/s), so the GC paused inside world.setTime (14–18 ms at V 4.6 / 9.1).
  // Same sums in the same order: the pose over the whole script hashes bit-identical (scene9p).
  const rows: number[] = [];
  const add = (p: THREE.Vector3, minY: number) => {
    const d = p.clone().sub(shoulder);
    const along = d.dot(axis);
    rows.push(
      shoulder.y + along * axis.y,
      d.clone().sub(axis.clone().multiplyScalar(along)).y,
      new THREE.Vector3().crossVectors(axis, d).y,
      minY,
    );
  };
  if (Number.isFinite(minWristY)) add(new THREE.Vector3().setFromMatrixPosition(hm), minWristY);
  for (const p of floor.points) add(p.clone().applyMatrix4(hm), floor.y);
  if (floor.elbowY !== undefined) {
    const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
    add(new THREE.Vector3().setFromMatrixPosition(rig.bones[foreName].matrixWorld), floor.elbowY);
  }
  const slack = (deg: number): number => {
    const t = deg * DEG; const c = Math.cos(t); const s = Math.sin(t);
    let m = Infinity;
    for (let i = 0; i < rows.length; i += 4) m = Math.min(m, rows[i] + rows[i + 1] * c + rows[i + 2] * s - rows[i + 3]);
    return m;
  };
  if (slack(0) >= 0) return none;

  let best = 0; let bestSlack = slack(0); let found: number | null = null; let prev = 0;
  for (let d = HAND_FLOOR_SCAN_DEG; d <= 180 && found === null; d += HAND_FLOOR_SCAN_DEG) {
    for (let k = 0; k < 2; k += 1) {
      const deg = k === 0 ? -d : d;
      const sl = slack(deg);
      if (sl > bestSlack) { bestSlack = sl; best = deg; }
      if (sl >= 0) { found = deg; prev = deg - Math.sign(deg) * HAND_FLOOR_SCAN_DEG; break; }
    }
  }
  let deg = best;
  let short = Math.max(0, -bestSlack);
  if (found !== null) {
    // Bisect between the last infeasible step and the first feasible one.
    let lo = prev; let hi = found;
    while (Math.abs(hi - lo) > HAND_FLOOR_TOL_DEG) {
      const mid = (lo + hi) / 2;
      if (slack(mid) >= 0) hi = mid; else lo = mid;
    }
    deg = hi;
    short = 0;
  }
  return { deg, rot: new THREE.Quaternion().setFromAxisAngle(axis, deg * DEG), short };
}

/**
 * The closed form above, for ANY point carried rigidly round the shoulder→`axisEnd` axis:
 * the wrist for `solveArmToTip`, the ELBOW for `solveArmToWrist`'s `minElbowY` (fig2).
 */
function leastSwivelToY(
  point: THREE.Vector3,
  shoulder: THREE.Vector3,
  axisEnd: THREE.Vector3,
  minY: number,
): { deg: number; rot: THREE.Quaternion; short: number } {
  const wrist = point;
  const tip = axisEnd;
  const none = { deg: 0, rot: new THREE.Quaternion(), short: 0 };
  if (wrist.y >= minY) return none;

  const axis = tip.clone().sub(shoulder);
  if (axis.lengthSq() < 1e-12) return { ...none, short: minY - wrist.y };
  axis.normalize();

  const d = wrist.clone().sub(shoulder);
  const along = d.dot(axis);
  const a = shoulder.y + along * axis.y;
  const b = d.clone().sub(axis.clone().multiplyScalar(along)).y;
  const c = new THREE.Vector3().crossVectors(axis, d).y;
  const r = Math.hypot(b, c);
  const phi = Math.atan2(c, b);
  const k = minY - a;

  let theta: number;
  let short = 0;
  if (r < 1e-12 || Math.abs(k) > r) {
    theta = phi;                                  // the top of the circle; as close as it gets
    short = Math.max(0, minY - (a + r));
  } else {
    const d0 = Math.acos(THREE.MathUtils.clamp(k / r, -1, 1));
    const roots = [phi + d0, phi - d0].map((t) => Math.atan2(Math.sin(t), Math.cos(t)));
    theta = Math.abs(roots[0]) <= Math.abs(roots[1]) ? roots[0] : roots[1];
  }
  return {
    deg: THREE.MathUtils.radToDeg(theta),
    rot: new THREE.Quaternion().setFromAxisAngle(axis, theta),
    short,
  };
}

/**
 * The wrist (hand bone origin) on a point, for an arm that is not holding the pen.
 *
 * `minElbowY` (fig2, the 1b-b art pass's left-forearm MAJOR): the floor the ELBOW must clear,
 * met by the least swivel about shoulder→wrist — the same closed form, and the same reason,
 * as `solveArmToTip`'s `minWristY`. The wrist is ON that axis, so it cannot move. The Caller's
 * shoulder is only 0.173 m above the desk top, so §2.6's pole alone hangs her resting elbow
 * 32 mm UNDER the top and 25 mm inside its front edge (forearm tube up to 69.5 mm into the
 * slab, measured); a floor at desk top + the forearm's elbow radius lays the forearm ON it.
 */
export function solveArmToWrist(
  rig: Rig, side: 'L' | 'R', target: THREE.Vector3, minElbowY?: number,
): ArmSolve {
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

  let swivelDeg = 0;
  let elbowShort = 0;
  if (minElbowY !== undefined) {
    foreBone.updateWorldMatrix(true, false);
    const elbow = new THREE.Vector3().setFromMatrixPosition(foreBone.matrixWorld);
    const s = leastSwivelToY(elbow, shoulder, target, minElbowY);
    swivelDeg = s.deg;
    elbowShort = s.short;
    if (s.deg !== 0) {
      // Re-point only the upper arm; the forearm's LOCAL rotation is invariant under a rigid
      // turn of the whole arm about an axis through the shoulder.
      const worldUp = upper.clone();
      upperBone.parent!.updateWorldMatrix(true, false);
      _parentQ.setFromRotationMatrix(_m.extractRotation(upperBone.parent!.matrixWorld));
      upperBone.quaternion.copy(_parentQ.clone().invert().multiply(s.rot.clone().multiply(worldUp)));
    }
  }

  const wrist = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  wrist.updateWorldMatrix(true, false);
  const tip = new THREE.Vector3().setFromMatrixPosition(wrist.matrixWorld);
  return {
    residual: tip.distanceTo(target),
    tip,
    elbowDeg: 0,
    clamped: dist > l1 + l2,
    reachShort: Math.max(0, dist - (l1 + l2)),
    // This solve puts the WRIST on the target, so the wrist height is the target's and there
    // is no hand frame between them to swivel against.
    wristY: tip.y,
    swivelDeg,
    // For this solve, what the ELBOW floor could not reach (the wrist is exact).
    wristShort: elbowShort,
  };
}

/**
 * fig5 (ERRATA 12-04 03:39): the arm solved so a HAND-LOCAL point (the mug socket) lands on a
 * world target while the hand is held at a WORLD orientation — a carried mug stays upright.
 *
 * Until fig5 the mug arm ran `solveArmToTip` with the PEN's tip offset and the writing wrist,
 * which put a point 13 cm off the palm on a target 0.697 m from a shoulder with 0.53 m of reach
 * (fig4, measured): a clamped, locked arm holding nothing. Here the wrist's own point is known
 * outright — `target − handWorld · local` — so this is `solveArmToWrist` on that point (its
 * elbow floor included) and then the hand turned, on the forearm it was given, to `handWorld`.
 * The residual is the SOCKET's distance from its target; `clamped` / `reachShort` are the wrist's.
 */
export function solveArmToGrip(
  rig: Rig, side: 'L' | 'R', target: THREE.Vector3, local: Vec3, handWorld: THREE.Quaternion,
  minElbowY?: number,
): ArmSolve {
  const foreBone = rig.bones[(side === 'L' ? 'forearmL' : 'forearmR') as BoneName];
  const handBone = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  const k = rig.handScale;
  const off = new THREE.Vector3(local[0] * k, local[1] * k, local[2] * k).applyQuaternion(handWorld);
  const res = solveArmToWrist(rig, side, target.clone().sub(off), minElbowY);
  foreBone.updateWorldMatrix(true, false);
  const foreQ = new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(foreBone.matrixWorld));
  handBone.quaternion.copy(foreQ.invert().multiply(handWorld));
  handBone.updateWorldMatrix(true, true);
  const tip = new THREE.Vector3(local[0], local[1], local[2]).applyMatrix4(handBone.matrixWorld);
  return { ...res, residual: tip.distanceTo(target), tip };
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
  const oF = new THREE.Vector3(tipLocal[0] * k, tipLocal[1] * k, tipLocal[2] * k).applyQuaternion(wristQuat());
  return l1 + Math.hypot(l2 - oF.y, oF.z, oF.x);
}

/** The straight-arm tip reach, for the record: the elbow locked, the pen sticking out. */
export function straightArmTipReach(rig: Rig, side: 'L' | 'R' = 'R'): number {
  const upperName = (side === 'L' ? 'upperArmL' : 'upperArmR') as Exclude<BoneName, 'root'>;
  const foreName = (side === 'L' ? 'forearmL' : 'forearmR') as Exclude<BoneName, 'root'>;
  const l1 = rig.segment[upperName].len;
  const l2 = rig.segment[foreName].len;
  const k = rig.handScale;
  const o = new THREE.Vector3(PEN_TIP_LOCAL[0] * k, PEN_TIP_LOCAL[1] * k, PEN_TIP_LOCAL[2] * k)
    .applyQuaternion(wristQuat());
  return new THREE.Vector3(o.x, -(l1 + l2) + o.y, o.z).length();
}

/**
 * fig4 (the round-2 art pass's MAJOR: the resting left mitten "stands on its edge", its local
 * Z 63° from vertical, so at K1 it reads as a claw). §2.2 rules only WHERE the resting hand is
 * (an IK point); nothing rules its roll, which until now was whatever twist the two-bone solve
 * left in the forearm. This rolls the hand about its OWN length (local Y) — the one rotation
 * that moves neither the wrist, the forearm, nor the hand's direction — to the angle that turns
 * its palm (+Z, the side the thumb and the pen sit on) most nearly straight down. Closed form:
 * with A the hand's world rotation at zero roll, Z(ψ)·ŷ = sinψ·(A·X̂)·ŷ + cosψ·(A·Ẑ)·ŷ, least
 * at ψ = atan2(−(A·X̂)·ŷ, −(A·Ẑ)·ŷ). Returns the palm normal's angle from straight down,
 * degrees, after the roll (it can only be as small as the hand's own slope off level).
 */
export function rollPalmDown(rig: Rig, side: 'L' | 'R'): number {
  const hand = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  hand.updateWorldMatrix(true, false);
  const A = new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(hand.matrixWorld));
  const xy = _x.set(1, 0, 0).applyQuaternion(A).y;
  const zy = _z.set(0, 0, 1).applyQuaternion(A).y;
  const psi = Math.atan2(-xy, -zy);
  hand.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(_y.set(0, 1, 0), psi));
  hand.updateWorldMatrix(false, false);
  return palmFromDownDeg(rig, side);
}

/** The hand's palm normal (local +Z), degrees from straight down, as posed now. */
export function palmFromDownDeg(rig: Rig, side: 'L' | 'R'): number {
  const hand = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  hand.updateWorldMatrix(true, false);
  const z = _z.set(0, 0, 1).applyQuaternion(
    new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(hand.matrixWorld)));
  return THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, -z.y))));
}

/**
 * fig4: a palm-down mitten on a level forearm HOVERS — its wrist is held at the desk top +
 * `handL` r@50 % (ERRATA 20:30's 0.784), which assumed the hand stood on its edge, and lying
 * flat its lowest vertex is 0.7693, 19 mm off the desk. This flexes the wrist (a rotation about
 * the hand's own X, toward the palm) by the least angle that sets the mitten's lowest point
 * (`points`, hand-local, `handLocalPoints`) down on `floorY`, so the hand rests on the desk with
 * the wrist where ERRATA 20:30 put it. Bisection to 0.01°; never more than `maxDeg`. Returns the
 * flex, degrees (0 when the mitten already touches; NEGATIVE — an extension — when it starts
 * below the floor, fig4 round 4).
 */
export function flexToFloor(
  rig: Rig, side: 'L' | 'R', points: readonly THREE.Vector3[], floorY: number, maxDeg = 40,
): number {
  const hand = rig.bones[(side === 'L' ? 'handL' : 'handR') as BoneName];
  const q0 = hand.quaternion.clone();
  const p = new THREE.Vector3();
  const lowAt = (deg: number) => {
    hand.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(_x.set(1, 0, 0), -deg * DEG));
    hand.updateWorldMatrix(true, false);
    let m = Infinity;
    for (const q of points) m = Math.min(m, p.copy(q).applyMatrix4(hand.matrixWorld).y);
    return m;
  };
  const low0 = lowAt(0);
  if (low0 < floorY - 1e-6) {
    // ERRATA 23:34's point (z 9.02; 12-04 18:10 rules 8.96, which the turned arm reaches) was 3.6 mm out of reach once her 12.6–14.5 turn has carried the left
    // shoulder back (measured), so the arm locks, points DOWN at the desk and the mitten went
    // 28.2 mm under its top. The same least-angle law the other way: EXTEND the wrist until
    // the lowest point is back on the floor (returned negative).
    let lo = -maxDeg; let hi = 0;
    if (lowAt(lo) < floorY) { lowAt(lo); return lo; }
    while (hi - lo > 0.01) { const mid = (lo + hi) / 2; if (lowAt(mid) < floorY) hi = mid; else lo = mid; }
    lowAt(lo);
    return lo;
  }
  if (low0 <= floorY) { hand.quaternion.copy(q0); hand.updateWorldMatrix(false, false); return 0; }
  let lo = 0; let hi = maxDeg;
  if (lowAt(hi) > floorY) { lowAt(hi); return hi; }
  while (hi - lo > 0.01) { const mid = (lo + hi) / 2; if (lowAt(mid) > floorY) lo = mid; else hi = mid; }
  lowAt(hi);
  return hi;
}
