/**
 * src/stage/materials/EdgeLines.ts — the ink outlines. Owner `mat`.
 *
 * DESIGN §1.7's "Outlines" block, which is the whole spec:
 *   - threshold **35° on props** and **65° on figures** — a hex crease is 60°, so at 65° the
 *     figure's wireframe scribble at 36–81 px does not draw;
 *   - **1.1 px on props**, 1.2 px on figures, 1.5 px on the plumb line, 0.9 px on spike slips;
 *   - colour `outline` `#16112B`, butt caps, `renderOrder` 1;
 *   - **one merged `LineSegments2` per kit** (≤ 24 line draws in total);
 *   - horizon objects have no outlines.
 *
 * WIDTH IS IN DEVICE PIXELS. `setLineResolution(w, h, dpr)` writes `w * dpr, h * dpr`, and the
 * forked `LineSegments2.onBeforeRender` writes the drawing-buffer size for the same reason —
 * so 1.1 measures 1.1 PNG pixels at `--dpr 1` and at `--dpr 2`. Upstream three resolves the
 * width against the CSS viewport, which is what makes a 1.1 px outline 2.2 px at DPR 2 and is
 * the mistake BUILD-PLAN §5's `mat` accept (5) is written to catch. See
 * `lines/LineMaterial.ts`'s attribution header.
 *
 * MERGED IN ROOT SPACE. `edgeLinesFor(objects)` bakes each object's edges through its own
 * `matrixWorld` relative to the FIRST object's parent, and returns ONE `LineSegments2`. That
 * is what makes "one merged `LineSegments2` per kit" a single draw call: a per-mesh outline
 * would put the printer alone at 4 extra draws against §9.3's budget of 6 for all merged
 * outlines in the frame.
 */
import * as THREE from 'three';
import type { EdgeLinesFor, EdgeLinesOpts, SetLineResolution } from '../types';
import { grainFrame, inkUniforms } from './InkPaperMaterial';
import { LineMaterial } from './lines/LineMaterial';
import { LineSegments2 } from './lines/LineSegments2';
import { LineSegmentsGeometry } from './lines/LineSegmentsGeometry';

/** DESIGN §1.8: `outline` `#16112B`, L* 6.7. */
export const OUTLINE_HEX = '#16112B';

/** DESIGN §1.7's two `EdgesGeometry` thresholds. */
export const THRESHOLD_PROP_DEG = 35;
export const THRESHOLD_FIGURE_DEG = 65;

/** DESIGN §1.7's four widths, in DEVICE px. */
export const WIDTH = {
  prop: 1.1,
  figure: 1.2,
  plumb: 1.5,
  slip: 0.9,
} as const;

/** DESIGN §1.7: outlines sit on top of the surfaces they bound. */
export const OUTLINE_RENDER_ORDER = 1;

/**
 * The CAP on how far an outline is brought toward the lens, in half-widths of depth — which is
 * the SQUEEZE (1 / |N·V|) of the face it bounds that it still clears at full width (ERRATA
 * 2026-12-03 23:39 (a): "outlines render SOLID at every artboard and DPR"; mat4).
 *
 * WHY A LINE MOVES AT ALL. An outline's quad is flat to the lens: every pixel across its width
 * has the depth of the edge's centre line. The face it bounds is not flat to the lens, so on the
 * side where that face comes toward the camera the quad is BEHIND the face and loses the depth
 * test — by (half a width on screen) x (the face's squeeze) of depth. `polygonOffset` cannot
 * help: its slope term reads the quad's own slope, which is zero. What is left is the far half
 * of the line, and of `WIDTH.prop`'s 1.1 device px that is a 0.55 px sliver, which the
 * rasteriser covers on some pixel centres and not on others: M1's desk-top back edge, the mug's
 * rim and the tape's edge drew as DASHES at 390 x 844 (fig3's art pass), and the same edges as
 * thin broken lines on the desktop keys.
 *
 * EACH SIDE OF THE LINE COMES ONTO ITS OWN FACE, AND NO FURTHER (mat4 polish 2). `edgeLinesFor`
 * keeps the two face normals of every edge it emits (`LineSegmentsGeometry.setFaces`), and the
 * `facePull` variant of the line material moves each quad vertex along its own view ray — so it
 * keeps its place on screen — until it lies on the plane of the face ON ITS SIDE of the edge, if
 * that face looks at the lens and comes toward it there. A side whose face falls away, turns its
 * back, or is not there (the outside of a silhouette) does not move. The move is capped at this
 * constant: 8 is a face seen at 7.2 degrees, 2.2 cm at M1's desk (3.3 m) and 7 cm at K0's
 * printer (100 m). A segment with NO faces is moved as a whole by `flatPullFor(width)`: see there.
 *
 * WHAT IT REPLACED. mat4's first build pulled EVERY outline by the whole cap, whatever it
 * bounded. That is larger than the thinnest props: the desk's 8 mm legal pad is sunk 3 mm into
 * the desk top and drew its buried bottom edge as a second, dashed near edge, and the headphone
 * cup drew a far-side edge as a tick in its face (M1, 390 x 844; the verifier's must-fix 1). No
 * uniform pull can do both jobs — M1's desk top needs 4 to 5 half-widths to draw solid and the
 * pad showed through above about 1. The pad's buried edge now moves 0.25 half-widths (the tangent
 * of the lens's 14 degree pitch against its upright side face) and stays under the desk top.
 *
 * TRIED AND WITHDRAWN: `polygonOffset(0.25, 0.25)` on every FILL (InkPaper, ground, hull) with
 * no pull, so each face steps back by a quarter pixel of its own depth slope. It drew M1's lines
 * as solid as a pull does, but two fills of different slope then shift against each other where
 * they meet, and at a prop's base the ground UNDER the prop — lit, because back faces cast —
 * shows through the face in front of it as a pale dashed seam. The stipple inks that seam, and
 * the lab's settled accept (4a) reads it as stipple outside its band: `stippleBand().withinPct`
 * 100 % -> 91.39 % (205 of 2381 px, to 3.4 m). So it is out.
 */
