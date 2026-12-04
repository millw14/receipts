/**
 * src/stage/figure/body.ts — ONE skinned body and ONE hull per figure. Owner `fig`.
 * ERRATA 2026-12-04 04:37: "fig merges per-part meshes and outlines per figure (32 + 35 calls
 * now; target 2 skinned + 2 hulls + merged outlines + 2 score lines)".
 *
 * WHAT WAS DRAWN BEFORE. `buildPaper.ts` builds a figure as PARTS: five chain `SkinnedMesh`es
 * with one material group per palette slot, two thumbs, and the rigid accessories (hair, cups,
 * band, pen … visor, nose, garters, pencil), each with its own inverted hull. That is one draw
 * per (part, slot) plus one per hull: 32 main-pass calls for the Caller and 35 for the Auditor.
 *
 * WHAT IS DRAWN NOW. The parts are still built — they are the AUTHORING layer, and every
 * measurement in `figure.test.ts` and `/dev/figure` reads them by name — but they are moved to
 * `PARTS_LAYER`, which no camera renders, and their triangles are baked into one non-indexed
 * `SkinnedMesh`, `<id>.body`:
 *
 *   - a chain's vertices are already in bind space with two bone influences, and are copied;
 *   - a rigid accessory's are carried into bind space by its own bind-pose `matrixWorld`
 *     (whatever chain of sockets and `headCentre` carries it) and weighted 1.0 to the nearest
 *     bone above it — the same rule the 65° edge pass has used since Wave 1;
 *   - the INK each (part, slot) was drawn with — `uLit`, `uShade`, `uHasShade`, `uBite`,
 *     `uGrainK`, read off the very material the part holds — is written per vertex (`aLit`,
 *     `aShade`, `aInk`), so one material draws every slot.
 *
 * THE MATERIAL is `mat`'s InkPaper program with those five uniforms turned into varyings and
 * nothing else touched: `INKPAPER_VERT` / `INKPAPER_FRAG` are patched the way `mat` itself
 * derives `INKPAPER_VERT_DECAL` (string replacement on named anchors), every other uniform is
 * the template material's own, and the six shared ones (`uSunDir`, `uResolution`, the two
 * textures, `uStipple`, `uCssHeight`) are `inkUniforms`' holders, so the body follows the sun and
 * the resize exactly as a `Mats` material does. It is a SECOND InkPaper program (+1 in
 * `renderer.info.programs`), and it is built here rather than by `Mats` because `types.ts`'s
 * `InkPaperParams` has no per-vertex field — filed as a request to `mat`, not smoothed over. If an
 * anchor is ever missing (`mat` rewrote a line), `vertexInkShaders()` returns null and
 * `createFigure` goes on drawing the parts, so a shader edit can cost draw calls but never a
 * frame; `figure.test.ts` asserts the anchors so the regression is caught in vitest.
 *
 * THE HULL is `silhouetteFor` on a second geometry that SHARES the body's attribute buffers and
 * draws only the leading range — the parts are ordered solid first, thin last, because a hull
 * displaced 1.5 px lands in front of a 4 mm brim's own faces (the 1b-b art pass). One hull, one
 * skeleton, no vertex of its own.
 */
import * as THREE from 'three';
import { grainFrame, inkUniforms } from '../materials/InkPaperMaterial';
import { INKPAPER_FRAG, INKPAPER_VERT, SHADOW_SLOPE_TEXELS } from '../materials/inkpaper.glsl';
import type { BoneName } from '../types';
import type { Rig } from './rig';

/** The layer the authoring parts sit on. No camera in the project enables it. */
export const PARTS_LAYER = 31;

/** The five per-material uniforms the body carries per vertex instead. */
export const VERTEX_INK_UNIFORMS = ['uLit', 'uShade', 'uHasShade', 'uBite', 'uGrainK'] as const;

/** One part's run of vertices in the body (non-indexed: three per triangle). */
export interface BodyPart {
  /** The part mesh's own name, e.g. `caller.hair`. */
  name: string;
  /** Thin accessories carry no hull; they sit after every solid part. */
  thin: boolean;
  start: number;
  count: number;
}

export interface MergedBody {
  geometry: THREE.BufferGeometry;
  /** Shares `geometry`'s buffers; its draw range is the solid parts only. */
  hullGeometry: THREE.BufferGeometry;
  parts: BodyPart[];
  triangles: number;
  hullTriangles: number;
}

