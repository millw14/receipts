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
import { afterAll, beforeAll } from 'vitest';
import { THRESHOLD_PROP_DEG } from '../materials/EdgeLines';
import { createMats } from '../materials/InkPaperMaterial';
import {
  BEVEL, DESK_C, HANDL_REST, LEG, LEG_FOOT_DZ, LEG_TOP_DZ, LEG_TOP_Y, LEG_XS, MUG_BAND, MUG_C,
  MUG_GRAB, MUG_GRIP, MUG_H, MUG_R, MUG_RELEASE, MUG_YAW, PAD_C, PAD_CAP, PAD_HEAD, PAD_L,
  PAD_LINES_V, PAD_T, PAD_TOP_Y, PAD_W, PAD_YAW, PHONE_C, PHONE_L, PHONE_W, PHONE_YAW, SHEET,
  STRETCHER_Y, TOP_D, TOP_T, TOP_W, TOP_Y, TRESTLE_LEGS, buildDeskFurniture, buildMugGeometry,
  buildPaperGeometry, createDeskKit, mugHold, screenLitRect, sheetBox,
} from './desk';
import { NO_LIT_RECT } from './printBlocks';
import { MUG_DOWN_AT, mugGripQuat } from '../figure/moves';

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
 * diagonal. (The mug, whose base rim also sits at y 0.75, is its own mesh since kitA4.)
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

/** The desk's own vertices: `buildDeskFurniture` meshes the desk first, then the chair. */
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
    expect(f.tris.desk + f.tris.chair).toBe(f.geometry.index!.count / 3);
  });
});

