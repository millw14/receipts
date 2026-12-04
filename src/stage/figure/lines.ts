/**
 * src/stage/figure/lines.ts — the two line layers of DESIGN §2.3 that a POSE moves.
 * Owner `fig`.
 *
 * §2.3's outline stack is three layers: edge lines at a 65° threshold, the inverted silhouette
 * hull, and the authored score lines. Layer 2 is `mat`'s `silhouetteFor` and needs nothing
 * here — it shares the mesh's geometry and skeleton, so it poses itself. Layers 1 and 3 do
 * need this file, for one reason:
 *
 *   `mat`'s `edgeLinesFor()` bakes `EdgesGeometry(mesh.geometry)` through `matrixWorld` ONCE,
 *   in root space. That is exactly right for a prop. For a `SkinnedMesh` the geometry is the
 *   BIND pose, so a baked line stays where the T-pose put it and slides off a bent arm. On the
 *   seated Caller, whose knee is bent 92° and whose elbow is at 60°, the whole set would float
 *   beside the figure — which would read as §2.7 (c)'s "edge lines crossing a limb" and fail
 *   an accept for a reason that has nothing to do with the mesh.
 *
 * So both layers are CPU-skinned here. The TOPOLOGY is computed once (which vertex pairs are
 * hard edges, which bones each endpoint is weighted to) and only the POSITIONS are recomputed
 * when the pose changes — 2 × 4 × 4 floats of matrix work per endpoint, over 300-odd endpoints
 * per figure. That is nothing next to a re-run of `EdgesGeometry`, which is O(triangles) and
 * allocates.
 *
 * THE 65° THRESHOLD IS COMPUTED, NOT TRUSTED. `hardEdges()` welds by POSITION (the hex tube
 * duplicates every vertex per face so the faces can be flat), measures each shared edge's real
 * dihedral angle, and keeps only the ones above the threshold. A hex crease is ~60°, so at 65°
 * none of the six is kept — which is §1.7's whole reason for the figure threshold.
 *
 * WHAT `figure.test.ts` ACTUALLY ASSERTS (corrected at the Wave 1b-b merge; this header used
 * to claim an assertion of "60° ± 0.01" that does not exist and would not hold). Measured over
 * the Caller's seven meshes: 1248 shared edges, 316 of them in the hex-crease band (55°, 65°)
 * and undrawn, 176 drawn, lowest drawn 65.42392552406797°. The rings TAPER, so no dihedral
 * lands within 0.01° of 60 at all — the closest is 59.96° and 288 sit within 1°. The threshold
 * answers that band, not an exact value.
 */
