/**
 * src/stage/kit/candles.ts — THE RESULT CHART. Owner `kitB`. DESIGN §1.3, §4.8.
 *
 * ```
 * Count   40, z_i = 34 + 1.1·i (so z 34.0 .. 76.9; candle 31 at z 68.1), x 0
 * Body    1.0 × h × 1.0, from the candle's open to its close
 * Wick    r 0.06, from its low to its high
 * Height  y = 7.0 + 0.9 × (% from entry) — +8 % is y 14.2 and −4 % is y 3.4
 * Drops   dashed drop line (fat line, dash 0.3/0.3) from each low to the tape
 * Pops    from T 28.4 at a 0.0854 path-s stagger (ERRATA 12-03 18:22; §4.8 printed 0.094);
 *         each scales y FROM ITS LOW over 0.25
 *         path-s on `--r-ease-ink` with 6 % overshoot; its drop line draws over 0.2 s
 * Ink     green `#2F7F57` / shade `#174A31`; red `#BE4A35` / shade `#6B2619`; uBite 0.00,
 *         both gated by `uOutcomeInk`, which §4.8 ramps 0 → 1 over T 28.4–29.4
 * Post    candles 32–39 render at 35 % by ORDERED DITHER, not blend
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * FOUR INSTANCED MESHES, NOT ONE, AND THE REASON IS IN `mat`'s SHADER.
 *
 * §9.3 item 3 budgets "candles 1 instanced (40)". `uLit`, `uShade` and `uDither` are all
 * per-MATERIAL uniforms in `InkPaperMaterial` — there is no instanced-colour path and
 * `USE_INSTANCING_COLOR` is not in §1.7's define list — so a green candle and a red one
 * cannot share a draw, and neither can an opaque candle and a 0.35-dithered one. The 40
 * candles therefore need one instanced mesh per (colour × dither) pair: **4 draws, not 1**.
 * Adding the per-instance colour attribute is a change to a file I do not own; see REQUESTS.
 *
 * What that buys back: the WICK costs nothing extra. Each mesh carries TWO instances per
 * candle over ONE unit-box geometry — scale (1.0, bodyH, 1.0) for the body and
 * (0.12, wickH, 0.12) for the wick — so all 80 boxes are 960 triangles inside §1.3's 1.3 k
 * and inside those same 4 draws. The wick is a 0.12 m SQUARE section rather than a cylinder
 * of r 0.06; at K4 (175 m, f 85 mm) 0.12 m subtends 2.3 px at 1440, where a 12-segment
 * cylinder and a square prism are the same two pixels for 40 × 20 extra triangles.
 * ---------------------------------------------------------------------------------------
 * AN UNPOPPED CANDLE DRAWS NOTHING (kitB3, 1b-b-r AD blocker). Before its pop starts
 * (`g === 0`) a candle's two boxes, its 12 outline edges and its drop line all collapse to a
 * point 1 m UNDER the ground, where the depth test hides them. The first build wrote the
 * edges at the body's full 1.0 m half-width whatever the height, so a zero-height box still
 * drew its top square: at T 28.4 all 40 candles traced the future price curve as floating
 * 1 m dashes before a single one had popped.
 *
 * THE POST-EXIT DITHER COVERS THE INK, NOT ONLY THE FILL (kitB3). Candles 32–39 are ghosts at
 * 35 % (§4.8), and a ghost with full-strength outlines and drop lines carries the strongest
 * marks in the chart. The outlines and drop lines therefore carry a PER-SEGMENT dither value
 * (`instanceDither`, 1 or 0.35) into a line shader that applies the fill's own 4 × 4 Bayer
 * threshold, in phase with it, so the fill and its edge break up together. Still one draw
 * each. At DPR ≤ 1.25 the Bayer cell is 2 × 2 device px, on the lines AND on the fills
 * (`DITHER_CELL_GLSL`): a 1 px lattice at DPR 1 reads as a grey cross-hatch and loses the
 * red/green, a 2 px one keeps it.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { EASE, STAGGER } from '@/design/tokens';
import { BITE, GRAIN, grainFrame } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import type { LineMaterial } from '../materials/lines/LineMaterial';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { CANDLE_COUNT, FIRST_TOUCH } from '../story';
import type { CandlesProp, CreateCandles, Mats, StoryValues } from '../types';

/** DESIGN §1.3: `z_i = 34 + 1.1·i`. */
export function candleZ(i: number): number {
  return 34 + 1.1 * i;
}
/** DESIGN §1.3: `y = 7.0 + 0.9 × (% from entry)`. */
export function candleY(pct: number): number {
  return 7.0 + 0.9 * pct;
}
export const BODY_W = 1.0;
/** DESIGN §1.3: wick r 0.06 — carried as the 0.12 m section of the header's note. */
export const WICK_W = 0.12;
/**
 * DESIGN §4.8: pops from T 28.4, 0.25 path-s each, at `STAGGER.candle` — 0.0854 path-s by
 * ERRATA 2026-12-03 18:22, so candle 31 pops T 31.0474 → 31.2974 and lands before the
 * T 31.3 snap it causes. Imported, never retyped: tokens.ts is the one source.
 */
