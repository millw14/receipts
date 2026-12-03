/**
 * src/stage/camera/audit.ts — DESIGN §3.0's declared home for `audit()`. Owner `cam`.
 *
 * ```ts
 * // src/stage/camera/audit.ts  (owner `cam`)
 * export function audit(): { maxDoublingsPerV: number; maxDegPerV: number };
 * ```
 *
 * The ALGORITHM is not re-derived here. `core` shipped it in `timeline/ladder.ts` in Wave 0 —
 * with the cut exclusion inside the loop rather than in prose — and `types.ts`'s `CameraRig`
 * docblock requires `cam` to import it rather than write a second copy. A second
 * implementation is how two numbers that must agree stop agreeing; what this module adds is
 * the two things DESIGN §3.0 asks of the audit and `ladder.ts` leaves to the rig:
 *
 *   1. `audit(mode)` with no arguments but a mode, as §3.0 declares it, so a caller that has no
 *      ladder in hand can still run the gate;
 *   2. `auditRefined(mode)`, which runs the SAME two series over the poses the rig actually
 *      produces — i.e. with §3.2's four intra-hold refinements applied. `ladder.ts:376` asserts
 *      those refinements "all sit two orders of magnitude under both caps" and nothing measured
 *      it. This does.
 */
import * as THREE from 'three';
import { refinementAt } from './rig';
import { distanceOf, KEYS, upOf } from './keys';
import {
  AUDIT_STEP_V, AUDIT_WINDOW_V, CAP_DEG_PER_V, CAP_DOUBLINGS_PER_V, auditLadder, cameraAt,
  chapterAt, createLadder,
} from '../timeline/ladder';
import type { CameraAudit, Mode } from '../types';

export { AUDIT_STEP_V, AUDIT_WINDOW_V, CAP_DEG_PER_V, CAP_DOUBLINGS_PER_V };

/** DESIGN §3.0's gate, on either artboard. */
export function audit(mode: Mode = 'desktop'): CameraAudit {
  const a = auditLadder(createLadder(mode));
  return { maxDoublingsPerV: a.maxDoublingsPerV, maxDegPerV: a.maxDegPerV, excludedWindows: a.excludedWindows };
}

/** The per-chapter peaks of §3.0's two tables, cuts reported as excluded. */
export function auditDetail(mode: Mode = 'desktop') {
  return auditLadder(createLadder(mode));
}

const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const v = new THREE.Vector3();
const axis = new THREE.Vector3();

/**
 * The pose the RIG produces at `V`: the ladder's pose with §3.2's refinement applied. Same
 * construction as `rig.ts`'s `applyPose`, kept to the two quantities the audit measures — the
 * distance to the lookAt and the world quaternion.
 */
function refinedPose(ladder: ReturnType<typeof createLadder>, V: number): { d: number; q: THREE.Quaternion } {
  const s = ladder.at(V);
  const ch = chapterAt(ladder, V);
  const pose = cameraAt(ladder, V);
  q.set(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
  if (ch.cut || ch.from) return { d: pose.d, q: q.clone() };
  const r = refinementAt(s.chapter, s.p, s.T);
  const d = pose.d * r.dolly;
  if (r.panDeg !== 0) {
    q2.setFromAxisAngle(axis.set(0, 1, 0), THREE.MathUtils.degToRad(r.panDeg));
    q.premultiply(q2);
  }
  if (r.tiltDeg !== 0) {
    q2.setFromAxisAngle(v.set(1, 0, 0).applyQuaternion(q).normalize(), THREE.MathUtils.degToRad(r.tiltDeg));
    q.premultiply(q2);
  }
  return { d, q: q.clone() };
}

/** §3.0's two series over the refined poses, with the same step, window and cut exclusion. */
export function auditRefined(mode: Mode = 'desktop'): CameraAudit & { holdDoublingsPerV: number; holdDegPerV: number } {
  const ladder = createLadder(mode);
  const cuts = ladder.chapters.filter((c) => c.cut).map((c) => ({ v0: c.v0, v1: c.v1 }));
  const eps = 1e-9;
  const steps = Math.round((ladder.totalV - AUDIT_WINDOW_V) / AUDIT_STEP_V);
  let maxDoublingsPerV = 0, maxDegPerV = 0, excludedWindows = 0;
  let holdDoublingsPerV = 0, holdDegPerV = 0;
  for (let i = 0; i <= steps; i += 1) {
    const V = i * AUDIT_STEP_V;
    if (cuts.some((c) => V + AUDIT_WINDOW_V >= c.v0 - eps && V <= c.v1 + eps)) { excludedWindows += 1; continue; }
    const a = refinedPose(ladder, V);
    const b = refinedPose(ladder, V + AUDIT_WINDOW_V);
    const dbl = Math.abs(Math.log2(b.d / a.d)) / AUDIT_WINDOW_V;
    const deg = (2 * Math.acos(Math.min(1, Math.abs(a.q.dot(b.q)))) * 180) / Math.PI / AUDIT_WINDOW_V;
    maxDoublingsPerV = Math.max(maxDoublingsPerV, dbl);
    maxDegPerV = Math.max(maxDegPerV, deg);
    // The refinements' OWN contribution: windows wholly inside a static hold.
    const chA = chapterAt(ladder, V);
    const chB = chapterAt(ladder, V + AUDIT_WINDOW_V);
    if (chA.id === chB.id && !chA.from && !chA.cut) {
      holdDoublingsPerV = Math.max(holdDoublingsPerV, dbl);
      holdDegPerV = Math.max(holdDegPerV, deg);
    }
  }
  return { maxDoublingsPerV, maxDegPerV, excludedWindows, holdDoublingsPerV, holdDegPerV };
}

/** The shadow texel size of DESIGN §3.4's table, for the dev panel. */
export function texelTable(res = 2048): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of Object.keys(KEYS) as Array<keyof typeof KEYS>) {
    const [lo, hi] = KEYS[id].shadowBox;
    out[id] = (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / res) * 100;
  }
  return out;
}

/** Exported so a gate can assert the eye-line floor and the near plane without a renderer. */
export function keyFacts(id: keyof typeof KEYS) {
  const k = KEYS[id];
  return { distance: distanceOf(k), up: upOf(k), near: Math.max(0.05, 0.02 * distanceOf(k)), far: k.far };
}
