/**
 * src/stage/kit/finishTapes.ts — THE FINISH RIBBONS. Owner `kitB`. DESIGN §1.3, §4.8.
 *
 * ```
 * Ribbons  0.12 m TALL. Target at y 14.2 (green), stop at y 3.4 (red)
 * Poles    r 0.12, ONLY at the two ends of each ribbon: z 33.5 and 80.0, x ±4.4.
 *          There are no intermediate poles
 * Rise     T 27.2–28.0
 * Snap     at z 68.1 the TARGET ribbon BREAKS (ERRATA 2026-12-03 21:21): it flashes `hiWorld`
 *          for 0.1 s, then each half recoils to its OWN pole on `--r-ease-slam` and hangs
 *          from the pole top with a 3° settle. The whole snap is 0.6 s (SNAP_S, ERRATA
 *          2026-12-04 01:16 (j)). No half ever crosses the candle band
 * Line     the PRINTED TARGET LINE (ERRATA 2026-12-06 18:06): a green strip at y 14.2 in the
 *          chart's own plane (x 0), from candle 0's near face to candle 39's far face. It is
 *          PRINTED AT THE TOUCH: drawn from the snap's first instant (candle 31, T 31.3), when it
 *          flashes with the breaking ribbons, and it STAYS through the snap and the hold, so
 *          candle 31's body is seen crossing the target at K4snap, K4, M4snap and M4. Before the
 *          touch the two ribbons alone mark the target (scene10 polish: three green rules
 *          stacked at y 14.2 before the touch muddied the one that matters)
 * Stop     the stop ribbons stay true (y 3.4, both sides, red) but print LIGHTER than the
 *          target (`STOP_INK`, the red cut toward the ground's paper), so the payoff reads
 *          TARGET HIT, not STOP (ERRATA 2026-12-06 18:06)
 * Ink      outcome ink only from beat 4, through `uOutcomeInk`
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * THE PRINTED TARGET LINE (scene10, ERRATA 2026-12-06 18:06 "The target line at the payoff").
 * After the 21:21 break below, the K4 and M4 holds (and the autoplay 4b pause, which waits past
 * the touch) showed no target at all: a small ring around candle 31's top and the two red stop
 * ribbons alone under the chart, so the frame read STOP more than TARGET HIT (repinI check).
 * Keeping the x ±4.4 ribbons whole does NOT fix it, measured on the real chart at K4 1440: from
 * the K4 eye (y 37.2, 180.6 m off the road) a ribbon 4.4 m nearer the camera projects as if it
 * were at y 13.62 in the chart's plane, and the far one as if at y 14.75, so candle 31's body
 * (14.05 → 14.37) sits BETWEEN them, crossing neither, while candle 30 (high 13.985) appears to
 * cross the near one first — a false first touch (scr/out/scene10, the whole-ribbon trial). Only
 * a line in the chart's own plane tells the truth from every camera: this one. It is a 2 cm
 * strip 0.12 m tall, like the ribbons, at x 0; inside a candle's body it is hidden, so candle
 * 31's body visibly breaks across it and every candle before 31 (all under 14.0) stands clear
 * below it. The ribbons on the poles still break and hang (21:21), so the finish tape keeps its
 * snap and the printed line keeps the target.
 *
 * ---------------------------------------------------------------------------------------
 * THE LAYOUT, READ OUT IN FULL, BECAUSE §1.3's ROW IS AMBIGUOUS AND THE STUB READ IT THE
 * OTHER WAY.
 *
 * "Poles only at the two ends of each ribbon: z 33.5 and 80.0, x ±4.4" is four pole
 * positions. Two readings fit: a ribbon ACROSS the road between x −4.4 and x +4.4 (so two
 * ribbons per level, at z 33.5 and at z 80.0), or a ribbon ALONG the road from z 33.5 to
 * z 80.0 (so two ribbons per level, at x −4.4 and x +4.4). §4.8 settles it: the snap happens
 * **at z 68.1**, candle 31's z, and breaks "the target ribbon's two halves". A ribbon at
 * z 33.5 or z 80.0 has nothing at z 68.1 to break, so the ribbons run ALONG the road and
 * each one breaks where candle 31 crosses it. Four poles, four ribbons, five ribbon pieces
 * once the target pair is cut at z 68.1.
 *
 * THE SNAP IS A BROKEN FINISH TAPE, NOT A FALL (ERRATA 2026-12-03 21:21; kitB3). §4.8 asked
 * the halves to "fall flat onto the tape rather than swinging down through the chart". No path
 * from y 14.2 to the tape avoids the chart in projection from a near-side camera, and the
 * 1b-b-r art director watched a dark bar sweep through candles 0–15. So the target ribbon
 * BREAKS where candle 31 touches it, and each half does what a cut finish tape does:
 *
 *   flash   sn 0 → 1/6 (0.1 s): both target ribbons flash `hiWorld` `#E9E64A`, still whole
 *           in shape. The colour falls back to the green over the next 0.05 s.
 *   recoil  the free end kicks 1.5 m up off the line in 0.025 s (an ease-out, so it is
 *           clear before it travels) and flies back to its OWN pole on `--r-ease-slam`,
 *           shortening to a 0.3 m stub, so it leaves the chart's top edge upward and never
 *           passes over a candle.
 *   hang    at the pole the stub drops (also on slam: it is a fall) to a 3 m tail hanging
 *           plumb beside the pole top, the hinge sliding 0.18 m off the pole's axis so the
 *           tail hangs BESIDE the r 0.12 post rather than inside it. It swings through
 *           vertical into the post and bounces 3° back (the 3° settle), then hangs.
 *
 * Inside this file and not in the driver: `setSnap(k)` takes the LINEAR progress of the
 * snap window (SNAP_S 0.6: chapters.ts's CANDLE_31_T → +SNAP_DUR, which cam4 lands at 0.6),
 * and every ease is applied here.
 *
 * ONE COLOURED LINE PER RIBBON. The ribbons are 0.12 m bands seen nearly edge-on; with all
 * twelve box edges outlined each drew as a coloured strip between two ink lines, and the
 * x ±4.4 pair drew a four-line wireframe box around the chart. Only the near (x −4.4)
 * pieces carry outlines now, and only their short END CAPS; the far (x +4.4) pieces carry no
 * outline at all; and a half that has settled hides its caps.
 *
 * ONE DRAW (kitB4 polish 2; DESIGN §9.3 item 3, "finish tapes 1 instanced", and item 7's
 * "finish ribbons and poles (10)"). The four poles, the six ribbon pieces and the 24 cap edges
 * are 34 instances of ONE unit box under candles.ts's `inkLineMaterial`: per-instance ink for
 * the green, red and pole inks and the flash, a law-shaded pole beside explicitly shaded
 * ribbons (`setLawShade`), and the caps as line instances. It was 12 objects (poles 1, pieces 6,
 * caps 5) and 8–12 main-pass calls at K4. Two things changed with it, neither on screen:
 *   - a pole is a square post 0.24 m across, not an 8-sided cylinder (one geometry carries
 *     the ribbons and the poles: the r 0.12 is its half-width), turned 22.5° so its four faces
 *     are four of the cylinder's eight facets: from the K4 stations a broad lit face and a
 *     one-pixel shaded one, as before. Square to the road it lost that dark edge; turned 45°
 *     the shaded face was as wide as the lit one and the pole read as a violet stick;
 *   - the far pieces no longer draw one renderOrder behind the near ones. Opaque and
 *     depth-tested, the order never changed a pixel; the outline it was paired with is gone.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { EASE } from '../../design/tokens';
import { BITE, GRAIN, setInstanceInk, shadeOf } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH } from '../materials/EdgeLines';
import { PRINTER_LIT } from './printer';
import { GROUND_LIT } from '../materials/GroundMaterial';
import {
  GREEN, RED, STAND_IN, candleZ, inkLineMaterial, setLawShade, setLineAt, setLineFlag, unitInkBox,
  type OutcomeInk,
} from './candles';
import { FIRST_TOUCH } from '../story';
import type { CreateFinishTapes, FinishTapesProp, Mats } from '../types';

/** DESIGN §1.3: the ribbons are 0.12 m tall. */
export const RIBBON_H = 0.12;
/** DESIGN §1.3: the target at y 14.2 (= `candleY(+8 %)`) and the stop at y 3.4 (= −4 %). */
export const TARGET_Y = 14.2;
export const STOP_Y = 3.4;
/** DESIGN §1.3: poles r 0.12, at x ±4.4, z 33.5 and 80.0, and nowhere else. */
export const POLE_R = 0.12;
export const POLE_X = 4.4;
export const Z0 = 33.5;
export const Z1 = 80.0;
/** DESIGN §4.8: candle 31's z — where the target ribbon breaks. */
export const SNAP_Z = candleZ(FIRST_TOUCH);
/**
 * ERRATA 2026-12-03 21:21: the whole snap is 0.6 path-s and opens on a 0.1 s `hiWorld` flash.
 * The driver passes LINEAR progress over the snap window; FLASH_K is the flash's share of it.
 * ERRATA 2026-12-04 01:16 (j): back to the ruled 0.6, landing in the same integration as
 * `cam4`'s chapters.ts SNAP_DUR 0.6 (CANDLE_31_T → +0.6). Until that merge the shipped
 * timeline drives this over +0.4, which plays the 0.1 s flash as 0.067 s; the kitb harness
 * already drives the ruled 0.6 window.
 */