export const POP_T0 = 28.4;
export const POP_STAGGER = STAGGER.candle;
export const POP_DUR = 0.25;
export const POP_OVERSHOOT = 0.06;
/** DESIGN §4.8: "its drop line draws over 0.2 s". */
export const DROP_DUR = 0.2;
/** DESIGN §4.8 / §1.3: post-exit candles render at 35 % through an ordered dither. */
export const POST_DITHER = 0.35;
/** DESIGN §1.3 / §4.8's two outcome inks and their explicit shades. */
export interface OutcomeInk { readonly lit: string; readonly shade: string }
export const GREEN: OutcomeInk = { lit: '#2F7F57', shade: '#174A31' };
export const RED: OutcomeInk = { lit: '#BE4A35', shade: '#6B2619' };
/** DESIGN §1.7's colour rule: the world violet stand-in, `--r-violet` `#443493` (§5.1). */
export const STAND_IN = '#443493';
/** DESIGN §1.3: "lie flat at y 0.02" — the tape top the drop lines run down to. */
const TAPE_Y = 0.02;
/** Where an unpopped candle's geometry is parked: under the ground, behind the depth test. */
export const PARK_Y = -1;
/**
 * At or below this DPR the Bayer cell is 2 × 2 device px (kitB3). 1.25 is the ruling's figure:
 * it keeps DPR 1 and the 1.25 of a 125 % Windows desktop on the coarse cell and every Retina
 * ratio (the stage's 1.42 and 1.8 caps included) on the native one.
 */
export const DITHER_COARSE_DPR = 1.25;

/**
 * The cell size in GLSL, from the two SHARED uniforms every InkPaper material already reads:
 * `uResolution` is the drawing buffer in device px and `uCssHeight` the CSS height, so their
 * ratio is the live DPR (inkpaper.glsl.ts says so beside the declaration). `uCssHeight` is 0
 * in a world that never called `setLineResolution`; the native cell is used then.
 */
const DITHER_CELL_GLSL = /* glsl */ `
float kbDitherCell( vec2 res, float cssH ) {
  float dpr = cssH > 1.0 ? res.y / cssH : 2.0;
  return dpr <= ${DITHER_COARSE_DPR.toFixed(2)} ? 2.0 : 1.0;
}
`;

/**
 * The fill's dither line as `mat` ships it (inkpaper.glsl.ts). The candle materials swap it
 * for the cell-aware form in `onBeforeCompile`; if `mat` ever rewrites the line, the swap
 * finds nothing, `state().fillCellPatched` reads false and the console says so once, rather
 * than the coarse cell silently not happening.
 */
const FILL_DITHER_NEEDLE = 'if (bayer4(gl_FragCoord.xy) > uDither) discard;';
const FILL_DITHER_CELL = 'if (bayer4(floor(gl_FragCoord.xy / kbDitherCell(uResolution, uCssHeight))) > uDither) discard;';
let fillCellPatched: boolean | null = null;

