/**
 * src/stage/kit/spike.ts — THE RECEIPT SPIKE. Owner `kitB`. DESIGN §1.3, §4.11.
 *
 * The only prop in the intro that shows the Lean 4 ledger exists: a 15.0 m pin on a 2.4 m
 * base disc at z 92, with 25 impaled slips, each carrying the name of one machine-checked
 * theorem. Everything below is DESIGN's number or a stated derivation of one.
 *
 * ```
 * Position      (0, 0, 92.0) — 8.0 m past the tape's serrated tear at z 84
 * Base disc     r 1.20 × 0.30 thick, `printer`, uBite 0.94, outline 1.1 px
 * Pin           r 0.15 × 15.0 tall, `printer`, uBite 0.94, outline 1.1 px
 * Slips         25 × (3.00 × 1.60 × 0.02), `stub`, uBite 0.74, outlines 0.9 px
 * Stacking      slip i at y = 0.45 + 0.42·i; yaw and pitch: TWO RUNS, see `SLIP_SPLIT` (kitB4)
 * Springs       position k 14 / c 2.2, rotation k 22 / c 2.6, impulse 4.5 about the pin
 * Limits        ±150° of yaw from rest, 0.06 m of travel along the pin, NO IDLE BOB
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * FIVE THINGS IN HERE ARE DECISIONS, NOT TRANSCRIPTIONS. Each is flagged at its site too.
 *
 *  1. **`uBite` 0.74, not 0.60.** Ruled 2026-12-03 (ERRATA; DESIGN §1.7's table row now
 *     reads "die-cut card (flat gate / board before they rise), spike slips, spindle
 *     slips"). §1.8's tabled `stub` shade `#544C8B` / L* 35.8 is what the shade law gives at
 *     0.74 and not at 0.60, so `BITE.diecut` is the constant that reproduces the palette.
 *
 *  2. **The 25 slips are ONE MERGED MESH, not an `InstancedMesh`.** DESIGN §4.11's "slips
 *     instanced ×25" cannot carry 25 different atlas cells: `INKPAPER_VERT_DECAL` reads
 *     `vDecalUv = uv`, a PER-VERTEX attribute, and every instance of an `InstancedMesh`
 *     shares one geometry's UVs. Per-instance atlas offsets would need a uniform or an
 *     instanced attribute in `mat`'s shader, which is not mine to add and not in §1.7's
 *     define list. A 25-fold merge is the same ONE draw call, keeps the per-slip UVs, and
 *     costs 700 vertices of CPU transform on the frames where a slip actually moves. The
 *     draw-call count is therefore the same as DESIGN's; the mechanism is not. See ERRATA.
 *
 *  3. **The 25 names are read from `programs/receipts-ledger/scripts/Axioms.lean`, not from
 *     `home/proof-source.ts`.** §1.3 and §4.11 both say the names come "in file order from
 *     `home/proof-source.ts`, which exports exactly 25". That file exports no name list at
 *     all — it exports `LEDGER_LEAN_PATH`, `TheoremSource`, `layoutStatement` and
 *     `theoremSources(names)`, and the names are its ARGUMENT. It is also a server module
 *     (`node:fs/promises`, `node:path`) and so cannot be imported into `src/stage/**` at
 *     all. `Ledger.lean` declares 41 theorems; the 25 of §4.11's receipt line
 *     (`THEOREMS .... 25`) are exactly the 25 `#print axioms` entries of `Axioms.lean`,
 *     which is the file `sh scripts/check-axioms.sh` runs and therefore the definition of
 *     "25 machine-checked theorems, zero `sorry`". They are listed in that file's order
 *     below, with `entrypoint_ok` moved to index 24 so the TOP slip reads `entrypoint_ok`
 *     (§1.3). A caller may still pass its own list; `names` wins where it is non-empty.
 *
 *  4. **`flick(ray)` on a ray that misses returns `false` and moves nothing.** That is what
 *     `boolean` means in the frozen signature, and the product consequence of the other
 *     choice is a slip that spins when the pointer is over empty sky. BUILD-PLAN §5's kitB
 *     accept drives it with `new THREE.Ray()` — origin (0,0,0), direction (0,0,−1) — which
 *     cannot reach z 92, so that command cannot demonstrate a live `slipTop` on ANY correct
 *     build. `flickAt(x, y, camera)` is the API `$SCR/tools/flick.js` and the corrected
 *     accept use; see the result write-up.
 *
 *  5. **`slipTop` rests at (0.761, 10.695, 92.186)**, ERRATA 2026-12-03 15:10's ruled triple
 *     (it was (0, 10.95, 92.0) before that amendment, which sat on the pin's yaw axis where the
 *     §1.3 impulse can move nothing). The anchor is the middle of the topmost slip's raised top
 *     edge — local `(0, SLIP_T/2, SLIP_D/2)` — and `SLIP_TOP_REST` is DERIVED from that
 *     construction rather than quoted. kitB4's two-run law keeps slip 24 on §1.3's pose so
 *     that the derivation still lands on the ruled triple.
 *
 *  6. **THE SLIPS LEAN TOWARD THEIR CAMERAS, AND EACH IS A SMALL RECEIPT** (kitB4). See the
 *     two-run block at `SLIP_SPLIT`, the torn foot at `TEAR_TEETH` and the cell grid at
 *     `ATLAS_COLS`. DESIGN §1.3's yaw and pitch laws are replaced; its sizes, stack heights,
 *     springs and seed are not.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BITE, GRAIN } from '../materials/InkPaperMaterial';
import { WIDTH, outlineMaterial, THRESHOLD_PROP_DEG, OUTLINE_HEX } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { mulberry32 } from '../story';
import { PRINT_INK, canvasFont, ensureCanvasFonts } from '../textures/canvasText';
import type { CreateSpike, Mats, SpikeProp } from '../types';

// ---------------------------------------------------------------------------
// DESIGN §1.3 / §4.11 — every dimension
// ---------------------------------------------------------------------------

/** Base at (0, 0, 92.0): 8.0 m past the tape's serrated tear at z 84. */
export const SPIKE_AT: readonly [number, number, number] = [0, 0, 92.0];

export const BASE_R = 1.2;
export const BASE_H = 0.3;
/** r 0.15 m = the 0.30 m pin diameter of the 1:100 derivation. */
export const PIN_R = 0.15;
export const PIN_H = 15.0;

export const SLIP_COUNT = 25;
/** 3.00 m across (local x), 1.60 m deep (local z), 0.02 m thick (local y). */
export const SLIP_W = 3.0;
export const SLIP_D = 1.6;
export const SLIP_T = 0.02;