export const SNAP_S = 0.6;

/**
 * The target and stop ribbons cast NO shadow (and since polish 1 nor do the poles). kitB4, ERRATA 2026-12-04
 * 01:18 (d), the "violet chart-shaped cast shadow" at M4. Measured on `/?shot=1` at M4
 * (390 × 844, T 31.9) by toggling and diffing the rendered frame (`scr/out/kitB4/tools/
 * shadowdiff.js`): the six ribbons' shadows were 1179 changed px, laid on the road as a second,
 * violet set of target and stop lines under the chart — the shape of the chart, in the wrong
 * ink; the poles' were 217 px. None of it lands on a candle (0 px on the candles' own
 * coverage; the candles' self-shadow is 85 px either way); the positive control, hiding the
 * candles, changes 10 924 px. A ribbon is a 0.1 m tape: its shadow says nothing the ribbon does
 * not, and it doubles the chart's two key lines.
 */
export const RIBBONS_CAST_SHADOW = false;

/**
 * The four poles cast NO shadow either (kitB4 polish 1). From T 40 on the sun stands 33–37° up at
 * az −126 → −137 and each 14.2 m pole throws a 20 m violet line across the road: four thin
 * violet strokes through the crane (scroll 12060) and the aerial (13230), the verifier's "long
 * thin violet lines". A pole is a 0.24 m stick that holds a tape; its shadow carries nothing.
 * Measured with the candles' change below in `scr/out/kitB4/tools/violet.mjs` (deep-violet
 * share of the frame, before → after).
 */
