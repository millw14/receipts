/**
 * src/stage/kit/gate.ts — THE STAMP GATE. Owner `kitB`. DESIGN §1.3, §4.6, §4.8.
 *
 * ```
 * Legs    0.7 × 15.0 × 0.7 at x ±6.9, z 26
 * Beam    14.8 × 0.9 × 0.9 at y 15.0–15.9
 * Flat    hinged at its base, lying toward +Z; 4 cm die-cut card in `stub`, uBite 0.74,
 *         NO cast shadow, "so the 0.7 m beam does not read as a dark wall across the hero
 *         foreground"
 * Raise   T 13.6–15.4 (beat 2's approach); folds flat again at T 27.0–27.6 behind feed
 *         cut `4c`'s shut window, so no gate pixels appear at K4 or M4
 * Counter P1 split-flap slot counter on the LEFT leg, 2.4 × 1.4 at y 6.0–7.4
 * ```
 *
 * TWO STATES, TWO MESHES, AND THAT IS THE POINT. §1.3 does not ask for the solid gate tinted
 * differently while it lies down — it asks for a different OBJECT: 4 cm of die-cut card, not
 * a 0.7 m beam seen end-on. One mesh with a swapped `uBite` would still be a 0.7 m slab lying
 * across the road at z 26, which at K0 is 26 m from the lens and squarely in the hero hole.
 * So `setRaise(0)` shows the card and nothing else, and any k > 0 shows the solid gate.
 *
 * THE HINGE SIGN. §1.3 says "rotated −90° about X toward +Z". Those two clauses disagree:
 * a right-handed rotation of −90° about +X takes (0, 15, 0) to (0, 0, −15), toward −Z. The
 * DIRECTION is the load-bearing half — the gate must lie down the road, away from the
 * printer, or it folds into the hero frame — so the hinge turns +90° and the sign in the
 * prose is read as a typo. Stated here rather than silently fixed.
 *
 * ---------------------------------------------------------------------------------------
 * TWO DRAWS IN EITHER STATE (kitB4, ERRATA 2026-12-04 04:37: gate ≤ 2). The standing gate's
 * legs, beam, feet tabs and the split-flap plate are ONE mesh — the plate's paper and the
 * gate's are a per-vertex colour on a white `uLit`, and the plate's digits are a decal whose
 * every other face samples a blank texel of the same canvas — plus ONE merged ink line. The
 * flat card is the same pair. They are never shown together.
 *
 * CUT PAPER, NOT A CG FRAME (kitB4, ERRATA 2026-12-04 04:41: "world props get the cards'
 * paper fibre, cut edges and ink treatment"). The DOM cards are drawn in a die-cutter's
 * language: a solid ink hairline where the card is CUT, a dashed rule in `--r-dot` where it is
 * scored, a torn tooth edge where it was pulled off the roll. The gate now speaks it: each leg
 * stands on a glue tab folded out onto the road (solid cut edges, a dashed fold line where it
 * meets the leg), and a dashed score runs down the face of each leg and along the beam, the
 * crease a card strip is folded on. The flat card shows the same score as its fold line at the
 * hinge. Ink lines and score lines are one `LineSegments2` with a colour per segment
 * (`PaperLines`), so the score costs no draw. `PaperLines` and `mergeParts` are exported for
 * the board and the stamp, which use the same language.
 */
import * as THREE from 'three';
import { BITE, GRAIN, createInkPaperMaterial, inkUniforms } from '../materials/InkPaperMaterial';
import { TERMINATOR, TERMINATOR_WIDTH } from '../materials/inkpaper.glsl';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import type { LineMaterial } from '../materials/lines/LineMaterial';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { PRINT_INK, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateGate, GateProp, Mats } from '../types';

/** DESIGN §1.3: legs 0.7 × 15.0 × 0.7 at x ±6.9; beam 14.8 × 0.9 × 0.9 at y 15.0–15.9. */
export const GATE_Z = 26;
export const LEG_X = 6.9;
export const LEG_W = 0.7;
export const LEG_H = 15.0;
export const BEAM_W = 14.8;
export const BEAM_H = 0.9;
export const BEAM_D = 0.9;
/** DESIGN §1.3: "4 cm die-cut card" while flat. */
export const CARD_T = 0.04;
/** DESIGN §1.3: P1 split-flap counter, 2.4 × 1.4 at y 6.0–7.4 on the left leg. */
export const COUNTER_W = 2.4;
export const COUNTER_H = 1.4;
export const COUNTER_Y = 6.7;
/**
 * THE COUNTER PRINTS IN PAPER DOTS (ERRATA 2026-12-04 22:20, "slot counter at K2/K3: prints its
 * digits in paper dots … never a blank violet box"). The plate's face is a `printInk` display
 * window, the board's own face, and the digits are the board's 5 × 7 dot table in paper. The
 * dots are composited AFTER the shade law (`patchCounterDots`): at K2 the plate's +Z face is
 * turned from the sun and the law shades it to world violet, which is what swallowed the old
 * `printInk` digits; a display's dots read on either side of the terminator, the board's do too.
 */
