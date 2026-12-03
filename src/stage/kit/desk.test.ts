/**
 * src/stage/kit/desk.test.ts — owner `kitA`.
 *
 * ERRATA 2026-12-03 20:33, graded on the geometry that ships: "each splayed trestle leg is ONE
 * member (an oriented 0.04-square box from its top to its foot), and the top's outline carries
 * no triangulation diagonal". Both defects were seen at K1, the Caller's only human hold: the
 * legs were three stepped boxes each and read as stairs, and a 1.437 m hairline crossed the top
 * through her left hand.
 *
 * `environment: node`, per `vitest.config.ts`, so this reads `buildDeskFurniture()` — the
 * merged furniture geometry `createDeskKit` meshes — and not `createDeskKit` itself, whose pad
 * and phone canvases need `document`. The outline is recomputed here exactly the way
 * `edgeLinesFor` computes it: `THREE.EdgesGeometry` at §1.7's 35° prop threshold.
 *
 * Every metric below that could pass vacuously carries a positive control that shows it fires
 * on the pre-fix construction.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { THRESHOLD_PROP_DEG } from '../materials/EdgeLines';
import {
  BEVEL, DESK_C, LEG, LEG_FOOT_DZ, LEG_TOP_DZ, LEG_TOP_Y, LEG_XS, STRETCHER_Y, TOP_D, TOP_T,
  TOP_W, TOP_Y, TRESTLE_LEGS, buildDeskFurniture,
} from './desk';

const EPS = 1e-6;
const near = (a: number, b: number, eps = 1e-5) => Math.abs(a - b) <= eps;

type Seg = [THREE.Vector3, THREE.Vector3];

/** The ink segments `edgeLinesFor` would draw for `geo`. */
function inkSegments(geo: THREE.BufferGeometry): Seg[] {
  const edges = new THREE.EdgesGeometry(geo, THRESHOLD_PROP_DEG);
  const p = edges.getAttribute('position');
  const out: Seg[] = [];
  for (let i = 0; i < p.count; i += 2) {
    out.push([
      new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i),
      new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, i + 1),
    ]);
  }
  edges.dispose();
  return out;
}

/**
 * Ink segments lying in the top's plane y = TOP_Y that run along neither X nor Z and are longer
 * than 5 cm. The desk top is an axis-aligned rectangle, so every such segment is a stray
 * diagonal. (The mug's base rim also lies at y 0.75; its 12 chords are 2.3 cm long.)
 */
function topDiagonals(geo: THREE.BufferGeometry): Seg[] {
  return inkSegments(geo).filter(([a, b]) => near(a.y, TOP_Y) && near(b.y, TOP_Y)
    && Math.abs(a.x - b.x) > EPS && Math.abs(a.z - b.z) > EPS
    && Math.hypot(a.x - b.x, a.z - b.z) > 0.05);
}

/** `geo` plus one extra quad, appended exactly the way the pre-fix `Mesher.quad` emitted one. */
function withQuad(geo: THREE.BufferGeometry, q: THREE.Vector3[]): THREE.BufferGeometry {
  const pos = Array.from(geo.getAttribute('position').array as Float32Array);
  const idx = Array.from(geo.index!.array);
  const i0 = pos.length / 3;
  for (const v of q) pos.push(v.x, v.y, v.z);
  idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** The desk's own vertices: `buildDeskFurniture` meshes the desk first, then chair, then mug. */
function deskVertices(): THREE.Vector3[] {
  const f = buildDeskFurniture();
  const p = f.geometry.getAttribute('position');
  const idx = f.geometry.index!.array;
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < f.tris.desk * 3; i += 1) {
    out.push(new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, idx[i]));
  }
  return out;
}

/**
 * The distinct heights of the vertices in a leg's X band, outside the stretcher's band. A
 * single straight member has vertices only at its two ends; a stepped leg has a vertex ring at
 * every step.
 */
function legBandHeights(verts: THREE.Vector3[], lx: number): number[] {
  const ys = new Set<number>();
  for (const v of verts) {
    if (Math.abs(v.x - lx) > LEG / 2 + EPS) continue;
    if (v.y > STRETCHER_Y - LEG / 2 - EPS && v.y < STRETCHER_Y + LEG / 2 + EPS) continue;
    if (v.y > LEG_TOP_Y + EPS) continue; // the slab above the legs
    ys.add(Math.round(v.y * 1e5) / 1e5);
  }
  return [...ys].sort((a, b) => a - b);
}