const FRAG_UNIFORMS: ReadonlyArray<readonly [string, string]> = [
  ['uniform vec3  uLit;', 'varying vec3 vInkLit;\n#define uLit vInkLit'],
  ['uniform vec3  uShade;', 'varying vec3 vInkShade;\n#define uShade vInkShade'],
  ['uniform float uHasShade;', 'varying vec3 vInkK;\n#define uHasShade vInkK.y'],
  ['uniform float uBite;', '#define uBite vInkK.x'],
  ['uniform float uGrainK;', '#define uGrainK vInkK.z'],
];
const VERT_DECL = 'varying float vViewDepth;';
const VERT_MAIN = '  #include <beginnormal_vertex>';

let shaders: { vert: string; frag: string } | null | undefined;

/**
 * `mat`'s InkPaper program with the five ink uniforms read from vertex attributes. Null when
 * any anchor is missing or ambiguous — the caller then draws the parts instead.
 */
export function vertexInkShaders(vert = INKPAPER_VERT, frag = INKPAPER_FRAG): { vert: string; frag: string } | null {
  const own = vert === INKPAPER_VERT && frag === INKPAPER_FRAG;
  if (own && shaders !== undefined) return shaders;
  const once = (s: string, a: string) => s.split(a).length === 2;
  let f: string | null = frag;
  for (const [a, b] of FRAG_UNIFORMS) {
    // The declaration is replaced through to the end of its line, comment and all.
    const at: number = f.indexOf(a);
    if (at < 0 || !once(f, a)) { f = null; break; }
    const eol = f.indexOf('\n', at);
    f = `${f.slice(0, at)}${b}${f.slice(eol)}`;
  }
  let v: string | null = null;
  if (once(vert, VERT_DECL) && once(vert, VERT_MAIN)) {
    v = vert
      .replace(VERT_DECL, `${VERT_DECL}\nattribute vec3 aLit;\nattribute vec3 aShade;\nattribute vec3 aInk;\n`
        + 'varying vec3 vInkLit;\nvarying vec3 vInkShade;\nvarying vec3 vInkK;')
      .replace(VERT_MAIN, `  vInkLit = aLit;\n  vInkShade = aShade;\n  vInkK = aInk;\n${VERT_MAIN}`);
  }
  const out = f && v ? { vert: v, frag: f } : null;
  if (own) shaders = out;
  return out;
}

/**
 * The body's material: `template`'s InkPaper material (any slot's — every figure slot agrees on
 * the uniforms that are NOT baked, and `mergeBody` checks that) on the per-vertex program.
 */
export function vertexInkMaterial(template: THREE.ShaderMaterial): THREE.ShaderMaterial | null {
  const src = vertexInkShaders();
  if (!src) return null;
  const uniforms = THREE.UniformsUtils.clone(template.uniforms);
  for (const k of VERTEX_INK_UNIFORMS) delete uniforms[k];
  // The shared holders, re-linked: a clone would freeze the sun and the resolution at today's.
  uniforms.uSunDir = inkUniforms.uSunDir;
  uniforms.uResolution = inkUniforms.uResolution;
  uniforms.uGrainTex = inkUniforms.uGrainTex;
  uniforms.uWorleyTex = inkUniforms.uWorleyTex;
  uniforms.uStipple = inkUniforms.uStipple;
  uniforms.uCssHeight = grainFrame.uCssHeight;
  const material = new THREE.ShaderMaterial({
    name: 'InkPaperVertexInk',
    vertexShader: src.vert,
    fragmentShader: src.frag,
    uniforms,
    defines: { ...template.defines },
    lights: true,
    transparent: false,
    fog: false,
    side: template.side,
  });
  // `createInkPaperMaterial`'s own per-draw rule: the slope bias belongs to shadow CASTERS.
  const slope = uniforms.uSlopeTexels;
  if (slope) {
    material.onBeforeRender = (_r, _s, _c, _g, object) => {
      const want = object.castShadow ? SHADOW_SLOPE_TEXELS : 0;
      if (slope.value !== want) { slope.value = want; material.uniformsNeedUpdate = true; }
    };
  }
  return material;
}

/** The uniforms a part's material shares with every other part — everything not baked. */
function unbakedKey(m: THREE.ShaderMaterial): string {
  const skip = new Set<string>([...VERTEX_INK_UNIFORMS, 'uSlopeTexels']);
  const out: string[] = [];
  for (const k of Object.keys(m.uniforms).sort()) {
    if (skip.has(k) || !k.startsWith('u')) continue;
    const v = m.uniforms[k].value as unknown;
    if (typeof v === 'number') out.push(`${k}=${v}`);
  }
  return `${out.join(',')}|${JSON.stringify(m.defines ?? {})}|${m.side}`;
}

