/**
 * src/stage/figure/moves.ts — §2.4's motion law and §2.5's two authored scripts. Owner `fig`.
 *
 * `travelTime` is §2.4 rule 2 and nothing else: `0.3 s + 0.13 s/cm`. Every duration in both
 * scripts below is either this function of a distance §2.5 states, or a window §2.5 states
 * outright; the test checks the derived ones against the stated ones so a typo in either shows
 * up as a number and not as a mood.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * FOUR THINGS IN §2.5 THE FROZEN `Move` TYPE CANNOT SAY, AND HOW EACH IS SAID HERE
 * ──────────────────────────────────────────────────────────────────────────────
 *
 * 1. A CASCADE IS TWO MOVES, NOT ONE WITH AN OFFSET. §2.4 rule 3: "the chest leads and the
 *    head runs the same smoothstep offset +0.35 s. The window printed in §2.5 is the chest's,
 *    so a cascaded move settles 0.35 s after its stated end." `Move` has no offset field, so
 *    each cascade is authored as `<id>.chest` over §2.5's window and `<id>.head` over the same
 *    window + 0.35. That makes the offset visible in the data, keeps the two caps (18° chest,
 *    30° head) checkable per move, and costs nothing: they are different bones, so they can
 *    never collide.
 *
 * 2. A THERE-AND-BACK IS TWO MOVES. §2.5's startle ("X 0 → −3 → 0 … Two smoothsteps, 0.25 s
 *    each"), the nod ("+6 → −8 → 0") and the thumb tap ("X −2 → +2 → 0") are each two
 *    smoothsteps. The FIRST half keeps the bare id, because BUILD-PLAN's accept reads
 *    `activeAt(35.4)` and expects to find `auditor.tap` there; the second half is `.back`.
 *
 * 3. AN IK MOVE OCCUPIES THREE BONES. `Move.ik` names a chain, not bones, so `schedule`
 *    expands `ik.chain` to its upperArm / forearm / hand and treats all three as driven on all
 *    three axes. Without that, the Caller's writing (7.4 → 12.03) and her pen-to-rest
 *    (12.1 → 13.18) would look disjoint to the overlap check whatever they did to the arm.
 *
 * 4. TWO MOVES MAY SHARE A BONE ON DIFFERENT AXES, AND §2.5 USES IT ONCE. §2.4 rule 9: "Two
 *    moves may share a bone only on DIFFERENT Euler axes, and the result is composed
 *    additively in XYZ order (the Auditor's startle is an additive chest X on top of a chest Y
 *    cascade)." So `schedule` throws on an overlap of one bone's one AXIS, and
 *    `sameBoneOverlaps()` lists the legal same-bone pairs so a test can print them instead of
 *    trusting that there are none. There is exactly one in the Auditor's script and none in
 *    the Caller's.
 *
 * An axis counts as DRIVEN by a move when its `from` and `to` differ on that axis. A move that
 * writes `from[1] === to[1]` is not holding Y at that value — it is saying nothing about Y,
 * which is the only reading under which the startle can be additive on a chest the cascade is
 * already yawing.
 */
import * as THREE from 'three';
import type { BoneName, Euler3, IKTrack, Move, TravelTime } from '../types';
import { HOVER_H, padLines, penSchedule, penTrack, PEN_T0 } from './pen';
import { AUDITOR_REST, CALLER_HEAD_REST_X, CALLER_HEAD_ROAD_X, CALLER_HEAD_WRITE_X, CALLER_RINGS } from './cast';
import { SOCKET } from './rig';

/** DESIGN §2.4 rule 2. Path seconds for a hand travel of `cm` centimetres. */
export const travelTime: TravelTime = (cm) => 0.3 + 0.13 * cm;

/** DESIGN §2.4 rule 3's cascade caps, in degrees. */
export const CASCADE_CAP = { chest: 18, head: 30 } as const;
/** DESIGN §2.4 rule 3: the head runs the chest's smoothstep, offset by this. */
export const HEAD_OFFSET = 0.35;
/** DESIGN §2.4 rule 5: forearm → head (+0.25) → upper arm (+0.54). */
export const CASCADE_GESTURE = { head: 0.25, upperArm: 0.54 } as const;

const E = (x = 0, y = 0, z = 0): Euler3 => [x, y, z];

/** An absolute Euler as a move value: minus the Auditor's rest on that bone. */
const relA = (bone: BoneName, abs: Euler3): Euler3 => {
  const r = AUDITOR_REST.bones[bone] ?? [0, 0, 0];
  return [abs[0] - r[0], abs[1] - r[1], abs[2] - r[2]];
};

