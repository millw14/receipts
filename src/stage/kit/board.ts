/**
 * src/stage/kit/board.ts — THE MARK BOARD. Owner `kitB`. DESIGN §1.3, §4.7.
 *
 * ```
 * Panel   9.0 × 2.2 × 0.3, centre (0, 5.2, 28.8); posts 0.3 × 4.1 × 0.3 at x ±4.6
 * Flat    hinged at y 0, flat toward +Z until beat 3: 4 cm die-cut card in `stub`,
 *         uBite 0.74, NO cast shadow. Rises T 21.0–22.2, folds flat again T 27.0–27.6
 * Face    `printInk` with PAPER dot-matrix digits — 490 instanced dots, r 0.06
 * Row 1   `SOL-PERP  {mark}`              glyph h 1.00
 * Row 2   `PHOENIX MARK · SLOT {slot}`    glyph h 0.35
 * Table   5 × 7. `.` is ONE dot at column 3, row 7 (the baseline row); `:` is dots at
 *         column 3, rows 3 and 6. The board never prints `%`. Those two rows are its
 *         ONLY content, and there are no logos
 * Lock    T 24.6, a `--r-violet` bracket draws around the price over 0.4 path-s
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * THE COLUMN PITCH AND THE DOT RADIUS ARE DERIVED, BECAUSE §1.3's NUMBERS DO NOT CLOSE.
 *
 * Row 1 is 16 characters and row 2 is 29 (with the pinned `?shot=1` payload: a 6-character
 * mark and a 9-digit slot). A 5 × 7 glyph at a SQUARE dot pitch and a glyph height of 1.00 m
 * advances 6 pitch units = 1.00 m per character, so row 1 would be **16.0 m wide on a 9.0 m
 * board**; row 2 at 0.35 m would be 10.2 m. Both overflow, by 78 % and 13 %.
 *
 * What closes, and what §1.3's "490 instanced dots" independently confirms, is that the
 * CONTENT is right: 45 characters of 5 × 7 at the lit-dot density of this font is 490 dots to
 * within a dot or two, which is the figure §1.3 and §9.3 item 7 both print. So the glyph
 * HEIGHTS are kept — they are the numbers §1.3 states — and the column pitch is fitted to the
 * board's 8.6 m type area per row, giving a condensed dot face. The dot radius then follows
 * from the pitch: at a column pitch of 0.0905 m a dot of r 0.06 is 0.12 m across and the
 * dots in a word merge into a bar, so r is `0.42 × min(pitch)` and §1.3's 0.06 is read as a
 * cap. `metrics()` reports every derived figure for the record.
 * ---------------------------------------------------------------------------------------
 *
 * The 0.15 s per-dot re-burn of §4.7 ("the changed dots re-burn") is NOT implemented: the
 * frozen `setText(mark, slot)` carries no progress argument and `BoardProp` has no update
 * channel, so there is nowhere for a wall-clock animation to live. `setText` applies the new
 * digits immediately. Flagged in REQUESTS for `cam`/`road`.
 */
import * as THREE from 'three';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, THRESHOLD_PROP_DEG, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import type { BoardProp, CreateBoard, Mats } from '../types';

export const BOARD_Z = 28.8;
export const PANEL_W = 9.0;
export const PANEL_H = 2.2;
export const PANEL_D = 0.3;
export const PANEL_CY = 5.2;
export const POST_X = 4.6;
export const POST_W = 0.3;
export const POST_H = 4.1;
export const CARD_T = 0.04;

/** DESIGN §1.3's two glyph heights. */
export const ROW1_GLYPH_H = 1.0;
export const ROW2_GLYPH_H = 0.35;
/** DESIGN §1.3: dot radius, read as a cap — see the header. */
export const DOT_R_MAX = 0.06;
/** The type area: the 9.0 m panel less a 0.2 m margin each side. */
export const TYPE_W = PANEL_W - 0.4;
/** How far the paper dots stand in front of the `printInk` face. */
export const DOT_PROUD = 0.02;

const SOLID_LIT = '#D8D3CC';
const CARD_LIT = '#E6E1EC';
/** DESIGN §1.8: `printInk` `#201C2C`, L* 11.4 — the face the paper dots sit on. */
const FACE_LIT = '#201C2C';
/** DESIGN §5.1 `--r-violet` `#443493`, with §1.8's explicit shade for that albedo. */
const VIOLET_LIT = '#443493';
const VIOLET_SHADE = '#2A1F63';

/**
 * The 5 × 7 table. Row 1 is the top row and row 7 the baseline row, which is the numbering
 * §1.3 uses for `.` and `:`. Only the characters the two rows of §1.3 can contain are
 * defined; anything else renders as a blank cell and is counted by `metrics().unknown`.
 */
