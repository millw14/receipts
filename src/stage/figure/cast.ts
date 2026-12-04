/**
 * src/stage/figure/cast.ts — the two `FigureSpec`s, their rest poses and the slot inks.
 * Owner `fig`.
 *
 * DESIGN §2.0 (proportion canon), §2.1 (cast and the NINE inks), §2.2 (skeleton and the two
 * rest poses), §2.3 (ring radii per bone and the Auditor's per-bone factors).
 *
 * WHAT IS LOAD-BEARING HERE AND WHY IT IS NOT "JUST DATA".
 *
 *   1. `palette` is NINE slots in a fixed spelling — `hair, skin, top, top2, bottom, cuff,
 *      shoes, accent, visor` — because `types.ts` declares that record and a `Record` with a
 *      missing key is a type error, not a runtime surprise. `top2` equals `top` on the Caller
 *      (one torso layer) and `visor` is unused on her; both carry a real ink rather than a
 *      sentinel so no consumer has to branch on undefined.
 *
 *   2. `SLOT_BITE` is the §1.7 `uBite` of each slot, per figure, and it is PER FIGURE because
 *      the same slot is a different material on the two of them: the Caller's `top` is the
 *      sweater, which declares an explicit shade and therefore bypasses the shade law (bite
 *      0.00), while the Auditor's `top` is the shirt, which is cloth (0.55). A single
 *      slot→bite map would have to be wrong for one of them.
 *
 *   3. `SLOT_SHADE` carries ONLY the four explicit shades of §2.1. Every other slot derives
 *      its shade from `mix(lit × 0.26, INK, uBite)` in the shader, and `shadeOf()` reproduces
 *      it exactly — `figure.test.ts` checks the visor/cuff pair against §2's RE-RULED hexes
 *      (ERRATA 2026-12-03 08:40: `#615B89` / L* 40.814279456920474 front, `#4D486E` /
 *      32.445643945062656 back, at bite 0.55) rather than restating them, so a drift in
 *      `mat`'s law is caught there instead of on screen. (That assertion was missing until the
 *      Wave 1b-b merge, and the file cited a `cast.test` that has never existed.)
 *
 * THREE CONFLICTS IN THE SPEC, RECORDED RATHER THAN SMOOTHED OVER (all three measured, see
 * `figure.test.ts`'s `spec conflicts` block, which asserts the arithmetic of each):
 *
 *   A. §1.7's bite table gives `highlighter (hiWorld)` 0.42, and §1.7's own prose two
 *      paragraphs above lists `highlighter` among the materials that "declare an explicit
 *      `shade` … bypass the law entirely". §2.1 settles it for the figures: the headphone
 *      cups and the garters print "bite 0.00" with an explicit shade `#9C9A3A`. So `accent`
 *      is 0.00 here. The 0.42 row is unreachable for any surface §2 names.
 *
 *   B. §1.7 has NO row for the `outline` ink `#16112B` that §2.1 gives the shoes, and §2.1's
 *      shade column does not tabulate them either. 0.00 is the only value that keeps the
 *      shoe's shade darker than its lit colour: at the cloth bite 0.55 the law returns linear
 *      blue 0.1539 against the lit 0.0242 — a shaded shoe 6.4× BRIGHTER than a lit one. At
 *      0.00 it returns 0.0063, which is 0.26 × lit as the law intends.
 *
 *   C. §2.2's rest-offset chain sums to a crown at 1.75 m (0.92 + 0.10 + 0.20 + 0.20 + 0.09 +
 *      0.24), while §2.0's canon puts the Caller's crown at 6.75 HH = 1.62 m. The offsets win
 *      here, because `road` attaches the phone to `handR.phone` and `core` aliases
 *      `auditor.head`: those transforms have to be where §2.2 puts them or two other owners'
 *      anchors move. The 0.13 m is logged for the integrator, not absorbed.
 */
import type { BoneName, FigureSpec, Pose, Vec3 } from '../types';

/** DESIGN §2.0: one head-height, in metres. 1.62 / 6.75 and 1.86 / 7.40. */
export const HH = { caller: 0.240, auditor: 0.2514 } as const;