/**
 * Bake `parts` into one non-indexed skinned geometry. The rig MUST be in its bind pose (it is,
 * inside `createFigure`: no rest has been applied yet), because a rigid part's `matrixWorld` is
 * read as its bind-space transform.
 */
export function mergeBody(
  rig: Rig,
  parts: ReadonlyArray<{ mesh: THREE.Mesh; thin: boolean }>,
): MergedBody {
  const boneOf = new Map<THREE.Object3D, BoneName>(
    (Object.keys(rig.bones) as BoneName[]).map((b) => [rig.bones[b], b]),
  );
  const pos: number[] = [];
  const nrm: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const lit: number[] = [];
  const shade: number[] = [];
  const ink: number[] = [];
  const out: BodyPart[] = [];
  let hullVerts = 0;
  let key: string | null = null;

  rig.root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(rig.root.matrixWorld).invert();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const bind = new THREE.Matrix4();
  const nm = new THREE.Matrix3();

  const ordered = [...parts.filter((x) => !x.thin), ...parts.filter((x) => x.thin)];
  for (const { mesh, thin } of ordered) {
    const g = mesh.geometry;
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const idx = g.getIndex();
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh === true;
    const SI = skinned ? g.getAttribute('skinIndex') : null;
    const SW = skinned ? g.getAttribute('skinWeight') : null;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.ShaderMaterial[];
    const total = idx ? idx.count : P.count;
    // three reads a geometry's groups only under a material ARRAY (a cylinder's three groups
    // under one material are one draw), and so does this.
    const groups = Array.isArray(mesh.material) && g.groups.length > 0
      ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];

    let bi = 0;
    let flip = false;
    if (!skinned) {
      let up: THREE.Object3D | null = mesh.parent;
      while (up && !boneOf.has(up)) up = up.parent;
      bi = rig.boneIndex[up ? boneOf.get(up)! : 'head'];
      mesh.updateWorldMatrix(true, false);
      bind.multiplyMatrices(rootInv, mesh.matrixWorld);
      nm.getNormalMatrix(bind);
      flip = bind.determinant() < 0;          // a mirrored part turns its winding over
    }

    const start = pos.length / 3;
    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0];
      const u = mat.uniforms;
      const k = unbakedKey(mat);
      if (key === null) key = k;
      else if (key !== k) {
        throw new Error(`figure body: '${mesh.name}' disagrees with the other parts on an un-baked uniform`);
      }
      const L = u.uLit.value as THREE.Color;
      const S = u.uShade.value as THREE.Color;
      const K = [u.uBite.value as number, u.uHasShade.value as number, u.uGrainK.value as number];
      for (let t = grp.start; t < grp.start + grp.count; t += 3) {
        const tri = [t, t + 1, t + 2];
        if (flip) tri.reverse();
        for (const j of tri) {
          const i = idx ? idx.getX(j) : j;
          p.fromBufferAttribute(P, i);
          n.fromBufferAttribute(N, i);
          if (skinned) {
            si.push(SI!.getX(i), SI!.getY(i), SI!.getZ(i), SI!.getW(i));
            sw.push(SW!.getX(i), SW!.getY(i), SW!.getZ(i), SW!.getW(i));
          } else {
            p.applyMatrix4(bind);
            n.applyMatrix3(nm).normalize();
            si.push(bi, bi, 0, 0);
            sw.push(1, 0, 0, 0);
          }
          pos.push(p.x, p.y, p.z);
          nrm.push(n.x, n.y, n.z);
          lit.push(L.r, L.g, L.b);
          shade.push(S.r, S.g, S.b);
          ink.push(K[0], K[1], K[2]);
        }
      }
    }
    const count = pos.length / 3 - start;
    out.push({ name: mesh.name, thin, start, count });
    if (!thin) hullVerts = start + count;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geometry.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 3));
  geometry.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 3));
  geometry.setAttribute('aInk', new THREE.Float32BufferAttribute(ink, 3));
  geometry.computeBoundingSphere();

  const hullGeometry = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', 'skinIndex', 'skinWeight'] as const) {
    hullGeometry.setAttribute(a, geometry.getAttribute(a));
  }
  hullGeometry.setDrawRange(0, hullVerts);
  hullGeometry.boundingSphere = geometry.boundingSphere;

  return { geometry, hullGeometry, parts: out, triangles: pos.length / 9, hullTriangles: hullVerts / 3 };
}