/**
 * §2.5's hands-on-hips END pose, absolute — ERRATA 23:30: "specified by graded constraints, not by
 * wrist coordinates; DESIGN's upperArm Z ∓35 sign may flip". It does: on this rig Z −35 / +35
 * swings each upper arm INWARD, and §2.5's own (−10, 0, ∓35; −70) put the elbows inside the spine
 * tube (`HIPS_AS_WRITTEN`, kept as the test's positive control: elbows 0.07–0.08 m INSIDE the
 * hull, wrists 0.16–0.19 m off it, every arm axis sample inside from 22.85 on).
 *
 * Built per side (his pelvis is yawed and tilted by ERRATA 23:36's stance, so the two sides are
 * not mirror images) by a two-bone solve — wrist at the waist ring's side seam (the pelvis t = 1
 * ring's lateral vertex), the bend plane's pole out to the side and behind, so the elbow flares
 * out and back — and a mitten laid down and forward along the hip with the palm on it, then a
 * search over (wrist offset, pole, mitten direction) for the margins over every T he holds it
 * (22.85–31.4 right, 22.85–the end left, with the board, bob, torso and up moves running above).
 * Measured by `figure.test.ts` (ERRATA 23:30): elbows 0.25–0.28 m outside the torso hull and
 * flared; wrists 0.020–0.038 m off the waist hull and within 0.031 m of the waist ring's height;
 * mitten tips 0.001–0.045 m off it; no arm axis sample inside the hull from T 21.2 (right) and
 * 21.8 (left) on — before that the forearms are still leaving 23:31's crossed rest, whose axes sit
 * up to 0.039 m inside the chest hull at T 19.3 itself (see the test for that conflict).
 *
 * fig4 POLISH, the LEFT arm only (the round-4 verifier's must-fix and the art pass's two MAJORs on
 * it). (1) 23:30 (e) measured WITH the 1.2 px outline on the dpr-2 K3 frame was 12.5 / 12.0 / 10.5
 * css px at T 24 / 25.6 / 27, under 12. The arm is swivelled +30° about its shoulder→wrist line,
 * so the wrist stays on the seam and the elbow swings out and back: 23.5 / 24.5 / 23.5 rendered,
 * ≥ 9.5 over ±4 rows. (2) At K5 the mitten was edge-on, a white blade at the hip: it is rolled −80°
 * about its own length so its back faces K5 (a back-of-hand rest, palm on the hip; 1.86× the
 * projected area). That roll is a 104° wrist twist, which pinches a linear-blend wrist like a
 * candy wrapper, so half of it (−51.8°) rides the forearm's own Y roll. c2ec406's left arm was
 * upperArmL (46.0, −38.5, 29.0), forearmL (−103.2, 0, 0), handL (35.4, −38.8, 22.7), kept in
 * `figure.test.ts` as both controls; 23:30 (a)–(d) are re-graded there on these values.
 */
export const HIPS_ABS = {
  upperArmL: [69.15, -53.32, 66.71] as Euler3, upperArmR: [59.5, 46.4, -49.8] as Euler3,
  forearmL: [-103.2, -51.8, 0] as Euler3, forearmR: [-107.9, 0, 0] as Euler3,
  handL: [45.53, -52.02, -0.84] as Euler3, handR: [79.8, 49.6, -53.6] as Euler3,
} as const;

/** §2.5's hips pose as written (ERRATA 20:27 left it), the 23:30 positive control. */
export const HIPS_AS_WRITTEN = {
  upperArmL: [-10, 0, -35] as Euler3, upperArmR: [-10, 0, 35] as Euler3,
  forearmL: [-70, 0, 0] as Euler3, forearmR: [-70, 0, 0] as Euler3,
} as const;

/**
 * ERRATA 20:35: "the phone reach ends at the pectoral line: wrist y 1.33–1.37, 0.25 m forward
 * of the chest". The reach's END pose, absolute, re-solved on this rig (figure.test.ts measures
 * it: wrist y and the wrist's distance in front of the chest bone along his facing, the
 * definition that reproduces the art director's "y 1.253, 0.36 m in front of the chest" on
 * d28ecd0 to 1 mm). The hand comes back to Y 0 so the phone faces him, not his rest roll.
 */
