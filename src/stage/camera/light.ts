/**
 * src/stage/camera/light.ts — the one sun, its one long drift, and the shadow fit. Owner `cam`.
 *
 * DESIGN §1.6 (azimuth/elevation convention, the drift and its table) and §3.4 (the per-key
 * AABB, the texel snap and the shadow-update gate). The drift lives here rather than in a world
 * because §3.4's shadow fit is derived from the camera key's AABB and the sun direction
 * together, and `stub/camera.ts:89` records that the snap "belongs in `cam`'s rig.ts beside the
 * light".
 *
 * ONE EASED PARAMETER DRIVES BOTH ANGLES. §1.6's segment runs T 2.4 -> 34.0 on
 * `--r-ease-drift` cubic-bezier(.17, 0, .95, 1), az −18 -> −137 and elevation 10 -> 37. That
 * single-parameter reading reproduces §1.6's table: at T 17.7 it gives az −69.36 / elev 21.66
 * against the tabled −69.4 / 21.7, and at T 25.6 az −103.10 / elev 29.31 against −103.1 / 29.3.
 * Before T 2.4 and after T 34.0 the light is FIXED, which the table's first two and last three
 * rows state.
 */
import * as THREE from 'three';
import { cubicBezier } from '../timeline/ladder';

/** DESIGN §1.6's segment. */
export const DRIFT_T0 = 2.4;
export const DRIFT_T1 = 34.0;
/**
 * −13, not §1.6's −18: ERRATA 2026-12-03 21:26 lets the azimuth move within ±5° to place the sun
 * disc, and at −18 the disc was cut by K0's left frame edge at 1280, 1366 and 1440 wide (centre
 * CSS x 45 of 1440). At −13 it sits wholly inside the frame at all four desktop artboards (left
 * margin 230–399 CSS px). Changed by kitC3 as the one declared constant; the drift still ends at
 * AZ_1, and the loader sweep's end (DESIGN §1.6 "az +6° → −18°") must follow it.
 */
export const AZ_0 = -13.0;
export const AZ_1 = -137.0;
export const ELEV_0 = 10.0;
export const ELEV_1 = 37.0;

/** `--r-ease-drift`, DESIGN §1.6: peak rate 1.147 × mean at 73.4 % of the segment. */
export const DRIFT_EASE: readonly [number, number, number, number] = [0.17, 0, 0.95, 1];

export function driftEase(t: number): number {
  return cubicBezier(DRIFT_EASE[0], DRIFT_EASE[1], DRIFT_EASE[2], DRIFT_EASE[3], t);
}

/** The sun's azimuth and elevation in degrees at path time `T` (DESIGN §1.6). */
export function sunAt(T: number): { azDeg: number; elevDeg: number } {
  const x = (T - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0);
  const k = driftEase(Math.min(Math.max(x, 0), 1));
  return { azDeg: AZ_0 + (AZ_1 - AZ_0) * k, elevDeg: ELEV_0 + (ELEV_1 - ELEV_0) * k };
}

/**
 * DESIGN §1.6's convention: azimuth = `atan2(x, −z)` of the direction TOWARD the sun, 0°
 * behind the printer and −90° from −X; elevation from the ground. Same formula as
 * `materials/InkPaperMaterial.ts`'s `sunDirection`, which is the one `mat` ships; this is the
 * light rig's own copy of the inverse, not a second convention.
 */
export function sunDirection(azDeg: number, elevDeg: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azDeg);
  const el = THREE.MathUtils.degToRad(elevDeg);
  const c = Math.cos(el);
  return new THREE.Vector3(c * Math.sin(az), Math.sin(el), -c * Math.cos(az)).normalize();
}

/** The sun direction at path time `T`, toward the sun. */
export function sunDirectionAt(T: number): THREE.Vector3 {
  const { azDeg, elevDeg } = sunAt(T);
  return sunDirection(azDeg, elevDeg);
}

export interface OrthoFit {
  /** Light-space bounds, snapped to whole texels. */
  left: number; right: number; bottom: number; top: number; near: number; far: number;
  /** The light-space texel size in metres, both axes equal by construction. */
  texel: number;
  /** Where the light sits, and what it looks at: the box centre pulled back along the sun. */
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/**
 * DESIGN §3.4: "The light-space ortho box is the AABB's bounds in light space, SNAPPED TO WHOLE
 * TEXELS, which is what stops the shadow edge crawling as the box lerps."
 *
 * The world AABB is NOT snapped — it cannot be, because a world-axis box has no fixed relation
 * to the light's axes. The snap is applied here, in light space, where one texel is a constant
 * length, and the ortho bounds are widened outward to the next whole texel on every side. The
 * box is square (the longer extent wins both axes) so one `texel` figure describes both.
 */
export function fitShadow(box: THREE.Box3, sunDir: THREE.Vector3, res: number): OrthoFit {
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = 0.5 * Math.hypot(size.x, size.y, size.z);
  const dist = Math.max(radius * 2, 1);
  const position = centre.clone().add(sunDir.clone().multiplyScalar(dist));

  // Light space: look from `position` at `centre`, up (0,1,0) unless the sun is overhead.
  const up = Math.abs(sunDir.y) > 0.999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const view = new THREE.Matrix4().lookAt(position, centre, up).setPosition(position).invert();

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i += 1) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    v.applyMatrix4(view);
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    minZ = Math.min(minZ, -v.z); maxZ = Math.max(maxZ, -v.z);
  }

  // One square extent for both axes, then snapped outward to whole texels.
  const extent = Math.max(maxX - minX, maxY - minY);
  const texel = extent / res;
  const snapLo = (x: number) => Math.floor(x / texel) * texel;
  const snapHi = (x: number) => Math.ceil(x / texel) * texel;
  return {
    left: snapLo(minX), right: snapHi(minX + extent),
    bottom: snapLo(minY), top: snapHi(minY + extent),
    near: Math.max(0.05, snapLo(minZ)), far: snapHi(maxZ),
    texel,
    position,
    target: centre,
  };
}

/**
 * DESIGN §3.4's shadow-update gate: `renderer.shadowMap.autoUpdate = false`, and `needsUpdate`
 * is set only when |ΔT| > 0.004 path-s OR the fitted box has moved by more than one texel.
 * During a still hold the map is not re-rendered at all.
 */
export const SHADOW_T_EPS = 0.004;

export function shadowNeedsUpdate(prev: { T: number; fit: OrthoFit } | null, T: number, fit: OrthoFit): boolean {
  if (!prev) return true;
  if (Math.abs(T - prev.T) > SHADOW_T_EPS) return true;
  const moved = Math.max(
    Math.abs(fit.left - prev.fit.left), Math.abs(fit.right - prev.fit.right),
    Math.abs(fit.bottom - prev.fit.bottom), Math.abs(fit.top - prev.fit.top),
  );
  return moved > fit.texel;
}

/** DESIGN §1.6's values. The shade side is the world ink of §1.7; there is no ambient term. */
export const SUN_COLOR = 0xfffdf6;
export const SUN_INTENSITY = 1.0;
export const SHADOW_BIAS = -0.0004;
export const SHADOW_NORMAL_BIAS = 0.02;
