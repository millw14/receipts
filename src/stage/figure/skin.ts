/**
 * src/stage/figure/skin.ts — DESIGN §2.3's skinned hex tubes. Owner `fig`.
 *
 * ONE FUNCTION, `chainGeometry(rig, chain, slots)`, returns the geometry for one of the five
 * chains plus the groups that split it by palette slot. The caller makes it a `SkinnedMesh`.
 *
 * THE FOUR DECISIONS THAT MAKE §2.7 (b) AND (c) PASS, each of which is a real choice:
 *
 *   1. A CHAIN IS ONE CONTINUOUS TUBE. Rings from every bone of the chain are emitted into one
 *      strip, so there is no seam at the knee, the elbow or the neck — no gap and no end cap,
 *      because the surface never ends there. Caps exist only at the two ends of each tube,
 *      and the two that are not a fingertip, a crown or a toe (the clavicle's and the thigh's)
 *      sit INSIDE the torso's own volume.
 *
 *   2. AT A JOINT, ONE RING OR TWO, DECIDED BY THE NUMBERS. The parent's `t = 1` ring and the
 *      child's `t = 0` ring are at the same point. When the two radii agree to 2 mm and the
 *      two segment directions to 15° (the knee: 0.060 vs 0.060, 0°) one ring is emitted and
 *      the degenerate band is never built. When they do not (the chest's 0.178 against the
 *      neck's 0.058, and the ankle's 90° turn) BOTH are emitted at the same position: the band
 *      between them is the shoulder shelf and the heel wedge, which is surface, not a gap.
 *
 *   3. THE 50/50 WEIGHTS ARE ON THE RINGS §2.3 NAMES, which is "the two rings nearest each
 *      joint" — the parent's `0.94L` fillet and the child's `0.06L` fillet — AND on the joint
 *      ring itself. Everything else is 1.0 to its own bone, and no vertex ever has more than
 *      the 2 influences §2.3 caps it at. A 92° knee (the seated Caller) therefore closes with
 *      a two-ring fillet instead of pinching.
 *
 *   4. FLAT FACES, DUPLICATED VERTICES. Each quad gets its own four vertices and one normal,
 *      so the six creases are real 60° dihedrals. That is what lets the 65° `EdgesGeometry`
 *      threshold of §1.7 drop them: a shared-vertex smooth tube would have no creases to drop
 *      and no creases to shade, and §2.7 (c)'s "no more than 3 edge lines across a 6 px limb"
 *      would be measuring a wireframe.
 *
 * HEX ORIENTATION. §2.3: "flat-top, with a vertex at local +X, so the six creases sit at 60°
 * and the silhouette breaks on the body's front and back planes." The ring's first vertex is
 * along the bone's own local X; the ring plane's second axis is `axis1 × dir`, which for the
 * +Y segments is +Z. So the extreme points of the silhouette from the front camera are the ±X
 * vertices and the flats face the camera — the paper-model read.
 */
import * as THREE from 'three';
import type { BoneName, FigureSpec } from '../types';
import { HAND_Z_SCALE, HEAD_Z_SCALE, RING_COUNT, RING_T, radiusAt } from './cast';
import { PARENT, type ChainName, type Rig, CHAINS } from './rig';
import type { Slot } from './cast';

/** DESIGN §2.3: a regular hexagon. */
export const HEX_SIDES = 6;

/** How far the pelvis tube runs BELOW the thigh roots, metres (the sheets' 0.03 m). */
export const PELVIS_BURY = 0.03;

/**
 * Terminal-ring caps are 6-triangle fans to an apex on the tube's axis, raised by this
 * fraction of the ring's circumradius: a low faceted dome at the crown, the mitten tip and the
 * toe (`end`), and a shallower one at a chain's root (`start`: the pelvis seat, and the clavicle
 * and thigh roots, which are buried in the torso anyway).
 */
export const CAP_APEX = { start: 0.15, end: 0.30 } as const;

/** Radii within this (metres) merge a joint's two rings into one. */
export const RING_MERGE_EPS = 0.002;
/** Segment directions within this (degrees) merge a joint's two rings into one. */
export const RING_MERGE_DEG = 15;

/** Per-bone Z squash: §2.3's ovoid head (0.86) and mitten paddle (0.45). */
export function zScaleOf(bone: Exclude<BoneName, 'root'>): number {
  if (bone === 'head') return HEAD_Z_SCALE;
  if (bone === 'handL' || bone === 'handR') return HAND_Z_SCALE;
  return 1;
}

