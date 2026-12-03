/**
 * src/stage/figure/accessories.ts — DESIGN §2.3's accessory table. Owner `fig`.
 *
 * Six items, each with its own row in §2.3: the bob, the headphones, the visor, the nose
 * wedge, the sleeve garters and the pencil. Every one is RIGIDLY parented to a bone rather
 * than skinned — the bone's own `matrixWorld` carries them, which is both exact and free, and
 * none of them crosses a joint, so there is nothing for skin weights to do.
 *
 * THE HAIR PROFILE IS THE ONE THAT CARRIES A DESIGN DECISION. §2.3 says "extruded SVG profile,
 * 0.20 thick; fringe edge at head-local y +0.052" and §2.1 says the read at 40 px is "a blunt
 * bob with a straight fringe". A SOLID slab 0.20 deep would bury the face: the head's own Z
 * extent is only 2 × 0.0865 × 0.86 = 0.149 m, so a 0.20 slab is 25 mm proud of the face on
 * both sides. So the profile carries a NOTCH — the face opening, x ±0.080, from the fringe
 * edge at y +0.052 down to y −0.020 — and the hair is solid everywhere else. The side lobes
 * outboard of the notch (|x| 0.080 → 0.105) are the bob hanging past the cheeks, which is what
 * makes the 40 px silhouette wider than the head and not a helmet.
 *
 * `POINTS.hair` is the SAME polygon as `design/figures/caller.svg`'s 1:2 hair profile. The SVG
 * is §2.0's silhouette authority and this array is what the mesh is built from; `figure.test`
 * asserts the two agree point for point, so the drawing cannot drift from the geometry.
 *
 * THE AUDITOR HAS NO HAIR MESH. §2.1 tabulates no hair ink for him, §2.7's silhouette key for
 * him is "visor brim wedge above the head line; waistcoat V; long forearms", and the visor
 * ring sits where a bob would. The `hair` palette slot still carries an ink so the nine-slot
 * record is never short, exactly as `visor` does on the Caller.
 */
import * as THREE from 'three';
import type { Slot } from './cast';
import { DEG, type Rig } from './rig';

/** §2.3: the bob is 0.20 m thick, extruded symmetrically about the head's own Z. */
export const HAIR_THICK = 0.20;
/** §2.3: "fringe edge at head-local y +0.052". */
export const FRINGE_Y = 0.052;

/**
 * The bob profile in HEAD-LOCAL metres, counter-clockwise, closed implicitly. Thirteen points:
 * nine on the outer bob, four on the face notch.
 */
export const HAIR_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [-0.105, -0.020],
  [-0.105, 0.190],
  [-0.088, 0.235],
  [-0.045, 0.262],
  [0.000, 0.268],
  [0.045, 0.262],
  [0.088, 0.235],
  [0.105, 0.190],
  [0.105, -0.020],
  [0.080, -0.020],
  [0.080, FRINGE_Y],
  [-0.080, FRINGE_Y],
  [-0.080, -0.020],
];

/** §2.3's headphone row: cylinders r 0.050 × 0.030 at head-local (±0.093, +0.004, 0). */
export const CUP = { r: 0.050, h: 0.030, x: 0.093, y: 0.004 } as const;
/** §2.3: "a half-torus band, tube r 0.012, major r 0.098". */
export const BAND = { tube: 0.012, major: 0.098 } as const;

/** §2.3's visor row. */
export const VISOR = {
  inner: 0.082, outer: 0.104, height: 0.044, brim: 0.100, tiltDeg: 15,
} as const;

/** §2.3's nose wedge: 0.052 long, base 0.030 × 0.022, at head-local (0, +0.010, +0.038). */
export const NOSE = { len: 0.052, w: 0.030, h: 0.022, at: [0, 0.010, 0.038] as const } as const;

/** §2.3: sleeve garters, tube r 0.006, at upperArm 78 %. */
export const GARTER = { tube: 0.006, at: 0.78 } as const;

/** §2.3: pencil, hex prism, length 0.14, across-flats 0.009. */
export const PENCIL = { len: 0.14, acrossFlats: 0.009 } as const;

export interface Accessory {
  mesh: THREE.Mesh;
  slot: Slot;
  bone: THREE.Object3D;
}

const hairShape = (): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(HAIR_PROFILE[0][0], HAIR_PROFILE[0][1]);
  for (let i = 1; i < HAIR_PROFILE.length; i += 1) s.lineTo(HAIR_PROFILE[i][0], HAIR_PROFILE[i][1]);
  s.closePath();
  return s;
};

/** The bob. Extruded along +Z then re-centred, so it straddles the head symmetrically. */
export function hairMesh(): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(hairShape(), { depth: HAIR_THICK, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -HAIR_THICK / 2);
  g.name = 'hair';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'hair';
  return mesh;
}

/** One headphone cup. §2.3's cylinder, axis along the head's X. */
export function cupMesh(side: 1 | -1): THREE.Mesh {
  const g = new THREE.CylinderGeometry(CUP.r, CUP.r, CUP.h, 10, 1);
  g.rotateZ(Math.PI / 2);                 // the cylinder's axis is +Y by default
  g.translate(CUP.x * side, CUP.y, 0);
  const mesh = new THREE.Mesh(g);
  mesh.name = `cup${side > 0 ? 'L' : 'R'}`;
  return mesh;
}

