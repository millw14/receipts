/**
 * src/stage/kit/oldRoads.ts — THE OTHER CALLS. Owner `kitC`. DESIGN §1.3, §4.10, P1.
 *
 * ```
 * Count   6 flat tapes, 8 wide, 40-90 long, all at y 0.015
 * Place   a FIXED SEED TABLE in this file; every road >= 14 m from the hero road
 * Ink     one stamp imprint each — TARGET HIT / STOPPED OUT / EXPIRED / ON RECORD —
 *         gated by `uOutcomeInk`: violet until beat 4, then the stamp inks
 * Inks    --r-stamp-long #0E6B45, --r-stamp-short #B5301C, --r-stamp-void #2B2633,
 *         --r-stamp-violet #443493  (DESIGN §4.10's caption swatches)
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * ONE INSTANCED DRAW (ERRATA 2026-12-04 04:37: "kitC oldRoads 1 instanced").
 *
 * Until kitC4 the six roads cost SIX main-pass calls: the merged tapes, one `LineSegments2`
 * outline, and four alpha-tested imprint meshes, one per stamp ink. All of it is now one
 * `InstancedMesh` of six, drawn by one InkPaper material that this file patches for itself
 * (`onBeforeCompile`, the way `road` patches its ground):
 *
 *   - THE TAPE. One serrated outline, triangulated once at ROAD_L0 = 90 m. Every vertex sits on
 *     one of the two tears, so the vertex shader moves each end in by (ROAD_L0 − len) / 2 and
 *     the teeth keep their 0.35 m. Scaling a unit road per instance would stretch them with the
 *     road's length, which is why the 1b-b build merged instead of instancing.
 *   - THE IMPRINT. `inkpaper.glsl.ts`'s PRINT_DECAL burns a hard-coded `printInk` and
 *     OUTCOME_INK tints the WHOLE fragment, so neither can give §1.3's "violet until beat 4,
 *     then the stamp inks". The patch samples the imprint atlas in the road's own frame and
 *     mixes the paper toward `mix(stand-in, this road's ink, uRoadOutcome)` BEFORE the shade
 *     law, so the stamp is ink on the paper: lit where the tape is lit, and in a cast shadow
 *     it goes to the shade ink with the tape (the unlit decal glowed inside shadows).
 *   - THE CUT EDGE AND THE SCORE LINES (ERRATA 04:41). The outline is drawn in the fragment
 *     shader from the fragment's distance to the tape's own edge — the long edges and the
 *     16-tooth tear — at WIDTH.prop device px in `--r-outline`, where the `LineSegments2` drew
 *     it; and a fold is scored across the tape every SCORE_PITCH m (`scoreLinesAt`).
 *
 * The four stamp inks ride as an instanced attribute, the atlas cell and the stamp's half
 * length as two more. `setOutcomeInk(k)` is one uniform.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { BITE, GRAIN, createInkPaperMaterial } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH } from '../materials/EdgeLines';
import { STAND_IN } from './candles';
import { canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import { lcg } from '../textures/worley';
import type { CreateOldRoads, Mats, OldRoadsProp } from '../types';

/** DESIGN §1.3: 6 flat tapes, 8 wide, 40–90 long, lying at y 0.015. */
export const ROAD_COUNT = 6;
export const ROAD_W = 8;
export const ROAD_Y = 0.015;

/**
 * DESIGN §1.3's clearance: "all lie at y 0.015, ≥ 14 m from the hero road".
 *
 * The hero road is the tape under the printer slot, 8.6 m wide about x 0 (§1.3), so its edge
 * is at |x| 4.3. `roadClearance()` measures from the ROTATED footprint's nearest corner to
 * that edge, which is the only reading under which a yawed road can be checked at all.
 */
export const HERO_HALF_W = 4.3;
export const CLEARANCE_MIN = 14;

/** DESIGN §4.10's four outcomes and their caption swatch inks (`tokens.css`'s `--r-stamp-*`). */
export const OUTCOME_INKS = {
  'TARGET HIT': '#0E6B45',
  'STOPPED OUT': '#B5301C',
  EXPIRED: '#2B2633',
  'ON RECORD': '#443493',
} as const;
export type OutcomeLabel = keyof typeof OUTCOME_INKS;

/** The seed behind the fixed table, so two runs lay the same six roads. */
export const OLD_ROADS_SEED = 0x52435052;

