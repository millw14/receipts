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
 * TWO DRAWS: ONE INSTANCED FILL AND ONE MERGED LINE (kitB4, ERRATA 2026-12-04 04:37).
 *
 * §9.3 item 3 budgets "candles 1 instanced (40)". The first build needed four instanced meshes,
 * one per (colour × dither) pair, because `uLit`, `uShade` and `uDither` were per-MATERIAL
 * uniforms. `mat4` added per-instance ink to InkPaper (`instanced: true` + `setInstanceInk`):
 * three's `instanceColor` multiplies a white `uLit`, and a vec4 `instanceInk` carries each
 * instance's explicit shade and its ordered-dither level, with the 2 × 2 device-px Bayer cell at
 * DPR ≤ 1.25 built in. So all 80 boxes — a body and a wick per candle, green and red, opaque and
 * 0.35 ghosts — are ONE `InstancedMesh` over ONE unit-box geometry: 960 triangles, one draw.
 *
 * The 12 body edges and the dashed drop line of every candle are ONE `LineSegments2`. The drop
 * line's 0.3 / 0.3 dash used to be the line material's own (`dashed`), which is a second
 * material and a second draw; it is now cut into the geometry — each dash its own segment,
 * written from the candle's low down toward the tape as the line draws — so the dash pattern is
 * the same and the outline and the drops share one material and one draw. The 0.35 ghosts'
 * per-segment dither (below) rides along unchanged.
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
 * threshold, in phase with it, so the fill and its edge break up together. At DPR ≤ 1.25 the
 * Bayer cell is 2 × 2 device px, on the lines (`DITHER_CELL_GLSL`) AND on the fills (mat4's
 * INSTANCE_INK applies the same cell at the same 1.25): a 1 px lattice at DPR 1 reads as a grey
 * cross-hatch and loses the red/green, a 2 px one keeps it.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { EASE, STAGGER } from '../../design/tokens';
import { BITE, GRAIN, grainFrame, setInstanceInk } from '../materials/InkPaperMaterial';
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
/** DESIGN §1.3: the drop line's dash, 0.3 on / 0.3 off, now cut into the geometry. */
export const DROP_DASH: readonly [number, number] = [0.3, 0.3];
/** The chart casts no shadow (kitB4 polish 1): see the note at `fills.castShadow`. */
export const CANDLES_CAST_SHADOW = false;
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
 * A copy of `EdgeLines`' outline material that reads a per-SEGMENT dither (`instanceDither`)
 * and discards with the fill's own Bayer threshold. A clone, not the cached material itself:
 * every other prop shares `outlineMaterial(WIDTH.prop)`, and its program must not change.
 * `resolution` needs no registry — the forked `LineSegments2.onBeforeRender` writes the
 * drawing-buffer size into it on every draw — and `uCssHeight` is re-pointed at the shared
 * `grainFrame` object, which `setLineResolution` keeps current.
 */