describe('desk top — ERRATA 12-03 20:33: the outline carries no triangulation diagonal', () => {
  it('inks no diagonal in the top plane', () => {
    expect(topDiagonals(buildDeskFurniture().geometry)).toEqual([]);
  });

  it('inks the top face as exactly its four chamfer-inset sides', () => {
    const top = inkSegments(buildDeskFurniture().geometry).filter(([a, b]) =>
      near(a.y, TOP_Y) && near(b.y, TOP_Y) && Math.hypot(a.x - b.x, a.z - b.z) > 0.05);
    const lens = top.map(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z)).sort((a, b) => a - b);
    expect(lens.length).toBe(4);
    expect(lens[0]).toBeCloseTo(TOP_D - 2 * BEVEL, 5);
    expect(lens[1]).toBeCloseTo(TOP_D - 2 * BEVEL, 5);
    expect(lens[2]).toBeCloseTo(TOP_W - 2 * BEVEL, 5);
    expect(lens[3]).toBeCloseTo(TOP_W - 2 * BEVEL, 5);
  });

  it('POSITIVE CONTROL: the pre-fix coincident top quad inks the 1.437 m diagonal', () => {
    // The old build laid this quad over the (inset) box's own top face. EdgesGeometry pairs
    // each half-edge once; the copy's diagonal found its partner consumed and was drawn alone.
    const hw = TOP_W / 2 - BEVEL;
    const hd = TOP_D / 2 - BEVEL;
    const V = (x: number, z: number) => new THREE.Vector3(DESK_C.x + x, TOP_Y, DESK_C.z + z);
    const g = withQuad(buildDeskFurniture().geometry, [V(-hw, hd), V(hw, hd), V(hw, -hd), V(-hw, -hd)]);
    const d = topDiagonals(g);
    expect(d.length).toBe(1);
    expect(Math.hypot(d[0][0].x - d[0][1].x, d[0][0].z - d[0][1].z))
      .toBeCloseTo(Math.hypot(2 * hw, 2 * hd), 4); // 1.4374 m, the hairline seen at K1
  });
});

