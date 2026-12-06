/**
 * src/stage/kit/board.ts — THE MARK BOARD. Owner `kitB`. DESIGN §1.3, §4.7.
 *
 * ```
 * Panel   9.0 × 2.2 × 0.3, centre (0, 5.2, 28.8); posts 0.3 × 4.1 × 0.3 at x ±4.6
 * Flat    hinged at y 0, flat toward +Z until beat 3: 4 cm die-cut card in `stub`,
 *         uBite 0.74, NO cast shadow. Rises T 21.0–22.2, folds flat again T 27.0–27.6
 * Face    `printInk` with PAPER dot-matrix digits — 490 instanced dots, r 0.06
 * Row 1   `SOL-PERP  {mark}`              glyph h 1.00
 * Row 2   `PHOENIX MARK · SLOT {slot}`    glyph h 0.35 — `EXAMPLE · ENTRY MARK` on the example
 *         call's data (ERRATA 2026-12-04 18:15; `setData`, kit/example.ts)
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
 *
 * Row 2 is fitted to §1.3's 29 glyphs, not to its own length (`ROW2_PITCH_GLYPHS`): a shorter
 * row keeps the 29-glyph pitch and is centred, so the example's 20-glyph row does not print at a
 * wider face than the live board's (kit5 polish).
 * ---------------------------------------------------------------------------------------
 *
 * The 0.15 s per-dot re-burn of §4.7 ("the changed dots re-burn") is NOT implemented: the
 * frozen `setText(mark, slot)` carries no progress argument and `BoardProp` has no update
 * channel, so there is nowhere for a wall-clock animation to live. `setText` applies the new
 * digits immediately. Flagged in REQUESTS for `cam`/`road`.
 *
 * ---------------------------------------------------------------------------------------
 * THREE DRAWS STANDING, TWO FLAT (kitB4, ERRATA 2026-12-04 04:37: board ≤ 3). Panel, posts,
 * feet tabs, the `printInk` face and the six `--r-violet` lock bars are ONE mesh with a paper
 * per vertex on a white `uLit` (`gate.ts`'s `mergeParts`); the lock bars are rewritten in
 * place by `setLock`, which is the same "scaled bar" draw-on as before, done on the CPU. The
 * 490 dots stay one instanced mesh; every cut and score is one `PaperLines`. The flat card is
 * one mesh and one line. The bars now take the shade LAW at the structure bite (`#3D2E8C`)
 * instead of §1.8's explicit `#2A1F63`: one draw cannot carry two shade rules, and the bracket
 * is drawn at T 24.6, when the sun stands in front of the board (its +Z face is lit).
 *
 * CUT PAPER (kitB4, ERRATA 2026-12-04 04:41). The face is 0.12 m shorter, and the paper
 * above and below it carries a dashed form rule, the way the DOM cards rule a block off — in
 * `world.ink` while its face is lit and `--r-dot` while it is shaded (gate.ts `SCORE_LIT_HEX`:
 * `--r-dot` alone was 10 L* under the lit paper, a hairline at K3); each post
 * has a dashed fold score down its face and stands on a glue tab, and the flat card shows the
 * posts' fold lines at their feet.
 */
import * as THREE from 'three';
import { BITE, GRAIN, createInkPaperMaterial } from '../materials/InkPaperMaterial';
import type { BoardProp, CreateBoard, IntroData, Mats } from '../types';
import { EXAMPLE_MARK_LINE, isExampleData } from './example';
import { DOT_DIGITS, PaperLines, at, fadingPaperLineMaterial, mergeParts, tabGeometry, tabLines, TAB_T } from './gate';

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
/**
 * Row 2's pitch is the one §1.3's own row sets: `PHOENIX MARK · SLOT {slot}` with a 9-digit slot
 * is 29 glyphs fitted to TYPE_W. A shorter row 2 (the example's `EXAMPLE · ENTRY MARK`, 20 glyphs)
 * keeps that pitch and is centred, instead of being stretched 45 % wider than every live board
 * (kit5 polish, verifier visual note "board row 2 pitch"). A longer one is fitted to TYPE_W.
 */