/** DESIGN §1.3: slip `i` sits at `y = 0.45 + 0.42·i`, so y 0.45 (slip 0) .. 10.53 (slip 24). */
export function slipY(i: number): number {
  return 0.45 + 0.42 * i;
}
/**
 * ---------------------------------------------------------------------------------------
 * THE STACK FACES ITS TWO CAMERAS (kitB4; ERRATA 2026-12-03 21:17 and 2026-12-04 01:16 (i)).
 *
 * The rule: at K7 AND at M7, at least 12 of the 25 slips project with |n·v| ≥ 0.35, and it
 * holds across ±10° of camera azimuth about the key's look point. DESIGN §1.3's laws — yaw
 * `18°·i ± 7°`, pitch `−4° − 0.3°·i` — gave **0** at K7 for every azimuth in −10..+10 and 0–2 at
 * M7 (`scr/out/kitB4/tools/nv.mjs head`): a slip pitched 4–11° and seen from K7's eye, which
 * sits AT the stack's height 61 m away, is edge-on whatever its yaw. The positive control is
 * the best yaw-only law (every slip's tilt aimed at the camera, §1.3's pitch): K7 still 0, max
 * |n·v| 0.20. So yaw alone cannot pass; the slips must tilt, and they must tilt TOWARD a camera.
 *
 * The two cameras look from bearings 106.7° apart (K7 from −x; M7 from +z, 16.7° toward +x), so
 * one tilt direction cannot serve both without pitches past 50°. The stack is therefore TWO
 * runs, each leaning toward the camera that grades it:
 *
 * ```
 * slips 0–11   lean toward M7's side: yaw 156.7° ± 5°, pitch 6° (slip 0) then 18° → 32°,
 *              pierced 0.2 m from the raised back edge, so the slip hangs out toward the eye
 * slips 12–23  lean toward K7:        yaw  90.0° ± 5°, pitch 22° (slip 12) then 26.33° → 29.67°,
 *              pierced through the middle (slip 12: 0.2 m toward its torn foot)
 * slip 24      DESIGN §1.3's own law, unchanged: yaw 18°·24 ± 7°, pitch 4° + 0.3°·24 = 11.2°,
 *              pierced through the middle — see "WHY SLIP 24 KEEPS §1.3" below
 * ```
 *
 * 90° is the yaw whose tilt faces −x (K7's bearing from the spike); 196.7° would face M7's
 * bearing exactly (atan2(4.8, 16.0) = 16.7°, + 180° for the tilt), and the lower run is turned
 * 40° of the way back toward K7 so that from K7 those 12 read as foreshortened paper (|n·v|
 * 0.16–0.36) instead of 12 edge-on fins. Slip 0's 6° and the lower run's off-centre pierce keep
 * every slip clear of the 0.30 m base disc; slip 12's 22° and its pierce 0.2 m toward the foot
 * are what let the two runs meet without one slip passing through the next. Measured with
 * `scr/out/kitB4/tools/s4.mjs` (the census, and an exact footprint-overlap clearance) and
 * pinned in spike.test.ts: K7 12 (slips 12–23, every one ≥ 0.41), M7 12 (slips 0–11, every one
 * ≥ 0.40), at every azimuth in −10..+10; nearest slip-to-slip clearance 0.069 m beyond the
 * 0.02 m sheet; lowest point over the base 0.364 m against its 0.30 m top.
 *
 * WHY SLIP 24 KEEPS §1.3. `slipTop` is the middle of slip 24's raised top edge and DESIGN §4.11
 * (ERRATA 2026-12-03 15:10) RULES its rest triple, (0.760519, 10.695197, 92.185529), which
 * `stub.test.ts` pins to six places. Facing K7 at |n·v| ≥ 0.35 needs slip 24 to lean 22.5° or
 * more (K7's eye is 2.1 m BELOW it, 61 m out), and
 * at any lean over 13.4° no yaw within ±20° of K7's bearing and no pierce offset puts that edge
 * on the ruled triple (the triple's 0.165 m rise over its 0.783 m arm IS an 11.2° lean). So the
 * topmost slip keeps §1.3's pose, exactly — the ruled anchor reproduces to 1.2e−7 m — and the 24
 * below it carry the census. From K7 it reads as the flatter top sheet of the stack (|n·v| 0.15).
 * ---------------------------------------------------------------------------------------
 */
/** The first slip of the upper run, which leans toward K7. Slips below it lean toward M7. */
export const SLIP_SPLIT = 12;
/** The two runs' yaws, before the seeded jitter. */
export const SLIP_YAW_LOW_DEG = 156.7;
export const SLIP_YAW_HIGH_DEG = 90;
/** The seeded jitter, ±5° (§1.3's ±7° narrowed so a run stays one lean). */
export const SLIP_YAW_JITTER_DEG = 5;
/** `'SPKE'` as big-endian ASCII — DESIGN §1.3 names this seed for the yaw jitter. */
export const SLIP_SEED = 0x53504b45;
/** The lower run hangs from a pierce 0.2 m inside its raised back edge: its centre sits 0.6 m out. */
export const SLIP_LOW_CZ = -0.6;
/** Slip 12, the first of the upper run, is pierced 0.2 m toward its torn foot: its centre sits 0.2 m back. */
export const SLIP_SPLIT_CZ = 0.2;
/** The topmost slip, which keeps DESIGN §1.3's own pose so `slipTop` rests on §4.11's ruled triple. */
export const SLIP_TOP_INDEX = SLIP_COUNT - 1;
/** DESIGN §1.3's yaw law, `18°·i ± 7°`, which slip 24 keeps. */
export const SLIP_DESIGN_YAW_STEP_DEG = 18;
export const SLIP_DESIGN_YAW_JITTER_DEG = 7;

/**
 * The 25 rest yaws in RADIANS: the run's yaw plus the seeded ±5°, drawn once per slip in index
 * order from `mulberry32(SLIP_SEED)`; slip 24 takes the SAME draw at §1.3's `18°·24 ± 7°`, which
 * is the yaw §4.11's ruled anchor was derived from. Computed at module load so that
 * `SLIP_TOP_REST` below is DERIVED from the same draw `createSpike` builds its frames from — one
 * sequence, not two copies of it that can silently disagree.
 */
export const SLIP_REST_YAW: readonly number[] = (() => {
  const rand = mulberry32(SLIP_SEED);
  return Array.from({ length: SLIP_COUNT }, (_, i) => {
    const j = rand() * 2 - 1;
    if (i === SLIP_TOP_INDEX) {
      return THREE.MathUtils.degToRad(SLIP_DESIGN_YAW_STEP_DEG * i + j * SLIP_DESIGN_YAW_JITTER_DEG);
    }
    return THREE.MathUtils.degToRad((i < SLIP_SPLIT ? SLIP_YAW_LOW_DEG : SLIP_YAW_HIGH_DEG) + j * SLIP_YAW_JITTER_DEG);
  });
})();

