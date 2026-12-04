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
 * `--r-ease-drift` cubic-bezier(.17, 0, .95, 1). Its START is `kitC`'s (ERRATA 2026-12-04 01:13,
 * see AZ_0 / ELEV_0 below): az −15.4 -> −137 and elevation 8.2 -> 37, where §1.6 wrote −18 -> −137
 * and 10 -> 37. The single-parameter reading is what reproduced §1.6's table from §1.6's start
 * (T 17.7: az −69.36 / elev 21.66 against the tabled −69.4 / 21.7; T 25.6: −103.10 / 29.31 against
 * −103.1 / 29.3); from the 01:13 start the same two rows read az −67.95 / elev 20.65 and
 * −102.39 / 28.80, and every row converges on §1.6's end (−137 / 37 at T 34). Before T 2.4 and
 * after T 34.0 the light is FIXED, which the table's first two and last three rows state.
 *
 * THE AZIMUTH ALONE leaves that parameter between T 20.7 and T 27.57 (AZ_PIN, ERRATA 03:43 c,
 * re-timed by 2026-12-04 22:20): it puts the sun in the board's plane while the board rises
 * (T 21.7), walks the +Z faces' terminator slowly as the board LOCKS (T 24.2 – 24.6), is held from
 * T 25.6 across the rest of K3's hold and the close of feed cut 4c, and rejoins the drift on the
 * frame the cut replaces the camera. The elevation never leaves it.
 */
