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
import {
  aspectLens, distanceOf, EYE_LINE_MIN_Y, FILM_GAUGE, HUMAN_KEYS, KEYS, nearFor, upOf,
} from './keys';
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
// ERRATA 2026-12-03 21:17 — the move-1a LOOK WAYPOINT
// ---------------------------------------------------------------------------

/**
 * "Move 1a: an intermediate look waypoint so the print station (road T ≈ 2.4) enters the
 * frame by V 1.8 and the blank hanging face covers ≤ 40 % of the frame at V 2.0."
 *
 * The waypoint displaces the lookAt by `W · sin²(π t)` (t the move's remapped progress, so it
 * is 0 with zero slope at both keys) and the camera WITH it: `cameraAt` builds pos from the
 * look, the slerped offset and the log distance, so moving the look moves pos by the same
 * vector and leaves the orientation and the distance — and therefore §3.0's audit, which reads
 * only those two — exactly as they were. Solved by `cam3` ($SCR/cam3/wp1a.mjs, wp1b.mjs) as the
 * smallest W on a 0.25 m grid that holds BOTH at all four desktop artboards with margin: the
 * station at V 1.8 sits 0.119 of the frame inside its nearest edge (it was 0.152 BELOW the
 * bottom edge) and the face covers 34.8 % of the frame at V 2.0 (it was 51.7 %), the camera
 * never below the 1.40 m it holds at K1. Mobile's 1a is not part of the ruling and has none.
 */
export const LOOK_WAYPOINTS: Partial<Record<Mode, Partial<Record<ChapterId, readonly [number, number, number]>>>> = {
  desktop: { '1a': [-0.25, -2.5, 0.5] },
};

/** The waypoint's displacement on `chapter` at remapped progress `t` (zero off its moves). */
export function lookWaypointAt(mode: Mode, chapter: ChapterId, t: number): [number, number, number] {
  const W = LOOK_WAYPOINTS[mode]?.[chapter];
  if (!W) return [0, 0, 0];
  const b = Math.sin(Math.PI * clamp01(t)) ** 2;
  return [W[0] * b, W[1] * b, W[2] * b];
}

// ---------------------------------------------------------------------------
// DESIGN §3.1 — Aspect adaptation, as a LENS (ERRATA 2026-12-03 18:12)
// ---------------------------------------------------------------------------

export interface AspectLens { zoom: number; shiftY: number }
const NO_LENS: AspectLens = { zoom: 1, shiftY: 0 };

/**
 * Write §3.1's aspect adaptation to a camera: `camera.zoom = 1 / k` (the film scale, an
 * effective focal length f / k that `keys.ts` never sees) and a PRINCIPAL-POINT SHIFT through
 * `setViewOffset` (the aim offset Δfy). Neither moves `camera.position` and neither rotates the
 * camera, so the §3.0 eye-line floor holds at the authored `pos.y` on every aspect — the
 * orbit and the in-place tilt this replaces both failed that (the orbit dropped K3 to 0.9958 m
 * at 3440 × 1440) or left the hole's centre unaimed.
 *
 * WHY `setViewOffset(aspect, 1, 0, shiftY, aspect, 1)` AND NOT `(1, 1, 0, shiftY, 1, 1)`:
 * three.js's `setViewOffset` also writes `this.aspect = fullWidth / fullHeight`, so a unit full
 * frame would silently square the camera (measured: every `fx` off by up to 0.59 of the hole).
 * With the frame's own aspect as the full width the offset is a pure translation of the
 * frustum by `shiftY` frame heights — a uniform `fy` shift, verified exact to 1e-12 and with
 * zero `fx` change on K0, K3 and K7 at 1920 × 1080.
 *
 * Both fields survive `setFocalLength` and `updateProjectionMatrix`, so a world that re-applies
 * the key's f on resize keeps the lens; it must call this again only when the aspect changes,
 * because `shiftY` is a function of the viewport.
 */