/**
 * ONE function object for all four candle materials, so three's program key
 * (`customProgramCacheKey()` is `onBeforeCompile.toString()`) is the same for all of them and
 * the 40 candles still compile to ONE InkPaper variant. It is inert on the two opaque meshes:
 * mat's own `uDither < 0.999` guard skips the line it rewrites.
 */
function patchFillDither(shader: { fragmentShader: string }): void {
  const src = shader.fragmentShader;
  if (!src.includes(FILL_DITHER_NEEDLE)) {
    if (fillCellPatched !== false && typeof console !== 'undefined') {
      console.warn('[candles] the InkPaper dither line moved; the DPR <= 1.25 2x2 cell is NOT applied to the fills');
    }
    fillCellPatched = false;
    return;
  }
  shader.fragmentShader = src
    .replace('void main() {', `${DITHER_CELL_GLSL}\nvoid main() {`)
    .replace(FILL_DITHER_NEEDLE, FILL_DITHER_CELL);
  fillCellPatched = true;
}

/**
 * A copy of `EdgeLines`' outline material that reads a per-SEGMENT dither (`instanceDither`)
 * and discards with the fill's own Bayer threshold. A clone, not the cached material itself:
 * every other prop shares `outlineMaterial(WIDTH.prop)`, and its program must not change.
 * `resolution` needs no registry — the forked `LineSegments2.onBeforeRender` writes the
 * drawing-buffer size into it on every draw — and `uCssHeight` is re-pointed at the shared
 * `grainFrame` object, which `setLineResolution` keeps current.
 */
function ditheredLineMaterial(dash?: [number, number]): LineMaterial {
  const mat = outlineMaterial(WIDTH.prop, OUTLINE_HEX, dash).clone() as LineMaterial;
  mat.uniforms.uCssHeight = grainFrame.uCssHeight;
  mat.vertexShader = mat.vertexShader.replace(
    'void main() {',
    'attribute float instanceDither;\nvarying float vDither;\nvoid main() {\n  vDither = instanceDither;',
  );
  mat.fragmentShader = mat.fragmentShader.replace(
    'void main() {',
    `uniform vec2 resolution;
uniform float uCssHeight;
varying float vDither;
${DITHER_CELL_GLSL}
// inkpaper.glsl.ts's Bayer, verbatim, so the edge breaks up in phase with the fill.
float kbBayer2( vec2 p ) { return 2.0 * p.x + 3.0 * p.y - 4.0 * p.x * p.y; }
float kbBayer4( vec2 frag ) {
  vec2 q = floor( mod( frag, 4.0 ) );
  vec2 inner = mod( q, 2.0 );
  vec2 block = floor( q * 0.5 );
  return ( 4.0 * kbBayer2( inner ) + kbBayer2( block ) + 0.5 ) / 16.0;
}
void main() {
  if ( vDither < 0.999 ) {
    if ( kbBayer4( floor( gl_FragCoord.xy / kbDitherCell( resolution, uCssHeight ) ) ) > vDither ) discard;
  }`,
  );
  mat.name = dash ? 'candles.dropsDither' : 'candles.outlineDither';
  mat.needsUpdate = true;
  return mat;
}

/** A cubic-bezier ease, by binary search on x. 10 bisections is 1e-3 of t, well under a px. */
function bezier(p: readonly number[], t: number): number {
  const [x1, y1, x2, y2] = p;
  const cx = (u: number) => 3 * u * (1 - u) * (1 - u) * x1 + 3 * u * u * (1 - u) * x2 + u * u * u;
  const cy = (u: number) => 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i += 1) {
    const mid = (lo + hi) / 2;
    if (cx(mid) < t) lo = mid; else hi = mid;
  }
  return cy((lo + hi) / 2);
}

export interface KitBCandlesProp extends CandlesProp {
  /** Per-candle geometry and pop state, for the acceptance read-out. */
  rows(): Array<{
    i: number; z: number; green: boolean; post: boolean;
    lowY: number; highY: number; bodyLo: number; bodyHi: number; pop: number;
  }>;
  /**
   * `fillCellPatched`: null until the first candle program compiles, then whether the fills'
   * DPR ≤ 1.25 2 × 2 cell was applied (false means `mat` moved the dither line).
   */
  state(): {
    T: number; outcomeInk: number; popped: number; draws: number; triangles: number;
    fillCellPatched: boolean | null;
  };
}

