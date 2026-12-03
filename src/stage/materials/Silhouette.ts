/**
 * src/stage/materials/Silhouette.ts — the figures' inverted hull. Owner `mat`.
 *
 * DESIGN §1.7, "Figure silhouette", verbatim: "Figures additionally carry a **1.5 device-px
 * inverted-hull silhouette**: `side: THREE.BackSide`, vertices displaced along the view-space
 * normal, material flat `#16112B`, `depthTest: true`, `depthWrite: true`,
 * `renderOrder: −1`. This is the line that survives the 40 px downscale."
 *
 * WHY A HULL AND NOT A FATTER EDGE LINE. `fig`'s §5 accept reads the figure at a 40 px-tall
 * downscale thresholded at L* 50 and asks for an identifiable silhouette. An `EdgesGeometry`
 * outline is a set of CREASE lines: at 40 px the creases alias away and the figure dissolves.
 * A back-face hull is a continuous band around the whole projected shape, so it survives any
 * downscale — and it costs one extra draw per figure against §9.3's budget, which already
 * counts "2 skinned + 2 silhouette hulls".
 *
 * THE DISPLACEMENT IS IN VIEW SPACE AND IN DEVICE PIXELS. A world-space displacement would be
 * 1.5 px at one distance and 15 at another; §1.7 says device px, so the vertex shader scales
 * the view-space normal offset by the clip-space `w` and by `uResolution`, which is the same
 * device-pixel frame `EdgeLines.ts` uses. The hull therefore holds its 1.5 px at K1 (5.25 m)
 * and at K4 (175 m) alike.
 *
 * `renderOrder -1` and `BackSide` together are what stop the z-fighting `fig`'s accept (d)
 * checks: the hull draws FIRST, writes depth at the displaced back faces, and the mesh then
 * draws over it. A `FrontSide` hull or a `renderOrder` of 0 produces the stitched edge this
 * ordering exists to prevent.
 */
import * as THREE from 'three';
import type { SilhouetteFor } from '../types';
import { inkUniforms } from './InkPaperMaterial';
import { OUTLINE_HEX } from './EdgeLines';

/** DESIGN §1.7: 1.5 device px. */
export const SILHOUETTE_WIDTH_PX = 1.5;

/** DESIGN §1.7: `renderOrder: −1`, so the hull is behind the mesh it outlines. */
export const SILHOUETTE_RENDER_ORDER = -1;

/**
 * Skinning comes from three's own chunks, so the hull of a `SkinnedMesh` follows its bones:
 * `USE_SKINNING` is injected by the renderer and `<skinning_vertex>` moves `transformed`
 * before the normal displacement is applied.
 */
const VERT = /* glsl */ `
// Receipts figure silhouette — inverted hull. DESIGN 1.7.
#include <common>
#include <skinning_pars_vertex>

uniform vec2 uResolution;   // DEVICE px
uniform float uWidthPx;     // DEVICE px

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  // transformedNormal is the VIEW-space normal. Push the vertex uWidthPx DEVICE pixels along
  // its screen direction: project the normal's xy through the projection's own x/y scales to
  // get an NDC direction, convert that to device px, take the unit vector, offset by
  // uWidthPx, and convert back. Multiplying by clip.w undoes the perspective divide, so the
  // band holds its pixel width at 5 m and at 175 m alike.
  vec3 n = normalize(transformedNormal);
  // UNDO three's BackSide flip. side: BackSide makes three define FLIP_SIDED, and
  // <defaultnormal_vertex> then NEGATES transformedNormal so a back face lights like a front
  // one. For a hull that is exactly wrong: n then points INTO the mesh, every vertex was
  // pushed 1.5 px inward, and the hull hid behind the figure it outlines (1b-b-r art pass,
  // BLOCKER: hull on vs off changed 285 px of a 227,969 px footprint, no rim on any limb).
  // The push must follow the GEOMETRIC outward normal.
  #ifdef FLIP_SIDED
    n = -n;
  #endif
  vec4 clip = gl_Position;

  vec2 ndcDir = vec2(projectionMatrix[0][0] * n.x, projectionMatrix[1][1] * n.y);
  vec2 pxDir = vec2(ndcDir.x * uResolution.x * 0.5, ndcDir.y * uResolution.y * 0.5);
  float len = length(pxDir);

  if (len > 1e-4) {
    // length(n.xy) attenuates the push: 1 at the limb, where the silhouette band belongs,
    // and 0 at the pole facing directly away, which must not be inflated at all.
    vec2 offPx = (pxDir / len) * uWidthPx * length(n.xy);
    clip.xy += vec2(offPx.x * 2.0 / uResolution.x, offPx.y * 2.0 / uResolution.y) * clip.w;
  }

  gl_Position = clip;
}
`;

