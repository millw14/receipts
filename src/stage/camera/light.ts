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
 * THE AZIMUTH ALONE leaves that parameter between T 17.7 and T 27.57 (AZ_PIN, ERRATA 03:43 c,
 * re-timed by 2026-12-04 22:20 and 2026-12-05 05:15): it puts the sun in the board's plane while the board is visibly
 * rising and the camera moves (T 21.375), walks the +Z faces' terminator slowly once the board
 * stands (T 22.25 – 23.3, on the 3a move's frames), is held from T 24.0 across the rest of K3's
 * hold and the close of feed cut 4c, and rejoins the drift on the frame the cut replaces the
 * camera. The elevation never leaves it.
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
 * Two events, both functions of the azimuth at these elevations:
 *   (1) THE PLANE. At az −90° the sun has no z component (`sunDirection`), so it lies in the plane
 *       of every ±Z face — the standing board, the gate, the printer's face, the hanging TRADE CALL
 *       panel. inkpaper.glsl's law is binary there: `back = 1 − step(0, N·L)` takes every +Z face
 *       from 0.62 × its shade to its shade, and the backlit glow (`uGlow * back`) goes out, IN ONE
 *       FRAME (rendered at 1440 × 900 on this clock, T 21.24 → 21.26: the TRADE CALL panel's paper
 *       L* 89.3 → 37.9 and the gate's legs +5.6 / +6.0, the camera moving 0.30 m a frame and the
 *       board 25° short of upright; the board's own face and posts step +5 – 6 L* at T 21.40 →
 *       21.42, as its hinge closes its last 3°). The drift reaches it at drift time
 *       `AZ_PLANE_DRIFT_T` = 22.787. Nothing here can soften a step the shader draws; the clock
 *       can only choose the frame, and puts it where the board and the camera both move.
 *   (2) THE TERMINATOR. The +Z faces' mix, smoothstep(TERMINATOR, + TERMINATOR_WIDTH) of N·L
 *       (inkpaper.glsl: .105 – .125), takes the gate and the board from violet shade to lit paper.
 *       It is only 1.27° of azimuth wide: walked at the drift's own rate it flips in 0.3 T.
 * The board's rise: `chapters.ts` drives `setRaise(overshoot(u, 0.12))` over T 21.0 – 22.2, and
 * kit/board.ts CLAMPS the raise to [0, 1], so the panel swings up and stops — upright from T 21.43
 * (rendered hinge 0.0122 rad at 21.42, 0 at 21.44) and still until the lock at T 24.2. While it
 * rises its face leans back, N·L = −sin θ · sin(el) + cos θ · N·L(+Z) under the +Z faces', so it
 * flips (from back to shade, and later to lit) only behind them; once upright it is a +Z face.
 *
 * SO (polish r2): (1) falls in the visible rise, on the 3a move; (2) is walked once the board
 * stands, on the 3a move's frames, slowly enough that a 72 px notch carries at most a third of
 * the change in L*:
 *
 *   - `lead … hold.T` (T 17.7 – 21.15, cam7, ERRATA 2026-12-05 05:15 "Sun across K2's held frames":
 *     "the azimuth rate over 2b (T 17.7 – 20.7) stays ≤ 6 deg/T, the run-up moved onto 3a's moving
 *     frames, within kitA's 14.2 deg/T bound"): the clock leaves the drift at 2b's first frame (T
 *     17.7, the earliest kitA's horizon.test.ts allows: the identity is pinned there) and runs K2's
 *     whole hold and 3a's still hold-in at 5.96°/T at most (the drift's own 4.3°/T; polish r2 ran
 *     8.49°/T at T 20.64), arriving at az −87.4° with slope 1.3 as the camera leaves K2 (T 21.15).
 *     2b turns 16.9° (polish r2 17.8°), the hold-in 2.6° (3.5°).
 *   - `hold.T … plane.T` (T 21.15 – 21.375): the rest of the run-up, on 3a's moving frames, reaching
 *     `AZ_PLANE_DRIFT_T` at `plane.T` = 21.375 — the camera moving (3a's move runs T 21.15 – 23.40 on
 *     desktop, 21.11 – 23.45 on mobile) and the board 6.0° short of upright (still rising, ≥ 5 % of
 *     the rise left: upright at 21.43); with the lead pinned at 17.7 an earlier plane pushes 2b over
 *     6°/T (21.25 needs 15°/T on the move).
 *   - `plane.T … settle.T … walk[0]` (T 21.375 – 22.25): on to the terminator's near edge, through
 *     the shaping knot `settle` (az −94° at T 21.9), 12.94°/T at most (the clock's fastest, at T
 *     21.30, under kitA's 14.2), all on moving frames. THIS IS mat7's +Z BAND (inkpaper.glsl, ERRATA
 *     2026-12-05 05:15 "+Z panel pop": `back` blends over N·L −0.01 → 0.10 on flat faces): it runs
 *     T 21.32 – 22.17, 0.85 T of the 3a move (cam7 r0: 21.31 – 21.92, 0.61 T; df2167e 21.16 – 21.90),
 *     and `settle` slows the clock through the band's middle, where its smoothstep is steepest: the
 *     worst 0.02 V frame at 1440 carries 9.2 % of the band (cam7 r0 15.7 %, df2167e 13.7 %), the worst
 *     0.05 V frame at 390 20.9 % (35.1 %, 31.1 %), over every frame phase (scr/tools/solve.mjs's
 *     "cam7 × mat7" row). Polish r1 (cam7) moved the walk 0.25 T later to buy it (the verifier's
 *     option). The board is upright 0.82 T before the walk.
 *   - `walk` (T 22.25 – 23.3): THE WALK. The +Z mix is driven straight, not the azimuth: `walkMix`
 *     eases in and out quadratically over `ease` of the span and is linear between, so the L*
 *     rises at 1 / (1 − ease) of its mean rate at most — a smoothstep walked at a constant azimuth
 *     rate peaks at 1.5 × — and the clock is solved back from it (N·L → azimuth → drift time) at
 *     T's own elevation. The quadratic ends keep the clock C1 at both joints (an exactly linear
 *     mix needs an infinitely fast azimuth at the band's edges). The gate and the standing board
 *     flip together: 10 / 50 / 90 % at T 22.40 / 22.78 / 23.15, a 72 px notch at most 25.4 % of it
 *     (WALK_L), and at most 30.3 % for any shade / lit pair the frames show on the +Z faces (gate
 *     leg 38.5 → 80, posts 37.5 → 74 and 39.5 → 70.5, the TRADE CALL paper 29 → 94.8) — under the
 *     third per notch (the 1.3 T walk of cam6 / cam7 r0 read 20.5 % / 24.7 %; its 0.25 T went to
 *     mat7's band above).
 *   - `walk[1] … t0` (T 23.3 – 24.0): on to `at` (§1.6's T 25.6 row, 4.5° past the band: the +Z
 *     faces keep N·L ≥ 0.18), arriving with slope 0 at T 24.0, 03:43 c's own t0: the camera lands on
 *     K3 at 23.40 and the sun eases out 3.8° over the next 0.6 T (03:43 c: 3.6°). The azimuth is
 *     HELD from there across the rest of K3's hold, the lock at T 24.2 – 24.6 and the close of
 *     feed cut 4c.
 *   - `cut`. Feed cut 4c replaces the camera at `CUT_SETKEY_P` of T 27.0 – 28.2, on a frame whose
 *     hole is under 2 px (DESIGN §3.5), and the azimuth rejoins the drift ON THAT FRAME: a step of
 *     8.7°, drawn by no pixel. kitC4's first release eased back over T 27.0 – 28.2, but the window
 *     is shut only for T 27.54 – 27.66, so 37 % of that 11.5° catch-up swung K3's shadows as its
 *     window closed and 49 % swung K4's as its window opened, at up to 13.3°/T. Now K3 keeps one
 *     azimuth for as long as it is on screen once the sun has eased out, and K4 opens on the drift.
 *   - Outside `lead … cut` nothing moves: `azimuthClock(T) = T`. The elevation is never pinned.
 *
 * WHY THE WALK IS NOT INSIDE T 21.0 – 22.2. With the plane on a moving frame (0.05 T into the
 * move, ≥ 21.20) and the azimuth under kitA's 14.2°/T, the sun needs ≥ 0.48 T from the plane to
 * the walk's 10 % point (6.8° of azimuth), so 10 → 90 % would have ≤ 0.52 T before 22.2 — 36.8 %
 * of the flip in one notch even walked L*-linearly (light.test.ts, solve.mjs). The walk therefore runs after the rise, on the camera's
 * move: never across a held frame.
 *
 * Every span between the knots is a smooth trapezoid in the clock's rate (`ramp` of the span to
 * ease in, a constant cruise, `ramp` to ease out; smoothstep ramps), so the clock is C2 at the
 * knots, C1 at the walk's two joints, and turns no faster than the span needs: 12.94°/T at most
 * (kitA's horizon.test.ts bounds it at 14.2°/T; cam7 r0 13.65°/T; polish r2 10.7°/T with 8.5°/T on K2's held frames,
 * 03:43 c 14.04°/T, polish r1 36.4°/T).
 *
 * `dwell` is the walk padded by `pad` on each side, the slow window kitA's test reads: the
 * terminator's crossing (`walk`, mix 0 → 1) lies strictly inside it, and `band` is the clock at
 * its ends.
 *
 * Previous: cam7 r0 (6d0e775) plane 21.36 / 3.0, settle 21.56 / −92° / 2.6, walk [22.0, 23.3] (mat7's
 * band on 0.61 T of the move); polish r2 (cam6, df2167e) lead 19.2, plane 21.25 / 1.6, settle 21.45 / −91.6° / 2.4,
 * the same walk (2b at up to 8.49°/T); polish r2's first cut plane 21.5 (the board already upright), walk [22.28, 23.33]
 * (30.9 % in one notch on the rendered posts);
 * polish r1 lead 20.0, plane 21.02 / 6.0, walk [21.26, 22.34] in the rise, t0 23.45 (the plane on
 * still frames, 36.4°/T); the first 22:20 cut lead 20.7, plane 21.7 / 1.8, dwell
 * [24.0, 24.72] as the board locked, t0 25.6; 03:43 c no plane knot, dwell [22.2, 23.5], band
 * [24.25, 24.8], t0 24.0.
 */
const PIN = {
  lead: 17.7,
  /** The end of K2's held frames (3a's move leaves at T 21.15): azimuth `az` at path time `T`, slope `slope`. */
  hold: { T: 21.15, az: -87.4, slope: 1.3 },
  /** The clock reads `AZ_PLANE_DRIFT_T` (azimuth −90°: the sun in the ±Z faces' plane) at path time `T`, with slope `slope`. */
  plane: { T: 21.375, slope: 2.5 },
  /** A shaping knot past the plane: azimuth `az` at path time `T`, slope `slope`. */
  settle: { T: 21.9, az: -94.0, slope: 1.5 },
  /** The walk of the +Z terminator, path time: the mix 0 at `walk[0]`, 1 at `walk[1]`. */
  walk: [22.25, 23.3],
  /** The walk's quadratic ease-in and ease-out, as a fraction of `walk`. */
  ease: 0.1,
  /** `dwell` is `walk` widened by this on each side (path time). */
  pad: 0.01,
  /** Each span's two smoothstep ramps, as a fraction of the span. */
  ramp: 0.3,
  t0: 24.0,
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

/**
 * One span of the clock: from (`T0`, `c0`) leaving at slope `v0` to (`T1`, `c1`) arriving at slope
 * `v1`, its rate a SMOOTH TRAPEZOID — a smoothstep ramp from `v0` to the cruise rate over `ramp` of
 * the span, the cruise, and a smoothstep ramp to `v1` over the last `ramp` (the integral of a
 * smoothstep from 0 to x is x³ − x⁴ / 2). The cruise is solved so the span lands on `c1`, which
 * makes the clock C1 at both knots (C2: the ramps leave with zero curvature) at the least peak
 * rate a smooth profile allows. A Hermite between the same knots overshoots its mean rate by a
 * third (03:43 c's 14.04°/T; polish r1's 36.4°/T).
 */
function span(T0: number, T1: number, c0: number, c1: number, v0: number, v1: number, ramp: number) {
  const len = T1 - T0;
  const r = ramp * len;
  const cruise = (c1 - c0 - (r * v0) / 2 - (r * v1) / 2) / (len - r);
  const up = c0 + (r * (v0 + cruise)) / 2;
  const down = up + (len - 2 * r) * cruise;
  const ease = (x: number, a: number, b: number) => r * (a * x + (b - a) * (x * x * x - (x * x * x * x) / 2));
  return {
    cruise,
    at(T: number): number {
      if (T <= T0) return c0;
      if (T < T0 + r) return c0 + ease((T - T0) / r, v0, cruise);
      if (T < T1 - r) return up + (T - T0 - r) * cruise;
      if (T < T1) return down + ease((T - (T1 - r)) / r, cruise, v1);
      return c1;
    },
  };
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

/** The walk's progress at fraction `s` of `walk`: quadratic ease in / out over `ease`, linear between (peak rate 1 / (1 − ease)). */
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

/** The +Z faces' mix the walk asks for at fraction `s` of `walk`: the one whose L* is `walkProgress` of the way from shade to lit. */
export function walkMix(s: number, ease: number = PIN.ease): number {
  const [l0, l1] = WALK_L;
  const y0 = yOfL(l0);
  return (yOfL(l0 + (l1 - l0) * walkProgress(s, ease)) - y0) / (yOfL(l1) - y0);
}

/** The walk's drift time at path time `T` in `walk`: mix -> N·L (the smoothstep inverted) -> azimuth at T's elevation -> drift time. */
function walkClock(T: number): number {
  const [w0, w1] = PIN.walk;
  const m = walkMix((T - w0) / (w1 - w0));
  const u = 0.5 - Math.sin(Math.asin(1 - 2 * m) / 3);
  const nl = TERMINATOR + u * TERMINATOR_WIDTH;
  const az = -Math.acos(Math.min(Math.max(-nl / Math.cos(elevAt(T) * DEG), -1), 1)) / DEG;
  return driftTimeOfAz(az);
}

/** The clock's knots and spans (see the notes above `PIN`). */
const CLOCK = (() => {
  const { lead, hold, plane, settle, walk, ramp, t0, at } = PIN;
  const h = 1e-5;
  const b0 = walkClock(walk[0]);
  const b1 = walkClock(walk[1]);
  const m0 = (walkClock(walk[0] + h) - b0) / h;
  const m1 = (b1 - walkClock(walk[1] - h)) / h;
  const cHold = driftTimeOfAz(hold.az);
  const cSettle = driftTimeOfAz(settle.az);
  return {
    toHold: span(lead, hold.T, lead, cHold, 1, hold.slope, ramp),
    toPlane: span(hold.T, plane.T, cHold, AZ_PLANE_DRIFT_T, hold.slope, plane.slope, ramp),
    toSettle: span(plane.T, settle.T, AZ_PLANE_DRIFT_T, cSettle, plane.slope, settle.slope, ramp),
    toWalk: span(settle.T, walk[0], cSettle, b0, settle.slope, m0, ramp),
    toAt: span(walk[1], t0, b1, at, m1, 0, ramp),
  };
})();

/**
 * The drift time the AZIMUTH reads at path time `T` (AZ_PIN): `T` itself up to `lead` and from
 * `cut`; ahead of `T` across K2's hold and 3a on six spans — `lead → hold.T` (K2's held frames,
 * at most 6°/T), `hold.T → plane.T` (through `AZ_PLANE_DRIFT_T`), `plane.T → settle.T`, `settle.T → walk[0]` (to the walk's start at its
 * slope), the walk (`walkClock`), `walk[1] → t0` (to `at`, slope 0); `at` from `t0` until `cut`.
 * Monotone, and continuous everywhere but `cut`, where it steps from `at` up to `cut` with the
 * camera.
 */
function clockAt(T: number): number {
  const { lead, hold, plane, settle, walk, t0, at, cut } = PIN;
  if (T <= lead || T >= cut) return T;
  if (T >= t0) return at;
  if (T < hold.T) return CLOCK.toHold.at(T);
  if (T < plane.T) return CLOCK.toPlane.at(T);
  if (T < settle.T) return CLOCK.toSettle.at(T);
  if (T < walk[0]) return CLOCK.toWalk.at(T);
  if (T <= walk[1]) return walkClock(T);
  return CLOCK.toAt.at(T);
}

/**
 * THE PIN (see the notes above `PIN`), with `dwell` — `walk` widened by `pad`, the slow window the
 * terminator's crossing lies strictly inside — and `band`, the clock at the dwell's two ends, so
 * `azimuthClock(dwell[i]) === band[i]`.
 */
export const AZ_PIN = (() => {
  const dwell = [PIN.walk[0] - PIN.pad, PIN.walk[1] + PIN.pad] as const;
  return { ...PIN, dwell, band: [clockAt(dwell[0]), clockAt(dwell[1])] as readonly [number, number] } as const;
})();

/** See `clockAt`. */
export function azimuthClock(T: number): number {
  return clockAt(T);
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