/** The nine `FigureSpec.palette` slots, in DESIGN §2.1's own order. */
export const SLOTS = [
  'hair', 'skin', 'top', 'top2', 'bottom', 'cuff', 'shoes', 'accent', 'visor',
] as const;
export type Slot = (typeof SLOTS)[number];

/**
 * DESIGN §2.2's rest offsets, metres, for the CALLER. `boneScale` scales each per bone.
 * Identical to `stub/figure.ts`'s table: compared element by element against that file at the
 * Wave 1b-b merge — same 19 bone keys, 0 differing components, `PELVIS_SEATED_Y` 0.52 on both.
 * NOTE: this docblock used to cite a `rig.test` that compares them
 * "element by element"; no such file exists and nothing on the branch performs that
 * comparison. It is named here as the gap it is rather than as a check that runs.
 */
export const REST_OFFSET: Record<Exclude<BoneName, 'root'>, Vec3> = {
  pelvis: [0, 0.92, 0],
  spine: [0, 0.10, 0],
  chest: [0, 0.20, 0],
  neck: [0, 0.20, 0],
  head: [0, 0.09, 0],
  clavL: [0.04, 0.16, 0],
  clavR: [-0.04, 0.16, 0],
  upperArmL: [0.15, 0, 0],
  upperArmR: [-0.15, 0, 0],
  forearmL: [0, -0.28, 0],
  forearmR: [0, -0.28, 0],
  handL: [0, -0.24, 0],
  handR: [0, -0.24, 0],
  thighL: [0.085, -0.04, 0],
  thighR: [-0.085, -0.04, 0],
  shinL: [0, -0.42, 0],
  shinR: [0, -0.42, 0],
  footL: [0, -0.42, 0],
  footR: [0, -0.42, 0],
};

/** DESIGN §2.2: the seated pelvis sits at 0.52 instead of 0.92. */
export const PELVIS_SEATED_Y = 0.52;

/**
 * Segment length and the LOCAL direction the segment runs, per bone. For every bone but the
 * four tips it is the child's offset, so the tube cannot disagree with the skeleton; the tips
 * carry §2.2's own "Length" column — head 0.24 (+Y), hand 0.17 (−Y), foot 0.23 TOWARD +Z, and
 * the clavicle's 0.15 is its own length because `upperArm` hangs off it sideways at 0.15.
 */
export const SEGMENT: Record<Exclude<BoneName, 'root'>, { dir: Vec3; len: number }> = {
  pelvis: { dir: [0, 1, 0], len: 0.10 },
  spine: { dir: [0, 1, 0], len: 0.20 },
  chest: { dir: [0, 1, 0], len: 0.20 },
  neck: { dir: [0, 1, 0], len: 0.09 },
  head: { dir: [0, 1, 0], len: 0.24 },
  clavL: { dir: [1, 0, 0], len: 0.15 },
  clavR: { dir: [-1, 0, 0], len: 0.15 },
  upperArmL: { dir: [0, -1, 0], len: 0.28 },
  upperArmR: { dir: [0, -1, 0], len: 0.28 },
  forearmL: { dir: [0, -1, 0], len: 0.24 },
  forearmR: { dir: [0, -1, 0], len: 0.24 },
  handL: { dir: [0, -1, 0], len: 0.17 },
  handR: { dir: [0, -1, 0], len: 0.17 },
  thighL: { dir: [0, -1, 0], len: 0.42 },
  thighR: { dir: [0, -1, 0], len: 0.42 },
  shinL: { dir: [0, -1, 0], len: 0.42 },
  shinR: { dir: [0, -1, 0], len: 0.42 },
  footL: { dir: [0, 0, 1], len: 0.23 },
  footR: { dir: [0, 0, 1], len: 0.23 },
};

/** DESIGN §2.3's "Rings" column: 5, 3 or 2 rings per bone — and 7 on the head (ERRATA 20:26). */
export const RING_COUNT: Record<Exclude<BoneName, 'root'>, 2 | 3 | 5 | 7> = {
  pelvis: 3, spine: 3, chest: 5, neck: 2, head: 7,
  clavL: 2, clavR: 2,
  upperArmL: 5, upperArmR: 5,
  forearmL: 5, forearmR: 5,
  handL: 3, handR: 3,
  thighL: 5, thighR: 5,
  shinL: 5, shinR: 5,
  footL: 3, footR: 3,
};

