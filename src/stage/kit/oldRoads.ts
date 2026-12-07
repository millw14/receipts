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
 *
 * UPRIGHT ON THE MOBILE ARTBOARD (ERRATA 2026-12-04 22:20 item 4). K6 looks down with screen
 * up = +x and screen right = +z, so a word laid ALONG the road reads left to right. M6 is the
 * same plain turned 90° (`KEYS.M6.up` (0, 0, −1): screen right = +x, screen down = +z), and
 * there the same word read top to bottom on its side. On the mobile artboard every LETTER is
 * turned 90° instead and the letters are stacked down the tape (`'column'`): each one reads
 * upright at M6 and the label reads top to bottom, as a sign on a pole does. Turning the whole
 * word 90° instead (two lines ACROSS the tape) was built and shot first, at 390 × 844 dpr 2:
 * across 8 m the width sizes the letters, and at M6 they read as smudges. All six columns share
 * ONE cap, 2.76 m (`columnSetCap`; kitA6 polish r1 — fitted road by road they ran 2.2–3 m and
 * did not read as one set), may run to 80 % of their tape (STAMP_HALF_SHARE.column), and take
 * the speckle at their own stem's scale (`speckleCell`). Only the atlas and the stamp's half
 * length change — the shader, its cell mapping and the desktop atlas are untouched.
 *
 * GRAZING VIEWS (item 5): the atlas goes through `filterDecal` (mipmaps, trilinear, the
 * renderer's maximum anisotropy), the build path every decal this lane owns now shares.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { BITE, GRAIN, createInkPaperMaterial } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH } from '../materials/EdgeLines';
import { STAND_IN } from './candles';
import { createFoothill } from './horizon';
import { canvasFont, ensureCanvasFonts, filterDecal } from '../textures/canvasText';
import { lcg } from '../textures/worley';
import { ARTBOARD_BREAKPOINT, readFlags } from '../quality';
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
  /** The desktop (`'along'`) stamp's centre down the road, metres (+dz, the far end); 0 = centred. */
  stampDz: number;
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
 *   - every pair >= 2 m apart (measured: >= 3.03 m, rows 3/5 since scene9 3d), every road >= 14 m
 *     from the hero edge;
 *   - |yaw| <= 12.5°, length inside 40–90;
 *   - at K0, at 1280 × 800, 1366 × 768, 1440 × 900 and 1920 × 1080, at the key and at the
 *     ×0.97 hold dolly, every footprint lies WHOLLY OUTSIDE the frustum with >= 2° to spare
 *     (all four corners beyond one side plane turned 2° outward) — so no road is ever cut;
 *   - at K6, each road's stamp (its middle 26 m) is inside the frame by >= 24 px at all four
 *     artboards. That is what puts two roads on the −x side and four on +x: on −x the K6
 *     frame ends at x −36.1 (16:9) and the hero clearance starts at −22.3, a band one road
 *     wide, so the two −x roads run end to end.
 *
 * WHICH STAMP LIES WHERE (ERRATA 2026-12-05 09:15 / 10:40, "4b road tape": the scene prints no
 * TARGET HIT before candle 31's snap, T 31.3, V 10.4333 at 1440). K4 frames four of the six roads
 * through the 4b hold: road 0, 26 m off the hero road beside the candles, whose stamp sits ~77 %
 * inside the textL hole, bottom-left, 99 CSS px in at 1440; and the near ends of roads 1, 3 and 5
 * at the hole's edges (road 3's stamp box reaches 22 px in at 16:9). From beat 4 every stamp is
 * outcome-inked, so the art pass saw road 0's green `TARGET HIT` print while the chart was still
 * climbing and the DOM RESULT row was dotted (art7 MAJOR #2 read it as the hero tape's `result.1`).
 * The hero's own `result.1` stamp does lie in the hole: all 16 points of its ring at 1920 x 1080,
 * 1366 x 768 and M4 at 390 x 844, and 7 of 16 at 1440 x 900, where it straddles the right edge
 * (ring x 1369-1422 against the edge at 1392); measured in page, $SCR/out/kitA8p/4b. ERRATA 10:40
 * therefore moves its reveal onto candle 31's snap, T 31.3-31.9, in chapters.ts (cam8's file: the
 * request is $SCR/out/kitA8p/req/cam8-result-reveal.patch). Until that lands RESULT_T0 is 32.7 and
 * no K4 or M4 frame of the hold prints it. So road 0 carries `ON RECORD` — the one stamp that is
 * not a result, the state of a call before its candles grade it — and the two TARGET HITs lie on roads 2 and 4, which no
 * key before the snap frames (road 2 past the tape's end on −x, road 4 behind the printer on +x).
 * Road 3 takes road 2's `EXPIRED`. Labels only: the six footprints, so every K0 / K6 / M6 rule
 * above, are unchanged; the set still carries all four outcomes and two TARGET HITs; the column
 * cap is unchanged (STOPPED OUT on 45 m still sets it). M6 now frames ON RECORD, STOPPED OUT and
 * TARGET HIT — three of the 6h legend's four, where it framed two. `oldRoads.test.ts` grades the
 * 4b frame through the shipped rig, with the r8 table as its positive control.
 *
 * ROWS 3 AND 5 MOVED (scene9 3d, ERRATA "K6h HUD safe zone"): at 6h row 5's STOPPED OUT stamp sat
 * under the top-right 280 x 40 CSS HUD zone (30-44 px into it at 1440 / 1920 / 1366 / 1280). Row 5
 * now lies at x 36.4, z 100.3, yaw 3.7 and row 3 at x 25.2, z 98.0, yaw 3.7 (row 3 makes room); the
 * stamp box now clears the zone by 28 / 27 / 7 / 20 px at those widths, measured in page at V 14.7
 * (scene9 t/k6s.js). Every rule above still passes in horizon.test.ts and oldRoads.test.ts.
 * Row 3 then stood 2.50 m off row 5, the closest pair in the table by a metre, and at 6h, where
 * both tapes and both stamps share the top right at 1366 / 1920, the two read as one crowded strip
 * (r1 checker POLISH). Row 3 now runs PARALLEL to row 5, 3.03 m off it along its whole length
 * (`polyGap`), its hero clearance 15.30 m (>= 14); `oldRoads.test.ts` pins the pair at >= 3 m.
 *
 * ROAD 0'S STAMP SLIDES 7 m TOWARD ITS FAR END (sceneF polish r1; the r18 art pass's carried K4
 * item). Centred, ON RECORD straddled the K4 hole's left edge through the whole 4b hold, so the
 * payoff frame and the K4-d still read 'N RECORD': its box ran 91 / 94 / 67 / 80 CSS px past the
 * edge at 1440 / 1920 / 1366 / 1280. It cannot go wholly OUT by sliding (that needs the centre
 * 14-15 m toward the near end, past the 44 m tape's own end), so it goes wholly IN: at `stampDz`
 * 7 the box clears the hole by >= 50 / 30 / 21 / 44 px across 4b, and it stays inside the 6h nav
 * hole (>= 80 / 85 / 60 / 71) and the 7b hole (>= 19 / 44 / 31 / 17, where centred it ran 34 / 4 /
 * 3 / 30). 7 rather than more: past ~8 m the stamp's far end walks toward the 7b frame's edge
 * (2 px at 10 m). Only the stamp moves (the footprint, so every K0 rule, is the table's), only
 * the desktop set's (the mobile column is 40 % of the tape and has no room to slide; M6 is
 * unchanged), and the folds keep clear of it where it now lies (`scoreLinesAt`): road 0 keeps
 * the near-end fold at −11 m, and the stamp covers the two it centred between. `oldRoads.test.ts`
 * grades all of it through the shipped rig.
 */
const TABLE: ReadonlyArray<{ x: number; z: number; len: number; yawDeg: number; label: OutcomeLabel; stampDz?: number }> = [
  { x: -25.9, z: 33.2, len: 44, yawDeg: 8.2, label: 'ON RECORD', stampDz: 7 },
  { x: 40.7, z: 22.2, len: 45, yawDeg: -10.5, label: 'STOPPED OUT' },
  { x: -27.2, z: 98.5, len: 75, yawDeg: -5.9, label: 'TARGET HIT' },
  { x: 25.2, z: 98.0, len: 50, yawDeg: 3.7, label: 'EXPIRED' },
  { x: 34.7, z: -14.4, len: 89, yawDeg: -8.8, label: 'TARGET HIT' },
  { x: 36.4, z: 100.3, len: 65, yawDeg: 3.7, label: 'STOPPED OUT' },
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
    stampDz: r.stampDz ?? 0,
  }));
}