export function applyAspectLens(camera: THREE.PerspectiveCamera, lens: AspectLens): void {
  camera.zoom = lens.zoom;
  if (lens.shiftY !== 0) camera.setViewOffset(camera.aspect, 1, 0, lens.shiftY, camera.aspect, 1);
  else if (camera.view !== null) camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

/**
 * The lens for key `id` on the viewport the camera is drawing into. The width is
 * `window.innerWidth` — the quantity `tokens.css`'s hole-cell media query is measured against,
 * and needed because the cell switches at 1921 px, which a ratio cannot say — and the height
 * follows from `camera.aspect`. With no window (node, tests) the identity: nothing there has a
 * hole to adapt to.
 */
export function aspectLensFor(id: KeyId, aspect: number): AspectLens {
  if (typeof window === 'undefined' || !(aspect > 0)) return NO_LENS;
  const w = window.innerWidth;
  return aspectLens(id, w, w / aspect);
}

/** Parallax and the refinements orbit about the lookAt, which moves `pos.y`; §3.0's floor caps it. */
const HUMAN = new Set<KeyId>(HUMAN_KEYS);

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
  // The pose `applyPose` produced, before any parallax: the floor check's reference.
  const restPos = new THREE.Vector3();
  const restQuat = new THREE.Quaternion();
  const probe = new THREE.Vector3();

  function applyPose(p: Placed, far: number, refine: Refinement, lens: AspectLens): void {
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

    camera.position.copy(basePos);
    camera.quaternion.copy(baseQuat);
    camera.filmGauge = FILM_GAUGE;
    camera.setFocalLength(p.f);
    camera.near = nearFor(baseDist);
    camera.far = far;
    // DESIGN §3.1's Aspect adaptation: a lens, after the key's authored f. It moves no pos.
    applyAspectLens(camera, lens);
    restPos.copy(basePos);
    restQuat.copy(baseQuat);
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
   * The lens follows the pose: on a hold it is the key's own, and across a move it is lerped
   * on the SAME remapped t `shadowBoxAt` uses, so a 16:9 viewport never sees the aim offset
   * jump at a chapter boundary. A cut switches it with the pose, behind the shut window.
   */
  function lensAt(V: number): AspectLens {
    const ch = chapterAt(ladder, V);
    const a = aspectLensFor(keyAt(ladder, V), camera.aspect);
    if (!ch.from || ch.cut || !ch.to || ch.to === ch.from) return a;
    const t = remapMove(ladder.at(V).p, ch.v1 - ch.v0);
    const from = aspectLensFor(ch.from, camera.aspect);
    const to = aspectLensFor(ch.to, camera.aspect);
    return { zoom: from.zoom + (to.zoom - from.zoom) * t, shiftY: from.shiftY + (to.shiftY - from.shiftY) * t };
  }

  /**
   * §3.0's eye-line floor under §3.3's parallax. The pitch half of the parallax is an ORBIT
   * about the lookAt, so on a key that looks UP at its subject a pointer near the top of the
   * screen lowers the camera by up to d × 0.020 rad — measured before this clamp: K3 to 1.05 m
   * and K1 to 1.295 m, under the floor `keys.ts` calls absolute. On a human key the pitch is
   * scaled back (bisected, 24 halvings) to the largest fraction whose orbit keeps `pos.y` at
   * or above `EYE_LINE_MIN_Y`; a pitch that RAISES the camera passes untouched. Yaw is about
   * world up and cannot move `pos.y`.
   */
  function floorPitch(pitch: number): number {
    if (pitch === 0 || !HUMAN.has(baseKey)) return pitch;
    right.set(1, 0, 0).applyQuaternion(restQuat).normalize();
    const yAt = (p: number) => {
      tmpQ.setFromAxisAngle(right, p);
      return baseTarget.y + probe.copy(restPos).sub(baseTarget).applyQuaternion(tmpQ).y;
    };
    const floor = Math.min(EYE_LINE_MIN_Y, restPos.y);
    if (yAt(pitch) >= floor) return pitch;
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i += 1) { const mid = (lo + hi) / 2; if (yAt(pitch * mid) >= floor) lo = mid; else hi = mid; }
    return pitch * lo;
  }

  function place(V: number): void {
    const s = ladder.at(V);
    const ch = chapterAt(ladder, V);
    const pose = cameraAt(ladder, V);
    baseKey = keyAt(ladder, V);
    inCut = Boolean(ch.cut);
    const refine = ch.cut || ch.from ? NO_REFINEMENT : refinementAt(s.chapter, s.p, s.T);
    if (ch.from && !ch.cut && ch.to) {
      const w = lookWaypointAt(s.mode, s.chapter, remapMove(s.p, ch.v1 - ch.v0));
      if (w[0] !== 0 || w[1] !== 0 || w[2] !== 0) {
        applyPose({ ...pose, pos: [pose.pos[0] + w[0], pose.pos[1] + w[1], pose.pos[2] + w[2]] }, KEYS[baseKey].far, refine, lensAt(V));
        return;
      }
    }
    applyPose(pose, KEYS[baseKey].far, refine, lensAt(V));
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
      applyPose(poseOfKey(id), KEYS[id].far, NO_REFINEMENT, aspectLensFor(id, camera.aspect));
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
      const pitch = floorPitch(-s2y * PARALLAX_PITCH * k);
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