import * as THREE from 'three';
import { LineMaterial } from '../materials/lines/LineMaterial';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { OUTLINE_HEX, OUTLINE_RENDER_ORDER, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import type { BoneName } from '../types';
import type { Rig } from './rig';

/** DESIGN §1.7: "threshold 35° on props and 65° on figures". */
export const FIGURE_EDGE_DEG = 65;

export interface SkinPoint {
  /** Bind-space position. */
  p: THREE.Vector3;
  b1: number; w1: number; b2: number; w2: number;
}

/** A vertex's two influences, read out of a skinned geometry. */
function influencesOf(geom: THREE.BufferGeometry, i: number): { b1: number; w1: number; b2: number; w2: number } {
  const si = geom.getAttribute('skinIndex');
  const sw = geom.getAttribute('skinWeight');
  if (!si || !sw) return { b1: 0, w1: 1, b2: 0, w2: 0 };
  return {
    b1: si.getX(i), w1: sw.getX(i),
    b2: si.getY(i), w2: sw.getY(i),
  };
}

const keyOf = (x: number, y: number, z: number): string =>
  `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

export interface HardEdgeStats {
  /** Every shared edge's dihedral angle, degrees — the test reads the histogram. */
  dihedrals: number[];
  kept: number;
}

/**
 * The hard edges of an indexed geometry, as pairs of vertex indices, with the dihedral angles
 * it measured. A boundary edge (one face) is always hard: it is a cap rim or a tube end.
 */
export function hardEdges(
  geom: THREE.BufferGeometry,
  thresholdDeg = FIGURE_EDGE_DEG,
): { pairs: Array<[number, number]>; stats: HardEdgeStats } {
  const pos = geom.getAttribute('position');
  const index = geom.getIndex();
  if (!pos || !index) return { pairs: [], stats: { dihedrals: [], kept: 0 } };

  // Weld by position: one representative vertex index per distinct point.
  const rep = new Map<string, number>();
  const repOf = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
    const r = rep.get(k);
    if (r === undefined) { rep.set(k, i); repOf[i] = i; } else { repOf[i] = r; }
  }

  // Face normals, and the faces on each welded edge.
  const faces: THREE.Vector3[] = [];
  const onEdge = new Map<string, number[]>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let f = 0; f < index.count / 3; f += 1) {
    const i0 = index.getX(f * 3);
    const i1 = index.getX(f * 3 + 1);
    const i2 = index.getX(f * 3 + 2);
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    faces.push(b.clone().sub(a).cross(c.clone().sub(a)).normalize());
    const tri = [repOf[i0], repOf[i1], repOf[i2]];
    for (let e = 0; e < 3; e += 1) {
      const u = tri[e];
      const v = tri[(e + 1) % 3];
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      const list = onEdge.get(k);
      if (list) list.push(f); else onEdge.set(k, [f]);
    }
  }

  const pairs: Array<[number, number]> = [];
  const dihedrals: number[] = [];
  for (const [k, fs] of onEdge) {
    const [u, v] = k.split('_').map(Number);
    if (fs.length === 1) { pairs.push([u, v]); continue; }        // boundary: a rim
    const n0 = faces[fs[0]];
    const n1 = faces[fs[1]];
    const ang = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(n0.dot(n1), -1, 1)));
    dihedrals.push(ang);
    if (ang > thresholdDeg) pairs.push([u, v]);
  }
  return { pairs, stats: { dihedrals, kept: pairs.length } };
}

/**
 * One merged, CPU-skinned `LineSegments2`. `points` is a flat list of endpoint pairs:
 * `[a0, b0, a1, b1, …]`, each already in BIND space with its influences.
 */
export class SkinnedLines {
  readonly object: LineSegments2;

  readonly segments: number;

  private readonly pts: SkinPoint[];

  private readonly buf: Float32Array;

  private readonly mats: THREE.Matrix4[] = [];

  constructor(pts: SkinPoint[], widthPx = WIDTH.figure, name = 'figure.lines') {
    this.pts = pts;
    this.segments = Math.floor(pts.length / 2);
    this.buf = new Float32Array(this.segments * 6);
    const geometry = new LineSegmentsGeometry();
    for (let i = 0; i < pts.length; i += 1) {
      this.buf[i * 3] = pts[i].p.x;
      this.buf[i * 3 + 1] = pts[i].p.y;
      this.buf[i * 3 + 2] = pts[i].p.z;
    }
    geometry.setPositions(this.buf);
    const material: LineMaterial = outlineMaterial(widthPx, OUTLINE_HEX);
    this.object = new LineSegments2(geometry, material);
    this.object.name = name;
    this.object.renderOrder = OUTLINE_RENDER_ORDER;
    this.object.castShadow = false;
    this.object.receiveShadow = false;
    // The endpoints move every pose, so the bounding sphere three computed at `setPositions`
    // is wrong the moment a bone turns. Culling is off rather than recomputed per frame.
    this.object.frustumCulled = false;
    this.object.userData.segments = this.segments;
  }

  /** Re-skin every endpoint against the rig's current pose. */
  refresh(rig: Rig): void {
    const sk = rig.skeleton;
    const n = sk.bones.length;
    while (this.mats.length < n) this.mats.push(new THREE.Matrix4());
    for (let i = 0; i < n; i += 1) {
      sk.bones[i].updateWorldMatrix(false, false);
      this.mats[i].multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]);
    }
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    for (let i = 0; i < this.pts.length; i += 1) {
      const q = this.pts[i];
      p1.copy(q.p).applyMatrix4(this.mats[q.b1] ?? this.mats[0]).multiplyScalar(q.w1);
      if (q.w2 > 0) {
        p2.copy(q.p).applyMatrix4(this.mats[q.b2] ?? this.mats[0]).multiplyScalar(q.w2);
        p1.add(p2);
      }
      this.buf[i * 3] = p1.x;
      this.buf[i * 3 + 1] = p1.y;
      this.buf[i * 3 + 2] = p1.z;
    }
    (this.object.geometry as LineSegmentsGeometry).setPositions(this.buf);
  }

  dispose(): void {
    this.object.geometry.dispose();
  }
}

/** Endpoint pairs for a mesh's hard edges, in bind space with the mesh's own influences. */
export function edgePointsFor(
  geom: THREE.BufferGeometry,
  thresholdDeg = FIGURE_EDGE_DEG,
): { pts: SkinPoint[]; stats: HardEdgeStats } {
  const { pairs, stats } = hardEdges(geom, thresholdDeg);
  const pos = geom.getAttribute('position');
  const pts: SkinPoint[] = [];
  for (const [u, v] of pairs) {
    for (const i of [u, v]) {
      const inf = influencesOf(geom, i);
      pts.push({ p: new THREE.Vector3().fromBufferAttribute(pos, i), ...inf });
    }
  }
  return { pts, stats };
}

// ---------------------------------------------------------------------------
// §2.3's score lines
// ---------------------------------------------------------------------------

/**
 * A closed ring of `n` segments about a bone's axis, at `t` along it and radius `r`.
 *
 * fig2: `shape: 'hex'` (the default) runs the ring round the SAME flat-top hexagon the tube is
 * built from (vertex on the bone's local +X, `zScale` on the ring's second axis), with `n`
 * split across the six sides so every hex corner is a polyline vertex. The first build drew a
 * CIRCLE of the circumradius: at a hex's flats that circle stands 13 % of r off the surface,
 * which is the hoop the art pass saw wider than her hips at K1. A hex ring at `r` × 1.02 sits
 * 2 % proud everywhere. `'circle'` stays for the garters, whose own mesh is a round torus.
 */
export function ringPoints(
  rig: Rig, bone: Exclude<BoneName, 'root'>, t: number, r: number, n: number, zScale = 1,
  shape: 'hex' | 'circle' = 'hex', blend: { b2: number; w2: number } | null = null,
): SkinPoint[] {
  const seg = rig.segment[bone];
  const b = rig.bones[bone];
  b.updateWorldMatrix(true, false);
  const m = b.matrixWorld;
  const rot = new THREE.Matrix4().extractRotation(m);
  const ref = Math.abs(seg.dir.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const a1 = ref.clone().sub(seg.dir.clone().multiplyScalar(ref.dot(seg.dir))).normalize().applyMatrix4(rot);
  const a2 = ref.clone().sub(seg.dir.clone().multiplyScalar(ref.dot(seg.dir))).normalize()
    .cross(seg.dir).normalize().applyMatrix4(rot);
  const c = seg.dir.clone().multiplyScalar(t * seg.len).applyMatrix4(m);
  const bi = rig.boneIndex[bone];
  const onCircle = (ang: number): THREE.Vector3 => c.clone()
    .addScaledVector(a1, Math.cos(ang) * r).addScaledVector(a2, Math.sin(ang) * r * zScale);
  const ring: THREE.Vector3[] = [];
  if (shape === 'circle') {
    for (let k = 0; k <= n; k += 1) ring.push(onCircle((k / n) * Math.PI * 2));
  } else {
    const corners = Array.from({ length: 7 }, (_, j) => onCircle((j / 6) * Math.PI * 2));
    for (let j = 0; j < 6; j += 1) {
      const per = Math.floor(n / 6) + (j < n % 6 ? 1 : 0);
      for (let k = 0; k < per; k += 1) ring.push(corners[j].clone().lerp(corners[j + 1], k / per));
    }
    ring.push(corners[6]);
  }
  // fig4 polish (art MAJOR, K1: the cuff ring floated 0.05 m off the rolled-down left mitten):
  // a ring drawn ON a skinned tube takes the tube's own two influences at `t` (`blend`), so it
  // deforms with the surface it scores instead of riding the bone rigidly. `null` = 1.0 to
  // `bone`, for a line on a RIGID accessory (the garters' torus).
  const w1 = blend ? 1 - blend.w2 : 1;
  const b2 = blend ? blend.b2 : bi;
  const w2 = blend ? blend.w2 : 0;
  const pts: SkinPoint[] = [];
  for (let k = 0; k < n; k += 1) {
    pts.push({ p: ring[k], b1: bi, w1, b2, w2 });
    pts.push({ p: ring[k + 1], b1: bi, w1, b2, w2 });
  }
  return pts;
}

/** An open polyline through `local` points in an Object3D's frame, skinned 1.0 to `bone`. */
export function polylinePoints(
  rig: Rig, bone: Exclude<BoneName, 'root'>, frame: THREE.Object3D, local: THREE.Vector3[],
): SkinPoint[] {
  frame.updateWorldMatrix(true, false);
  const bi = rig.boneIndex[bone];
  const w = local.map((p) => p.clone().applyMatrix4(frame.matrixWorld));
  const pts: SkinPoint[] = [];
  for (let k = 0; k + 1 < w.length; k += 1) {
    pts.push({ p: w[k], b1: bi, w1: 1, b2: bi, w2: 0 });
    pts.push({ p: w[k + 1], b1: bi, w1: 1, b2: bi, w2: 0 });
  }
  return pts;
}

/** An open polyline of `n` segments between two points in ONE bone's local space. */
export function arcPoints(
  rig: Rig, bone: Exclude<BoneName, 'root'>, from: THREE.Vector3, to: THREE.Vector3, n: number,
  bow = 0,
): SkinPoint[] {
  const b = rig.bones[bone];
  b.updateWorldMatrix(true, false);
  const bi = rig.boneIndex[bone];
  const local = (k: number): THREE.Vector3 => {
    const u = k / n;
    const p = from.clone().lerp(to, u);
    p.z += Math.sin(Math.PI * u) * bow;
    return p.applyMatrix4(b.matrixWorld);
  };
  const pts: SkinPoint[] = [];
  for (let k = 0; k < n; k += 1) {
    pts.push({ p: local(k), b1: bi, w1: 1, b2: bi, w2: 0 });
    pts.push({ p: local(k + 1), b1: bi, w1: 1, b2: bi, w2: 0 });
  }
  return pts;
}

/**
 * A straight run in FIGURE space whose points are each weighted to the nearest bone of
 * `bones` — the Auditor's two waistcoat strokes, which cross the chest, the spine and the
 * pelvis and so cannot belong to one bone.
 */
export function runPoints(
  rig: Rig, bones: Array<Exclude<BoneName, 'root'>>, from: THREE.Vector3, to: THREE.Vector3, n: number,
): SkinPoint[] {
  const origins = bones.map((b) => {
    rig.bones[b].updateWorldMatrix(true, false);
    return { b, p: new THREE.Vector3().setFromMatrixPosition(rig.bones[b].matrixWorld) };
  });
  const nearest = (p: THREE.Vector3): number => {
    let best = origins[0];
    let d = Infinity;
    for (const o of origins) {
      const dd = o.p.distanceToSquared(p);
      if (dd < d) { d = dd; best = o; }
    }
    return rig.boneIndex[best.b];
  };
  const pts: SkinPoint[] = [];
  for (let k = 0; k < n; k += 1) {
    const p0 = from.clone().lerp(to, k / n);
    const p1 = from.clone().lerp(to, (k + 1) / n);
    pts.push({ p: p0, b1: nearest(p0), w1: 1, b2: 0, w2: 0 });
    pts.push({ p: p1, b1: nearest(p1), w1: 1, b2: 0, w2: 0 });
  }
  return pts;
}
