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
 * ONE DRAW: THE FILLS, THE BODY EDGES AND THE DROP LINES ARE ONE `InstancedMesh` (kitB4 polish
 * 2, ERRATA 2026-12-04 04:37's "candles 1 instanced", §9.3 item 3).
 *
 * `mat4` gave InkPaper per-instance ink (`instanced: true` + `setInstanceInk`): three's
 * `instanceColor` multiplies a white `uLit`, and a vec4 `instanceInk` carries each instance's
 * explicit shade and its ordered-dither level. kitB4's first pass used it for the 80 boxes and
 * kept the 12 body edges and the dashed drop lines as a second object, a `LineSegments2`: two
 * draws, and the verifier held the chart to §9.3's one.
 *
 * An outline is now an INSTANCE of the same mesh. `inkLineMaterial` (below) gives the candles'
 * InkPaper material one more vertex path: an instance flagged in `instanceLine` is not a box but
 * a screen-space quad from its matrix's origin to the tip of its y column, `WIDTH.prop` device px
 * wide with square caps and the outline's own depth pull — `LineMaterial`'s vertex stage,
 * ported. Its ink is the outline's on both sides of the terminator (lit = shade = `#16112B`),
 * so the shade law draws it flat. The 0.3 / 0.3 drop dash is a fragment discard on the metres
 * walked from the candle's low; the ghosts' 0.35 dither is the per-instance dither the fills
 * already have, in phase with them. Per candle: body, wick, 12 edges, 1 drop line = 15
 * instances; the 40 candles are 600 instances and ONE draw.
 *
 * WHY NOT THE OUTCOME_INK DEFINE ANY MORE. `OUTCOME_INK` mixes EVERY instance's lit toward the
 * violet stand-in until beat 4, and an outline instance must stay outline ink. So the stand-in
 * mix is done on the CPU, per fill instance, in `setOutcomeInk` — the same linear
 * `mix(standIn, lit, k)` the define computes — as `oldRoads.ts` already does.
 * ---------------------------------------------------------------------------------------
 * AN UNPOPPED CANDLE DRAWS NOTHING (kitB3, 1b-b-r AD blocker). The instances are laid out
 * candle by candle and candles pop in index order, so the popped candles are always a PREFIX:
 * `count` is `popped × 15`, and an unpopped candle is not in the draw at all. Its matrices are
 * still parked 1 m under the ground (and a parked line is a zero-length segment, which the line
 * path throws out of the clip volume), so a stale `count` could not draw one either.
 *
 * THE POST-EXIT DITHER COVERS THE INK, NOT ONLY THE FILL (kitB3). Candles 32–39 are ghosts at
 * 35 % (§4.8), and a ghost with full-strength outlines and drop lines carries the strongest
 * marks in the chart, so the edge and drop instances of a ghost carry its 0.35 too. At DPR ≤ 1.25
 * the Bayer cell is 2 × 2 device px (mat4's INSTANCE_INK applies the cell at the same 1.25 that
 * `DITHER_COARSE_DPR` records): a 1 px lattice at DPR 1 reads as a grey cross-hatch and loses the
 * red/green, a 2 px one keeps it.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { EASE, STAGGER } from '../../design/tokens';
import {
  BITE, GRAIN, INSTANCE_INK_ATTRIBUTE, createInkPaperVariant, inkUniforms, setInstanceInk,
} from '../materials/InkPaperMaterial';
import { DEPTH_PULL, OUTLINE_HEX, WIDTH } from '../materials/EdgeLines';
import { INKPAPER_FRAG, INKPAPER_VERT } from '../materials/inkpaper.glsl';
import { CANDLE_COUNT, FIRST_TOUCH } from '../story';
import type { CandlesProp, CreateCandles, InkPaperParams, Mats, StoryValues } from '../types';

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
/**
 * THE DROP LINES ARE SPENT AT THE CLOSE TOO (kitB6 verifier r1, on the art pass's K7 MAJOR "field
 * of black specks and dashes"; ERRATA 2026-12-04 22:20's "spent props at the close" read for the
 * defect it was written against). The ruling folds candles 32–39, but the dash field the art pass
 * saw at 1440 V 17.0 (x ≈ 1115–1260, y ≈ 120–480; also 1920 V 17.0 and 390 V 14.5–15.65) is the
 * dashed drop lines of candles 0–31, 3–14 m of 0.3 / 0.3 dashes each, seen end-on from K7: hiding
 * the chart drops the dark px there from 5014 to 547, hiding any other part leaves 4770–5810
 * (verifier's measurement). So over the same `setSpent` window, behind 7c's shut cut, every drop
 * line draws back up into its own candle's low: the candles stand, their dashes are gone by the
 * shut frame. `false` restores the ruling's letter (32–39 only), for the orchestrator's re-rule.
 */
export const SPENT_DROPS = true;
/**
 * EVERY CANDLE IS SPENT AT THE CLOSE (ERRATA 2026-12-05 05:15, "candles at the close": "every
 * candle 1–39 and its drop line folds behind the 7c shut window as 32–39 do; no candle reads in
 * K7 or M7"). Folding only the post-exit tail left the 32 standing candles in the closing frame: at
 * 1440 V 16.2–17.0 `candles.fills` instances 60–123 projected into a ~50 × 65 px jagged green and
 * red cluster at the hole's top edge, half under the SOL-PERP chip, and on the mobile artboard (390,
 * 360, 768, 1024 V 15.65) a green 'caterpillar' column stood cut by the hole's right edge beside the
 * spike (art6 POLISH #8). So the whole chart — candles 0–39, bodies, wicks, edges and drop lines —
 * folds back into the lows over the same `setSpent` window and leaves the draw at 1 (`popped` 0,
 * `fills` not visible). The crane (K6, V 13.4) and the aerial (V 14.7 / M6 13.85) come BEFORE the
 * window (T 45.0), so they keep the whole staircase. `false` restores 22:20's tail-only fold.
 */
export const SPENT_ALL = true;
/** Where an unpopped candle's geometry is parked: under the ground, behind the depth test. */
export const PARK_Y = -1;

/**
 * THE CHART LAYS ITSELF ON THE TAPE UNDER THE AERIAL (sceneF r18; the orchestrator's "K6 aerial:
 * 3D candle tops ~3 candles right of their ground ticks; candle 31 must read at its own minute"). The
 * candles stand 3–14 m over the tape on their drop lines and the K6 lens hangs 152 m over z 33,
 * so a top at height y over z lands on the tape's print at z + (z − 33)·y / (152 − y): candle 31's
 * high (z 68.1, ~13 m) 3.3 m (three candles) past its own drop line, its tick and its minute,
 * and the whole row read 1.107 × the tick row's pitch (27.75 vs 25.06 px measured at 1920).
 * As the crane rises overhead (`LAY_T`: pitch −72° → −86°, desktop ladder only — M6 is an
 * oblique that reads the heights) the chart folds down onto the paper: every height y goes to
 * `LAY_FLOOR + (y − TAPE_Y)·LAY_SQUASH` (0.11–0.36 m, its own shape at 1/50), so from overhead each
 * body sits on its own minute (≤ 0.1 m, a tenth of a candle, at candle 39). The candles still
 * fold into their lows at the close (`setSpent`), on the laid chart.
 */
export const LAY_FLOOR = 0.06;
export const LAY_SQUASH = 0.02;
/** The crane's rise overhead (ladder '6', T 37.2 → 43.2; `composedPoseAt` pitch −72° at 41.7, K6 by 42.6). */
export const LAY_T: readonly [number, number] = [41.7, 42.6];
/** A height `y` on the chart, laid by `k` (0 standing, 1 on the tape). */
export function layY(y: number, k: number): number {
  return y + (LAY_FLOOR + (y - TAPE_Y) * LAY_SQUASH - y) * k;
}
/** The lay at T on a ladder that ends the crane at K6 (desktop; never mobile's M6), eased. */
export function layAt(T: number, overhead: boolean): number {
  if (!overhead || !Number.isFinite(T)) return 0;
  const u = THREE.MathUtils.clamp((T - LAY_T[0]) / (LAY_T[1] - LAY_T[0]), 0, 1);
  return u * u * (3 - 2 * u);
}
/**
 * At or below this DPR the Bayer cell is 2 × 2 device px (kitB3). 1.25 is the ruling's figure:
 * it keeps DPR 1 and the 1.25 of a 125 % Windows desktop on the coarse cell and every Retina
 * ratio (the stage's 1.42 and 1.8 caps included) on the native one.
 */
export const DITHER_COARSE_DPR = 1.25;

// ---------------------------------------------------------------------------------------
// INSTANCED INK LINES: an outline as one more instance of the fill's own InstancedMesh.
// Shared with finishTapes.ts, whose end caps ride its ribbons' one draw the same way.
// ---------------------------------------------------------------------------------------

/**
 * The per-instance attribute the line path reads: x ≥ 1 on a LINE instance (0 on a solid), y 1
 * when that line is dashed by the material's `uKbDash`. x is also the line's WIDTH SCALE over the
 * material's `uKbLineWidth` (1 for every line before kitB6): the finish tapes' poles carry the
 * 1.5 px plumb outline (ERRATA 2026-12-04 22:20) inside a draw whose caps are 1.1 px.
 */
export const INSTANCE_LINE_ATTRIBUTE = 'instanceLine';
/** The define the patch keys on, so the variant registry counts it as its own program. */
export const INK_LINES_DEFINE = 'KB_INK_LINES';
/** A shade with r below 0 on an instance means "no explicit shade: use the law" (poles). */
export const LAW_SHADE_SENTINEL = -1;

/**
 * The four strings of inkpaper.glsl.ts the patch anchors on, each of which must occur exactly
 * once in its stage (pinned in candles.test.ts against the shipped shader). If one is missing
 * the patch is skipped and the lines draw as thin boxes — visibly wrong, never a broken program.
 */
export const INK_LINE_NEEDLES = {
  vertMain: 'void main() {',
  vertTail: '#include <shadowmap_vertex>',
  fragMain: 'void main() {',
  fragShade: 'vec3 shade_lin = mix(lawShade, explicitShade, uHasShade);',
} as const;

const INK_LINE_VERT_DECL = /* glsl */ `
#ifdef ${INK_LINES_DEFINE}
  attribute vec2 instanceLine;
  uniform float uKbLineWidth;    // device px
  uniform float uKbLinePull;     // half-widths of depth toward the lens (EdgeLines' DEPTH_PULL)
  uniform vec2 uKbRes;           // the drawing buffer, device px: inkUniforms.uResolution's object
  varying vec2 vKbLine;          // x: dashed, y: metres from the segment's start
  // LineMaterial's near-plane trim: where a segment ends behind the camera plane.
  float kbTrim( const in vec4 s, const in vec4 e ) {
    float a = projectionMatrix[ 2 ][ 2 ];
    float b = projectionMatrix[ 3 ][ 2 ];
    float nearEstimate = ( a > 0.0 ) ? ( - b / ( a + 1.0 ) ) : ( - 0.5 * b / a );
    return ( nearEstimate - s.z ) / ( e.z - s.z );
  }
#endif
`;

/**
 * The line path, after the InkPaper vertex stage has run: a line instance REPLACES
 * `gl_Position` with `LineMaterial`'s quad. The unit box's x sign picks the side and its y (0 or
 * 1) the end; its ±z faces become the quad (one of them front-facing, whichever way the segment
 * runs on screen) and its other four faces collapse to zero area. A zero-length segment — a
 * parked dash, a hidden cap — is sent outside the clip volume.
 */
const INK_LINE_VERT_BODY = /* glsl */ `
#ifdef ${INK_LINES_DEFINE}
  vKbLine = vec2( 0.0 );
#ifdef USE_INSTANCING
  if ( instanceLine.x > 0.5 ) {
    vec4 ls = modelViewMatrix * ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) );
    vec4 le = modelViewMatrix * ( instanceMatrix * vec4( 0.0, 1.0, 0.0, 1.0 ) );
    float len = length( le.xyz - ls.xyz );
    if ( len < 1e-6 ) {
      gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
    } else {
      if ( projectionMatrix[ 2 ][ 3 ] == - 1.0 ) {
        if ( ls.z < 0.0 && le.z >= 0.0 ) le.xyz = mix( ls.xyz, le.xyz, kbTrim( ls, le ) );
        else if ( le.z < 0.0 && ls.z >= 0.0 ) ls.xyz = mix( le.xyz, ls.xyz, kbTrim( le, ls ) );
      }
      vec4 cs = projectionMatrix * ls;
      vec4 ce = projectionMatrix * le;
      float aspect = uKbRes.x / uKbRes.y;
      vec2 dir = ce.xy / ce.w - cs.xy / cs.w;
      dir.x *= aspect;
      dir = dot( dir, dir ) > 1e-14 ? normalize( dir ) : vec2( 1.0, 0.0 );
      vec2 off = vec2( dir.y, - dir.x );
      dir.x /= aspect;
      off.x /= aspect;
      bool atEnd = position.y > 0.5;
      if ( position.x < 0.0 ) off = - off;
      off += atEnd ? dir : - dir;                  // square caps, half a width past each end
      float kbW = uKbLineWidth * max( instanceLine.x, 1.0 );
      off *= kbW / uKbRes.y;
      vec4 clip = atEnd ? ce : cs;
      clip.xy += off * clip.w;
      if ( projectionMatrix[ 2 ][ 3 ] == - 1.0 ) {
        float pull = 1.0 - uKbLinePull * kbW / ( projectionMatrix[ 1 ][ 1 ] * uKbRes.y );
        clip.xy *= pull;
        clip.z = ( clip.z - projectionMatrix[ 3 ][ 2 ] ) * pull + projectionMatrix[ 3 ][ 2 ];
        clip.w *= pull;
      }
      gl_Position = clip;
      vKbLine = vec2( instanceLine.y, atEnd ? len : 0.0 );
    }
  }
#endif
#endif
`;

const INK_LINE_FRAG_DECL = /* glsl */ `
#ifdef ${INK_LINES_DEFINE}
  varying vec2 vKbLine;
  uniform vec2 uKbDash;          // on, off (metres)
#endif
`;

const INK_LINE_FRAG_BODY = /* glsl */ `
#ifdef ${INK_LINES_DEFINE}
  if ( vKbLine.x > 0.5 && mod( vKbLine.y, uKbDash.x + uKbDash.y ) > uKbDash.x ) discard;
#endif
`;

/** The shade line, per instance: an explicit shade unless the instance carries the sentinel. */
const INK_LINE_FRAG_SHADE = /* glsl */ `#ifdef ${INK_LINES_DEFINE}
  vec3 shade_lin = mix(lawShade, explicitShade, uHasShade * step(0.0, explicitShade.r));
#else
  ${INK_LINE_NEEDLES.fragShade}
#endif`;

/** Patch one stage's source, or return null when any needle is not there exactly once. */
export function patchInkLineShaders(vert: string, frag: string): { vert: string; frag: string } | null {
  const once = (src: string, needle: string) => src.split(needle).length === 2;
  const n = INK_LINE_NEEDLES;
  if (!once(vert, n.vertMain) || !once(vert, n.vertTail) || !once(frag, n.fragMain) || !once(frag, n.fragShade)) {
    return null;
  }
  return {
    vert: vert
      .replace(n.vertMain, `${INK_LINE_VERT_DECL}\n${n.vertMain}`)
      .replace(n.vertTail, `${n.vertTail}\n${INK_LINE_VERT_BODY}`),
    frag: frag
      .replace(n.fragMain, `${INK_LINE_FRAG_DECL}\n${n.fragMain}\n${INK_LINE_FRAG_BODY}`)
      .replace(n.fragShade, INK_LINE_FRAG_SHADE),
  };
}

/** Whether the shipped InkPaper source takes the patch (false would mean the lines draw as boxes). */
export const INK_LINES_PATCHABLE = patchInkLineShaders(INKPAPER_VERT, INKPAPER_FRAG) !== null;

/**
 * An InkPaper material whose instanced mesh can carry its own outlines: a fresh VARIANT (never
 * the `Mats` cache, so the patch cannot reach another prop's material), with the `KB_INK_LINES`
 * define so `inkPaperShaderStats()` counts it honestly as its own program, and the line uniforms.
 * `instanced: true` is forced: the line path lives on `InstancedMesh` only.
 */
export function inkLineMaterial(
  p: InkPaperParams,
  o: { widthPx: number; dash?: readonly [number, number] },
): THREE.ShaderMaterial {
  const mat = createInkPaperVariant({ ...p, instanced: true }, {
    defines: { [INK_LINES_DEFINE]: '' },
    uniforms: {
      uKbLineWidth: { value: o.widthPx },
      uKbLinePull: { value: DEPTH_PULL },
      uKbDash: { value: new THREE.Vector2(o.dash?.[0] ?? 1, o.dash?.[1] ?? 0) },
      // The SAME shared object as `uResolution` (setLineResolution writes it), under a name of
      // its own so the vertex stage can never collide with a declaration mat adds later.
      uKbRes: inkUniforms.uResolution,
    },
  });
  mat.onBeforeCompile = (shader) => {
    const patched = patchInkLineShaders(shader.vertexShader, shader.fragmentShader);
    if (!patched) return;
    shader.vertexShader = patched.vert;
    shader.fragmentShader = patched.frag;
  };
  return mat;
}

/** The per-instance line flag, created at the mesh's capacity on first use. */
function lineAttr(mesh: THREE.InstancedMesh): THREE.InstancedBufferAttribute {
  const cap = mesh.instanceMatrix.count;
  let a = mesh.geometry.getAttribute(INSTANCE_LINE_ATTRIBUTE) as THREE.InstancedBufferAttribute | undefined;
  if (!a || a.count !== cap) {
    a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    mesh.geometry.setAttribute(INSTANCE_LINE_ATTRIBUTE, a);
  }
  return a;
}

/** Mark instance `i` a line (dashed or not, `widthScale` × the material's width) or a solid. */
export function setLineFlag(mesh: THREE.InstancedMesh, i: number, line: boolean, dashed = false, widthScale = 1): void {
  const a = lineAttr(mesh);
  a.setXY(i, line ? Math.max(1, widthScale) : 0, line && dashed ? 1 : 0);
  a.needsUpdate = true;
}

const _d = new THREE.Vector3();
const _p0 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
/** The width of a line instance's thin box, metres: only its normals read it (lit = shade). */
const LINE_BOX_T = 0.01;

/**
 * Write line instance `i` as the segment a → b (in the mesh's frame): origin a, y column b − a,
 * and two short perpendicular columns so the box's normals stay finite. A zero-length segment
 * is parked (the vertex path throws it out of the clip volume).
 */
export function setLineAt(
  mesh: THREE.InstancedMesh, i: number,
  ax: number, ay: number, az: number, bx: number, by: number, bz: number,
): void {
  const m = mesh.instanceMatrix.array as Float32Array;
  const o = i * 16;
  _d.set(bx - ax, by - ay, bz - az);
  const l = _d.length();
  if (l < 1e-9) {
    m.fill(0, o, o + 16);
    m[o + 12] = ax; m[o + 13] = ay; m[o + 14] = az; m[o + 15] = 1;
    return;
  }
  _p0.set(0, 1, 0).cross(_d);
  if (_p0.lengthSq() < 1e-12 * l * l) _p0.set(1, 0, 0).cross(_d);
  _p0.normalize();
  _p2.copy(_d).cross(_p0).normalize();
  m[o] = _p0.x * LINE_BOX_T; m[o + 1] = _p0.y * LINE_BOX_T; m[o + 2] = _p0.z * LINE_BOX_T; m[o + 3] = 0;
  m[o + 4] = _d.x; m[o + 5] = _d.y; m[o + 6] = _d.z; m[o + 7] = 0;
  m[o + 8] = _p2.x * LINE_BOX_T; m[o + 9] = _p2.y * LINE_BOX_T; m[o + 10] = _p2.z * LINE_BOX_T; m[o + 11] = 0;
  m[o + 12] = ax; m[o + 13] = ay; m[o + 14] = az; m[o + 15] = 1;
}

/**
 * Give instance `i` NO explicit shade, so the shade law (with the material's `uBite`) shades it:
 * finishTapes' poles share one draw with ribbons whose shades are authored. Call after
 * `setInstanceInk`, which writes the instance's lit.
 */
export function setLawShade(mesh: THREE.InstancedMesh, i: number): void {
  const a = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute | undefined;
  if (!a) return;
  a.setXYZ(i, LAW_SHADE_SENTINEL, 0, 0);
  a.needsUpdate = true;
}

/** The unit box every instance draws: x and z in ±0.5, y 0 → 1 (origin at the BOTTOM). */
export function unitInkBox(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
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
  /** `draws` counts this prop's own draw objects: ONE instanced mesh, fills and lines in it. */
  /**
   * ERRATA 2026-12-04 22:20 (spent props at the close) and 2026-12-05 05:15 (`SPENT_ALL`): every
   * candle, 0–39, folds back down into its own low as k runs 0 → 1, and at 1 none is in `count`
   * and the draw is off; every drop line draws back up into its low on the same fold
   * (`SPENT_DROPS`). The world drives it over the 7c cut's closing window, so the chart is gone by
   * its shut frame.
   */
  setSpent(k: number): void;
  /** `layAt`: 0 standing, 1 laid on the tape (heights by `layY`); the anchors ride it. */
  setLay(k: number): void;
  state(): {
    T: number; outcomeInk: number; spent: number; lay: number; popped: number; draws: number; triangles: number;
    instances: number; lineInstances: number; patched: boolean;
  };
}

/** Instances per candle, in this order: body, wick, the 12 body edges, the drop line. */
export const PER_CANDLE = 15;
const I_BODY = 0;
const I_WICK = 1;
const I_EDGE0 = 2;
const I_DROP = 14;
/** The 12 edges of a box, as pairs of the 8 corners `apply` lists. */
const EDGE_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
];