export const PHONE_ABS = {
  // Solved by a grid over upperArm X/Y/Z and forearm X for wrist y 1.35 ± 0.006 and 0.25 ±
  // 0.006 forward, wrist within 0.12 m of the chest's centre line on his right, no forearm or
  // mitten inside the torso, nearest to d28ecd0's end pose (−34, 16, 22; −82), which held the
  // phone at y 1.259 / 0.36 m forward. More elbow (−112.5) lifts it and draws it in.
  // fig4 r4: ERRATA 23:36 stands him ON the ground (+0.036 m), which put the fig3 end pose
  // (−30, 35, 20; −112.5) at wrist y 1.382. Re-solved by the same grid for the same world
  // numbers: (−27.5, 35, 20; −107.5) → wrist y 1.353, 0.251 m forward, the tap 1.345–1.361.
  upperArmR: [-27.5, 35, 20] as Euler3,
  forearmR: [-107.5, 0, 0] as Euler3,
  handR: [-2, 0, 0] as Euler3,
} as const;

/** §2.5's thumb tap, "X −2 → +2 → 0" about the reach's end forearm X. */
export const TAP_DEG = 2;

/** The three bones an `ik` chain drives. */
export function ikBones(chain: 'armL' | 'armR'): BoneName[] {
  return chain === 'armL'
    ? ['upperArmL', 'forearmL', 'handL']
    : ['upperArmR', 'forearmR', 'handR'];
}

/** The bone→axis pairs a move drives. The unit `schedule` and the overlap report work in. */
export function drivenAxes(mv: Move): Array<{ bone: BoneName; axis: 0 | 1 | 2 }> {
  const out: Array<{ bone: BoneName; axis: 0 | 1 | 2 }> = [];
  for (const [name, fromTo] of Object.entries(mv.bones ?? {}) as Array<[BoneName, { from: Euler3; to: Euler3 }]>) {
    for (const axis of [0, 1, 2] as const) {
      if (fromTo.from[axis] !== fromTo.to[axis]) out.push({ bone: name, axis });
    }
  }
  if (mv.ik) {
    for (const b of ikBones(mv.ik.chain)) {
      for (const axis of [0, 1, 2] as const) out.push({ bone: b, axis });
    }
  }
  if (mv.overshoot) out.push({ bone: mv.overshoot.bone, axis: 0 });
  return out;
}

/** Overlapping (bone, axis) pairs across a script — what `schedule` refuses. */
export function axisOverlaps(moves: readonly Move[]): Array<[string, string, BoneName, number]> {
  const bad: Array<[string, string, BoneName, number]> = [];
  for (let i = 0; i < moves.length; i += 1) {
    for (let j = i + 1; j < moves.length; j += 1) {
      const a = moves[i];
      const b = moves[j];
      if (!(a.t0 < b.t1 - 1e-9 && b.t0 < a.t1 - 1e-9)) continue;
      const bs = drivenAxes(b);
      for (const x of drivenAxes(a)) {
        if (bs.some((y) => y.bone === x.bone && y.axis === x.axis)) bad.push([a.id, b.id, x.bone, x.axis]);
      }
    }
  }
  return bad;
}

/** Overlapping moves that share a BONE but not an axis — §2.4 rule 9's legal case. */
export function sameBoneOverlaps(moves: readonly Move[]): Array<[string, string, BoneName]> {
  const out: Array<[string, string, BoneName]> = [];
  for (let i = 0; i < moves.length; i += 1) {
    for (let j = i + 1; j < moves.length; j += 1) {
      const a = moves[i];
      const b = moves[j];
      if (!(a.t0 < b.t1 - 1e-9 && b.t0 < a.t1 - 1e-9)) continue;
      const bs = drivenAxes(b);
      for (const x of drivenAxes(a)) {
        if (bs.some((y) => y.bone === x.bone && y.axis !== x.axis)
          && !bs.some((y) => y.bone === x.bone && y.axis === x.axis)) {
          if (!out.some(([p, q, r]) => p === a.id && q === b.id && r === x.bone)) out.push([a.id, b.id, x.bone]);
        }
      }
    }
  }
  return out;
}

/** The largest per-axis excursion a move asks of a bone, degrees. */
export function excursion(mv: Move, bone: BoneName): number {
  const ft = mv.bones?.[bone];
  if (!ft) return 0;
  let m = 0;
  for (const axis of [0, 1, 2] as const) m = Math.max(m, Math.abs(ft.to[axis] - ft.from[axis]));
  return m;
}