describe('desk legs — ERRATA 12-03 20:33: each splayed trestle leg is ONE member', () => {
  it('has four legs, each from the underside of the top to the ground', () => {
    expect(TRESTLE_LEGS.length).toBe(4);
    for (const { top, foot } of TRESTLE_LEGS) {
      expect(top[1]).toBeCloseTo(TOP_Y - TOP_T, 9);
      expect(foot[1]).toBe(0);
      expect(top[0]).toBe(foot[0]);
      expect(Math.abs(top[2] - DESK_C.z)).toBeCloseTo(LEG_TOP_DZ, 9);
      expect(Math.abs(foot[2] - DESK_C.z)).toBeCloseTo(LEG_FOOT_DZ, 9);
    }
  });

  it('has vertices only at each leg\'s two ends — no step anywhere between', () => {
    const verts = deskVertices();
    for (const lx of LEG_XS) expect(legBandHeights(verts, lx)).toEqual([0, LEG_TOP_Y]);
  });

  it('POSITIVE CONTROL: the pre-fix three-step leg has vertex rings between its ends', () => {
    // One leg of the old build, verbatim: three axis-aligned boxes stepped down the lean.
    const lx = LEG_XS[0];
    const zTop = DESK_C.z + LEG_TOP_DZ;
    const zBot = DESK_C.z + LEG_FOOT_DZ;
    const verts: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i += 1) {
      const y0 = LEG_TOP_Y * (1 - i / 3);
      const y1 = LEG_TOP_Y * (1 - (i + 1) / 3);
      const z0 = zTop + (zBot - zTop) * (i / 3);
      const z1 = zTop + (zBot - zTop) * ((i + 1) / 3);
      const box = new THREE.BoxGeometry(LEG, Math.abs(y0 - y1) + LEG * 0.6, Math.abs(z0 - z1) + LEG * 0.6)
        .translate(lx, (y0 + y1) / 2, (z0 + z1) / 2);
      const p = box.getAttribute('position');
      for (let k = 0; k < p.count; k += 1) verts.push(new THREE.Vector3().fromBufferAttribute(p as THREE.BufferAttribute, k));
      box.dispose();
    }
    expect(legBandHeights(verts, lx).length).toBeGreaterThan(2);
  });

  it('is 0.04 square across its axis, with both ends cut level', () => {
    const verts = deskVertices();
    for (const { top, foot } of TRESTLE_LEGS) {
      const rise = top[1] - foot[1];
      const len = Math.hypot(rise, top[2] - foot[2]);
      for (const end of [top, foot]) {
        const ring = verts.filter((v) => near(v.y, end[1]) && Math.abs(v.x - end[0]) <= LEG / 2 + EPS
          && Math.abs(v.z - end[2]) < 0.05);
        const xs = ring.map((v) => v.x);
        const zs = ring.map((v) => v.z);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(LEG, 5);
        // The level cut is LEG / cos θ deep; across the axis that is LEG again.
        expect(((Math.max(...zs) - Math.min(...zs)) * rise) / len).toBeCloseTo(LEG, 5);
        expect((Math.max(...zs) + Math.min(...zs)) / 2).toBeCloseTo(end[2], 5);
      }
    }
  });

  it('keeps the stretchers, their ends buried in the legs', () => {
    const verts = deskVertices();
    const band = verts.filter((v) => near(v.y, STRETCHER_Y - LEG / 2) || near(v.y, STRETCHER_Y + LEG / 2));
    // The X stretcher runs frame to frame; each Z stretcher spans TOP_D − 0.16.
    expect(Math.min(...band.map((v) => v.x))).toBeCloseTo(LEG_XS[0] - LEG / 2, 5);
    expect(Math.max(...band.map((v) => v.x))).toBeCloseTo(LEG_XS[1] + LEG / 2, 5);
    const half = (TOP_D - 0.16) / 2;
    expect(Math.max(...band.map((v) => v.z)) - DESK_C.z).toBeCloseTo(half, 5);
    for (const { top, foot } of TRESTLE_LEGS) {
      const sz = Math.sign(top[2] - DESK_C.z);
      const rise = top[1] - foot[1];
      const dz = ((LEG / 2) * Math.hypot(rise, top[2] - foot[2])) / rise;
      for (const y of [STRETCHER_Y - LEG / 2, STRETCHER_Y + LEG / 2]) {
        const axisZ = foot[2] + ((top[2] - foot[2]) * y) / rise;
        const end = DESK_C.z + sz * half;
        expect(Math.abs(end - axisZ)).toBeLessThan(dz);
      }
    }
  });
});

describe('desk — DESIGN §1.3 dimensions and budgets', () => {
  it('is a 1.30 × 0.65 × 0.04 top with its upper surface at y 0.75', () => {
    const verts = deskVertices();
    const box = new THREE.Box3().setFromPoints(verts);
    // Vertex reads are float32, so geometry is graded to 1e-5 m (10 µm) throughout.
    expect(box.max.y).toBeCloseTo(TOP_Y, 5);
    expect(box.min.y).toBe(0);
    expect(box.max.x - box.min.x).toBeCloseTo(TOP_W, 5);
    expect(box.max.z - box.min.z).toBeCloseTo(TOP_D, 5);
    expect((box.max.x + box.min.x) / 2).toBeCloseTo(DESK_C.x, 5);
    expect((box.max.z + box.min.z) / 2).toBeCloseTo(DESK_C.z, 5);
    const slab = verts.filter((v) => v.y > LEG_TOP_Y - EPS);
    expect(Math.min(...slab.map((v) => v.y))).toBeCloseTo(TOP_Y - TOP_T, 5);
    // §1.3's bevel: the upper face is inset 0.006 all round.
    const face = new THREE.Box3().setFromPoints(slab.filter((v) => near(v.y, TOP_Y)));
    expect(face.max.x - face.min.x).toBeCloseTo(TOP_W - 2 * BEVEL, 5);
    expect(face.max.z - face.min.z).toBeCloseTo(TOP_D - 2 * BEVEL, 5);
  });

  it('holds §1.3\'s budgets: desk ≤ 0.6 k triangles, chair ≤ 0.8 k', () => {
    const f = buildDeskFurniture();
    expect(f.tris.desk).toBeLessThanOrEqual(600);
    expect(f.tris.chair).toBeLessThanOrEqual(800);
    expect(f.tris.desk + f.tris.chair + f.tris.mug).toBe(f.geometry.index!.count / 3);
  });
});