export interface RoadRow {
  i: number;
  x: number; z: number; len: number; yawDeg: number;
  label: OutcomeLabel; ink: string;
  /** Metres from this road's nearest footprint corner to the hero road's edge. */
  clearance: number;
}

/**
 * DESIGN §1.3's "fixed seed table", written out so it can be read rather than re-derived.
 *
 * RE-SEEDED in Wave 1b-b-r (art direction MAJOR "old roads"). The 1b-b table broke three
 * rules the art pass then stated: SIX of its fifteen pairs OVERLAPPED (rows 0/2, 0/4, 1/3,
 * 1/5, 2/4, 3/5), which merged pairs into one bent white polygon at K6; and rows 0 and 1 were
 * CUT by the K0 frame — row 0's far corner sat inside the left frustum edge and drew a white
 * streak into the hero hole at CSS x 0–80. This table was found by a seeded search against
 * every rule below at once and is graded by `horizon.test.ts`:
 *
 *   - every pair >= 2 m apart (measured: >= 3.25 m), every road >= 14 m from the hero edge;
 *   - |yaw| <= 12.5°, length inside 40–90;
 *   - at K0, at 1280 × 800, 1366 × 768, 1440 × 900 and 1920 × 1080, at the key and at the
 *     ×0.97 hold dolly, every footprint lies WHOLLY OUTSIDE the frustum with >= 2° to spare
 *     (all four corners beyond one side plane turned 2° outward) — so no road is ever cut;
 *   - at K6, each road's stamp (its middle 26 m) is inside the frame by >= 24 px at all four
 *     artboards. That is what puts two roads on the −x side and four on +x: on −x the K6
 *     frame ends at x −36.1 (16:9) and the hero clearance starts at −22.3, a band one road
 *     wide, so the two −x roads run end to end.
 */
const TABLE: ReadonlyArray<{ x: number; z: number; len: number; yawDeg: number; label: OutcomeLabel }> = [
  { x: -25.9, z: 33.2, len: 44, yawDeg: 8.2, label: 'TARGET HIT' },
  { x: 40.7, z: 22.2, len: 45, yawDeg: -10.5, label: 'STOPPED OUT' },
  { x: -27.2, z: 98.5, len: 75, yawDeg: -5.9, label: 'EXPIRED' },
  { x: 27.1, z: 98.0, len: 50, yawDeg: 6.7, label: 'ON RECORD' },
  { x: 34.7, z: -14.4, len: 89, yawDeg: -8.8, label: 'TARGET HIT' },
  { x: 42.8, z: 100.3, len: 65, yawDeg: 3.7, label: 'STOPPED OUT' },
];

/** The serrated tear at each end of every road: the hero tape's own (§1.3, "16 teeth, depth 0.35"). */
export const TEAR_TEETH = 16;
export const TEAR_DEPTH = 0.35;

/**
 * One road's outline in its OWN frame (dx across, dz along), clockwise from above: the two
 * long edges and a 16-tooth serrated tear at each end, tips on the road's nominal end and
 * valleys TEAR_DEPTH inside it; the corners are valleys, as a tear-bar cut leaves them.
 */
export function roadOutline2D(len: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const pitch = ROAD_W / TEAR_TEETH;
  const half = len / 2;
  // Far end (+dz), left → right: valley, tip, valley, ... (17 valleys, 16 tips).
  for (let j = 0; j <= 2 * TEAR_TEETH; j += 1) {
    const dx = -ROAD_W / 2 + (j * pitch) / 2;
    pts.push([dx, j % 2 === 1 ? half : half - TEAR_DEPTH]);
  }
  // Near end (−dz), right → left, the same 16 teeth.
  for (let j = 0; j <= 2 * TEAR_TEETH; j += 1) {
    const dx = ROAD_W / 2 - (j * pitch) / 2;
    pts.push([dx, j % 2 === 1 ? -half : -half + TEAR_DEPTH]);
  }
  return pts;
}

/** A road-frame point in world space (yaw about +Y, the same law as the imprint quads). */
export function roadToWorld(r: { x: number; z: number; yawDeg: number }, dx: number, dz: number): [number, number] {
  const a = (r.yawDeg * Math.PI) / 180;
  return [r.x + dx * Math.cos(a) + dz * Math.sin(a), r.z - dx * Math.sin(a) + dz * Math.cos(a)];
}

