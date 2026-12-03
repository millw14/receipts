/**
 * src/stage/figure/dolls.ts — DESIGN §2.7's two flat archetypes. Owner `fig`.
 *
 * "Extruded SVG cut-out, 0.02 thick, one hinge at the base", 120 triangles each, one flat
 * tone, no rig, no score lines and no silhouette hull — "the cut-out's own extruded edge is
 * the outline". `kitC`'s `crowd.ts` instances them and stands one up per copy count in beat 5,
 * which is what `hinge` is for: an anchor at the base, on the ground, that the crowd rotates
 * about.
 *
 * 120 TRIANGLES IS AN EXACT BUDGET, NOT A CEILING, so the profile is built to hit it rather
 * than trimmed until it fits. An extruded closed polygon of `n` points costs `2 · (n − 2)`
 * triangles of cap and `2 · n` of wall, so `4n − 4 = 120` gives **n = 31** points exactly.
 * `dollProfile()` therefore returns 31 points, resampled from the archetype's own outline, and
 * `figure.test.ts` asserts the triangle count is 120 and not merely under it.
 *
 * THE FOUR SILHOUETTE READS of §2.7 are in the outline and nowhere else, because a flat
 * cut-out has nothing else: Doll-A is "a round hat disc, no neck" at 6.60 head-heights and
 * hip/shoulder 0.94; Doll-B is "one arm up, a phone rectangle at chest height" at 7.00 and
 * 0.80. The shoulder slopes (14° and 7°) are in the outline too.
 */
import * as THREE from 'three';
import { GRAIN } from '../materials/InkPaperMaterial';
import { BITE } from '../materials/InkPaperMaterial';
import type { CreateDoll, DollProp, Mats } from '../types';

/** §2.7: Doll-A 1.58 m, Doll-B 1.74 m. */
export const DOLL_HEIGHT = { A: 1.58, B: 1.74 } as const;
/** §2.7: head-heights, so the head disc's radius is a proportion and not a guess. */
export const DOLL_HH = { A: 6.60, B: 7.00 } as const;
/** §2.7: hip / shoulder width. */
export const DOLL_HIP_SHOULDER = { A: 0.94, B: 0.80 } as const;
/** §2.7: shoulder slope from horizontal, degrees. */
export const DOLL_SHOULDER_SLOPE = { A: 14, B: 7 } as const;
/** §2.7: stance, ankle to ankle, metres. */
export const DOLL_STANCE = { A: 0.26, B: 0.19 } as const;
/** §2.7: "one flat tone" — Doll-A `#6F6A9E`, Doll-B `#5B5590`. */
export const DOLL_LIT = { A: '#6F6A9E', B: '#5B5590' } as const;
/** §2.7: "Extruded SVG cut-out, 0.02 thick". */
export const DOLL_THICK = 0.02;
/** §2.7's triangle budget, exactly. */
export const DOLL_TRIS = 120;
/** `4n − 4 = 120`. */
export const DOLL_POINTS = 31;

/** The crotch notch's apex, as a fraction of the doll's height (the 1b-b art pass: "up to 0.45 h"). */
export const DOLL_CROTCH = 0.45;
/**
 * Doll-A's head and hat, metres: the head's half-width (no neck — its sides rise straight off
 * the shoulder line), the flat brim's underside, half-width and thickness, and the crown's
 * half-width at its base and at the top.
 */
export const DOLL_A_HAT = {
  headHalf: 0.085, brimY: 1.40, brimHalf: 0.145, brimThick: 0.028, crownBase: 0.088, crownTop: 0.068,
} as const;
/** Doll-B's held phone: §1.3's phone footprint (0.072 × 0.15), tilted, at the left hand. */
export const DOLL_B_PHONE = { w: 0.072, h: 0.15, tiltDeg: -8 } as const;

