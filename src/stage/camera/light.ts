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
import { TERMINATOR, TERMINATOR_WIDTH } from '../materials/inkpaper.glsl';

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
 *       and those faces swap their own shadow for form shade IN ONE FRAME. The drift reaches it
 *       at drift time `AZ_PLANE_DRIFT_T` = 22.787.
 *   (2) THE TERMINATOR. The +Z faces' mix, smoothstep(TERMINATOR, + TERMINATOR_WIDTH) of N·L
 *       (inkpaper.glsl: .105 – .125), takes the gate and the board from violet shade to lit paper.
 *       It is only 1.27° of azimuth wide: walked at the drift's own rate it flips in 0.3 T.
 *
 * BOTH NOW HAPPEN IN THE BOARD'S RISE (polish r1). The first 22:20 cut put (1) mid-rise and walked
 * (2) as the board LOCKED (T 24.2 – 24.6), but that window is 0.4 T, 120 px at 1440 × 900, so a
 * 72 px notch still carried 56 – 58 % of the flip as rendered (K3's still at 1440 × 900: gate leg
 * 10 / 50 / 90 % at T 24.112 / 24.270 / 24.501, its 10 % on the held board). The rise is 1.2 T, and
 * the camera leaves K2 for K3 inside it (it moves T 21.15 – 23.45), so (1) and (2) both fall on
 * moving frames. Rendered the same way now: gate leg 21.022 / 21.702 / 22.149, worst notch 23.5 %;
 * board posts 21.317 / 21.743 / 22.169 (29.4 %) and 21.284 / 21.736 / 22.180 (27.9 %); every
 * sample still to ±0.5 L* from T 22.36 to 25.7 (light.test.ts grades the model: 25.3 %, ≤ 1/3).
 *
 * The plane must come first (the +Z faces are in form shade between az −90° and the terminator,
 * 6° on), and the walk needs ~1.1 T to keep a notch under a third of the flip, so the run between
 * them is short: 36.4°/T at T 21.10, the clock's fastest. At 1440 × 900 3a's window is still
 * shut there (no stage pixel to T 21.08: the plane at T 21.02 is drawn by none) and opens by T
 * 21.24; at 390 × 844 the window is open (358 × 445) and the board has just started up.
 *
 *   - `lead … plane.T`: the clock runs ahead of T from the last 0.7 T of K2's hold (K2's stop, T
 *     19.2, is untouched; 15.1°/T at most by T 20.7) so the sun reaches the board's plane at
 *     `plane.T`, as the board starts to rise (T 21.0) — a C1 Hermite, slope 1 at `lead`,
 *     `plane.slope` at the plane.
 *   - `plane.T … dwell[0]`: on to the terminator's near edge, `band[0]` (N·L = TERMINATOR at the
 *     elevation of `dwell[0]`), while the camera starts its move.
 *   - `dwell`: THE WALK. The +Z mix is driven straight, not the azimuth: `walkMix` eases in and out
 *     quadratically over `ease` of the span and is linear between, so the mix rises at 1 / (1 −
 *     ease) of its mean rate at most — a smoothstep walked at a constant azimuth rate peaks at 1.5 ×
 *     — and the clock is solved back from it (N·L → azimuth → drift time) at T's own elevation.
 *     The quadratic ends keep the clock C1 at both joints (an exactly linear mix needs an
 *     infinitely fast azimuth at the band's edges). 10 / 50 / 90 % fall inside the rise.
 *   - `dwell[1] … t0`: on to `at` (§1.6's T 25.6 row, 4.5° past the band: the +Z faces keep
 *     N·L ≥ 0.18), arriving with slope 0 as the camera reaches K3 (T 23.45, both ladders). The
 *     azimuth is HELD from there across all of K3's hold and the close of feed cut 4c (the first
 *     22:20 cut still turned it 4.2° over T 24.72 – 25.6, on the held frame).
 *   - `cut`. Feed cut 4c replaces the camera at `CUT_SETKEY_P` of T 27.0 – 28.2, on a frame whose
 *     hole is under 2 px (DESIGN §3.5), and the azimuth rejoins the drift ON THAT FRAME: a step of
 *     8.7°, drawn by no pixel. kitC4's first release eased back over T 27.0 – 28.2, but the window
 *     is shut only for T 27.54 – 27.66, so 37 % of that 11.5° catch-up swung K3's shadows as its
 *     window closed and 49 % swung K4's as its window opened, at up to 13.3°/T. Now K3 keeps one
 *     azimuth from T 23.45 for as long as it is on screen and K4 opens on the drift.
 *   - Outside `lead … cut` nothing moves: `azimuthClock(T) = T`. The elevation is never pinned.
 *
 * Previous (22:20 first cut): lead 20.7, plane 21.7 / 1.8, dwell [24.0, 24.72], band [24.31,
 * 24.65] walked at a constant drift rate, t0 25.6. Before that (03:43 c): no plane knot, dwell
 * [22.2, 23.5], band [24.25, 24.8], t0 24.0.
 */