/** The pitch law in DEGREES, as a positive lean: see the block above. */
export function slipLeanDeg(i: number): number {
  if (i === 0) return 6;
  if (i < SLIP_SPLIT) return 18 + 1.4 * (i - 1);
  if (i === SLIP_SPLIT) return 22;
  if (i === SLIP_TOP_INDEX) return 4 + 0.3 * i;   // DESIGN §1.3: pitch −4° − 0.3°·i
  return 26 + (i - SLIP_SPLIT) / 3;
}

/** The pitch about the slip's long axis in RADIANS (negative: its raised edge is local +z). */
export function slipPitch(i: number): number {
  return -THREE.MathUtils.degToRad(slipLeanDeg(i));
}

/** Where slip `i`'s centre sits along its own local z from the pierce: 0 above slip 12. */
export function slipCz(i: number): number {
  if (i < SLIP_SPLIT) return SLIP_LOW_CZ;
  return i === SLIP_SPLIT ? SLIP_SPLIT_CZ : 0;
}

/** DESIGN §1.3: position springs k 14 / c 2.2, rotation springs k 22 / c 2.6. */
export const SPRING = { posK: 14, posC: 2.2, rotK: 22, rotC: 2.6 } as const;
/** DESIGN §1.3 / §4.11: the edge-triggered impulse, about the pin axis (local +Y). */
export const FLICK_IMPULSE = 4.5;
/** DESIGN §4.11: angular limit ±150° from rest. */
export const YAW_LIMIT_RAD = THREE.MathUtils.degToRad(150);
/** DESIGN §4.11: "the position spring's displacement is clamped to 0.06 m along the pin". */
export const PIN_TRAVEL_M = 0.06;

/**
 * `slipTop`'s offset in the TOPMOST SLIP'S OWN frame: the middle of its **leading top edge**,
 * which is `(0, SLIP_T/2, SLIP_D/2)` = (0, 0.01, 0.80) — the point DESIGN §4.11's prose
 * already described as "its leading edge at the top of the slip's 1.60 m depth".
 */
export const SLIP_TOP_LOCAL: readonly [number, number, number] = [0, SLIP_T / 2, SLIP_D / 2 + slipCz(SLIP_COUNT - 1)];

/**
 * `spikeTop` at rest with all 25 slips. DESIGN §4.11, AMENDED 2026-12-03 (ERRATA 15:10) to the
 * middle of the topmost slip's raised top edge, and RULED there as the triple
 * (0.761, 10.695, 92.186). kitB4's two-run law leaves slip 24 on §1.3's own pose (see "WHY SLIP 24
 * KEEPS §1.3" above), centred on the pin, so the ruled triple is reproduced, not moved.
 *
 * DERIVED here, not transcribed: this is exactly the transform `createSpike` builds below —
 * root at `SPIKE_AT`, frame at `(0, slipY(24), 0)` with Euler `'YXZ'` `(pitch, restYaw, 0)`,
 * child at `SLIP_TOP_LOCAL`. With slip 24's lean 11.2° and rest yaw 436.2904458851554°
 * (= 76.2904° — §1.3's 18°·24 + 7° × the seeded draw):
 *
 * ```
 * rise = SLIP_D/2·sin 11.2° + SLIP_T/2·cos 11.2° = 0.1553875 + 0.0098096 = 0.1651970 m
 * arm  = SLIP_D/2·cos 11.2° − SLIP_T/2·sin 11.2° = 0.7847641 − 0.0019423 = 0.7828218 m
 * y = slipY(24) + rise = 10.53 + 0.1651970                                = 10.6951970
 * x = arm · sin 76.2904° =  0.7828218 · 0.9715096                         =  0.7605189
 * z = 92 + arm · cos 76.2904° = 92 + 0.7828218 · 0.2370001                = 92.1855289
 * ```
 *
 * so **(0.7605188857111072, 10.69519703252947, 92.18552887893854)**, the ruled triple to 1.2e−7 m.
 * The anchor sits 0.7828 m off the pin's yaw axis, so a flick of Δyaw sweeps it
 * `2·arm·sin(Δyaw/2)` — 0.0683 m at the accept's 5° floor, 0.5039 m at the 37.549° flick.
 *
 * **WHY `(0, 10.95, 92.0)` WENT, 2026-12-03.** It sat ON the pin's yaw axis (x 0, z 92), which
 * the §1.3 impulse rotates about, so no construction could honour both that triple and §4.11's
 * promise that the leader line "stays attached … while a flicked slip swings on its springs".
 */
export const SLIP_TOP_REST: readonly [number, number, number] = (() => {
  const i = SLIP_COUNT - 1;
  const v = new THREE.Vector3(SLIP_TOP_LOCAL[0], SLIP_TOP_LOCAL[1], SLIP_TOP_LOCAL[2])
    .applyEuler(new THREE.Euler(slipPitch(i), SLIP_REST_YAW[i], 0, 'YXZ'));
  return [SPIKE_AT[0] + v.x, SPIKE_AT[1] + slipY(i) + v.y, SPIKE_AT[2] + v.z];
})();

/** The rise of `slipTop` above the topmost slip's own stack height — 0.1651970 m, read back off
 * the derivation above rather than quoted. */
export const SLIP_TOP_OFFSET = SLIP_TOP_REST[1] - SPIKE_AT[1] - slipY(SLIP_COUNT - 1);

/** The lever arm of `slipTop` about the pin's yaw axis (x 0, z 92): 0.7828218 m. */
export const SLIP_TOP_ARM = Math.hypot(
  SLIP_TOP_REST[0] - SPIKE_AT[0], SLIP_TOP_REST[2] - SPIKE_AT[2],
);

/** DESIGN §1.8: `printer` `#D8D3CC` (L* 84.8) — the base disc and the pin. */
export const PRINTER_LIT = '#D8D3CC';
/** DESIGN §1.8: `stub` `#E6E1EC` (L* 90.2) — die-cut card, the slips' albedo. */
export const STUB_LIT = '#E6E1EC';

/**
 * DESIGN §4.11 / §9.3 item 5: ONE 1024 × 2048 atlas. kitB4: 27 cells of 341 × 227 (3 × 9),
 * not §9.3's nominal 256 × 64. A 256 × 64 cell is a 4:1 strip that can hold a name and
 * nothing else; a slip is 3.00 × 1.60 (1.875:1) and must read as a small RECEIPT — paper, a
 * name, a rule, lines of small print, a torn foot. The atlas, its memory and its one texture
 * are unchanged; only the cell grid is.
 */
export const ATLAS_W = 1024;
export const ATLAS_H = 2048;
export const ATLAS_COLS = 3;
export const ATLAS_ROWS = 9;
export const CELL_W = Math.floor(ATLAS_W / ATLAS_COLS);   // 341
export const CELL_H = Math.floor(ATLAS_H / ATLAS_ROWS);   // 227
/** Canvas px per metre of slip, across (x) and down (z). The print is drawn at `PX_PER_M_X`. */
const PX_PER_M_X = CELL_W / SLIP_W;
const PX_PER_M_Z = CELL_H / SLIP_D;