function ditheredLineMaterial(): LineMaterial {
  const mat = outlineMaterial(WIDTH.prop, OUTLINE_HEX).clone() as LineMaterial;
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
  mat.name = 'candles.linesDither';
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
  /** `draws` counts this prop's own visible draw objects: the instanced fill and the lines. */
  state(): {
    T: number; outcomeInk: number; popped: number; draws: number; triangles: number;
    instances: number; lineSegments: number;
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
    /** This candle's drop-dash capacity and its first segment in the merged line buffer. */
    dashes: number; seg0: number;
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
      dashes: 0,
      seg0: 0,
    });
  }

  // ---- ONE instanced mesh: a body and a wick per candle, all 40 candles ----------------
  const unit = new THREE.BoxGeometry(1, 1, 1);
  unit.translate(0, 0.5, 0);      // origin at the box's BOTTOM, so growth is a y scale

  // `lit` is WHITE: three's instanceColor multiplies it, so each instance's lit IS its ink. The
  // `shade` given here only switches the shade law off (§1.8's "0.00 (explicit shade)" row);
  // each instance's own shade comes from `instanceInk` (mat4, INSTANCE_INK).
  const fillMat = m.make({
    lit: '#ffffff',
    shade: GREEN.shade,
    bite: BITE.explicit,
    grain: GRAIN.clean,             // §1.7: 0.25 "on the printer body and candles"
    instanced: true,
    outcome: { standIn: STAND_IN, uOutcomeInk },
  });
  const fills = new THREE.InstancedMesh(unit, fillMat, Math.max(rows.length * 2, 1));
  fills.name = 'candles.fills';
  fills.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // NO CAST SHADOW (kitB4 polish 1; ERRATA 2026-12-04 01:18 (d), "the violet chart-shaped
  // shadow", routed to kitB and mat). The candles hang 3–14 m over the tape on their drop lines,
  // so their shadow is never a contact shadow: it is a second, displaced copy of the chart in
  // violet ink, laid 20–40 m off the road by the T 40–44 sun — the "sprayed violet worm" that
  // was the largest violet mass of the crane and aerial frames (Wave 2 art item 33). At K4 it was
  // a faint line under the band (head's 9570); at M4 none of it lay on a candle. See
  // `CANDLES_CAST_SHADOW`.
  fills.castShadow = CANDLES_CAST_SHADOW;
  fills.receiveShadow = true;
  fills.count = rows.length * 2;
  fills.visible = rows.length > 0;
  fills.frustumCulled = false;
  root.add(fills);
  rows.forEach((r, n) => {
    const ink = r.green ? GREEN : RED;
    const dither = r.post ? POST_DITHER : 1;
    setInstanceInk(fills, n * 2, { lit: ink.lit, shade: ink.shade, dither });
    setInstanceInk(fills, n * 2 + 1, { lit: ink.lit, shade: ink.shade, dither });
  });

  // ---- the body outlines AND the dashed drop lines: one merged line object --------------
  const EDGE_PAIRS: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const DASH_PERIOD = DROP_DASH[0] + DROP_DASH[1];
  // Segment layout: all 40 × 12 body edges first, then each candle's drop dashes. A candle's
  // dash capacity is fixed by its own low, so the buffer never grows.
  let segs = rows.length * EDGE_PAIRS.length;
  for (const r of rows) {
    r.dashes = Math.max(1, Math.ceil((r.lowY - TAPE_Y) / DASH_PERIOD));
    r.seg0 = segs;
    segs += r.dashes;
  }
  /** Per segment: 1 on candles 0–31, `POST_DITHER` on the post-exit ghosts 32–39. */
  const ditherData = new Float32Array(segs);
  rows.forEach((r, n) => {
    const d = r.post ? POST_DITHER : 1;
    ditherData.fill(d, n * EDGE_PAIRS.length, (n + 1) * EDGE_PAIRS.length);
    ditherData.fill(d, r.seg0, r.seg0 + r.dashes);
  });
  const linePos = new Float32Array(segs * 6);
  const lineGeo = new LineSegmentsGeometry();
  lineGeo.setPositions(linePos);
  lineGeo.setAttribute('instanceDither', new THREE.InstancedBufferAttribute(ditherData, 1));
  const lineMat = ditheredLineMaterial();
  const outlines = new LineSegments2(lineGeo, lineMat);
  outlines.name = 'candles.lines';
  outlines.renderOrder = 1;
  outlines.frustumCulled = false;
  root.add(outlines);
  const lineBuf = (lineGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;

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

  /** Write one segment, `k`, into the merged line buffer. */
  function seg(lv: Float32Array, k: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const o = k * 6;
    lv[o] = x0; lv[o + 1] = y0; lv[o + 2] = z0;
    lv[o + 3] = x1; lv[o + 4] = y1; lv[o + 5] = z1;
  }

  function apply(T: number): void {
    poseT = T;
    popped = 0;
    const lv = lineBuf.array as Float32Array;
    _q.identity();

    rows.forEach((r, n) => {
      const g = popOf(r, T);
      r.pop = g;

      if (g <= 0) {
        // NOT YET POPPED: draw nothing. Both boxes shrink to a point and every edge and every
        // dash become zero-length segments, all parked under the ground, so neither a face
        // nor a butt cap survives the depth test.
        _p.set(0, PARK_Y, r.z);
        _s.set(1e-5, 1e-5, 1e-5);
        _mat4.compose(_p, _q, _s);
        fills.setMatrixAt(n * 2, _mat4);
        fills.setMatrixAt(n * 2 + 1, _mat4);
        for (let e = 0; e < EDGE_PAIRS.length; e += 1) {
          seg(lv, n * EDGE_PAIRS.length + e, 0, PARK_Y, r.z, 0, PARK_Y, r.z);
        }
        for (let k = 0; k < r.dashes; k += 1) seg(lv, r.seg0 + k, 0, PARK_Y, r.z, 0, PARK_Y, r.z);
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
      fills.setMatrixAt(n * 2, _mat4.compose(_p, _q, _s));
      _p.set(0, r.lowY, r.z);
      _s.set(WICK_W, Math.max(wickHi - r.lowY, 1e-4), WICK_W);
      fills.setMatrixAt(n * 2 + 1, _mat4.compose(_p, _q, _s));

      // The body's 12 edges.
      const h = BODY_W / 2;
      const c: Array<[number, number, number]> = [
        [-h, bodyLo, r.z - h], [h, bodyLo, r.z - h], [h, bodyLo, r.z + h], [-h, bodyLo, r.z + h],
        [-h, bodyHi, r.z - h], [h, bodyHi, r.z - h], [h, bodyHi, r.z + h], [-h, bodyHi, r.z + h],
      ];
      EDGE_PAIRS.forEach(([a, b], e) => {
        seg(lv, n * EDGE_PAIRS.length + e, c[a][0], c[a][1], c[a][2], c[b][0], c[b][1], c[b][2]);
      });

      // The drop line: from the low down to the tape, drawn over 0.2 path-s once the pop has
      // started, and cut into DROP_DASH dashes from the low down — the dash the line material
      // used to draw, so dash k spans [low − k·0.6, low − k·0.6 − 0.3], clipped to the line's
      // current end. A dash past the end is parked.
      const t0 = POP_T0 + POP_STAGGER * r.i;
      const d = THREE.MathUtils.clamp((T - t0) / DROP_DUR, 0, 1);
      const end = r.lowY + (TAPE_Y - r.lowY) * d;
      for (let k = 0; k < r.dashes; k += 1) {
        const top = r.lowY - k * DASH_PERIOD;
        if (d <= 0 || top <= end) {
          seg(lv, r.seg0 + k, 0, PARK_Y, r.z, 0, PARK_Y, r.z);
          continue;
        }
        const bot = Math.max(top - DROP_DASH[0], end);
        seg(lv, r.seg0 + k, 0, top, r.z, 0, bot, r.z);
      }
    });

    fills.instanceMatrix.needsUpdate = true;
    lineBuf.needsUpdate = true;
    lineGeo.computeBoundingSphere();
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
        draws: (fills.visible ? 1 : 0) + 1,
        triangles: rows.length * 2 * 12,
        instances: fills.count,
        lineSegments: segs,
      };
    },
    dispose() {
      unit.dispose();
      fills.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      root.clear();
    },
  };

  apply(0);
  return prop;
}) satisfies CreateCandles;