/**
 * `satisfies CreateCandles` rather than `: CreateCandles`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createCandles = ((m: Mats, s: StoryValues): KitBCandlesProp => {
  const root = new THREE.Object3D();
  root.name = 'candles';

  const uOutcomeInk = { value: 0 };

  interface Row {
    i: number; z: number; green: boolean; post: boolean;
    lowY: number; highY: number; bodyLo: number; bodyHi: number;
    pop: number;
    /** Which mesh this candle's two instances live in, and at what offset. */
    mesh: 0 | 1 | 2 | 3; slot: number;
  }

  const pct = (price: number) => ((price - s.entry) / s.entry) * 100;
  const rows: Row[] = [];
  for (let i = 0; i < CANDLE_COUNT; i += 1) {
    const c = s.candles[i];
    if (!c) continue;
    const green = c.c >= c.o;
    const post = c.post === true || i > FIRST_TOUCH;
    const lowY = candleY(pct(c.l));
    const highY = candleY(pct(c.h));
    const a = candleY(pct(c.o));
    const b = candleY(pct(c.c));
    rows.push({
      i,
      z: candleZ(i),
      green,
      post,
      lowY,
      highY,
      bodyLo: Math.min(a, b),
      // A doji would be a zero-height box; 2 cm keeps it a visible rule rather than nothing.
      bodyHi: Math.max(Math.max(a, b), Math.min(a, b) + 0.02),
      pop: 0,
      mesh: (green ? 0 : 1) + (post ? 2 : 0) as 0 | 1 | 2 | 3,
      slot: 0,
    });
  }

  // ---- the four instanced meshes --------------------------------------------------------
  const unit = new THREE.BoxGeometry(1, 1, 1);
  unit.translate(0, 0.5, 0);      // origin at the box's BOTTOM, so growth is a y scale

  const specs: Array<{ ink: OutcomeInk; dither: number; name: string }> = [
    { ink: GREEN, dither: 1, name: 'candles.green' },
    { ink: RED, dither: 1, name: 'candles.red' },
    { ink: GREEN, dither: POST_DITHER, name: 'candles.greenPost' },
    { ink: RED, dither: POST_DITHER, name: 'candles.redPost' },
  ];
  const meshes = specs.map((spec, k) => {
    const n = rows.filter((r) => r.mesh === k).length;
    const mat = m.make({
      lit: spec.ink.lit,
      shade: spec.ink.shade,          // explicit: §1.8's "0.00 (explicit shade)" row
      bite: BITE.explicit,
      grain: GRAIN.clean,             // §1.7: 0.25 "on the printer body and candles"
      dither: spec.dither,
      outcome: { standIn: STAND_IN, uOutcomeInk },
    });
    // The 2 × 2 cell at DPR ≤ 1.25 (kitB3). `outcome` materials are never cached by `m.make`,
    // so this reaches the candles' own four materials and nothing else.
    mat.onBeforeCompile = patchFillDither;
    const mesh = new THREE.InstancedMesh(unit, mat, Math.max(n * 2, 1));
    mesh.name = spec.name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = n * 2;
    mesh.visible = n > 0;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  });
  {
    const next = [0, 0, 0, 0];
    for (const r of rows) {
      r.slot = next[r.mesh];
      next[r.mesh] += 1;
    }
  }

  // ---- the body outlines, merged and rewritten in place ---------------------------------
  const EDGE_PAIRS: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  /** Per segment: 1 on candles 0–31, `POST_DITHER` on the post-exit ghosts 32–39. */
  const ditherAttr = (perRow: number) => {
    const a = new Float32Array(rows.length * perRow);
    rows.forEach((r, n) => a.fill(r.post ? POST_DITHER : 1, n * perRow, (n + 1) * perRow));
    return new THREE.InstancedBufferAttribute(a, 1);
  };
  const outlinePos = new Float32Array(rows.length * EDGE_PAIRS.length * 6);
  const outlineGeo = new LineSegmentsGeometry();
  outlineGeo.setPositions(outlinePos);
  outlineGeo.setAttribute('instanceDither', ditherAttr(EDGE_PAIRS.length));
  const outlineMat = ditheredLineMaterial();
  const outlines = new LineSegments2(outlineGeo, outlineMat);
  outlines.name = 'candles.outline';
  outlines.renderOrder = 1;
  outlines.frustumCulled = false;
  root.add(outlines);
  const outlineBuf = (outlineGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;

  // ---- the dashed drop lines ------------------------------------------------------------
  const dropPos = new Float32Array(rows.length * 6);
  const dropGeo = new LineSegmentsGeometry();
  dropGeo.setPositions(dropPos);
  dropGeo.setAttribute('instanceDither', ditherAttr(1));
  const dropMat = ditheredLineMaterial([0.3, 0.3]);
  const drops = new LineSegments2(dropGeo, dropMat);
  drops.name = 'candles.drops';
  drops.renderOrder = 1;
  drops.frustumCulled = false;
  root.add(drops);
  const dropBuf = (dropGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
  // `dashed` needs the per-segment distances; `edgeLinesFor` never computes them, which is
  // why this line object is built here rather than through it.
  drops.computeLineDistances();

  // ---- anchors ---------------------------------------------------------------------------
  const anchorAt = (name: string, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `candles.${name}`;
    o.position.set(at[0], at[1], at[2]);
    root.add(o);
    return o;
  };
  const at = (i: number) => rows.find((r) => r.i === i);
  const c0 = anchorAt('c0', [0, at(0)?.highY ?? candleY(0), candleZ(0)]);
  const c20 = anchorAt('c20', [0, at(20)?.highY ?? candleY(0), candleZ(20)]);
  /** DESIGN §4.8: candle 31's high is forced to +8.04 %, and this is the marginalia's ring. */
  const c31top = anchorAt('c31top', [0, candleY(pct(s.h31)), candleZ(FIRST_TOUCH)]);
  const c39 = anchorAt('c39', [0, at(39)?.highY ?? candleY(0), candleZ(39)]);

  // ---- the pop ---------------------------------------------------------------------------
  const _mat4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  let poseT = -1;
  let popped = 0;

  function popOf(r: Row, T: number): number {
    const t0 = POP_T0 + POP_STAGGER * r.i;
    const u = THREE.MathUtils.clamp((T - t0) / POP_DUR, 0, 1);
    // §4.8: `--r-ease-ink` with 6 % overshoot. The overshoot is a half-sine added over the
    // eased ramp, so it peaks mid-growth and is exactly 0 at both ends — a scale that landed
    // 6 % high and stayed there would leave every candle the wrong height for ever.
    const e = bezier(EASE.ink, u);
    return e + POP_OVERSHOOT * Math.sin(Math.PI * u);
  }

  function apply(T: number): void {
    poseT = T;
    popped = 0;
    const ov = outlineBuf.array as Float32Array;
    const dv = dropBuf.array as Float32Array;
    _q.identity();

    rows.forEach((r, n) => {
      const g = popOf(r, T);
      r.pop = g;
      const mesh = meshes[r.mesh];

      if (g <= 0) {
        // NOT YET POPPED: draw nothing. Both boxes shrink to a point and every edge and the
        // drop line become zero-length segments, all parked under the ground, so neither a
        // face nor a butt cap survives the depth test.
        _p.set(0, PARK_Y, r.z);
        _s.set(1e-5, 1e-5, 1e-5);
        _mat4.compose(_p, _q, _s);
        mesh.setMatrixAt(r.slot * 2, _mat4);
        mesh.setMatrixAt(r.slot * 2 + 1, _mat4);
        for (let e = 0; e < EDGE_PAIRS.length; e += 1) {
          const o = (n * EDGE_PAIRS.length + e) * 6;
          ov[o] = 0; ov[o + 1] = PARK_Y; ov[o + 2] = r.z;
          ov[o + 3] = 0; ov[o + 4] = PARK_Y; ov[o + 5] = r.z;
        }
        const o = n * 6;
        dv[o] = 0; dv[o + 1] = PARK_Y; dv[o + 2] = r.z;
        dv[o + 3] = 0; dv[o + 4] = PARK_Y; dv[o + 5] = r.z;
        return;
      }
      popped += 1;

      // Growth is anchored at the candle's LOW (§4.8), so the whole candle rises out of the
      // bottom of its own range rather than out of the chart floor.
      const grow = (y: number) => r.lowY + (y - r.lowY) * g;
      const bodyLo = grow(r.bodyLo);
      const bodyHi = grow(r.bodyHi);
      const wickHi = grow(r.highY);

      _p.set(0, bodyLo, r.z);
      _s.set(BODY_W, Math.max(bodyHi - bodyLo, 1e-4), BODY_W);
      mesh.setMatrixAt(r.slot * 2, _mat4.compose(_p, _q, _s));
      _p.set(0, r.lowY, r.z);
      _s.set(WICK_W, Math.max(wickHi - r.lowY, 1e-4), WICK_W);
      mesh.setMatrixAt(r.slot * 2 + 1, _mat4.compose(_p, _q, _s));

      // The body's 12 edges.
      const h = BODY_W / 2;
      const c: Array<[number, number, number]> = [
        [-h, bodyLo, r.z - h], [h, bodyLo, r.z - h], [h, bodyLo, r.z + h], [-h, bodyLo, r.z + h],
        [-h, bodyHi, r.z - h], [h, bodyHi, r.z - h], [h, bodyHi, r.z + h], [-h, bodyHi, r.z + h],
      ];
      EDGE_PAIRS.forEach(([a, b], e) => {
        const o = (n * EDGE_PAIRS.length + e) * 6;
        ov[o] = c[a][0]; ov[o + 1] = c[a][1]; ov[o + 2] = c[a][2];
        ov[o + 3] = c[b][0]; ov[o + 4] = c[b][1]; ov[o + 5] = c[b][2];
      });

      // The drop line: from the low down to the tape, drawn over 0.2 path-s once the pop
      // has started.
      const t0 = POP_T0 + POP_STAGGER * r.i;
      const d = THREE.MathUtils.clamp((T - t0) / DROP_DUR, 0, 1);
      const o = n * 6;
      dv[o] = 0; dv[o + 1] = r.lowY; dv[o + 2] = r.z;
      dv[o + 3] = 0; dv[o + 4] = r.lowY + (TAPE_Y - r.lowY) * d; dv[o + 5] = r.z;
    });

    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    outlineBuf.needsUpdate = true;
    dropBuf.needsUpdate = true;
    outlineGeo.computeBoundingSphere();
    dropGeo.computeBoundingSphere();
    drops.computeLineDistances();
  }

  const prop: KitBCandlesProp = {
    root,
    anchors: { c0, c20, c31top, c39 },
    outlines,
    setPopped(T: number) {
      if (T === poseT) return;
      apply(T);
    },
    setOutcomeInk(k: number) {
      uOutcomeInk.value = THREE.MathUtils.clamp(k, 0, 1);
    },
    rows() {
      return rows.map((r) => ({
        i: r.i, z: r.z, green: r.green, post: r.post,
        lowY: r.lowY, highY: r.highY, bodyLo: r.bodyLo, bodyHi: r.bodyHi, pop: r.pop,
      }));
    },
    state() {
      return {
        T: poseT,
        outcomeInk: uOutcomeInk.value,
        popped,
        draws: meshes.filter((x) => x.visible).length + 2,
        triangles: rows.length * 2 * 12,
        fillCellPatched,
      };
    },
    dispose() {
      unit.dispose();
      for (const mesh of meshes) mesh.dispose();
      outlineGeo.dispose();
      dropGeo.dispose();
      outlineMat.dispose();
      dropMat.dispose();
      root.clear();
    },
  };

  apply(0);
  return prop;
}) satisfies CreateCandles;
