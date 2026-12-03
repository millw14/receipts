/**
 * src/stage/kit/crowd.ts — THE PAPER DOLLS. Owner `kitC`. DESIGN §1.3, §2.7, §4.9, P1.
 *
 * ```
 * Build   extruded SVG cut-out, 0.02 thick, ONE hinge at the base
 * Doll-A  "the lurker"  1.58 m, 6.60 heads, hip/shoulder 0.94, slope 14 deg, stance 0.26,
 *         a round hat disc, NO NECK, one flat tone #6F6A9E, 6 instances, 120 tris
 * Doll-B  "the copier"  1.74 m, 7.00 heads, hip/shoulder 0.80, slope  7 deg, stance 0.19,
 *         one arm up with a phone rectangle at chest height, one flat tone #5B5590,
 *         4 instances, 120 tris
 * Where   x +/-5.0, z 40-80.  Grain 0.6.  One doll stands up per copy count during beat 5
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * TWO INSTANCED MESHES, NOT ONE, for the reason `kitB`'s candles are four: `uLit` and
 * `uShade` are per-MATERIAL uniforms in `InkPaperMaterial` and §1.7's define list has no
 * instanced-colour path, so Doll-A's `#6F6A9E` and Doll-B's `#5B5590` cannot share a draw.
 * §9.3 budgets "crowd 1 instanced"; this is 2, and the third draw §9.3 would also have to
 * carry — a per-instance outline — does not exist here at all, because §2.7 says in terms
 * that "the dolls have no rig, no score lines and no silhouette hull — the cut-out's own
 * extruded edge is the outline". The same row's "outline at 70 % opacity" cannot be built
 * from kit files for an InstancedMesh (`edgeLinesFor` bakes in ROOT space and would put ten
 * dolls' outlines on top of each other at the origin); filed in REQUESTS.
 *
 * THE HINGE IS THE INSTANCE MATRIX. "One hinge at the base" is a rotation about the doll's own
 * +X through y 0, so a doll lying flat is the same cut-out at −90° and `setStanding` is a
 * per-instance angle and not a second geometry. `setStanding` takes a FRACTIONAL count, so
 * §4.9's "one per 0.12 s" is a ramp the Director can drive straight into it.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { GRAIN } from '../materials/InkPaperMaterial';
import { lcg } from '../textures/worley';
import type { CreateCrowd, CrowdProp, Mats } from '../types';

/** DESIGN §2.7's two archetypes, verbatim. */
export interface DollSpec {
  id: 'A' | 'B';
  /** §2.7 "Height (m)". */
  h: number;
  /** §2.7 "Head-heights". */
  heads: number;
  /** §2.7 "Hip / shoulder width". */
  width: number;
  /** §2.7 "Shoulder slope from horizontal", degrees. */
  slopeDeg: number;
  /** §2.7 "Stance (ankle to ankle, m)". */
  stance: number;
  /** §2.7 "Lit / shade": one flat tone. */
  tone: string;
  /** §1.3 / §2.7 instance count. */
  count: number;
  /** Doll-A's round hat disc; Doll-B's raised arm and chest phone. */
  hat: boolean;
  armUp: boolean;
}

export const DOLL_A: DollSpec = {
  id: 'A', h: 1.58, heads: 6.6, width: 0.94, slopeDeg: 14, stance: 0.26,
  tone: '#6F6A9E', count: 6, hat: true, armUp: false,
};
export const DOLL_B: DollSpec = {
  id: 'B', h: 1.74, heads: 7.0, width: 0.8, slopeDeg: 7, stance: 0.19,
  tone: '#5B5590', count: 4, hat: false, armUp: true,
};

/** DESIGN §1.3: "0.02 thick". */
export const DOLL_THICK = 0.02;
/** DESIGN §1.3 / §2.7: x ±5.0, z 40–80. */
export const CROWD_X = 5.0;
export const CROWD_Z = [40, 80] as const;
export const CROWD_SEED = 0x5243524d;
/** Art direction POLISH "crowd at K6": ±2.5 m of z, ±15° of yaw, and one pair 1.2 m apart. */
export const CROWD_Z_JITTER = 2.5;
export const CROWD_YAW_JITTER_DEG = 15;
export const CROWD_PAIR: readonly [number, number] = [4, 5];
export const CROWD_PAIR_GAP_M = 1.2;

/**
 * One archetype's cut-out, as a closed polygon in metres with the origin between the feet.
 *
 * Hand-authored from §2.7's seven measured rows rather than from an SVG file: every number
 * below is one of those rows or is derived from them, which is what makes the silhouette
 * check of §2.7 (a) a check of the spec and not of a drawing.
 */