export const POLES_CAST_SHADOW = false;
export const FLASH_S = 0.1;
export const FLASH_K = FLASH_S / SNAP_S;
/** How long the flash takes to fall back to the outcome green, path-s. */
const FLASH_FADE_S = 0.05;
/** DESIGN §5.1 `hiWorld`, sRGB. THREE.Color takes it to linear .8148 .7913 .0685. */
export const HI_WORLD = '#E9E64A';
/** The post-flash time (SNAP_S − FLASH_S), as fractions: recoil to the pole, drop to hang, settle. */
export const RECOIL_END = 0.6;
export const DROP_END = 0.8;
/** The recoiled stub and the hanging tail, metres. */
export const STUB_L = 0.3;
export const HANG_L = 3.0;
/**
 * THE KICK. The instant the flash ends each free end lifts LIFT_H metres off the target line
 * (over LIFT_IN of the post-flash time, easing out), and it flies back to the post at that
 * height, the half's pitch capped at LIFT_MAX_DEG as it shortens. A HEIGHT, not an angle:
 * the 11.9 m far half needs about 5° to clear candle 32's wick (high 14.48, 0.28 m over the
 * line) from a raised K4, where the 34.6 m near half needs under 2°, and one angle for both
 * would either leave the short half on the wick or fling the long one up like a boom.
 */
export const LIFT_H = 1.5;
export const LIFT_IN = 0.05;
export const LIFT_MAX_DEG = 30;
/** The 3° settle: the tail swings through plumb into the post and bounces this far back. */
export const SETTLE_DEG = 3;
/** The hinge slides this far off the pole axis as the tail drops, so it hangs BESIDE the post. */
export const HANG_OFFSET = POLE_R + RIBBON_H / 2;
/**
 * THE STOP PRINTS LIGHTER THAN THE TARGET (ERRATA 2026-12-06 18:06: "the stop ribbons stay true
 * but read lighter than the target at K4, so the payoff reads TARGET HIT, not STOP"). Two red
 * ribbons 46.5 m long under every candle, at the same ink and weight as the target, outweighed
 * it at K4 (repinI check). They keep their place (y 3.4, x ±4.4, pole to pole), their width and
 * their hue; their lit and shade are the outcome red cut STOP_FADE of the way toward the ground's
 * paper (`GROUND_LIT`), mixed in linear light as the stand-in mix is. The target keeps the green.
 */
export const STOP_FADE = 0.5;
export const STOP_INK: OutcomeInk = {
  lit: `#${new THREE.Color(RED.lit).lerp(new THREE.Color(GROUND_LIT), STOP_FADE).getHexString()}`,
  shade: `#${new THREE.Color(RED.shade).lerp(new THREE.Color(GROUND_LIT), STOP_FADE).getHexString()}`,
};
/**
 * The printed target line's span: candle 0's near face to candle 39's far face (z 33.5 → 77.4),
 * in the chart's plane, x 0. ERRATA 2026-12-06 18:06; see the header.
 */
export const LINE_X = 0;
/**
 * When the printed line folds away: T 33.0, inside the 5c cut's fully shut window (T 32.94 –
 * 33.06: `cutWindow` shuts over the cut's first 0.45 and opens from 0.55 of T 32.4 – 33.6), so
 * no presented frame shows it go. On through K4's / M4's whole hold and the touch (T 31.3) and
 * the payoff (32.2); off for the crane and the aerial, where the staircase reads on its own.
 */
