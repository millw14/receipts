/**
 * src/stage/camera/rig.ts — `createCameraRig`. Owner `cam`. DESIGN §3.0–§3.5.
 *
 * WHAT THIS ADDS OVER `stub/camera.ts`, which already delegated the interpolation and the audit
 * to `core`'s `timeline/ladder.ts`: §3.3's parallax, §3.4's texel-snapped shadow fit, and the
 * four authored intra-hold refinements of §3.2 (H's ×0.97 dolly, K2's 1.0° pan, K3's 6° tilt,
 * K5's 3 % dolly + 0.8° tilt).
 *
 * A move STARTS on the outgoing hold's end refinement and eases it out (`refinementOn`, cam4
 * polish): dropping it at the chapter boundary popped the frame by up to 28.8 px at V 0.8, 6.9
 * and 12.4. `auditComposite` grades the drawn pose — rates and boundary steps — and `audit()`
 * reports the larger of it and the ladder's.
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
 * DESIGN §3.0's table is defined — with ONE addition (cam4, ERRATA 2026-12-04 01:16 f): the
 * move-1a look waypoint below turns the camera where `cameraAt` does not, so `maxDegPerV` is
 * the larger of the ladder's and `auditWaypoints`' composite (65.84 deg/V at V 1.805 on the
 * shipped knots and cam5's K1, under the crane's 81.49; 1a is the only waypointed move since
 * ERRATA 2026-12-04 18:10 deleted 2a's, whose 66.80 at V 5.205 was the old composite peak).
 * The refinements are measured separately: their own worst
 * contribution over the same sliding windows is 0.0119 doublings/V and 0.5208 deg/V (desktop),
 * two orders of magnitude under both caps, as ladder.ts:376 states. `refinementAt()` is
 * exported so that figure is reproducible without a browser.
 */
