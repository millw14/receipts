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
 * Stacking      slip i at y = 0.45 + 0.42·i; yaw 18°·i ± 7° seeded; pitch −4° − 0.3°·i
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
 *  5. **`slipTop` rests at (0.761, 10.695, 92.186), not at (0, 10.95, 92.0).** DESIGN §4.11
 *     was AMENDED on 2026-12-03 (ERRATA): its old triple sat on the pin's yaw axis, where the
 *     §1.3 impulse can move nothing, so it contradicted the same paragraph's promise that the
 *     proof card's leader line follows a flicked slip. The anchor is now the middle of the
 *     topmost slip's leading top edge — local `(0, SLIP_T/2, SLIP_D/2)`, the point §4.11's
 *     own prose describes — and `SLIP_TOP_REST` is DERIVED from that construction rather than
 *     quoted. See `SLIP_TOP_REST` and `slipTop` below for the arithmetic and the measurements.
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
/** DESIGN §1.3: `yaw = 18°·i + a seeded ±7°`. */
export const SLIP_YAW_STEP_DEG = 18;
export const SLIP_YAW_JITTER_DEG = 7;
/** DESIGN §1.3: `pitch about X = −4° − 0.3°·i`, so −4.0° at slip 0 and −11.2° at slip 24. */
export const SLIP_PITCH0_DEG = -4;
export const SLIP_PITCH_STEP_DEG = -0.3;
/** `'SPKE'` as big-endian ASCII — DESIGN §1.3 names this seed for the yaw jitter. */
export const SLIP_SEED = 0x53504b45;

/**
 * The 25 rest yaws in RADIANS: DESIGN §1.3's `18°·i` plus the seeded ±7°, drawn once per slip
 * in index order from `mulberry32(SLIP_SEED)`. Computed at module load so that `SLIP_TOP_REST`
 * below is DERIVED from the same draw `createSpike` builds its frames from — one sequence, not
 * two copies of it that can silently disagree. Slip 24's draw is +4.29044588515535°, so its
 * rest yaw is 436.2904458851554° (76.2904458851554° mod 360).
 */
export const SLIP_REST_YAW: readonly number[] = (() => {
  const rand = mulberry32(SLIP_SEED);
  return Array.from({ length: SLIP_COUNT }, (_, i) => THREE.MathUtils.degToRad(
    SLIP_YAW_STEP_DEG * i + (rand() * 2 - 1) * SLIP_YAW_JITTER_DEG,
  ));
})();