export const LINE_FOLD_T = 33.0;
/** Whether the printed target line is drawn at story time `T`. */
export const lineShownAt = (T: number): boolean => T < LINE_FOLD_T;
/**
 * Whether the line has been PRINTED at linear snap progress `sn`: from the touch on (sn > 0, the
 * snap window opening at candle 31, chapters.ts CANDLE_31_T 31.3), never before it. The flash at
 * sn 0 → FLASH_K is the line's first appearance as well as the ribbons' break.
 */
export const linePrintedAt = (sn: number): boolean => sn > 0;
export const LINE_Z0 = candleZ(0) - 0.5;
export const LINE_Z1 = candleZ(39) + 0.5;
/** The ribbon's thickness across the road: a 2 cm paper band seen edge-on. */
const RIBBON_T = 0.02;

/**
 * THE POLES ARE PRINTER STOCK WITH THE PLUMB'S OUTLINE (ERRATA 2026-12-04 22:20: "while visible,
 * the poles carry the 1.5 px outline and the printer material"; outline-less they read as a
 * second spike). The printer body's paper (`PRINTER_LIT` #D8D3CC under the structure bite and the
 * clean grain, `printer.ts`'s `bodyMat`), and each post's eight edges — four uprights and the top
 * square — as line instances at `WIDTH.plumb`, 1.5 px, in the same one draw.
 */
export const POLE_LIT = PRINTER_LIT;
export const POLE_LINE_PX = WIDTH.plumb;
/** Line instances per pole: four uprights, four top edges. */
export const POLE_EDGES = 8;
/**
 * ERRATA 2026-12-04 22:20 (spent props at the close): the poles, both ribbons and the fallen
 * target halves fold flat over the 7c cut's closing window, as the gate and board fold at 4c.
 * `setSpent(k)` scales the whole rig's height by 1 − smoothstep(k); at 1 it is not drawn.
 */
export function spentFold(k: number): number {
  const v = THREE.MathUtils.clamp(k, 0, 1);
  return 1 - v * v * (3 - 2 * v);
}

/** A cubic-bezier ease, by bisection on x (candles.ts's, at 20 steps). */
function bezier(p: readonly number[], t: number): number {
  const [x1, y1, x2, y2] = p;
  const cx = (u: number) => 3 * u * (1 - u) * (1 - u) * x1 + 3 * u * u * (1 - u) * x2 + u * u * u;
  const cy = (u: number) => 3 * u * (1 - u) * (1 - u) * y1 + 3 * u * u * (1 - u) * y2 + u * u * u;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (cx(mid) < t) lo = mid; else hi = mid;
  }
  return cy((lo + hi) / 2);
}
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

/**
 * The pose of one target half at linear snap progress `sn`, for a half of full length `L`.
 * Pure, so a harness can sample it densely without rendering.
 *
 * `pitchDeg` turns the half's long axis DOWN from horizontal (negative lifts it), about the
 * horizontal axis across the road at its pole; `offset` is how far the hinge has slid off the
 * pole axis toward the break; `flash` is the hiWorld weight on the colour.
 */
/** The kick's pitch, degrees up, at post-flash progress `e` for a half now `len` long. */
function liftDeg(e: number, len: number): number {
  const a = 1 - (1 - clamp01(e / LIFT_IN)) ** 3;
  const h = LIFT_H * a;
  return Math.min(LIFT_MAX_DEG, THREE.MathUtils.radToDeg(Math.asin(Math.min(1, h / Math.max(len, 1e-3)))));
}

export function halfPose(sn: number, L: number): { len: number; pitchDeg: number; offset: number; flash: number } {
  const k = clamp01(sn);
  const fade = FLASH_FADE_S / SNAP_S;
  const flash = k <= 0 ? 0 : k <= FLASH_K ? 1 : 1 - THREE.MathUtils.smoothstep(k, FLASH_K, FLASH_K + fade);
  const e = clamp01((k - FLASH_K) / (1 - FLASH_K));
  if (e <= 0) return { len: L, pitchDeg: 0, offset: 0, flash };
  if (e < RECOIL_END) {
    // The recoil: slam, so it gathers and then cracks back into the post, while the kick
    // (an ease-out, so it is up before the half has travelled) holds the free end above
    // the line.
    const m = bezier(EASE.slam, e / RECOIL_END);
    const len = lerp(L, STUB_L, m);
    return { len, pitchDeg: -liftDeg(e, len), offset: 0, flash };
  }
  if (e < DROP_END) {
    // The drop: also slam, because it is a fall. The stub turns plumb while it is still
    // short (by a quarter of the drop's eased progress), THEN the tail pays out, so the swing
    // that passes the chart side of the post has a radius under a metre.
    const d = bezier(EASE.slam, (e - RECOIL_END) / (DROP_END - RECOIL_END));
    const turn = clamp01(d * 4);
    return {
      len: lerp(STUB_L, HANG_L, d),
      pitchDeg: lerp(-liftDeg(RECOIL_END, STUB_L), 90, turn),
      offset: HANG_OFFSET * turn,
      flash,
    };
  }
  // The settle: through plumb into the post, a 3° bounce back toward the chart side, and rest.
  const s = (e - DROP_END) / (1 - DROP_END);
  return { len: HANG_L, pitchDeg: 90 - SETTLE_DEG * Math.sin(Math.PI * s), offset: HANG_OFFSET, flash };
}