const FONT: Record<string, readonly string[]> = {
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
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
  // DESIGN §1.3: `.` is ONE dot at column 3, row 7.
  '.': ['.....', '.....', '.....', '.....', '.....', '.....', '..#..'],
  // DESIGN §1.3: `:` is dots at column 3, rows 3 and 6.
  ':': ['.....', '.....', '..#..', '.....', '.....', '..#..', '.....'],
  // The interpunct of row 2's `PHOENIX MARK · SLOT`, at the glyph's optical centre.
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'],
};

const COLS = 5;
const ROWS = 7;
/** 5 columns plus one of letterspacing. */
const ADVANCE_UNITS = COLS + 1;
/** Capacity: 60 characters of a fully lit 5 × 7 cell. Row 1 + row 2 use about 490 of it. */
const DOT_CAPACITY = 60 * COLS * ROWS;

export interface KitBBoardProp extends BoardProp {
  /** Every derived figure of the header, plus the live dot count and text. */
  metrics(): {
    row1: string; row2: string;
    dots: number; unknown: string[];
    row1Pitch: number; row1DotR: number; row1Width: number;
    row2Pitch: number; row2DotR: number; row2Width: number;
  };
  state(): { raise: number; lock: number; flat: boolean; solidVisible: boolean; cardVisible: boolean; hingeDeg: number };
}