/**
 * DESIGN §2.3's ring placement: "rings at 0, 0.06L, 0.5L, 0.94L, L for a 5-ring bone (a 3-ring
 * bone drops the two fillet rings; a 2-ring bone is 0, L)". The 0.06 and 0.94 rings are the
 * JOINT FILLET rings, and they are the ones weighted 50/50 in `skin.ts`.
 */
export const RING_T: Record<2 | 3 | 5 | 7, readonly number[]> = {
  2: [0, 1],
  3: [0, 0.5, 1],
  5: [0, 0.06, 0.5, 0.94, 1],
  // ERRATA 20:26: "the head is 7 rings on a sine radius profile" — evenly spaced, so the crown
  // and the chin are rings 0 and 6 and the widest ring (t 0.5) is §2.3's r@50 % exactly.
  7: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1],
};

/** §2.3's radius column, linear between the 0 / 50 % / 100 % values. In `cast.ts` and not in
 *  `skin.ts` so that `rig.ts` can read it without the two modules importing each other. */
export function radiusAt(r: readonly [number, number, number], t: number): number {
  if (t <= 0.5) return r[0] + (r[1] - r[0]) * (t / 0.5);
  return r[1] + (r[2] - r[1]) * ((t - 0.5) / 0.5);
}

/** ERRATA 20:26's sine exponent: r = r50 · sin(π·t)^0.6. */
export const HEAD_SINE_EXP = 0.6;

/**
 * ERRATA 20:26: "Head rings follow r = r50·sin(π·t)^0.6, floored at the crown and chin
 * radii." The floor is the chin's r@0 on the lower half and the crown's r@100 % on the upper,
 * so t 0 and t 1 land on §2.3's own end radii and t 0.5 on r@50 %. Linear §2.3 made a double
 * cone with a flat 8.8 cm crown — the hex bolt.
 */
export function headRadiusAt(r: readonly [number, number, number], t: number): number {
  const s = r[1] * Math.pow(Math.max(Math.sin(Math.PI * Math.min(Math.max(t, 0), 1)), 0), HEAD_SINE_EXP);
  return Math.max(s, t <= 0.5 ? r[0] : r[2]);
}

/** The radius law a bone's rings follow: the head's sine profile, every other bone's linear. */
export function boneRadiusAt(bone: string, r: readonly [number, number, number], t: number): number {
  return bone === 'head' ? headRadiusAt(r, t) : radiusAt(r, t);
}

/** DESIGN §2.3: the head's five rings are scaled on Z by 0.86 — an ovoid, not a ball. */
export const HEAD_Z_SCALE = 0.86;

/** DESIGN §2.3: the mitten paddle is the hex tube scaled on Z to 0.45. */
export const HAND_Z_SCALE = 0.45;

/** DESIGN §2.2's "Auditor ×" column — BONE LENGTHS, bone for bone. */
export const AUDITOR_BONE_SCALE: Partial<Record<BoneName, number>> = {
  pelvis: 1.12, spine: 1.12, chest: 1.10, neck: 1.05, head: 1.04,
  clavL: 1.05, clavR: 1.05,
  upperArmL: 1.18, upperArmR: 1.18,
  forearmL: 1.21, forearmR: 1.21,
  handL: 1.12, handR: 1.12,
  thighL: 1.19, thighR: 1.19,
  shinL: 1.19, shinR: 1.19,
  footL: 1.17, footR: 1.17,
};

/**
 * DESIGN §2.3's "Auditor ×" column — RING RADII, which is a DIFFERENT column from the bone
 * lengths above and disagrees with it on every row. The head's 0.988 is the one §2.3 writes a
 * whole paragraph defending: a uniform 1.047 would give him the Caller's head proportion on a
 * taller body and cost one of §2.7's four silhouette reads.
 */
export const AUDITOR_RING_SCALE: Record<Exclude<BoneName, 'root'>, number> = {
  pelvis: 0.90, spine: 0.93, chest: 0.95, neck: 0.95, head: 0.988,
  clavL: 1.00, clavR: 1.00,
  upperArmL: 0.88, upperArmR: 0.88,
  forearmL: 0.86, forearmR: 0.86,
  handL: 0.95, handR: 0.95,
  thighL: 0.92, thighR: 0.92,
  shinL: 0.90, shinR: 0.90,
  footL: 1.05, footR: 1.05,
};

