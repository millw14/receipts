/**
 * src/stage/stub/materials.ts — compiling no-ops for `mat`'s five exports. Owner `core`.
 *
 * The real `InkPaperMaterial` is DESIGN §1.7's two-ink shade law with a Worley bite, grain,
 * stipple, decal and outcome paths. This stub shades Lambert and ignores every param but
 * `lit`, `shade` and `unlit`, so a kit owner can see geometry before `mat` lands.
 */
import * as THREE from 'three';
import type {
  CreateInkPaperMaterial, EdgeLinesFor, InkUniforms, SetLineResolution, SilhouetteFor, Vec3,
} from '../types';

/**
 * DESIGN §1.1: the one ink, #3E2F8F, in LINEAR Rec. 709 — the value the real shader multiplies
 * by. Owner `mat` exports the same three numbers from materials/InkPaperMaterial.ts.
 */
export const WORLD_INK: Vec3 = [0.0482, 0.0284, 0.2747];

/** The shared per-frame uniforms. `mat` writes `uSunDir` and `uResolution` from the world. */
export const inkUniforms: InkUniforms = {
  uSunDir: { value: new THREE.Vector3(0.35, 0.62, 0.70).normalize() },
  uResolution: { value: new THREE.Vector2(1, 1) },
  uGrainTex: { value: null },
  uWorleyTex: { value: null },
  uStipple: { value: 0 },
};

const VERT = /* glsl */ `
  varying vec3 vN;
  void main() {
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform float uUnlit;
  uniform vec3 uSunDir;
  varying vec3 vN;
  void main() {
    // Placeholder. The real law is DESIGN 1.7: a hard terminator at 0.105 smoothstepped over
    // 0.020, lit above and WORLD_INK-mixed shade below, with a Worley-noise bite on the edge.
    float ndl = max(dot(normalize(vN), normalize(uSunDir)), 0.0);
    float k = smoothstep(0.105, 0.125, ndl);
    vec3 c = mix(uShade, uLit, k);
    gl_FragColor = vec4(mix(c, uLit, uUnlit), 1.0);
  }
`;

/**
 * DESIGN §1.7's shade law, in the one place the stub honours it: a colour with no explicit
 * `shade` is mixed 0.62 of the way to `WORLD_INK`. An explicit `shade` bypasses it entirely,
 * exactly as the contract's comment says.
 */
export const STUB_SHADE_MIX = 0.62;

export const createInkPaperMaterial: CreateInkPaperMaterial = (p) => {
  const lit = new THREE.Color(p.lit);
  const shade = p.shade !== undefined
    ? new THREE.Color(p.shade)
    : lit.clone().lerp(new THREE.Color(WORLD_INK[0], WORLD_INK[1], WORLD_INK[2]), STUB_SHADE_MIX);

  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uLit: { value: lit },
      uShade: { value: shade },
      uUnlit: { value: p.unlit ? 1 : 0 },
      uSunDir: inkUniforms.uSunDir,
    },
  });
};

/**
 * The real one merges a `LineSegments2` baked in root space at a 32° crease threshold.
 * The stub returns an EMPTY group: an owner who renders it gets no lines, which is visibly
 * missing, rather than wrong lines that look authored.
 */
export const edgeLinesFor: EdgeLinesFor = (objects, o) => {
  const g = new THREE.Group();
  g.name = `edgeLines.stub(${objects.length}, ${o?.widthPx ?? 'default'})`;
  return g;
};

/** The real one is an inverted hull on `BackSide` at `renderOrder -1`. The stub is empty. */
export const silhouetteFor: SilhouetteFor = (mesh, widthPx) => {
  const m = new THREE.Mesh();
  m.name = `silhouette.stub(${mesh.name || 'mesh'}, ${widthPx ?? 'default'})`;
  m.visible = false;
  m.renderOrder = -1;
  return m;
};

/** `LineMaterial` needs the pixel resolution to hold a constant screen-space width. */
export const setLineResolution: SetLineResolution = (w, h, dpr) => {
  inkUniforms.uResolution.value.set(w * dpr, h * dpr);
};
