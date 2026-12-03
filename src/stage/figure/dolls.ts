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

/**
 * The archetype outline, metres, origin at the ground between the feet, +X to the figure's
 * left. EXACTLY `DOLL_POINTS` points, every one of them a real corner of the silhouette.
 *
 * WHY AUTHORED AND NOT RESAMPLED. The first version of this function wrote a coarse outline
 * and arc-length-resampled it to 31 points. Doll-A came out at 120 triangles and Doll-B at
 * **116** — measured, not guessed. The cause is `earcut`'s `filterPoints`, which deletes any
 * vertex whose signed area with its two neighbours is exactly 0, and a uniform resample of a
 * STRAIGHT edge (Doll-B's raised arm and phone rectangle are four long straight edges) lands
 * interior points dead on the line between their neighbours. Two such vertices were dropped,
 * each costing one triangle per cap: 120 − 2·2 = 116. Doll-A escaped only because its outline
 * is mostly the hat disc, where no three samples are collinear.
 *
 * So the budget is met by construction instead: 31 authored corners, no three consecutive ones
 * collinear (`figure.test.ts` asserts the minimum |cross| over all 31 triples, and the triangle
 * count is asserted `=== 120`, not `<= 120`). The knee point at 1.70 head-heights exists for
 * that reason as much as for the silhouette: it breaks the shin→hip run into two directions.
 */
export function dollProfile(which: 'A' | 'B'): Array<[number, number]> {
  const h = DOLL_HEIGHT[which];
  const hh = h / DOLL_HH[which];
  const shoulderY = h - 1.30 * hh;
  const shoulderHalf = (which === 'A' ? 0.84 : 0.80) * hh;
  const hipHalf = shoulderHalf * DOLL_HIP_SHOULDER[which];
  const slope = Math.tan((DOLL_SHOULDER_SLOPE[which] * Math.PI) / 180);
  const stanceHalf = DOLL_STANCE[which] / 2;
  const headR = (which === 'A' ? 0.46 : 0.40) * hh;
  const headY = h - headR;

  // The figure's right (−X) side, ground up: foot, ankle, shin, knee, hip, waist, underarm.
  const right: Array<[number, number]> = [
    [-stanceHalf - 0.055, 0],
    [-stanceHalf - 0.055, 0.045],
    [-stanceHalf + 0.012, 0.26 * hh],
    [-hipHalf * 0.98, 1.70 * hh],
    [-hipHalf, 3.00 * hh],
    [-hipHalf * 0.94, 4.10 * hh],
    [-shoulderHalf, shoulderY - shoulderHalf * slope],
  ];
  // The left side is the mirror, read back down to the ground.
  const left = right.map(([x, y]) => [-x, y] as [number, number]).reverse();

  const pts: Array<[number, number]> = [...right];
  if (which === 'A') {
    // Doll-A: arms down, and a round hat disc straight on the shoulders — §2.7's "no neck".
    // 7 + 1 + 15 + 1 + 7 = 31.
    pts.push([-shoulderHalf, shoulderY]);
    for (let i = 0; i < 15; i += 1) {
      const a = Math.PI + (i / 14) * Math.PI;      // the hat disc, the figure's right to left
      pts.push([Math.cos(a) * headR, headY + Math.sin(-a) * headR]);
    }
    pts.push([shoulderHalf, shoulderY]);
    pts.push(...left);
  } else {
    // Doll-B: §2.7's two reads are two separate features of the outline — the figure's RIGHT
    // arm raised (three points: outer edge, tip, inner edge), and a phone rectangle at chest
    // height on the LEFT, where a bent forearm holds it out from the body (four points).
    // 7 + 3 + 9 + 2 + 4 + 6 = 31.
    //
    // The first version held the phone at the top of the raised arm and brought the inner arm
    // edge back DOWN past the underarm to an armpit point inboard of the torso. Measured: that
    // outline self-intersects once (the inner-arm edge crosses the torso's own shoulder slope),
    // and earcut on a self-intersecting ring produced 116 triangles, not 120. The raised arm's
    // inner point therefore stays ABOVE the shoulder, which keeps the ring simple — the test
    // asserts zero self-crossings over all 465 segment pairs, not just the triangle count.
    pts.push([-shoulderHalf - 0.022, shoulderY + 0.115]);   // raised arm, outer edge
    pts.push([-shoulderHalf - 0.040, shoulderY + 0.235]);   // raised arm, the hand
    pts.push([-shoulderHalf + 0.052, shoulderY + 0.060]);   // raised arm, inner edge
    for (let i = 0; i < 9; i += 1) {
      const a = Math.PI + (i / 8) * Math.PI;
      pts.push([Math.cos(a) * headR * 0.86, headY + Math.sin(-a) * headR]);
    }
    pts.push([shoulderHalf, shoulderY]);
    pts.push([shoulderHalf, shoulderY - shoulderHalf * slope]);
    pts.push([shoulderHalf + 0.055, shoulderY - 0.090]);    // forearm, out from the body
    pts.push([shoulderHalf + 0.100, shoulderY - 0.110]);    // phone, top outer corner
    pts.push([shoulderHalf + 0.100, shoulderY - 0.185]);    // phone, bottom outer corner
    pts.push([shoulderHalf + 0.030, shoulderY - 0.165]);    // forearm, under the phone
    pts.push(...left.slice(1));                             // left[0] is the shoulder, pushed
  }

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