/** Every move that re-targets the chest or the head, with its excursion. §2.4 rule 3's cap. */
export function retargets(moves: readonly Move[]): Array<{ id: string; chest: number; head: number }> {
  return moves
    .map((mv) => ({ id: mv.id, chest: excursion(mv, 'chest'), head: excursion(mv, 'head') }))
    .filter((r) => r.chest > 0 || r.head > 0);
}

// ---------------------------------------------------------------------------
// §2.5's two scripts
// ---------------------------------------------------------------------------
//
// EVERY NUMBER BELOW IS RELATIVE TO THE REST POSE, because `types.ts` says so:
// `export type Euler3 = Vec3;  // degrees, XYZ, relative to rest`. §2.5 tabulates ABSOLUTES
// ("head X +14 → +24" against a rest of +14), so each cell here is §2.5's value minus the rest
// value of `cast.ts`, and the comment above each move quotes §2.5 verbatim so the subtraction
// is auditable line by line. `relOf()` below does the subtraction for the test rather than
// letting it be a claim.
//
// COMPOSITION, which is what makes "relative" well defined (§2.4 rule 9, and `pose.ts`
// implements it): a bone's Euler on one axis is the value of the LATEST-STARTED move driving
// that (bone, axis) — not a sum over moves, because a sum would add a finished move's `to` to
// its successor's and the Auditor's forearm would end at 56° instead of 33°. The sum is across
// the three AXES, which is exactly the additive XYZ composition rule 9 describes. Since no two
// moves ever overlap on one (bone, axis), "latest started" is never ambiguous, and successive
// moves on one axis chain `to → from` so the curve is continuous.

/**
 * The reach deviation lived in the REST POSE, not in a move: §2.5's row for T 0 → 7.4 is
 * "Seated rest; pen hovering 4.5 cm above the pad" with an empty bones column, so the hover
 * has to be posed and not animated — if it were a move, `activeAt(0)` would be non-empty and
 * §2.4 rule 7's "Head drift only" for that row could never run. ERRATA 12-04 03:35 withdrew the
 * deviation (0): see `SEATED_LEAN_FIX_DEG`. The name is kept for the barrel.
 */
export { SEATED_LEAN_FIX_DEG as WRITE_LEAN_DEG } from './cast';

/**
 * ERRATA 23:37: the pen LANDS. §2.6 parks the tip 4.5 cm over line 1's start until T 7.4 and
 * starts the stroke ON the paper, so the tip schedule dropped 45 mm between two 1/60 s frames
 * (measured 7.400 → 7.417: forearmR 41.8 mm, handR 38.1 mm). `caller.land` is that drop as a
 * move of §2.4 rule 2's own duration, travelTime(4.5) = 0.885 s, ENDING at 7.4 so the nib still
 * touches at §2.6's 7.4 and `caller.write` keeps §2.5's 7.4 → 12.03.
 */
export const PEN_LAND_S = travelTime(HOVER_H * 100);

/**
 * §2.5's mug lift, RE-PLACED by ERRATA 12-04 03:39 ("the mug sip target is re-placed within reach,
 * ≤ 0.50 m from shoulderL, so IK does not clamp").
 *
 * These are no longer wrist points: they are where the `handL.mug` SOCKET goes (`rig.ts`
 * `SOCKET`, hand-local (0, −0.09, +0.022)), carried by `ik.ts` `solveArmToGrip` with the hand held
 * at the world orientation `mugGripQuat()` so a mug on that socket stays upright all the way.
 *
 * `MUG_DOWN_AT` is a handle on the desk: y = desk top 0.75 + 0.55 × the mug's 0.095 (`kit/desk.ts`'s
 * own handle height), 0.49 m out from her turned left shoulder (−8.2193, 0.9865, 8.4888 for every
 * T ≥ 14.85, measured) along the horizontal line to the mug's handle. `MUG_LIFT_AT` is §2.5's
 * 22 cm straight above it, which is 0.491 m from that shoulder. §2.5's own points — the mug's
 * centre (−7.95, 0.75, 9.15) and 22 cm over it — are 0.738 m and 0.765 m from it against 0.52 m of
 * arm: she cannot reach the mug where `kit/desk.ts` stands it, so the pick-up is only coherent if
 * the mug stands with its handle on `MUG_DOWN_AT` (reported for a ruling; `desk.ts`'s mug is kitA's).
 */
export const MUG_DOWN_AT = [-7.996, 0.802, 8.925] as const;
export const MUG_LIFT_AT = [MUG_DOWN_AT[0], MUG_DOWN_AT[1] + 0.22, MUG_DOWN_AT[2]] as const;

