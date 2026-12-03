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
 * DESIGN §1.3's "fixed seed table", written out so it can be read rather than re-derived:
 * one row per road, the yaw small enough that six tapes read as a plain of calls and not as a
 * star. `x` alternates sides; `len` walks the 40–90 band; the labels cycle §4.10's four.
 */
const TABLE: ReadonlyArray<{ x: number; z: number; len: number; yawDeg: number; label: OutcomeLabel }> = [
  { x: -27.0, z: 38.0, len: 62, yawDeg: -7.0, label: 'TARGET HIT' },
  { x: 26.5, z: 52.0, len: 48, yawDeg: 5.5, label: 'STOPPED OUT' },
  { x: -34.0, z: 71.0, len: 86, yawDeg: 11.0, label: 'EXPIRED' },
  { x: 33.0, z: 24.0, len: 40, yawDeg: -12.5, label: 'ON RECORD' },
  // x −24.6 and not −23.5: at 74 m long and 3° of yaw the footprint reaches 5.932 m in x, and
  // −23.5 measured 13.269 m of clearance — inside §1.3's 14 m. Caught by `horizon.test.ts`.
  { x: -24.6, z: 96.0, len: 74, yawDeg: 3.0, label: 'TARGET HIT' },
  { x: 30.0, z: 84.0, len: 90, yawDeg: -4.0, label: 'STOPPED OUT' },
];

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

/** 6 cells in a 3 × 2 grid on one 1024² canvas: one word per road, white on alpha 0. */
export const ATLAS_W = 1024;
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

/**
 * Draw the six words and return each one's INK box.
 *
 * TextMetrics sign convention, and it is the one that has cost this build time before:
 * `actualBoundingBoxAscent` is positive UP from the baseline and `actualBoundingBoxDescent`
 * is positive DOWN from it. They are not two coordinates in one frame, so the ink box is
 * `top = baseline − ascent`, `bottom = baseline + descent`, and its height is
 * `ascent + descent`. A NEGATIVE descent is ink that stops above the baseline and must still
 * be added, not averaged.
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

  const cells: AtlasCell[] = [];
  rows.forEach((r, i) => {
    const cx = (i % ATLAS_COLS) * cw;
    const cy = Math.floor(i / ATLAS_COLS) * ch;
    const text = r.label;

    // One size per cell, chosen so the longest word still fits with a 12 px margin.
    let size = 132;
    ctx.font = canvasFont('stencil', 800, size);
    let mw = ctx.measureText(text).width;
    const avail = cw - 24;
    if (mw > avail) {
      size = Math.max(24, Math.floor((size * avail) / mw));
      ctx.font = canvasFont('stencil', 800, size);
      mw = ctx.measureText(text).width;
    }
    const mm = ctx.measureText(text);
    const baseX = cx + (cw - mw) / 2;
    const baseY = cy + ch / 2 + size * 0.34;

    ctx.save();
    ctx.fillStyle = '#FFFFFF';         // WHITE: the ink colour is the material's, not the map's
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // A stamp is never square to the paper. −7°, the same angle §4.9 presses `COPIED` at.
    ctx.translate(baseX + mw / 2, baseY);
    ctx.rotate((-7 * Math.PI) / 180);
    ctx.fillText(text, -mw / 2, 0);
    ctx.restore();

    // The ink box, from the metrics, with the −7° rotation's extra reach added.
    const ascent = mm.actualBoundingBoxAscent;
    const descent = mm.actualBoundingBoxDescent;
    const inkH = ascent + descent;                      // ascent UP + descent DOWN
    const a = (7 * Math.PI) / 180;
    const rotW = Math.cos(a) * mw + Math.sin(a) * inkH;
    const rotH = Math.sin(a) * mw + Math.cos(a) * inkH;
    const midY = baseY - ascent + inkH / 2;
    const x0 = Math.max(cx, baseX + mw / 2 - rotW / 2 - 2);
    const y0 = Math.max(cy, midY - rotH / 2 - 2);
    const x1 = Math.min(cx + cw, baseX + mw / 2 + rotW / 2 + 2);
    const y1 = Math.min(cy + ch, midY + rotH / 2 + 2);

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

  // --- the six tapes: ONE instanced draw -----------------------------------
  const plane = new THREE.PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);                 // lie flat, +Y up
  const roadMat = m.make({
    // §1.3 calls them "flat tapes", so the tape albedo (§1.8 `tape` #F3F0E8); the ink bite is
    // the ground row's 0.90, which `BITE.ground`'s own doc comment assigns to "ground, old
    // roads". Two tables, one surface, and this is what they jointly say.
    lit: '#F3F0E8',
    bite: BITE.ground,
    grain: GRAIN.paper,
  });
  const roads = new THREE.InstancedMesh(plane, roadMat, ROAD_COUNT);
  roads.name = 'oldRoads.tapes';
  roads.castShadow = false;
  roads.receiveShadow = true;
  {
    const mx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    rows.forEach((r) => {
      q.setFromAxisAngle(up, (r.yawDeg * Math.PI) / 180);
      mx.compose(
        new THREE.Vector3(r.x, ROAD_Y, r.z),
        q,
        new THREE.Vector3(ROAD_W, 1, r.len),
      );
      roads.setMatrixAt(r.i, mx);
    });
    roads.instanceMatrix.needsUpdate = true;
  }
  root.add(roads);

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
  const IMPRINT_ACROSS = ROAD_W * 0.55;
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
    let t = ROAD_COUNT * 2;                 // six instanced quads
    for (const g of groups) {
      const p = g.geo.getAttribute('position');
      t += p.count / 3;
    }
    return t;
  };

  const prop: KitCOldRoadsProp = {
    root,
    anchors: {} as OldRoadsProp['anchors'],
    outlines: null,
    setOutcomeInk,
    rows: () => rows.map((r) => ({ ...r })),
    inkNow: () => groups.map((g) => `#${g.mat.color.getHexString().toUpperCase()}`),
    state: () => ({
      outcomeInk,
      roads: ROAD_COUNT,
      draws: 1 + groups.length,
      triangles: triangles(),
      minClearance: Math.min(...rows.map((r) => r.clearance)),
    }),
    dispose() {
      plane.dispose();
      roads.dispose();
      for (const g of groups) { g.geo.dispose(); g.mat.dispose(); }
      groups.length = 0;
      map.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateOldRoads;