/**
 * The archetype outline, metres, origin at the ground between the feet, +X to the figure's
 * left. EXACTLY `DOLL_POINTS` points, every one of them a real corner of the silhouette.
 *
 * WHY AUTHORED AND NOT RESAMPLED. The first version of this function wrote a coarse outline
 * and arc-length-resampled it to 31 points. Doll-A came out at 120 triangles and Doll-B at
 * **116** — measured, not guessed. The cause is `earcut`'s `filterPoints`, which deletes any
 * vertex whose signed area with its two neighbours is exactly 0, and a uniform resample of a
 * STRAIGHT edge lands interior points dead on the line between their neighbours. So the budget
 * is met by construction: 31 authored corners, no three consecutive ones collinear
 * (`figure.test.ts` asserts the minimum |cross| over all 31 triples, zero self-crossings, and
 * the triangle count `=== 120`, not `<= 120`).
 *
 * fig2, THE RE-AUTHOR (the 1b-b art pass, MAJOR: "Doll-A reads as a mummy capsule and Doll-B as
 * a flame"). The head arc that spent 15 (A) and 9 (B) of the 31 points is gone from A and is 7
 * on B, and the points it freed buy the three reads the outline lacked:
 *   - a CROTCH NOTCH to `DOLL_CROTCH` × h on both dolls (3 points: inner foot, apex, inner
 *     foot), so the legs are two legs and not a capsule's base;
 *   - SHOULDERS ≥ 1.6× the head's width (A 2.03×, B 2.33×, asserted), which the old outline
 *     had in its numbers but lost in its shape — it climbed from the shoulder tip straight into
 *     the side of the head disc, so the head read as wide as the torso;
 *   - Doll-A's HAT as a flat brim 1.71× the head's width over a short trapezoid crown, the head
 *     rising straight off the shoulder line (§2.7's "no neck"); Doll-B's RAISED ARM 0.062 m
 *     across at the hand and ≥ 0.07 m along its length (it was a single-point spike), and its
 *     PHONE a true rectangle — four right-angled corners, the forearm meeting its inner side —
 *     at chest height (§2.7).
 * Doll-A spends NO points on a head arc, not the art pass's suggested 7: drawn with one, the
 * crown came out a 0.27 m bottle and the brim a step in the shoulder (rendered and viewed:
 * fig2p/dolls-big.png). Head sides + brim + a 4-point crown read as a hatted head at 36 px;
 * A is mirror-symmetric, so its only axis point is the crotch apex, which keeps the count odd.
 * Doll-B takes the 7-point head; its legs drop the shin point to pay for the phone.
 */
export function dollProfile(which: 'A' | 'B'): Array<[number, number]> {
  const h = DOLL_HEIGHT[which];
  const hh = h / DOLL_HH[which];
  const shoulderY = h - 1.30 * hh;
  const shoulderHalf = (which === 'A' ? 0.84 : 0.80) * hh;
  const hipHalf = shoulderHalf * DOLL_HIP_SHOULDER[which];
  const slope = Math.tan((DOLL_SHOULDER_SLOPE[which] * Math.PI) / 180);
  const stanceHalf = DOLL_STANCE[which] / 2;
  const tipY = shoulderY - shoulderHalf * slope;        // the shoulder tip, below the neck line
  const crotch: Array<[number, number]> = [
    [stanceHalf - 0.040, 0],                              // left inner foot
    [0, DOLL_CROTCH * h],                                 // the crotch apex
    [-stanceHalf + 0.040, 0],                             // right inner foot
  ];
  const mirror = (pts: Array<[number, number]>) => pts.map(([x, y]) => [-x, y] as [number, number]).reverse();

  if (which === 'A') {
    // 12 + 4 + 12 + 3 = 31. The figure's right (−X) side, ground up.
    const k = DOLL_A_HAT;
    const shoulderTop = shoulderHalf * 0.97;
    const headBase = shoulderY + (shoulderTop - k.headHalf) * slope;  // ON the shoulder line
    const brimTop = k.brimY + k.brimThick;
    const right: Array<[number, number]> = [
      [-stanceHalf - 0.055, 0],
      [-stanceHalf - 0.045, 0.045],
      [-stanceHalf + 0.012, 0.26 * hh],
      [-hipHalf * 0.98, 1.70 * hh],
      [-hipHalf, 3.00 * hh],
      [-hipHalf * 0.94, 4.10 * hh],
      [-shoulderHalf, tipY],
      [-shoulderTop, shoulderY],
      [-k.headHalf, headBase],                            // no neck: the head starts here
      [-k.headHalf, k.brimY],
      [-k.brimHalf, k.brimY],                             // the brim, flat, wider than the head
      [-k.brimHalf, brimTop],
    ];
    const crown: Array<[number, number]> = [
      [-k.crownBase, brimTop], [-k.crownTop, h], [k.crownTop, h], [k.crownBase, brimTop],
    ];
    return checked(which, [...right, ...crown, ...mirror(right), ...crotch]);
  }

  // Doll-B: 9 + 7 + 12 + 3 = 31. The RIGHT arm raised, the phone held in the LEFT hand.
  const headR = 0.40 * hh;
  const headCY = h - headR;
  const right: Array<[number, number]> = [
    [-stanceHalf - 0.055, 0],
    [-stanceHalf - 0.045, 0.045],
    [-hipHalf * 0.98, 1.70 * hh],
    [-hipHalf, 3.00 * hh],
    [-hipHalf * 0.94, 4.10 * hh],
    [-shoulderHalf, tipY],                                // shoulder tip = the arm's outer root
    [-shoulderHalf - 0.070, tipY + 0.345],                // the hand, outer
    [-shoulderHalf - 0.010, tipY + 0.360],                // the hand, inner (0.062 across)
    [-shoulderHalf + 0.075, shoulderY + 0.020],           // the arm's inner root, at the shoulder
  ];
  // The head: 7 points from the right side of the neck over the crown to the left.
  const head: Array<[number, number]> = [];
  for (let i = 0; i < 7; i += 1) {
    const a = THREE.MathUtils.degToRad(240 - 50 * i);
    head.push([Math.cos(a) * headR * 0.86, headCY + Math.sin(a) * headR]);
  }
  // The phone: a true rectangle, tilted, its inner side meeting the forearm.
  const t = THREE.MathUtils.degToRad(DOLL_B_PHONE.tiltDeg);
  const u: [number, number] = [Math.cos(t), Math.sin(t)];          // along the phone's width
  const v: [number, number] = [-Math.sin(t), Math.cos(t)];         // up the phone's height
  const pc: [number, number] = [shoulderHalf + 0.085, tipY - 0.150];  // its centre
  const corner = (su: number, sv: number): [number, number] => [
    pc[0] + u[0] * su * DOLL_B_PHONE.w / 2 + v[0] * sv * DOLL_B_PHONE.h / 2,
    pc[1] + u[1] * su * DOLL_B_PHONE.w / 2 + v[1] * sv * DOLL_B_PHONE.h / 2,
  ];
  const lerp = (a: [number, number], b: [number, number], k: number): [number, number] =>
    [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const ti = corner(-1, 1); const to = corner(1, 1); const bo = corner(1, -1); const bi = corner(-1, -1);
  const left: Array<[number, number]> = [
    [shoulderHalf, tipY],                                 // shoulder tip
    lerp(ti, bi, 0.30),                                   // forearm top meets the phone's side
    ti, to, bo, bi,                                       // the phone, four right angles
    lerp(ti, bi, 0.62),                                   // forearm bottom leaves the phone
    [hipHalf * 0.94, 4.10 * hh],
    [hipHalf, 3.00 * hh],
    [hipHalf * 0.98, 1.70 * hh],
    [stanceHalf + 0.045, 0.045],
    [stanceHalf + 0.055, 0],
  ];
  return checked(which, [...right, ...head, ...left, ...crotch]);
}

function checked(which: 'A' | 'B', pts: Array<[number, number]>): Array<[number, number]> {
  if (pts.length !== DOLL_POINTS) {
    throw new Error(`dollProfile('${which}') authored ${pts.length} points, needs ${DOLL_POINTS}`);
  }
  return pts;
}

/**
 * The smallest |cross product| over the 31 consecutive triples, in m². A vertex whose cross is
 * 0 is one `earcut` would delete, taking a cap triangle with it, so this is the quantity that
 * makes the 120 exact. Exported because `figure.test.ts` asserts on it.
 */
export function minTripleCross(pts: ReadonlyArray<readonly [number, number]>): number {
  let min = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[i];
    const c = pts[(i + 1) % pts.length];
    min = Math.min(min, Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])));
  }
  return min;
}