/** DESIGN §2.3's ring-radius table, CALLER, circumradius in metres at 0 / 50 % / 100 %. */
export const CALLER_RINGS: Record<Exclude<BoneName, 'root'>, readonly [number, number, number]> = {
  pelvis: [0.170, 0.165, 0.150],
  spine: [0.150, 0.146, 0.142],
  chest: [0.142, 0.165, 0.178],
  neck: [0.058, 0.056, 0.054],
  // ERRATA 23:33: the chin ring (r@0) ≥ the neck's top ring + 6 mm, both figures: 0.0605 against
  // 0.054 (the Auditor's ×0.988 / ×0.95 give 0.0598 against 0.0513). §2.3's 0.050 was 4 mm UNDER it.
  head: [0.0605, 0.0865, 0.044],
  clavL: [0.052, 0.048, 0.044],
  clavR: [0.052, 0.048, 0.044],
  upperArmL: [0.050, 0.044, 0.038],
  upperArmR: [0.050, 0.044, 0.038],
  forearmL: [0.038, 0.033, 0.027],
  forearmR: [0.038, 0.033, 0.027],
  handL: [0.030, 0.034, 0.026],
  handR: [0.030, 0.034, 0.026],
  thighL: [0.085, 0.074, 0.060],
  thighR: [0.085, 0.074, 0.060],
  shinL: [0.060, 0.048, 0.034],
  shinR: [0.060, 0.048, 0.034],
  footL: [0.034, 0.042, 0.030],
  footR: [0.034, 0.042, 0.030],
};

const scaleRings = (
  src: Record<Exclude<BoneName, 'root'>, readonly [number, number, number]>,
  k: Record<Exclude<BoneName, 'root'>, number>,
): Record<Exclude<BoneName, 'root'>, readonly [number, number, number]> => {
  const out = {} as Record<Exclude<BoneName, 'root'>, readonly [number, number, number]>;
  for (const b of Object.keys(src) as Array<Exclude<BoneName, 'root'>>) {
    const [a, m, z] = src[b];
    out[b] = [a * k[b], m * k[b], z * k[b]];
  }
  return out;
};

/** The Auditor's radii: §2.3's Caller column × §2.3's ring factor, computed, never retyped. */
export const AUDITOR_RINGS = scaleRings(CALLER_RINGS, AUDITOR_RING_SCALE);

/**
 * THE AUDITOR'S THIGH AXIS, |x| about the pelvis — auditor.svg "RING AND SEAM FIXES" note 8, which
 * the rig had not carried out (fig4 polish; the round-4 art pass's MAJOR "the silhouette steps
 * outward at the hip … a 3 to 5 css px ledge each side … he reads as a mannequin on stilts").
 * §2.2's ±0.085 × his thigh factor 1.19 put the axis at ±0.1012, and with §2.3's thigh r@0 0.0782
 * the thighs spanned 0.3587 m against §2.0's hip width of 1.19 HH = 0.2992 m: thighs wider than
 * hips, which is the ledge and which turned his 0.75 hip/shoulder read into 0.90. The sheet sets
 * the thighs FLUSH with §2.0's hip width: axis = hip width / 2 − thigh r@0 = 0.0714. The Caller's
 * §2.2 value is already flush to 0.4 mm (the sheet's evidence that flush is the rule), so hers is
 * unchanged. Only x moves; y (−0.0476) and the pelvis drop ring under it are as before.
 */
export const AUDITOR_HIP_WIDTH = 1.19 * HH.auditor;
export const AUDITOR_THIGH_X = AUDITOR_HIP_WIDTH / 2 - AUDITOR_RINGS.thighL[0];

// ---------------------------------------------------------------------------
// The nine inks (DESIGN §2.1), their bites (§1.7) and the four explicit shades
// ---------------------------------------------------------------------------