/** The yaw of the carrying hand about world Y, degrees: her fingers lie along shoulder → handle. */
export const MUG_GRIP_YAW_DEG = 27;

/**
 * The carrying hand's WORLD orientation: fingers (hand −Y) level along the grip yaw, palm normal
 * (hand +Z) level and medial — toward the mug's body — and hand +X straight up, which for `handL`
 * is the thumb side. Constant through the lift and the lowering.
 */
export function mugGripQuat(out = new THREE.Quaternion()): THREE.Quaternion {
  const a = THREE.MathUtils.degToRad(MUG_GRIP_YAW_DEG);
  const f = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));        // fingers
  const n = new THREE.Vector3(-Math.cos(a), 0, Math.sin(a));       // palm normal
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), f.negate(), n));
}

/**
 * An IK move that eases IN from the held resting arm (`setRestHand`) instead of snapping to its
 * solve: `buildPaper` slerps the arm's local rotations from the held pose to the solve on a
 * smoothstep over the move. ERRATA 23:37: the mug lift jumped the left wrist 297.8 mm in one
 * frame at 38.0 (and the lowering 149.5 mm at 42.0, a constant target 22 cm under the last).
 *
 * `grip` (fig5): the track's target is a hand-local point's, with the hand held at a world
 * orientation (`ik.ts` `solveArmToGrip`), instead of the pen tip's on the writing wrist.
 */
export type EasedIKTrack = IKTrack & {
  readonly easeFromRest?: boolean;
  readonly grip?: { readonly local: readonly [number, number, number]; readonly quat: THREE.Quaternion; readonly minElbowY?: number };
};

const smooth01 = (x: number): number => THREE.MathUtils.smoothstep(x, 0, 1);

/**
 * §2.5's "Pen to rest: lifts 6 cm and lays it down": the hand turns about the FOREARM's X (a
 * move's Euler is in the parent's frame). fig5: with the writing wrist rolled thumb-up
 * (`rig.ts` `WRIST_ROLL_DEG`) the direction that lifts the nib off the paper is −X; +12 drove
 * it 20 mm INTO the pad (measured, zz probe at T 13.2).
 */
export const PEN_REST_X = -12;

/**
 * fig6, ERRATA 12-04 18:10 ("lowers the writing mitten's hover after T 14.5 to ≤ 8 mm"). The X
 * turn alone lifts the WHOLE mitten with the nib: 23.8 mm over the pad top at the move's end
 * (T 13.18), and her turn (chest Y +18, 12.6 → 14.5) carries the held arm up another 6 mm, so from
 * 14.5 to the end the mitten hovered 30.1 mm over the paper with the nib 7.5 mm up. Even with no
 * pen-rest turn at all the turn leaves it 13.6 mm up (the elbow floor holds the joint and the
 * swivel climbs 13° → 20°), so X alone cannot meet ≤ 8 mm.
 *
 * So the pen-rest also ROLLS the mitten back onto its little-finger edge: Y −28 (about the hand's
 * own length) and Z −5, X −12 kept. A 1°-step grid over (X, Y, Z) on the shipped arm (zz probe:
 * mitten low point = the lowest of the hand floor's own `handPointsR`, nib = `penTip`) put this one
 * at mitten 2.2 mm / nib 3.2 mm over the pad top from T 14.5 to the end (elevation 44.2°, the
 * write's own ~45°), the nib still lifting 12.0 mm off the paper at the move's end, and the hand
 * floor never broken on the way (lowest mitten point 0.49 mm, T 12.0–15.0 at 0.02 s).
 */
export const PEN_REST: readonly [number, number, number] = [PEN_REST_X, -28, -5];

/** The Caller's head X while she writes and after her turn, RELATIVE to rest (ERRATA 03:35). */
const HEAD_WRITE = CALLER_HEAD_WRITE_X - CALLER_HEAD_REST_X;
const HEAD_ROAD = CALLER_HEAD_ROAD_X - CALLER_HEAD_REST_X;

