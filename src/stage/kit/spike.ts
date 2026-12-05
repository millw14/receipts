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
 * Stacking      slip i at y = 0.45 + 0.42·i; yaw and pitch: ONE RUN toward +z, see `SLIP_YAW_DEG`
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
 *     construction rather than quoted. kitB4's one-run law keeps slip 24 on §1.3's pose so
 *     that the derivation still lands on the ruled triple.
 *
 *  6. **THE SLIPS LEAN TOWARD THEIR CAMERAS, AND EACH IS A SMALL RECEIPT** (kitB4). See the
 *     one-run block at `SLIP_YAW_DEG`, the torn foot at `TEAR_TEETH` and the cell grid at
 *     `ATLAS_COLS`. DESIGN §1.3's yaw and pitch laws are replaced; its sizes, stack heights,
 *     springs, seed and ±7° jitter are not.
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
 * THE STACK FACES ITS CAMERAS (kitB4; ERRATA 2026-12-03 21:17 and 2026-12-04 01:16 (i)).
 *
 * The rule: at K7 AND at M7, at least 12 of the 25 slips project with |n·v| ≥ 0.35, and it
 * holds across ±10° of camera azimuth about the key's look point. DESIGN §1.3's laws — yaw
 * `18°·i ± 7°`, pitch `−4° − 0.3°·i` — give **0** at K7 for every azimuth (the positive control
 * in spike.test.ts): a slip pitched 4–11° is edge-on from an eye at the stack's own height.
 *
 * WHICH K7. The slips are solved against the K7 that `cam4` ships (intro-redesign-cam4 89be3a8,
 * cam3's re-solve under 21:17): pos (11.6231, 27.4011, 146.0507), look (−6.4096, 6.2430,
 * 86.1096) — a raised eye on the +z side, the SAME side as M7 (4.80, 6.60, 108). So ONE run
 * serves both keys. kitB4's first pass was solved against head's K7 (−60.85, 8.40, 92.00), which
 * stood 106.7° away from M7's bearing and forced two runs (slips 0–11 toward M7, 12–23 toward
 * K7); from cam4's station that stack scored exactly 12 and M7 looked up into 13 undersides (a
 * violet "pagoda" over the readable run), and the two runs read as two objects. This law scores
 * 0 from head's old K7 — the test pins that too, so a base that still carries it fails loudly.
 *
 * ```
 * slips 0–23   yaw 198° ± 7° (DESIGN §1.3's jitter, the same mulberry32 draw), each hanging from
 *              a pierce 0.2 m inside its raised back edge, its torn foot out toward +z and the eye;
 *              lean 6° (slip 0, over the base disc), then 18° (slip 1) → 32° (slip 23), linearly:
 *              the higher a slip sits above M7's 6.6 m eye, the more it must tip its face down
 * slip 24      DESIGN §1.3's own law, unchanged: yaw 18°·24 ± 7°, pitch 4° + 0.3°·24 = 11.2°,
 *              pierced through the middle — see "WHY SLIP 24 KEEPS §1.3" below
 * ```
 *
 * 198° is the yaw whose lean faces +z, 18° toward +x: between K7's bearing from the spike
 * (atan2(11.6, 54.0) = 12°) and M7's (atan2(4.8, 16.0) = 17°). Measured with
 * `scr/out/kitB4/tools/s5.mjs` (the census and the exact footprint clearance of opt.mjs) and
 * pinned in spike.test.ts: K7 24 of 25 (every slip 0–23 ≥ 0.52), M7 23 of 25 (every slip 0–23
 * on its decal side, ≥ 0.34, so no underside reads), at every azimuth in −10..+10; nearest
 * slip-to-slip clearance 0.079 m beyond the 0.02 m sheet (slips 0/1); lowest point over the
 * base rim 0.364 m against its 0.30 m top.
 *
 * WHY SLIP 24 KEEPS §1.3. `slipTop` is the middle of slip 24's raised top edge and DESIGN §4.11
 * (ERRATA 2026-12-03 15:10) RULES its rest triple, (0.760519, 10.695197, 92.185529), which
 * `stub.test.ts` pins to six places. The triple's 0.165 m rise over its 0.783 m arm IS an 11.2°
 * lean at yaw 76.29°, so no other pose of the top slip lands on it. The topmost slip keeps §1.3's
 * pose exactly — the ruled anchor reproduces to 1.2e−7 m — and reads as the flatter top sheet
 * (|n·v| 0.21 from K7; its underside, −0.32, from M7's low eye: one sheet, not a pagoda).
 * ---------------------------------------------------------------------------------------
 */
/** The run's yaw before the seeded jitter, in degrees: the lean faces +z, 18° toward +x. */
export const SLIP_YAW_DEG = 198;
/** DESIGN §1.3's seeded jitter, ±7°. */
export const SLIP_YAW_JITTER_DEG = 7;
/** `'SPKE'` as big-endian ASCII — DESIGN §1.3 names this seed for the yaw jitter. */
export const SLIP_SEED = 0x53504b45;
/** Slips 0–23 hang from a pierce 0.2 m inside their raised back edge: the sheet's centre sits 0.6 m out. */
export const SLIP_CZ = -0.6;
/** The lean of slip 0 (over the base disc), and of slips 1 and 23, between which it runs linearly. */
export const SLIP_LEAN_0_DEG = 6;
export const SLIP_LEAN_1_DEG = 18;
export const SLIP_LEAN_23_DEG = 32;
/** The topmost slip, which keeps DESIGN §1.3's own pose so `slipTop` rests on §4.11's ruled triple. */
export const SLIP_TOP_INDEX = SLIP_COUNT - 1;
/** DESIGN §1.3's yaw law, `18°·i ± 7°`, which slip 24 keeps. */
export const SLIP_DESIGN_YAW_STEP_DEG = 18;
export const SLIP_DESIGN_YAW_JITTER_DEG = 7;

/**
 * The 25 rest yaws in RADIANS: the run's yaw plus the seeded ±7°, drawn once per slip in index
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
    return THREE.MathUtils.degToRad(SLIP_YAW_DEG + j * SLIP_YAW_JITTER_DEG);
  });
})();

/** The pitch law in DEGREES, as a positive lean: see the block above. */
export function slipLeanDeg(i: number): number {
  if (i === 0) return SLIP_LEAN_0_DEG;
  if (i === SLIP_TOP_INDEX) return 4 + 0.3 * i;   // DESIGN §1.3: pitch −4° − 0.3°·i
  return SLIP_LEAN_1_DEG + ((SLIP_LEAN_23_DEG - SLIP_LEAN_1_DEG) * (i - 1)) / (SLIP_TOP_INDEX - 2);
}

/** The pitch about the slip's long axis in RADIANS (negative: its raised edge is local +z). */
export function slipPitch(i: number): number {
  return -THREE.MathUtils.degToRad(slipLeanDeg(i));
}

/** Where slip `i`'s centre sits along its own local z from the pierce: 0 for the top slip. */
export function slipCz(i: number): number {
  return i === SLIP_TOP_INDEX ? 0 : SLIP_CZ;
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
 * (0.761, 10.695, 92.186). kitB4's one-run law leaves slip 24 on §1.3's own pose (see "WHY SLIP 24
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

/**
 * THE SLIPS CAST NO SHADOW; THE PIN AND THE BASE DO (kitB4 polish 2; ERRATA 2026-12-04 01:18 (d)'s
 * remainder, the verifier's "straight violet bar" across the ground under the M4 candles).
 *
 * Measured by toggling each part's `castShadow` on the rendered frame (`scr/out/kitB4/tools/
 * spikecast.js`, positive control: hiding the whole spike). At M4 (390 × 844, scroll 8200) the
 * bar is the SLIP STACK's shadow — 833 changed px, deep-violet share of the frame 0.553 % →
 * 0.443 % — and the pin and base only 60. At K7 (head's key, 1440 × 900) the stack's shadow is
 * 9463 px, a violet slab on the road beside the base and violet bands striped down the pin where
 * each slip shades it (deep violet 1.322 % → 0.603 %); the pin and base, 76. A slip is a 2 cm
 * paper card 92 m down the road: its shadow says nothing the slip does not, and from M4 and the
 * crane it lays a second, long violet stroke under the chart. The pin keeps its thin shadow line
 * and the base its contact crescent, which is what grounds the spike.
 *
 * After, on the dpr-2 M4 frame: the strip under the candles, (400, 700)–(520, 730), is 20.69 %
 * deep violet in the verifier's frame and 5.31 % now. What is left is the PIN's own line, which
 * the shadow map's texel at M4 breaks into dashes: a resolution matter for `mat`, not a kit one.
 */
export const SLIPS_CAST_SHADOW = false;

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
 * THE UNDERSIDE IS THE BACK OF THE SAME SHEET (kitB4 polish 2; the verifier's M4 must-fix).
 *
 * The slips lean toward K7 and M7 on the +z side, so M4 — at (−10, 9.5, 30.5), 62 m down the
 * road on the −z side — looks UP at the undersides of every slip above its eye. With a −y normal
 * each underside faces away from the sun, the law takes it to `stub`'s back-face shade
 * (`#423C70`, L* 28.3), and the twelve of them stacked 0.42 m apart drew the spike as one solid
 * deep-violet slab. Measured on the 390 × 844 dpr-2 M4 frame (scroll 8200), spike crop
 * (400, 360)–(700, 920), `L* < 45 && b − r > 30`: 6.90 % in the verifier's frame, 2.32 % with
 * this underside and `SLIPS_CAST_SHADOW` off; the whole frame 1.17 % → 0.57 %.
 *
 * A slip is 2 cm paper, not a slab: lit from above, its back reads as paper, not as the ink.
 * So the bottom strip is shaded WITH THE TOP'S NORMAL (+1 here, in the slip's own frame): the
 * law gives the underside exactly the tone its own lit face has — the paper's back, blank,
 * because every non-top vertex samples the atlas's blank texel — and the stack reads as sheets
 * of paper from either side. From K7 and M7 nothing changes: they see the tops. Over the T the
 * spike is on screen the tops face the sun — n·l 0.615 to 0.748 for all 25 slips from T 32.0
 * to 48.6 (`scr/out/kitB4/tools/slipsun.ts`, the rest poses against light.ts's sun) — so "the
 * top's normal" and "toward the light" are the same choice, and the underside is never put in
 * shade by the terminator.
 */
export const UNDERSIDE_NORMAL_Y = 1;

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
  // top (+y) and bottom (−y): a column per tear segment, back edge straight above it. The
  // BOTTOM carries the TOP's normal (`UNDERSIDE_NORMAL_Y`): see the note there.
  for (const [y, n, top] of [[HY, [0, 1, 0], true], [-HY, [0, UNDERSIDE_NORMAL_Y, 0], false]] as const) {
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
/** One slip's local mesh, read-only, for `spike.test.ts` (the underside's normal). */
export const SLIP_LOCAL: Readonly<Pick<SlipLocal, 'pos' | 'nrm' | 'index'>> = LOCAL;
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

/**
 * THE VISIBLE LINE TELLS THE SLIPS APART (ERRATA 2026-12-04 22:20, K7 slips: "no two visible
 * slip lines read the same at 1440 and 1920 V 17.0"). In the stack each slip covers the one below
 * it down to its front strip, so a slip shows ONE line — and `splitName`'s balanced split put
 * `wrong_owner`, `wrong_size`, `unsigned`, `frame`, `header`, `ok` and `write_far` on two slips
 * each (init_* / post_*, read_* / mem_*): the closing image read as a copy-paste bug.
 *
 * ONE LINE PER SLIP (kitB6 polish, verifier visual note): the line is the theorem's FAMILY — its
 * first word — then `·`, then the rest. A second line above it does not fit the strip a slip
 * shows: the first build set `rejects` there for the nine longest names, and at K7 it peeked
 * half-clipped out from under the slip above, crowding the line that reads. So the slip prints
 * the rejection's SUBJECT and drops the verb `rejects` — on every rejection theorem, so the stack
 * is consistent (`post·full` beside `post·wrong_owner`): `init_rejects_wrong_owner` prints
 * `init·wrong_owner`, `post_rejects_wrong_owner` prints `post·wrong_owner`. The full names are
 * real text on the PROOFS ply (§4.11); the slip has to READ as a receipt, and tell itself apart.
 * Every line then fits `SLIP_LINE_CHARS`; a name that still does not (none of the 25) moves its
 * leading words up to a first line rather than overflowing.
 *
 * 18 is the narrowest budget every name fits: `post·uninitialized`, `post·not_authority` and
 * `init·writes_header` are 18. The mono face is monospaced, so characters are width.
 */
export const SLIP_LINE_CHARS = 18;
export const SLIP_FAMILY_SEP = '\u00b7';
/** The verb every rejection theorem shares, which the slip leaves to the PROOFS ply. */
export const SLIP_DROPPED_WORD = 'rejects';
export function slipLines(n: string): [string, string] {
  const all = n.split('_').filter((w) => w !== '');
  if (all.length < 2) return ['', n];
  const family = all[0];
  const words = [family, ...all.slice(1).filter((w, i, rest) => w !== SLIP_DROPPED_WORD || rest.length === 1)];
  let k = 1;
  // move words to line 1 while the visible line is over budget and one word would remain
  while (k < words.length - 1 && family.length + 1 + words.slice(k).join('_').length > SLIP_LINE_CHARS) k += 1;
  const top = words.slice(1, k).join('_');
  return [top, `${family}${SLIP_FAMILY_SEP}${words.slice(k).join('_')}`];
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
       * theorem's name in one line of mono (`slipLines`: `family·rest`, unique per slip), a
       * solid foot rule — and below it the torn edge, which is geometry.
       *
       * NO WORDS BUT THE NAME. The rows are drawn bars, not text: DESIGN §4.11 gives the slip
       * its name and §9.1 (ERRATA 19:03) forbids copy outside §4, so the small print is
       * texture. The names themselves are carried as real text by the PROOFS ply (§4.11); the
       * slip's job is to READ as a printed receipt at 40–140 px, not to be read.
       */
      // [line 1, line 2]: line 2 is the one the stack shows (`slipLines`).
      const lines = names.map(slipLines);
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
        if (a !== '') ctx.fillText(a, mx, base2 - lead);
        ctx.fillText(b, mx, base2);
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
    // The run's yaw and pitch laws (kitB4), from the module-level draw `SLIP_TOP_REST` is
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
  /*
   * NO STIPPLE on the slips (ERRATA 2026-12-04 18:10, mat4 small items (1)). §1.7's shadow-edge
   * stipple is a pale-on-ink speckle; on 25 small, steeply lit slips at K7 it read as white
   * stipple scattered over the stack (mat4's specks.mjs counted it). The slips neither cast nor
   * receive (below), so the stipple had no shadow edge to dress, only terminators. A uniform
   * (`uStippleOn`), not a define: still the one InkPaper program.
   */
  const slipMat = m.make({
    lit: STUB_LIT,
    bite: BITE.diecut,
    grain: GRAIN.paper,
    stipple: false,
    decal: { map: atlas.texture, printFront: slipPrintFront, s0: -1, s1: 0 },
  });
  const slipMesh = new THREE.Mesh(slipGeo, slipMat);
  slipMesh.name = 'spike.slips';
  slipMesh.castShadow = SLIPS_CAST_SHADOW;
  /**
   * The slips do not RECEIVE. kitB4, shot at K7 and looked at: leaning 26–30° toward the eye,
   * each slip lies in the shadow of the one 0.42 m above it, and the stack read as 13 violet
   * bands with a white hairline each — the "violet fins" again, from shadow instead of from
   * edge-on geometry. Unshadowed, each slip is paper with its print, shaded only by its own
   * terminator. Since polish 2 they do not CAST either: see `SLIPS_CAST_SHADOW`.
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