/**
 * `satisfies CreateBoard` rather than `: CreateBoard`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createBoard = ((m: Mats): KitBBoardProp => {
  const root = new THREE.Object3D();
  root.name = 'board';
  root.position.set(0, 0, BOARD_Z);

  const hinge = new THREE.Object3D();
  hinge.name = 'board.hinge';
  root.add(hinge);

  const solid = new THREE.Object3D();
  solid.name = 'board.solid';
  hinge.add(solid);
  const card = new THREE.Object3D();
  card.name = 'board.card';
  hinge.add(card);

  const solidMat = m.make({ lit: SOLID_LIT, bite: BITE.structure, grain: GRAIN.clean });
  // RULED 2026-12-03 (ERRATA): the flat board is `BITE.diecut` 0.74.
  const cardMat = m.make({ lit: CARD_LIT, bite: BITE.diecut, grain: GRAIN.paper });
  /**
   * The face. `lit: printInk` at the structure bite rather than `unlit: true`: it is a
   * physical panel face and must take the sun's terminator like the panel it is part of —
   * §1.8's "unlit" column for `printInk` is about ink in a DECAL, which has no normal of its
   * own. Either reading gives a very dark face (L* 11.4 lit), which is the dot-matrix read.
   */
  const faceMat = m.make({ lit: FACE_LIT, bite: BITE.structure, grain: GRAIN.clean });
  const dotMat = m.make({ lit: CARD_LIT, bite: BITE.paper, grain: GRAIN.paper });
  const violetMat = m.make({ lit: VIOLET_LIT, shade: VIOLET_SHADE, grain: GRAIN.clean });

  const box = (
    w: number, h: number, d: number, at: [number, number, number],
    parent: THREE.Object3D, mat: THREE.Material, name: string,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.name = name;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const solidMeshes = [
    box(PANEL_W, PANEL_H, PANEL_D, [0, PANEL_CY, 0], solid, solidMat, 'board.panel'),
    box(POST_W, POST_H, POST_W, [-POST_X, POST_H / 2, 0], solid, solidMat, 'board.postL'),
    box(POST_W, POST_H, POST_W, [POST_X, POST_H / 2, 0], solid, solidMat, 'board.postR'),
  ];
  const cardMeshes = [
    box(PANEL_W, PANEL_H, CARD_T, [0, PANEL_CY, -CARD_T / 2], card, cardMat, 'board.cardPanel'),
    box(POST_W, POST_H, CARD_T, [-POST_X, POST_H / 2, -CARD_T / 2], card, cardMat, 'board.cardPostL'),
    box(POST_W, POST_H, CARD_T, [POST_X, POST_H / 2, -CARD_T / 2], card, cardMat, 'board.cardPostR'),
  ];

  // The printInk face, a thin plate on the panel's +Z side.
  const face = box(PANEL_W - 0.12, PANEL_H - 0.12, 0.02, [0, PANEL_CY, PANEL_D / 2 + 0.01], solid, faceMat, 'board.face');
  face.castShadow = false;
  const FACE_Z = PANEL_D / 2 + 0.02 + DOT_PROUD;

  // ---- the dot matrix ------------------------------------------------------------------
  // A disc, 8 segments, facing +Z. 8 triangles a dot; §9.3 item 7's instancing rule.
  const dotGeo = new THREE.CircleGeometry(1, 8);
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, DOT_CAPACITY);
  dots.name = 'board.dots';
  dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dots.castShadow = false;
  dots.receiveShadow = false;
  dots.count = 0;
  solid.add(dots);

  interface RowMetrics { pitch: number; dotR: number; width: number }
  // The absent-data state, in the only dashes a 5 × 7 dot table HAS. §5.8's `———,———,———`
  // is an em-dash string and the board's table defines no em dash and no comma (§1.3: those
  // two rows "are its only content"), so the hyphen cell stands in until `setText` lands.
  let row1Text = 'SOL-PERP  ---.--';
  let row2Text = 'PHOENIX MARK · SLOT ---------';
  let dotCount = 0;
  let unknown: string[] = [];
  let r1: RowMetrics = { pitch: 0, dotR: 0, width: 0 };
  let r2: RowMetrics = { pitch: 0, dotR: 0, width: 0 };
  /** Row 1's price span, in panel-local x, so the lock bracket knows what to bracket. */
  let priceSpan: [number, number] = [0, 0];

  const _mat4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();

  /** Lay one row out and write its lit dots into the instance buffer from `at`. */
  function layRow(text: string, glyphH: number, cy: number, at: number): { next: number; metrics: RowMetrics } {
    const n = text.length;
    const units = ADVANCE_UNITS * n - 1;          // no trailing letterspace
    const colPitch = units > 0 ? TYPE_W / units : 0;
    const rowPitch = glyphH / (ROWS - 1);
    const dotR = Math.min(DOT_R_MAX, 0.42 * Math.min(colPitch, rowPitch));
    const x0 = -TYPE_W / 2;
    let i = at;
    for (let c = 0; c < n; c += 1) {
      const glyph = FONT[text[c]];
      if (!glyph) {
        if (!unknown.includes(text[c])) unknown.push(text[c]);
        continue;
      }
      for (let r = 0; r < ROWS; r += 1) {
        for (let col = 0; col < COLS; col += 1) {
          if (glyph[r][col] !== '#') continue;
          if (i >= DOT_CAPACITY) continue;
          const x = x0 + (c * ADVANCE_UNITS + col) * colPitch + colPitch / 2;
          // Row 1 of the table is the TOP row, so y runs down from the glyph's cap height.
          const y = cy + glyphH / 2 - r * rowPitch;
          _p.set(x, y, FACE_Z);
          _s.set(dotR, dotR, 1);
          dots.setMatrixAt(i, _mat4.compose(_p, _q, _s));
          i += 1;
        }
      }
    }
    return { next: i, metrics: { pitch: colPitch, dotR, width: units * colPitch } };
  }

  function layout(): void {
    unknown = [];
    _q.identity();
    // Row 1's baseline sits above the panel's centre, row 2's below it, with the two glyph
    // heights of §1.3 and a 0.18 m leading between them inside the 2.2 m panel.
    const r1cy = PANEL_CY + 0.30;
    const r2cy = PANEL_CY - 0.62;
    const a = layRow(row1Text, ROW1_GLYPH_H, r1cy, 0);
    const b = layRow(row2Text, ROW2_GLYPH_H, r2cy, a.next);
    r1 = a.metrics;
    r2 = b.metrics;
    dotCount = b.next;
    dots.count = dotCount;
    dots.instanceMatrix.needsUpdate = true;

    // The price is everything after `SOL-PERP  ` in row 1 — what the lock bracket encloses.
    const priceFrom = row1Text.indexOf('  ') >= 0 ? row1Text.indexOf('  ') + 2 : 0;
    const x0 = -TYPE_W / 2;
    priceSpan = [
      x0 + priceFrom * ADVANCE_UNITS * r1.pitch - 0.10,
      x0 + (row1Text.length * ADVANCE_UNITS - 1) * r1.pitch + 0.10,
    ];
    applyLock();
  }

  // ---- the lock bracket ----------------------------------------------------------------
  // Two corner brackets in `--r-violet`, drawn on over 0.4 path-s: the uprights first, then
  // the arms. Each is three thin boxes authored at unit length and scaled by the progress,
  // which is what makes "draws around the price" a draw rather than a fade.
  const BR_T = 0.05;
  const brackets = new THREE.Object3D();
  brackets.name = 'board.lock';
  solid.add(brackets);
  const mkBar = (name: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, BR_T), violetMat);
    mesh.name = name;
    mesh.castShadow = false;
    brackets.add(mesh);
    return mesh;
  };
  const upL = mkBar('board.lock.upL');
  const upR = mkBar('board.lock.upR');
  const armTL = mkBar('board.lock.armTL');
  const armBL = mkBar('board.lock.armBL');
  const armTR = mkBar('board.lock.armTR');
  const armBR = mkBar('board.lock.armBR');

  let lock = 0;

  function applyLock(): void {
    const k = THREE.MathUtils.clamp(lock, 0, 1);
    brackets.visible = k > 0;
    if (k <= 0) return;
    const up = THREE.MathUtils.clamp(k / 0.6, 0, 1);
    const arm = THREE.MathUtils.clamp((k - 0.4) / 0.6, 0, 1);
    const h = ROW1_GLYPH_H + 0.28;
    const cy = PANEL_CY + 0.30;
    const armLen = 0.34;
    const z = FACE_Z + 0.01;

    upL.scale.set(BR_T, h * up, 1);
    upL.position.set(priceSpan[0], cy, z);
    upR.scale.set(BR_T, h * up, 1);
    upR.position.set(priceSpan[1], cy, z);

    const arms: Array<[THREE.Mesh, number, number]> = [
      [armTL, priceSpan[0], cy + h / 2],
      [armBL, priceSpan[0], cy - h / 2],
      [armTR, priceSpan[1], cy + h / 2],
      [armBR, priceSpan[1], cy - h / 2],
    ];
    for (const [mesh, x, y] of arms) {
      const dir = x < 0 ? 1 : -1;
      mesh.scale.set(armLen * arm, BR_T, 1);
      mesh.position.set(x + (dir * armLen * arm) / 2, y, z);
      mesh.visible = arm > 0;
    }
  }

  // ---- outlines -------------------------------------------------------------------------
  function mergedOutline(meshes: THREE.Mesh[], parent: THREE.Object3D, name: string): LineSegments2 {
    const pts: number[] = [];
    const v = new THREE.Vector3();
    for (const mesh of meshes) {
      const edges = new THREE.EdgesGeometry(mesh.geometry, THRESHOLD_PROP_DEG);
      const a = edges.attributes.position;
      for (let i = 0; i < a.count; i += 1) {
        v.fromBufferAttribute(a, i).add(mesh.position);
        pts.push(v.x, v.y, v.z);
      }
      edges.dispose();
    }
    const geo = new LineSegmentsGeometry().setPositions(pts);
    const lines = new LineSegments2(geo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
    lines.name = name;
    lines.renderOrder = 1;
    parent.add(lines);
    return lines;
  }
  const solidLines = mergedOutline(solidMeshes, solid, 'board.outline.solid');
  const cardLines = mergedOutline(cardMeshes, card, 'board.outline.card');

  // ---- anchors ---------------------------------------------------------------------------
  const anchorAt = (name: string, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `board.${name}`;
    o.position.set(at[0], at[1], at[2]);
    hinge.add(o);
    return o;
  };
  const center = anchorAt('center', [0, PANEL_CY, 0]);
  const L = anchorAt('L', [-4.5, PANEL_CY, 0]);
  const R = anchorAt('R', [4.5, PANEL_CY, 0]);
  /** DESIGN §1.3: the plumb hangs from (2.4, 4.1, 28.8) — the panel's lower edge. */
  const plumbTop = anchorAt('plumbTop', [2.4, POST_H, 0]);

  // ---- state -----------------------------------------------------------------------------
  let raise = 0;

  const setRaise = (k: number): void => {
    raise = THREE.MathUtils.clamp(k, 0, 1);
    const flat = raise <= 0;
    // The same hinge convention as the gate: +90° lays it down the road, toward +Z.
    hinge.rotation.x = (1 - raise) * (Math.PI / 2);
    hinge.updateMatrix();
    solid.visible = !flat;
    card.visible = flat;
    for (const mesh of solidMeshes) mesh.castShadow = !flat;
    for (const mesh of cardMeshes) mesh.castShadow = false;
  };

  layout();
  setRaise(0);

  const prop: KitBBoardProp = {
    root,
    anchors: { center, L, R, plumbTop },
    outlines: solidLines,
    setRaise,
    setText(mark: string, slot: string) {
      row1Text = `SOL-PERP  ${mark}`;
      row2Text = `PHOENIX MARK · SLOT ${slot}`;
      layout();
    },
    setLock(k: number) {
      lock = THREE.MathUtils.clamp(k, 0, 1);
      applyLock();
    },
    metrics() {
      return {
        row1: row1Text, row2: row2Text, dots: dotCount, unknown: [...unknown],
        row1Pitch: r1.pitch, row1DotR: r1.dotR, row1Width: r1.width,
        row2Pitch: r2.pitch, row2DotR: r2.dotR, row2Width: r2.width,
      };
    },
    state() {
      return {
        raise, lock, flat: raise <= 0,
        solidVisible: solid.visible, cardVisible: card.visible,
        hingeDeg: THREE.MathUtils.radToDeg(hinge.rotation.x),
      };
    },
    dispose() {
      for (const mesh of [...solidMeshes, ...cardMeshes, face]) mesh.geometry.dispose();
      for (const mesh of [upL, upR, armTL, armBL, armTR, armBR]) mesh.geometry.dispose();
      dotGeo.dispose();
      dots.dispose();
      solidLines.geometry.dispose();
      cardLines.geometry.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateBoard;