/**
 * The shortest distance from a yawed road's footprint to the hero road's edge at |x| 4.3.
 *
 * A road at `x`, yaw `a`, `len` long and `ROAD_W` wide has half-extent in x of
 * `|sin a|·len/2 + |cos a|·W/2`; the clearance is `|x|` minus that minus the hero half-width.
 */
export function roadClearance(x: number, len: number, yawDeg: number): number {
  const a = (yawDeg * Math.PI) / 180;
  const halfX = Math.abs(Math.sin(a)) * (len / 2) + Math.abs(Math.cos(a)) * (ROAD_W / 2);
  return Math.abs(x) - halfX - HERO_HALF_W;
}

/** The six rows, with their clearances computed. Pure, so vitest reads the same table. */
export function roadRows(): RoadRow[] {
  return TABLE.map((r, i) => ({
    i,
    x: r.x, z: r.z, len: r.len, yawDeg: r.yawDeg,
    label: r.label,
    ink: OUTCOME_INKS[r.label],
    clearance: roadClearance(r.x, r.len, r.yawDeg),
  }));
}

// ---------------------------------------------------------------------------
// The imprint atlas.
// ---------------------------------------------------------------------------

/**
 * 6 cells in a 3 × 2 grid on one 2048 × 1024 canvas: one stamp per road, white on alpha 0.
 * 2048 wide (1b-b: 1024) so the 0.12 m rule is ~5 texels and survives the speckle.
 */
export const ATLAS_W = 2048;
export const ATLAS_H = 1024;
export const ATLAS_COLS = 3;
export const ATLAS_ROWS = 2;

export interface AtlasCell {
  i: number;
  /** The word's INK bounding box inside the cell, in 0..1 of the whole atlas. */
  u0: number; v0: number; u1: number; v1: number;
  /** The ink box in canvas px, before the UV normalisation — for the test. */
  px: { x: number; y: number; w: number; h: number };
}

/** The stamp's height across its road, rule included: 75 % of the 8 m tape (1b-b: 55 %, word only). */
export const IMPRINT_ACROSS = ROAD_W * 0.75;
/** The hand skew every stamp is pressed at, degrees (§4.9 presses `COPIED` at the same). */
export const IMPRINT_SKEW_DEG = -7;
/** Art direction (MAJOR "imprints"): one rule around each word, 0.12 m, 0.4 m off the word. */
export const IMPRINT_RULE_M = 0.12;
export const IMPRINT_RULE_INSET_M = 0.4;
/** ...and a rubber stamp's speckle: this fraction of inked texels dropped, edges first. */
export const IMPRINT_DROPOUT = 0.15;

/**
 * Drop `frac` of the inked texels (alpha > 127) of an RGBA buffer, in place: value noise at
 * the glyph-stroke scale (`cell` px and cell/2 octaves; the atlas passes 10, where a stencil
 * stroke is ~30 texels) minus an EDGE term — the share of transparent texels in the 3 × 3
 * around it — so holes bite the outline first and the edges erode, the way a dry rubber stamp
 * prints, without eating a thin rule whole. The cut is the
 * score's `frac` quantile, so the dropped share is exact rather than tuned. Pure and
 * deterministic in `seed`, so vitest runs it with no canvas. Returns the share dropped.
 */
export function speckleAlpha(
  px: Uint8ClampedArray, w: number, h: number, seed: number, frac: number, cell = 6,
): number {
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) ink[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  // Summed-area table of TRANSPARENT texels, for the 3 × 3 edge count.
  const sat = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      row += 1 - ink[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const hash = (ix: number, iy: number): number => {
    let v = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2246822519)) | 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x: number, y: number): number => {
    const ix = Math.floor(x); const iy = Math.floor(y);
    const fx = x - ix; const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy); const b = hash(ix + 1, iy); const c = hash(ix, iy + 1); const d = hash(ix + 1, iy + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
  const idx: number[] = [];
  const score: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!ink[i]) continue;
      const x0 = Math.max(0, x - 1); const x1 = Math.min(w, x + 2);
      const y0 = Math.max(0, y - 1); const y1 = Math.min(h, y + 2);
      const clear = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      const edge = clear / ((x1 - x0) * (y1 - y0));
      idx.push(i);
      score.push(0.65 * vnoise(x / cell, y / cell) + 0.35 * vnoise((2 * x) / cell + 17.3, (2 * y) / cell + 5.1) - 0.6 * edge);
    }
  }
  if (idx.length === 0 || frac <= 0) return 0;
  const sorted = Float64Array.from(score).sort();
  const cut = sorted[Math.min(sorted.length - 1, Math.floor(frac * sorted.length))];
  let dropped = 0;
  for (let k = 0; k < idx.length; k += 1) {
    if (score[k] < cut) { px[idx[k] * 4 + 3] = 0; dropped += 1; }
  }
  return dropped / idx.length;
}