export const COUNTER_WINDOW_W = 2.2;
export const COUNTER_WINDOW_H = 1.2;
/** The counter's canvas: the window at 120 px/m, so a dot is round. */
export const COUNTER_PX_PER_M = 120;
/** The paper the dots print in: the tape's lit paper (§1.8 `tape.lit`). */
export const COUNTER_DOT_HEX = '#F3F0E8';
/**
 * The 5 × 7 dot digits — the board's table (board.ts spreads these into its `FONT`), here so the
 * gate can print them without importing the board (which imports this file).
 */
export const DOT_DIGITS: Readonly<Record<string, readonly string[]>> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#'],
  '5': ['#####', '#....', '#....', '####.', '....#', '....#', '####.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
};
/** The three digits the counter prints for `slot`: its last three, or §5.8's absent dashes. */
export function counterDigits(slot: number): string {
  if (!Number.isFinite(slot) || slot <= 0) return '---';
  return String(Math.floor(slot)).padStart(3, '0').slice(-3);
}
/**
 * How far the flip carries the digits, in dot rows: 9 clears the 7-row glyph out of the window
 * (its top row starts 2.4 rows down), so mid-flip the window is briefly empty, as a turning flap is.
 */
export const COUNTER_FLIP_ROWS = 9;
/**
 * The flip's offset in dot rows at progress k (`drawFlap`): 0 at both ends, +9 (out of the
 * bottom) just before 0.5, −9 (above the window) just after it.
 */
export function counterSlideRows(k: number): number {
  const v = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 1, 0, 1);
  const rows = v < 0.5 ? Math.round(v * 2 * COUNTER_FLIP_ROWS) : -Math.round((1 - v) * 2 * COUNTER_FLIP_ROWS);
  return rows === 0 ? 0 : rows;      // never −0
}
/** The one line of the InkPaper fragment the counter's dots are composited in front of. */
export const COUNTER_DOT_NEEDLE = 'gl_FragColor = vec4(max(color, 0.0), 1.0);';
/** The decal's coverage, composited as paper after the law; `null` if the needle moved. */
export function patchCounterDots(frag: string): string | null {
  const i = frag.indexOf(COUNTER_DOT_NEEDLE);
  if (i < 0 || frag.indexOf(COUNTER_DOT_NEEDLE, i + 1) >= 0) return null;
  return frag
    .replace('void main() {', 'uniform vec3 uCounterDot;\nvoid main() {')
    .replace(COUNTER_DOT_NEEDLE, `color = mix(color, uCounterDot, inkCov);\n  ${COUNTER_DOT_NEEDLE}`);
}
/**
 * THE COUNTER STANDS DOWN WHILE THE BOARD RISES (kitB6 verifier visual note, K3). At K3 the board
 * stands in front of the left leg and covers all but the counter's first digit, which then read
 * as part of the board's own line in the board's own dot face ('9SOL-PERP'). ERRATA 22:20 lets
 * the counter be dropped, never a blank violet box: so over the board's rise its dots fade and its
 * display window turns to the plate's paper (`setCounterFade`: the dots are redrawn at that
 * opacity, so the decal's coverage — the paper dots AND the print ink under them — goes with
 * them), and from K3 on the plate is a blank paper plaque on the leg. The world drives it over
 * the board's rise (T 21.0–22.2).
 */
export function counterFadeAt(T: number): number {
  const p = THREE.MathUtils.clamp((T - 21.0) / (22.2 - 21.0), 0, 1);
  return 1 - p * p * (3 - 2 * p);
}
/** The glue tab each leg stands on: 0.5 m out onto the road, tapering from the leg's 0.7 to 0.42. */
export const TAB_D = 0.5;
export const TAB_TIP = 0.42;
export const TAB_T = 0.02;

/** DESIGN §1.8: `printer` `#D8D3CC` — §1.7's row "printer body, gate, stamp body, board". */
const SOLID_LIT = '#D8D3CC';
/** DESIGN §1.8: `stub` `#E6E1EC`, the die-cut card's albedo. */
const CARD_LIT = '#E6E1EC';

// ---------------------------------------------------------------------------------------
// the die-cutter's language, shared with board.ts and stamp.ts
// ---------------------------------------------------------------------------------------