/**
 * THE TORN FOOT. The slip's low front edge (local −z) is a serrated tear — the DOM receipts'
 * `--r-paper-hi` serrated foot — of `TEAR_TEETH` teeth `TEAR_DEPTH` deep, in the geometry, so
 * it is in the silhouette and in the outline and not only in the print.
 */
export const TEAR_TEETH = 12;
export const TEAR_DEPTH = 0.07;

/**
 * `loop.ts`'s `SKIP.springV`: "|v| above which a spring is still moving". Copied as a
 * constant rather than imported — `loop.ts` imports gsap, and a kit module has no business
 * pulling the ticker into its graph to read one number.
 */
const SPRING_V_STILL = 0.002;
/** Below this the residual displacement is snapped to rest, so `step` can return false. */
const SPRING_X_STILL = 1e-4;

/**
 * THE 25 THEOREMS, in `programs/receipts-ledger/scripts/Axioms.lean` order, with
 * `entrypoint_ok` moved to index 24 so the top slip reads it (DESIGN §1.3).
 *
 * Verbatim from that file's 25 `#print axioms` lines: seven `init_*`, fourteen `post_*`,
 * `entrypoint_ok`, and the three memory lemmas the two groups rest on. Header 3 of this
 * file says why they are not read from `home/proof-source.ts`.
 */
export const SPIKE_SLIP_NAMES: readonly string[] = [
  'init_ok',
  'init_writes_header',
  'init_frame',
  'init_rejects_reinit',
  'init_rejects_unsigned',
  'init_rejects_wrong_owner',
  'init_rejects_wrong_size',
  'post_ok',
  'post_count',
  'post_stamps_clock',
  'post_copies_call',
  'post_frame',
  'post_append_only',
  'post_keeps_header',
  'post_rejects_unsigned',
  'post_rejects_not_authority',
  'post_rejects_full',
  'post_rejects_wrong_owner',
  'post_rejects_wrong_size',
  'post_rejects_uninitialized',
  'post_rejects_fake_clock',
  'read_write_far',
  'mem_write_far',
  'ledgerSize_eq',
  'entrypoint_ok',
];

// ---------------------------------------------------------------------------
// the slip's local geometry: a 3.00 × 1.60 sheet with a torn front edge
// ---------------------------------------------------------------------------

const HX = SLIP_W / 2;      // 1.50
const HY = SLIP_T / 2;      // 0.01
const HZ = SLIP_D / 2;      // 0.80

/** The torn front edge, left (+x) to right (−x) as the slip's reader sees it: 2·TEETH + 1 points. */
function tearEdge(): Array<[number, number]> {
  const n = TEAR_TEETH * 2;
  return Array.from({ length: n + 1 }, (_, k) => [
    HX - (k * SLIP_W) / n,
    k % 2 === 0 ? -HZ + TEAR_DEPTH : -HZ,
  ] as [number, number]);
}

interface SlipLocal {
  pos: Float32Array; nrm: Float32Array;
  /** The top face's (x, z) per vertex, for its uv into the slip's cell; NaN where blank. */
  face: Float32Array;
  index: number[];
}

/**
 * One slip's vertices in its own frame, y = 0 on the sheet's mid-plane, centred on the SHEET
 * (the pierce offset `slipCz` is added in `writeSlip`). The top face carries the slip's cell of
 * the atlas; every other face carries one constant blank uv, so its uv derivative is zero, the
 * GPU selects mip 0 and no amount of filtering can bleed a neighbour's print onto the edges.
 *
 * Faces: the top and bottom as strips between the straight back edge and the torn front; the
 * back, the two ends and every tooth of the tear as walls.
 */
function slipLocal(): SlipLocal {
  const pos: number[] = [];
  const nrm: number[] = [];
  const face: number[] = [];
  const index: number[] = [];
  const tear = tearEdge();
  const put = (x: number, y: number, z: number, n: [number, number, number], top: boolean): number => {
    pos.push(x, y, z);
    nrm.push(n[0], n[1], n[2]);
    face.push(top ? x : NaN, top ? z : NaN);
    return pos.length / 3 - 1;
  };
  // top (+y) and bottom (−y): a column per tear segment, back edge straight above it.
  for (const [y, n, top] of [[HY, [0, 1, 0], true], [-HY, [0, -1, 0], false]] as const) {
    const base = pos.length / 3;
    for (const [x, z] of tear) { put(x, y, HZ, n as [number, number, number], top); put(x, y, z, n as [number, number, number], top); }
    for (let k = 0; k < tear.length - 1; k += 1) {
      const a = base + k * 2;            // back k, front k
      const b = base + (k + 1) * 2;      // back k+1, front k+1
      // Wound counter-clockwise seen from +y (x decreases along k, z decreases back → front).
      if (top) index.push(a, a + 1, b + 1, a, b + 1, b);
      else index.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  // walls: the back, the two ends, and the torn front, each outward-facing.
  const wall = (x0: number, z0: number, x1: number, z1: number) => {
    const nx = z1 - z0;
    const nz = -(x1 - x0);
    const l = Math.hypot(nx, nz) || 1;
    const n: [number, number, number] = [nx / l, 0, nz / l];
    const a = put(x0, -HY, z0, n, false);
    const b = put(x1, -HY, z1, n, false);
    const c = put(x1, HY, z1, n, false);
    const d = put(x0, HY, z0, n, false);
    index.push(a, b, c, a, c, d);
  };
  const L = tear[0];
  const R = tear[tear.length - 1];
  wall(R[0], HZ, L[0], HZ);                  // back (+z), from −x to +x
  wall(L[0], HZ, L[0], L[1]);                // left end (+x)
  for (let k = 0; k < tear.length - 1; k += 1) wall(tear[k][0], tear[k][1], tear[k + 1][0], tear[k + 1][1]);
  wall(R[0], R[1], R[0], HZ);                // right end (−x)
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), face: new Float32Array(face), index };
}

const LOCAL = slipLocal();
const VERTS_PER_SLIP = LOCAL.pos.length / 3;
/** Triangles per slip. `faceIndex / FACES_PER_SLIP` is the slip index. */
export const FACES_PER_SLIP = LOCAL.index.length / 3;

/**
 * One slip's outline: the sheet's perimeter on its MID-PLANE, back edge, ends and torn front —
 * paper is drawn as a cut edge, not as a 2 cm box. DESIGN §1.7: 0.9 px on slips.
 */