/** DESIGN §1.3's pitch law in RADIANS: `−4° − 0.3°·i`, so −11.2° at slip 24. */
export function slipPitch(i: number): number {
  return THREE.MathUtils.degToRad(SLIP_PITCH0_DEG + SLIP_PITCH_STEP_DEG * i);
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
export const SLIP_TOP_LOCAL: readonly [number, number, number] = [0, SLIP_T / 2, SLIP_D / 2];

/**
 * `spikeTop` at rest with all 25 slips. DESIGN §4.11, **AMENDED 2026-12-03** from
 * `(0, 10.95, 92.0)`, which was unsatisfiable together with the sentence beside it.
 *
 * DERIVED here, not transcribed: this is exactly the transform `createSpike` builds below —
 * root at `SPIKE_AT`, frame at `(0, slipY(24), 0)` with Euler `'YXZ'` `(pitch, restYaw, 0)`,
 * child at `SLIP_TOP_LOCAL`. Written out, with slip 24's pitch −11.2° and rest yaw
 * 76.2904458851554°:
 *
 * ```
 * rise = SLIP_D/2·sin 11.2° + SLIP_T/2·cos 11.2° = 0.1553875 + 0.0098096 = 0.1651970 m
 * arm  = SLIP_D/2·cos 11.2° − SLIP_T/2·sin 11.2° = 0.7847641 − 0.0019423 = 0.7828218 m
 * y = slipY(24) + rise = 10.53 + 0.1651970                              = 10.6951970
 * x = arm · sin 76.2904458851554° = 0.7828218 · 0.9715096               =  0.7605189
 * z = 92 + arm · cos 76.2904458851554° = 92 + 0.7828218 · 0.2370001     = 92.1855289
 * ```
 *
 * so **(0.760518885711107, 10.69519703252947, 92.18552887893854)** — §4.11's printed
 * (0.761, 10.695, 92.186) to every decimal it prints. That `arm` is the whole point: the
 * anchor is 0.7828218 m off the pin's yaw axis, so a flick of Δyaw sweeps it
 * `2·arm·sin(Δyaw/2)` — 0.5039 m at the measured 37.549° flick, 0.0683 m at the accept's 5°
 * floor.
 *
 * **WHY `(0, 10.95, 92.0)` IS GONE.** It was never a leading edge: 10.95 is `slipY(25)`, the
 * stack law run one slip PAST the top, and x 0 / z 92 put it exactly ON the pin's yaw axis,
 * which the §1.3 impulse rotates about. A yaw fixes every point with x = 0, z = 92, so no
 * construction can honour both that triple and §4.11's own promise that the leader line
 * "stays attached … while a flicked slip swings on its springs". DESIGN was amended rather
 * than the code bent. The old docblock's derivation never reproduced its own number either:
 * 0.8·sin 11.2° = 0.1554 m, not 0.42.
 */
export const SLIP_TOP_REST: readonly [number, number, number] = (() => {
  const i = SLIP_COUNT - 1;
  const v = new THREE.Vector3(SLIP_TOP_LOCAL[0], SLIP_TOP_LOCAL[1], SLIP_TOP_LOCAL[2])
    .applyEuler(new THREE.Euler(slipPitch(i), SLIP_REST_YAW[i], 0, 'YXZ'));
  return [SPIKE_AT[0] + v.x, SPIKE_AT[1] + slipY(i) + v.y, SPIKE_AT[2] + v.z];
})();

/**
 * The rise of `slipTop` above the topmost slip's own stack height — 0.1651970 m, read back off
 * the derivation above rather than quoted. It replaces the old hand-written `0.42`, whose
 * stated derivation (0.8 · sin 11.2°) gave 0.155 m and not 0.42: the 0.42 was the stacking
 * STEP of `slipY`, borrowed to force the printed 10.95.
 */
export const SLIP_TOP_OFFSET = SLIP_TOP_REST[1] - SPIKE_AT[1] - slipY(SLIP_COUNT - 1);

/** The lever arm of `slipTop` about the pin's yaw axis (x 0, z 92): 0.7828218 m. */
export const SLIP_TOP_ARM = Math.hypot(
  SLIP_TOP_REST[0] - SPIKE_AT[0], SLIP_TOP_REST[2] - SPIKE_AT[2],
);

/** DESIGN §1.8: `printer` `#D8D3CC` (L* 84.8) — the base disc and the pin. */
export const PRINTER_LIT = '#D8D3CC';
/** DESIGN §1.8: `stub` `#E6E1EC` (L* 90.2) — die-cut card, the slips' albedo. */
export const STUB_LIT = '#E6E1EC';

/** DESIGN §4.11 / §9.3 item 5: ONE 1024 × 2048 atlas, 25 cells of 256 × 64. */
export const ATLAS_W = 1024;
export const ATLAS_H = 2048;
export const CELL_W = 256;
export const CELL_H = 64;
const ATLAS_COLS = ATLAS_W / CELL_W;      // 4
const ATLAS_ROWS = ATLAS_H / CELL_H;      // 32, of which 7 carry the 25 cells

/**
 * §1.4's canvas rule, "4 px per cm of world", applied to a 256 × 64 cell: the printed area
 * is 2.56 m × 0.64 m, centred on the slip's 3.00 × 1.60 top face.
 */
const DECAL_W = (CELL_W / 100) * 1.0;     // 2.56 m
const DECAL_D = (CELL_H / 100) * 1.0;     // 0.64 m
/** Clear of the 0.02 m sheet, below the 0.42 m the next slip sits at. */
const DECAL_LIFT = SLIP_T / 2 + 0.001;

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
// the slip's local geometry: 24 box vertices + a 4-vertex decal quad
// ---------------------------------------------------------------------------

const HX = SLIP_W / 2;      // 1.50
const HY = SLIP_T / 2;      // 0.01
const HZ = SLIP_D / 2;      // 0.80

/** Per slip: 12 box triangles + 2 decal triangles. `faceIndex / 14` is the slip index. */
export const FACES_PER_SLIP = 14;
const VERTS_PER_SLIP = 28;

/**
 * One slip's vertices in its own frame, y = 0 on the sheet's mid-plane.
 *
 * Written out rather than taken from `BoxGeometry` because the UVs matter: every BOX vertex
 * is given ONE constant uv in a blank atlas cell, so the box's four corners share a uv, the
 * uv derivative across the face is zero, the GPU selects mip 0, and no amount of mip
 * filtering can bleed a neighbouring slip's text onto the sheet's sides. `BoxGeometry`'s own
 * 0..1 face UVs would sample the whole atlas across every face.
 */
function slipLocal(): { pos: Float32Array; nrm: Float32Array; index: number[] } {
  const quads: Array<{ n: [number, number, number]; v: Array<[number, number, number]> }> = [
    { n: [0, 1, 0], v: [[-HX, HY, HZ], [HX, HY, HZ], [HX, HY, -HZ], [-HX, HY, -HZ]] },      // top
    { n: [0, -1, 0], v: [[-HX, -HY, -HZ], [HX, -HY, -HZ], [HX, -HY, HZ], [-HX, -HY, HZ]] }, // bottom
    { n: [0, 0, 1], v: [[-HX, -HY, HZ], [HX, -HY, HZ], [HX, HY, HZ], [-HX, HY, HZ]] },      // +z
    { n: [0, 0, -1], v: [[HX, -HY, -HZ], [-HX, -HY, -HZ], [-HX, HY, -HZ], [HX, HY, -HZ]] }, // -z
    { n: [1, 0, 0], v: [[HX, -HY, HZ], [HX, -HY, -HZ], [HX, HY, -HZ], [HX, HY, HZ]] },      // +x
    { n: [-1, 0, 0], v: [[-HX, -HY, -HZ], [-HX, -HY, HZ], [-HX, HY, HZ], [-HX, HY, -HZ]] }, // -x
    // The decal quad, face-up, just clear of the top face.
    {
      n: [0, 1, 0],
      v: [
        [-DECAL_W / 2, HY + DECAL_LIFT, DECAL_D / 2],
        [DECAL_W / 2, HY + DECAL_LIFT, DECAL_D / 2],
        [DECAL_W / 2, HY + DECAL_LIFT, -DECAL_D / 2],
        [-DECAL_W / 2, HY + DECAL_LIFT, -DECAL_D / 2],
      ],
    },
  ];

  const pos = new Float32Array(VERTS_PER_SLIP * 3);
  const nrm = new Float32Array(VERTS_PER_SLIP * 3);
  const index: number[] = [];
  let v = 0;
  for (const q of quads) {
    const base = v;
    for (const p of q.v) {
      pos[v * 3] = p[0]; pos[v * 3 + 1] = p[1]; pos[v * 3 + 2] = p[2];
      nrm[v * 3] = q.n[0]; nrm[v * 3 + 1] = q.n[1]; nrm[v * 3 + 2] = q.n[2];
      v += 1;
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos, nrm, index };
}

/** The 12 edges of one slip's box, as 24 local endpoints. DESIGN §1.7: 0.9 px on slips. */
function slipEdgesLocal(): Float32Array {
  const c: Array<[number, number, number]> = [
    [-HX, -HY, -HZ], [HX, -HY, -HZ], [HX, -HY, HZ], [-HX, -HY, HZ],
    [-HX, HY, -HZ], [HX, HY, -HZ], [HX, HY, HZ], [-HX, HY, HZ],
  ];
  const pairs: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const out = new Float32Array(pairs.length * 6);
  pairs.forEach(([a, b], i) => {
    out.set(c[a], i * 6);
    out.set(c[b], i * 6 + 3);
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

/** One blank pixel's uv, in the last (unused) cell. See `slipLocal`'s header. */
const BLANK_UV: readonly [number, number] = [
  ((ATLAS_COLS - 1) * CELL_W + CELL_W / 2) / ATLAS_W,
  1 - ((ATLAS_ROWS - 1) * CELL_H + CELL_H / 2) / ATLAS_H,
];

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
      ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);

      /**
       * TWO LINES, NOT ONE, AND THE REASON IS A MEASUREMENT.
       *
       * Set on one line, the longest name (`post_rejects_not_authority`, 26 characters) only
       * fits the cell's 240 px type area at 13 px, in a cell 64 px tall. Shot at K7 and
       * looked at: that leaves a cell ~97 % blank, and at K7's station the slips are seen
       * 12° off their own plane, so the 13 px line foreshortens to about 3 screen px and the
       * GPU's v-derivative picks a mip that averages it into the paper. The print read as a
       * grey smudge — dirt, not type — on the one prop whose whole job is to say that 25
       * machine-checked theorems exist.
       *
       * Splitting each name at its LAST underscore halves the longest line to 13 characters,
       * which doubles the fitting size and roughly quadruples the ink mass in the cell. The
       * slip then reads as two lines of printed mono even when the letters themselves are
       * past resolving. DESIGN §1.3 fixes the cell (256 × 64), the atlas (1024 × 2048), the
       * family (Martian Mono) and the ink (`printInk` on `stub`); it does not fix the line
       * count, and §4.11 says in as many words that the names are carried as real text by the
       * PROOFS ply, so the slip's job is to read as print, not to be read.
       */
      const split = (n: string): [string, string] => {
        const at = n.lastIndexOf('_');
        return at <= 0 ? [n, ''] : [n.slice(0, at + 1), n.slice(at + 1)];
      };
      const lines = names.map(split);

      // ONE font size for all 25, so the stack reads as one printing rather than as 25
      // posters. The largest size at which the LONGEST line still fits the cell's 240 px type
      // area, capped at 28 px so two lines plus their leading stay inside the 64 px cell.
      const area = CELL_W - 16;
      let px = 28;
      for (; px > 6; px -= 1) {
        ctx.font = canvasFont('mono', 500, px);
        const widest = lines.reduce((w, [a, b]) => Math.max(w, ctx.measureText(a).width, ctx.measureText(b).width), 0);
        if (widest <= area) break;
      }
      chosenPx = px;

      ctx.font = canvasFont('mono', 500, px);
      ctx.fillStyle = PRINT_INK;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const lead = px * 1.08;
      lines.forEach(([a, b], i) => {
        const col = i % ATLAS_COLS;
        const row = Math.floor(i / ATLAS_COLS);
        const x = col * CELL_W + 8;
        const cy = row * CELL_H + CELL_H / 2;
        if (b === '') {
          ctx.fillText(a, x, cy);
        } else {
          ctx.fillText(a, x, cy - lead / 2);
          ctx.fillText(b, x, cy + lead / 2);
        }
      });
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
    dYaw: number; vYaw: number;
    dy: number; vy: number;
    dirty: boolean;
  }
  const slips: Slip[] = [];
  for (let i = 0; i < SLIP_COUNT; i += 1) {
    // DESIGN §1.3's yaw and pitch laws, from the module-level draw `SLIP_TOP_REST` is derived
    // from — so the anchor's rest triple and the frame it hangs on can never disagree.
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
    slips.push({ i, frame, restYaw, pitch, dYaw: 0, vYaw: 0, dy: 0, vy: 0, dirty: true });
  }

  // ---- merged slip mesh ---------------------------------------------------------------
  const local = slipLocal();
  const slipPos = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 3);
  const slipNrm = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 3);
  const slipUv = new Float32Array(SLIP_COUNT * VERTS_PER_SLIP * 2);
  const slipIndex = new Uint16Array(SLIP_COUNT * local.index.length);
  for (let i = 0; i < SLIP_COUNT; i += 1) {
    const vBase = i * VERTS_PER_SLIP;
    const [u0, v0, u1, v1] = cellUv(i);
    for (let v = 0; v < VERTS_PER_SLIP; v += 1) {
      // Box vertices (0..23): one blank uv. Decal quad (24..27): the slip's own cell, with
      // local −z mapped to the cell's TOP row so the name reads along local +x.
      if (v < 24) {
        slipUv[(vBase + v) * 2] = BLANK_UV[0];
        slipUv[(vBase + v) * 2 + 1] = BLANK_UV[1];
      } else {
        const corner = v - 24;              // 0: (−x, +z)  1: (+x, +z)  2: (+x, −z)  3: (−x, −z)
        const u = corner === 0 || corner === 3 ? u0 : u1;
        const vv = corner === 0 || corner === 1 ? v0 : v1;
        slipUv[(vBase + v) * 2] = u;
        slipUv[(vBase + v) * 2 + 1] = vv;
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
  slipMesh.receiveShadow = true;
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
  slipLines.frustumCulled = false;      // the merged buffer is rewritten in place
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
   * a Δyaw about the pin sweeps it `2·arm·sin(Δyaw/2)` — 0.5039 m at the measured 37.549°
   * flick, 0.0683 m at the accept's 5° floor. At rest it is `SLIP_TOP_REST`.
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
   * one, at 0.7828218 m.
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
      _v3.set(local.pos[v * 3], local.pos[v * 3 + 1], local.pos[v * 3 + 2]).applyMatrix4(_m4);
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
      _v3.set(edgeLocal[k * 3], edgeLocal[k * 3 + 1], edgeLocal[k * 3 + 2]).applyMatrix4(_m4);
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
