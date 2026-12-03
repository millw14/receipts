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
 * THE IMPRINT IS NOT A `PRINT_DECAL`, AND THE REASON IS ONE LINE OF `mat`'s SHADER.
 *
 * `inkpaper.glsl.ts`'s PRINT_DECAL block burns a HARD-CODED ink:
 *
 *     lit_lin = mix(lit_lin, vec3(0.0144, 0.0116, 0.0252), a * fed);   // printInk #201C2C
 *
 * There is no ink uniform, and `OUTCOME_INK` applies `uStandIn` to the WHOLE fragment
 * (`lit_lin = mix(uStandIn, lit_lin, uOutcomeInk)`), not to the decal's ink. So the two
 * defines together can give an imprint in `printInk` on a road that turns violet whole, or a
 * violet slab, and they cannot give §1.3's "violet until beat 4, then the stamp inks" at all:
 * the four stamp inks are unreachable from any combination of the shipped uniforms. The
 * material is also opaque by construction (§1.7's dither is a discard precisely so it stays
 * opaque), so there is no way to punch the non-glyph area of a quad back to the road.
 *
 * So the imprint is its own flat, alpha-tested decal mesh in the stamp ink, grouped by ink —
 * FOUR draws, one per ink, on the main pass (§9.3 budgets "old roads 1 instanced"; the roads
 * themselves are that one draw and the imprints are four more, against a main-pass budget of
 * 86 whose own itemised list sums to about 60). `setOutcomeInk(k)` lerps each ink from the
 * violet stand-in, so the gate of §1.7's colour rule is a real lerp on a real colour.
 * The shader change that would collapse this back to one draw — a `uDecalInk` uniform, or an
 * OUTCOME_INK variant that tints only the decal's ink — is filed in REQUESTS as `[to-mat]`.
 *
 * `alphaTest`, not `transparent`: an alpha-tested material is still an opaque draw, so the
 * imprints need no sort order against the road under them and cost no blend.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, OUTLINE_RENDER_ORDER, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { STAND_IN } from './candles';
import { canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import { lcg } from '../textures/worley';
import type { CreateOldRoads, Mats, OldRoadsProp } from '../types';

/** DESIGN §1.3: 6 flat tapes, 8 wide, 40–90 long, lying at y 0.015. */
export const ROAD_COUNT = 6;
export const ROAD_W = 8;
export const ROAD_Y = 0.015;
/** The imprint sits one millimetre over its road, under the Z-fight threshold at every key. */
export const IMPRINT_Y = ROAD_Y + 0.001;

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
// The prop.
// ---------------------------------------------------------------------------

export interface KitCOldRoadsProp extends OldRoadsProp {
  /** DESIGN §1.7's colour rule: 0 before beat 4, 1 from beat 4. */
  setOutcomeInk(k: number): void;
  rows(): RoadRow[];
  /** The colour each imprint is drawn in RIGHT NOW, as sRGB hex. */
  inkNow(): string[];
  state(): { outcomeInk: number; roads: number; draws: number; triangles: number; minClearance: number };
}

export const createOldRoads = ((m: Mats, seed: number): KitCOldRoadsProp => {
  const root = new THREE.Object3D();
  root.name = 'oldRoads';
  void lcg(OLD_ROADS_SEED ^ seed);   // the table is fixed; the seed selects nothing in §1.3

  const rows = roadRows();

  // --- the six tapes: ONE merged draw, serrated, and ONE merged outline -------
  // Merged rather than instanced because the tear's teeth are a fixed 0.35 m deep: a unit
  // quad scaled per instance would stretch them with each road's length.
  const roadMat = m.make({
    // §1.3 calls them "flat tapes", so the tape albedo (§1.8 `tape` #F3F0E8); the ink bite is
    // the ground row's 0.90, which `BITE.ground`'s own doc comment assigns to "ground, old
    // roads". Two tables, one surface, and this is what they jointly say.
    lit: '#F3F0E8',
    bite: BITE.ground,
    grain: GRAIN.paper,
  });
  const roadGeo = new THREE.BufferGeometry();
  const outlinePos: number[] = [];
  {
    const pos: number[] = [];
    const nrm: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    // Each road a hair higher than the last (0.4 mm), so two tapes can never z-fight even
    // where a crane move sees them at a grazing angle; all stay under IMPRINT_Y.
    rows.forEach((r) => {
      const y = ROAD_Y - 0.0004 * (ROAD_COUNT - 1 - r.i);
      const ring = roadOutline2D(r.len);
      const base = pos.length / 3;
      const contour = ring.map(([dx, dz]) => new THREE.Vector2(dx, dz));
      for (const [dx, dz] of ring) {
        const [wx, wz] = roadToWorld(r, dx, dz);
        pos.push(wx, y, wz); nrm.push(0, 1, 0); uvs.push(dx / ROAD_W + 0.5, dz / r.len + 0.5);
      }
      for (const t of THREE.ShapeUtils.triangulateShape(contour, [])) {
        // The ring runs clockwise seen from +Y in (dx, dz), so (a, c, b) faces +Y.
        idx.push(base + t[0], base + t[2], base + t[1]);
      }
      for (let j = 0; j < ring.length; j += 1) {
        const [ax, az] = roadToWorld(r, ring[j][0], ring[j][1]);
        const k = (j + 1) % ring.length;
        const [bx, bz] = roadToWorld(r, ring[k][0], ring[k][1]);
        outlinePos.push(ax, IMPRINT_Y + 0.002, az, bx, IMPRINT_Y + 0.002, bz);
      }
    });
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(idx);
    roadGeo.computeBoundingSphere();
  }
  const roads = new THREE.Mesh(roadGeo, roadMat);
  roads.name = 'oldRoads.tapes';
  roads.castShadow = false;
  roads.receiveShadow = true;
  root.add(roads);

  const outlineGeo = new LineSegmentsGeometry();
  outlineGeo.setPositions(outlinePos);
  const outlines = new LineSegments2(outlineGeo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
  outlines.name = 'oldRoads.outline';
  outlines.renderOrder = OUTLINE_RENDER_ORDER;
  outlines.castShadow = false;
  outlines.receiveShadow = false;
  root.add(outlines);

  // --- the imprints: one mesh per ink --------------------------------------
  const canvas = document.createElement('canvas');
  const cells = drawImprintAtlas(canvas, rows);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;

  const byInk = new Map<string, RoadRow[]>();
  for (const r of rows) {
    const list = byInk.get(r.ink) ?? [];
    list.push(r);
    byInk.set(r.ink, list);
  }

  interface InkGroup {
    ink: string; mat: THREE.MeshBasicMaterial; mesh: THREE.Mesh; geo: THREE.BufferGeometry;
    list: RoadRow[];
  }
  const groups: InkGroup[] = [];
  const violet = new THREE.Color(STAND_IN);
  let cellsNow = cells;

  /**
   * The quads for one ink group, from whatever ink boxes the current atlas has.
   *
   * ACROSS is the road's width (local dx), ALONG is its length (local dz). The word reads
   * ALONG the tape, so `u` runs with dz and `v` with dx — and that pairing is also the only
   * one that is not MIRRORED at K6: the aerial's screen-right is world +Z and its screen-up
   * is world +X (K6 has `up: [1,0,0]`), so mapping canvas-right onto dx and canvas-up onto dz
   * puts the glyph frame in (up, right) — determinant −1, and all six words came back
   * reversed. With u→dz and v→dx the frame is (right, up), determinant +1.
   *
   * The stamp's height across the tape is fixed at 55 % of the road's width; its length is
   * that height times the ink box's own aspect, so the glyphs are never stretched by the
   * quad, and capped at 34 % of the road so a stamp never runs off a short tape.
   */
  const quadsFor = (list: RoadRow[]): { pos: number[]; uv: number[] } => {
    const pos: number[] = [];
    const uv: number[] = [];
    for (const r of list) {
      const c = cellsNow[r.i];
      const halfA = IMPRINT_ACROSS / 2;
      const aspect = c.px.w / c.px.h;
      const halfL = Math.min(halfA * aspect, r.len * 0.34);
      const a = (r.yawDeg * Math.PI) / 180;
      const ca = Math.cos(a); const sa = Math.sin(a);
      const corner = (dx: number, dz: number): [number, number, number] => [
        r.x + dx * ca + dz * sa,
        IMPRINT_Y,
        r.z - dx * sa + dz * ca,
      ];
      const p00 = corner(-halfA, -halfL);
      const p10 = corner(halfA, -halfL);
      const p11 = corner(halfA, halfL);
      const p01 = corner(-halfA, halfL);
      // Wound p00 → p11 → p10, which faces +Y. The first build wound p00 → p10 → p11, whose
      // cross product is (2hA,0,0) × (0,0,2hL) = (0, −4·hA·hL, 0) — straight DOWN — so every
      // imprint was back-facing to a camera above the plain and `side: FrontSide` culled all
      // six. The K6 aerial came back with six blank tapes twice before this was the cause.
      pos.push(...p00, ...p11, ...p10, ...p00, ...p01, ...p11);
      uv.push(c.u0, c.v0, c.u1, c.v1, c.u0, c.v1, c.u0, c.v0, c.u1, c.v0, c.u1, c.v1);
    }
    return { pos, uv };
  };

  for (const [ink, list] of byInk) {
    const q = quadsFor(list);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color(ink),
      alphaTest: 0.5,
      transparent: false,
      side: THREE.FrontSide,
      // depthWrite TRUE, and this cost a frame to find: an alpha-tested material is opaque,
      // three sorts the opaque list FRONT TO BACK, and the imprint at y 0.016 sorts ahead of
      // its road at y 0.015. With `depthWrite: false` the imprint left no depth behind it, the
      // road drew straight over every word, and the K6 aerial came back with six blank tapes.
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `oldRoads.imprint.${ink.slice(1)}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 0;
    mesh.userData.noOutline = true;
    root.add(mesh);
    groups.push({ ink, mat, mesh, geo, list });
  }

  // The atlas above is drawn at construction, which is BEFORE `ensureCanvasFonts()` resolves,
  // so `canvasFont('stencil', …)` can fall back to a system face for the first paint. Redraw
  // once the real face is in and re-upload. The ink boxes move when the metrics change, and
  // the quads are sized FROM those boxes, so position and uv both have to be rebuilt — not
  // just the texture re-flagged.
  const redrawAtlas = () => {
    cellsNow = drawImprintAtlas(canvas, rows);
    map.needsUpdate = true;
    for (const g of groups) {
      const q = quadsFor(g.list);
      g.geo.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3));
      g.geo.setAttribute('uv', new THREE.Float32BufferAttribute(q.uv, 2));
      g.geo.computeBoundingSphere();
    }
  };
  void ensureCanvasFonts().then(redrawAtlas);

  let outcomeInk = 0;
  const setOutcomeInk = (k: number) => {
    outcomeInk = k < 0 ? 0 : k > 1 ? 1 : k;
    for (const g of groups) {
      g.mat.color.copy(violet).lerp(new THREE.Color(g.ink), outcomeInk);
    }
  };
  setOutcomeInk(0);

  const triangles = (): number => {
    let t = (roadGeo.index ? roadGeo.index.count : 0) / 3;   // six serrated tapes
    for (const g of groups) {
      const p = g.geo.getAttribute('position');
      t += p.count / 3;
    }
    return t;
  };

  const prop: KitCOldRoadsProp = {
    root,
    anchors: {} as OldRoadsProp['anchors'],
    outlines,
    setOutcomeInk,
    rows: () => rows.map((r) => ({ ...r })),
    inkNow: () => groups.map((g) => `#${g.mat.color.getHexString().toUpperCase()}`),
    state: () => ({
      outcomeInk,
      roads: ROAD_COUNT,
      draws: 2 + groups.length,             // tapes, outline, one per ink
      triangles: triangles(),
      minClearance: Math.min(...rows.map((r) => r.clearance)),
    }),
    dispose() {
      roadGeo.dispose();
      outlineGeo.dispose();
      for (const g of groups) { g.geo.dispose(); g.mat.dispose(); }
      groups.length = 0;
      map.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateOldRoads;