const FRAG = /* glsl */ `
// Flat ink. No law, no grain, no light: this is a silhouette, not a surface.
uniform vec3 uInk;
void main() {
  gl_FragColor = vec4(uInk, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const made = new Set<THREE.ShaderMaterial>();

/** One hull material per width. Two figures at 1.5 px share one material and one program. */
const byWidth = new Map<number, THREE.ShaderMaterial>();

export function silhouetteMaterial(widthPx: number = SILHOUETTE_WIDTH_PX): THREE.ShaderMaterial {
  const existing = byWidth.get(widthPx);
  if (existing) return existing;

  const m = new THREE.ShaderMaterial({
    name: 'Silhouette',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uInk: { value: new THREE.Color(OUTLINE_HEX) },
      uWidthPx: { value: widthPx },
      // The SHARED resolution object: `setLineResolution()` writes it once and the hull, the
      // outlines and the InkPaper grain all follow.
      uResolution: inkUniforms.uResolution,
    },
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    fog: false,
  });
  made.add(m);
  byWidth.set(widthPx, m);
  return m;
}

/**
 * BUILD-PLAN §4's `silhouetteFor`. Inverted hull, `BackSide`, `renderOrder -1`.
 *
 * The hull SHARES the source mesh's geometry — no copy, no second skeleton upload — and, for
 * a `SkinnedMesh`, is bound to the same skeleton so it follows the same pose. §9.3's triangle
 * budget counts the hull, which is why sharing matters: a cloned geometry would double the
 * figure's 3 500 triangles on the CPU as well as the GPU.
 */
export const silhouetteFor: SilhouetteFor = (mesh: THREE.Mesh | THREE.SkinnedMesh, widthPx?: number) => {
  const material = silhouetteMaterial(widthPx ?? SILHOUETTE_WIDTH_PX);

  let hull: THREE.Mesh;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
    const src = mesh as THREE.SkinnedMesh;
    const skinned = new THREE.SkinnedMesh(src.geometry, material);
    skinned.bind(src.skeleton, src.bindMatrix);
    hull = skinned;
  } else {
    hull = new THREE.Mesh(mesh.geometry, material);
  }

  hull.name = `${mesh.name || 'mesh'}.silhouette`;
  hull.renderOrder = SILHOUETTE_RENDER_ORDER;
  // DESIGN §1.6: figures cast shadows but do not receive them. The hull must not cast — it
  // would throw a shadow 1.5 px fatter than the figure, visible as a halo on the tape.
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.matrixAutoUpdate = mesh.matrixAutoUpdate;
  hull.position.copy(mesh.position);
  hull.quaternion.copy(mesh.quaternion);
  hull.scale.copy(mesh.scale);
  hull.frustumCulled = mesh.frustumCulled;
  return hull;
};

/** HMR and `stage.dispose()`. The shared geometry belongs to the figure, so it is not touched. */
export function disposeSilhouetteMaterials(): void {
  for (const m of made) m.dispose();
  made.clear();
  byWidth.clear();
}