import * as THREE from 'three';
import {
  aspectLens, distanceOf, EYE_LINE_MIN_Y, FILM_GAUGE, holeFracY, HUMAN_KEYS, HW_16_10, HW_16_9, KEYS, nearFor, upOf,
} from './keys';
import { fitShadow, sunDirectionAt } from './light';
import {
  auditLadder, cameraAt, chapterAt, cubicBezier, easeBetween, keyAt, remapMove, vOfT,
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

/**
 * cam4 polish, 2026-12-04 (verifier: "scroll pops at V 0.8, 6.9 and 12.4 where a hold's
 * refinement is dropped in one frame"). A hold ends ON its refinement — H dollied to × 0.97,
 * 2b panned 1.0°, 5b dollied 3 % and tilted 0.8° — and the move that follows used to start from
 * the bare key, so the frame jumped by the whole refinement at the chapter boundary (measured
 * through the shipped rig at 1440 × 900: 3.0 % of scale at V 0.8, 1.0° = 25.9 px at V 6.9, 3.0 %
 * and 0.8° at V 12.4). The move now STARTS on the outgoing hold's end refinement and eases it
 * out over the first `CARRY_T` of ITS OWN remapped progress (smootherstep, zero slope at both
 * ends), applied about the ladder's look point exactly as a hold applies it. Progress, not
 * scroll: the release then rides the move's own motion — it is held through the move's opening
 * dwell and never runs against it (H's 3 % dolly-in is given back while the dive is already
 * closing 4.3 doublings, so the distance falls monotonically). Nothing is added at a cut (the
 * shut window hides it) or where the outgoing hold has none. `rig.audit()` grades the composite.
 */
export const CARRY_T = 0.25;
type LadderArg = Parameters<typeof cameraAt>[0];

/** The refinement in force at scroll `V`: a hold's own, or the outgoing hold's eased out on a move. */
export function refinementOn(ladder: LadderArg, V: number): Refinement {
  const s = ladder.at(V);
  const ch = chapterAt(ladder, V);
  if (ch.cut) return NO_REFINEMENT;
  if (!ch.from) return refinementAt(s.chapter, s.p, s.T);
  const prev = ladder.chapters[ladder.chapters.indexOf(ch) - 1];
  if (!prev || prev.cut || prev.from || prev.to !== ch.from) return NO_REFINEMENT;
  const end = refinementAt(prev.id, 1, prev.t1);
  if (end.dolly === 1 && end.panDeg === 0 && end.tiltDeg === 0) return NO_REFINEMENT;
  const u = clamp01(remapMove(s.p, ch.v1 - ch.v0) / CARRY_T);
  const w = 1 - u * u * u * (u * (u * 6 - 15) + 10);
  if (w <= 0) return NO_REFINEMENT;
  return { dolly: 1 + (end.dolly - 1) * w, panDeg: end.panDeg * w, tiltDeg: end.tiltDeg * w };
}

// ---------------------------------------------------------------------------
// ERRATA 2026-12-03 21:17, amended 2026-12-04 01:16 (f) — the move-1a LOOK WAYPOINT
// ---------------------------------------------------------------------------

/**
 * 21:17: "Move 1a: an intermediate look waypoint so the print station (road T ≈ 2.4) enters the
 * frame by V 1.8 and the blank hanging face covers ≤ 40 % of the frame at V 2.0."
 * 01:16 (f): "The 1a waypoint is LOOK-ONLY, aimed along the paper's travel toward the print
 * front, so the face covers ≤ 40 % at V 2.0 and 2.5 and the emerging print is in frame."
 *
 * LOOK-ONLY: the camera's POSITION, focal length and distance are the ladder's own. The
 * waypoint is a yaw / pitch OFFSET of the view direction, in degrees, as a curve over the
 * move's remapped progress t — yaw about world up (`yawDeg` ADDS to the heading
 * atan2(fwd.x, fwd.z); the dive looks toward −z, heading ≈ π, so the knots' NEGATIVE yaw turns
 * the view toward +x, down the paper's travel), pitch about the camera's right (negative looks
 * down), no roll. cam3's first version translated the camera WITH its look, which sank the dive 2.5 m
 * toward the hanging paper (road's art BLOCKER "plunges into a blank white wall").
 *
 * The curve is a C1 cubic Hermite through `knots` ([t, yawDeg, pitchDeg], Catmull-Rom tangents)
 * with implicit [0, 0, 0] and [1, 0, 0] ends of zero slope, so K0 and K1 are untouched and the
 * hand-over to each hold has no kink. An ANGLE (not a displaced look point) because the move's
 * distance falls 20× along it: a metric displacement that is 3° at V 1.5 is 25° at V 2.0, and
 * its rate cannot be read off the table.
 *
 * Because the waypoint turns the camera, it adds rotation that `auditLadder` (which samples
 * `cameraAt`) cannot see. `auditWaypoints` measures the composite over the same sliding 0.05 V
 * windows and `rig.audit()` reports the larger of the two, so §3.0's 90 deg/V cap is graded on
 * what the rig really does. Mobile's 1a is not part of the ruling and has none.
 *
 * MOVE 2a HAS NO WAYPOINT (ERRATA 2026-12-04 18:10, 04:38 (a) re-ruled: "the gate is in frame,
 * standing, by V 5.05–5.10; delete the '2a' entry from LOOK_WAYPOINTS so the whole headline reads
 * at V 5.0"). The SHIPPED raise is not linear: chapters.ts drives `overshoot(k, 0.08)` and gate.ts
 * clamps it to 1, so the hinge turns 90° → 0° over V 4.5333 → 4.7741 (raise 0.156 at V 4.56; it
 * reaches 1.0 at V 4.774 and holds there) and stands still from then on. During that turn the gate
 * is 66°–111° off the ladder's axis, beside and behind the camera, against a ±19–20° frame: framing
 * it needed ~47° more yaw by V 4.77 than §3.0's 90 deg/V cap allows. cam4's 2a knots (peak −16° of
 * yaw at V 5.0; the composite's own peak 66.80 deg/V at V 5.205 — THE DELETED 2a's, not 1a's) put
 * the gate's near leg in frame at V 5.0 at the price of the printer face's headline, cropped to
 * 'PTS' / 'ALL'. Without them the headline is whole at V 5.0 at 1440 × 900 (RECEIPTS' real cap
 * tops 3.1 px under the nav hole's tear teeth) and the standing gate's first pixels come at V 5.05
 * (V 5.04 at 1920), on the ladder's own straight pull-back. On the 16:9 boards the lens K1 → K2
 * lerps (KEY_DFY_16_9 −.0242 → −.0320, content up) alone left those cap tops 14.9 / 10.7 px above
 * the nav hole at V 5.0 (1920 / 1366; 22.9 / 16.4 px into the teeth). `NAV_LIFT_2A` below — a
 * lens term on 2a's nav span, 16:9 only, no rotation — makes it whole at V 5.0: RECEIPTS' real ink
 * 5.2 / 3.6 px under the teeth. `tools/solve.mjs` grades both halves of the re-ruling, with cam4's
 * knots and the lift at 0 / +.0200 as its controls.
 */
export interface LookWaypoint { readonly knots: ReadonlyArray<readonly [number, number, number]> }
export const LOOK_WAYPOINTS: Partial<Record<Mode, Partial<Record<ChapterId, LookWaypoint>>>> = {
  desktop: {
    '1a': { knots: [[0.1622, -7, -4.1], [0.2973, -13.5, -7.6], [0.4324, -20, -11], [0.5676, -26, -14.4], [0.8378, -15, -9]] },
    // No '2a' (ERRATA 2026-12-04 18:10, 04:38 a re-ruled). cam4's knots, for the record and for the
    // solver's control: [[0.32, -3, 0], [0.42, -9, 0.5], [0.49, -16, 1], [0.58, -14, 1], [0.74, -6, 0.4]].
  },
};

/** The waypoint's [yawDeg, pitchDeg] offset on `chapter` at remapped progress `t` (zero off its moves). */
export function lookWaypointAt(mode: Mode, chapter: ChapterId, t: number): [number, number] {
  const W = LOOK_WAYPOINTS[mode]?.[chapter];
  if (!W || W.knots.length === 0) return [0, 0];
  const x = clamp01(t);
  if (x <= 0 || x >= 1) return [0, 0];
  const K: Array<readonly [number, number, number]> = [[0, 0, 0], ...W.knots, [1, 0, 0]];
  let i = 0;
  while (i < K.length - 2 && x > K[i + 1][0]) i += 1;
  const out: [number, number] = [0, 0];
  const h = K[i + 1][0] - K[i][0];
  const u = (x - K[i][0]) / h;
  const u2 = u * u, u3 = u2 * u;
  for (const c of [1, 2] as const) {
    // Catmull-Rom tangents on the non-uniform knots; zero at the two ends.
    const m0 = i === 0 ? 0 : (K[i + 1][c] - K[i - 1][c]) / (K[i + 1][0] - K[i - 1][0]);
    const m1 = i + 2 >= K.length ? 0 : (K[i + 2][c] - K[i][c]) / (K[i + 2][0] - K[i][0]);
    out[c - 1] = (2 * u3 - 3 * u2 + 1) * K[i][c] + (u3 - 2 * u2 + u) * h * m0
      + (-2 * u3 + 3 * u2) * K[i + 1][c] + (u3 - u2) * h * m1;
  }
  return out;
}

/**
 * THE GATE PASS (ERRATA 2026-12-05 05:15 (1), MAJOR: "the eye passes outside the left leg by ≥ 3 m
 * or between the legs on the centreline; the leg's projected width ≤ 25 % of the hole at every
 * 0.05 V across V 4.2–4.8 at 390 × 844, 360 × 640 and 768 × 1024").
 *
 * Mobile's M1 → M2 pull-back runs the eye from x −10.4 (M1) to x −4 (M2) and through the gate's
 * plane (z 26) at V 4.43 at x −7.71: 0.46 m outside the left leg's outer face (LEG_X 6.9 ± 0.35).
 * The leg sweeps past the lens at under a metre and fills up to 57 % of the hole at V 4.50 (art6's
 * violet slab, 0.541 of the hole). Passing OUTSIDE by 3 m (x ≤ −10.25 at z 26) is the wrong side:
 * M2 stands between the legs (x −4), so from out there the left leg and its 901 plate must slide
 * across the printer's face before M2 lands. So the pass is on the centreline: the eye is TRUCKED
 * — a world offset of its position, zero at both ends of the move with zero slope — to x ≈ 0 where
 * it crosses z 26. The lookAt follows the offset by (1 − aim): aim 0 is a pure truck (the ladder's
 * view direction), aim 1 keeps the ladder's own lookAt; the knots blend 0.15 → 0.40, so the frame
 * swings only part-way back toward the printer and the legs stay outside a portrait frame (hFOV ≈
 * 33°, ±6.9 m to either side) until the eye is ~23 m behind them, where a 0.7 m leg is a sliver.
 *
 * `d` is the distance to that lookAt from the trucked eye, so `auditComposite` grades the
 * doublings and the turn the truck really adds, at the same caps (§3.0). The curve is the same
 * C1 Hermite as `lookWaypointAt`'s (Catmull-Rom tangents, implicit zero ends).
 *
 * THE DESKTOP GATE RISE (cam8, ERRATA 2026-12-05 10:40: "the rise happening above / beside the 2a
 * frame is accepted (the gate reads as standing when it enters); no gate leg may wipe more than
 * 5 % of the hole on any 0.02 V frame of the 2a move at 1440, 1920 and 1366"). The ladder's K1 → K2
 * pull-back crosses the gate's plane 5 m outside the left leg, and the leg wiped across the
 * printer's face from the right edge: 15.4 / 15.4 / 15.5 % of the hole at V 5.08 (the widest row
 * the leg covers inside the page's hole; 17 / 14 / 14 frames over 5 %). A 0.7 m leg is ≤ 5 % of
 * the nav hole only past ~26 m, so the eye swings WEST of the printer and UP — a crane out to
 * x −32.9, y 8.3 at V 5.06 – 5.1, the printer turning its RCPT1 side and its roll to the lens — and
 * comes back down to K2's eye by V 5.7: the legs are behind the frame's right edge while the gate
 * rises (T 13.6 – 15.4; the hinge stands, raise >= 1, from V 4.77), and the left leg and its 901
 * plate enter the hole at V 5.01 – 5.03, standing, 30 m out: worst 4.6 / 4.5 / 4.5 % (page, every
 * 0.02 V of V 4.2 – 5.9; 0 of 86 frames over 5 %). So 18:10's "the gate is in frame, standing, by
 * V 5.05 – 5.10" holds TOO (first-hit rays: 4.5 / 4.0 % of the 1440 frame at V 5.05 / 5.10, 4.1 /
 * 4.3 % at 1920), with the whole headline in the nav hole at V 5.0 (RECEIPTS 275.8 px clear, 1440).
 * cam8 polish r2: r1's arc (x −29.3 at V 5.3, knots [0.3, −4.778, 1.162, 0.648, 0.175] …) let the
 * leg in only at V 5.27 / 5.26 / 5.26, and the r8 verifier put 18:10 against 10:40 to the
 * orchestrator; a (1+1)-ES with restarts ($SCR/out/cam8p2/lab/o4.mjs, o5.mjs) that held every leg
 * <= 4.6 %, both caps, the eye-to-headline doublings and the whole headline, and charged entry after
 * V 5.04, found these knots. Old road 1 (kitA, x −33 … −18.8, z 11 … 55.5) holds <= 1.1 % of the
 * 1440 hole (cam8p/lab/c2a.mjs census; r1: 2.8 %). The 2a caps on the drawn pose (0.05 V
 * windows): 58.9 deg/V and 3.80 doublings/V (knot-free: 25.2 / 3.39); the eye's peak speed 67 m/V
 * (r1: 95). The look waypoint 18:10 deleted stays deleted.
 */
export interface PathWaypoint { readonly knots: ReadonlyArray<readonly [number, number, number, number, number]> }
export const PATH_WAYPOINTS: Partial<Record<Mode, Partial<Record<ChapterId, PathWaypoint>>>> = {
  mobile: {
    // [t, dx, dy, dz, aim]: x ≈ 0 where the eye crosses z 26 (V 4.41, y 3.12: 2.4 m under the
    // stamp's foot), back to the ladder's own eye by M2 ($SCR/out/cam7/lab/m2refine.mjs).
    '2a': { knots: [[0.241, 0.631, 0.646, 0.189, 0.148], [0.505, 8.243, 0.838, 0.571, 0.278], [0.66, 4.825, 1.017, -1.286, 0.383], [0.852, 1.929, 0.444, 0, 0.401]] },
  },
  desktop: {
    // [t, dx, dy, dz, aim] (cam8, ERRATA 2026-12-05 10:40 "Desktop gate rise"; polish r2, 18:10 too):
    // a crane west of the printer and up — the eye out to x −32.9, y 8.3 at V 5.06 – 5.1, 25 m
    // outside the left leg — so the legs enter the frame STANDING, from its right edge, 30 m away,
    // by V 5.03. See THE DESKTOP GATE RISE above.
    '2a': { knots: [[0.154, -9.215, 1.982, 2.196, 0.021], [0.41, -18.478, 4.782, 12.288, 0.096], [0.573, -18.547, 5.086, 15.058, 0.201], [0.777, -3.041, 0.09, 2.943, 0.632]] },
  },
};

/** The C1 Hermite through `knots` ([t, ...channels]) with implicit zero ends of zero slope. */
function hermiteKnots(knots: ReadonlyArray<ReadonlyArray<number>>, t: number, channels: number): number[] {
  const out = new Array<number>(channels).fill(0);
  const x = clamp01(t);
  if (knots.length === 0 || x <= 0 || x >= 1) return out;
  const zero = new Array<number>(channels).fill(0);
  const K: ReadonlyArray<ReadonlyArray<number>> = [[0, ...zero], ...knots, [1, ...zero]];
  let i = 0;
  while (i < K.length - 2 && x > K[i + 1][0]) i += 1;
  const h = K[i + 1][0] - K[i][0];
  const u = (x - K[i][0]) / h;
  const u2 = u * u, u3 = u2 * u;
  for (let c = 1; c <= channels; c += 1) {
    const m0 = i === 0 ? 0 : (K[i + 1][c] - K[i - 1][c]) / (K[i + 1][0] - K[i - 1][0]);
    const m1 = i + 2 >= K.length ? 0 : (K[i + 2][c] - K[i][c]) / (K[i + 2][0] - K[i][0]);
    out[c - 1] = (2 * u3 - 3 * u2 + 1) * K[i][c] + (u3 - 2 * u2 + u) * h * m0
      + (-2 * u3 + 3 * u2) * K[i + 1][c] + (u3 - u2) * h * m1;
  }
  return out;
}

/**
 * The path waypoint on `chapter` at remapped progress `t` (zeros off its moves): the eye's world
 * offset [dx, dy, dz] and `aim`, the share of that offset the lookAt does NOT follow (0: a pure
 * truck, the view direction the ladder's; 1: the camera keeps aiming at the ladder's lookAt).
 */
export function pathWaypointAt(mode: Mode, chapter: ChapterId, t: number): [number, number, number, number] {
  const W = PATH_WAYPOINTS[mode]?.[chapter];
  if (!W) return [0, 0, 0, 0];
  const [dx, dy, dz, aim] = hermiteKnots(W.knots, t, 4);
  return [dx, dy, dz, aim];
}

const _m = new THREE.Matrix4();
const _eye = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP_Y = new THREE.Vector3(0, 1, 0);

/**
 * `cameraAt(ladder, V)` with the look waypoint applied LOOK-ONLY: same `pos`, `f` and `d`; the
 * orientation is the level look-at toward (ladder look + displacement). Pure — the rig's
 * `place()` and the audit both read it, so what is graded is what is drawn.
 */
export function waypointPoseAt(ladder: Parameters<typeof cameraAt>[0], V: number): ReturnType<typeof cameraAt> {
  const pose = cameraAt(ladder, V);
  const ch = chapterAt(ladder, V);
  if (!ch.from || ch.cut || !ch.to) return pose;
  const s = ladder.at(V);
  const [yawDeg, pitchDeg] = lookWaypointAt(s.mode, s.chapter, remapMove(s.p, ch.v1 - ch.v0));
  if (yawDeg === 0 && pitchDeg === 0) return pose;
  _q.set(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
  _aim.set(0, 0, -1).applyQuaternion(_q);
  const heading = Math.atan2(_aim.x, _aim.z) + THREE.MathUtils.degToRad(yawDeg);
  const pitch = Math.asin(Math.min(Math.max(_aim.y, -1), 1)) + THREE.MathUtils.degToRad(pitchDeg);
  _eye.set(pose.pos[0], pose.pos[1], pose.pos[2]);
  _aim.set(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch)).add(_eye);
  _q.setFromRotationMatrix(_m.lookAt(_eye, _aim, UP_Y));
  return { ...pose, q: [_q.x, _q.y, _q.z, _q.w] };
}

/**
 * §3.0's rotation audit of the waypointed moves: the peak, over sliding `windowV` windows at a
 * `stepV` step, of the angle between the two composite poses per V. Distance is untouched by a
 * look-only waypoint, so doublings/V is the ladder's own.
 */
export function auditWaypoints(
  ladder: Parameters<typeof cameraAt>[0], windowV = 0.05, stepV = 0.005,
): { maxDegPerV: number; atV: number } {
  let maxDegPerV = 0; let atV = 0;
  const mode = ladder.at(0).mode;
  const qa = new THREE.Quaternion(); const qb = new THREE.Quaternion();
  for (const c of ladder.chapters) {
    if (!c.from || c.cut || !c.to || !LOOK_WAYPOINTS[mode]?.[c.id]) continue;
    const n = Math.round((c.v1 - c.v0 - windowV) / stepV);
    for (let i = 0; i <= n; i += 1) {
      const v = c.v0 + i * stepV;
      const a = waypointPoseAt(ladder, v); const b = waypointPoseAt(ladder, v + windowV);
      qa.set(a.q[0], a.q[1], a.q[2], a.q[3]); qb.set(b.q[0], b.q[1], b.q[2], b.q[3]);
      const deg = THREE.MathUtils.radToDeg(qa.angleTo(qb)) / windowV;
      if (deg > maxDegPerV) { maxDegPerV = deg; atV = v; }
    }
  }
  return { maxDegPerV, atV };
}

/**
 * The pose the rig draws at `V` before parallax and the lens: the ladder's pose, then the
 * refinement in force (a hold's own, or the outgoing hold's eased out on a move: dolly about the
 * ladder's look point, pan about world up, tilt about the camera's right), then the move's look
 * waypoint — LOOK-ONLY, a rotation in place, so the waypoint never moves the camera — then the
 * move's PATH waypoint (`PATH_WAYPOINTS`: 2a's gate pass, mobile and desktop), which trucks the eye and
 * re-aims it. `place()` draws exactly this, and `auditComposite` grades it.
 */
export function composedPoseAt(ladder: LadderArg, V: number): { pos: [number, number, number]; q: [number, number, number, number]; d: number; f: number } {
  const pose = cameraAt(ladder, V);
  const r = refinementOn(ladder, V);
  const q = new THREE.Quaternion(pose.q[0], pose.q[1], pose.q[2], pose.q[3]);
  const pos = new THREE.Vector3(pose.pos[0], pose.pos[1], pose.pos[2]);
  let d = pose.d;
  if (r.dolly !== 1 || r.panDeg !== 0 || r.tiltDeg !== 0) {
    const target = new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(pose.d).add(pos);
    d = pose.d * r.dolly;
    pos.sub(target).normalize().multiplyScalar(d).add(target);
    const t = new THREE.Quaternion();
    if (r.panDeg !== 0) {
      t.setFromAxisAngle(UP_Y, THREE.MathUtils.degToRad(r.panDeg));
      pos.sub(target).applyQuaternion(t).add(target); q.premultiply(t);
    }
    if (r.tiltDeg !== 0) {
      t.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(q).normalize(), THREE.MathUtils.degToRad(r.tiltDeg));
      pos.sub(target).applyQuaternion(t).add(target); q.premultiply(t);
    }
  }
  const ch = chapterAt(ladder, V);
  if (ch.from && !ch.cut && ch.to) {
    const s = ladder.at(V);
    const [yawDeg, pitchDeg] = lookWaypointAt(s.mode, s.chapter, remapMove(s.p, ch.v1 - ch.v0));
    if (yawDeg !== 0 || pitchDeg !== 0) {
      const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const heading = Math.atan2(aim.x, aim.z) + THREE.MathUtils.degToRad(yawDeg);
      const pitch = Math.asin(Math.min(Math.max(aim.y, -1), 1)) + THREE.MathUtils.degToRad(pitchDeg);
      aim.set(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch)).add(pos);
      q.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, aim, UP_Y));
    }
    // The move's path waypoint (the gate pass): truck the eye; the lookAt follows by 1 − aim.
    const [dx, dy, dz, aim] = pathWaypointAt(s.mode, s.chapter, remapMove(s.p, ch.v1 - ch.v0));
    if (dx !== 0 || dy !== 0 || dz !== 0) {
      const target = new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(d).add(pos);
      const follow = 1 - aim;
      pos.x += dx; pos.y += dy; pos.z += dz;
      target.x += follow * dx; target.y += follow * dy; target.z += follow * dz;
      d = pos.distanceTo(target);
      q.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, target, UP_Y));
    }
  }
  return { pos: [pos.x, pos.y, pos.z], q: [q.x, q.y, q.z, q.w], d, f: pose.f };
}