/**
 * THE SCORE TAKES THE INK THAT READS ON ITS FACE (kitB4 polish, ERRATA 2026-12-04 04:41). The DOM
 * rules a card in a dark-on-light dash; the world's paper props show two values, lit paper
 * (`printer` L* 84.8, `stub` L* 90.2) and the violet shade (L* 28.8–35.8). `--r-dot` #BDB6CB
 * (L* 74.6) is 10 L* under lit `printer` — a hairline at K3, measured — and 46 L* over the shade,
 * where the gate's dashes read clearly at K2. So a score segment carries its FACE NORMAL and the
 * line shader picks its ink per frame with InkPaper's own terminator, `smoothstep(0.105, 0.125,
 * n·l)`: `world.ink` #3E2F8F (L* 26.8, 58 under lit printer paper) on a lit face, `--r-dot` on a
 * shaded one. The sun drifts (T 2.4 → 34.0), so a face that is lit at one key and shaded at
 * another changes ink with it, as its paper does. A cut (`ink`) segment carries no normal and keeps
 * its outline ink.
 */
/** DESIGN §5.1 `--r-dot` `#BDB6CB`: the rule ink of the DOM cards' dashed rules — on a SHADED face. */
export const SCORE_HEX = '#BDB6CB';
/** DESIGN §5.2 `world.ink` `#3E2F8F`: a score on a LIT paper face (the DOM's dark rule on light paper). */
export const SCORE_LIT_HEX = '#3E2F8F';
/** A score's dash in metres, sized for a prop seen from 15–60 m (about 4–10 CSS px a dash). */
export const SCORE_DASH: readonly [number, number] = [0.2, 0.14];

type V3 = readonly [number, number, number];
const NO_FACE: V3 = [0, 0, 0];

let paperLineMat: LineMaterial | null = null;
/**
 * `EdgeLines`' prop outline, with a colour PER SEGMENT (white diffuse × `instanceColorStart/End`),
 * so a prop's cut lines and its score lines are one draw. One shared clone for every kitB prop,
 * so it is one program; `LineSegments2.onBeforeRender` writes its drawing-buffer resolution on
 * every draw, which is what lets a clone skip `setLineResolution`'s registry.
 *
 * A score segment also carries `instanceFaceN`, its face's normal in the line's own frame; the
 * vertex shader turns it by `modelMatrix` (the hinge's raise included) and picks the score ink
 * from the shared `uSunDir` (see `SCORE_LIT_HEX`). A zero normal keeps the segment's own colour.
 */
export function paperLineMaterial(): LineMaterial {
  if (paperLineMat) return paperLineMat;
  const m = outlineMaterial(WIDTH.prop, OUTLINE_HEX).clone() as LineMaterial;
  m.color = '#ffffff';
  m.vertexColors = true;
  m.uniforms.uSunDir = inkUniforms.uSunDir;
  m.uniforms.uScoreLit = { value: new THREE.Color(SCORE_LIT_HEX) };
  m.uniforms.uScoreShade = { value: new THREE.Color(SCORE_HEX) };
  const pick = 'vColor.xyz = ( position.y < 0.5 ) ? instanceColorStart : instanceColorEnd;';
  if (!m.vertexShader.includes(pick)) throw new Error('kitB.paperLines: the line shader no longer writes vColor where expected');
  m.vertexShader = m.vertexShader
    .replace('void main() {', `attribute vec3 instanceFaceN;
uniform vec3 uSunDir;
uniform vec3 uScoreLit;
uniform vec3 uScoreShade;
void main() {`)
    .replace(pick, `${pick}
    if ( dot( instanceFaceN, instanceFaceN ) > 0.25 ) {
      float kbNdl = dot( normalize( mat3( modelMatrix ) * instanceFaceN ), uSunDir );
      vColor.xyz = mix( uScoreShade, uScoreLit, smoothstep( ${TERMINATOR.toFixed(3)}, ${(TERMINATOR + TERMINATOR_WIDTH).toFixed(3)}, kbNdl ) );
    }`);
  // The fade (kit5, ERRATA 2026-12-04 14:55): `uFade` < 1 drops fragments on the SAME 4 × 4
  // ordered threshold InkPaper's `uDither` uses, so a fading card and its cut lines dissolve in
  // one pattern. The shared material keeps 1 (no discard); a prop that fades takes its own
  // `fadingPaperLineMaterial()`, which is this program with a private uniform.
  const main = 'void main() {';
  if (m.fragmentShader.split(main).length !== 2) throw new Error('kitB.paperLines: the line fragment shader no longer has one main()');
  m.uniforms.uFade = { value: 1 };
  m.fragmentShader = m.fragmentShader.replace(main, `uniform float uFade;
float kbBayer2(vec2 p) { return 2.0 * p.x + 3.0 * p.y - 4.0 * p.x * p.y; }
float kbBayer4(vec2 frag) {
  vec2 q = floor(mod(frag, 4.0));
  return (4.0 * kbBayer2(mod(q, 2.0)) + kbBayer2(floor(q * 0.5)) + 0.5) / 16.0;
}
void main() {
  if (uFade < 0.999 && kbBayer4(gl_FragCoord.xy) > uFade) discard;`);
  m.name = 'kitB.paperLines';
  m.needsUpdate = true;
  paperLineMat = m;
  return m;
}