/** Where road `r`'s stamp is centred down its length in `layout`: the table's slide on the desktop set, 0 on the column. */
export function stampCentre(r: { stampDz: number }, layout: StampLayout): number {
  return layout === 'along' ? r.stampDz : 0;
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
  /** The letters' cap height on the tape, metres. */
  capM: number;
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
 * How a stamp is set (ERRATA 2026-12-04 22:20 item 4). `'along'`: the label on one line down
 * the tape, upright at K6 (the desktop artboard). `'column'`: each letter turned 90° and the
 * letters stacked down the tape, upright at M6 (the mobile artboard).
 */
export type StampLayout = 'along' | 'column';

/**
 * The turn each glyph is drawn at in the canvas, radians (canvas y down). Along: the hand skew.
 * Column: −90°, so the glyph's right is the cell's +v (the road's +x, M6's screen right) and its
 * top the cell's −u (the road's near end, M6's screen top). `oldRoads.test.ts` reads these.
 */
export const GLYPH_TURN: Record<StampLayout, number> = {
  along: (IMPRINT_SKEW_DEG * Math.PI) / 180,
  column: -Math.PI / 2,
};

/**
 * Column: the gap between two letters of a word, and between two words, in cap heights. kitA6
 * polish r1: 0.22 → 0.14. At 0.22 a stencil cap (its own bridges already split it) and the gap
 * under it read as dotted vertical signage at M6, not as one word.
 */
export const COLUMN_LETTER_GAP = 0.14;
export const COLUMN_WORD_GAP = 0.9;
/** Column: no cap taller than this, metres (a ceiling only; the set's cap is `columnSetCap`). */
export const COLUMN_CAP_MAX_M = 3.2;
/**
 * The stamp's half length, as a share of its road (`stampHalfLength`). The along set keeps
 * 0.34. A column is a word stood on end, so its length is its size: kitA6 polish r1 lets it
 * run to 0.40 (80 % of the tape, a tear's 3 m and more clear at each end of the shortest road).
 */
export const STAMP_HALF_SHARE: Record<StampLayout, number> = { along: 0.34, column: 0.4 };
/** Column: the stamp's length, rule included, as a share of its half-length cap, so it is never squashed. */
export const COLUMN_LEN_SHARE = 0.95;

/** A column stamp's rows: one letter each, `null` for the gap between two words. */
export function columnGlyphs(label: OutcomeLabel): Array<string | null> {
  const out: Array<string | null> = [];
  label.split(' ').forEach((word, i) => {
    if (i > 0) out.push(null);
    out.push(...word.split(''));
  });
  return out;
}

/** A column's length in cap heights: every letter, a letter gap inside each word, a word gap between words. */
export function columnCaps(label: OutcomeLabel): number {
  const words = label.split(' ');
  const letters = words.reduce((n, w) => n + w.length, 0);
  return letters + (letters - words.length) * COLUMN_LETTER_GAP + (words.length - 1) * COLUMN_WORD_GAP;
}

/**
 * The column's size on a road `len` long whose widest glyph is `glyphW` cap heights wide: the
 * tallest cap at which the stamp (rule and inset included) is no longer than
 * COLUMN_LEN_SHARE of stampHalfLength's 2·STAMP_HALF_SHARE.column·len, no wider than
 * IMPRINT_ACROSS, and no taller than COLUMN_CAP_MAX_M. Pure; metres.
 */
export function columnFit(len: number, label: OutcomeLabel, glyphW: number): { capM: number; lenM: number; widthM: number } {
  const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;
  const byLen = (2 * STAMP_HALF_SHARE.column * len * COLUMN_LEN_SHARE - 2 * b) / columnCaps(label);
  const byWidth = (IMPRINT_ACROSS - 2 * b) / glyphW;
  return columnBox(label, Math.min(COLUMN_CAP_MAX_M, byLen, byWidth), glyphW);
}

/** A column set at cap `capM`: its length down the road and its width across, rule included. Metres. */
export function columnBox(label: OutcomeLabel, capM: number, glyphW: number): { capM: number; lenM: number; widthM: number } {
  const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;
  return { capM, lenM: columnCaps(label) * capM + 2 * b, widthM: glyphW * capM + 2 * b };
}

/**
 * ONE cap for the whole column set (kitA6 polish r1): the largest every road allows, i.e. the
 * smallest `columnFit`. Fitted road by road the caps ran 2.2–3 m, so the 89 m TARGET HIT's
 * letters stood a third taller than the 45 m STOPPED OUT's and the six did not read as one set
 * of rubber stamps. Pure; metres.
 */
export function columnSetCap(rows: ReadonlyArray<{ label: OutcomeLabel; len: number }>, glyphW: number): number {
  return Math.min(...rows.map((r) => columnFit(r.len, r.label, glyphW).capM));
}

/**
 * The mobile artboard, for a caller that does not say: DESIGN §9.1's `?mobile=1` or a viewport
 * under ARTBOARD_BREAKPOINT — `quality.ts`'s `detectMode` on the WebGL path (its reduced
 * branch never builds a road). `createOldRoads`'s third argument overrides it.
 */
export function mobileArtboard(): boolean {
  if (typeof window === 'undefined') return false;
  return readFlags().mobile || window.innerWidth < ARTBOARD_BREAKPOINT;
}

/**
 * Drop `frac` of the inked texels (alpha > 127) of an RGBA buffer, in place: value noise at
 * the glyph-stroke scale (`cell` px and cell/2 octaves; the atlas passes 10, where a stencil
 * stroke is ~30 texels) minus an EDGE term — the share of transparent texels in the 3 × 3
 * around it — so holes bite the outline first and the edges erode, the way a dry rubber stamp
 * prints, without eating a thin rule whole. The cut is the
 * score's `frac` quantile, so the dropped share is exact rather than tuned. Pure and
 * deterministic in `seed`, so vitest runs it with no canvas. Returns the share dropped.
 */
/** The k-th smallest value of `a` (0-based), in place (Hoare quickselect, median-of-three). */
export function kthSmallest(a: Float64Array, k: number): number {
  let lo = 0;
  let hi = a.length - 1;
  while (hi > lo) {
    const mid = (lo + hi) >>> 1;
    // median of three as the pivot
    if (a[mid] < a[lo]) { const t = a[mid]; a[mid] = a[lo]; a[lo] = t; }
    if (a[hi] < a[lo]) { const t = a[hi]; a[hi] = a[lo]; a[lo] = t; }
    if (a[hi] < a[mid]) { const t = a[hi]; a[hi] = a[mid]; a[mid] = t; }
    const pivot = a[mid];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < pivot) i += 1;
      while (a[j] > pivot) j -= 1;
      if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i += 1; j -= 1; }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else return a[k];
  }
  return a[k];
}