export interface KitBFinishTapesProp extends FinishTapesProp {
  /**
   * DESIGN §4.8: "Ribbons show outcome ink only from beat 4 (`uOutcomeInk`)."
   *
   * An EXTRA member: BUILD-PLAN §4's `FinishTapesProp` is `setRaise` and `setSnap` only, so
   * the frozen contract gives the ribbons no way to be told that beat 4 has started even
   * though §1.3 and §4.8 both say they are gated on `uOutcomeInk`. Rather than reach into
   * `createCandles` for a shared uniform object — which would make the ribbons' ink depend on
   * a prop they have no reference to — the setter is added here and `road` calls it beside
   * `candles.setOutcomeInk`. Flagged in REQUESTS as a one-line contract addition.
   */
  setOutcomeInk(k: number): void;
  /**
   * Each TARGET half's box as it is drawn, in world space, in the frame the ribbon piece was
   * authored in: x ±0.01, y ±0.06, z 0 (hinge) → 1 (free end). For the dev world's crossing test.
   */
  targetHalves(): Array<{ name: string; matrix: THREE.Matrix4 }>;
  /** ERRATA 2026-12-04 22:20: fold the spent rig flat, 0 → 1 (`spentFold`); at 1 nothing draws. */
  setSpent(k: number): void;
  /** scene10: the printed target line drawn (true) or folded away (false); `lineShownAt(T)`. */
  setLine(on: boolean): void;
  state(): {
    raise: number; snap: number; spent: number;
    targetY: number; stopY: number;
    flash: number;
    halves: Array<{
      side: number; which: 'near' | 'far'; y: number; pitchDeg: number; length: number;
      fullLength: number; offset: number; capsVisible: boolean;
    }>;
    draws: number;
    instances: number;
  };
}

/** The instance layout of the one draw. */
const N_POLES = 4;
const I_HALF0 = 4;             // four target halves: L near, L far, R near, R far
const I_STOP0 = 8;             // two stop ribbons: L, R
const I_CAP0 = 10;             // 24 cap edges: L near hinge, L near free, L far hinge, L far free, stop L both
const I_POLE_LINE0 = I_CAP0 + 24; // 32 pole edges: 8 per pole
const I_PRINTED = I_POLE_LINE0 + N_POLES * POLE_EDGES; // the printed target line (18:06)
const N_INSTANCES = I_PRINTED + 1;

/** A pole's square section: the r 0.12 as half-width. */
const POLE_SIDE = 2 * POLE_R;
/** The ribbon box in its authored frame: x ±RIBBON_T/2, y ±RIBBON_H/2, z 0 → 1. */
const RIBBON_FROM_UNIT = new THREE.Matrix4()
  .makeTranslation(0, -RIBBON_H / 2, 0.5)
  .multiply(new THREE.Matrix4().makeScale(RIBBON_T, RIBBON_H, 1));
/** The four edges of a ribbon box's end face at z = `z` (0 the hinge end, 1 the free end). */
function capEdges(z: number): Array<[THREE.Vector3, THREE.Vector3]> {
  const x = RIBBON_T / 2;
  const y = RIBBON_H / 2;
  const c = [[-x, -y], [x, -y], [x, y], [-x, y]].map(([a, b]) => new THREE.Vector3(a, b, z));
  return c.map((p, k) => [p, c[(k + 1) % 4]] as [THREE.Vector3, THREE.Vector3]);
}

/**
 * `satisfies CreateFinishTapes` rather than `: CreateFinishTapes`: the frozen contract type is checked in
 * full, and the richer return type survives for the dev harness and the acceptance
 * read-outs. Annotating the const would widen every caller back to the contract.
 */