import * as THREE from 'three';
import { CUT_SETKEY_P, cubicBezier } from '../timeline/ladder';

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
 * the +Z faces' terminator there: N·L = −cos(el)·cos(az) passes 0.105 – 0.125 at az −96.7 … −98.0
 * (el 25 – 27°), which the unpinned drift reaches at T 24.33 – 24.63. The board, the gate posts and
 * the printer's face all flipped from world ink to paper behind the Auditor's head while the
 * camera stood still.
 *
 * RE-TIMED (cam6, ERRATA 2026-12-04 22:20 "Colour pop": "the sun's crossing of the board's plane
 * happens while the board moves (T 21.0 – 22.2) or as it locks (T 24.2 – 24.6), never across a
 * held frame; one wheel notch never flips the gate and board from violet shade to lit paper").
 * Two events, both functions of the azimuth alone at these elevations:
 *   (1) THE PLANE. At az −90° the sun has no z component (`sunDirection`), so it lies in the plane
 *       of every ±Z face — the board, the gate, the printer's face, the hanging TRADE CALL decal —
 *       and those faces swap their own shadow for form shade IN ONE FRAME (rendered at 1440 × 900:
 *       the decal goes paper -> violet and the board face L* 20.4 -> 26.6 between two frames
 *       0.05 T apart). The drift reaches it at drift time `AZ_PLANE_DRIFT_T` = 22.787.
 *   (2) THE TERMINATOR. The +Z faces' mix, smoothstep(.105, .125) of N·L, takes the gate and the
 *       board from violet shade to lit paper at az −96.7 … −98.0 (drift 24.33 – 24.63).
 * 03:43 c's clock put (1) at T 21.52, inside the board's rise, but walked (2) at T 22.33 – 23.04,
 * after the board had stopped (22.2), on the 'Priced at the mark' card. Now (1) is pinned to
 * T `plane.T` = 21.7, mid-rise (chapters.ts's smoothstep rise is at u .58, 1.46 × its mean rate), and (2)
 * walks AS THE BOARD LOCKS. (2) cannot also happen in the rise: the band stands 3.6 drift-seconds
 * ahead of `lead`, so reaching it by T 22.2 needs ~30°/T of azimuth through 3a's hold-in. Between
 * the two the +Z faces sit in shade (0 < N·L < .105) and nothing switches.
 *
 * The azimuth reads the drift at its own clock (`azimuthClock`), in four parts:
 *
 *   - `lead … t0`, camera move 3a, K3's hold-in and the lock (K2's hold ends at `lead`, so K2 is
 *     untouched). The clock runs AHEAD of T to reach `AZ_PLANE_DRIFT_T` at `plane.T` (slope
 *     `plane.slope` there; 0.22 / 0.80 / 1.63° ahead of the drift at T 20.85 / 21.0 / 21.15, while
 *     the camera is still and the board has not yet moved), then slows to reach `band[0]` at
 *     `dwell[0]`, walks the band at 0.47 of the drift's rate until `dwell[1]`, and settles on `at`
 *     by `t0` (monotone, C1 at all five joints). Peak azimuth rate 10.80°/T at T 21.30, in the
 *     rise (03:43 c's hurry: 14.04°/T at T 21.41). Modelled on N·L, the +Z mix runs 10 / 50 / 90 %
 *     at T 24.180 / 24.390 / 24.575, inside the lock's 24.2 – 24.6 but for its first 0.02 T (118 px
 *     at 1440 × 900; N·L .105 -> .125 over T 24.036 – 24.684), and the most any 72 px wheel notch
 *     carries is 53 % of it. As RENDERED on `/?shot=1` at 1440 × 900 (the board face's mean L*,
 *     $SCR/out/cam6/lt, T 21 – 25 every 0.05): (1) between T 21.65 and 21.70, the board mid-rise;
 *     (2) 10 / 50 / 90 % at T 24.213 / 24.421 / 24.586 (112 px), the worst 72 px notch carrying
 *     58 %; no other step over the whole sweep. Before (03:43 c): (1) between T 21.50 and 21.55,
 *     (2) at T 22.539 / 22.756 / 22.944 on a still board (121 px, worst notch 55 %).
 *   - `t0 … cut`, the rest of K3's hold AND the close of feed cut 4c. The azimuth is HELD at the
 *     value the drift has at `at` (T 25.6, §1.6's own table row: the lit side, 4.4° past the band;
 *     the +Z faces keep N·L ≥ 0.184). `t0` = `at`, so the clock has caught T up exactly where the
 *     hold begins. The elevation is not pinned: it stays on the drift.
 *   - `cut`. Feed cut 4c replaces the camera at `CUT_SETKEY_P` of T 27.0 – 28.2, on a frame whose
 *     hole is under 2 px (DESIGN §3.5), and the azimuth rejoins the drift ON THAT FRAME: a step of
 *     8.7°, drawn by no pixel. kitC4's first release eased back over T 27.0 – 28.2, but the window
 *     is shut only for T 27.54 – 27.66, so 37 % of that 11.5° catch-up swung K3's shadows as its
 *     window closed and 49 % swung K4's as its window opened, at up to 13.3°/T. Now K3 keeps one
 *     azimuth from T 25.6 for as long as it is on screen and K4 opens on the drift.
 *   - Outside `lead … cut` nothing moves: `azimuthClock(T) = T`.
 *
 * `band` is the drift time of the +Z terminator, 24.33 – 24.63 at the elevations of T 24.0 – 24.6,
 * with 0.02 of margin each side, so the whole mix lies on the slow stretch. Previous (03:43 c):
 * no plane knot, dwell [22.2, 23.5], band [24.25, 24.8], t0 24.0. The sun differs from it only on
 * T 20.701 – 25.599: every other key's hold (K0 – K2, K4 – K7, and K3 from T 25.6) is unchanged.
 */
export const AZ_PIN = {
  lead: 20.7,
  /** The clock reads `AZ_PLANE_DRIFT_T` (azimuth −90°: the sun in the board's plane) at path time `T`, with slope `slope`. */
  plane: { T: 21.7, slope: 1.8 },
  dwell: [24.0, 24.72],
  band: [24.31, 24.65],
  t0: 25.6,
  at: 25.6,
  /** Feed cut 4c's setKey frame: `Chapter 4c`'s t0 + CUT_SETKEY_P × (t1 − t0) = 27.57, on both artboards. */
  cut: 27.0 + CUT_SETKEY_P * (28.2 - 27.0),
} as const;

/** `--r-ease-drift`, DESIGN §1.6: peak rate 1.147 × mean at 73.4 % of the segment. */
export const DRIFT_EASE: readonly [number, number, number, number] = [0.17, 0, 0.95, 1];

export function driftEase(t: number): number {
  return cubicBezier(DRIFT_EASE[0], DRIFT_EASE[1], DRIFT_EASE[2], DRIFT_EASE[3], t);
}

/** The drift's azimuth at drift time `t` (no pin). */
function driftAzimuth(t: number): number {
  return AZ_0 + (AZ_1 - AZ_0) * driftEase(Math.min(Math.max((t - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
}

/**
 * The drift time at which the unpinned azimuth reaches −90°: the sun's direction has no z
 * component there (`sunDirection`), so it lies IN the plane of every ±Z face — the board, the gate,
 * the printer's face, the hanging decals — and those faces swap their own shadow for form shade in
 * one frame. 22.7868 (bisection; the drift's azimuth is monotone).
 */
export const AZ_PLANE_DRIFT_T: number = (() => {
  let lo = DRIFT_T0;
  let hi = DRIFT_T1;
  for (let i = 0; i < 60; i += 1) {
    const m = (lo + hi) / 2;
    if (driftAzimuth(m) > -90) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
})();

/** Cubic Hermite from (0, p0) to (1, p1) with end slopes m0, m1 (per unit s). */
function hermite(s: number, p0: number, p1: number, m0: number, m1: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1;
}

/**
 * The drift time the AZIMUTH reads at path time `T` (AZ_PIN): `T` itself up to `lead` and from
 * `cut`; ahead of `T` across 3a on four C1 spans — Hermite `lead → plane.T` (slope 1, then
 * `plane.slope`, through `AZ_PLANE_DRIFT_T`), Hermite `plane.T → dwell[0]` (to `band[0]` at the
 * dwell's slope), the dwell's straight walk, Hermite `dwell[1] → t0` (to `at`, slope 0); `at` from
 * `t0` until `cut`. Monotone, and continuous everywhere but `cut`, where it steps from `at` up to
 * `cut` with the camera.
 */
export function azimuthClock(T: number): number {
  const { lead, plane, dwell, band, t0, at, cut } = AZ_PIN;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  const slow = (band[1] - band[0]) / (dwell[1] - dwell[0]);
  if (T < plane.T) {
    const L = plane.T - lead;
    return hermite((T - lead) / L, lead, AZ_PLANE_DRIFT_T, L, plane.slope * L);
  }
  if (T < dwell[0]) {
    const L = dwell[0] - plane.T;
    return hermite((T - plane.T) / L, AZ_PLANE_DRIFT_T, band[0], plane.slope * L, slow * L);
  }
  if (T <= dwell[1]) return band[0] + slow * (T - dwell[0]);
  const L = t0 - dwell[1];
  return hermite((T - dwell[1]) / L, band[1], at, slow * L, 0);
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