export interface DollKit extends DollProp {
  readonly triangles: number;
  readonly profile: ReadonlyArray<readonly [number, number]>;
}

export const createDoll: CreateDoll = (which: 'A' | 'B', m: Mats): DollProp => {
  const profile = dollProfile(which);
  const shape = new THREE.Shape();
  shape.moveTo(profile[0][0], profile[0][1]);
  for (let i = 1; i < profile.length; i += 1) shape.lineTo(profile[i][0], profile[i][1]);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: DOLL_THICK, bevelEnabled: false, curveSegments: 1, steps: 1,
  });
  geometry.translate(0, 0, -DOLL_THICK / 2);
  geometry.name = `doll${which}`;

  const material = m.make({
    lit: DOLL_LIT[which],
    // §1.7's cloth row: a doll is a clothed human shape, and §2.7 gives it no explicit shade.
    bite: BITE.cloth,
    grain: GRAIN.doll,
    receiveShadow: false,
  });

  const root = new THREE.Object3D();
  root.name = `doll${which}`;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `doll${which}.mesh`;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  root.add(mesh);

  // §2.7: "one hinge at the base" — the ground pivot `kitC` stands them up about.
  const hinge = new THREE.Object3D();
  hinge.name = `doll${which}.hinge`;
  root.add(hinge);

  const idx = geometry.getIndex();
  const triangles = idx ? idx.count / 3 : geometry.getAttribute('position').count / 3;

  const prop: DollKit = {
    root,
    anchors: { hinge },
    // §2.7: "The dolls have no rig, no score lines and no silhouette hull — the cut-out's own
    // extruded edge is the outline." So `outlines` is null, and that is the spec, not a gap.
    outlines: null,
    triangles,
    profile,
    dispose() {
      geometry.dispose();
      root.clear();
    },
  };
  return prop;
};