/** §1.7's bite rows, by name, so a slot's value is traceable to a row and not to a literal. */
export const SLOT_BITE: Record<'caller' | 'auditor', Record<Slot, number>> = {
  caller: {
    hair: 0.00,     // §1.7 "hair" — explicit shade
    skin: 0.26,     // §1.7 "skin"
    top: 0.00,      // §1.7 "sweater" — explicit shade
    top2: 0.00,     // = top; she has one torso layer
    bottom: 0.55,   // §1.7 "trousers"
    cuff: 0.55,     // §2.1's RULED 12-03: paper cuffs are worn CLOTH, not the die-cut stub
    shoes: 0.00,    // conflict B above: §1.7 has no row for the `outline` ink
    accent: 0.00,   // conflict A above: the highlighter declares an explicit shade
    visor: 0.55,    // unused on her; carries the cuff's row so the slot is never undefined
  },
  auditor: {
    hair: 0.00,
    skin: 0.26,
    top: 0.55,      // §1.7 "shirt"
    top2: 0.55,     // §1.7 "waistcoat"
    bottom: 0.00,   // §2.1: his trousers are the explicit `#1B1247`
    cuff: 0.55,
    shoes: 0.00,
    accent: 0.00,
    visor: 0.55,    // §1.7 "visor", and §2.1's RULED 12-03 keeps it at cloth
  },
};

/** DESIGN §2.1's "Colours — shade" column, the EXPLICIT entries only. */
export const SLOT_SHADE: Record<'caller' | 'auditor', Partial<Record<Slot, string>>> = {
  caller: { hair: '#1B1247', top: '#2A1F63', top2: '#2A1F63', accent: '#9C9A3A' },
  auditor: { hair: '#1B1247', bottom: '#1B1247', accent: '#9C9A3A' },
};

/**
 * DESIGN §2.1's nine lit inks for the Caller. `top2` = `top`: one torso layer. `visor` is
 * unused and carries the cuff ink.
 */
export const CALLER: FigureSpec = {
  id: 'caller',
  boneScale: {},
  seated: true,
  build: 'paper',
  headHeight: HH.caller,
  rings: CALLER_RINGS,
  palette: {
    hair: '#302171',
    skin: '#EDE5DA',
    top: '#443493',
    top2: '#443493',
    bottom: '#6F6A9E',
    cuff: '#E6E1EC',
    shoes: '#16112B',
    accent: '#E9E64A',
    visor: '#E6E1EC',
  },
};

/** DESIGN §2.1. §2.1 tabulates no hair ink for the Auditor; the table's one hair ink is used. */
export const AUDITOR: FigureSpec = {
  id: 'auditor',
  boneScale: AUDITOR_BONE_SCALE,
  seated: false,
  build: 'paper',
  headHeight: HH.auditor,
  rings: AUDITOR_RINGS,
  palette: {
    hair: '#302171',
    skin: '#EDE5DA',
    top: '#F7F3EA',
    top2: '#5B5590',
    bottom: '#302171',
    cuff: '#E6E1EC',
    shoes: '#16112B',
    accent: '#E9E64A',
    visor: '#E6E1EC',
  },
};

/**
 * The forward lean added to §2.2's `spine X +8`, degrees. WITHDRAWN by ERRATA 12-04 03:35 ("reach
 * is fixed by geometry, not posture … The 22° deviation is withdrawn"): 0.
 *
 * The history, so nobody re-derives it. With §2.2's seated root at z 8.36 the pad was 117 mm out
 * of the pen's reach at §2.2's own spine X +8 (shoulder → farthest of §2.6's pen points 647 mm,
 * against a 530 mm tip reach), and fig1 bought the reach with +22° of spine. That hunch is what
 * the round-4 art pass graded as a box-headed robot: at K1 T 9.5 the face was 1.4 % of the head
 * silhouette and the shoulders stood at ear height.
 *
 * 03:35 moves the chair instead (`kit/desk.ts` `CHAIR_C` z 8.32 → 8.42) and the seated root with
 * it (`CALLER_SEAT_Z`); 03:36 moves the pen tip to the edge of a rolled mitten (`rig.ts`
 * `PEN_TIP_LOCAL`, `WRIST_ROLL_DEG`). Measured on that body (`figure.test.ts`, "ERRATA 03:35" and
 * "never puts the hand through the desk"): every sample of §2.6's three lines solves with
 * residual 0 and no clamp at spine X +8 → +11 and head X ≤ +4, and the ear stands 0.220 m above
 * the acromion at T 9.5 (0.130 m with the withdrawn posture put back on the same seat).
 *
 * The constant stays, at 0, because `moves.ts` re-exports it as `WRITE_LEAN_DEG` through the
 * figure barrel.
 */