export const createFinishTapes = ((m: Mats): KitBFinishTapesProp => {
  // The material is a patched variant that must never be shared through the cache: see
  // candles.ts's `inkLineMaterial`.
  void m;
  const root = new THREE.Object3D();
  root.name = 'finishTapes';

  let outcomeInk = 0;

  // `lit` WHITE (instanceColor is each instance's lit). `shade` only switches the law off for
  // the ribbons' authored shades; the poles take the law back per instance at BITE.structure.
  const mat = inkLineMaterial({
    lit: '#ffffff',
    shade: GREEN.shade,
    bite: BITE.structure,         // the poles' row; the ribbons carry explicit shades (§1.8)
    grain: GRAIN.clean,
  }, { widthPx: WIDTH.prop });
  const unit = unitInkBox();
  const mesh = new THREE.InstancedMesh(unit, mat, N_INSTANCES);
  mesh.name = 'finishTapes.instanced';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = RIBBONS_CAST_SHADOW || POLES_CAST_SHADOW;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  root.add(mesh);

  // The flash's two colours, linear. Its shade is what the shade law gives a highlighter
  // surface (BITE.highlighter), so a sun-turned face of the flashing tape stays yellow.
  const greenLit = new THREE.Color(GREEN.lit);
  const greenShade = new THREE.Color(GREEN.shade);
  const stopLit = new THREE.Color(STOP_INK.lit);
  const hiLit = new THREE.Color(HI_WORLD);
  const hiShade = new THREE.Color().setRGB(...shadeOf({ lit: HI_WORLD, bite: BITE.highlighter }));
  const standIn = new THREE.Color(STAND_IN);

  for (let i = 0; i < N_POLES; i += 1) {
    setInstanceInk(mesh, i, { lit: POLE_LIT });
    setLawShade(mesh, i);
    setLineFlag(mesh, i, false);
  }
  for (let i = I_HALF0; i < I_CAP0; i += 1) {
    const ink: OutcomeInk = i >= I_STOP0 ? STOP_INK : GREEN;
    setInstanceInk(mesh, i, { lit: ink.lit, shade: ink.shade });
    setLineFlag(mesh, i, false);
  }
  for (let i = I_CAP0; i < I_POLE_LINE0; i += 1) {
    setInstanceInk(mesh, i, { lit: OUTLINE_HEX, shade: OUTLINE_HEX });
    setLineFlag(mesh, i, true);
  }
  for (let i = I_POLE_LINE0; i < I_PRINTED; i += 1) {
    setInstanceInk(mesh, i, { lit: OUTLINE_HEX, shade: OUTLINE_HEX });
    setLineFlag(mesh, i, true, false, POLE_LINE_PX / WIDTH.prop);
  }
  // The printed target line: a ribbon-section box in the target's green, no outline.
  setInstanceInk(mesh, I_PRINTED, { lit: GREEN.lit, shade: GREEN.shade });
  setLineFlag(mesh, I_PRINTED, false);

  const POLE_AT: Array<[number, number]> = [[-POLE_X, Z0], [POLE_X, Z0], [-POLE_X, Z1], [POLE_X, Z1]];

  // ---- the ribbons ------------------------------------------------------------------------
  /**
   * Six pieces: the two stop ribbons run the whole span, and each of the two target ribbons
   * is cut at z 68.1 into a NEAR half (z 33.5 → 68.1) and a FAR half (z 68.1 → 80.0). Each
   * half hangs from a hinge at its own pole's top, so the recoil is its z length and the hang
   * is the hinge's pitch. The hinges are plain nodes under the root; each piece's instance
   * matrix is hinge × length × the authored box.
   */
  interface Half {
    side: number; which: 'near' | 'far';
    hinge: THREE.Object3D; length: number; len: number;
    /** Near (x −4.4) halves only: the first cap-edge instance (hinge end, then free end). */
    cap0: number;
    capsVisible: boolean;
  }
  const halves: Half[] = [];
  const stopHinges: THREE.Object3D[] = [];
  let capNext = I_CAP0;

  for (const side of [-1, 1]) {
    // The FAR ribbon (x +4.4, behind the chart from every K4 station) carries no outline: from
    // x −175 the pair projects a few px apart, and two outlined strips read as a wireframe box.
    const far = side > 0;
    for (const which of ['near', 'far'] as const) {
      const hinge = new THREE.Object3D();
      hinge.name = `finishTapes.hinge.${side < 0 ? 'L' : 'R'}.${which}`;
      // The near half hinges at z 33.5 and runs toward +Z; the far half hinges at z 80.0 and
      // runs toward −Z, so both pivot at a pole and both free ends meet at z 68.1. `rotation.x`
      // is applied first (order 'ZYX'), so a positive pitch turns either half's free end DOWN.
      hinge.position.set(side * POLE_X, TARGET_Y, which === 'near' ? Z0 : Z1);
      hinge.rotation.order = 'ZYX';
      if (which === 'far') hinge.rotation.y = Math.PI;
      root.add(hinge);
      const length = which === 'near' ? SNAP_Z - Z0 : Z1 - SNAP_Z;
      let cap0 = -1;
      if (!far) { cap0 = capNext; capNext += 8; }
      halves.push({ side, which, hinge, length, len: length, cap0, capsVisible: !far });
    }
  }
  const stopCap0 = capNext;
  for (const side of [-1, 1]) {
    /**
     * THE STOP RIBBON GETS A HINGE TOO (kitB3): mesh and caps share one node, so one
     * `position.y` moves both. Shot at K3/T 26.4 before that, a 46 m outlined bar hung in
     * mid-air at y 3.4 and cut diagonally across the Mark board.
     */
    const stopHinge = new THREE.Object3D();
    stopHinge.name = `finishTapes.hinge.stop.${side < 0 ? 'L' : 'R'}`;
    stopHinge.position.set(side * POLE_X, 0, Z0);
    root.add(stopHinge);
    stopHinges.push(stopHinge);
  }

  // ---- anchors -----------------------------------------------------------------------------
  const anchorAt = (name: string, at: [number, number, number]) => {
    const o = new THREE.Object3D();
    o.name = `finishTapes.${name}`;
    o.position.set(at[0], at[1], at[2]);
    root.add(o);
    return o;
  };
  const tpStart = anchorAt('tpStart', [0, TARGET_Y, Z0]);
  const tpEnd = anchorAt('tpEnd', [0, TARGET_Y, Z1]);
  const slStart = anchorAt('slStart', [0, STOP_Y, Z0]);

  // ---- state --------------------------------------------------------------------------------
  let raise = 0;
  let snap = 0;
  let spent = 0;
  let lineOn = 1;
  let flashNow = -1;
  const _mat4 = new THREE.Matrix4();
  const _piece = new THREE.Matrix4();
  const _len = new THREE.Matrix4();
  // 22.5°: the square's four faces are four of the old 8-sided cylinder's eight facets.
  const _q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 8);
  const _qId = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _lit = new THREE.Color();
  const _flashLit = new THREE.Color();
  const _shade = new THREE.Color();

  /** Write a piece's box (hinge × z length) and, when `cap0` ≥ 0, its two caps' eight edges. */
  function writePiece(i: number, hinge: THREE.Object3D, len: number, cap0: number, hingeCap: boolean, freeCap: boolean): void {
    hinge.updateMatrix();
    _piece.copy(hinge.matrix).multiply(_len.makeScale(1, 1, len));
    mesh.setMatrixAt(i, _mat4.copy(_piece).multiply(RIBBON_FROM_UNIT));
    if (cap0 < 0) return;
    [[0, hingeCap], [1, freeCap]].forEach(([z, on], c) => {
      capEdges(z as number).forEach(([a, b], e) => {
        const k = cap0 + c * 4 + e;
        if (!on) { setLineAt(mesh, k, 0, -1, 0, 0, -1, 0); return; }
        _a.copy(a).applyMatrix4(_piece);
        _b.copy(b).applyMatrix4(_piece);
        setLineAt(mesh, k, _a.x, _a.y, _a.z, _b.x, _b.y, _b.z);
      });
    });
  }

  /** The ribbons' lit, mixed toward the violet stand-in until beat 4 (OUTCOME_INK's linear mix, on the CPU). */
  function writeInk(flash: number): void {
    _shade.copy(greenShade).lerp(hiShade, flash);
    _lit.copy(standIn).lerp(_flashLit.copy(greenLit).lerp(hiLit, flash), outcomeInk);
    for (let i = I_HALF0; i < I_STOP0; i += 1) setInstanceInk(mesh, i, { lit: _lit, shade: _shade });
    setInstanceInk(mesh, I_PRINTED, { lit: _lit, shade: _shade });
    _lit.copy(standIn).lerp(stopLit, outcomeInk);
    for (let i = I_STOP0; i < I_CAP0; i += 1) setInstanceInk(mesh, i, { lit: _lit, shade: STOP_INK.shade });
  }

  function apply(): void {
    const k = THREE.MathUtils.clamp(raise, 0, 1) * spentFold(spent);
    const sn = THREE.MathUtils.clamp(snap, 0, 1);
    mesh.visible = k > 0;

    // The poles rise with the ribbons, to the TARGET height: one pole carries both levels.
    const top = Math.max(TARGET_Y * k, 1e-4);
    POLE_AT.forEach(([x, z], i) => {
      _p.set(x, 0, z);
      _s.set(POLE_SIDE, top, POLE_SIDE);
      mesh.setMatrixAt(i, _mat4.compose(_p, _q, _s));
      // Its eight edges, on the 22.5°-turned square's corners (the unit box is ±0.5 in x, z).
      const corners: Array<[number, number]> = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => {
        _a.set(a * POLE_SIDE, 0, b * POLE_SIDE).applyQuaternion(_q);
        return [x + _a.x, z + _a.z];
      });
      corners.forEach(([cx, cz], e) => {
        const [nx, nz] = corners[(e + 1) % 4];
        const base = I_POLE_LINE0 + i * POLE_EDGES;
        setLineAt(mesh, base + e, cx, 0, cz, cx, top, cz);
        setLineAt(mesh, base + 4 + e, cx, top, cz, nx, top, nz);
      });
    });

    // The stop ribbons just rise to y 3.4, box and caps together on one hinge.
    stopHinges.forEach((h, j) => {
      h.position.y = STOP_Y * k;
      writePiece(I_STOP0 + j, h, Z1 - Z0, j === 0 ? stopCap0 : -1, true, true);
    });

    // The target halves rise to y 14.2 with the poles; after the break each one recoils to its
    // own pole top and hangs there (`halfPose`). The hinge never leaves the pole top.
    halves.forEach((h, j) => {
      const pose = halfPose(sn, h.length);
      const dir = h.which === 'near' ? 1 : -1;           // toward the break, in world z
      h.hinge.position.set(
        h.side * POLE_X,
        TARGET_Y * k,
        (h.which === 'near' ? Z0 : Z1) + dir * pose.offset,
      );
      h.hinge.rotation.x = THREE.MathUtils.degToRad(pose.pitchDeg);
      h.len = Math.max(pose.len, 1e-3);
      // The free cap exists only between the break and the settle; a settled half hides
      // both, so the hanging tail is one green line.
      const hingeCap = sn < 1;
      const freeCap = sn > 0 && sn < 1;
      h.capsVisible = h.cap0 >= 0 && (hingeCap || freeCap);
      writePiece(I_HALF0 + j, h.hinge, h.len, h.cap0, hingeCap, freeCap);
    });
    // The printed target line (18:06): in the chart's plane at y 14.2, risen with the rig. It is
    // PRINTED AT THE TOUCH (`linePrintedAt`): from the snap's first instant it is drawn, flashes
    // with the breaking halves and stays put; before the touch the ribbons alone carry the target,
    // so no third green rule stacks on them (scene10 polish). It folds away inside the 5c cut's
    // shut window (`setLine`, LINE_FOLD_T): the payoff is K4's / M4's, and the crane and the
    // aerial after it keep the staircase without a long rule.
    _p.set(LINE_X, TARGET_Y * k - RIBBON_H / 2, (LINE_Z0 + LINE_Z1) / 2);
    _s.set(RIBBON_T, RIBBON_H, LINE_Z1 - LINE_Z0).multiplyScalar(lineOn * (linePrintedAt(sn) ? 1 : 0));
    mesh.setMatrixAt(I_PRINTED, _mat4.compose(_p, _qId, _s));
    mesh.instanceMatrix.needsUpdate = true;

    // The flash repaints the four target halves' and the printed line's instance ink.
    const w = halfPose(sn, 1).flash;
    if (w !== flashNow) {
      flashNow = w;
      writeInk(w);
    }
  }

  const _world = new THREE.Matrix4();
  const prop: KitBFinishTapesProp = {
    root,
    anchors: { tpStart, tpEnd, slStart },
    // The end caps are instances of `finishTapes.instanced` (one draw): no separate line object.
    outlines: null,
    setRaise(k: number) {
      raise = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    setSnap(k: number) {
      snap = THREE.MathUtils.clamp(k, 0, 1);
      apply();
    },
    setSpent(k: number) {
      const v = THREE.MathUtils.clamp(Number.isFinite(k) ? k : 0, 0, 1);
      if (v === spent) return;
      spent = v;
      apply();
    },
    setLine(on: boolean) {
      const v = on ? 1 : 0;
      if (v === lineOn) return;
      lineOn = v;
      apply();
    },
    /** DESIGN §4.8: "Ribbons show outcome ink only from beat 4". */
    setOutcomeInk(k: number) {
      const v = THREE.MathUtils.clamp(k, 0, 1);
      if (v === outcomeInk) return;
      outcomeInk = v;
      writeInk(flashNow < 0 ? 0 : flashNow);
    },
    targetHalves() {
      root.updateWorldMatrix(true, false);
      return halves.map((h) => {
        h.hinge.updateMatrix();
        _world.copy(root.matrixWorld).multiply(h.hinge.matrix).multiply(_len.makeScale(1, 1, h.len));
        return { name: `${h.side < 0 ? 'L' : 'R'}.${h.which}`, matrix: _world.clone() };
      });
    },
    state() {
      return {
        raise,
        snap,
        spent,
        targetY: halves[0].hinge.position.y,
        stopY: stopHinges[0].position.y,
        flash: Math.max(flashNow, 0),
        halves: halves.map((h) => ({
          side: h.side,
          which: h.which,
          y: h.hinge.position.y,
          pitchDeg: THREE.MathUtils.radToDeg(h.hinge.rotation.x),
          length: h.len,
          fullLength: h.length,
          offset: Math.abs(h.hinge.position.z - (h.which === 'near' ? Z0 : Z1)),
          capsVisible: h.capsVisible,
        })),
        draws: mesh.visible ? 1 : 0,
        instances: N_INSTANCES,
      };
    },
    dispose() {
      unit.dispose();
      mesh.dispose();
      mat.dispose();
      root.clear();
    },
  };

  apply();
  return prop;
}) satisfies CreateFinishTapes;