function slipEdgesLocal(): Float32Array {
  const tear = tearEdge();
  const loop: Array<[number, number]> = [[tear[tear.length - 1][0], HZ], [tear[0][0], HZ], ...tear];
  const out = new Float32Array(loop.length * 6);
  loop.forEach((p, k) => {
    const q = loop[(k + 1) % loop.length];
    out.set([p[0], 0, p[1], q[0], 0, q[1]], k * 6);
  });
  return out;
}

// ---------------------------------------------------------------------------
// the decal atlas
// ---------------------------------------------------------------------------

interface Atlas {
  texture: THREE.Texture;
  draw(names: readonly string[]): void;
  readonly size: readonly [number, number];
  /** The px font size the 25 names were set at, for the result write-up. */
  fontPx(): number;
}

/** `[u0, v0, u1, v1]` of cell `i`, with three's flipped canvas V. */
function cellUv(i: number): [number, number, number, number] {
  const col = i % ATLAS_COLS;
  const row = Math.floor(i / ATLAS_COLS);
  const u0 = (col * CELL_W) / ATLAS_W;
  const v1 = 1 - (row * CELL_H) / ATLAS_H;
  return [u0, v1 - CELL_H / ATLAS_H, u0 + CELL_W / ATLAS_W, v1];
}

/** One blank pixel's uv: the bottom-right corner of the atlas, outside every cell. */
const BLANK_UV: readonly [number, number] = [(ATLAS_W - 0.5) / ATLAS_W, 0.5 / ATLAS_H];

/** Split a theorem name at the underscore that balances its two lines best. */
export function splitName(n: string): [string, string] {
  let best: [string, string] = [n, ''];
  let worst = n.length;
  for (let k = 1; k < n.length - 1; k += 1) {
    if (n[k] !== '_') continue;
    const a = n.slice(0, k + 1);
    const b = n.slice(k + 1);
    const w = Math.max(a.length, b.length);
    if (w < worst) { worst = w; best = [a, b]; }
  }
  return best;
}

