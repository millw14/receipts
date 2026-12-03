/**
 * src/stage/stub/camera.ts — compiling no-ops for `cam`'s two exports. Owner `core`.
 *
 * This one is barely a stub. DESIGN §3.2's interpolation and §3.0's audit live in
 * `timeline/ladder.ts`, which `core` owns and ships tested in Wave 0, so the stub rig
 * DELEGATES: `setTime` and `setPath` place the camera through `cameraAt`, and `audit()`
 * calls `auditLadder` and returns the real figures.
 *
 * `audit()` returning zeros from a stub would be the single worst lie in the stub set: it is
 * the P0 scale gate, and a Wave 1 owner who imported a zero-returning stub would watch it
 * pass and ship a camera that doubles 300 x per viewport.
 *
 * What the stub does NOT do: parallax (§3.3 — `update` returns false), the texel-snapped
 * shadow box (§3.4 — `shadowBoxAt` lerps the two keys' AABBs without snapping, so a shadow
 * edge will crawl), the authored intra-hold refinements, and the world timeline's content.
 */
import { gsap } from 'gsap';
import * as THREE from 'three';
import { distanceOf, FILM_GAUGE, KEYS, nearFor, upOf } from '../camera/keys';
import { auditLadder, cameraAt, chapterAt, easeBetween, keyAt, remapMove, vOfT } from '../timeline/ladder';
import type { BuildWorldTimeline, CameraRig, CreateCameraRig, KeyId } from '../types';

interface Placed { pos: readonly number[]; q: readonly number[]; f: number; d: number }

function applyPose(camera: THREE.PerspectiveCamera, p: Placed, far: number): void {
  camera.position.set(p.pos[0], p.pos[1], p.pos[2]);
  camera.quaternion.set(p.q[0], p.q[1], p.q[2], p.q[3]);
  camera.filmGauge = FILM_GAUGE;
  camera.setFocalLength(p.f);
  camera.near = nearFor(p.d);
  camera.far = far;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** One key's pose, through three.js's own look-at basis — the same basis `ladder.ts` builds. */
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

function boxOf(id: KeyId): THREE.Box3 {
  const [lo, hi] = KEYS[id].shadowBox;
  return new THREE.Box3(new THREE.Vector3(lo[0], lo[1], lo[2]), new THREE.Vector3(hi[0], hi[1], hi[2]));
}

export const createCameraRig: CreateCameraRig = (ladder) => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  camera.name = 'rig.camera.stub';
  camera.filmGauge = FILM_GAUGE;

  const place = (V: number) => {
    const pose = cameraAt(ladder, V);
    applyPose(camera, pose, KEYS[keyAt(ladder, V)].far);
  };

  // DESIGN §3.1's K-keys are authored for the desktop artboard and the M-keys for mobile; the
  // ladder a rig is constructed with already carries the right set, so `mode` is asserted
  // against it rather than switching anything.
  const rig: CameraRig = {
    camera,
    setTime(T, mode) {
      const own = ladder.at(0).mode;
      if (own !== mode) throw new Error(`rig.setTime: ladder is '${own}', called with '${mode}'`);
      place(vOfT(ladder, T));
    },
    setKey(id) { applyPose(camera, poseOfKey(id), KEYS[id].far); },
    setPath(from, to, t) {
      const ch = ladder.chapters.find((c) => c.from === from && c.to === to);
      if (!ch) throw new Error(`rig.setPath: no chapter from '${from}' to '${to}'`);
      place(ch.v0 + Math.min(Math.max(t, 0), 1) * (ch.v1 - ch.v0));
    },
    /** No parallax in the stub. DESIGN §3.3 is off during cuts and halved at K7. */
    update() { return false; },
    shadowBoxAt(T) {
      const V = vOfT(ladder, T);
      const ch = chapterAt(ladder, V);
      if (!ch.from || ch.cut) return boxOf(keyAt(ladder, V));
      const to = ch.to ?? ch.from;
      const t = remapMove(ladder.at(V).p, ch.v1 - ch.v0);
      // NOT snapped to whole shadow texels. DESIGN §3.4's snap is what stops the shadow edge
      // crawling as the box lerps, and it belongs in `cam`'s rig.ts beside the light.
      // `THREE.Box3` has no `lerp`, so the two corners are lerped directly.
      const a = boxOf(ch.from);
      const b = boxOf(to);
      return new THREE.Box3(a.min.clone().lerp(b.min, t), a.max.clone().lerp(b.max, t));
    },
    easeOf(from, to) { return easeBetween(ladder, from, to); },
    /** The REAL audit, from the file that owns the algorithm. Never zeros. */
    audit() {
      const a = auditLadder(ladder);
      return { maxDoublingsPerV: a.maxDoublingsPerV, maxDegPerV: a.maxDegPerV, excludedWindows: a.excludedWindows };
    },
  };

  place(0);
  return rig;
};

/**
 * A PAUSED timeline with one label per chapter at its `t0`, and a single empty tween holding
 * the full path duration so `progress()` maps onto path seconds. The labels are what
 * `Director.track` and the dev scrubber address, so they are real; the tweens that move the
 * world are `cam`'s `timeline/chapters.ts` and there are none here.
 */
export const buildWorldTimeline: BuildWorldTimeline = (world, ladder, parts) => {
  void world; void parts;
  const tl = gsap.timeline({ paused: true });
  const last = ladder.chapters[ladder.chapters.length - 1];
  tl.to({}, { duration: last.t1, ease: 'none' });
  for (const c of ladder.chapters) tl.addLabel(c.id, c.t0);
  return tl;
};