export const DEPTH_PULL = 8;

/**
 * The pull of a segment that carries NO faces — every outline a kit builds by hand (gate, board,
 * stamp, plumb, candles, spike, finish tapes, old roads, the printer's spiral and scribe), and the
 * figures' CPU-skinned lines — in half-widths of depth, moving the whole quad along its view rays.
 *
 * KIT LINES KEEP THE WHOLE CAP, as mat4's first build gave every outline. Without it the K7 tape
 * band's edges and the M0 / M4 tape edges draw thin and broken again (mat4 polish 3, the same
 * build with flatPull forced to 0 as the control, 1440 x 900 and 390 x 844 at dpr 2: K7 gains 404
 * px of ink where the control has none within 2 px, all along the tape band's edges at y 1320,
 * and 146 px fuller on lines it has; M0 8 and 808; M4 24 and 459; M1 0 and 0; no frame loses a
 * pixel of ink). None of those lines bounds a prop thinner than the cap, which is what drew the
 * pad's double edge.
 *
 * THE FIGURES' LINES ARE NOT MOVED (0), as before mat4. Their creases bound small rounded parts:
 * under the whole cap the headphone cup's far rim drew as a dark tick across its yellow face (M1,
 * 390 x 844; the verifier's must-fix 1), and they never drew broken without a pull. `WIDTH.figure`
 * is only ever passed by `figure/` (buildPaper's edges and score lines).
 */
export function flatPullFor(widthPx: number): number {
  return widthPx === WIDTH.figure ? 0 : DEPTH_PULL;
}

const _m = new THREE.Matrix4();
const _i = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _n3 = new THREE.Matrix3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _tri = new THREE.Triangle();

/**
 * The edges of a geometry WITH the faces they bound: three's `EdgesGeometry` walk (r187, same
 * 1e-4 vertex hash, same threshold test, same order of emission), which has both face normals in
 * hand when it emits an edge and throws them away.
 *
 * `positions` is `xyz xyz` per edge, as `EdgesGeometry` gives it. `faces` is `nA.xyz nB.xyz` per
 * edge in `LineSegmentsGeometry.setFaces`'s convention: A is the triangle that walks the edge
 * start -> end, so its interior lies toward `nA x e`; B is its neighbour across the edge, zero on
 * a boundary edge. Everything is in the geometry's own frame.
 */