export const ROW2_PITCH_GLYPHS = 29;
/** DESIGN §1.3: dot radius, read as a cap — see the header. */
export const DOT_R_MAX = 0.06;
/** The type area: the 9.0 m panel less a 0.2 m margin each side. */
export const TYPE_W = PANEL_W - 0.4;
/** How far the paper dots stand in front of the `printInk` face. */
export const DOT_PROUD = 0.02;
/**
 * The `printInk` face. As wide as before (the lock bracket's uprights stand 0.1 m outside the
 * price, at x ±4.40, and must stay on it), but 0.12 m shorter, so the paper above and below it
 * carries the dashed form rules.
 */
export const FACE_W = PANEL_W - 0.12;
export const FACE_H = PANEL_H - 0.24;
/** Where the dashed form rules run, in from the panel's top and bottom edge. */
export const RULE_INSET = 0.06;
/** The glue tab each post stands on. */
export const POST_TAB_D = 0.36;
export const POST_TAB_TIP = 0.2;

const SOLID_LIT = '#D8D3CC';
const CARD_LIT = '#E6E1EC';
/** DESIGN §1.8: `printInk` `#201C2C`, L* 11.4 — the face the paper dots sit on. */
const FACE_LIT = '#201C2C';
/**
 * DESIGN §5.1 `--r-violet` `#443493`. Merged into the solid mesh as a vertex colour, so it takes
 * the shade LAW (`#3D2E8C` at the structure bite) and no longer §1.8's explicit `#2A1F63`; see
 * the header.
 */
