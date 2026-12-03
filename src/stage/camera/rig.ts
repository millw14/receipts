/**
 * src/stage/camera/rig.ts — `createCameraRig`. Owner `cam`. DESIGN §3.0–§3.5.
 *
 * WHAT THIS ADDS OVER `stub/camera.ts`, which already delegated the interpolation and the audit
 * to `core`'s `timeline/ladder.ts`: §3.3's parallax, §3.4's texel-snapped shadow fit, and the
 * four authored intra-hold refinements of §3.2 (H's ×0.97 dolly, K2's 1.0° pan, K3's 6° tilt,
 * K5's 3 % dolly + 0.8° tilt).
 *
 * WHAT IT DOES NOT DO, deliberately: re-derive the interpolation. `cameraAt`, `auditLadder`,
 * `railLong`, `remapMove` and `poseAngleDeg` are imported from `timeline/ladder.ts`
 * (`types.ts`'s `CameraRig` docblock and the `[cam]` REQUESTS line both require it). In
 * particular ORIENTATION IS ONE QUATERNION SLERP of the two end poses — not a look-at basis
 * rebuilt per frame, and `Chapter.via` drives nothing (`CRANE_VIA_NOTE`, ladder.ts:260). The
 * rejected readings measure 145.6 and 303.3 deg/V against the 90 cap.
 *
 * THE AUDIT GRADES THE LADDER, NOT THE REFINEMENTS. `audit()` returns `auditLadder(ladder)`,
 * which samples `cameraAt` — the authored key-to-key ladder with no refinements, exactly as
 * DESIGN §3.0's table is defined. The refinements are measured separately: their own worst
 * contribution over the same sliding windows is 0.0119 doublings/V and 0.5208 deg/V (desktop),
 * two orders of magnitude under both caps, as ladder.ts:376 states. `refinementAt()` is
 * exported so that figure is reproducible without a browser.
 */
import * as THREE from 'three';
import { aspectTiltDeg, distanceOf, FILM_GAUGE, KEYS, nearFor, upOf } from './keys';
import { fitShadow, sunDirectionAt } from './light';
import {
  auditLadder, cameraAt, chapterAt, easeBetween, keyAt, remapMove, vOfT,
} from '../timeline/ladder';
import type { BusMap, CameraRig, ChapterId, CreateCameraRig, KeyId, Mode } from '../types';

// ---------------------------------------------------------------------------
// DESIGN §3.3 — parallax
// ---------------------------------------------------------------------------

/** A pivot orbit around the lookAt: ±0.035 rad yaw, ±0.020 rad pitch. Roll stays 0. */
export const PARALLAX_YAW = 0.035;
export const PARALLAX_PITCH = 0.020;
/** Two cascaded lerps of 0.035 per 16 ms frame, normalised by `FrameState.norm`. */
export const PARALLAX_LERP = 0.035;
/** §3.3: × 0.4 at K4 (a near-orthographic chart) and × 0.5 at K7 (the slips carry the motion). */
export const PARALLAX_SCALE: Partial<Record<KeyId, number>> = { K4: 0.4, K7: 0.5, M4: 0.4, M7: 0.5 };
/** Below this the orbit is not worth a frame. */
const PARALLAX_EPS = 1e-5;

// ---------------------------------------------------------------------------
// DESIGN §3.2 — the four authored intra-hold refinements
// ---------------------------------------------------------------------------

export interface Refinement {
  /** Multiplier on the distance to the lookAt: H's 0.97 dolly-in, K5's 3 %. */
  dolly: number;
  /** Degrees of pan (about world up) and tilt (about the camera's right), applied after the key. */
  panDeg: number;
  tiltDeg: number;
}

const NO_REFINEMENT: Refinement = { dolly: 1, panDeg: 0, tiltDeg: 0 };
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/**
 * DESIGN §3.2's World/Camera column, for the four chapters that refine a static key:
 *   H   — "K0; dolly-in to distance × 0.97"      across the chapter
 *   2b  — "K2 + 1.0° pan"                        across the hold
 *   3b  — "K3, then a 6° tilt down at T 25.8–27.0"
 *   5b  — "K5 + a 3 % dolly-in along the view direction and a 0.8° tilt down over the hold"
 * `p` is the chapter's own progress, `T` path seconds (3b's tilt is scheduled in T, not p).
 */