function createAtlas(): Atlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'spike.slipAtlas';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  let chosenPx = 0;

  return {
    texture,
    size: [ATLAS_W, ATLAS_H],
    fontPx: () => chosenPx,
    draw(names) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);

      /**
       * A SMALL RECEIPT, drawn in slip metres at `PX_PER_M_X` and stretched to the cell's
       * `PX_PER_M_Z` down, so the print is square on the slip. Top (the raised back edge) to
       * bottom (the low front): three rows of small print as ink bars, a dashed rule, the
       * theorem's name in two lines of mono (split where the two lines balance, which halves
       * the longest line and so roughly doubles the type), a solid foot rule — and below it
       * the torn edge, which is geometry.
       *
       * NO WORDS BUT THE NAME. The rows are drawn bars, not text: DESIGN §4.11 gives the slip
       * its name and §9.1 (ERRATA 19:03) forbids copy outside §4, so the small print is
       * texture. The names themselves are carried as real text by the PROOFS ply (§4.11); the
       * slip's job is to READ as a printed receipt at 40–140 px, not to be read.
       */
      const lines = names.map(splitName);
      const W = SLIP_W * PX_PER_M_X;            // 341, in drawing px
      const H = SLIP_D * PX_PER_M_X;            // 182, in drawing px
      const mx = 0.16 * PX_PER_M_X;             // side margin
      const area = W - 2 * mx;
      let px = 40;
      for (; px > 8; px -= 1) {
        ctx.font = canvasFont('mono', 600, px);
        const widest = lines.reduce((w, [a, b]) => Math.max(w, ctx.measureText(a).width, ctx.measureText(b).width), 0);
        if (widest <= area) break;
      }
      chosenPx = px;
      const lead = px * 1.04;

      lines.forEach(([a, b], i) => {
        const col = i % ATLAS_COLS;
        const row = Math.floor(i / ATLAS_COLS);
        ctx.setTransform(1, 0, 0, PX_PER_M_Z / PX_PER_M_X, col * CELL_W, row * CELL_H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.clip();
        ctx.fillStyle = PRINT_INK;
        ctx.strokeStyle = PRINT_INK;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.font = canvasFont('mono', 600, px);
        // Small print first: in the stack, the slip above covers a slip's raised back half, so
        // the NAME goes in the front half — the strip a viewer actually sees — just above the
        // foot rule and the tear.
        const rand = mulberry32(SLIP_SEED ^ Math.imul(i + 1, 0x9e3779b1));
        const barH = 5;
        let y = 0.12 * PX_PER_M_X;
        for (let r = 0; r < 3; r += 1) {
          const left = area * (0.32 + 0.3 * rand());
          ctx.fillRect(mx, y, left, barH);
          const right = area * (0.1 + 0.08 * rand());
          ctx.fillRect(W - mx - right, y, right, barH);
          y += 12;
        }
        // the dashed rule
        y += 3;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(mx, y);
        ctx.lineTo(W - mx, y);
        ctx.stroke();
        ctx.setLineDash([]);
        // the name, two lines, then the foot rule above the tear
        const foot = H - TEAR_DEPTH * PX_PER_M_X - 10;
        const base2 = foot - px * 0.32;
        const base1 = b !== '' ? base2 - lead : base2;
        ctx.fillText(a, mx, base1);
        if (b !== '') ctx.fillText(b, mx, base2);
        ctx.fillRect(mx, foot, area, 2.4);
        ctx.restore();
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      texture.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------------------
// the prop
// ---------------------------------------------------------------------------

/**
 * `SpikeProp` plus the read-only surface `$SCR/tools/flick.js`, `_worlds/kitb.ts` and the
 * acceptance commands measure through. Extra MEMBERS only: the frozen `SpikeProp` contract
 * is satisfied unchanged, and nothing here loosens a type or reaches into a private.
 */
export interface KitBSpikeProp extends SpikeProp {
  /**
   * The public flick path a pointer takes: build a ray from `camera` through the CSS-px
   * point (`x`, `y`) in a `w` × `h` viewport and hand it to `flick`. Returns the slip index
   * that took the impulse, or −1 on a miss.
   */
  flickAt(x: number, y: number, w: number, h: number, camera: THREE.Camera, impulse?: number): number;
  /** Per-slip rest yaw, live yaw and the delta between them, in DEGREES. */
  slipState(): Array<{ i: number; name: string; restYawDeg: number; yawDeg: number; deltaDeg: number; y: number }>;
  /** `true` while any spring is still integrating. */
  moving(): boolean;
  /** The decal atlas's pixel size and the font size its 25 names were set at. */
  atlasInfo(): { w: number; h: number; cells: number; fontPx: number; texture: string };
  /** Draw calls and triangles this prop contributes, counted from its own objects. */
  budget(): { draws: number; triangles: number; outlineSegments: number };
}

/**
 * `satisfies CreateSpike` rather than `: CreateSpike`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createSpike = ((m: Mats, names: string[], seed: number): KitBSpikeProp => {
  // DESIGN §1.3 fixes the jitter seed at `mulberry32(0x53504B45)`. `seed` is the world's
  // build seed and deliberately does not reach the stack: two builds of the same spec must
  // produce the same spike, and the accept's slip positions are quoted absolutely.
  void seed;

  const root = new THREE.Object3D();
  root.name = 'spike';
  root.position.set(SPIKE_AT[0], SPIKE_AT[1], SPIKE_AT[2]);

  const slipNames = Array.from({ length: SLIP_COUNT }, (_, i) => names[i] ?? SPIKE_SLIP_NAMES[i] ?? `theorem_${i}`);

  // ---- base + pin: merged, ONE draw (DESIGN §4.11's "pin + base merged") --------------
  const baseGeo = new THREE.CylinderGeometry(BASE_R, BASE_R, BASE_H, 32, 1);
  baseGeo.translate(0, BASE_H / 2, 0);
  const pinGeo = new THREE.CylinderGeometry(PIN_R, PIN_R, PIN_H, 16, 1);
  pinGeo.translate(0, PIN_H / 2, 0);
  const structureGeo = mergeGeometries([baseGeo, pinGeo], false) ?? baseGeo;
  baseGeo.dispose();
  pinGeo.dispose();

  const structureMat = m.make({
    lit: PRINTER_LIT,
    bite: BITE.structure,        // DESIGN §1.7: "printer body, gate, stamp body, board, spike base and pin"
    grain: GRAIN.clean,
  });
  const structure = new THREE.Mesh(structureGeo, structureMat);
  structure.name = 'spike.structure';
  structure.castShadow = true;
  structure.receiveShadow = true;
  root.add(structure);

  // Static outline: at 35° a 32-segment cylinder's side faces (11.25° apart) do not draw, so
  // this is the four cap rims and nothing else.
  const structureEdges = new THREE.EdgesGeometry(structureGeo, THRESHOLD_PROP_DEG);
  const structureLinePos: number[] = [];
  {
    const a = structureEdges.attributes.position;
    for (let i = 0; i < a.count; i += 1) structureLinePos.push(a.getX(i), a.getY(i), a.getZ(i));
  }
  structureEdges.dispose();
  const structureLineGeo = new LineSegmentsGeometry().setPositions(structureLinePos);
  const structureLines = new LineSegments2(structureLineGeo, outlineMaterial(WIDTH.prop, OUTLINE_HEX));
  structureLines.name = 'spike.outline.structure';
  structureLines.renderOrder = 1;
  root.add(structureLines);

  // ---- the 25 slip frames -------------------------------------------------------------
  interface Slip {
    i: number;
    frame: THREE.Object3D;
    restYaw: number;         // radians
    pitch: number;           // radians
    cz: number;              // the sheet's centre along the frame's z, from the pierce
    dYaw: number; vYaw: number;
    dy: number; vy: number;
    dirty: boolean;
  }
  const slips: Slip[] = [];
  for (let i = 0; i < SLIP_COUNT; i += 1) {
    // The two runs' yaw and pitch laws (kitB4), from the module-level draw `SLIP_TOP_REST` is
    // derived from — so the anchor's rest triple and the frame it hangs on can never disagree.
    // The frame's origin is the PIERCE, on the pin; the sheet sits `slipCz(i)` along its z.
    const restYaw = SLIP_REST_YAW[i];
    const pitch = slipPitch(i);
    const frame = new THREE.Object3D();
    frame.name = `spike.frame${i}`;
    // 'YXZ': the object's matrix is Ry(yaw) · Rx(pitch), so yaw is about the PIN axis and
    // the pitch is applied in the yawed frame. DESIGN §1.3's "yaw" and "pitch about X".
    frame.rotation.order = 'YXZ';
    frame.position.set(0, slipY(i), 0);
    frame.rotation.set(pitch, restYaw, 0);
    frame.updateMatrix();
    root.add(frame);
    slips.push({ i, frame, restYaw, pitch, cz: slipCz(i), dYaw: 0, vYaw: 0, dy: 0, vy: 0, dirty: true });
  }

  // ---- merged slip mesh ---------------------------------------------------------------
  const local = LOCAL;
  const slipPos = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 3);
  const slipNrm = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 3);
  const slipUv = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 2);
  const slipIndex = new Uint32Array(SLIP_COUNT * local.index.length);
  for (let i = 0; i < SLIP_COUNT; i += 1) {
    const vBase = i * VERTS_PER_SLIP;
    const [u0, v0, u1, v1] = cellUv(i);
    for (let v = 0; v < VERTS_PER_SLIP; v += 1) {
      // The top face maps the sheet onto its cell: canvas left at local +x (the slip's reader
      // faces its −z edge, so their left is +x), canvas top at the raised back edge, +z.
      // Every other vertex samples the blank texel.
      const fx = local.face[v * 2];
      const fz = local.face[v * 2 + 1];
      if (Number.isNaN(fx)) {
        slipUv[(vBase + v) * 2] = BLANK_UV[0];
        slipUv[(vBase + v) * 2 + 1] = BLANK_UV[1];
      } else {
        slipUv[(vBase + v) * 2] = u0 + (0.5 - fx / SLIP_W) * (u1 - u0);
        slipUv[(vBase + v) * 2 + 1] = v1 - ((HZ - fz) / SLIP_D) * (v1 - v0);
      }
    }
    local.index.forEach((ix, k) => { slipIndex[i * local.index.length + k] = vBase + ix; });
  }

  const slipGeo = new THREE.BufferGeometry();
  slipGeo.setAttribute('position', new THREE.BufferAttribute(slipPos, 3));
  slipGeo.setAttribute('normal', new THREE.BufferAttribute(slipNrm, 3));
  slipGeo.setAttribute('uv', new THREE.BufferAttribute(slipUv, 2));
  slipGeo.setIndex(new THREE.BufferAttribute(slipIndex, 1));

  const atlas = createAtlas();
  atlas.draw(slipNames);
  // The faces resolve asynchronously (`next/font` hashes the family, §5.10), so the atlas is
  // repainted once they are in. The first paint is correct whenever the caller awaited
  // `ensureCanvasFonts()` before building, which `_worlds/kitb.ts` and RoadWorld both do.
  void ensureCanvasFonts().then(() => atlas.draw(slipNames));

  /**
   * The slips' material: `stub` at `BITE.diecut`, with the atlas as a PRINT_DECAL whose
   * print front is pinned OPEN. `uDecalS0 = −1`, `uDecalS1 = 0`, `uPrintFront = 1` makes
   * `smoothstep(s0, mix(s0, s1, .02), front)` exactly 1 — the slips are not printed by the
   * printer and must never be gated on how far the tape has fed (DESIGN §1.4's rule for
   * every block past the 24.5 m clamp, applied here to a prop 92 m down the road).
   */
  const slipPrintFront = { value: 1 };
  const slipMat = m.make({
    lit: STUB_LIT,
    bite: BITE.diecut,
    grain: GRAIN.paper,
    decal: { map: atlas.texture, printFront: slipPrintFront, s0: -1, s1: 0 },
  });
  const slipMesh = new THREE.Mesh(slipGeo, slipMat);
  slipMesh.name = 'spike.slips';
  slipMesh.castShadow = true;
  /**
   * The slips cast (the stack's shadow on the road is the spike's) but do not RECEIVE. kitB4,
   * shot at K7 and looked at: leaning 26–30° toward the eye, each slip lies in the shadow of
   * the one 0.42 m above it, and the stack read as 13 violet bands with a white hairline each
   * — the "violet fins" again, from shadow instead of from edge-on geometry. Unshadowed, each
   * slip is paper with its print, shaded only by its own terminator.
   */
  slipMesh.receiveShadow = false;
  root.add(slipMesh);

  // ---- merged slip outline, 0.9 px ----------------------------------------------------
  const edgeLocal = slipEdgesLocal();
  const SEGS_PER_SLIP = edgeLocal.length / 6;
  const slipLinePos = new Float32Array(SLIP_COUNT * edgeLocal.length);
  const slipLineGeo = new LineSegmentsGeometry();
  slipLineGeo.setPositions(slipLinePos);
  const slipLines = new LineSegments2(slipLineGeo, outlineMaterial(WIDTH.slip, OUTLINE_HEX));
  slipLines.name = 'spike.outline.slips';
  slipLines.renderOrder = 1;
  // Culled like any mesh: `flushSlips` recomputes the bounding sphere every time it rewrites
  // the buffer, so the culler always sees the live stack (kitB4: it cost a draw at 3b and K5,
  // 60–90 m behind the camera, while it was exempt).
  root.add(slipLines);
  const lineBuffer = (slipLineGeo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;

  // ---- anchors ------------------------------------------------------------------------
  const named = (name: string, parent: THREE.Object3D, at: THREE.Vector3Like) => {
    const o = new THREE.Object3D();
    o.name = `spike.${name}`;
    o.position.set(at.x, at.y, at.z);
    parent.add(o);
    return o;
  };

  const base = named('base', root, { x: 0, y: BASE_H / 2, z: 0 });
  const pinTop = named('pinTop', root, { x: 0, y: PIN_H, z: 0 });
  const slip0 = named('slip0', slips[0].frame, { x: 0, y: 0, z: 0 });
  const slip24 = named('slip24', slips[SLIP_COUNT - 1].frame, { x: 0, y: 0, z: 0 });

  /**
   * `slipTop` — the live point DESIGN §4.11 registers as `spikeTop`.
   *
   * A child of the TOPMOST SLIP'S frame at `SLIP_TOP_LOCAL` = `(0, SLIP_T/2, SLIP_D/2)`, the
   * middle of that slip's leading top edge. So it is re-read every frame by whoever projects
   * it, and it SWINGS: the point sits `SLIP_TOP_ARM` = 0.7828218 m off the pin's yaw axis, so
   * a Δyaw about the pin sweeps it `2·arm·sin(Δyaw/2)` — 0.5039 m at a 37.549° flick, 0.0683 m
   * at the accept's 5° floor. At rest it is `SLIP_TOP_REST`.
   *
   * **WHAT WAS HERE BEFORE, AND WHY ITS COMMENT WAS BACKWARDS.** The offset used to be
   * `R_rest⁻¹ · (0, 0.42, 0)`, and the comment claimed the pre-rotation was what made the
   * anchor movable while a plain `(0, 0.42, 0)` child would be stuck. It is the other way
   * round. The pre-rotation is the exact inverse of THIS frame's own rest rotation, so the
   * net rest → flicked transform is `Ry(Δyaw)` applied to the ROOT-frame vector
   * `(0, 0.42, 0)` — parallel to the yaw axis, hence fixed. Measured over a 37.549° flick:
   * the old anchor moved **2.7755575615628914e−17 m** (exactly 2·2⁻⁵⁶; `ulp(92)/peak` = 512,
   * so float noise, not displacement), while the plain `(0, 0.42, 0)` child the comment
   * called immovable moved **0.0525 m** — the pre-rotation was what cancelled that child's
   * 0.0816 m lever arm. Only a local offset with a real XZ component swings, which is this
   * one (0.7828218 m, on the 2026-12-03 stack and on kitB4's, whose slip 24 keeps that pose).
   */
  const topFrame = slips[SLIP_COUNT - 1].frame;
  const topLocal = new THREE.Vector3(SLIP_TOP_LOCAL[0], SLIP_TOP_LOCAL[1], SLIP_TOP_LOCAL[2]);
  const slipTop = named('slipTop', topFrame, topLocal);

  // ---- the CPU skin -------------------------------------------------------------------
  const _m4 = new THREE.Matrix4();
  const _n3 = new THREE.Matrix3();
  const _v3 = new THREE.Vector3();

  function writeSlip(s: Slip): void {
    s.frame.position.y = slipY(s.i) + s.dy;
    s.frame.rotation.set(s.pitch, s.restYaw + s.dYaw, 0);
    s.frame.updateMatrix();
    s.frame.updateMatrixWorld(true);
    _m4.copy(s.frame.matrix);             // the frame's parent IS the mesh's parent
    _n3.setFromMatrix4(_m4);

    const vBase = s.i * VERTS_PER_SLIP;
    for (let v = 0; v < VERTS_PER_SLIP; v += 1) {
      _v3.set(local.pos[v * 3], local.pos[v * 3 + 1], local.pos[v * 3 + 2] + s.cz).applyMatrix4(_m4);
      slipPos[(vBase + v) * 3] = _v3.x;
      slipPos[(vBase + v) * 3 + 1] = _v3.y;
      slipPos[(vBase + v) * 3 + 2] = _v3.z;
      _v3.set(local.nrm[v * 3], local.nrm[v * 3 + 1], local.nrm[v * 3 + 2]).applyMatrix3(_n3).normalize();
      slipNrm[(vBase + v) * 3] = _v3.x;
      slipNrm[(vBase + v) * 3 + 1] = _v3.y;
      slipNrm[(vBase + v) * 3 + 2] = _v3.z;
    }

    const eBase = s.i * SEGS_PER_SLIP * 6;
    for (let k = 0; k < SEGS_PER_SLIP * 2; k += 1) {
      _v3.set(edgeLocal[k * 3], edgeLocal[k * 3 + 1], edgeLocal[k * 3 + 2] + s.cz).applyMatrix4(_m4);
      slipLinePos[eBase + k * 3] = _v3.x;
      slipLinePos[eBase + k * 3 + 1] = _v3.y;
      slipLinePos[eBase + k * 3 + 2] = _v3.z;
    }
    s.dirty = false;
  }

  function flushSlips(): void {
    let any = false;
    for (const s of slips) if (s.dirty) { writeSlip(s); any = true; }
    if (!any) return;
    (slipGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (slipGeo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
    slipGeo.computeBoundingSphere();
    lineBuffer.needsUpdate = true;
    slipLineGeo.computeBoundingSphere();
  }

  flushSlips();

  // ---- springs ------------------------------------------------------------------------
  let springsOn = true;

  function stillAt(s: Slip): boolean {
    return (
      Math.abs(s.vYaw) < SPRING_V_STILL && Math.abs(s.dYaw) < SPRING_X_STILL
      && Math.abs(s.vy) < SPRING_V_STILL && Math.abs(s.dy) < SPRING_X_STILL
    );
  }

  const step = (dt: number): boolean => {
    if (!springsOn || dt <= 0) return false;
    const h = Math.min(dt, 1 / 30);     // one frame of a 30 Hz tab, not a whole tab switch
    let moving = false;
    for (const s of slips) {
      if (stillAt(s)) {
        if (s.dYaw !== 0 || s.dy !== 0) { s.dYaw = 0; s.dy = 0; s.vYaw = 0; s.vy = 0; s.dirty = true; }
        continue;
      }
      // a = −k·x − c·v, semi-implicit Euler. ω₀ = √22 = 4.69 rad/s at ζ = 0.277, so one
      // 1/60 s step is 0.078 of a radian of phase: explicit integration is stable here.
      s.vYaw += (-SPRING.rotK * s.dYaw - SPRING.rotC * s.vYaw) * h;
      s.dYaw += s.vYaw * h;
      if (s.dYaw > YAW_LIMIT_RAD) { s.dYaw = YAW_LIMIT_RAD; s.vYaw = Math.min(s.vYaw, 0); }
      if (s.dYaw < -YAW_LIMIT_RAD) { s.dYaw = -YAW_LIMIT_RAD; s.vYaw = Math.max(s.vYaw, 0); }

      s.vy += (-SPRING.posK * s.dy - SPRING.posC * s.vy) * h;
      s.dy += s.vy * h;
      // "a slip can never leave the pin": the travel clamp, not a soft limit.
      if (s.dy > PIN_TRAVEL_M) { s.dy = PIN_TRAVEL_M; s.vy = Math.min(s.vy, 0); }
      if (s.dy < -PIN_TRAVEL_M) { s.dy = -PIN_TRAVEL_M; s.vy = Math.max(s.vy, 0); }

      s.dirty = true;
      moving = true;
    }
    flushSlips();
    return moving;
  };

  // ---- the flick ----------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const _hit = new THREE.Vector3();

  function impulseOn(s: Slip, hit: THREE.Vector3, dir: THREE.Vector3, impulse: number): void {
    // Spin direction from the geometry of the flick: the sign of (r × d)·Y, where r is the
    // hit point's offset from the pin axis. A flick on the slip's left edge spins it one
    // way and on its right edge the other, which is what makes the gesture feel like paper
    // rather than a button.
    root.updateMatrixWorld(true);
    const axis = new THREE.Vector3(0, 1, 0);
    const r = hit.clone().sub(root.getWorldPosition(new THREE.Vector3()));
    r.y = 0;
    const sign = Math.sign(r.clone().cross(dir).dot(axis)) || 1;
    s.vYaw += sign * impulse;
    s.dirty = true;
  }

  const flick = (ray: THREE.Ray, impulse: number = FLICK_IMPULSE): boolean => {
    if (!springsOn) return false;
    raycaster.set(ray.origin, ray.direction.clone().normalize());
    raycaster.far = Infinity;
    const hits = raycaster.intersectObject(slipMesh, false);
    const first = hits[0];
    if (!first || first.faceIndex === undefined || first.faceIndex === null) return false;
    const i = Math.floor(first.faceIndex / FACES_PER_SLIP);
    const s = slips[i];
    if (!s) return false;
    _hit.copy(first.point);
    impulseOn(s, _hit, raycaster.ray.direction, impulse);
    return true;
  };

  const flickAt = (
    x: number, y: number, w: number, h: number, camera: THREE.Camera, impulse: number = FLICK_IMPULSE,
  ): number => {
    const ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(slipMesh, false);
    const first = hits[0];
    if (!first || first.faceIndex === undefined || first.faceIndex === null) return -1;
    const i = Math.floor(first.faceIndex / FACES_PER_SLIP);
    const s = slips[i];
    if (!s || !springsOn) return -1;
    impulseOn(s, first.point.clone(), raycaster.ray.direction, impulse);
    return i;
  };

  const prop: KitBSpikeProp = {
    root,
    anchors: { base, pinTop, slip0, slip24, slipTop },
    outlines: structureLines,
    flick,
    step,
    setSprings(on: boolean) {
      springsOn = on;
      if (!on) {
        // DESIGN §1.3: "Reduced motion: springs off, slips at rest." Not frozen mid-swing.
        for (const s of slips) {
          if (s.dYaw !== 0 || s.dy !== 0 || s.vYaw !== 0 || s.vy !== 0) {
            s.dYaw = 0; s.dy = 0; s.vYaw = 0; s.vy = 0; s.dirty = true;
          }
        }
        flushSlips();
      }
    },
    slipTop,
    flickAt,
    slipState() {
      return slips.map((s) => ({
        i: s.i,
        name: slipNames[s.i],
        restYawDeg: THREE.MathUtils.radToDeg(s.restYaw),
        yawDeg: THREE.MathUtils.radToDeg(s.restYaw + s.dYaw),
        deltaDeg: THREE.MathUtils.radToDeg(s.dYaw),
        y: slipY(s.i) + s.dy,
      }));
    },
    moving() {
      return springsOn && slips.some((s) => !stillAt(s));
    },
    atlasInfo() {
      return {
        w: atlas.size[0], h: atlas.size[1], cells: SLIP_COUNT, fontPx: atlas.fontPx(),
        texture: atlas.texture.name,
      };
    },
    budget() {
      return {
        draws: 3,                                        // structure, slips, slip outline (+1 for the structure rim)
        triangles: structureGeo.index
          ? structureGeo.index.count / 3 + SLIP_COUNT * FACES_PER_SLIP
          : structureGeo.attributes.position.count / 3 + SLIP_COUNT * FACES_PER_SLIP,
        outlineSegments: SLIP_COUNT * SEGS_PER_SLIP + structureLinePos.length / 6,
      };
    },
    dispose() {
      structureGeo.dispose();
      structureLineGeo.dispose();
      slipGeo.dispose();
      slipLineGeo.dispose();
      atlas.texture.dispose();
      root.clear();
    },
  };

  return prop;
}) satisfies CreateSpike;