const VIOLET_LIT = '#443493';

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
  // ERRATA 2026-12-04 18:15's `EXAMPLE · ENTRY MARK` is the only row with a Y.
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  // The digits and the hyphen are the gate counter's table (gate.ts `DOT_DIGITS`): one source.
  ...DOT_DIGITS,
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
  /**
   * Both rows from one payload (`pushData` routes `world.setData` here). On the example call's
   * data (kit/example.ts `isExampleData`) row 2 is `EXAMPLE · ENTRY MARK`, never `PHOENIX MARK ·
   * SLOT <live slot>` under the example's price (ERRATA 2026-12-04 18:15); on live data it is
   * §1.3's row. The frozen `setText(mark, slot)` keeps whichever the last `setData` chose.
   */
  setData(d: IntroData): void;
  /** True while row 2 is the example's line. */
  readonly example: boolean;
  /**
   * The flat card's presence, 0 → 1, as an ordered dither on the card and its cut lines (ERRATA
   * 2026-12-04 14:55: the flat board fades in over T 20.7 → 21.0). The standing board ignores it.
   */
  setFade(k: number): void;
  readonly fade: number;
  /** Every derived figure of the header, plus the live dot count and text. */
  metrics(): {
    row1: string; row2: string;
    dots: number; unknown: string[];
    row1Pitch: number; row1DotR: number; row1Width: number;
    row2Pitch: number; row2DotR: number; row2Width: number;
    /** Row 2's left edge, in panel-local x: `-row2Width / 2`, centred (kit5 polish). */
    row2X0: number;
    /** The lock pair's two uprights, panel-local x: centred on `priceInk` (scene10). */
    lockSpan: [number, number];
    /** The price's ink (outermost lit dots' edges) and its glyph-advance span ± 0.10 m. */
    priceInk: [number, number];
    priceAdvance: [number, number];
  };
  state(): {
    raise: number; lock: number; flat: boolean; solidVisible: boolean; cardVisible: boolean; hingeDeg: number;
    /** Visible draw objects in the current state (kitB4: ≤ 3), and each state's line segments. */
    draws: number; segments: { solid: number; card: number };
  };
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

  // RULED 2026-12-03 (ERRATA): the flat board is `BITE.diecut` 0.74. Its OWN material (kit5): the
  // cached `m.make` one is the gate card's too, and each card fades in at its own T (`setFade`).
  const cardMat = createInkPaperMaterial({ lit: CARD_LIT, bite: BITE.diecut, grain: GRAIN.paper });
  const dotMat = m.make({ lit: CARD_LIT, bite: BITE.paper, grain: GRAIN.paper });
  /**
   * The standing board's ONE material: white `uLit` × a paper per vertex. Made directly rather
   * than through `m.make`, because it turns `vertexColors` on and `m.make` would hand back a
   * material other props share; the prop disposes it. The face is `printInk` at the structure
   * bite rather than `unlit: true`: it is a physical panel face and must take the sun's
   * terminator like the panel it is part of — §1.8's "unlit" column for `printInk` is about
   * ink in a DECAL, which has no normal of its own.
   */
  const solidMat = createInkPaperMaterial({ lit: '#ffffff', bite: BITE.structure, grain: GRAIN.clean });
  solidMat.vertexColors = true;

  const panelGeo = new THREE.BoxGeometry(PANEL_W, PANEL_H, PANEL_D);
  const postGeo = new THREE.BoxGeometry(POST_W, POST_H, POST_W);
  const faceGeo = new THREE.BoxGeometry(FACE_W, FACE_H, 0.02);
  const tabGeo = tabGeometry(POST_W, POST_TAB_TIP, POST_TAB_D, TAB_T);
  const barGeo = new THREE.BoxGeometry(1, 1, 1);
  const FACE_Z = PANEL_D / 2 + 0.02 + DOT_PROUD;

  // ---- the lock bracket's six bars: the LAST 6 × 36 vertices of the merged mesh ----------
  // Two corner brackets in `--r-violet`, drawn on over 0.4 path-s: the uprights first, then
  // the arms. Each is a unit box rewritten at its scaled size by `applyLock`, which is what
  // makes "draws around the price" a draw rather than a fade. A hidden bar is collapsed to
  // its centre: zero-area triangles, which rasterise nothing.
  const BR_T = 0.05;
  const BAR_NAMES = ['upL', 'upR', 'armTL', 'armBL', 'armTR', 'armBR'] as const;
  const barTemplate = (barGeo.toNonIndexed().attributes.position.array as Float32Array).slice();
  const BAR_VERTS = barTemplate.length / 3;

  const solidGeo = mergeParts([
    { geo: panelGeo, at: at(0, PANEL_CY, 0), color: SOLID_LIT },
    { geo: postGeo, at: at(-POST_X, POST_H / 2, 0), color: SOLID_LIT },
    { geo: postGeo, at: at(POST_X, POST_H / 2, 0), color: SOLID_LIT },
    { geo: tabGeo, at: at(-POST_X, 0, POST_W / 2), color: SOLID_LIT },
    { geo: tabGeo, at: at(POST_X, 0, POST_W / 2), color: SOLID_LIT },
    { geo: faceGeo, at: at(0, PANEL_CY, PANEL_D / 2 + 0.01), color: FACE_LIT },
    ...BAR_NAMES.map(() => ({ geo: barGeo, at: new THREE.Matrix4().makeScale(0, 0, 0), color: VIOLET_LIT })),
  ]);
  const BAR0 = solidGeo.attributes.position.count - BAR_NAMES.length * BAR_VERTS;
  const solidMesh = new THREE.Mesh(solidGeo, solidMat);
  solidMesh.name = 'board.solidMesh';
  solidMesh.receiveShadow = true;
  solid.add(solidMesh);

  /** Write bar `b` as a box of size (sx, sy, BR_T) centred at (x, y, z); size 0 hides it. */
  function writeBar(b: number, sx: number, sy: number, x: number, y: number, z: number): void {
    const P = solidGeo.attributes.position;
    const sz = sx > 0 && sy > 0 ? BR_T : 0;
    for (let i = 0; i < BAR_VERTS; i += 1) {
      P.setXYZ(
        BAR0 + b * BAR_VERTS + i,
        x + barTemplate[i * 3] * sx,
        y + barTemplate[i * 3 + 1] * sy,
        z + barTemplate[i * 3 + 2] * sz,
      );
    }
    P.needsUpdate = true;
  }

  // ---- the solid's lines: cuts in ink, scores and the form rule dashed --------------------
  const SL = new PaperLines();
  SL.edges(panelGeo, at(0, PANEL_CY, 0));
  SL.edges(postGeo, at(-POST_X, POST_H / 2, 0));
  SL.edges(postGeo, at(POST_X, POST_H / 2, 0));
  for (const x of [-POST_X, POST_X]) {
    tabLines(SL, x, POST_W / 2, 1, POST_W, POST_TAB_TIP, POST_TAB_D, TAB_T);
    // The post's fold score, down the middle of its front and back face.
    for (const z of [POST_W / 2, -POST_W / 2]) SL.dash([x, 0.22, z], [x, POST_H - 0.12, z], [0, 0, Math.sign(z)]);
  }
  {
    // The form rules: dashed, in the paper margin above and below the face, as the DOM
    // cards rule a block off (`border-bottom: 1px dashed`).
    const zr = PANEL_D / 2 + 0.002;
    const x0 = -PANEL_W / 2 + 0.12;
    const x1 = PANEL_W / 2 - 0.12;
    const y0 = PANEL_CY - PANEL_H / 2 + RULE_INSET;
    const y1 = PANEL_CY + PANEL_H / 2 - RULE_INSET;
    SL.dash([x0, y0, zr], [x1, y0, zr], [0, 0, 1]);
    SL.dash([x1, y1, zr], [x0, y1, zr], [0, 0, 1]);
  }
  const solidLines = SL.build('board.outline.solid');
  solid.add(solidLines);

  // ---- the flat card: ONE mesh and its lines -----------------------------------------------
  const cardPanelGeo = new THREE.BoxGeometry(PANEL_W, PANEL_H, CARD_T);
  const cardPostGeo = new THREE.BoxGeometry(POST_W, POST_H, CARD_T);
  const cardParts: Array<[THREE.BufferGeometry, THREE.Matrix4]> = [
    [cardPanelGeo, at(0, PANEL_CY, -CARD_T / 2)],
    [cardPostGeo, at(-POST_X, POST_H / 2, -CARD_T / 2)],
    [cardPostGeo, at(POST_X, POST_H / 2, -CARD_T / 2)],
  ];
  const cardGeo = mergeParts(cardParts.map(([geo, a]) => ({ geo, at: a, color: '#ffffff' })));
  cardGeo.deleteAttribute('color');
  const cardMesh = new THREE.Mesh(cardGeo, cardMat);
  cardMesh.name = 'board.cardMesh';
  cardMesh.receiveShadow = true;
  cardMesh.castShadow = false;
  card.add(cardMesh);
  const CL = new PaperLines();
  for (const [geo, a] of cardParts) CL.edges(geo, a);
  // On the card's UP face, local −z under the hinge's +90° (kitB4 polish: was local +z, underneath).
  const zUp = -CARD_T - 0.001;
  for (const x of [-POST_X, POST_X]) CL.dash([x - POST_W / 2, 0.02, zUp], [x + POST_W / 2, 0.02, zUp], [0, 0, -1], 0.1, 0.07);
  const cardLineMat = fadingPaperLineMaterial();
  const cardLines = CL.build('board.outline.card', cardLineMat);
  card.add(cardLines);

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

  interface RowMetrics { pitch: number; dotR: number; width: number; x0: number }
  // The absent-data state, in the only dashes a 5 × 7 dot table HAS. §5.8's `———,———,———`
  // is an em-dash string and the board's table defines no em dash and no comma (§1.3: those
  // two rows "are its only content"), so the hyphen cell stands in until `setText` lands.
  let row1Text = 'SOL-PERP  ---.--';
  let row2Text = 'PHOENIX MARK · SLOT ---------';
  /** ERRATA 18:15: row 2 says it is the example while the world shows the example call. */
  let example = false;
  let dotCount = 0;
  let unknown: string[] = [];
  let r1: RowMetrics = { pitch: 0, dotR: 0, width: 0, x0: 0 };
  let r2: RowMetrics = { pitch: 0, dotR: 0, width: 0, x0: 0 };
  /** Row 1's price span, in panel-local x, so the lock bracket knows what to bracket. */
  let priceSpan: [number, number] = [0, 0];
  /** The price's glyph-advance span (± 0.10 m) and its INK extent (outer dot edges), panel-local x. */
  let advanceSpan: [number, number] = [0, 0];
  let priceInk: [number, number] = [0, 0];

  const _mat4 = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _p = new THREE.Vector3();

  /** Lay one row out and write its lit dots into the instance buffer from `at`. */
  function layRow(
    text: string, glyphH: number, cy: number, at: number, pitchGlyphs = 0,
  ): { next: number; metrics: RowMetrics } {
    const n = text.length;
    const units = ADVANCE_UNITS * n - 1;          // no trailing letterspace
    // The pitch is fitted to `max(n, pitchGlyphs)` glyphs; a shorter line keeps that pitch and
    // is centred (row 2: ROW2_PITCH_GLYPHS, see the header). Row 1 passes 0: fitted and flush left.
    const fitUnits = ADVANCE_UNITS * Math.max(n, pitchGlyphs) - 1;
    const colPitch = fitUnits > 0 ? TYPE_W / fitUnits : 0;
    const rowPitch = glyphH / (ROWS - 1);
    const dotR = Math.min(DOT_R_MAX, 0.42 * Math.min(colPitch, rowPitch));
    const x0 = pitchGlyphs > 0 ? -(units * colPitch) / 2 : -TYPE_W / 2;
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
    return { next: i, metrics: { pitch: colPitch, dotR, width: units * colPitch, x0 } };
  }

  function layout(): void {
    unknown = [];
    _q.identity();
    // Row 1's baseline sits above the panel's centre, row 2's below it, with the two glyph
    // heights of §1.3 and a 0.18 m leading between them inside the 2.2 m panel.
    const r1cy = PANEL_CY + 0.30;
    const r2cy = PANEL_CY - 0.62;
    const a = layRow(row1Text, ROW1_GLYPH_H, r1cy, 0);
    const b = layRow(row2Text, ROW2_GLYPH_H, r2cy, a.next, ROW2_PITCH_GLYPHS);
    r1 = a.metrics;
    r2 = b.metrics;
    dotCount = b.next;
    dots.count = dotCount;
    dots.instanceMatrix.needsUpdate = true;

    // The price is everything after `SOL-PERP  ` in row 1 — what the lock bracket encloses.
    const priceFrom = row1Text.indexOf('  ') >= 0 ? row1Text.indexOf('  ') + 2 : 0;
    const x0 = -TYPE_W / 2;
    advanceSpan = [
      x0 + priceFrom * ADVANCE_UNITS * r1.pitch - 0.10,
      x0 + (row1Text.length * ADVANCE_UNITS - 1) * r1.pitch + 0.10,
    ];
    // scene10 (POLISH K3): the pair is CENTRED ON THE PRICE'S INK, not its advance. The advance
    // runs from the first glyph's column 0 to the last glyph's column 4, but a price's ink rarely
    // fills both: a leading `7` or `4` or a trailing `0` / `1` inks fewer outer columns on one side
    // than the other, so the old pair stood off-centre by up to a column's pitch. The ink is the
    // outermost lit dot's EDGE on each side (centre ± dotR), from the same glyph table `layRow`
    // lights; the pair keeps the advance span's width, so only its centre moves.
    let inkL = Infinity; let inkR = -Infinity;
    for (let c = priceFrom; c < row1Text.length; c += 1) {
      const glyph = FONT[row1Text[c]];
      if (!glyph) continue;
      for (let r = 0; r < ROWS; r += 1) {
        for (let col = 0; col < COLS; col += 1) {
          if (glyph[r][col] !== '#') continue;
          const x = x0 + (c * ADVANCE_UNITS + col) * r1.pitch + r1.pitch / 2;
          inkL = Math.min(inkL, x - r1.dotR);
          inkR = Math.max(inkR, x + r1.dotR);
        }
      }
    }
    priceInk = Number.isFinite(inkL) ? [inkL, inkR] : [advanceSpan[0] + 0.10, advanceSpan[1] - 0.10];
    const half = (advanceSpan[1] - advanceSpan[0]) / 2;
    const mid = (priceInk[0] + priceInk[1]) / 2;
    priceSpan = [mid - half, mid + half];
    applyLock();
  }

  // ---- the lock bracket ----------------------------------------------------------------
  let lock = 0;

  function applyLock(): void {
    const k = THREE.MathUtils.clamp(lock, 0, 1);
    if (k <= 0) {
      for (let b = 0; b < BAR_NAMES.length; b += 1) writeBar(b, 0, 0, 0, 0, 0);
      return;
    }
    const up = THREE.MathUtils.clamp(k / 0.6, 0, 1);
    const arm = THREE.MathUtils.clamp((k - 0.4) / 0.6, 0, 1);
    const h = ROW1_GLYPH_H + 0.28;
    const cy = PANEL_CY + 0.30;
    const armLen = 0.34;
    const z = FACE_Z + 0.01;

    writeBar(0, BR_T, h * up, priceSpan[0], cy, z);
    writeBar(1, BR_T, h * up, priceSpan[1], cy, z);
    const arms: Array<[number, number]> = [
      [priceSpan[0], cy + h / 2],
      [priceSpan[0], cy - h / 2],
      [priceSpan[1], cy + h / 2],
      [priceSpan[1], cy - h / 2],
    ];
    // Each arm points INWARD, toward the pair's own centre, so the pair reads `[ price ]`. The
    // direction is taken against the lock's centre, not panel x 0: the price sits right of the
    // panel's centre, so both uprights are at x > 0 and a sign-of-x test turned the left arms
    // outward (`] price ]`, scene10 polish).
    const cx = (priceSpan[0] + priceSpan[1]) / 2;
    arms.forEach(([x, y], j) => {
      const dir = x < cx ? 1 : -1;
      writeBar(2 + j, armLen * arm, BR_T, x + (dir * armLen * arm) / 2, y, z);
    });
  }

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
    solidMesh.castShadow = !flat;
  };

  layout();
  setRaise(0);

  let fade = 1;
  const prop: KitBBoardProp = {
    root,
    anchors: { center, L, R, plumbTop },
    outlines: solidLines,
    setRaise,
    setFade(k: number) {
      fade = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 1, 0, 1);
      cardMat.uniforms.uDither.value = fade;
      cardLineMat.uniforms.uFade.value = fade;
    },
    get fade() { return fade; },
    setText(mark: string, slot: string) {
      row1Text = `SOL-PERP  ${mark}`;
      row2Text = example ? EXAMPLE_MARK_LINE : `PHOENIX MARK · SLOT ${slot}`;
      layout();
    },
    setData(d: IntroData) {
      example = isExampleData(d);
      // The 5 × 7 table has no comma: the slot goes in ungrouped.
      prop.setText(d.solMark.toFixed(2), String(d.slot));
    },
    get example() { return example; },
    setLock(k: number) {
      lock = THREE.MathUtils.clamp(k, 0, 1);
      applyLock();
    },
    metrics() {
      return {
        row1: row1Text, row2: row2Text, dots: dotCount, unknown: [...unknown],
        row1Pitch: r1.pitch, row1DotR: r1.dotR, row1Width: r1.width,
        row2Pitch: r2.pitch, row2DotR: r2.dotR, row2Width: r2.width, row2X0: r2.x0,
        lockSpan: [priceSpan[0], priceSpan[1]], priceInk: [priceInk[0], priceInk[1]], priceAdvance: [advanceSpan[0], advanceSpan[1]],
      };
    },
    state() {
      return {
        raise, lock, flat: raise <= 0,
        solidVisible: solid.visible, cardVisible: card.visible,
        hingeDeg: THREE.MathUtils.radToDeg(hinge.rotation.x),
        draws: solid.visible ? [solidMesh, dots, solidLines].filter((o) => o.visible && (o !== dots || dots.count > 0)).length
          : [cardMesh, cardLines].filter((o) => o.visible).length,
        segments: { solid: SL.count, card: CL.count },
      };
    },
    dispose() {
      for (const g of [panelGeo, postGeo, faceGeo, tabGeo, barGeo, solidGeo, cardPanelGeo, cardPostGeo, cardGeo]) g.dispose();
      solidMat.dispose();
      dotGeo.dispose();
      dots.dispose();
      solidLines.geometry.dispose();
      cardLines.geometry.dispose();
      cardMat.dispose();
      cardLineMat.dispose();
      root.clear();
    },
  };
  return prop;
}) satisfies CreateBoard;