/**
 * §3.0's audit of what the rig DRAWS (`composedPoseAt`), over the same sliding windows as
 * `auditLadder` and with the same exclusion of windows that touch a feed cut. `maxJump*` is the
 * largest step of the pose across a chapter boundary that is not a cut (± 1e-6 V): a hold's
 * refinement dropped in one frame shows here and nowhere in the windowed rates (a 1° pop inside
 * a 0.05 V window reads as 20 deg/V, far under the cap).
 */
export function auditComposite(ladder: LadderArg, windowV = 0.05, stepV = 0.005): {
  maxDoublingsPerV: number; maxDegPerV: number; atDoublings: number; atDeg: number; maxJumpDeg: number; maxJumpDoublings: number; atJump: number;
} {
  const cuts = ladder.chapters.filter((c) => c.cut);
  const eps = 1e-9;
  const qa = new THREE.Quaternion(); const qb = new THREE.Quaternion();
  const out = { maxDoublingsPerV: 0, maxDegPerV: 0, atDoublings: 0, atDeg: 0, maxJumpDeg: 0, maxJumpDoublings: 0, atJump: 0 };
  const n = Math.round((ladder.totalV - windowV) / stepV);
  for (let i = 0; i <= n; i += 1) {
    const v = i * stepV;
    if (cuts.some((c) => v + windowV >= c.v0 - eps && v <= c.v1 + eps)) continue;
    const a = composedPoseAt(ladder, v); const b = composedPoseAt(ladder, v + windowV);
    qa.set(a.q[0], a.q[1], a.q[2], a.q[3]); qb.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    const deg = THREE.MathUtils.radToDeg(qa.angleTo(qb)) / windowV;
    const dbl = Math.abs(Math.log2(b.d / a.d)) / windowV;
    if (deg > out.maxDegPerV) { out.maxDegPerV = deg; out.atDeg = v; }
    if (dbl > out.maxDoublingsPerV) { out.maxDoublingsPerV = dbl; out.atDoublings = v; }
  }
  for (let i = 1; i < ladder.chapters.length; i += 1) {
    const c = ladder.chapters[i]; const p = ladder.chapters[i - 1];
    if (c.cut || p.cut) continue;
    const a = composedPoseAt(ladder, c.v0 - 1e-6); const b = composedPoseAt(ladder, c.v0 + 1e-6);
    qa.set(a.q[0], a.q[1], a.q[2], a.q[3]); qb.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    const deg = THREE.MathUtils.radToDeg(qa.angleTo(qb)); const dbl = Math.abs(Math.log2(b.d / a.d));
    if (deg > out.maxJumpDeg || dbl > out.maxJumpDoublings) out.atJump = c.v0;
    out.maxJumpDeg = Math.max(out.maxJumpDeg, deg); out.maxJumpDoublings = Math.max(out.maxJumpDoublings, dbl);
  }
  return out;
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
  const ext = frameExtensionOf(camera);
  // The view's height is `ext` frames (see `setFrameExtension`): three scales the frustum's height
  // by view.height / fullHeight and keeps its top, so the frame's rows stay where they were.
  if (lens.shiftY !== 0 || ext !== 1) camera.setViewOffset(camera.aspect, 1, 0, lens.shiftY, camera.aspect, ext);
  else if (camera.view !== null) camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

const FRAME_EXT_KEY = 'rcptFrameExt';
/**
 * THE FRAME AND THE CANVAS CAN DIFFER IN HEIGHT (sceneF r18, WK18-01; viewport.ts). The camera's
 * `aspect` stays the FRAME's (`w / frameH`, what every lens here is solved for) and the canvas is
 * `ext` = canvasH / frameH frames tall: `applyAspectLens` draws the extra rows by running the
 * frustum on past the frame's bottom edge, the same lens, so a point's CSS px from the top of
 * the canvas are the frame's to 1e-12. 1 (the default) is the old full-frame camera exactly.
 */
export function setFrameExtension(camera: THREE.PerspectiveCamera, ext: number): void {
  camera.userData[FRAME_EXT_KEY] = Number.isFinite(ext) && ext > 0 ? ext : 1;
}
export function frameExtensionOf(camera: THREE.PerspectiveCamera): number {
  const e = camera.userData[FRAME_EXT_KEY];
  return typeof e === 'number' && Number.isFinite(e) && e > 0 ? e : 1;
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

/**
 * MOVE 2a's NAV LIFT, 16:9 ONLY (cam5 polish; ERRATA 2026-12-04 18:10, 04:38 (a) re-ruled: "the
 * whole headline reads at V 5.0"). With the 2a waypoint deleted the headline is whole at V 5.0 on
 * 1440 × 900, but on the 16:9 boards the K1 → K2 lens lerp (KEY_DFY_16_9 −.0242 → −.0320, content
 * UP) left RECEIPTS' cap tops ABOVE the nav hole's tear teeth at 1920 × 1080 / 1366 × 768 — the
 * R, E, C, E sliced. K1's 16:9 dfy cannot carry it alone (any value that clears the teeth pushes
 * K1's head past ± .02) and K2's is framing-locked.
 *
 * So the lens gets one more term, confined to the move's NAV SPAN (the ladder's own `nav → nav`
 * window of chapter '2a', V 4.6 → 5.3 desktop): a principal-point lift of `dfy` hole fractions
 * (+ = content DOWN, `aspectAdaptation`'s sign), smoothstep up from the span's start to `peakV`,
 * smoothstep down to the span's end — so it is 0 with zero slope at V 4.6 and V 5.3 and flat at
 * the peak. It rides `aspectAdaptation`'s 16:10 → 16:9 ramp (0 at h/w ≥ 0.625, whole at ≤ 0.5625),
 * so 1440 × 900 and 1280 × 800 are untouched. It is NOT a look waypoint: it rotates nothing and
 * moves no `pos`, so the §3.0 audit and the eye-line floor cannot see it. The K1 and K2 holds,
 * `KEY_DFY_16_9` and the mobile / reduced ladders (no `nav → nav` span in their 2a) are untouched.
 *
 * `dfy` +.0300: 28.1 px at 1920 × 1080 (nav hole 936 px) and 20.0 px at 1366 × 768 (665.6 px).
 * Sized on the header's REAL ink (Martian Mono: cap 0.80–0.818 em, advance 0.7 em, measured in the
 * page; the solver's older 0.7-em-cap box sat 0.1 m low) against the hole's tear teeth (8u =
 * 8 × w / 1920 px below its top): RECEIPTS' cap tops clear the teeth by 5.2 / 3.6 px at V 5.0
 * (1440 × 900, unlifted: 3.1 px). The +.0200 first tried (the verifier's 14 / 10 px) still let the
 * teeth cut the R by 4.2 px at 1920, as rendered ($SCR/out/cam5/p1/lift2.mjs sweeps it).
 */
export interface NavLift { readonly chapter: ChapterId; readonly peakV: number; readonly dfy: number }
export const NAV_LIFT_2A: NavLift = { chapter: '2a', peakV: 5.0, dfy: 0.0300 };

const smooth01 = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

/**
 * `NAV_LIFT_2A`'s lift at V on a w × h viewport, in HOLE FRACTIONS of the nav hole (+ = content
 * down). 0 off the '2a' nav span, on portrait / non-cell viewports and at 16:10 and taller.
 */
export function navLift2aDfy(ladder: Parameters<typeof chapterAt>[0], V: number, w: number, h: number, lift: NavLift = NAV_LIFT_2A): number {
  if (!(w > 0 && h > 0) || h > w || lift.dfy === 0) return 0;
  const ch = chapterAt(ladder, V);
  if (ch.id !== lift.chapter || ch.cut) return 0;
  const span = ch.window.find((s) => s.from === 'nav' && s.to === 'nav');
  if (!span || !(V > span.v0 && V < span.v1) || !(lift.peakV > span.v0 && lift.peakV < span.v1)) return 0;
  const ramp = clamp01((HW_16_10 - h / w) / (HW_16_10 - HW_16_9));
  if (ramp === 0) return 0;
  const bump = V <= lift.peakV
    ? smooth01((V - span.v0) / (lift.peakV - span.v0))
    : smooth01((span.v1 - V) / (span.v1 - lift.peakV));
  return lift.dfy * ramp * bump;
}

/**
 * MOVE 1a's BAND LIFT, PORTRAIT ONLY (cam6; ERRATA 2026-12-04 22:20 "M0→M1: the printer centre
 * stays at hole fy ≥ .55 through V 1.25 (390x844, 360x640)"). The first MobileBand opens on 1a's
 * ENTER (V 0.60): its paper feeds up in 0.56 s of WALL time (`MobileBand.tsx` FEED_S, `feed(8)`
 * on the ink ease) and covers the frame below .603 (390 × 844) / .6125 (360 × 640), while the
 * window's top only slides up from 42 % of the viewport with the scroll. The camera holds M0's
 * framing through 1a's hold-in, so the printer (centre at frame fy .684, base .796) sank under the
 * band: the art pass's MAJOR at 390 V 0.75–1.25 (centre at visible-hole fy 1.28 / 1.14 / 1.11,
 * measured on c293fb9 with the hole from the DOM: the window top to the band's top).
 *
 * So the lens gets a principal-point lift of `L` FRAME heights (content UP), the product of two
 * factors:
 *
 *   - THE LEVEL, a function of V (`bandLevel1a`): `base0` at 1a's enter rising linearly to `base`
 *     over the hold-in (V 0.60 → 0.75: the pose is still and the window's top climbs ~linearly,
 *     354 → 268 px at 390 × 844, so the centre keeps hole fy ≈ .61), a slow linear creep
 *     `base → peak` across the dive's first half (V 0.75 → 1.50, matching the visible hole's
 *     growth), then smoothstep back to 0 by V 2.35, before M1's hold (V 2.45);
 *   - THE GATE, a function of WALL time (`BandLift.open` / `closeAt` / `close`), which mirrors the
 *     band itself: on 1a's enter it rises 0 → 1 on the band's own ink ease over the band's 0.56 s
 *     feed, so the picture rides up WITH the paper instead of ahead of it or after it; when the
 *     reader scrolls back out of the band's chapters (1a, 1b) it holds 0.5 s (the band's content
 *     leaves first) and falls back over the band's 0.5 s feed down. Settled — the band up, or
 *     down — the gate is 1 inside 1a / 1b and 0 outside, which is what `lensOnLadder` returns
 *     when no gate is passed, and what the tests and `tools/solve.mjs` grade.
 *
 * Polish r1 (the verifier): the first cut ramped the level up from 0 by SCROLL over V 0.60 → 0.75,
 * but the band is fully up 0.56 s after V 0.60, so a reader who stops at V 0.62 – 0.68 saw only
 * the printer's roof on the band's edge (fy 1.36 / 1.13 / .89 at V 0.62 / 0.65 / 0.68, 390 × 844).
 *
 * The printer's frame fy is monotone in V at the settled gate (it steps DOWN at V 0.60, where the
 * gate's wall-clock ease carries it, and only falls after), so the settled lens never bobs.
 * Vertical FOV is fixed on portrait, so one profile in frame heights serves every phone; the DOM's
 * hole fractions differ by < .03, which the margins absorb.
 *
 * Like `NAV_LIFT_2A` it rotates nothing and moves no `pos`: the §3.0 audit, the eye-line floor
 * and the M0 / M1 holds cannot see it. Desktop (h ≤ w) and the reduced ladder (no
 * `mobileHero → mobile` span) are untouched.
 */
export interface BandLift {
  readonly chapter: ChapterId;
  /** The chapters the band is open in (`IntroExperience`'s first `MobileBand` trigger). */
  readonly open: readonly ChapterId[];
  readonly v: readonly [number, number, number, number];
  readonly base0: number;
  readonly base: number;
  readonly peak: number;
  /** Wall-clock seconds: the band's feed up, the hold before its feed down, the feed down. */
  readonly feedS: number;
  readonly closeAtS: number;
  readonly closeS: number;
}
export const BAND_LIFT_1A: BandLift = {
  chapter: '1a', open: ['1a', '1b'], v: [0.60, 0.75, 1.50, 2.35], base0: 0.152, base: 0.195, peak: 0.25,
  feedS: 0.56, closeAtS: 0.5, closeS: 0.5,
};

/**
 * The band's ink ease, `EASE.ink` in `src/design/tokens.ts`, which its `feed(8)` staircase
 * quantises. Copied, not imported: `tools/solve.mjs` loads this module through tsx's CJS hook,
 * which cannot resolve '@/' (ladder.test.ts holds the two equal).
 */
export const BAND_EASE: readonly [number, number, number, number] = [0.12, 0.55, 0.25, 1];
export function bandEase(u: number): number {
  return cubicBezier(BAND_EASE[0], BAND_EASE[1], BAND_EASE[2], BAND_EASE[3], clamp01(u));
}

/** Is the band open at V, settled? (1a / 1b on a ladder with 1a's mobileHero → mobile span.) */
export function bandOpen1a(ladder: Parameters<typeof chapterAt>[0], V: number, lift: BandLift = BAND_LIFT_1A): boolean {
  const ch = chapterAt(ladder, V);
  return !ch.cut && lift.open.includes(ch.id);
}

/** `BAND_LIFT_1A`'s LEVEL at V on a w × h viewport, in FRAME heights (+ = content up), before the gate. */
export function bandLevel1a(ladder: Parameters<typeof chapterAt>[0], V: number, w: number, h: number, lift: BandLift = BAND_LIFT_1A): number {
  if (!(w > 0 && h > 0) || h <= w || lift.peak === 0) return 0;
  const span = ladder.chapters.find((c) => c.id === lift.chapter);
  if (!span || !span.window.some((s) => s.from === 'mobileHero' && s.to === 'mobile')) return 0;
  const [a, b, c, d] = lift.v;
  if (V >= d) return 0;
  if (V <= a) return lift.base0;
  if (V <= b) return lift.base0 + (lift.base - lift.base0) * ((V - a) / (b - a));
  const level = lift.base + (lift.peak - lift.base) * clamp01((V - b) / (c - b));
  return level * smooth01((d - V) / (d - c));
}

/**
 * `BAND_LIFT_1A`'s lift at V on a w × h viewport, in FRAME heights (+ = content up): the level
 * times the gate. With no `gate` the gate is the SETTLED one (1 where the band is open, else 0).
 */
export function bandLift1a(ladder: Parameters<typeof chapterAt>[0], V: number, w: number, h: number, lift: BandLift = BAND_LIFT_1A, gate?: number): number {
  const g = gate ?? (bandOpen1a(ladder, V, lift) ? 1 : 0);
  if (!(g > 0)) return 0;
  return bandLevel1a(ladder, V, w, h, lift) * Math.min(g, 1);
}

/**
 * The lens the rig writes at V on a w × h viewport — pure, so the tests and `tools/solve.mjs`
 * grade what is drawn: on a hold (or a cut) the key's own `aspectLens`; across a move each end
 * key's lens lerped on the SAME remapped t `shadowBoxAt` uses, so a 16:9 viewport never sees the
 * aim offset jump at a chapter boundary; plus `NAV_LIFT_2A` on 2a's nav span (frame-height shift
 * `−dfy × holeH / h`, the conversion `aspectLens` uses); plus `BAND_LIFT_1A` on portrait 1a,
 * at `bandGate` (the rig's wall-clock gate; omitted = settled).
 */
export function lensOnLadder(ladder: Parameters<typeof chapterAt>[0], V: number, w: number, h: number, bandGate?: number): AspectLens {
  const ch = chapterAt(ladder, V);
  const own = aspectLens(keyAt(ladder, V), w, h);
  if (!ch.from || ch.cut || !ch.to || ch.to === ch.from) {
    const band = bandLift1a(ladder, V, w, h, BAND_LIFT_1A, bandGate);
    return band === 0 ? own : { zoom: own.zoom, shiftY: own.shiftY + band };
  }
  const t = remapMove(ladder.at(V).p, ch.v1 - ch.v0);
  const from = aspectLens(ch.from, w, h);
  const to = aspectLens(ch.to, w, h);
  const lens = { zoom: from.zoom + (to.zoom - from.zoom) * t, shiftY: from.shiftY + (to.shiftY - from.shiftY) * t };
  const lift = navLift2aDfy(ladder, V, w, h);
  if (lift !== 0) {
    const nav = holeFracY('nav', w, h);
    if (nav && nav.height > 0) lens.shiftY -= lift * nav.height;
  }
  lens.shiftY += bandLift1a(ladder, V, w, h, BAND_LIFT_1A, bandGate);
  return lens;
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

  function applyPose(p: Placed, far: number, lens: AspectLens): void {
    basePos.set(p.pos[0], p.pos[1], p.pos[2]);
    baseQuat.set(p.q[0], p.q[1], p.q[2], p.q[3]);
    baseDist = p.d;

    // The lookAt the pose implies, which is the parallax pivot. (The refinements are already
    // in the pose: `composedPoseAt` applies them, so the audit grades what is drawn.)
    tmpV.set(0, 0, -1).applyQuaternion(baseQuat);
    baseTarget.copy(basePos).add(tmpV.multiplyScalar(p.d));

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
   * jump at a chapter boundary. A cut switches it with the pose, behind the shut window. On
   * move 2a's nav span it adds `NAV_LIFT_2A` (16:9 only). `lensOnLadder` is the whole of it;
   * this only reads the viewport the way `aspectLensFor` does.
   */
  function lensAt(V: number): AspectLens {
    if (typeof window === 'undefined' || !(camera.aspect > 0)) return NO_LENS;
    const w = window.innerWidth;
    return lensOnLadder(ladder, V, w, w / camera.aspect, bandEase(band.u));
  }

  /**
   * `BAND_LIFT_1A`'s wall-clock gate (`g = bandEase(u)`). Until the loop first calls `update`
   * (node, the tests, `tools/solve.mjs`) it is the SETTLED gate, so what they grade is the band up;
   * once the rig is live, `u` runs toward the band's state at the band's own pace.
   */
  const band = { u: 0, want: false, live: false, last: 0, closeFrom: 0, V: 0 };
  const nowS = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  function trackBand(V: number): void {
    band.V = V;
    const want = bandOpen1a(ladder, V);
    if (!band.live) { band.u = want ? 1 : 0; band.want = want; return; }
    if (want !== band.want && !want) band.closeFrom = nowS() + BAND_LIFT_1A.closeAtS;
    band.want = want;
  }
  /** Advances the gate; true when the drawn lens changed. */
  function stepBand(): boolean {
    const t = nowS();
    if (!band.live) { band.live = true; band.last = t; return false; }
    const dt = Math.max(t - band.last, 0);
    band.last = t;
    const u0 = band.u;
    if (band.want) band.u = Math.min(1, band.u + dt / BAND_LIFT_1A.feedS);
    else if (t >= band.closeFrom) band.u = Math.max(0, band.u - Math.min(dt, t - band.closeFrom) / BAND_LIFT_1A.closeS);
    if (band.u === u0) return false;
    applyAspectLens(camera, lensAt(band.V));
    // The pose is untouched; it is re-written from the base (parallax included) because the
    // caller re-applies its own post-rig terms (RoadWorld's loader dolly) on a `true`.
    camera.position.copy(basePos);
    camera.quaternion.copy(baseQuat);
    camera.updateMatrixWorld();
    return true;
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
    trackBand(V);
    const ch = chapterAt(ladder, V);
    // The ladder's pose, refined (a hold's own refinement, or the outgoing hold's eased out over
    // the start of a move) and re-aimed LOOK-ONLY by the move's look waypoint (ERRATA 01:16 f).
    const pose = composedPoseAt(ladder, V);
    baseKey = keyAt(ladder, V);
    inCut = Boolean(ch.cut);
    applyPose(pose, KEYS[baseKey].far, lensAt(V));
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
      applyPose(poseOfKey(id), KEYS[id].far, aspectLensFor(id, camera.aspect));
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
      const lensMoved = stepBand();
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
      if (Math.abs(yaw - appliedX) < PARALLAX_EPS && Math.abs(pitch - appliedY) < PARALLAX_EPS) return lensMoved;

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
      // A look-only waypoint turns the camera where `cameraAt` does not, and a move starts on
      // the outgoing hold's refinement: grade what the rig draws too, and report the larger.
      const w = auditWaypoints(ladder);
      const c = auditComposite(ladder);
      return {
        maxDoublingsPerV: Math.max(a.maxDoublingsPerV, c.maxDoublingsPerV),
        maxDegPerV: Math.max(a.maxDegPerV, w.maxDegPerV, c.maxDegPerV),
        excludedWindows: a.excludedWindows,
      };
    },
  };

  /** §3.4's fitted, texel-snapped ortho box at path time `T`, for whoever drives the light. */
  const fitAt = (T: number, res = 2048) => fitShadow(rig.shadowBoxAt(T), sunDirectionAt(T), res);

  place(0);
  return Object.assign(rig, { fitShadowAt: fitAt });
};