/**
 * Draw the six stamps — word, rule, speckle — and return each one's INK box.
 *
 * TextMetrics sign convention, and it is the one that has cost this build time before:
 * `actualBoundingBoxAscent` is positive UP from the baseline and `actualBoundingBoxDescent`
 * is positive DOWN from it. They are not two coordinates in one frame, so the ink box is
 * `top = baseline − ascent`, `bottom = baseline + descent`, and its height is
 * `ascent + descent`. A NEGATIVE descent is ink that stops above the baseline and must still
 * be added, not averaged.
 *
 * THE RULE IS SIZED IN METRES. The quad maps the stamp's rotated box onto IMPRINT_ACROSS
 * across the road, so the cell's scale is k = H_rot / IMPRINT_ACROSS px per metre, and
 * H_rot itself contains the rule: with b = inset + rule, H_rot = s·(w + 2bk) + c·(h + 2bk),
 * whose solution is H_rot = (s·w + c·h) / (1 − 2b(s + c) / IMPRINT_ACROSS). The size is the
 * largest at which the rotated box still fits the cell with 8 px to spare.
 */
export function drawImprintAtlas(
  canvas: HTMLCanvasElement,
  rows: ReadonlyArray<{ label: OutcomeLabel }>,
): AtlasCell[] {
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('oldRoads: no 2d context for the imprint atlas');
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  const cw = ATLAS_W / ATLAS_COLS;
  const ch = ATLAS_H / ATLAS_ROWS;
  const a = (IMPRINT_SKEW_DEG * Math.PI) / 180;
  const c = Math.cos(a); const sn = Math.abs(Math.sin(a));
  const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;

  const cells: AtlasCell[] = [];
  rows.forEach((r, i) => {
    const cx = (i % ATLAS_COLS) * cw + cw / 2;
    const cy = Math.floor(i / ATLAS_COLS) * ch + ch / 2;
    const text = r.label;

    // Measure at 100 px; every extent scales linearly with the size.
    ctx.font = canvasFont('stencil', 800, 100);
    const m100 = ctx.measureText(text);
    const w100 = m100.actualBoundingBoxLeft + m100.actualBoundingBoxRight;
    const h100 = m100.actualBoundingBoxAscent + m100.actualBoundingBoxDescent;
    const fit = (size: number) => {
      const w = (w100 * size) / 100; const h = (h100 * size) / 100;
      const hRot = (sn * w + c * h) / (1 - (2 * b * (sn + c)) / IMPRINT_ACROSS);
      const k = hRot / IMPRINT_ACROSS;
      const wo = w + 2 * b * k; const ho = h + 2 * b * k;
      return { w, h, k, wo, ho, wRot: c * wo + sn * ho, hRot };
    };
    let size = 160;
    while (size > 24 && (fit(size).wRot > cw - 16 || fit(size).hRot > ch - 16)) size -= 1;
    const f = fit(size);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = '#FFFFFF';         // WHITE: the ink colour is the material's, not the map's
    ctx.strokeStyle = '#FFFFFF';
    ctx.font = canvasFont('stencil', 800, size);
    const m = ctx.measureText(text);
    // Centre the INK box (not the advance box) on the cell centre.
    const left = m.actualBoundingBoxLeft; const right = m.actualBoundingBoxRight;
    const asc = m.actualBoundingBoxAscent; const desc = m.actualBoundingBoxDescent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, -(left + right) / 2 + left, (asc - desc) / 2);
    // The rule: centred on the stroke, so its OUTER edge is b·k off the word's ink box.
    const t = IMPRINT_RULE_M * f.k;
    const off = (IMPRINT_RULE_INSET_M + IMPRINT_RULE_M / 2) * f.k;
    ctx.lineWidth = t;
    ctx.strokeRect(-f.w / 2 - off, -f.h / 2 - off, f.w + 2 * off, f.h + 2 * off);
    ctx.restore();

    const x0 = Math.max(cx - cw / 2, cx - f.wRot / 2 - 2);
    const x1 = Math.min(cx + cw / 2, cx + f.wRot / 2 + 2);
    const y0 = Math.max(cy - ch / 2, cy - f.hRot / 2 - 2);
    const y1 = Math.min(cy + ch / 2, cy + f.hRot / 2 + 2);
    cells.push({
      i,
      u0: x0 / ATLAS_W,
      // Canvas y runs down, UV v runs up.
      v0: 1 - y1 / ATLAS_H,
      u1: x1 / ATLAS_W,
      v1: 1 - y0 / ATLAS_H,
      px: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    });
  });

  // The rubber stamp's speckle, over the whole atlas at once.
  const img = ctx.getImageData(0, 0, ATLAS_W, ATLAS_H);
  speckleAlpha(img.data, ATLAS_W, ATLAS_H, OLD_ROADS_SEED, IMPRINT_DROPOUT, 10);
  ctx.putImageData(img, 0, 0);
  return cells;
}