describe('the mug — ERRATA 04:38 (b): its own mesh, so the sip lifts it', () => {
  it('is no longer in the furniture buffer: nothing of the furniture stands within the mug', () => {
    const p = buildDeskFurniture().geometry.getAttribute('position');
    let inside = 0;
    for (let i = 0; i < p.count; i += 1) {
      const dx = p.getX(i) - MUG_C.x;
      const dz = p.getZ(i) - MUG_C.z;
      if (Math.hypot(dx, dz) < MUG_R + 0.04 && p.getY(i) > MUG_C.y + 1e-4) inside += 1;
    }
    expect(inside).toBe(0);
  });

  it('is a 12-sided lathe with a handle on its own +X, base at its origin', () => {
    const g = buildMugGeometry();
    const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y).toBeCloseTo(MUG_H, 6);
    expect(box.min.x).toBeCloseTo(-MUG_R, 5);
    // The handle's loop: its outside reaches 2.8 cm past the wall's axis offset, plus its tube.
    expect(box.max.x).toBeGreaterThan(MUG_R + 0.02);
    expect(Math.abs(box.max.z + box.min.z)).toBeLessThan(1e-6);
    expect(g.getAttribute('position').count / 3).toBeLessThanOrEqual(220);
    g.dispose();
  });

  it('puts its grip on the handle: the nearest vertex to MUG_GRIP is within the tube', () => {
    const g = buildMugGeometry();
    const p = g.getAttribute('position');
    let best = Infinity;
    for (let i = 0; i < p.count; i += 1) {
      best = Math.min(best, Math.hypot(p.getX(i) - MUG_GRIP[0], p.getY(i) - MUG_GRIP[1], p.getZ(i) - MUG_GRIP[2]));
    }
    expect(best).toBeLessThanOrEqual(0.0065);
    g.dispose();
  });

  it('prints the band only on its wall: caps and handle take the bare texel, below the band', () => {
    const g = buildMugGeometry();
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    // A one-segment lathe's wall runs v 0 (base) → 1 (rim) and the band is interpolated
    // across it. Everything else maps to v 0.02, outside MUG_BAND.
    const vs = new Set<number>();
    let wallV1AtRim = true;
    for (let i = 0; i < uv.count; i += 1) {
      const v = Math.round(uv.getY(i) * 1e4) / 1e4;
      vs.add(v);
      if (v === 1 && Math.abs(p.getY(i) - MUG_H) > 1e-6) wallV1AtRim = false;
    }
    expect([...vs].sort((x, y) => x - y)).toEqual([0, 0.02, 1]);
    expect(wallV1AtRim).toBe(true);
    expect(0.02 < MUG_BAND[0] && MUG_BAND[0] < MUG_BAND[1] && MUG_BAND[1] < 1).toBe(true);
    g.dispose();
  });

  /**
   * ERRATA 2026-12-04 18:10: "the mug … stands handle-on at MUG_DOWN_AT (kitI checks the desk
   * side)". The desk mug's handle grip, through the mesh's own transform, is ON fig's put-down
   * point, and its handle points away from the carrying palm (`mugGripQuat`'s hand +Z), so the
   * hand that lowers it lets go of the same mug the desk stands.
   */
  it('stands handle-on at MUG_DOWN_AT, its handle turned the way the carrying hand holds it', () => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(MUG_C.x, MUG_C.y, MUG_C.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), MUG_YAW),
      new THREE.Vector3(1, 1, 1),
    );
    const grip = new THREE.Vector3(...MUG_GRIP).applyMatrix4(m);
    const down = new THREE.Vector3(...MUG_DOWN_AT);
    // 0.25 mm: MUG_DOWN_AT.y is the desk top + the grip height ROUNDED to the millimetre.
    expect(grip.distanceTo(down)).toBeLessThan(0.0003);
    expect(Math.hypot(grip.x - down.x, grip.z - down.z)).toBeLessThan(1e-9);
    expect(MUG_C.y).toBe(TOP_Y);
    // The palm normal (hand +Z in mugGripQuat's world orientation) points from the handle to the
    // mug's body; the handle's direction (mesh +X) is its opposite.
    const palm = new THREE.Vector3(0, 0, 1).applyQuaternion(mugGripQuat());
    const handle = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), MUG_YAW);
    expect(handle.dot(palm)).toBeCloseTo(-1, 9);
    // Positive control: §1.3's printed mug (−7.95, 0.75, 9.15), yaw toward the old rest, misses
    // the put-down point by 18 cm and its handle is 110° off the grip.
    const oldYaw = Math.atan2(-(8.92 - 9.15), -8.2 - -7.95);
    const old = new THREE.Vector3(...MUG_GRIP).applyAxisAngle(new THREE.Vector3(0, 1, 0), oldYaw)
      .add(new THREE.Vector3(-7.95, 0.75, 9.15));
    expect(old.distanceTo(down)).toBeGreaterThan(0.15);
    expect(new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), oldYaw).dot(palm)).toBeGreaterThan(-0.5);
  });

  it('stands within reach of the seated left wrist, and clear of the phone and the pad', () => {
    expect(Math.hypot(MUG_C.x - HANDL_REST[0], MUG_C.y - HANDL_REST[1], MUG_C.z - HANDL_REST[2])).toBeLessThan(0.25);
    /** The base circle's clearance from a yawed rectangle on the top (negative = overlap). */
    const clear = (c: { x: number; z: number }, w: number, l: number, yaw: number, mug = MUG_C) => {
      const dx = mug.x - c.x;
      const dz = mug.z - c.z;
      // Into the rectangle's frame: undo a THREE Y-rotation by yaw.
      const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const ox = Math.max(Math.abs(lx) - w / 2, 0);
      const oz = Math.max(Math.abs(lz) - l / 2, 0);
      return Math.hypot(ox, oz) - MUG_R;
    };
    expect(clear(PHONE_C, PHONE_W, PHONE_L, PHONE_YAW)).toBeGreaterThan(0.02);
    expect(clear(PAD_C, PAD_W, PAD_L, PAD_YAW)).toBeGreaterThan(0.1);
    // Positive control: §1.3's printed phone (−8.05, 9.00) lies under the mug's new base.
    expect(clear({ x: -8.05, z: 9.0 }, PHONE_W, PHONE_L, PHONE_YAW)).toBeLessThan(0);
    // And the phone is still on the desk top.
    expect(Math.abs(PHONE_C.x - DESK_C.x) + PHONE_L / 2).toBeLessThan(TOP_W / 2);
    expect(Math.abs(PHONE_C.z - DESK_C.z) + PHONE_L / 2).toBeLessThan(TOP_D / 2);
  });

  it('lets go as the lowering lands: the release ends when the socket reaches MUG_DOWN_AT', () => {
    // `caller.mugLower` runs 42.0 → 45.2 and ends ON MUG_DOWN_AT (moves.ts); the hold is 0 there.
    expect(MUG_RELEASE[1]).toBe(45.2);
    expect(mugHold(45.2)).toBe(0);
    expect(mugHold(44.7)).toBe(1);
  });

  it('is held only between the grab and the release, smoothly', () => {
    expect(mugHold(MUG_GRAB[0] - 0.01)).toBe(0);
    expect(mugHold(MUG_GRAB[1] + 0.01)).toBe(1);
    expect(mugHold((MUG_GRAB[1] + MUG_RELEASE[0]) / 2)).toBe(1);
    expect(mugHold(MUG_RELEASE[1] + 0.01)).toBe(0);
    expect(mugHold((MUG_GRAB[0] + MUG_GRAB[1]) / 2)).toBeCloseTo(0.5, 9);
    expect(MUG_GRAB[1]).toBeLessThan(MUG_RELEASE[0]);
  });
});