/** The band: a half torus over the crown, in the head's own XY plane. */
export function bandMesh(): THREE.Mesh {
  const g = new THREE.TorusGeometry(BAND.major, BAND.tube, 6, 12, Math.PI);
  g.rotateY(Math.PI / 2);
  g.translate(0, CUP.y, 0);
  const mesh = new THREE.Mesh(g);
  mesh.name = 'band';
  return mesh;
}

/**
 * The eyeshade visor: a truncated cone RING (a band around the head, inner 0.082 to outer
 * 0.104, 0.044 tall) plus the brim, a plate projecting 0.100 forward over the front 180° and
 * tilted 15° down. Built by hand rather than from a LatheGeometry so the brim's underside and
 * its rim are real faces and the 65° edge pass finds the brim's front edge — §2.3's first
 * Auditor score line.
 */
export function visorMesh(): THREE.Mesh {
  const seg = 16;
  const pos: number[] = [];
  const idx: number[] = [];
  const push = (x: number, y: number, z: number) => { pos.push(x, y, z); return pos.length / 3 - 1; };

  // The band: four rings of `seg` points — outer top/bottom and inner top/bottom.
  const ring = (r: number, y: number): number[] => {
    const ids: number[] = [];
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      ids.push(push(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return ids;
  };
  const h = VISOR.height / 2;
  const ot = ring(VISOR.outer, h);
  const ob = ring(VISOR.outer, -h);
  const it = ring(VISOR.inner, h);
  const ib = ring(VISOR.inner, -h);
  const quad = (a: number, b: number, c: number, d: number) => { idx.push(a, b, c, a, c, d); };
  for (let i = 0; i < seg; i += 1) {
    const j = (i + 1) % seg;
    quad(ot[i], ob[i], ob[j], ot[j]);       // outer wall
    quad(it[j], ib[j], ib[i], it[i]);       // inner wall
    quad(ot[j], it[j], it[i], ot[i]);       // top annulus
    quad(ob[i], ib[i], ib[j], ob[j]);       // bottom annulus
  }

  // The brim: the front half, swept out to outer + 0.100 and dropped by the 15° tilt.
  const bs = 8;
  const tilt = Math.tan(VISOR.tiltDeg * DEG);
  const inner: number[] = [];
  const outer: number[] = [];
  const innerU: number[] = [];
  const outerU: number[] = [];
  const thick = 0.004;                      // the brim is 4 mm of card
  for (let i = 0; i <= bs; i += 1) {
    const a = -Math.PI / 2 + (i / bs) * Math.PI;   // the front 180°, centred on +Z
    const cx = Math.cos(a); const cz = Math.sin(a);
    const r0 = VISOR.outer; const r1 = VISOR.outer + VISOR.brim;
    inner.push(push(cx * r0, -h, cz * r0));
    outer.push(push(cx * r1, -h - VISOR.brim * tilt, cz * r1));
    innerU.push(push(cx * r0, -h - thick, cz * r0));
    outerU.push(push(cx * r1, -h - VISOR.brim * tilt - thick, cz * r1));
  }
  for (let i = 0; i < bs; i += 1) {
    quad(inner[i], outer[i], outer[i + 1], inner[i + 1]);         // brim top
    quad(innerU[i + 1], outerU[i + 1], outerU[i], innerU[i]);     // brim underside
    quad(outer[i], outerU[i], outerU[i + 1], outer[i + 1]);       // brim front rim
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.name = 'visor';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'visor';
  return mesh;
}

/** §2.3's nose: a 3-face prism pointing +Z, rooted at head-local (0, +0.010, +0.038). */
export function noseMesh(): THREE.Mesh {
  const { len, w, h, at } = NOSE;
  const pos: number[] = [
    -w / 2, -h / 2, 0, w / 2, -h / 2, 0, 0, h / 2, 0,
    -w / 2, -h / 2, len, w / 2, -h / 2, len, 0, h / 2, len,
  ];
  const idx = [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.translate(at[0], at[1], at[2]);
  g.computeVertexNormals();
  g.name = 'nose';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'nose';
  return mesh;
}

/** A sleeve garter: a ring around the upper arm at 78 % of its length. */
export function garterMesh(rig: Rig, side: 'L' | 'R'): THREE.Mesh {
  const bone = side === 'L' ? 'upperArmL' : 'upperArmR';
  const seg = rig.segment[bone];
  const r = rig.ringRadius(bone, GARTER.at) + GARTER.tube * 0.5;
  const g = new THREE.TorusGeometry(r, GARTER.tube, 5, 10);
  g.rotateX(Math.PI / 2);                  // the torus lies in XY; the arm runs −Y
  g.translate(0, -seg.len * GARTER.at, 0);
  g.name = `garter${side}`;
  const mesh = new THREE.Mesh(g);
  mesh.name = `garter${side}`;
  return mesh;
}

/** §2.3's pencil: a hex prism in `hiWorld`, behind the right ear. */
export function pencilMesh(): THREE.Mesh {
  const circum = PENCIL.acrossFlats / 2 / Math.cos(Math.PI / 6);
  const g = new THREE.CylinderGeometry(circum, circum, PENCIL.len, 6, 1);
  // Lying along the head's Z, tipped 12° so it reads as tucked rather than skewered.
  g.rotateX(Math.PI / 2);
  g.rotateY(12 * DEG);
  g.name = 'pencil';
  const mesh = new THREE.Mesh(g);
  mesh.name = 'pencil';
  return mesh;
}