export function speckleAlpha(
  px: Uint8ClampedArray, w: number, h: number, seed: number, frac: number, cell = 6,
): number {
  const ink = new Uint8Array(w * h);
  let nInk = 0;
  for (let i = 0; i < w * h; i += 1) { ink[i] = px[i * 4 + 3] > 127 ? 1 : 0; nInk += ink[i]; }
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
  /**
   * The value-noise lattice, hashed ONCE per lattice point (sceneF r18, PERF18-F6: the speckle was
   * one of the boot's long tasks, four hashes per octave per inked texel). The lattice covers every
   * index `vnoise` can ask for at (x·s + ox, y·s + oy) on this w × h, so each value is the very
   * number `hash` returns there: the output is bit-for-bit the per-texel version's.
   */
  const lattice = (s: number, ox: number, oy: number) => {
    const ix0 = Math.floor(ox); const iy0 = Math.floor(oy);
    const nx = Math.floor((w - 1) * s + ox) - ix0 + 2;
    const ny = Math.floor((h - 1) * s + oy) - iy0 + 2;
    const t = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) t[j * nx + i] = hash(ix0 + i, iy0 + j);
    return (x: number, y: number): number => {
      const ix = Math.floor(x); const iy = Math.floor(y);
      const fx = x - ix; const fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
      const o = (iy - iy0) * nx + (ix - ix0);
      const a = t[o]; const b = t[o + 1]; const c = t[o + nx]; const d = t[o + nx + 1];
      return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    };
  };
  const n1 = lattice(1 / cell, 0, 0);
  const n2 = lattice(2 / cell, 17.3, 5.1);
  const idx = new Uint32Array(nInk);
  const score = new Float64Array(nInk);
  let n = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!ink[i]) continue;
      const x0 = Math.max(0, x - 1); const x1 = Math.min(w, x + 2);
      const y0 = Math.max(0, y - 1); const y1 = Math.min(h, y + 2);
      const clear = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      const edge = clear / ((x1 - x0) * (y1 - y0));
      idx[n] = i;
      score[n] = 0.65 * n1(x / cell, y / cell) + 0.35 * n2((2 * x) / cell + 17.3, (2 * y) / cell + 5.1) - 0.6 * edge;
      n += 1;
    }
  }
  if (n === 0 || frac <= 0) return 0;
  // The score's `frac` quantile: the k-th smallest, found by selection rather than a full sort.
  const cut = kthSmallest(Float64Array.from(score), Math.min(n - 1, Math.floor(frac * n)));
  let dropped = 0;
  for (let k = 0; k < n; k += 1) {
    if (score[k] < cut) { px[idx[k] * 4 + 3] = 0; dropped += 1; }
  }
  return dropped / n;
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
  rows: ReadonlyArray<{ label: OutcomeLabel; len?: number }>,
  layout: StampLayout = 'along',
): AtlasCell[] {
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  // ERRATA 2026-12-05 15:40 ("Canvas read-back warning"): the speckle reads the atlas back with
  // getImageData (`speckleAlpha`), on every redraw (`setRows`), so the context is created
  // `willReadFrequently` — a CPU-backed canvas, which also keeps the console on / clean.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('oldRoads: no 2d context for the imprint atlas');
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  const cw = ATLAS_W / ATLAS_COLS;
  const ch = ATLAS_H / ATLAS_ROWS;
  const a = (IMPRINT_SKEW_DEG * Math.PI) / 180;
  const c = Math.cos(a); const sn = Math.abs(Math.sin(a));
  const b = IMPRINT_RULE_INSET_M + IMPRINT_RULE_M;

  if (layout === 'column') return drawColumnAtlas(ctx, rows, cw, ch);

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
      capM: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / f.k,
    });
  });

  // The rubber stamp's speckle, over the whole atlas at once.
  const img = ctx.getImageData(0, 0, ATLAS_W, ATLAS_H);
  speckleAlpha(img.data, ATLAS_W, ATLAS_H, OLD_ROADS_SEED, IMPRINT_DROPOUT, 10);
  ctx.putImageData(img, 0, 0);
  return cells;
}