// ---------------------------------------------------------------------------
// The one draw: pure parts.
// ---------------------------------------------------------------------------

/** The shared geometry's length: §1.3's longest road, rounded up. Each end moves in from it. */
export const ROAD_L0 = 90;

/**
 * The vertex law of the one instanced draw: a vertex of the ROAD_L0 outline at `dz0` belongs to
 * one tear or the other, and a road `len` long moves it toward the middle by (ROAD_L0 − len) / 2.
 * Nothing scales, so the teeth keep TEAR_DEPTH.
 */
export function roadEndShift(len: number, dz0: number): number {
  return dz0 + Math.sign(dz0) * (len - ROAD_L0) * 0.5;
}

/** Each road a hair higher than the last (0.4 mm), so two tapes can never z-fight at a grazing angle. */
export function roadY(i: number): number {
  return ROAD_Y - 0.0004 * (ROAD_COUNT - 1 - i);
}

/** One road's instance matrix: `roadToWorld`'s yaw about +Y, then its place on the plain. */
export function roadMatrix(r: { i: number; x: number; z: number; yawDeg: number }, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.makeRotationY((r.yawDeg * Math.PI) / 180).setPosition(r.x, roadY(r.i), r.z);
}

/** ERRATA 04:41's score lines: a fold across the tape every this many metres from its near end... */
export const SCORE_PITCH = 11;
/** ...none within this of a tear, nor within this of the stamp's box... */
export const SCORE_END_CLEAR = 3;
export const SCORE_STAMP_CLEAR = 1.5;
/** ...drawn one outline wide (WIDTH.prop device px), as this much of the outline ink over the paper. */
export const SCORE_ALPHA = 0.34;

/**
 * Where a road's folds lie, as dz in its own frame: the same rule the fragment shader draws
 * (multiples of SCORE_PITCH from the near end, clear of both tears and of the stamp).
 */
export function scoreLinesAt(len: number, stampHalfL: number): number[] {
  const out: number[] = [];
  for (let along = SCORE_PITCH; along < len; along += SCORE_PITCH) {
    const dz = along - len / 2;
    if (Math.min(along, len - along) < SCORE_END_CLEAR) continue;
    if (Math.abs(dz) < stampHalfL + SCORE_STAMP_CLEAR) continue;
    out.push(dz);
  }
  return out;
}

/** The stamp's half length along its road, from its atlas cell: never stretched, never over 34 % of the tape. */
export function stampHalfLength(len: number, cellPx: { w: number; h: number }): number {
  return Math.min((IMPRINT_ACROSS / 2) * (cellPx.w / cellPx.h), len * 0.34);
}

