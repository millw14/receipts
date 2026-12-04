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
 * THE SUN'S START, SOLVED FOR THE K0 WINDOW (ERRATA 2026-12-04 01:13, amending 12-03 21:26). The two
 * constants are `kitC`'s; the drift still ends at AZ_1 / ELEV_1, so every later key converges on
 * §1.6's light.
 *
 * AZ_0 −15.4, not §1.6's −18. At −18 the 2.2° disc is cut by the LEFT edge of every K0 hole at
 * every elevation: box x −23.7 … 100.5 against a hole edge of 48 at 1440 × 900 (L margin −0.57
 * diameters at 16:10, −0.06 at 16:9). The margin reaches +0.5 diameters at az −15.65; −15.4
 * leaves 0.64 (78 CSS px at 1440). 01:13 allows ±5°.
 *
 * ELEV_0 8.2, not §1.6's 10, AND NOT THE ≤ 4.05° THE HERO HOLE WOULD NEED. 01:13 asks for the disc
 * wholly inside the K0 hole with ≥ 0.5 diameter of margin. The hero hole's top is 26 cells down, so
 * that needs ELEV_0 ≤ 4.05° (1366 × 768 and 1920 × 1080; ≤ 4.48° at 16:10) — and the InkPaper law's
 * terminator is `smoothstep(0.105, 0.125, N·L)`, which puts every sky-facing flat (the ground, the
 * tape, the desk top) in FULL SHADE below sin⁻¹(0.105) = 6.03° and fully lit only from
 * sin⁻¹(0.125) = 7.18°. Rendered at 3.9°, the whole K0 ground and tape drew in world ink. No
 * ELEV_0 meets both, so this is the best solution, reported for a re-ruling:
 *   - HERO state (hole top 26 cells): the disc is wholly ABOVE the hole, under the DOM paper, by
 *     20.2 / 36.7 / 22.9 / 51.6 CSS px at 1280 × 800 / 1366 × 768 / 1440 × 900 / 1920 × 1080
 *     (wholly above needs ELEV_0 ≥ 7.79°) — never a cut disc at rest;
 *   - NAV state (hole top 7 cells, from V 0.8 and the start of 1a): the disc is wholly INSIDE the
 *     hole with 0.640 / 0.706 / 0.640 / 0.707 diameters of margin at the same four (the disc is
 *     48–68 CSS px per degree, so ≥ 0.5 holds up to ELEV_0 ≈ 8.6°), where az −18 / el 10 drew a
 *     half disc in the hole's top-left corner (road art MAJOR);
 *   - BETWEEN the two the window opens and its top edge slides up across the disc (at V 0.45 the
 *     edge is 41 px into the 122 px disc at 1440 × 900; by V 0.6 the disc is clear by 0.50
 *     diameters at all four): a moving reveal, which any disc inside the nav hole and above the
 *     hero hole has;
 *   - sin 8.2° = 0.143, so the flats are lit with 1.0° to spare.
 * All of it measured on `/?shot=1` (kitC4); the loader sweep's end (DESIGN §1.6
 * "az +6° → −18°") reads AZ_0 through `sunAt(0)` and follows it.
 */
export const AZ_0 = -15.4;
export const AZ_1 = -137.0;
export const ELEV_0 = 8.2;
export const ELEV_1 = 37.0;

/**
 * THE PINNED-AZIMUTH WINDOW (ERRATA 2026-12-04 03:43 c). The drift's peak rate (1.147 × mean at
 * 73.4 % of the segment, T 25.6) falls inside beat 3's hold, T 24 – 27, and the azimuth crossed
 * the +Z faces' terminator there: N·L = −cos(el)·cos(az) passes 0.105 – 0.125 at az −96.8 … −98.2
 * (el 27 – 30°), i.e. at T 24.3 – 24.7. The board, the gate posts and the printer's face all
 * flipped from world ink to paper behind the Auditor's head while the camera stood still.
 *
 * Across `t0 … t1` the azimuth is HELD at the value the drift has at `at` (T 25.6, §1.6's own
 * table row: the lit side, 4.2° past the band). It runs ahead from `lead` (the end of K2's hold,
 * so K2 is untouched) on a C1 curve, so the flip now happens at T ≈ 22.9, inside camera move 3a,
 * and it rejoins the drift at `release` (K4's first frame) through feed cut 4c, whose window is
 * shut. The ELEVATION is not pinned: it stays on the drift. Outside `lead … release` nothing moves.
 */
export const AZ_PIN = { lead: 20.7, t0: 24.0, t1: 27.0, release: 28.2, at: 25.6 } as const;

/** `--r-ease-drift`, DESIGN §1.6: peak rate 1.147 × mean at 73.4 % of the segment. */
export const DRIFT_EASE: readonly [number, number, number, number] = [0.17, 0, 0.95, 1];

export function driftEase(t: number): number {
  return cubicBezier(DRIFT_EASE[0], DRIFT_EASE[1], DRIFT_EASE[2], DRIFT_EASE[3], t);
}

/** Cubic Hermite from (0, p0) to (1, p1) with end slopes m0, m1 (per unit s). */
function hermite(s: number, p0: number, p1: number, m0: number, m1: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
}

/**
 * The drift time the AZIMUTH reads at path time `T`: `T` itself outside AZ_PIN's window, `at`
 * across the pin, and a monotone C1 blend on either side (slope 1 where it leaves and rejoins the
 * drift, slope 0 where it meets the pin).
 */
export function azimuthClock(T: number): number {
  const { lead, t0, t1, release, at } = AZ_PIN;
  if (T <= lead || T >= release) return T;
  if (T < t0) return hermite((T - lead) / (t0 - lead), lead, at, t0 - lead, 0);
  if (T <= t1) return at;
  return hermite((T - t1) / (release - t1), at, release, 0, release - t1);
}

/** The sun's azimuth and elevation in degrees at path time `T` (DESIGN §1.6, AZ_PIN). */
export function sunAt(T: number): { azDeg: number; elevDeg: number } {
  const k = (t: number) => driftEase(Math.min(Math.max((t - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
  return {
    azDeg: AZ_0 + (AZ_1 - AZ_0) * k(azimuthClock(T)),
    elevDeg: ELEV_0 + (ELEV_1 - ELEV_0) * k(T),
  };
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