// ---------------------------------------------------------------------------
// kitA4 polish: the paper props print on their own top faces, from ONE sheet canvas
// ---------------------------------------------------------------------------

/** The texel a UV samples, in sheet canvas px (x, row). CanvasTexture flips Y. */
const texel = (u: number, v: number) => [u * SHEET.w, (1 - v) * SHEET.h] as const;

describe('the paper sheet — the pad page and the phone screen on the bodies\' top faces', () => {
  it('keeps the two cells and the bare texel apart inside the canvas', () => {
    const { pad, screen, bare } = SHEET;
    expect(pad.x + pad.w).toBeLessThanOrEqual(screen.x - 8);
    expect(screen.x + screen.w).toBeLessThanOrEqual(SHEET.w);
    expect(Math.max(pad.y + pad.h, screen.y + screen.h)).toBeLessThanOrEqual(SHEET.h);
    const inside = (r: { x: number; y: number; w: number; h: number }) =>
      bare.x >= r.x - 8 && bare.x <= r.x + r.w + 8 && bare.y >= r.y - 8 && bare.y <= r.y + r.h + 8;
    expect(inside(pad) || inside(screen)).toBe(false);
    // The screen cell keeps the phone's aspect: square texels within 1 %.
    expect((screen.w / PHONE_W) / (screen.h / PHONE_L)).toBeCloseTo(1, 2);
  });

  it('maps a top face exactly as the old ink quads did: canvas x 0 at −X, canvas row 0 at −Z', () => {
    const g = sheetBox(PAD_W, PAD_T, PAD_L, SHEET.pad);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    let tops = 0;
    for (let i = 0; i < p.count; i += 1) {
      if (n.getY(i) < 0.5) continue;
      tops += 1;
      expect(p.getY(i)).toBeCloseTo(0, 7);
      const [x, row] = texel(uv.getX(i), uv.getY(i));
      expect(x).toBeCloseTo(p.getX(i) < 0 ? SHEET.pad.x : SHEET.pad.x + SHEET.pad.w, 3);
      expect(row).toBeCloseTo(p.getZ(i) < 0 ? SHEET.pad.y : SHEET.pad.y + SHEET.pad.h, 3);
    }
    expect(tops).toBe(6);
    g.dispose();
  });

  it('gives every face but the two tops the bare texel; POSITIVE CONTROL: with no cell, the top is bare too', () => {
    const g = buildPaperGeometry();
    const n = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    let bare = 0;
    let printed = 0;
    for (let i = 0; i < n.count; i += 1) {
      const [x, row] = texel(uv.getX(i), uv.getY(i));
      const isBare = Math.abs(x - SHEET.bare.x - 0.5) < 1e-3 && Math.abs(row - SHEET.bare.y - 0.5) < 1e-3;
      if (n.getY(i) > 0.5) { expect(isBare).toBe(false); printed += 1; } else { expect(isBare).toBe(true); bare += 1; }
    }
    expect(printed).toBe(12);
    expect(bare).toBe(60);
    const ctl = sheetBox(PAD_W, PAD_T, PAD_L, null);
    const cu = ctl.getAttribute('uv');
    for (let i = 0; i < cu.count; i += 1) {
      const [x, row] = texel(cu.getX(i), cu.getY(i));
      expect(Math.abs(x - SHEET.bare.x - 0.5) < 1e-3 && Math.abs(row - SHEET.bare.y - 0.5) < 1e-3).toBe(true);
    }
    ctl.dispose();
    g.dispose();
  });

  it('puts the pad\'s top face ON PAD_TOP_Y, the plane the pen rides (§2.6), and the phone\'s on PHONE_C.y', () => {
    const g = buildPaperGeometry();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const padTop: number[] = [];
    const phoneTop: number[] = [];
    for (let i = 0; i < p.count; i += 1) {
      if (n.getY(i) < 0.5) continue;
      (Math.hypot(p.getX(i) - PAD_C.x, p.getZ(i) - PAD_C.z) < 0.25 ? padTop : phoneTop).push(p.getY(i));
    }
    expect(padTop).toHaveLength(6);
    expect(phoneTop).toHaveLength(6);
    for (const y of padTop) expect(y).toBeCloseTo(PAD_TOP_Y, 6);
    for (const y of phoneTop) expect(y).toBeCloseTo(PHONE_C.y, 6);
    // The bodies keep their §1.3 footprints and yaws: the pad's corner sits where the yawed
    // 0.21 × 0.30 rectangle puts it.
    const corner = new THREE.Vector3(-PAD_W / 2, 0, PAD_L / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), PAD_YAW)
      .add(new THREE.Vector3(PAD_C.x, PAD_TOP_Y, PAD_C.z));
    let best = Infinity;
    for (let i = 0; i < p.count; i += 1) {
      best = Math.min(best, Math.hypot(p.getX(i) - corner.x, p.getY(i) - corner.y, p.getZ(i) - corner.z));
    }
    expect(best).toBeLessThan(1e-6);
    void PHONE_YAW;
    g.dispose();
  });

  it('prints the pad\'s head (binding, stubs, score line) above the first written line\'s cap', () => {
    const scoreBottom = PAD_HEAD.score + 0.002;
    expect(PAD_HEAD.binding + PAD_HEAD.stub).toBeLessThan(PAD_HEAD.score - 0.001);
    expect(scoreBottom).toBeLessThan(PAD_LINES_V[0] - PAD_CAP);
  });
});