export function edgesWithFaces(geometry: THREE.BufferGeometry, thresholdDeg: number): { positions: number[]; faces: number[] } {
  const positions: number[] = [];
  const faces: number[] = [];
  const precision = 1e4;
  const thresholdDot = Math.cos(THREE.MathUtils.DEG2RAD * thresholdDeg);
  const indexAttr = geometry.getIndex();
  const positionAttr = geometry.getAttribute('position');
  if (!positionAttr) return { positions, faces };
  const indexCount = indexAttr ? indexAttr.count : positionAttr.count;

  const idx = [0, 0, 0];
  const verts = [_a, _b, _c];
  const hashes = ['', '', ''];
  type Half = { index0: number; index1: number; normal: THREE.Vector3 };
  const edgeData = new Map<string, Half | null>();
  const normal = new THREE.Vector3();

  for (let i = 0; i + 2 < indexCount; i += 3) {
    for (let j = 0; j < 3; j += 1) {
      idx[j] = indexAttr ? indexAttr.getX(i + j) : i + j;
      verts[j].fromBufferAttribute(positionAttr, idx[j]);
      hashes[j] = `${Math.round(verts[j].x * precision)},${Math.round(verts[j].y * precision)},${Math.round(verts[j].z * precision)}`;
    }
    _tri.set(_a, _b, _c).getNormal(normal);
    // Degenerate triangles are skipped, as upstream.
    if (hashes[0] === hashes[1] || hashes[1] === hashes[2] || hashes[2] === hashes[0]) continue;

    for (let j = 0; j < 3; j += 1) {
      const jNext = (j + 1) % 3;
      const v0 = verts[j];
      const v1 = verts[jNext];
      const hash = `${hashes[j]}_${hashes[jNext]}`;
      const reverseHash = `${hashes[jNext]}_${hashes[j]}`;
      const sibling = edgeData.get(reverseHash);
      if (sibling) {
        if (normal.dot(sibling.normal) <= thresholdDot) {
          positions.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z);
          // This triangle walks v0 -> v1 (face A); the sibling walked it the other way (face B).
          faces.push(normal.x, normal.y, normal.z, sibling.normal.x, sibling.normal.y, sibling.normal.z);
        }
        edgeData.set(reverseHash, null);
      } else if (!edgeData.has(hash)) {
        edgeData.set(hash, { index0: idx[j], index1: idx[jNext], normal: normal.clone() });
      }
    }
  }

  // Unmatched edges: a sheet's rim. One face, walked index0 -> index1.
  for (const edge of edgeData.values()) {
    if (!edge) continue;
    _v.fromBufferAttribute(positionAttr, edge.index0);
    _w.fromBufferAttribute(positionAttr, edge.index1);
    positions.push(_v.x, _v.y, _v.z, _w.x, _w.y, _w.z);
    faces.push(edge.normal.x, edge.normal.y, edge.normal.z, 0, 0, 0);
  }
  return { positions, faces };
}

/** Every `LineMaterial` this module made, so `setLineResolution` can reach all of them. */
const materials = new Set<LineMaterial>();

/**
 * BUILD-PLAN §4's `setLineResolution`.
 *
 * `w` and `h` are CSS px and `dpr` the device pixel ratio, exactly as `World.resize` receives
 * them; the product is the drawing-buffer size, which is the frame `LineMaterial.linewidth`
 * is measured in. It also writes `inkUniforms.uResolution`, which is the one shared
 * resolution the InkPaper shader reads — the two must never disagree.
 */
export const setLineResolution: SetLineResolution = (w, h, dpr) => {
  inkUniforms.uResolution.value.set(w * dpr, h * dpr);
  // The grain's lens term reads the CSS height (InkPaperMaterial.ts, `grainFrame`).
  grainFrame.uCssHeight.value = h;
  for (const m of materials) m.resolution.set(w * dpr, h * dpr);
};

/**
 * One `LineMaterial` at a given width. Cached by width, so the four widths of DESIGN §1.7 are
 * four materials in the whole application rather than one per prop.
 */
const byWidth = new Map<string, LineMaterial>();