/** A road length for a column cell drawn without one (only a harness would): the longest road. */
const ROAD_L0_ATLAS = 90;

/**
 * The column set: every stamp's letters turned GLYPH_TURN.column and stacked along its cell's u
 * (which the patch lays down the road), inside one rule. Each cell box spans IMPRINT_ACROSS·k px
 * in v, exactly as an along stamp's does, so the shader's mapping is the same; the rule hugs the
 * letters inside it.
 *
 * kitA6 polish r1, so the six read as ONE set: one cap height for all six (`columnSetCap`), and
 * one px-per-metre `k` for all six cells, so every letter is the same texels; and the speckle
 * is cut at the glyph-stroke scale `speckleAlpha` documents (its cell a third of a stem), which
 * the along set's fixed 10 px meets and the column's narrower stems did not — 10 px holes in a
 * column stem broke its D into an O at M6.
 */
function drawColumnAtlas(
  ctx: CanvasRenderingContext2D,
  rows: ReadonlyArray<{ label: OutcomeLabel; len?: number }>,
  cw: number, ch: number,
): AtlasCell[] {
  ctx.font = canvasFont('stencil', 800, 100);
  const letters = [...new Set(rows.flatMap((r) => columnGlyphs(r.label)).filter((g): g is string => g !== null))];
  const ms = letters.map((g) => ctx.measureText(g));
  const cap100 = Math.max(...ms.map((m) => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
  const w100 = Math.max(...ms.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
  const iM = ctx.measureText('I');
  const stem100 = iM.actualBoundingBoxLeft + iM.actualBoundingBoxRight;
  const glyphW = w100 / cap100;
  const set = rows.map((r) => ({ label: r.label, len: r.len ?? ROAD_L0_ATLAS }));
  const capM = columnSetCap(set, glyphW);
  const boxes = set.map((r) => columnBox(r.label, capM, glyphW));
  // px per metre: the longest column fills its cell's width, IMPRINT_ACROSS the height, 8 px spare.
  const k = Math.min(...boxes.map((bx) => (cw - 16) / bx.lenM), (ch - 16) / IMPRINT_ACROSS);
  const capPx = capM * k;
  const size = (100 * capPx) / cap100;
  const off = (IMPRINT_RULE_INSET_M + IMPRINT_RULE_M / 2) * k;
  const wPx = (w100 * size) / 100;

  const cells = rows.map((r, i): AtlasCell => {
    const cx = (i % ATLAS_COLS) * cw + cw / 2;
    const cy = Math.floor(i / ATLAS_COLS) * ch + ch / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#FFFFFF';
    ctx.font = canvasFont('stencil', 800, size);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const colPx = columnCaps(r.label) * capPx;
    let x = -colPx / 2;
    let prevLetter = false;
    for (const g of columnGlyphs(r.label)) {
      if (g === null) { x += COLUMN_WORD_GAP * capPx; prevLetter = false; continue; }
      if (prevLetter) x += COLUMN_LETTER_GAP * capPx;
      const m = ctx.measureText(g);
      ctx.save();
      ctx.translate(x + capPx / 2, 0);
      ctx.rotate(GLYPH_TURN.column);
      // Ink box centred across the column; every cap on one baseline, the cap centred on the row.
      ctx.fillText(g, -(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 2 + m.actualBoundingBoxLeft, capPx / 2);
      ctx.restore();
      x += capPx;
      prevLetter = true;
    }
    // The rule, centred on its stroke, its OUTER edge b·k off the letters.
    ctx.lineWidth = IMPRINT_RULE_M * k;
    ctx.strokeRect(-colPx / 2 - off, -wPx / 2 - off, colPx + 2 * off, wPx + 2 * off);
    ctx.restore();

    const halfU = (boxes[i].lenM * k) / 2 + 2;
    const halfV = (IMPRINT_ACROSS * k) / 2 + 2;
    const x0 = cx - halfU; const x1 = cx + halfU;
    const y0 = cy - halfV; const y1 = cy + halfV;
    return {
      i,
      u0: x0 / ATLAS_W, v0: 1 - y1 / ATLAS_H, u1: x1 / ATLAS_W, v1: 1 - y0 / ATLAS_H,
      px: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      capM,
    };
  });

  const img = ctx.getImageData(0, 0, ATLAS_W, ATLAS_H);
  speckleAlpha(img.data, ATLAS_W, ATLAS_H, OLD_ROADS_SEED, IMPRINT_DROPOUT, speckleCell((stem100 * size) / 100));
  ctx.putImageData(img, 0, 0);
  return cells;
}

/**
 * `speckleAlpha`'s noise cell for a stem `stemPx` texels wide: a third of it, as the along
 * set's 10 px is a third of its ~30-texel stems. Never under 3 px (the noise's own octave is
 * cell / 2).
 */
export function speckleCell(stemPx: number): number {
  return Math.max(3, stemPx / 3);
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
 * (multiples of SCORE_PITCH from the near end, clear of both tears and of the stamp, which is
 * centred `stampDz` down the road).
 */
export function scoreLinesAt(len: number, stampHalfL: number, stampDz = 0): number[] {
  const out: number[] = [];
  for (let along = SCORE_PITCH; along < len; along += SCORE_PITCH) {
    const dz = along - len / 2;
    if (Math.min(along, len - along) < SCORE_END_CLEAR) continue;
    if (Math.abs(dz - stampDz) < stampHalfL + SCORE_STAMP_CLEAR) continue;
    out.push(dz);
  }
  return out;
}

/**
 * The stamp's half length along its road, from its atlas cell: never stretched, never over
 * `share` of the tape (STAMP_HALF_SHARE: 34 % for the along set, 40 % for the column set).
 */
export function stampHalfLength(len: number, cellPx: { w: number; h: number }, share: number = STAMP_HALF_SHARE.along): number {
  return Math.min((IMPRINT_ACROSS / 2) * (cellPx.w / cellPx.h), len * share);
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
  const vary = 'varying vec2 vRoadP;\nvarying vec3 vRoadDim;\nvarying vec4 vRoadCell;\nvarying vec3 vRoadInk;\nvarying float vRoadShow;\n';
  let vs = swap(vertexShader, 'vertexMain', `attribute vec3 aRoad;\nattribute vec4 aCell;\nattribute vec3 aInk;\nattribute float aShow;\n${vary}void main() {`);
  vs = swap(
    vs,
    'beginVertex',
    `#include <begin_vertex>
  // Each end moves in from ROAD_L0; nothing scales, so the tear keeps its depth.
  transformed.z += sign(position.z) * (aRoad.x - ${num(ROAD_L0)}) * 0.5;
  vRoadP = transformed.xz;
  vRoadDim = aRoad;
  vRoadCell = aCell;
  vRoadInk = aInk;
  vRoadShow = aShow;`,
  );
  const decl = `uniform sampler2D uRoadMap;\nuniform vec3 uRoadStandIn;\nuniform float uRoadOutcome;\nuniform vec3 uRoadLine;\n${vary}float gRoadEdge = 0.0;\n`;
  let fs = swap(fragmentShader, 'fragmentDecl', `${decl}${ROAD_PATCH_ANCHORS.fragmentDecl}`);
  fs = swap(
    fs,
    'paper',
    `vec3 lit_lin = uLit;
  {
    // --- the stamp: the atlas cell's u runs ALONG the tape (dz) and its v ACROSS it (dx), so the word reads down the road ---
    // (len, half length, centre dz): the stamp is centred vRoadDim.z down the road (stampCentre).
    float halfL = vRoadDim.y;
    float sDz = vRoadP.y - vRoadDim.z;
    vec2 q = vec2((sDz + halfL) / (2.0 * halfL), (vRoadP.x + ${num(IMPRINT_ACROSS / 2)}) / ${num(IMPRINT_ACROSS)});
    float inStamp = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    float ia = texture2D(uRoadMap, mix(vRoadCell.xy, vRoadCell.zw, clamp(q, 0.0, 1.0))).a;
    float aw = clamp(fwidth(ia) * 0.75, 0.03, 0.45);
    float stamp = inStamp * smoothstep(0.5 - aw, 0.5 + aw, ia) * vRoadShow;

    // --- the score lines: a fold every SCORE_PITCH m from the near end ---
    float along = vRoadP.y + 0.5 * vRoadDim.x;
    float inEnd = 0.5 * vRoadDim.x - abs(vRoadP.y);                 // metres in from the nominal end
    float mPerPx = max(length(vec2(dFdx(along), dFdy(along))), 1e-6);
    float foldPx = abs(fract(along / ${num(SCORE_PITCH)} + 0.5) - 0.5) * ${num(SCORE_PITCH)} / mPerPx;
    float fold = 1.0 - smoothstep(${num(WIDTH.prop * 0.5 - 0.5)}, ${num(WIDTH.prop * 0.5 + 0.5)}, foldPx);
    fold *= step(${num(SCORE_END_CLEAR)}, inEnd) * step(halfL + ${num(SCORE_STAMP_CLEAR)}, abs(sDz));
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
  /**
   * ERRATA 2026-12-04 22:20 item 4: set the stamps for the mobile artboard (letters stacked,
   * upright at M6) or the desktop one (one line, upright at K6). Redraws the atlas only: the
   * program and the draw are the same.
   */
  setArtboard(mobile: boolean): void;
  rows(): RoadRow[];
  /** The colour each stamp ink is drawn in RIGHT NOW, as sRGB hex, one per ink in table order. */
  inkNow(): string[];
  /**
   * ERRATA 2026-12-05 22:45 ("K4 slot"): print road `i`'s stamp (1) or leave its tape blank (0),
   * the tape, its folds and its cut edge unchanged. RoadWorld lifts roads 1 and 5's STOPPED OUT
   * for all of K4, cut to cut (`SLOT_STAMP_OFF`), where 5c's widening slot would show them.
   */
  setStampShown(i: number, shown: boolean): void;
  /** Which stamps are printed, table order. */
  stampsShown(): boolean[];
  state(): {
    outcomeInk: number; roads: number; draws: number; foothillDraws: number; triangles: number; minClearance: number;
    layout: StampLayout; capM: number[]; stampHalfL: number[]; stampDz: number[];
  };
}

export interface OldRoadsOpts {
  /** The mobile artboard (DESIGN §9.1). Omitted: `mobileArtboard()`. */
  mobile?: boolean;
}

/**
 * `(m, seed)` is `types.ts`'s frozen `CreateOldRoads`; the optional third argument is this
 * file's own, so the seam is unchanged and every existing caller still compiles.
 */
export const createOldRoads = ((m: Mats, seed: number, opts: OldRoadsOpts = {}): KitCOldRoadsProp => {
  const root = new THREE.Object3D();
  root.name = 'oldRoads';
  void lcg(OLD_ROADS_SEED ^ seed);   // the table is fixed; the seed selects nothing in §1.3
  // The tape's material is patched, so it is this file's own; `m` makes the foothill's paper.

  const rows = roadRows();
  let layout: StampLayout = (opts.mobile ?? mobileArtboard()) ? 'column' : 'along';

  // --- the imprint atlas --------------------------------------------------
  const canvas = document.createElement('canvas');
  let cells = drawImprintAtlas(canvas, rows, layout);
  const map = new THREE.CanvasTexture(canvas);
  map.name = 'oldRoads.atlas';
  map.colorSpace = THREE.SRGBColorSpace;
  filterDecal(map);                     // mips, trilinear, the renderer's max anisotropy (item 5)

  // --- the six tapes, their stamps, folds and cut edges: ONE instanced draw ---
  const geo = roadGeometry();
  const { material, uOutcome } = createRoadMaterial(map);
  const roads = new THREE.InstancedMesh(geo, material, ROAD_COUNT);
  roads.name = 'oldRoads.tapes';
  roads.castShadow = false;
  roads.receiveShadow = true;
  roads.userData.noOutline = true;      // the cut edge is drawn by the tape's own shader
  const aRoad = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 3), 3);
  const aCell = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 4), 4);
  const aInk = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT * 3), 3);
  // ERRATA 2026-12-05 22:45: a stamp can be lifted off its tape (`setStampShown`); 1 = printed.
  const aShow = new THREE.InstancedBufferAttribute(new Float32Array(ROAD_COUNT).fill(1), 1);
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
      aRoad.setXYZ(r.i, r.len, stampHalfLength(r.len, c.px, STAMP_HALF_SHARE[layout]), stampCentre(r, layout));
      aCell.setXYZW(r.i, c.u0, c.v0, c.u1, c.v1);
    }
    aRoad.needsUpdate = true;
    aCell.needsUpdate = true;
    // For a shot's --eval: which set is drawn, each stamp's cap height and half length, metres.
    roads.userData.stamp = { layout, capM: cells.map((c) => c.capM), halfL: rows.map((r) => aRoad.getY(r.i)), dz: rows.map((r) => aRoad.getZ(r.i)) };
  };
  writeCells();
  geo.setAttribute('aRoad', aRoad);
  geo.setAttribute('aCell', aCell);
  geo.setAttribute('aInk', aInk);
  geo.setAttribute('aShow', aShow);
  roads.computeBoundingSphere();
  root.add(roads);

  // ERRATA 2026-12-05 10:40 ("K4 middle band"): the hatched paper foothill under K4's spur. It
  // stands on the plain, so it has to draw in the MAIN scene, and of kitA's props this root is the
  // one there (horizon's root is the background pass). Its own mesh and material: see FOOTHILL.
  const foothill = createFoothill(m);
  root.add(foothill.mesh);

  // The atlas above is drawn at construction, which is BEFORE `ensureCanvasFonts()` resolves,
  // so `canvasFont('stencil', …)` can fall back to a system face for the first paint. Redraw
  // once the real face is in and re-upload. The ink boxes move when the metrics change, and
  // the stamps are sized FROM those boxes, so the cells have to be rewritten too.
  const redraw = () => {
    cells = drawImprintAtlas(canvas, rows, layout);
    map.needsUpdate = true;
    writeCells();
  };
  // sceneF r18 (PERF18-F6, the boot's long tasks): when the stencil face was already in at that
  // first draw (the construction above runs synchronously, so nothing loads in between), the
  // redraw would paint and speckle the same 2048 × 1024 atlas a second time. It runs only if the
  // first paint could have used a fallback face.
  const drewWithFace = typeof document !== 'undefined' && !!document.fonts
    && document.fonts.check(canvasFont('stencil', 800, 100));
  if (!drewWithFace) void ensureCanvasFonts().then(redraw);
  const setArtboard = (mobile: boolean) => {
    const next: StampLayout = mobile ? 'column' : 'along';
    if (next === layout) return;
    layout = next;
    redraw();
  };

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
    setArtboard,
    rows: () => rows.map((r) => ({ ...r })),
    setStampShown(i: number, shown: boolean) {
      const v = shown ? 1 : 0;
      if (i < 0 || i >= ROAD_COUNT || aShow.getX(i) === v) return;
      aShow.setX(i, v);
      aShow.needsUpdate = true;
    },
    stampsShown: () => rows.map((r) => aShow.getX(r.i) === 1),
    inkNow: () => inks.map((ink) => `#${violet.clone().lerp(new THREE.Color(ink), outcomeInk).getHexString().toUpperCase()}`),
    state: () => ({
      outcomeInk,
      roads: ROAD_COUNT,
      draws: 1,                         // tapes, stamps, folds and edges: one instanced call
      foothillDraws: 1,                 // the K4 foothill: one mesh, drawn for K4's camera only
      triangles: ((geo.index ? geo.index.count : 0) / 3) * ROAD_COUNT,
      minClearance: Math.min(...rows.map((r) => r.clearance)),
      layout,
      capM: cells.map((c) => c.capM),
      stampHalfL: rows.map((r) => stampHalfLength(r.len, cells[r.i].px, STAMP_HALF_SHARE[layout])),
      stampDz: rows.map((r) => stampCentre(r, layout)),
    }),
    dispose() {
      geo.dispose();
      foothill.dispose();
      roads.dispose();
      material.dispose();
      map.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateOldRoads;