export function refinementAt(chapter: ChapterId, p: number, T: number): Refinement {
  switch (chapter) {
    case 'H':
      return { dolly: 1 + (0.97 - 1) * clamp01(p), panDeg: 0, tiltDeg: 0 };
    case '2b':
      return { dolly: 1, panDeg: 1.0 * clamp01(p), tiltDeg: 0 };
    case '3b':
      return { dolly: 1, panDeg: 0, tiltDeg: -6.0 * clamp01((T - 25.8) / (27.0 - 25.8)) };
    case '5b':
      return { dolly: 1 - 0.03 * clamp01(p), panDeg: 0, tiltDeg: -0.8 * clamp01(p) };
    default:
      return NO_REFINEMENT;
  }
}

// ---------------------------------------------------------------------------

interface Placed { pos: readonly number[]; q: readonly number[]; f: number; d: number }

function boxOf(id: KeyId): THREE.Box3 {
  const [lo, hi] = KEYS[id].shadowBox;
  return new THREE.Box3(new THREE.Vector3(lo[0], lo[1], lo[2]), new THREE.Vector3(hi[0], hi[1], hi[2]));
}

/** One key's pose through three.js's own look-at basis — the basis `ladder.ts` builds. */
function poseOfKey(id: KeyId): Placed {
  const k = KEYS[id];
  const up = upOf(k);
  const m = new THREE.Matrix4().lookAt(
    new THREE.Vector3(k.pos[0], k.pos[1], k.pos[2]),
    new THREE.Vector3(k.look[0], k.look[1], k.look[2]),
    new THREE.Vector3(up[0], up[1], up[2]),
  );
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  return { pos: k.pos, q: [q.x, q.y, q.z, q.w], f: k.f, d: distanceOf(k) };
}