export function outlineMaterial(
  widthPx: number, color: THREE.ColorRepresentation = OUTLINE_HEX, dash?: [number, number], facePull = false,
): LineMaterial {
  const key = `${widthPx}|${new THREE.Color(color).getHexString()}|${dash ? dash.join(',') : ''}|${facePull ? 'f' : ''}`;
  let m = byWidth.get(key);
  if (m) return m;

  m = new LineMaterial({
    color,
    linewidth: widthPx,
    // Opaque ink, depth-tested: the outline is drawn after the surface and must not bleed
    // through the printer it bounds.
    transparent: false,
    depthTest: true,
    depthWrite: true,
    /**
     * COPLANAR OUTLINES NEED THE OFFSET. `LineSegments2` draws its segments as instanced
     * screen-space quads whose depth is interpolated from the segment's own endpoints — and
     * an outline's endpoints lie exactly ON the surface it bounds, so half the quad's pixels
     * lose the depth test by an epsilon. Measured on the caller's card, whose edge is in the
     * plane of the card: 0.94 device px of ink where `WIDTH.figure` asks for 1.2, a 22 %
     * loss. One depth unit toward the lens is far less than the shallowest surface the stage
     * draws and restores the full width.
     */
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  if (dash) {
    m.dashed = true;
    m.dashSize = dash[0];
    m.gapSize = dash[1];
  }
  m.resolution.copy(inkUniforms.uResolution.value);
  // `facePull` is for a geometry that carries its faces (`edgeLinesFor`'s, or a kit's own after
  // `setFaces`): each side of the line comes onto its own face, capped at DEPTH_PULL. Without
  // it the line is not moved, whatever the cap says.
  m.facePull = facePull;
  m.depthPull = DEPTH_PULL;
  m.flatPull = flatPullFor(widthPx);
  materials.add(m);
  byWidth.set(key, m);
  return m;
}

/**
 * BUILD-PLAN §4's `edgeLinesFor`. Merged `LineSegments2`, baked in root space.
 *
 * Defaults are DESIGN §1.7's prop row: threshold 35°, width 1.1 device px, colour `#16112B`.
 * A figure owner passes `{ thresholdDeg: 65, widthPx: 1.2 }`; the plumb line passes 1.5 and
 * the spike slips 0.9.
 *
 * `objects` is traversed, so passing a prop's root picks up every mesh under it. Meshes
 * marked `userData.noOutline` are skipped, which is how a horizon object or a decal quad opts
 * out without its kit owner having to split the traversal.
 */
export const edgeLinesFor: EdgeLinesFor = (objects: THREE.Object3D[], o?: EdgeLinesOpts) => {
  const thresholdDeg = o?.thresholdDeg ?? THRESHOLD_PROP_DEG;
  const widthPx = o?.widthPx ?? WIDTH.prop;
  const color = o?.color ?? OUTLINE_HEX;

  // Root space: the frame the merged result is placed in. The first object's parent, or the
  // first object itself when it has none, so `edgeLinesFor([printer.root])` returns lines in
  // the printer's own frame and the caller can add them as a sibling.
  const first = objects[0];
  const root = first?.parent ?? first ?? null;
  if (root) root.updateWorldMatrix(true, false);
  _m.copy(root ? root.matrixWorld : new THREE.Matrix4()).invert();

  const positions: number[] = [];
  const faces: number[] = [];

  for (const obj of objects) {
    obj.updateWorldMatrix(true, true);
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!(mesh as { isMesh?: boolean }).isMesh) return;
      if (child.userData.noOutline === true) return;
      if (!mesh.geometry) return;

      const edges = edgesWithFaces(mesh.geometry, thresholdDeg);
      const count = edges.positions.length / 6;
      // Bake: mesh-local -> world -> root. One matrix per mesh, applied on the CPU once, so
      // the merged result needs no per-mesh transform at draw time.
      const toRoot = _m.clone().multiply(mesh.matrixWorld);
      // An InstancedMesh bakes every instance (ERRATA 2026-12-04 04:37): N boxes in one draw
      // get their N outlines in the kit's one merged line draw. Baked at call time, like every
      // other edge here — a kit that moves its instances rewrites its own line positions.
      const inst = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
      const copies = inst ? inst.count : 1;
      for (let k = 0; k < copies; k += 1) {
        const each = inst ? toRoot.clone().multiply(_i.fromArray(inst.instanceMatrix.array, k * 16)) : toRoot;
        _n3.getNormalMatrix(each);
        // A mirroring bake turns the winding over, and with it which side `nA x e` points to:
        // the edge is emitted end-first so the convention holds in the root frame.
        const mirrored = each.determinant() < 0;
        for (let s = 0; s < count; s += 1) {
          _v.fromArray(edges.positions, s * 6).applyMatrix4(each);
          _w.fromArray(edges.positions, s * 6 + 3).applyMatrix4(each);
          if (mirrored) positions.push(_w.x, _w.y, _w.z, _v.x, _v.y, _v.z);
          else positions.push(_v.x, _v.y, _v.z, _w.x, _w.y, _w.z);
          for (let f = 0; f < 2; f += 1) {
            _v.fromArray(edges.faces, s * 6 + f * 3);
            if (_v.lengthSq() > 0) _v.applyMatrix3(_n3).normalize();
            faces.push(_v.x, _v.y, _v.z);
          }
        }
      }
    });
  }

  const geometry = new LineSegmentsGeometry();
  // An empty `setPositions` leaves three with a zero-count instanced attribute, which draws
  // nothing and logs nothing — better than a NaN bounding sphere from no attribute at all.
  geometry.setPositions(positions);
  geometry.setFaces(faces);

  const lines = new LineSegments2(geometry, outlineMaterial(widthPx, color, o?.dash, true));
  lines.name = `edgeLines(${thresholdDeg}deg, ${widthPx}px)`;
  lines.renderOrder = OUTLINE_RENDER_ORDER;
  lines.castShadow = false;
  lines.receiveShadow = false;
  lines.frustumCulled = positions.length > 0;
  lines.userData.segments = positions.length / 6;
  return lines;
};

/** The number of segments a merged outline carries. For `?stats` and a kit owner's budget. */
export function outlineSegments(lines: THREE.Object3D): number {
  return typeof lines.userData.segments === 'number' ? lines.userData.segments : 0;
}

/** HMR and `stage.dispose()`: drop the four cached materials. */
export function disposeOutlineMaterials(): void {
  for (const m of materials) m.dispose();
  materials.clear();
  byWidth.clear();
}