/**
 * `satisfies CreateCandles` rather than `: CreateCandles`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createCandles = ((m: Mats, s: StoryValues): KitBCandlesProp => {
  // `m` is the contract's material cache; the candles' material is a patched VARIANT and must
  // never be shared through it (see `inkLineMaterial`).
  void m;
  const root = new THREE.Object3D();
  root.name = 'candles';

  let outcomeInk = 0;

  interface Row {
    i: number; z: number; green: boolean; post: boolean;
    lowY: number; highY: number; bodyLo: number; bodyHi: number;
    pop: number;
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
    });
  }

  // ---- ONE instanced mesh: every candle's body, wick, edges and drop line ----------------
  const unit = unitInkBox();      // origin at the box's BOTTOM, so growth is a y scale

  // `lit` is WHITE: three's instanceColor multiplies it, so each instance's lit IS its ink. The
  // `shade` given here only switches the shade law off (§1.8's "0.00 (explicit shade)" row);
  // each instance's own shade comes from `instanceInk` (mat4, INSTANCE_INK).
  const fillMat = inkLineMaterial({
    lit: '#ffffff',
    shade: GREEN.shade,
    bite: BITE.explicit,
    grain: GRAIN.clean,             // §1.7: 0.25 "on the printer body and candles"
  }, { widthPx: WIDTH.prop, dash: DROP_DASH });
  const cap = Math.max(rows.length * PER_CANDLE, 1);
  const fills = new THREE.InstancedMesh(unit, fillMat, cap);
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
  fills.count = 0;
  fills.visible = false;
  fills.frustumCulled = false;
  root.add(fills);

  const standIn = new THREE.Color(STAND_IN);
  const inkLit = rows.map((r) => new THREE.Color((r.green ? GREEN : RED).lit));
  rows.forEach((r, n) => {
    const ink = r.green ? GREEN : RED;
    const dither = r.post ? POST_DITHER : 1;
    const base = n * PER_CANDLE;
    for (let k = 0; k < PER_CANDLE; k += 1) {
      const line = k >= I_EDGE0;
      setInstanceInk(fills, base + k, line
        ? { lit: OUTLINE_HEX, shade: OUTLINE_HEX, dither }
        : { lit: ink.lit, shade: ink.shade, dither });
      setLineFlag(fills, base + k, line, k === I_DROP);
    }
  });

  /**
   * DESIGN §1.7's colour rule on the CPU: green and red are withheld until beat 4, the fills
   * reading the violet stand-in. The same LINEAR `mix(standIn, lit, k)` OUTCOME_INK computes in
   * the shader; the explicit shades are not mixed (they were not under the define either).
   */
  const _c = new THREE.Color();
  function writeOutcome(): void {
    rows.forEach((_r, n) => {
      _c.copy(standIn).lerp(inkLit[n], outcomeInk);
      fills.setColorAt(n * PER_CANDLE + I_BODY, _c);
      fills.setColorAt(n * PER_CANDLE + I_WICK, _c);
    });
    if (fills.instanceColor) fills.instanceColor.needsUpdate = true;
  }
  writeOutcome();

  // ---- anchors ---------------------------------------------------------------------------
  /** Each anchor's standing height, for the lay. */
  const anchorY0 = new Map<THREE.Object3D, number>();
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
  /**
   * Candle 31 is the touch candle and its high is the marginalia's ring: the example's real high
   * (storyFromBars, exampleCall.ts); storyFrom, the seeded generator, forces +8.04 % (DESIGN §4.8).
   */
  const c31top = anchorAt('c31top', [0, candleY(pct(s.h31)), candleZ(FIRST_TOUCH)]);
  const c39 = anchorAt('c39', [0, at(39)?.highY ?? candleY(0), candleZ(39)]);
  for (const o of [c0, c20, c31top, c39]) anchorY0.set(o, o.position.y);

  // ---- the pop ---------------------------------------------------------------------------
  const _mat4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  let poseT = -1;
  let popped = 0;
  let spentK = 0;
  let layK = 0;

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
    _q.identity();
    // ERRATA 2026-12-04 22:20 / 2026-12-05 05:15: the candles fold back into their lows (`setSpent`).
    const fold = 1 - spentK * spentK * (3 - 2 * spentK);

    rows.forEach((r, n) => {
      // By index, not by `post`: the folded rows must stay the TAIL of the layout, or `count`
      // (a prefix) would cut a standing candle instead of a folded one. With `SPENT_ALL` every row
      // folds on the one curve, so at k 1 none is popped and the draw is off.
      const g = SPENT_ALL || r.i > FIRST_TOUCH ? popOf(r, T) * fold : popOf(r, T);
      r.pop = g;
      const base = n * PER_CANDLE;

      if (g <= 0) {
        // NOT YET POPPED: outside `count`, and parked anyway — both boxes shrink to a point
        // 1 m under the ground and every line is a zero-length segment.
        _p.set(0, PARK_Y, r.z);
        _s.set(1e-5, 1e-5, 1e-5);
        _mat4.compose(_p, _q, _s);
        fills.setMatrixAt(base + I_BODY, _mat4);
        fills.setMatrixAt(base + I_WICK, _mat4);
        for (let k = I_EDGE0; k < PER_CANDLE; k += 1) setLineAt(fills, base + k, 0, PARK_Y, r.z, 0, PARK_Y, r.z);
        return;
      }
      popped += 1;

      // Growth is anchored at the candle's LOW (§4.8), so the whole candle rises out of the
      // bottom of its own range rather than out of the chart floor.
      // Laid (`setLay`), the whole column folds onto the tape on the one map, low included.
      const lowY = layY(r.lowY, layK);
      const grow = (y: number) => lowY + (layY(y, layK) - lowY) * g;
      const bodyLo = grow(r.bodyLo);
      const bodyHi = grow(r.bodyHi);
      const wickHi = grow(r.highY);

      _p.set(0, bodyLo, r.z);
      _s.set(BODY_W, Math.max(bodyHi - bodyLo, 1e-4), BODY_W);
      fills.setMatrixAt(base + I_BODY, _mat4.compose(_p, _q, _s));
      _p.set(0, lowY, r.z);
      _s.set(WICK_W, Math.max(wickHi - lowY, 1e-4), WICK_W);
      fills.setMatrixAt(base + I_WICK, _mat4.compose(_p, _q, _s));

      // The body's 12 edges.
      const h = BODY_W / 2;
      const c: Array<[number, number, number]> = [
        [-h, bodyLo, r.z - h], [h, bodyLo, r.z - h], [h, bodyLo, r.z + h], [-h, bodyLo, r.z + h],
        [-h, bodyHi, r.z - h], [h, bodyHi, r.z - h], [h, bodyHi, r.z + h], [-h, bodyHi, r.z + h],
      ];
      EDGE_PAIRS.forEach(([a, b], e) => {
        setLineAt(fills, base + I_EDGE0 + e, c[a][0], c[a][1], c[a][2], c[b][0], c[b][1], c[b][2]);
      });

      // The drop line: from the low down toward the tape, drawn over 0.2 path-s once the pop has
      // started. ONE segment from the low; the shader cuts it into DROP_DASH dashes by the
      // metres walked from the low, so dash k spans [low − k·0.6, low − k·0.6 − 0.3] as before.
      // At the close it draws back up into the low on the spent fold (`SPENT_DROPS`).
      const t0 = POP_T0 + POP_STAGGER * r.i;
      const d = THREE.MathUtils.clamp((T - t0) / DROP_DUR, 0, 1) * (SPENT_DROPS ? fold : 1);
      const end = lowY + (TAPE_Y - lowY) * d;
      setLineAt(fills, base + I_DROP, 0, lowY, r.z, 0, end, r.z);
    });

    // The anchors are points on the chart: they ride the lay with it.
    for (const [o, y0] of anchorY0) o.position.y = layY(y0, layK);

    // Pops run in index order, so the popped candles are a prefix of the layout.
    fills.count = popped * PER_CANDLE;
    fills.visible = popped > 0;
    fills.instanceMatrix.needsUpdate = true;
  }

  const prop: KitBCandlesProp = {
    root,
    anchors: { c0, c20, c31top, c39 },
    // The outlines are instances of `candles.fills` (one draw): there is no separate line object.
    outlines: null,
    setPopped(T: number) {
      if (T === poseT) return;
      apply(T);
    },
    setSpent(k: number) {
      const v = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 0, 0, 1);
      if (v === spentK) return;
      spentK = v;
      apply(poseT);
    },
    setLay(k: number) {
      const v = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 0, 0, 1);
      if (v === layK) return;
      layK = v;
      apply(poseT);
    },
    setOutcomeInk(k: number) {
      const v = THREE.MathUtils.clamp(k, 0, 1);
      if (v === outcomeInk) return;
      outcomeInk = v;
      writeOutcome();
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
        outcomeInk,
        spent: spentK,
        lay: layK,
        popped,
        draws: fills.visible ? 1 : 0,
        triangles: fills.count * 12,
        instances: fills.count,
        lineInstances: popped * (PER_CANDLE - I_EDGE0),
        patched: INK_LINES_PATCHABLE,
      };
    },
    dispose() {
      unit.dispose();
      fills.dispose();
      fillMat.dispose();
      root.clear();
    },
  };

  apply(0);
  return prop;
}) satisfies CreateCandles;