export function dollOutline(s: DollSpec): Array<[number, number]> {
  const headH = s.h / s.heads;
  const half = s.width / 2;
  const footHalf = s.stance / 2 + 0.055;
  const hipY = s.h * 0.47;
  const chestY = s.h * 0.70;
  // NO NECK on Doll-A (§2.7): the head sits straight on the shoulder line.
  const shoulderY = s.h - headH * (s.hat ? 1.0 : 1.12);
  const rise = Math.tan((s.slopeDeg * Math.PI) / 180) * half;
  const headHalf = headH * 0.40;
  // The HAT, not the skull, is what reaches §2.7's stated height on Doll-A: the crown below
  // lands at `hatY + hatT` and that has to come out at exactly `s.h`. With the head top at
  // `h − 0.20·headH` and the brim at `headTop − 0.10·headH`, a crown of `0.30·headH` does.
  const headTop = s.h - (s.hat ? headH * 0.20 : 0);

  const p: Array<[number, number]> = [];
  // left leg, up the outside
  p.push([-footHalf, 0]);
  p.push([-footHalf, 0.09]);
  p.push([-half * 0.44, hipY * 0.55]);
  p.push([-half * 0.62, hipY]);
  // left shoulder, dropped by the slope
  p.push([-half, shoulderY - rise]);
  p.push([-headHalf * 1.18, shoulderY + 0.012]);
  // head, left side
  p.push([-headHalf, headTop - headH * 0.56]);
  p.push([-headHalf * 0.86, headTop - headH * 0.16]);
  if (s.hat) {
    // the round hat disc: four points across its brim and crown
    const hatR = headH * 0.66;
    const hatY = headTop - headH * 0.10;
    const hatT = headH * 0.30;
    p.push([-hatR, hatY]);
    p.push([-hatR * 0.60, hatY + hatT]);
    p.push([hatR * 0.60, hatY + hatT]);
    p.push([hatR, hatY]);
  } else {
    p.push([-headHalf * 0.52, headTop]);
    p.push([headHalf * 0.52, headTop]);
  }
  // head, right side
  p.push([headHalf * 0.86, headTop - headH * 0.16]);
  p.push([headHalf, headTop - headH * 0.56]);
  p.push([headHalf * 1.18, shoulderY + 0.012]);
  if (s.armUp) {
    // ONE ARM UP (§2.7): up the inside of the forearm, over the hand, down the outside.
    //
    // The hand tops out at `shoulderY + 0.22` and NOT above the head. §2.7 gives Doll-B a
    // height of 1.74 m AND a phone "at chest height": an arm thrown over the head measured
    // 1.8916 m of silhouette against a stated 1.74 and put the hand where §2.7 puts the head,
    // so the elbow is bent and the break in the shoulder line is what reads at 40 px.
    p.push([half * 0.74, shoulderY + 0.10]);
    p.push([half * 0.74, shoulderY + 0.22]);
    p.push([half * 1.26, shoulderY + 0.22]);
    p.push([half * 1.26, shoulderY + 0.02]);
  }
  p.push([half, shoulderY - rise]);
  if (s.armUp) {
    // the PHONE RECTANGLE at chest height, a 0.09 × 0.17 m bump on the silhouette
    p.push([half, chestY + 0.085]);
    p.push([half + 0.09, chestY + 0.085]);
    p.push([half + 0.09, chestY - 0.085]);
    p.push([half, chestY - 0.085]);
  }
  p.push([half * 0.62, hipY]);
  p.push([half * 0.44, hipY * 0.55]);
  p.push([footHalf, 0.09]);
  p.push([footHalf, 0]);
  // back up between the legs and down again — the crotch notch
  p.push([footHalf * 0.30, 0]);
  p.push([half * 0.16, hipY * 0.78]);
  p.push([-half * 0.16, hipY * 0.78]);
  p.push([-footHalf * 0.30, 0]);
  return p;
}

/** The cut-out, extruded `DOLL_THICK` with no bevel. Front faces +Z. */
export function dollGeometry(s: DollSpec): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const pts = dollOutline(s);
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: DOLL_THICK, bevelEnabled: false, curveSegments: 1, steps: 1,
  });
  g.translate(0, 0, -DOLL_THICK / 2);
  return g;
}

/** The triangle count the extrusion actually produces, for the §2.7 budget of 120 each. */
export function dollTriangles(s: DollSpec): number {
  const g = dollGeometry(s);
  const p = g.getAttribute('position');
  const n = g.index ? g.index.count / 3 : p.count / 3;
  g.dispose();
  return n;
}

export interface CrowdRow {
  i: number; doll: 'A' | 'B'; slot: number;
  x: number; z: number; yawDeg: number;
  /** 0 flat on the ground, 1 fully upright. */
  up: number;
}