export const SEATED_LEAN_FIX_DEG = 0;

/** ERRATA 12-04 03:35: the seated root follows the chair 0.10 m toward the desk (§2.2's z 8.36). */
export const CALLER_SEAT_Z = 8.46;

/** ERRATA 12-04 03:35: head pitch ≤ +4 relative to the neck. */
export const CALLER_HEAD_REST_X = 2;
export const CALLER_HEAD_WRITE_X = 4;
export const CALLER_HEAD_ROAD_X = -8;

/** DESIGN §2.2's "Caller seated rest pose", degrees, XYZ. */
export const CALLER_REST: Pose = {
  rootPos: [-8.40, 0, CALLER_SEAT_Z],
  rootYaw: 0,
  bones: {
    thighL: [-88, 0, 0], thighR: [-88, 0, 0],
    shinL: [92, 0, 0], shinR: [92, 0, 0],
    footL: [-4, 0, 0], footR: [-4, 0, 0],
    spine: [8 + SEATED_LEAN_FIX_DEG, 0, 0], chest: [6, 0, 0], head: [CALLER_HEAD_REST_X, 0, 0],
    // §2.2's pose block does not list the neck, but §2.5's first Caller move reads
    // "neck X +4 → +8" at T 6.3 — a move's `from` is the rest value by definition, so the
    // seated neck rests at +4. Taken from §2.5 rather than invented.
    neck: [4, 0, 0],
  },
};

/**
 * ERRATA 23:36 — "a relaxed contrapposto stride: weight on the right leg; the left foot sits
 * 0.22 m forward of the right (heel to heel) and 0.04 m out, knee bent 8°, both feet on the
 * ground (no float, no sink). Held through every move."
 *
 * Solved on this rig (Newton on pelvis Z and both thighs' X/Z, with the pelvis yawed −4° so the
 * free hip comes forward with its foot): the right leg is straight under its hip (shin 0), the
 * left knee bends 8° (shin X +8), the ankles (= heels: the foot hangs forward from the ankle)
 * sit 0.2200 m apart along his facing and 0.1828 m across — the 0.1428 rest gap between his
 * flush thigh axes (`AUDITOR_THIGH_X`) + 0.04 — at one height, and each foot is turned level and
 * straight along the root's facing. A straight leg is 0.9996 m and the bent one 0.9972 m, and the
 * free foot's 0.22 m reach lowers its ankle, so the free hip drops: pelvis Z −8.47° (left hip
 * DOWN — §2.2's old +2 raised it, which is weight on the LEFT leg). The spine takes the exact
 * inverse of the pelvis rotation, so the chest, the arms and every authored torso move above it
 * keep their orientation (chest axis tilt 0.000°). The soles' lowest vertex is then −0.03530 m,
 * so the root lifts by that much.
 *
 * fig4 polish re-solved it for note 8's flush thighs, by the same method: the right ankle under
 * the right hip across his facing, thighR X held at fig4's 1.312, and pelvis Z, thighR Z and
 * thighL X/Z solved for the four conditions above. POSITIVE CONTROL: on the old ±0.1012 axis that
 * solve returns fig4's constants to 0.007° and its lift to 0.01 mm (pelvis Z −5.726, thighL
 * [−14.626, 0, 8.792], lift 0.03600). On the 0.2022 gap the hip dropped 5.72°; on the narrower
 * 0.1428 gap the same 0.22 m reach needs 8.47°.
 */
export const AUDITOR_STANCE_BONES: Pose['bones'] = {
  pelvis: [0, -4, -8.471],
  spine: [-0.590, 3.956, 8.492],
  thighR: [1.312, 0, 8.378], shinR: [0, 0, 0], footR: [-1.305, 4.191, 0.095],
  thighL: [-15.010, 0, 11.530], shinL: [8, 0, 0], footL: [6.907, 1.028, -2.672],
};
/** The root lift that puts both soles' lowest vertex on y 0 under the stance above. */
export const AUDITOR_STANCE_LIFT = 0.03530;