export const createCameraRig: CreateCameraRig = (ladder) => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  camera.name = 'rig.camera';
  camera.filmGauge = FILM_GAUGE;

  // The pose the ladder asked for, before parallax. Parallax orbits THIS, so a pointer move
  // never accumulates into the key.
  const basePos = new THREE.Vector3();
  const baseQuat = new THREE.Quaternion();
  const baseTarget = new THREE.Vector3();
  let baseDist = 1;
  let baseKey: KeyId = ladder.chapters[0].to ?? 'K0';
  let inCut = false;

  // §3.3's two cascaded lerps, in radians of yaw/pitch.
  let s1x = 0, s1y = 0, s2x = 0, s2y = 0;
  let appliedX = 0, appliedY = 0;

  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();
  const right = new THREE.Vector3();

  function applyPose(p: Placed, far: number, refine: Refinement): void {
    basePos.set(p.pos[0], p.pos[1], p.pos[2]);
    baseQuat.set(p.q[0], p.q[1], p.q[2], p.q[3]);
    baseDist = p.d;

    // The lookAt the pose implies, which is the parallax pivot and the refinements' hinge.
    tmpV.set(0, 0, -1).applyQuaternion(baseQuat);
    baseTarget.copy(basePos).add(tmpV.multiplyScalar(p.d));

    if (refine !== NO_REFINEMENT && (refine.dolly !== 1 || refine.panDeg !== 0 || refine.tiltDeg !== 0)) {
      // Dolly along the view direction, about the lookAt: distance × dolly.
      baseDist = p.d * refine.dolly;
      tmpV.copy(basePos).sub(baseTarget).normalize().multiplyScalar(baseDist);
      basePos.copy(baseTarget).add(tmpV);
      if (refine.panDeg !== 0) orbit(THREE.MathUtils.degToRad(refine.panDeg), 0);
      if (refine.tiltDeg !== 0) orbit(0, THREE.MathUtils.degToRad(refine.tiltDeg));
    }

    // DESIGN §3.1's Aspect adaptation, from `camera.aspect` as the Stage last set it. It is
    // exactly 0 from 16:9 to 16:10, which is every artboard the anchor matrix is graded at, so
    // this line changes no measured number; outside that band it is the offset §3.1 declares.
    //
    // IT IS A TILT IN PLACE AND NOT AN ORBIT (fixed at the Wave 1b-b merge). As an
    // `orbit(0, …)` about the lookAt it did two wrong things at once, both measured on this
    // rig: (1) it MOVED `pos.y`, breaking DESIGN §3.0's 1.35 m eye-line floor on every board
    // wider than 16:9 — at 3440×1440 K1 fell to 1.3076, K3 to 0.9958 and K5 to 1.1634, and at
    // 5120×1440 to 1.2916 / 0.9226 / 1.1225, which is 42–427 mm under a floor this file's own
    // keys.ts header calls absolute; and (2) it delivered NO aim offset at all, because an
    // orbit about the lookAt rotates the camera and carries it round together, which leaves the
    // lookAt exactly at frame centre by construction — the key's own look point moved by
    // −1.7e-16 of the frame at 3440×1440 against the 0.080501 of hole §3.1 asked for.
    //
    // `aspectTiltDeg`'s own derivation is a pure rotation ("pitching the camera UP by δ moves
    // content DOWN the image"), so the faithful form is to turn `baseQuat` about the camera's
    // right axis and leave `basePos` alone. The floor then holds at the authored `pos.y` on
    // every aspect — worst desktop human key 1.40 at 3440×1440 — and the offset lands: the same
    // probe reads the look point at 0.568970 of the frame (K3 0.568976) instead of 0.500000,
    // and the tilt itself is 1.052555° on the shipped hole cell against 1.008527° on the
    // hardwired one this merge also fixed.
    // The viewport width goes with the aspect because the HOLE CELL switches at 1920 px and a
    // ratio cannot say which side of that it is on (see `holeCellsPerWidth`). `window.innerWidth`
    // is the quantity `tokens.css`'s own `min-width` media query is measured against. Filed:
    // the Stage knows its drawing size exactly and should pass it, which is core's call site.
    const vw = typeof window === 'undefined' ? undefined : window.innerWidth;
    const aspectTilt = aspectTiltDeg(KEYS[baseKey], camera.aspect, vw);
    if (aspectTilt !== 0) tiltInPlace(THREE.MathUtils.degToRad(aspectTilt));

    camera.position.copy(basePos);
    camera.quaternion.copy(baseQuat);
    camera.filmGauge = FILM_GAUGE;
    camera.setFocalLength(p.f);
    camera.near = nearFor(baseDist);
    camera.far = far;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    appliedX = 0;
    appliedY = 0;
  }

  /** Rotate the BASE pose about the lookAt: yaw about world up, pitch about the camera right. */
  function orbit(yaw: number, pitch: number): void {
    if (yaw !== 0) {
      tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      basePos.sub(baseTarget).applyQuaternion(tmpQ).add(baseTarget);
      baseQuat.premultiply(tmpQ);
    }
    if (pitch !== 0) {
      right.set(1, 0, 0).applyQuaternion(baseQuat).normalize();
      tmpQ.setFromAxisAngle(right, pitch);
      basePos.sub(baseTarget).applyQuaternion(tmpQ).add(baseTarget);
      baseQuat.premultiply(tmpQ);
    }
  }

  /**
   * A pitch about the camera's own right axis with `basePos` HELD — the aim offset of §3.1's
   * aspect adaptation. `baseTarget` is deliberately not re-derived: it stays the key's authored
   * lookAt, so the parallax orbit keeps pivoting on the subject rather than on the tilted axis.
   */
  function tiltInPlace(pitch: number): void {
    if (pitch === 0) return;
    right.set(1, 0, 0).applyQuaternion(baseQuat).normalize();
    tmpQ.setFromAxisAngle(right, pitch);
    baseQuat.premultiply(tmpQ);
  }

  function place(V: number): void {
    const s = ladder.at(V);
    const ch = chapterAt(ladder, V);
    const pose = cameraAt(ladder, V);
    baseKey = keyAt(ladder, V);
    inCut = Boolean(ch.cut);
    const refine = ch.cut || ch.from ? NO_REFINEMENT : refinementAt(s.chapter, s.p, s.T);
    applyPose(pose, KEYS[baseKey].far, refine);
  }

  const rig: CameraRig = {
    camera,

    setTime(T: number, mode: Mode) {
      const own = ladder.at(0).mode;
      if (own !== mode) throw new Error(`rig.setTime: ladder is '${own}', called with '${mode}'`);
      place(vOfT(ladder, T));
    },

    setKey(id: KeyId) {
      baseKey = id;
      inCut = false;
      applyPose(poseOfKey(id), KEYS[id].far, NO_REFINEMENT);
    },

    setPath(from: KeyId, to: KeyId, t: number) {
      const ch = ladder.chapters.find((c) => c.from === from && c.to === to);
      if (!ch) throw new Error(`rig.setPath: no chapter from '${from}' to '${to}'`);
      place(ch.v0 + Math.min(Math.max(t, 0), 1) * (ch.v1 - ch.v0));
    },

    /**
     * DESIGN §3.3. Off for coarse pointers, for `?shot=1` (the caller passes `null`) and during
     * a feed cut — the window is shut, so there is nothing to parallax. Scaled × 0.4 at K4 and
     * × 0.5 at K7.
     */
    update(norm: number, pointer: BusMap['pointer'] | null) {
      const live = pointer !== null && !pointer.coarse && !inCut;
      const wantX = live ? Math.min(Math.max(pointer.nx, -1), 1) : 0;
      const wantY = live ? Math.min(Math.max(pointer.ny, -1), 1) : 0;
      const a = Math.min(1, PARALLAX_LERP * Math.max(norm, 0));
      s1x += (wantX - s1x) * a;
      s1y += (wantY - s1y) * a;
      s2x += (s1x - s2x) * a;
      s2y += (s1y - s2y) * a;

      const k = PARALLAX_SCALE[baseKey] ?? 1;
      const yaw = -s2x * PARALLAX_YAW * k;
      const pitch = -s2y * PARALLAX_PITCH * k;
      if (Math.abs(yaw - appliedX) < PARALLAX_EPS && Math.abs(pitch - appliedY) < PARALLAX_EPS) return false;

      // Undo the previous orbit, then apply the new one, so nothing accumulates.
      orbit(-appliedX, 0);
      orbit(0, -appliedY);
      orbit(0, pitch);
      orbit(yaw, 0);
      appliedX = yaw;
      appliedY = pitch;
      camera.position.copy(basePos);
      camera.quaternion.copy(baseQuat);
      camera.updateMatrixWorld();
      return true;
    },

    /**
     * DESIGN §3.4: the AABB lerps in PATH TIME with the camera, so the box never snaps
     * mid-move. The world box is returned unsnapped on purpose — the texel snap is a
     * LIGHT-SPACE operation and lives in `light.ts`'s `fitShadow`, because a world-axis box has
     * no fixed relation to the light's axes and "snapping" it would move the box by up to a
     * texel in a direction the shadow map cannot see.
     */
    shadowBoxAt(T: number) {
      const V = vOfT(ladder, T);
      const ch = chapterAt(ladder, V);
      if (!ch.from || ch.cut) return boxOf(keyAt(ladder, V));
      const to = ch.to ?? ch.from;
      const t = remapMove(ladder.at(V).p, ch.v1 - ch.v0);
      const a = boxOf(ch.from);
      const b = boxOf(to);
      return new THREE.Box3(a.min.clone().lerp(b.min, t), a.max.clone().lerp(b.max, t));
    },

    easeOf(from: KeyId, to: KeyId) { return easeBetween(ladder, from, to); },

    /** The audit of DESIGN §3.0, from the module that owns the algorithm. Never zeros. */
    audit() {
      const a = auditLadder(ladder);
      return { maxDoublingsPerV: a.maxDoublingsPerV, maxDegPerV: a.maxDegPerV, excludedWindows: a.excludedWindows };
    },
  };

  /** §3.4's fitted, texel-snapped ortho box at path time `T`, for whoever drives the light. */
  const fitAt = (T: number, res = 2048) => fitShadow(rig.shadowBoxAt(T), sunDirectionAt(T), res);

  place(0);
  return Object.assign(rig, { fitShadowAt: fitAt });
};