/** The ten placements. Pure in `seed`, so vitest grades the layout with no renderer. */
export function crowdRows(seed: number): CrowdRow[] {
  const rnd = lcg(CROWD_SEED ^ seed);
  // Ten placements, the two archetypes mixed so they never form two ranks. `x ±5.0` is read as
  // the two sides of the hero road (§1.3's "x ±5.0").
  //
  // A CROWD, NOT BOLLARDS (art direction POLISH "crowd at K6"): z jitter ±2.5 m (1b-b ±1.6),
  // a seeded yaw jitter of ±15° on top of the facing, and the strict left/right alternation
  // broken by a PAIR — doll CROWD_PAIR[1] stands beside doll CROWD_PAIR[0], same side,
  // CROWD_PAIR_GAP_M centre to centre, the two standing up one after the other.
  const rows: CrowdRow[] = [];
  const order: Array<'A' | 'B'> = ['A', 'B', 'A', 'A', 'B', 'A', 'B', 'A', 'A', 'B'];
  const slotOf: Record<'A' | 'B', number> = { A: 0, B: 0 };
  let side = -1;
  order.forEach((doll, i) => {
    let x: number; let z: number;
    if (i === CROWD_PAIR[1]) {
      // The pair: beside its partner, on the same side, 1.2 m away at a seeded bearing.
      const p = rows[CROWD_PAIR[0]];
      const a = ((20 + rnd() * 40) * Math.PI) / 180;
      x = p.x + Math.sign(p.x) * CROWD_PAIR_GAP_M * Math.cos(a);
      z = p.z + CROWD_PAIR_GAP_M * Math.sin(a);
    } else {
      z = CROWD_Z[0] + (CROWD_Z[1] - CROWD_Z[0]) * ((i + 0.5) / order.length) + (rnd() - 0.5) * 2 * CROWD_Z_JITTER;
      x = side * (CROWD_X + rnd() * 1.6);
      side = -side;
    }
    const s = Math.sign(x);
    rows.push({
      i, doll, slot: slotOf[doll], x, z,
      // Each doll faces roughly up the road, toward the printer, ±15° by hand.
      yawDeg: (s < 0 ? 18 : -18) + (rnd() - 0.5) * 2 * CROWD_YAW_JITTER_DEG,
      up: 0,
    });
    slotOf[doll] += 1;
  });
  return rows;
}

export interface KitCCrowdProp extends CrowdProp {
  rows(): CrowdRow[];
  state(): { standing: number; visible: number; draws: number; triangles: number; perDoll: { A: number; B: number } };
}

export const createCrowd = ((m: Mats, seed: number): KitCCrowdProp => {
  const root = new THREE.Object3D();
  root.name = 'crowd';

  const specs = [DOLL_A, DOLL_B];

  const rows = crowdRows(seed);

  interface Group { spec: DollSpec; geo: THREE.ExtrudeGeometry; mesh: THREE.InstancedMesh; tris: number }
  const groups: Group[] = specs.map((spec) => {
    const geo = dollGeometry(spec);
    const mat = m.make({
      lit: spec.tone,
      grain: GRAIN.doll,
      // The dolls are 0.02 m card standing in the open: they cast, and they receive like any
      // other paper prop. No silhouette hull, no score lines, no outline mesh (§2.7).
      receiveShadow: true,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, spec.count);
    mesh.name = `crowd.doll${spec.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const p = geo.getAttribute('position');
    const tris = geo.index ? geo.index.count / 3 : p.count / 3;
    root.add(mesh);
    return { spec, geo, mesh, tris };
  });

  const mx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qy = new THREE.Quaternion();
  const qx = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Vector3(0, 0, 0);
  const UP = new THREE.Vector3(0, 1, 0);
  const RIGHT = new THREE.Vector3(1, 0, 0);

  const apply = () => {
    for (const r of rows) {
      const g = groups.find((x) => x.spec.id === r.doll);
      if (!g) continue;
      qy.setFromAxisAngle(UP, (r.yawDeg * Math.PI) / 180);
      // The hinge: −90° about the doll's own +X when flat, 0 when upright.
      qx.setFromAxisAngle(RIGHT, (-Math.PI / 2) * (1 - r.up));
      q.copy(qy).multiply(qx);
      // NOT THERE UNTIL IT RISES (art direction MAJOR "crowd lying flat"): a doll whose own
      // stand-up has not begun is a zero-scale instance — no pixel, no shadow — so the hero's
      // grazing foreground carries no flat violet smudges. DESIGN never shows the flat state.
      mx.compose(new THREE.Vector3(r.x, 0, r.z), q, r.up > 0 ? one : zero);
      g.mesh.setMatrixAt(r.slot, mx);
    }
    for (const g of groups) g.mesh.instanceMatrix.needsUpdate = true;
  };

  let standing = 0;
  const setStanding = (n: number) => {
    standing = Math.max(0, Math.min(rows.length, n));
    rows.forEach((r, i) => { r.up = Math.max(0, Math.min(1, standing - i)); });
    root.visible = standing > 0;
    apply();
  };
  setStanding(0);

  const prop: KitCCrowdProp = {
    root,
    anchors: {} as CrowdProp['anchors'],
    outlines: null,
    setStanding,
    rows: () => rows.map((r) => ({ ...r })),
    state: () => ({
      standing,
      visible: rows.filter((r) => r.up > 0).length,
      draws: groups.length,
      triangles: groups.reduce((a, g) => a + g.tris * g.spec.count, 0),
      perDoll: {
        A: groups.find((g) => g.spec.id === 'A')?.tris ?? 0,
        B: groups.find((g) => g.spec.id === 'B')?.tris ?? 0,
      },
    }),
    dispose() {
      for (const g of groups) { g.geo.dispose(); g.mesh.dispose(); }
      groups.length = 0;
      root.clear();
    },
  };
  return prop;
}) satisfies CreateCrowd;