/**
 * `paperLineMaterial()` with its OWN `uFade` (and the shared `uSunDir` re-pointed: a clone deep-
 * copies every uniform, and a private sun would stop the score inks following the light). Same
 * shader source and defines, so three gives it the same program; draws are unchanged.
 */
export function fadingPaperLineMaterial(): LineMaterial {
  const base = paperLineMaterial();
  const m = base.clone() as LineMaterial;
  m.uniforms.uSunDir = inkUniforms.uSunDir;
  m.uniforms.uFade = { value: 1 };
  m.name = 'kitB.paperLines.fading';
  return m;
}

/**
 * A segment list with a colour per segment, built into ONE `LineSegments2`. `ink` segments are
 * cuts (DESIGN §1.7's outline ink); `score` segments are dashed folds and rules whose ink follows
 * the light on their face (`SCORE_LIT_HEX` lit, `SCORE_HEX` shaded).
 */
export class PaperLines {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  /** Per segment: the scored face's normal, or zero for a cut. */
  readonly faceN: number[] = [];
  private readonly ink = new THREE.Color(OUTLINE_HEX);
  private readonly score = new THREE.Color(SCORE_HEX);

  /** One segment. A `score` needs `face`, the normal of the face it is scored on. */
  seg(a: V3, b: V3, kind: 'ink' | 'score' = 'ink', face: V3 = NO_FACE): this {
    const c = kind === 'ink' ? this.ink : this.score;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    this.col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    const f = kind === 'ink' ? NO_FACE : face;
    this.faceN.push(f[0], f[1], f[2]);
    return this;
  }

  /** A closed polyline of cut edges. */
  loop(pts: readonly V3[], kind: 'ink' | 'score' = 'ink'): this {
    for (let i = 0; i < pts.length; i += 1) this.seg(pts[i], pts[(i + 1) % pts.length], kind);
    return this;
  }

  /** The 35° feature edges of `geo`, through `m`, in ink. */
  edges(geo: THREE.BufferGeometry, m?: THREE.Matrix4): this {
    const e = new THREE.EdgesGeometry(geo, THRESHOLD_PROP_DEG);
    const a = e.attributes.position;
    const v = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (let i = 0; i < a.count; i += 2) {
      v.fromBufferAttribute(a, i);
      w.fromBufferAttribute(a, i + 1);
      if (m) { v.applyMatrix4(m); w.applyMatrix4(m); }
      this.seg([v.x, v.y, v.z], [w.x, w.y, w.z]);
    }
    e.dispose();
    return this;
  }

  /**
   * A dashed score from `a` to `b` on the face whose normal is `face`, cut into the geometry
   * (dash `on`, gap `off`, metres) and centred on the run so both ends land on the same partial
   * dash, as a ruled score does.
   */
  dash(a: V3, b: V3, face: V3, on: number = SCORE_DASH[0], off: number = SCORE_DASH[1], kind: 'ink' | 'score' = 'score'): this {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (len <= 1e-6) return this;
    const period = on + off;
    const n = Math.max(1, Math.floor((len + off) / period));
    const used = n * period - off;
    const start = (len - used) / 2;
    const at = (t: number): V3 => {
      const k = t / len;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    };
    for (let i = 0; i < n; i += 1) {
      const t0 = start + i * period;
      this.seg(at(t0), at(Math.min(t0 + on, len)), kind, face);
    }
    return this;
  }

  /** The segment count so far. */
  get count(): number { return this.pos.length / 6; }

  build(name: string, material: LineMaterial = paperLineMaterial()): LineSegments2 {
    const geo = new LineSegmentsGeometry().setPositions(this.pos);
    geo.setColors(this.col);
    geo.setAttribute('instanceFaceN', new THREE.InstancedBufferAttribute(new Float32Array(this.faceN), 3));
    const lines = new LineSegments2(geo, material);
    lines.name = name;
    lines.renderOrder = 1;
    return lines;
  }
}

/** One part of a merged prop mesh: its geometry, where it sits, and its paper. */
export interface Part {
  geo: THREE.BufferGeometry;
  /** Placement in the merged mesh's frame. */
  at?: THREE.Matrix4;
  /** The part's albedo, sRGB; written as the mesh's per-vertex colour (linear). */
  color: THREE.ColorRepresentation;
  /** Keep the part's own uv (a decal face); every other part samples `blankUv`. */
  keepUv?: boolean;
}