/** The road's one outline at ROAD_L0, triangulated: (dx, 0, dz), +Y up. Pure, so vitest reads it. */
export function roadGeometry(): THREE.BufferGeometry {
  const ring = roadOutline2D(ROAD_L0);
  const pos: number[] = [];
  const nrm: number[] = [];
  for (const [dx, dz] of ring) { pos.push(dx, 0, dz); nrm.push(0, 1, 0); }
  const idx: number[] = [];
  // The ring runs clockwise seen from +Y in (dx, dz), so (a, c, b) faces +Y.
  for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([dx, dz]) => new THREE.Vector2(dx, dz)), [])) {
    idx.push(t[0], t[2], t[1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  // At ROAD_L0 the bounds hold every shorter road: the shader only ever moves the ends IN.
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** A number as a GLSL float literal. */
const num = (v: number): string => v.toFixed(5);

/**
 * The five lines of InkPaper's GLSL the road's patch is anchored on. `mat` owns that shader; if
 * one of these is renamed or removed, `patchRoadShader` THROWS (and horizon.test.ts runs it on
 * the shipped INKPAPER_VERT / INKPAPER_FRAG), so the stamps, the score lines and the cut edge
 * cannot drop out of the tape without a red test.
 */
export const ROAD_PATCH_ANCHORS = {
  vertexMain: 'void main() {',
  beginVertex: '#include <begin_vertex>',
  fragmentDecl: 'varying vec3 vWorld;',
  paper: 'vec3 lit_lin = uLit;',
  out: 'gl_FragColor = vec4(max(color, 0.0), 1.0);',
} as const;

/**
 * InkPaper's two shaders with the old roads' patch applied: the end shift and the varyings in
 * the vertex stage; the stamp, the score lines and the cut edge in the fragment stage. Pure,
 * and LOUD: every anchor must be present and every replacement must change the source.
 */
export function patchRoadShader(vertexShader: string, fragmentShader: string): { vertexShader: string; fragmentShader: string } {
  const swap = (src: string, anchor: keyof typeof ROAD_PATCH_ANCHORS, to: string): string => {
    const from = ROAD_PATCH_ANCHORS[anchor];
    const out = src.includes(from) ? src.replace(from, () => to) : src;
    if (out === src) {
      throw new Error(`oldRoads: InkPaper's shader has no "${from}" (${anchor}); the tape's patch would be dropped. Re-anchor ROAD_PATCH_ANCHORS.`);
    }
    return out;
  };
  const vary = 'varying vec2 vRoadP;\nvarying vec2 vRoadDim;\nvarying vec4 vRoadCell;\nvarying vec3 vRoadInk;\n';
  let vs = swap(vertexShader, 'vertexMain', `attribute vec2 aRoad;\nattribute vec4 aCell;\nattribute vec3 aInk;\n${vary}void main() {`);
  vs = swap(
    vs,
    'beginVertex',
    `#include <begin_vertex>
  // Each end moves in from ROAD_L0; nothing scales, so the tear keeps its depth.
  transformed.z += sign(position.z) * (aRoad.x - ${num(ROAD_L0)}) * 0.5;
  vRoadP = transformed.xz;
  vRoadDim = aRoad;
  vRoadCell = aCell;
  vRoadInk = aInk;`,
  );
  const decl = `uniform sampler2D uRoadMap;\nuniform vec3 uRoadStandIn;\nuniform float uRoadOutcome;\nuniform vec3 uRoadLine;\n${vary}float gRoadEdge = 0.0;\n`;
  let fs = swap(fragmentShader, 'fragmentDecl', `${decl}${ROAD_PATCH_ANCHORS.fragmentDecl}`);
  fs = swap(
    fs,
    'paper',
    `vec3 lit_lin = uLit;
  {
    // --- the stamp: the atlas cell's u runs ALONG the tape (dz) and its v ACROSS it (dx), so the word reads down the road ---
    float halfL = vRoadDim.y;
    vec2 q = vec2((vRoadP.y + halfL) / (2.0 * halfL), (vRoadP.x + ${num(IMPRINT_ACROSS / 2)}) / ${num(IMPRINT_ACROSS)});
    float inStamp = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    float ia = texture2D(uRoadMap, mix(vRoadCell.xy, vRoadCell.zw, clamp(q, 0.0, 1.0))).a;
    float aw = clamp(fwidth(ia) * 0.75, 0.03, 0.45);
    float stamp = inStamp * smoothstep(0.5 - aw, 0.5 + aw, ia);

    // --- the score lines: a fold every SCORE_PITCH m from the near end ---
    float along = vRoadP.y + 0.5 * vRoadDim.x;
    float inEnd = 0.5 * vRoadDim.x - abs(vRoadP.y);                 // metres in from the nominal end
    float mPerPx = max(length(vec2(dFdx(along), dFdy(along))), 1e-6);
    float foldPx = abs(fract(along / ${num(SCORE_PITCH)} + 0.5) - 0.5) * ${num(SCORE_PITCH)} / mPerPx;
    float fold = 1.0 - smoothstep(${num(WIDTH.prop * 0.5 - 0.5)}, ${num(WIDTH.prop * 0.5 + 0.5)}, foldPx);
    fold *= step(${num(SCORE_END_CLEAR)}, inEnd) * step(halfL + ${num(SCORE_STAMP_CLEAR)}, abs(vRoadP.y));
    // Folds nearer than 12 px to each other fade, and are gone by 4 px: a comb of lines would shimmer.
    fold *= clamp(${num(SCORE_PITCH)} / mPerPx * 0.125 - 0.5, 0.0, 1.0);

    lit_lin = mix(lit_lin, uRoadLine, ${num(SCORE_ALPHA)} * fold);
    lit_lin = mix(lit_lin, mix(uRoadStandIn, vRoadInk, uRoadOutcome), stamp);

    // --- the cut edge: device px from this fragment to the tape's own outline ---
    float dLong = ${num(ROAD_W / 2)} - abs(vRoadP.x);
    float tooth = fract((vRoadP.x + ${num(ROAD_W / 2)}) / ${num(ROAD_W / TEAR_TEETH)});
    float dTear = (inEnd - ${num(TEAR_DEPTH)} * abs(2.0 * tooth - 1.0)) * ${num(1 / Math.hypot(1, TEAR_DEPTH / (ROAD_W / TEAR_TEETH / 2)))};
    // Teeth under two pixels wide cannot carry a line each: the edge falls back to the valleys' line.
    float acrossPx = ${num(ROAD_W / TEAR_TEETH)} / max(length(vec2(dFdx(vRoadP.x), dFdy(vRoadP.x))), 1e-6);
    dTear = mix(inEnd - ${num(TEAR_DEPTH)}, dTear, clamp(acrossPx * 0.5 - 0.5, 0.0, 1.0));
    float pxLong = dLong / max(length(vec2(dFdx(dLong), dFdy(dLong))), 1e-6);
    float pxTear = dTear / max(length(vec2(dFdx(dTear), dFdy(dTear))), 1e-6);
    gRoadEdge = 1.0 - smoothstep(${num(WIDTH.prop - 0.5)}, ${num(WIDTH.prop + 0.5)}, min(pxLong, pxTear));
  }`,
  );
  fs = swap(
    fs,
    'out',
    `color = mix(color, uRoadLine, gRoadEdge);
  gl_FragColor = vec4(max(color, 0.0), 1.0);`,
  );
  return { vertexShader: vs, fragmentShader: fs };
}

/**
 * The tape's material: InkPaper's tape paper on the ground row's bite (§1.3 calls them "flat
 * tapes", so the tape albedo `#F3F0E8`; `BITE.ground`'s own doc assigns 0.90 to "ground, old
 * roads"), patched with the end shift, the imprint, the score lines and the cut edge. A unique
 * instance, never `Mats.make`'s cached one: the patch must not reach another prop's paper.
 */
function createRoadMaterial(map: THREE.Texture): {
  material: THREE.ShaderMaterial;
  uOutcome: { value: number };
} {
  const material = createInkPaperMaterial({ lit: '#F3F0E8', bite: BITE.ground, grain: GRAIN.paper });
  const u = {
    uRoadMap: { value: map },
    uRoadStandIn: { value: new THREE.Color(STAND_IN) },
    uRoadOutcome: { value: 0 },
    uRoadLine: { value: new THREE.Color(OUTLINE_HEX) },
  };
  Object.assign(material.uniforms, u);
  material.customProgramCacheKey = () => 'rcpt-oldroads';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    const patched = patchRoadShader(shader.vertexShader, shader.fragmentShader);
    shader.vertexShader = patched.vertexShader;
    shader.fragmentShader = patched.fragmentShader;
  };
  return { material, uOutcome: u.uRoadOutcome };
}

// ---------------------------------------------------------------------------
// The prop.
// ---------------------------------------------------------------------------

export interface KitCOldRoadsProp extends OldRoadsProp {
  /** DESIGN §1.7's colour rule: 0 before beat 4, 1 from beat 4. */
  setOutcomeInk(k: number): void;
  rows(): RoadRow[];
  /** The colour each stamp ink is drawn in RIGHT NOW, as sRGB hex, one per ink in table order. */
  inkNow(): string[];
  state(): { outcomeInk: number; roads: number; draws: number; triangles: number; minClearance: number };
}

export const createOldRoads = ((m: Mats, seed: number): KitCOldRoadsProp => {
  const root = new THREE.Object3D();
  root.name = 'oldRoads';
  void lcg(OLD_ROADS_SEED ^ seed);   // the table is fixed; the seed selects nothing in §1.3
  void m;                            // the tape's material is patched, so it is this file's own

  const rows = roadRows();

  // --- the imprint atlas --------------------------------------------------
  const canvas = document.createElement('canvas');
  let cells = drawImprintAtlas(canvas, rows);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;

  // --- the six tapes, their stamps, folds and cut edges: ONE instanced draw ---
  const geo = roadGeometry();
  const { material, uOutcome } = createRoadMaterial(map);
  const roads = new THREE.InstancedMesh(geo, material, ROAD_COUNT);
  roads.name = 'oldRoads.tapes';
  roads.castShadow = false;
  roads.receiveShadow = true;
  roads.userData.noOutline = true;      // the cut edge is drawn by the tape's own shader
  const aRoad = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 2), 2);
  const aCell = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 4), 4);
  const aInk = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 3), 3);
  {
    const mx = new THREE.Matrix4();
    const c = new THREE.Color();
    for (const r of rows) {
      roads.setMatrixAt(r.i, roadMatrix(r, mx));
      c.set(r.ink);                     // linear working space, as the shader's uniforms are
      aInk.setXYZ(r.i, c.r, c.g, c.b);
    }
    roads.instanceMatrix.needsUpdate = true;
  }
  /** The stamps' cells and half lengths, from whatever ink boxes the current atlas has. */
  const writeCells = () => {
    for (const r of rows) {
      const c = cells[r.i];
      aRoad.setXY(r.i, r.len, stampHalfLength(r.len, c.px));
      aCell.setXYZW(r.i, c.u0, c.v0, c.u1, c.v1);
    }
    aRoad.needsUpdate = true;
    aCell.needsUpdate = true;
  };
  writeCells();
  geo.setAttribute('aRoad', aRoad);
  geo.setAttribute('aCell', aCell);
  geo.setAttribute('aInk', aInk);
  roads.computeBoundingSphere();
  root.add(roads);

  // The atlas above is drawn at construction, which is BEFORE `ensureCanvasFonts()` resolves,
  // so `canvasFont('stencil', …)` can fall back to a system face for the first paint. Redraw
  // once the real face is in and re-upload. The ink boxes move when the metrics change, and
  // the stamps are sized FROM those boxes, so the cells have to be rewritten too.
  void ensureCanvasFonts().then(() => {
    cells = drawImprintAtlas(canvas, rows);
    map.needsUpdate = true;
    writeCells();
  });

  const inks = [...new Set(rows.map((r) => r.ink))];
  const violet = new THREE.Color(STAND_IN);
  let outcomeInk = 0;
  const setOutcomeInk = (k: number) => {
    outcomeInk = k < 0 ? 0 : k > 1 ? 1 : k;
    if (uOutcome.value !== outcomeInk) {
      uOutcome.value = outcomeInk;
      material.uniformsNeedUpdate = true;
    }
  };
  setOutcomeInk(0);

  const prop: KitCOldRoadsProp = {
    root,
    anchors: {} as OldRoadsProp['anchors'],
    outlines: null,                    // no line object: see the header's "cut edge"
    setOutcomeInk,
    rows: () => rows.map((r) => ({ ...r })),
    inkNow: () => inks.map((ink) => `#${violet.clone().lerp(new THREE.Color(ink), outcomeInk).getHexString().toUpperCase()}`),
    state: () => ({
      outcomeInk,
      roads: ROAD_COUNT,
      draws: 1,                         // tapes, stamps, folds and edges: one instanced call
      triangles: ((geo.index ? geo.index.count : 0) / 3) * ROAD_COUNT,
      minClearance: Math.min(...rows.map((r) => r.clearance)),
    }),
    dispose() {
      geo.dispose();
      roads.dispose();
      material.dispose();
      map.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateOldRoads;