export { radiusAt };

export interface RingPlan {
  bone: Exclude<BoneName, 'root'>;
  t: number;
  /** Bind-space centre. */
  center: THREE.Vector3;
  /** Bind-space ring basis: `a1` is the +X vertex direction, `a2` the ring's other axis. */
  a1: THREE.Vector3;
  a2: THREE.Vector3;
  r: number;
  zScale: number;
  /** Two influences, §2.3's cap. `w2` is 0 for a 1.0-weighted ring. */
  b1: number; w1: number; b2: number; w2: number;
  /** The palette slot this ring's OUTGOING band is drawn in. */
  slot: Slot;
  /** True for a ring §2.3 calls a joint fillet or a joint ring — for the test to count. */
  fillet: boolean;
}

const _p = new THREE.Vector3();

/** The ring plane's two axes for a segment direction, in the bone's local frame. */
function ringAxes(dir: THREE.Vector3): { a1: THREE.Vector3; a2: THREE.Vector3 } {
  // §2.3's "vertex at local +X": project local X onto the plane. A pure ±X segment (the
  // clavicles) has no X component left, so local Z takes the role; the hexagon is symmetric
  // under its own 60° rotation, so which of the two it is only matters for consistency.
  const ref = Math.abs(dir.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const a1 = ref.clone().sub(dir.clone().multiplyScalar(ref.dot(dir))).normalize();
  const a2 = a1.clone().cross(dir).normalize();
  return { a1, a2 };
}

/**
 * The slot each bone's surface is drawn in. The Caller's sleeve is the sweater with a paper
 * cuff on the forearm's last band (§2.1: "rolled sleeves with cuff score rings at forearm
 * 92 %"); the Auditor wears the waistcoat on the torso, the shirt on the arms and a shirt
 * collar on the chest's last band, which is the only way §2.1's "waistcoat V" has a shirt
 * behind it to be a V against.
 */
export const SLOT_OF_BONE: Record<'caller' | 'auditor', Record<Exclude<BoneName, 'root'>, Slot>> = {
  caller: {
    pelvis: 'bottom', spine: 'top', chest: 'top', neck: 'skin', head: 'skin',
    clavL: 'top', clavR: 'top',
    upperArmL: 'top', upperArmR: 'top',
    forearmL: 'top', forearmR: 'top',
    handL: 'skin', handR: 'skin',
    thighL: 'bottom', thighR: 'bottom',
    shinL: 'bottom', shinR: 'bottom',
    footL: 'shoes', footR: 'shoes',
  },
  auditor: {
    pelvis: 'bottom', spine: 'top2', chest: 'top2', neck: 'skin', head: 'skin',
    clavL: 'top', clavR: 'top',
    upperArmL: 'top', upperArmR: 'top',
    forearmL: 'top', forearmR: 'top',
    handL: 'skin', handR: 'skin',
    thighL: 'bottom', thighR: 'bottom',
    shinL: 'bottom', shinR: 'bottom',
    footL: 'shoes', footR: 'shoes',
  },
};

/** The last band of these bones is drawn in another slot: the cuff, and his collar. */
function slotOfBand(id: 'caller' | 'auditor', bone: Exclude<BoneName, 'root'>, t: number): Slot {
  const base = SLOT_OF_BONE[id][bone];
  if ((bone === 'forearmL' || bone === 'forearmR') && t >= 0.94) return 'cuff';
  if (id === 'auditor' && bone === 'chest' && t >= 0.94) return 'top';
  return base;
}

/** Plan every ring of a chain, in tube order. Pure; the test reads it directly. */
export function planRings(rig: Rig, spec: FigureSpec, chain: ChainName): RingPlan[] {
  const bones = CHAINS[chain] as ReadonlyArray<Exclude<BoneName, 'root'>>;
  const id = spec.id;
  const out: RingPlan[] = [];
  const ringsOf = (b: Exclude<BoneName, 'root'>): readonly [number, number, number] => {
    const r = spec.rings[b];
    if (!r) throw new Error(`figure(${spec.id}): spec.rings has no row for bone '${b}' (DESIGN §2.3)`);
    return r;
  };

  for (let i = 0; i < bones.length; i += 1) {
    const bone = bones[i];
    const prev = i > 0 ? bones[i - 1] : null;
    const next = i + 1 < bones.length ? bones[i + 1] : null;
    const seg = rig.segment[bone];
    const rr = ringsOf(bone);
    const ts = RING_T[RING_COUNT[bone]];
    const { a1, a2 } = ringAxes(seg.dir);
    const world = new THREE.Matrix4().copy(rig.bones[bone].matrixWorld);
    const rot = new THREE.Matrix4().extractRotation(world);

    // THE PELVIS DROP RING (fig2; caller.svg / auditor.svg "RING AND SEAM FIXES" note 5). §2.3's
    // pelvis tube stops at the hip plane while §2.2 hangs the thigh roots BELOW it (0.040 m on
    // the Caller, 0.0476 on the Auditor), so a band of background showed between the hem and
    // the trousers on every frame he stands in. The sheets extend the pelvis 0.03 m below the
    // hip plane at r@0 — but they also moved the thigh roots UP onto that plane, which this rig
    // (on §2.2's offsets) does not. So the drop is measured from where the thighs actually
    // hang: thigh root + 0.03 m, i.e. the sheets' 0.03 m of burial, kept. 1.0 to the pelvis.
    if (bone === 'pelvis') {
      const thighY = rig.bones.thighL.position.y;           // pelvis-local, already scaled
      const drop = -thighY + PELVIS_BURY;
      out.push({
        bone,
        t: -drop / seg.len,
        center: seg.dir.clone().multiplyScalar(-drop).applyMatrix4(world),
        a1: a1.clone().applyMatrix4(rot),
        a2: a2.clone().applyMatrix4(rot),
        r: radiusAt(rr, 0),
        zScale: zScaleOf(bone),
        b1: rig.boneIndex[bone], w1: 1, b2: rig.boneIndex[bone], w2: 0,
        slot: slotOfBand(id, bone, 0),
        fillet: false,
      });
    }

    for (const t of ts) {
      // A joint's second ring: skip it when the parent's last ring already covers it.
      if (t === 0 && prev !== null) {
        const pseg = rig.segment[prev];
        const prr = ringsOf(prev);
        const dr = Math.abs(radiusAt(prr, 1) - radiusAt(rr, 0));
        // Directions compared in BIND space: the two bones' local frames differ.
        const pd = pseg.dir.clone().applyMatrix4(new THREE.Matrix4().extractRotation(rig.bones[prev].matrixWorld));
        const cd = seg.dir.clone().applyMatrix4(rot);
        const ang = THREE.MathUtils.radToDeg(pd.angleTo(cd));
        const sameZ = zScaleOf(prev) === zScaleOf(bone);
        if (dr <= RING_MERGE_EPS && ang <= RING_MERGE_DEG && sameZ) continue;
      }

      const center = _p.copy(seg.dir).multiplyScalar(t * seg.len).applyMatrix4(world).clone();

      // Weights. `t === 0` and `t === 1` are joint rings when there is a bone across the
      // joint; 0.06 and 0.94 are §2.3's fillet rings and pair with the same neighbour.
      const b1 = rig.boneIndex[bone];
      let w1 = 1;
      let b2 = b1;
      let w2 = 0;
      let fillet = false;
      const parent = PARENT[bone];
      const acrossBelow = parent !== 'root' ? parent : null;
      if ((t === 0 || t === 0.06) && acrossBelow) {
        b2 = rig.boneIndex[acrossBelow];
        w1 = 0.5; w2 = 0.5; fillet = true;
      } else if ((t === 1 || t === 0.94) && next) {
        b2 = rig.boneIndex[next];
        w1 = 0.5; w2 = 0.5; fillet = true;
      }

      out.push({
        bone,
        t,
        center,
        a1: a1.clone().applyMatrix4(rot),
        a2: a2.clone().applyMatrix4(rot),
        r: radiusAt(rr, t),
        zScale: zScaleOf(bone),
        b1, w1, b2, w2,
        slot: slotOfBand(id, bone, t),
        fillet,
      });
    }
  }
  return out;
}

export interface ChainGeometry {
  geometry: THREE.BufferGeometry;
  /** Palette slots in group order, so the mesh's material array matches. */
  slots: Slot[];
  rings: RingPlan[];
  triangles: number;
}

/**
 * Build one chain's geometry. Vertices are in BIND space (the figure's root space with every
 * bone rotation at identity), which is what `rig.skeleton`'s inverses were taken in.
 */
export function chainGeometry(rig: Rig, spec: FigureSpec, chain: ChainName): ChainGeometry {
  const id = spec.id;
  const rings = planRings(rig, spec, chain);
  void id;

  const pos: number[] = [];
  const nrm: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  /** One entry per quad: the slot it belongs to, to build the groups after sorting. */
  const quadSlot: Slot[] = [];
  const quadStart: number[] = [];

  const ringPoint = (ring: RingPlan, k: number, out = new THREE.Vector3()): THREE.Vector3 => {
    const a = (k / HEX_SIDES) * Math.PI * 2;
    return out.copy(ring.center)
      .addScaledVector(ring.a1, Math.cos(a) * ring.r)
      .addScaledVector(ring.a2, Math.sin(a) * ring.r * ring.zScale);
  };

  const pushVert = (p: THREE.Vector3, n: THREE.Vector3, ring: RingPlan): number => {
    const i = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    nrm.push(n.x, n.y, n.z);
    skinIndex.push(ring.b1, ring.b2, 0, 0);
    skinWeight.push(ring.w1, ring.w2, 0, 0);
    return i;
  };

  const v00 = new THREE.Vector3();
  const v01 = new THREE.Vector3();
  const v10 = new THREE.Vector3();
  const v11 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let i = 0; i + 1 < rings.length; i += 1) {
    const A = rings[i];
    const B = rings[i + 1];
    for (let k = 0; k < HEX_SIDES; k += 1) {
      ringPoint(A, k, v00);
      ringPoint(A, k + 1, v01);
      ringPoint(B, k, v10);
      ringPoint(B, k + 1, v11);
      // Degenerate band (a merged joint that was not merged because of a Z-scale change, or a
      // zero-length segment): skip rather than emit a NaN normal.
      e1.copy(v01).sub(v00);
      e2.copy(v10).sub(v00);
      n.copy(e1).cross(e2);
      if (n.lengthSq() < 1e-14) continue;
      n.normalize().negate();              // outward: the ring winding runs clockwise seen from +dir

      const a = pushVert(v00, n, A);
      const b = pushVert(v01, n, A);
      const c = pushVert(v10, n, B);
      const d = pushVert(v11, n, B);
      quadSlot.push(A.slot);
      quadStart.push(index.length);
      index.push(a, c, b, b, c, d);
    }
  }

  // Caps: a 6-triangle fan from the first and the last ring to an apex on the axis. §2.3
  // forbids caps BETWEEN segments, not at the two ends of a chain.
  //
  // fig2: the first build fanned the ring onto itself with the vertex normal computed one way
  // and the winding the other, so every end cap was front-facing but SHADED AS IF IT FACED
  // INWARD — the Auditor's crown read as a dark open hex, "a hex bolt", at K5 and from any
  // raised view. Here each facet's normal is its own geometric normal, and the winding is
  // checked against the outward axis rather than assumed, so a cap cannot face in again.
  const apexP = new THREE.Vector3();
  const out = new THREE.Vector3();
  const cap = (ring: RingPlan, neighbour: RingPlan, apexK: number) => {
    out.copy(ring.center).sub(neighbour.center).normalize();      // away from the tube
    apexP.copy(ring.center).addScaledVector(out, apexK * ring.r);
    quadSlot.push(ring.slot);
    quadStart.push(index.length);
    for (let k = 0; k < HEX_SIDES; k += 1) {
      const p0 = ringPoint(ring, k, new THREE.Vector3());
      const p1 = ringPoint(ring, k + 1, new THREE.Vector3());
      e1.copy(p1).sub(p0);
      e2.copy(apexP).sub(p0);
      n.copy(e1).cross(e2).normalize();
      const flip = n.dot(out) < 0;
      if (flip) n.negate();
      const a = pushVert(p0, n, ring);
      const b = pushVert(p1, n, ring);
      const c = pushVert(apexP, n, ring);
      if (flip) index.push(a, c, b); else index.push(a, b, c);
    }
  };
  if (rings.length > 1) {
    cap(rings[0], rings[1], CAP_APEX.start);
    cap(rings[rings.length - 1], rings[rings.length - 2], CAP_APEX.end);
  }

  // Groups: reorder the index buffer so each slot is one contiguous run — one draw per slot
  // per chain, which is what keeps §9.3's draw budget reachable with nine inks.
  const order = Array.from(quadSlot.keys()).sort((a, b) => quadSlot[a].localeCompare(quadSlot[b]));
  const sorted: number[] = [];
  const slots: Slot[] = [];
  const groups: Array<{ start: number; count: number; material: number }> = [];
  for (const q of order) {
    const start = quadStart[q];
    const end = q + 1 < quadStart.length ? quadStart[q + 1] : index.length;
    const slot = quadSlot[q];
    let gi = slots.indexOf(slot);
    if (gi < 0) { gi = slots.length; slots.push(slot); groups.push({ start: sorted.length, count: 0, material: gi }); }
    const g = groups.find((x) => x.material === gi)!;
    g.count += end - start;
    for (let i = start; i < end; i += 1) sorted.push(index[i]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(sorted);
  for (const g of groups) geometry.addGroup(g.start, g.count, g.material);
  geometry.computeBoundingSphere();
  geometry.name = `${id}.${chain}`;

  return { geometry, slots, rings, triangles: sorted.length / 3 };
}

/**
 * DESIGN §2.3's thumb: "a 3-ring hex tube, length 0.055, r 0.018 → 0.014, rooted at hand-local
 * (±0.026, −0.030, +0.010), rotated 38° about Y toward the palm, weighted 1.0 to `hand`."
 *
 * Its own small geometry rather than a bone, because §2.2's skeleton has 19 bones and a thumb
 * bone would be a twentieth.
 */
export const THUMB = {
  len: 0.055,
  r0: 0.018,
  r1: 0.014,
  at: [0.026, -0.030, 0.010] as const,
  yawDeg: 38,
} as const;

export function thumbGeometry(rig: Rig, side: 'L' | 'R'): { geometry: THREE.BufferGeometry; triangles: number } {
  const bone = (side === 'L' ? 'handL' : 'handR') as Exclude<BoneName, 'root'>;
  // The thumb is not in §2.2's scale table, so it rides the hand bone's own factor.
  const k = rig.handScale;
  const hand = new THREE.Matrix4().copy(rig.bones[bone].matrixWorld);
  const sx = side === 'L' ? 1 : -1;
  const local = new THREE.Matrix4()
    .makeTranslation(THUMB.at[0] * sx * k, THUMB.at[1] * k, THUMB.at[2] * k)
    .multiply(new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(-THUMB.yawDeg * sx)));
  const m = hand.clone().multiply(local);
  const rot = new THREE.Matrix4().extractRotation(m);

  const dir = new THREE.Vector3(0, -1, 0);
  const { a1, a2 } = ringAxes(dir);
  const bi = rig.boneIndex[bone];

  const pos: number[] = [];
  const nrm: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const index: number[] = [];

  const ts = [0, 0.5, 1];
  const rs = [THUMB.r0, (THUMB.r0 + THUMB.r1) / 2, THUMB.r1];
  const centers = ts.map((t) => dir.clone().multiplyScalar(t * THUMB.len * k).applyMatrix4(m));
  const A1 = a1.clone().applyMatrix4(rot);
  const A2 = a2.clone().applyMatrix4(rot);

  const pt = (ri: number, kk: number) => {
    const a = (kk / HEX_SIDES) * Math.PI * 2;
    return centers[ri].clone()
      .addScaledVector(A1, Math.cos(a) * rs[ri])
      .addScaledVector(A2, Math.sin(a) * rs[ri]);
  };
  const push = (p: THREE.Vector3, nn: THREE.Vector3) => {
    const i = pos.length / 3;
    pos.push(p.x, p.y, p.z); nrm.push(nn.x, nn.y, nn.z);
    si.push(bi, bi, 0, 0); sw.push(1, 0, 0, 0);
    return i;
  };
  const nv = new THREE.Vector3();
  for (let ri = 0; ri + 1 < ts.length; ri += 1) {
    for (let kk = 0; kk < HEX_SIDES; kk += 1) {
      const p00 = pt(ri, kk); const p01 = pt(ri, kk + 1);
      const p10 = pt(ri + 1, kk); const p11 = pt(ri + 1, kk + 1);
      nv.copy(p01).sub(p00).cross(new THREE.Vector3().copy(p10).sub(p00)).normalize().negate();
      const a = push(p00, nv); const b = push(p01, nv);
      const c = push(p10, nv); const d = push(p11, nv);
      index.push(a, c, b, b, c, d);
    }
  }
  // One cap at the tip; the root end is inside the mitten.
  {
    const pts = [0, 1, 2, 3, 4, 5].map((kk) => pt(ts.length - 1, kk));
    nv.copy(pts[1]).sub(pts[0]).cross(new THREE.Vector3().copy(pts[2]).sub(pts[0])).normalize();
    const ids = pts.map((p) => push(p, nv));
    for (let kk = 1; kk + 1 < HEX_SIDES; kk += 1) index.push(ids[0], ids[kk + 1], ids[kk]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  geometry.name = `thumb${side}`;
  return { geometry, triangles: index.length / 3 };
}