export function callerMoves(padMatrix: THREE.Matrix4, inkEndU?: () => number): Move[] {
  // F9 (scene10): line 1's nib contact ends where the desk measured its ink to end.
  const lines = padLines(inkEndU);
  const sched = penSchedule(lines, PEN_T0);
  const track = penTrack(lines, PEN_T0, padMatrix);
  const t0 = sched.strokes[0][0];
  // The parked hover (`target` at T ≤ the first stroke) and the stroke's first point.
  const hover = track.target(t0);
  const nib = track.target(t0 + 1e-9);
  const land: IKTrack = {
    chain: 'armR',
    pole: track.pole,
    target: (t) => hover.clone().lerp(nib, smooth01((t - (t0 - PEN_LAND_S)) / PEN_LAND_S)),
  };
  // At exactly 7.4 the write is the latest-started move but `penTrack` still reports the
  // hover there (its parked branch is T ≤ 7.4): one frame 45 mm up. The write starts on the nib.
  const write = { ...track, target: (t: number) => (t <= t0 ? nib.clone() : track.target(t)) };
  // fig5: the socket the mug rides, and the elbow kept over the desk top (0.75 + forearm r 0.038).
  const grip = { local: SOCKET['handL.mug'].at, quat: mugGripQuat(), minElbowY: 0.75 + CALLER_RINGS.forearmL[0] };
  const lift: EasedIKTrack = {
    chain: 'armL',
    pole: [0.30, -0.40, 0.10],
    target: () => new THREE.Vector3(...MUG_LIFT_AT),
    easeFromRest: true,
    grip,
  };
  const lower: EasedIKTrack = {
    chain: 'armL',
    pole: [0.30, -0.40, 0.10],
    target: (t) => new THREE.Vector3(...MUG_LIFT_AT)
      .lerp(new THREE.Vector3(...MUG_DOWN_AT), smooth01((t - 42.0) / (45.2 - 42.0))),
    grip,
  };

  return [
    // §2.5: "6.3 → 8.2 | head, neck | head X +14 → +24; neck X +4 → +8 | Leads the hand by
    // 1.1 s". Rest: head X +14, neck X +4.
    {
      id: 'caller.headLead',
      t0: 6.3,
      t1: 8.2,
      bones: { head: { from: E(0), to: E(HEAD_WRITE) }, neck: { from: E(0), to: E(4) } },
    },
    // §2.5: "Torso: spine X +8 → +11 at 7.4–9.7". Rest spine X is +8 plus the reach fix, and
    // the move itself is §2.5's literal 3° on top of whatever the rest is.
    { id: 'caller.lean', t0: 7.4, t1: 9.7, bones: { spine: { from: E(0), to: E(3) } } },
    // §2.5: "7.4 → 12.03 | upperArmR, forearmR, handR (IK) | Writes 3 lines (§2.6)".
    { id: 'caller.land', t0: t0 - PEN_LAND_S, t1: t0, ik: land },
    { id: 'caller.write', t0, t1: sched.end, ik: write },
    // §2.5: "12.1 → 13.18 | handR | Pen to rest: lifts 6 cm and lays it down (D 1.08)".
    { id: 'caller.penRest', t0: 12.1, t1: 12.1 + travelTime(6), bones: { handR: { from: E(0), to: E(...PEN_REST) } } },
    // §2.5: "12.6 → 14.5 | chest, head | World yaw 0 → +48 (chest Y 0 → +18 leads; head Y
    // 0 → +30 trails +0.35 s); head X +24 → +4". Rest chest Y 0, head X +14.
    { id: 'caller.turn.chest', t0: 12.6, t1: 14.5, bones: { chest: { from: E(0, 0), to: E(0, 18) } } },
    {
      id: 'caller.turn.head',
      t0: 12.6 + HEAD_OFFSET,
      t1: 14.5 + HEAD_OFFSET,
      bones: { head: { from: E(HEAD_WRITE, 0), to: E(HEAD_ROAD, 30) } },
    },
    // §2.5: "38.0 → 41.2 | handL (IK), forearmL | Mug lift 22 cm (D 3.16) … lowering
    // 42.0 → 45.2 | P1". The duration is the law's: travelTime(22) = 3.16, so it ends at
    // 41.16 rather than §2.5's rounded 41.2.
    // ERRATA 23:37: the lift eases in from the held resting hand; the lowering travels from
    // the lift's point down to the desk instead of starting there.
    { id: 'caller.mugLift', t0: 38.0, t1: 38.0 + travelTime(22), ik: lift },
    { id: 'caller.mugLower', t0: 42.0, t1: 45.2, ik: lower },
  ];
}