/** ERRATA 23:36's targets, heel to heel along his facing and across it. */
export const AUDITOR_STRIDE = { forward: 0.22, out: 0.04, kneeDeg: 8 } as const;

/**
 * DESIGN §2.2's "Auditor standing rest pose", with ERRATA 20:27's crossed arms. The figure faces
 * +Z with its left at +X, so inward for the LEFT arm is a negative yaw and for the RIGHT a
 * positive one (§2.2's `Y ∓`).
 */
export const AUDITOR_REST: Pose = {
  // ERRATA 23:36: lifted by `AUDITOR_STANCE_LIFT` so the soles stand ON the ground (y 0). §2.2's
  // offsets hung the ankles at y −0.004 / −0.011 with the soles 43 / 50 mm under it (measured).
  rootPos: [4.80, AUDITOR_STANCE_LIFT, 30.20],
  rootYaw: -90,
  bones: {
    ...AUDITOR_STANCE_BONES,
    // ERRATA 23:31 / 20:27 — see `AUDITOR_ARMS_AS_WRITTEN` below for why these are not its
    // numbers, and `AUDITOR_ARMS_FIG2` for the fig2 pose the round-2 art pass rejected as a tray.
    // forearmR is −80, not fig3's −85: ERRATA 12-04 18:10 (see `AUDITOR_FOREARM_R_FIG3`).
    upperArmL: [-20, -65, -14], upperArmR: [-20, 55, 22],
    forearmL: [-80, 0, 0], forearmR: [-80, 0, 0],
    handL: [20, 25, -50], handR: [20, -25, 50],
  },
};

/**
 * ERRATA 12-04 18:10 ("20:27 at K2"): fig3's crossed right forearm, X −85, kept as the control of
 * the re-pose. Under cam4's K2 (pos −12.15, 2.4, 64.5 — the Auditor seen from his left, 26° round
 * toward his front) that forearm runs nearly down the line of sight: chest-local direction
 * (0.835, 0.110, 0.539), whose across-screen run is a tenth of its length, so its 6.3° rise
 * (8.1° at T 19.2, the look and the startle having pitched the chest) projected 23.5° at T 19.2
 * and 34.2° at the hold's first frame, T 17.7. No camera fixes a forearm seen end-on.
 *
 * The fix LEVELS it rather than turning it: X −85 → −80 (5° less elbow flexion), nothing else.
 * Its direction is (0.844, 0.024, 0.536), 1.4° off level at T 0 and 3.1° at T 19.2, and it
 * projects (zz probe, `figure.test.ts`) 0.8° at K0 and at most 6.1° over K2's crossed hold
 * (T 17.7–19.25, worst at 19.1; 5.9° at 19.2). The wrist stays 0.081 m past the midline and
 * 0.174 m from the chest axis; the upper arms, the left forearm and both hands are unchanged, so
 * the crossing, 23:31's read and the hips move's 19.3 start are fig3's. The cost, stated: the
 * right forearm now lies on the left one instead of 15 mm over it (axis gap 0.031 → 0.014 m,
 * against radii summing to 0.057 — the hidden interpenetration 23:31 accepts); viewed at dpr 2
 * from K0's, K1's and K2's sides at 2–3 m (`/dev/figure?close=`), no seam or poke-through, and
 * at K2 the two forearms now read stacked and level instead of a right fist raised over the left.
 */
export const AUDITOR_FOREARM_R_FIG3: Pose['bones'] = { forearmR: [-85, 0, 0] };