/**
 * Merge `parts` into ONE non-indexed geometry with `position`, `normal`, `uv` and `color`, so
 * a prop of several papers is one draw on a material with `vertexColors` and a white `uLit`.
 * A part that does not keep its uv samples `blankUv` at every vertex: a zero uv derivative,
 * mip 0, one transparent texel of the decal canvas, so no print can bleed onto it.
 */
export function mergeParts(parts: readonly Part[], blankUv: readonly [number, number] = [0, 1]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const m = part.at ?? new THREE.Matrix4();
    nm.getNormalMatrix(m);
    c.set(part.color);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const U = g.attributes.uv;
    for (let i = 0; i < P.count; i += 1) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nrm.push(v.x, v.y, v.z);
      if (part.keepUv && U) uv.push(U.getX(i), U.getY(i));
      else uv.push(blankUv[0], blankUv[1]);
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** A matrix that places a part at `(x, y, z)`. */
export function at(x: number, y: number, z: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}

/**
 * A glue tab lying flat on y 0..`t`: its base, `wBase` wide, on z 0 and its tip, `wTip` wide,
 * at z `d`. Built as an extruded trapezoid and laid down, so it has real sides.
 */
export function tabGeometry(wBase: number, wTip: number, d: number, t: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-wBase / 2, 0);
  shape.lineTo(wBase / 2, 0);
  shape.lineTo(wTip / 2, d);
  shape.lineTo(-wTip / 2, d);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.rotateX(Math.PI / 2);      // shape y → world +z, extrusion → world −y
  g.translate(0, t, 0);        // and up onto the ground
  return g;
}

/**
 * A glue tab's lines, placed at `(x, z0)` and pointing along `dir` (±1 in z): the three cut
 * edges in ink on its top face, and its fold, where it meets the leg, as a dashed score.
 */
export function tabLines(L: PaperLines, x: number, z0: number, dir: 1 | -1, wBase: number, wTip: number, d: number, t: number): void {
  const y = t;
  const b0: V3 = [x - wBase / 2, y, z0];
  const b1: V3 = [x + wBase / 2, y, z0];
  const t1: V3 = [x + wTip / 2, y, z0 + dir * d];
  const t0: V3 = [x - wTip / 2, y, z0 + dir * d];
  L.seg(b1, t1).seg(t1, t0).seg(t0, b0);
  L.dash(b0, b1, [0, 1, 0], 0.1, 0.07);
}

export interface KitBGateProp extends GateProp {
  /**
   * The flat card's presence, 0 → 1, as an ordered dither on the card and its cut lines (ERRATA
   * 2026-12-04 14:55: the flat gate fades in over T 13.3 → 13.6 instead of appearing in one frame).
   * Opaque throughout: a discard, never a blend, so no second program. The standing gate ignores it.
   */
  setFade(k: number): void;
  readonly fade: number;
  /** The digits the counter holds (the slot's last three, `---` when absent); no flip. */
  setSlot(slot: number): void;
  /** The counter's presence (`counterFadeAt`): 1 printed, 0 a blank paper plate; no flip. */
  setCounterFade(k: number): void;
  /** What the counter prints, for the acceptance read-out. */
  counter(): { digits: string; k: number; dotsPatched: boolean | null; fade: number };
  /** What `setRaise` last applied, for the acceptance read-out. */
  state(): {
    raise: number; flat: boolean; solidVisible: boolean; cardVisible: boolean; castsShadow: boolean; hingeDeg: number;
    /** Visible draw objects in the current state (kitB4: ≤ 2), and the line segments of each state. */
    draws: number; segments: { solid: number; card: number };
  };
}