const PIN = {
  lead: 20.0,
  /** The clock reads `AZ_PLANE_DRIFT_T` (azimuth −90°: the sun in the board's plane) at path time `T`, with slope `slope`. */
  plane: { T: 21.02, slope: 6.0 },
  /** The walk of the +Z terminator, path time: the mix 0 at `dwell[0]`, 1 at `dwell[1]`. */
  dwell: [21.26, 22.34],
  /** The walk's quadratic ease-in and ease-out, as a fraction of `dwell`. */
  ease: 0.12,
  t0: 23.45,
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

const DEG = Math.PI / 180;
/** The drift's elevation at path time `T` (never pinned). */
function elevAt(T: number): number {
  return ELEV_0 + (ELEV_1 - ELEV_0) * driftEase(Math.min(Math.max((T - DRIFT_T0) / (DRIFT_T1 - DRIFT_T0), 0), 1));
}

/** The drift time at which the unpinned azimuth reads `azDeg` (the drift is monotone; bisection on the bezier's y). */
export function driftTimeOfAz(azDeg: number): number {
  const y = Math.min(Math.max((azDeg - AZ_0) / (AZ_1 - AZ_0), 0), 1);
  const [x1, y1, x2, y2] = DRIFT_EASE;
  const axis = (p1: number, p2: number, u: number) => { const v = 1 - u; return 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u; };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 64; i += 1) { const m = (lo + hi) / 2; if (axis(y1, y2, m) < y) lo = m; else hi = m; }
  return DRIFT_T0 + (DRIFT_T1 - DRIFT_T0) * axis(x1, x2, (lo + hi) / 2);
}

/** The walk's progress at fraction `s` of `dwell`: quadratic ease in / out over `ease`, linear between (peak rate 1 / (1 − ease)). */
export function walkProgress(s: number, ease: number = PIN.ease): number {
  const u = Math.min(Math.max(s, 0), 1);
  const k = 1 / (1 - ease);
  if (u < ease) return (k * u * u) / (2 * ease);
  if (u > 1 - ease) return 1 - (k * (1 - u) * (1 - u)) / (2 * ease);
  return k * (u - ease / 2);
}

/**
 * The +Z faces' L* in shade and lit, as rendered at 1440 × 900 (a gate leg's front, K3's still:
 * 28.8 once the sun has crossed the plane, 84.8 lit; the board's posts read 22 – 85). The shader
 * mixes in LINEAR light, so a mix walked straight brightens fast at first in L*: the first cut of
 * this walk carried 33 % of the leg's L* in one notch while its mean was 22 %.
 */
export const WALK_L: readonly [number, number] = [28.8, 84.8];
const yOfL = (L: number) => ((L + 16) / 116) ** 3;

/** The +Z faces' mix the walk asks for at fraction `s` of `dwell`: the one whose L* is `walkProgress` of the way from shade to lit. */
export function walkMix(s: number, ease: number = PIN.ease): number {
  const [l0, l1] = WALK_L;
  const y0 = yOfL(l0);
  return (yOfL(l0 + (l1 - l0) * walkProgress(s, ease)) - y0) / (yOfL(l1) - y0);
}

/** The walk's drift time at path time `T` in `dwell`: mix -> N·L (the smoothstep inverted) -> azimuth at T's elevation -> drift time. */
function walkClock(T: number): number {
  const [d0, d1] = PIN.dwell;
  const m = walkMix((T - d0) / (d1 - d0));
  const u = 0.5 - Math.sin(Math.asin(1 - 2 * m) / 3);
  const nl = TERMINATOR + u * TERMINATOR_WIDTH;
  const az = -Math.acos(Math.min(Math.max(-nl / Math.cos(elevAt(T) * DEG), -1), 1)) / DEG;
  return driftTimeOfAz(az);
}

/** The walk's ends, in drift time, and the clock's slope there (one-sided, the joints are C1). */
const WALK = (() => {
  const [d0, d1] = PIN.dwell;
  const h = 1e-5;
  return {
    b0: walkClock(d0), b1: walkClock(d1),
    m0: (walkClock(d0 + h) - walkClock(d0)) / h,
    m1: (walkClock(d1) - walkClock(d1 - h)) / h,
  };
})();
/**
 * THE PIN (see the notes above `PIN`), with `band`: the drift times of the walk's two ends, N·L =
 * TERMINATOR at `dwell[0]`'s elevation and TERMINATOR + TERMINATOR_WIDTH at `dwell[1]`'s
 * (24.290 / 24.594), so `azimuthClock(dwell[i]) === band[i]`.
 */
export const AZ_PIN = { ...PIN, band: [WALK.b0, WALK.b1] as readonly [number, number] } as const;

/**
 * The drift time the AZIMUTH reads at path time `T` (AZ_PIN): `T` itself up to `lead` and from
 * `cut`; ahead of `T` across K2's hold-out and 3a on four C1 spans — Hermite `lead → plane.T`
 * (slope 1, then `plane.slope`, through `AZ_PLANE_DRIFT_T`), Hermite `plane.T → dwell[0]` (to the
 * walk's start at its slope), the walk (`walkClock`), Hermite `dwell[1] → t0` (to `at`, slope 0);
 * `at` from `t0` until `cut`. Monotone, and continuous everywhere but `cut`, where it steps from
 * `at` up to `cut` with the camera.
 */
export function azimuthClock(T: number): number {
  const { lead, plane, dwell, t0, at, cut } = AZ_PIN;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  if (T < plane.T) {
    const L = plane.T - lead;
    return hermite((T - lead) / L, lead, AZ_PLANE_DRIFT_T, L, plane.slope * L);
  }
  if (T < dwell[0]) {
    const L = dwell[0] - plane.T;
    return hermite((T - plane.T) / L, AZ_PLANE_DRIFT_T, WALK.b0, plane.slope * L, WALK.m0 * L);
  }
  if (T <= dwell[1]) return walkClock(T);
  const L = t0 - dwell[1];
  return hermite((T - dwell[1]) / L, WALK.b1, at, WALK.m1 * L, 0);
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
