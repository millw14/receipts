/**
 * src/stage/stub/prop.ts — the stub set's shared scaffolding. Owner `core`.
 *
 * A stub is a COMPILING NO-OP with the real signature, the real anchor names and the real
 * bounding box. An owner who imports something they do not own gets the stub and keeps
 * building; the integrator deletes each stub in the same merge that lands its real module
 * (BUILD-PLAN §1 rule 11). If a stub lies about its anchors, a Wave 1 owner is blocked and
 * will not know why — so every box and every anchor position below is DESIGN §1.3's.
 *
 * Anchor Object3Ds are named `${prop}.${anchor}`, per the contract.
 */
import * as THREE from 'three';
import type { InkPaperParams, Mats, Prop, Vec3 } from '../types';

/** `[min, max]` corners of the prop's world-space AABB, in metres. */
export type Box = [Vec3, Vec3];

/**
 * Placeholder material.
 *
 * DESIGN asks the stubs for `MeshLambertMaterial` placeholders, and the prop meshes below use
 * exactly that. `Mats.make()` cannot: the frozen contract returns `THREE.ShaderMaterial`, and
 * casting a `MeshLambertMaterial` to one would be a lie the compiler could not catch. So
 * `createStubMats()` returns a minimal Lambert SHADER instead — same shading, honest type.
 */
export function lambert(lit: THREE.ColorRepresentation = 0xbdb5ae): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: lit });
}

const STUB_VERT = /* glsl */ `
  varying vec3 vN;
  void main() {
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STUB_FRAG = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uSunDir;
  varying vec3 vN;
  void main() {
    // Placeholder Lambert. The real two-ink shade law is DESIGN §1.7, owner mat.
    float ndl = max(dot(normalize(vN), normalize(uSunDir)), 0.0);
    gl_FragColor = vec4(uLit * (0.26 + 0.74 * ndl), 1.0);
  }
`;

/** A `Mats` that compiles and renders something, so a kit stub is visible in `/dev/stage`. */
export function createStubMats(): Mats {
  const cache = new Map<string, THREE.ShaderMaterial>();
  return {
    make(p: InkPaperParams): THREE.ShaderMaterial {
      const key = JSON.stringify([p.lit, p.shade ?? null, p.bite ?? 0.6, p.unlit ?? false]);
      const hit = cache.get(key);
      if (hit) return hit;
      const m = new THREE.ShaderMaterial({
        vertexShader: STUB_VERT,
        fragmentShader: STUB_FRAG,
        uniforms: {
          uLit: { value: new THREE.Color(p.lit) },
          uShade: { value: new THREE.Color(p.shade ?? p.lit) },
          uSunDir: { value: new THREE.Vector3(0.35, 0.62, 0.70).normalize() },
        },
      });
      cache.set(key, m);
      return m;
    },
  };
}

/** An empty Object3D at a world position, named `${prop}.${anchor}`. */
function anchorAt(prop: string, name: string, at: Vec3): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `${prop}.${name}`;
  o.position.set(at[0], at[1], at[2]);
  return o;
}

/**
 * Build a stub `Prop`: one box mesh sized and placed to the real AABB, plus a named empty for
 * every anchor at its real world position.
 */
export function stubProp<A extends string>(
  prop: string,
  box: Box,
  anchors: Record<A, Vec3>,
  m?: Mats,
  lit: THREE.ColorRepresentation = 0xbdb5ae,
  parts?: readonly Box[],
): Prop<A> {
  const root = new THREE.Object3D();
  root.name = prop;

  const material: THREE.Material = m ? m.make({ lit, bite: 0.9 }) : lambert(lit);
  const geometries: THREE.BufferGeometry[] = [];

  // `parts` overrides the single AABB block. A prop whose bounding box is mostly AIR — the
  // spike (a 0.3 m pin and 25 sheets of 0.02 in a 3.2 x 15 x 3.2 box), the tape (a ribbon in
  // a 10 m slab), the gate, the candles — must be stubbed part by part. The first road shot
  // had the spike's solid AABB standing 9 m in front of K0 and hiding the entire hero; a
  // blockout that occludes the shot is worse than no blockout, because an owner reads it as
  // their own prop being wrong. The declared `box` stays the prop's AABB either way.
  const blocks: readonly Box[] = parts && parts.length > 0 ? parts : [box];
  blocks.forEach(([lo, hi], i) => {
    const size: Vec3 = [
      Math.max(hi[0] - lo[0], 1e-3),
      Math.max(hi[1] - lo[1], 1e-3),
      Math.max(hi[2] - lo[2], 1e-3),
    ];
    const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = blocks.length === 1 ? `${prop}.stub` : `${prop}.stub${i}`;
    mesh.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  const built = {} as Record<A, THREE.Object3D>;
  for (const key of Object.keys(anchors) as A[]) {
    const o = anchorAt(prop, key, anchors[key]);
    built[key] = o;
    root.add(o);
  }

  return {
    root,
    anchors: built,
    outlines: null,
    dispose() {
      for (const g of geometries) g.dispose();
      if (!m) material.dispose();
      root.clear();
    },
  };
}

/** A `Prop<never>`: a box and no anchors. */
export function stubPropNoAnchors(prop: string, box: Box, m?: Mats, lit?: THREE.ColorRepresentation): Prop<never> {
  return stubProp<never>(prop, box, {} as Record<never, Vec3>, m, lit);
}