/**
 * `satisfies CreateGate` rather than `: CreateGate`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createGate = ((m: Mats): KitBGateProp => {
  const root = new THREE.Object3D();
  root.name = 'gate';
  root.position.set(0, 0, GATE_Z);

  // The hinge: everything below is authored STANDING, in a frame rotated down while flat.
  const hinge = new THREE.Object3D();
  hinge.name = 'gate.hinge';
  root.add(hinge);

  // ---- P1: the split-flap slot counter's canvas ----------------------------------------
  const flap = document.createElement('canvas');
  flap.width = Math.round(COUNTER_WINDOW_W * COUNTER_PX_PER_M);
  flap.height = Math.round(COUNTER_WINDOW_H * COUNTER_PX_PER_M);
  const flapTex = new THREE.CanvasTexture(flap);
  flapTex.name = 'gate.counter';
  flapTex.colorSpace = THREE.SRGBColorSpace;
  flapTex.generateMipmaps = true;
  flapTex.minFilter = THREE.LinearMipmapLinearFilter;
  flapTex.anisotropy = 8;
  const flapFront = { value: 1 };
  /** A texel in the canvas corner that `drawFlap` never inks: every non-plate face reads it. */
  const BLANK_UV: [number, number] = [2.5 / flap.width, 1 - 2.5 / flap.height];

  // ---- the standing gate: ONE mesh -----------------------------------------------------
  // White `uLit` × per-vertex paper (`mergeParts`); a decal material is never cached by
  // `m.make`, so turning `vertexColors` on here reaches this mesh and nothing else.
  const solidMat = m.make({
    lit: '#ffffff',
    bite: BITE.structure,
    grain: GRAIN.clean,
    decal: { map: flapTex, printFront: flapFront, s0: -1, s1: 0 },
  });
  solidMat.vertexColors = true;
  // `m.make` clones the decal map into its uniforms: sample OUR texture so every redraw (the
  // fonts, the data, the flip) reaches the GPU (printBlocks.ts `liveDecal`, inlined: board.ts
  // imports this file, and printBlocks is kitA's).
  {
    const u = solidMat.uniforms.uDecalMap as { value: THREE.Texture | null } | undefined;
    if (u && u.value !== flapTex) { const copy = u.value; u.value = flapTex; if (copy && copy !== flapTex) copy.dispose(); }
  }
  solidMat.uniforms.uCounterDot = { value: new THREE.Color(COUNTER_DOT_HEX) };
  let dotsPatched: boolean | null = null;
  solidMat.onBeforeCompile = (shader) => {
    const next = patchCounterDots(shader.fragmentShader);
    dotsPatched = next !== null;
    if (next !== null) shader.fragmentShader = next;
  };
  solidMat.customProgramCacheKey = () => 'rcpt-gate-counter-dots';

  const legGeo = new THREE.BoxGeometry(LEG_W, LEG_H, LEG_W);
  const beamGeo = new THREE.BoxGeometry(BEAM_W, BEAM_H, BEAM_D);
  const plateGeo = new THREE.BoxGeometry(COUNTER_W, COUNTER_H, 0.08);
  // The display window on the plate's +Z face: `printInk`, the only part that keeps its uv, so
  // the dots print in it and nowhere else.
  const windowGeo = new THREE.PlaneGeometry(COUNTER_WINDOW_W, COUNTER_WINDOW_H);
  const tabGeo = tabGeometry(LEG_W, TAB_TIP, TAB_D, TAB_T);
  const plateAt: [number, number, number] = [-LEG_X, COUNTER_Y, LEG_W / 2 + 0.04];
  const solidGeo = mergeParts([
    { geo: legGeo, at: at(-LEG_X, LEG_H / 2, 0), color: SOLID_LIT },
    { geo: legGeo, at: at(LEG_X, LEG_H / 2, 0), color: SOLID_LIT },
    { geo: beamGeo, at: at(0, LEG_H + BEAM_H / 2, 0), color: SOLID_LIT },
    { geo: tabGeo, at: at(-LEG_X, 0, LEG_W / 2), color: SOLID_LIT },
    { geo: tabGeo, at: at(LEG_X, 0, LEG_W / 2), color: SOLID_LIT },
    { geo: plateGeo, at: at(...plateAt), color: CARD_LIT },
    { geo: windowGeo, at: at(plateAt[0], plateAt[1], plateAt[2] + 0.04 + 0.004), color: PRINT_INK, keepUv: true },
  ], BLANK_UV);
  // The window is the merge's last part (a non-indexed quad, 6 vertices): `setCounterFade` turns
  // its paper from `printInk` to the plate's.
  const WINDOW_VERTS = 6;
  const window0 = solidGeo.attributes.position.count - WINDOW_VERTS;
  const windowInk = new THREE.Color(PRINT_INK);
  const windowBlank = new THREE.Color(CARD_LIT);
  const windowNow = new THREE.Color();
  const solid = new THREE.Mesh(solidGeo, solidMat);
  solid.name = 'gate.solid';
  solid.receiveShadow = true;
  hinge.add(solid);

  // Its lines: the cut edges of legs, beam and plate in ink; the tabs; the scores.
  const SL = new PaperLines();
  SL.edges(legGeo, at(-LEG_X, LEG_H / 2, 0));
  SL.edges(legGeo, at(LEG_X, LEG_H / 2, 0));
  SL.edges(beamGeo, at(0, LEG_H + BEAM_H / 2, 0));
  SL.edges(plateGeo, at(...plateAt));
  for (const x of [-LEG_X, LEG_X]) tabLines(SL, x, LEG_W / 2, 1, LEG_W, TAB_TIP, TAB_D, TAB_T);
  {
    // A score down the middle of each leg's front and back face, stopping a dash short of the
    // beam and of the foot, and broken around the counter plate on the left leg.
    const zf = LEG_W / 2;
    const plate0 = COUNTER_Y - COUNTER_H / 2 - 0.12;
    const plate1 = COUNTER_Y + COUNTER_H / 2 + 0.12;
    for (const x of [-LEG_X, LEG_X]) {
      for (const z of [zf, -zf]) {
        if (x < 0 && z > 0) {
          SL.dash([x, 0.3, z], [x, plate0, z], [0, 0, Math.sign(z)]);
          SL.dash([x, plate1, z], [x, LEG_H - 0.3, z], [0, 0, Math.sign(z)]);
        } else {
          SL.dash([x, 0.3, z], [x, LEG_H - 0.3, z], [0, 0, Math.sign(z)]);
        }
      }
    }
    // And along the middle of the beam's front and back face, between the legs.
    const yb = LEG_H + BEAM_H / 2;
    for (const z of [BEAM_D / 2, -BEAM_D / 2]) SL.dash([-LEG_X + 0.6, yb, z], [LEG_X - 0.6, yb, z], [0, 0, Math.sign(z)]);
  }
  const solidLines = SL.build('gate.outline.solid');
  hinge.add(solidLines);

  // ---- the flat card: ONE mesh, its own lines ------------------------------------------
  /**
   * Under the hinge's +90° the frame's local −z is world +y, so a plate that is to be 4 cm
   * thick in WORLD y is 4 cm thick in LOCAL z, sitting at local z −0.02 so it lies ON the road
   * rather than 4 cm under it.
   */
  // The card's paper is its OWN material (not `m.make`'s cached one, which other die-cut props may
  // share), so `setFade` can dither it in without touching anything else. Same params, so the same
  // InkPaper program (`inkPaperShaderStats` counts one variant).
  const cardMat = createInkPaperMaterial({ lit: CARD_LIT, bite: BITE.diecut, grain: GRAIN.paper });
  const cardLegGeo = new THREE.BoxGeometry(LEG_W, LEG_H, CARD_T);
  const cardBeamGeo = new THREE.BoxGeometry(BEAM_W, BEAM_H, CARD_T);
  const cardParts: Array<[THREE.BufferGeometry, THREE.Matrix4]> = [
    [cardLegGeo, at(-LEG_X, LEG_H / 2, -CARD_T / 2)],
    [cardLegGeo, at(LEG_X, LEG_H / 2, -CARD_T / 2)],
    [cardBeamGeo, at(0, LEG_H + BEAM_H / 2, -CARD_T / 2)],
  ];
  const cardGeo = mergeParts(cardParts.map(([geo, a]) => ({ geo, at: a, color: '#ffffff' })));
  cardGeo.deleteAttribute('color');
  const card = new THREE.Mesh(cardGeo, cardMat);
  card.name = 'gate.card';
  card.receiveShadow = true;
  card.castShadow = false;
  hinge.add(card);
  const CL = new PaperLines();
  for (const [geo, a] of cardParts) CL.edges(geo, a);
  // The die-cut template's fold lines: where each leg will stand up, across its base — on the
  // card's UP face, which under the hinge's +90° is its local −z face (kitB4 polish: they were on
  // local +z, the face that lies on the road).
  const zUp = -CARD_T - 0.001;
  for (const x of [-LEG_X, LEG_X]) CL.dash([x - LEG_W / 2, 0.02, zUp], [x + LEG_W / 2, 0.02, zUp], [0, 0, -1], 0.1, 0.07);
  const cardLineMat = fadingPaperLineMaterial();
  const cardLines = CL.build('gate.outline.card', cardLineMat);
  hinge.add(cardLines);

  let digits = '---';
  let counterK = 1;
  let counterFade = 1;

  /**
   * Three 5 × 7 digits in paper dots, centred in the window. THE FLIP RESTS AT BOTH ENDS: k 0 and
   * k 1 are the digits in place, and between them the flap turns — the digits drop out of the
   * bottom by k 0.5 and the next ones drop in from the top, a dot row at a time (the window clips
   * them). It used to land only at k 1, so `cam`'s T 24.6 re-flip, primed to its k 0 by the
   * timeline's rewind, held the window BLANK through K2 (T < 24.6): the blank violet box of
   * ERRATA 2026-12-04 22:20.
   */
  function drawFlap(): void {
    const ctx = flap.getContext('2d');
    if (!ctx) return;
    const W = flap.width;
    const H = flap.height;
    ctx.clearRect(0, 0, W, H);
    const n = digits.length;
    const units = n * 6 - 1;                         // 5 columns + 1 space per glyph
    const pitch = Math.min((W * 0.86) / units, (H * 0.8) / 7);
    const r = pitch * 0.42;
    const x0 = (W - units * pitch) / 2 + pitch / 2;
    const y0 = (H - 7 * pitch) / 2 + pitch / 2;
    const slide = counterSlideRows(counterK) * pitch;
    if (counterFade <= 0) { flapTex.needsUpdate = true; return; }
    ctx.globalAlpha = counterFade;
    ctx.fillStyle = '#ffffff';
    for (let g = 0; g < n; g += 1) {
      const rows = DOT_DIGITS[digits[g]];
      if (!rows) continue;
      for (let ry = 0; ry < 7; ry += 1) {
        for (let cx = 0; cx < 5; cx += 1) {
          if (rows[ry][cx] !== '#') continue;
          const y = y0 + ry * pitch + slide;
          if (y < -r || y > H + r) continue;
          ctx.beginPath();
          ctx.arc(x0 + (g * 6 + cx) * pitch, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    flapTex.needsUpdate = true;
  }
  drawFlap();
  void ensureCanvasFonts().then(drawFlap);

  // ---- anchors -------------------------------------------------------------------------
  const anchorAt = (name: string, parent: THREE.Object3D, p: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `gate.${name}`;
    o.position.set(p[0], p[1], p[2]);
    parent.add(o);
    return o;
  };
  const beamL = anchorAt('beamL', hinge, [-LEG_X, LEG_H + BEAM_H / 2, 0]);
  const beamR = anchorAt('beamR', hinge, [LEG_X, LEG_H + BEAM_H / 2, 0]);
  const legFootR = anchorAt('legFootR', hinge, [LEG_X, 0, 0]);
  const counterA = anchorAt('counter', hinge, [-LEG_X, COUNTER_Y, LEG_W / 2]);

  // ---- state ---------------------------------------------------------------------------
  let raise = 0;

  const setRaise = (k: number): void => {
    raise = THREE.MathUtils.clamp(k, 0, 1);
    const flat = raise <= 0;
    hinge.rotation.x = (1 - raise) * (Math.PI / 2);
    hinge.updateMatrix();
    solid.visible = !flat;
    solidLines.visible = !flat;
    card.visible = flat;
    cardLines.visible = flat;
    // §1.3: no cast shadow while flat. The solid gate casts from the first frame it stands.
    solid.castShadow = !flat;
  };
  setRaise(0);

  let fade = 1;
  const prop: KitBGateProp = {
    root,
    anchors: { beamL, beamR, legFootR, counter: counterA },
    outlines: solidLines,
    setRaise,
    setFade(k: number) {
      fade = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 1, 0, 1);
      cardMat.uniforms.uDither.value = fade;
      cardLineMat.uniforms.uFade.value = fade;
    },
    get fade() { return fade; },
    /**
     * `slot > 0` sets the digits and flips them in by k. **`slot ≤ 0` keeps the digits and only
     * flips**: `cam`'s chapters.ts re-flips the counter at T 24.6–24.9 with `setCounter(0, k)`
     * ("the gate's counter follows the board's digits"), which used to print `000` at K3. The
     * digits come from the data (`setSlot`); §5.8's absent slot prints dashes.
     */
    setCounter(slot: number, k: number) {
      const next = slot > 0 ? counterDigits(slot) : digits;
      const kk = Number.isFinite(k) ? k : 1;
      if (next === digits && kk === counterK) return;
      digits = next;
      counterK = kk;
      drawFlap();
    },
    setSlot(slot: number) {
      const next = counterDigits(slot);
      if (next === digits) return;
      digits = next;
      drawFlap();
    },
    setCounterFade(k: number) {
      const next = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 1, 0, 1);
      if (next === counterFade) return;
      counterFade = next;
      windowNow.copy(windowBlank).lerp(windowInk, next);
      const C = solidGeo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < WINDOW_VERTS; i += 1) C.setXYZ(window0 + i, windowNow.r, windowNow.g, windowNow.b);
      C.needsUpdate = true;
      drawFlap();
    },
    counter() {
      return { digits, k: counterK, dotsPatched, fade: counterFade };
    },
    state() {
      return {
        raise,
        flat: raise <= 0,
        solidVisible: solid.visible,
        cardVisible: card.visible,
        castsShadow: solid.castShadow && solid.visible,
        hingeDeg: THREE.MathUtils.radToDeg(hinge.rotation.x),
        draws: [solid, solidLines, card, cardLines].filter((o) => o.visible).length,
        segments: { solid: SL.count, card: CL.count },
      };
    },
    dispose() {
      for (const g of [legGeo, beamGeo, plateGeo, windowGeo, tabGeo, solidGeo, cardLegGeo, cardBeamGeo, cardGeo]) g.dispose();
      solidLines.geometry.dispose();
      cardLines.geometry.dispose();
      cardMat.dispose();
      cardLineMat.dispose();
      flapTex.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateGate;