/**
 * A 2D context that records nothing and measures a fixed advance, so `createDeskKit` can run
 * under vitest's `node` environment and the shipped scene graph can be counted.
 */
function fakeDocument() {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7 });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return () => undefined;
    },
    set(t, k, v) { t[k as string] = v; return true; },
  });
  return {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }),
    documentElement: {},
  };
}

describe('the desk set — DESIGN §9.3\'s budget of six main-pass draws', () => {
  const g = globalThis as Record<string, unknown>;
  let keepDoc: unknown;
  let keepGCS: unknown;
  beforeAll(() => {
    keepDoc = g.document;
    keepGCS = g.getComputedStyle;
    g.document = fakeDocument();
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  });
  afterAll(() => {
    g.document = keepDoc;
    g.getComputedStyle = keepGCS;
  });

  /** Every object the renderer issues a draw for: meshes, and the outlines (LineSegments2 is a mesh). */
  const draws = (root: THREE.Object3D) => {
    const out: string[] = [];
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) out.push(o.name || o.type);
    });
    return out;
  };

  it('issues FIVE: furniture, paper (page and screen printed on it), the merged outline, the mug and its outline', () => {
    const desk = createDeskKit(createMats());
    const d = draws(desk.root);
    expect(d).toHaveLength(5);
    expect(d.filter((x) => x === 'desk.furniture' || x === 'desk.paper' || x === 'desk.mugBody')).toHaveLength(3);
    // POSITIVE CONTROL: the counter sees a sixth draw when one is added.
    desk.root.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()));
    expect(draws(desk.root)).toHaveLength(6);
    desk.dispose();
  });

  it('samples the texture it redraws: a pad reveal bumps the version of the texture the material holds', () => {
    const desk = createDeskKit(createMats());
    const paper = desk.root.getObjectByName('desk.paper') as THREE.Mesh;
    const mat = paper.material as THREE.ShaderMaterial;
    const tex = mat.uniforms.uDecalMap.value as THREE.Texture;
    expect(tex.name).toBe('desk.sheet');
    const v0 = tex.version;
    desk.pad.reveal(0, 0.5);
    expect(tex.version).toBeGreaterThan(v0);
    // POSITIVE CONTROL: the clone `UniformsUtils.merge` makes of a texture does NOT move with it,
    // which is what the material sampled before `liveDecal` — so this test can fail.
    const copy = THREE.UniformsUtils.clone({ m: { value: tex } }).m.value as THREE.Texture;
    const c0 = copy.version;
    desk.pad.reveal(0, 1);
    expect(copy.version).toBe(c0);
    expect(tex.version).toBeGreaterThan(v0 + 1);
    desk.dispose();
  });

  it('re-uploads the sheet only when what it shows changes (kitA4v r1: +3 versions per setTime)', () => {
    const desk = createDeskKit(createMats());
    const paper = desk.root.getObjectByName('desk.paper') as THREE.Mesh;
    const tex = (paper.material as THREE.ShaderMaterial).uniforms.uDecalMap.value as THREE.Texture;
    desk.setStory(153.69, 136.62, 142.31);
    desk.pad.reveal(0, 1);
    desk.pad.reveal(1, 0.4);
    const v0 = tex.version;
    // road's applyPad: three reveals per setTime, the same values while the pen is still.
    for (let i = 0; i < 5; i += 1) for (const [k, u] of [[0, 1], [1, 0.4], [2, 0]] as const) desk.pad.reveal(k, u);
    desk.setStory(153.69, 136.62, 142.31);
    desk.pad.setLens(null, 0);
    expect(tex.version).toBe(v0);
    // POSITIVE CONTROL: each real change still reaches the GPU.
    desk.pad.reveal(1, 0.41);
    expect(tex.version).toBe(v0 + 1);
    desk.setStory(153.69, 136.62, 142.5);
    expect(tex.version).toBe(v0 + 2);
    desk.pad.setLens([0.5, 0.5], 0.01);
    expect(tex.version).toBe(v0 + 3);
    expect(desk.revealOf(1)).toBeCloseTo(0.41, 9);
    desk.dispose();
  });

  it('keeps the phone\'s screen out of the cast shadow, and only the screen (§1.3 "screen in paper-hi")', () => {
    const desk = createDeskKit(createMats());
    const paper = desk.root.getObjectByName('desk.paper') as THREE.Mesh;
    const rect = (paper.material as THREE.ShaderMaterial).uniforms.uLitRect.value as THREE.Vector4;
    expect(rect.toArray()).toEqual(screenLitRect());
    // The rect is the screen cell's inner inset, in the cell: x and rows inside SHEET.screen.
    const [u0, v0, u1, v1] = screenLitRect();
    const a = texel(u0, v1);
    const b = texel(u1, v0);
    const c = SHEET.screen;
    expect(a[0]).toBeCloseTo(c.x + c.w * SHEET.screenInset.x, 6);
    expect(a[1]).toBeCloseTo(c.y + c.h * SHEET.screenInset.y, 6);
    expect(b[0]).toBeCloseTo(c.x + c.w * (1 - SHEET.screenInset.x), 6);
    expect(b[1]).toBeCloseTo(c.y + c.h * (1 - SHEET.screenInset.y), 6);
    // No pad texel and not the bare texel (the bodies' sides) falls in it.
    expect(a[0]).toBeGreaterThan(SHEET.pad.x + SHEET.pad.w);
    const [bx, brow] = [(SHEET.bare.x + 0.5) / SHEET.w, 1 - (SHEET.bare.y + 0.5) / SHEET.h];
    expect(bx >= u0 && bx <= u1 && brow >= v0 && brow <= v1).toBe(false);
    // The mug prints through the same patch and keeps the empty rect: its band takes shadow.
    const mug = desk.root.getObjectByName('desk.mugBody') as THREE.Mesh;
    expect(((mug.material as THREE.ShaderMaterial).uniforms.uLitRect.value as THREE.Vector4).toArray()).toEqual([...NO_LIT_RECT]);
    // The mesh itself still receives: the pad and both bodies keep the Caller's shadow.
    expect(paper.receiveShadow).toBe(true);
    desk.dispose();
  });
});