export function auditorMoves(): Move[] {
  return [
    // §2.5: "17.9 → 19.8 | chest, head | World yaw 0 → −41 (chest Y 0 → −11 leads; head Y
    // 0 → −30 trails +0.35 s); head X 0 → −12 | Leads the slam".
    { id: 'auditor.look.chest', t0: 17.9, t1: 19.8, bones: { chest: { from: E(0, 0), to: E(0, -11) } } },
    {
      id: 'auditor.look.head',
      t0: 17.9 + HEAD_OFFSET,
      t1: 19.8 + HEAD_OFFSET,
      bones: { head: { from: E(0, 0), to: E(-12, -30) } },
    },
    // §2.5: "18.9 → 19.4 | chest | X 0 → −3 → 0 (startle), additive on the cascade's Y | Two
    // smoothsteps, 0.25 s each". THE one legal same-bone overlap in either script (rule 9).
    { id: 'auditor.startle', t0: 18.9, t1: 19.15, bones: { chest: { from: E(0), to: E(-3) } } },
    { id: 'auditor.startle.back', t0: 19.15, t1: 19.4, bones: { chest: { from: E(-3), to: E(0) } } },
    // §2.5: "19.3 → 22.85 | upperArmL/R, forearmL/R | Arms crossed → hands on hips … |
    // Cascade: forearm first, upper arm +0.54", FROM ERRATA 20:27's crossed arms (cast.ts's
    // AUDITOR_REST) TO ERRATA 23:30's graded hips pose (`HIPS_ABS`). Values are relative to rest.
    {
      id: 'auditor.hips.fore',
      t0: 19.3,
      t1: 22.85 - CASCADE_GESTURE.upperArm,
      // ERRATA 23:30: the mittens turn onto the hips with the forearms (the wrist leads).
      bones: {
        forearmL: { from: E(0), to: relA('forearmL', HIPS_ABS.forearmL) },
        forearmR: { from: E(0), to: relA('forearmR', HIPS_ABS.forearmR) },
        handL: { from: E(0), to: relA('handL', HIPS_ABS.handL) },
        handR: { from: E(0), to: relA('handR', HIPS_ABS.handR) },
      },
    },
    {
      id: 'auditor.hips.upper',
      t0: 19.3 + CASCADE_GESTURE.upperArm,
      t1: 22.85,
      bones: {
        upperArmL: { from: E(0, 0, 0), to: relA('upperArmL', HIPS_ABS.upperArmL) },
        upperArmR: { from: E(0, 0, 0), to: relA('upperArmR', HIPS_ABS.upperArmR) },
      },
    },
    // §2.5: "21.0 → 23.4 | root | yaw −90 → −137 (feet pivot)". `rootYaw` is ABSOLUTE: it is
    // not an `Euler3` and `Pose.rootYaw` is the world value.
    { id: 'auditor.pivot', t0: 21.0, t1: 23.4, rootYaw: { from: -90, to: -137 } },
    // §2.5: "22.0 → 23.9 | chest, head | World yaw −41 → −8 (chest Y −11 → 0, 11°; head Y
    // −30 → −8, 22°); head X −12 → −24 | Leads the hand".
    { id: 'auditor.board.chest', t0: 22.0, t1: 23.9, bones: { chest: { from: E(0, -11), to: E(0, 0) } } },
    {
      id: 'auditor.board.head',
      t0: 22.0 + HEAD_OFFSET,
      t1: 23.9 + HEAD_OFFSET,
      bones: { head: { from: E(-12, -30), to: E(-24, -8) } },
    },
    // §2.5's "22.9 → 25.54" visor push is CUT (ERRATA 20:28): the right hand stays on the hip
    // until the 31.4 phone reach, and the brim rides the 24.6 head pitch like the rest of him.
    // §2.5: "24.6 → 26.3 | chest, head | World pitch −24 → +18 (chest X 0 → +12 leads; head X
    // −24 → +6 trails +0.35 s) | Trails the bob's drop by 1.0 s".
    { id: 'auditor.bob.chest', t0: 24.6, t1: 26.3, bones: { chest: { from: E(0), to: E(12) } } },
    {
      id: 'auditor.bob.head',
      t0: 24.6 + HEAD_OFFSET,
      t1: 26.3 + HEAD_OFFSET,
      bones: { head: { from: E(-24, -8), to: E(6, -8) } },
    },
    // §2.5: "26.8 → 30.4 | root, pelvis | yaw −137 → +10 in two smoothsteps (26.8–28.6,
    // 28.6–30.4); pelvis Z ±2 weight shift". ERRATA 23:36 OVERRIDES the pelvis half: the
    // contrapposto stride (cast.ts `AUDITOR_STANCE_BONES`) is "held through every move", and a
    // pelvis Z of −4 under it would lift the planted right sole 7 mm and sink the free left
    // toe (the legs hang from the pelvis). The weight already sits on the right leg, so the
    // turn is the root yaw alone.
    { id: 'auditor.turn.a', t0: 26.8, t1: 28.6, rootYaw: { from: -137, to: -63.5 } },
    { id: 'auditor.turn.b', t0: 28.6, t1: 30.4, rootYaw: { from: -63.5, to: 10 } },
    // §2.5: "31.4 → 32.0 | head | World pitch +18 → +4 → +12 (head X +6 → −8 → 0, chest held
    // at +12) | A nod as the target snaps. P1".
    { id: 'auditor.nod', t0: 31.4, t1: 31.7, bones: { head: { from: E(6, -8), to: E(-8, -8) } } },
    { id: 'auditor.nod.back', t0: 31.7, t1: 32.0, bones: { head: { from: E(-8, -8), to: E(0, -8) } } },
    // §2.5: "31.4 → 35.34 | upperArmR, forearmR, handR | Hip → waistcoat pocket → phone at
    // the chest, 28 cm (D 3.94) … | Torso X +4 at 31.4–33.7".
    // FROM the hip (the hips move's end — the visor push is cut) TO `PHONE_ABS` (ERRATA 20:35).
    {
      id: 'auditor.phone',
      t0: 31.4,
      t1: 31.4 + travelTime(28),
      bones: {
        upperArmR: { from: relA('upperArmR', HIPS_ABS.upperArmR), to: relA('upperArmR', PHONE_ABS.upperArmR) },
        forearmR: { from: relA('forearmR', HIPS_ABS.forearmR), to: relA('forearmR', PHONE_ABS.forearmR) },
        handR: { from: relA('handR', HIPS_ABS.handR), to: relA('handR', PHONE_ABS.handR) },
      },
    },
    { id: 'auditor.torso', t0: 31.4, t1: 33.7, bones: { spine: { from: E(0), to: E(4) } } },
    // §2.5: "34.4 → 36.2 | head | World pitch +12 → +26 (head X 0 → +14, chest held at +12)".
    { id: 'auditor.settle', t0: 34.4, t1: 36.2, bones: { head: { from: E(0, -8), to: E(14, -8) } } },
    // §2.5: "35.4 → 35.96 | forearmR | X −2 → +2 → 0 (thumb tap, 2 cm, D 0.56)", about the
    // re-solved reach's end (ERRATA 20:35: "re-solves … the tap's absolute values; the tap
    // still lands at 35.4"). The two halves sum to travelTime(2) = 0.56 and the FIRST keeps
    // the bare id `auditor.tap`, because the accept reads `activeAt(35.4)` and looks for
    // exactly that string. §2.5's own `from` of −2 against the reach's end is a 2° step at
    // 35.4; it is §2.5's step, kept rather than smoothed, and reported.
    {
      id: 'auditor.tap',
      t0: 35.4,
      t1: 35.4 + travelTime(2) / 2,
      bones: {
        forearmR: {
          from: relA('forearmR', [PHONE_ABS.forearmR[0] - TAP_DEG, 0, 0]),
          to: relA('forearmR', [PHONE_ABS.forearmR[0] + TAP_DEG, 0, 0]),
        },
      },
    },
    {
      id: 'auditor.tap.back',
      t0: 35.4 + travelTime(2) / 2,
      t1: 35.4 + travelTime(2),
      bones: {
        forearmR: {
          from: relA('forearmR', [PHONE_ABS.forearmR[0] + TAP_DEG, 0, 0]),
          to: relA('forearmR', PHONE_ABS.forearmR),
        },
      },
    },
    // §2.5: "36.3 → 38.3 | chest, head | World pitch +26 → −14 (chest X +12 → 0, 12°; head X
    // +14 → −14, 28°); world yaw −8 → −20 (head Y) | '…copying it.'".
    { id: 'auditor.up.chest', t0: 36.3, t1: 38.3, bones: { chest: { from: E(12), to: E(0) } } },
    {
      id: 'auditor.up.head',
      t0: 36.3 + HEAD_OFFSET,
      t1: 38.3 + HEAD_OFFSET,
      bones: { head: { from: E(14, -8), to: E(-14, -20) } },
    },
  ];
}

/** §2.5's absolute value minus the rest value — the subtraction every comment above claims. */
export function relOf(absolute: number, rest: number): number {
  return absolute - rest;
}