/**
 * ERRATA 20:27's crossed arms as written: "upperArm X −20, Y ∓35; forearm X −95; hand Y ±25",
 * graded "at K0 and K2 both forearms project within ±15° of horizontal, each wrist crosses the
 * body's midline, and no hand penetrates the torso hull". MEASURED on this rig (zz probe, K0/K2
 * from camera/keys.ts): those Eulers project the forearms 27.2° / 25.6° above horizontal at K0
 * and 27.3° / 29.9° at K2 (20° / 22° in 3-D — X −20 plus X −95 is still 115° of flexion), and
 * leave each wrist 0.065 m SHORT of the midline. They fail their own grade, so fig2's rest
 * (`AUDITOR_ARMS_FIG2`; fig4 moved on from it, see there) was the least change from them that
 * passes it, found by a grid over (upperArm X, Y, Z; forearm X)
 * with hand Y ±25 and upperArm X −20 kept exactly: upperArm Y ∓40 (+5°), Z ∓14 (so the elbows
 * clear the torso), forearm X −67.5 (L) / −82.5 (R). The forearms differ by 15° so the right
 * one lies OVER the left (axis gap 0.060 m against the two forearm radii's 0.057) instead of
 * the mirror pose's two tubes interpenetrating at the midline (gap 0.002). Kept as the test's
 * positive control.
 *
 * THE HANDS keep the ruling's Y ±25 — but on this rig a hand's Y is its ROLL about its own
 * length, which cannot "tuck" anything: the straight mittens pointed 0.40 m out in front of
 * the chest axis (0.23 m past his waistcoat) and read at K0/K2 as hands held out over a tray.
 * So the wrists also bend toward the opposite upper arm, Z ∓50, with X +20 to keep the tips
 * level: tips from (∓0.149, y −0.217, z 0.401) to (∓0.212, −0.193, 0.274), chest-local. The
 * grade (forearms, wrists, torso hull) does not involve the hand bones.
 */
export const AUDITOR_ARMS_AS_WRITTEN: Pose['bones'] = {
  upperArmL: [-20, -35, 0], upperArmR: [-20, 35, 0],
  forearmL: [-95, 0, 0], forearmR: [-95, 0, 0],
  handL: [0, 25, 0], handR: [0, -25, 0],
};

/**
 * fig2's crossed arms (upperArm Y ∓40, Z ∓14; forearm X −67.5 / −82.5), which passed 20:27's
 * grade but which the round-2 art pass (MAJOR, K0 T2) read as "carrying a tray, not folded":
 * both wrists 0.262 m in front of the chest axis, the forearms a forward shelf. fig4 adds the
 * upper-arm INTERNAL rotation the art pass asked for (Y, the roll about the upper arm's own
 * length after X −20 — it swings the bent forearm in against the chest without moving the
 * elbow), found by a grid over (Y, Z, forearm X) per side with upperArm X −20 and hand Y ±25
 * still exact: L Y −65 / Z −14 / forearm X −80, R Y +55 / Z +22 / forearm X −85. Measured
 * (zz probe, K0 T0 and K2 T19.2 from camera/keys.ts): wrists 0.165 / 0.173 m from the chest
 * axis (ask ≤ 0.18), 0.060 / 0.078 m past the midline; forearms 6.9° / 11.7° off horizontal
 * at K0 and 8.1° / 4.3° at K2 (cam3's K2; under cam4's K2 the right one reads 23.5° and fig6
 * levels it, `AUDITOR_FOREARM_R_FIG3`); no hand sample in the torso. THE COST, stated: with the elbows
 * where X −20 hangs them (beside the chest, chest-local z 0.01–0.04) a straight forearm can only
 * reach ≤ 0.18 m by cutting the chest's front corner — the forearm tubes run up to 29 mm (L)
 * and 58 mm (R) into the chest hull, and their axes pass 0.031 m apart against two radii of
 * 0.057, so the crossing overlaps. Both are inside the torso's own silhouette at K0, K2 and K5
 * (viewed crops in the fig4 hand-off). Kept as the test's positive control for the shelf.
 */
export const AUDITOR_ARMS_FIG2: Pose['bones'] = {
  upperArmL: [-20, -40, -14], upperArmR: [-20, 40, 14],
  forearmL: [-67.5, 0, 0], forearmR: [-82.5, 0, 0],
};

/** DESIGN §2.2: "feet 0.22 apart" standing — §2.7's "Stance" row for the Auditor. */
export const AUDITOR_STANCE = 0.22;

/** The rest pose that goes with a spec, so a consumer never pairs the wrong two. */
export function restFor(spec: FigureSpec): Pose {
  return spec.id === 'caller' ? CALLER_REST : AUDITOR_REST;
}
