/**
 * src/stage/worlds/RoadWorld.ts — THE world. Owner `road`.
 *
 * Assembles what the kit, figure, camera and material owners built, and owns only the glue:
 *
 *   - the kits (printer, tape, print blocks, desk; gate, stamp, board, plumb, candles, finish
 *     tapes, spike; horizon in the background scene, old roads). ERRATA 2026-12-04 01:10: the
 *     paper-doll crowd and the coins are CUT and are not mounted;
 *   - the two figures with their §2.5 scripts (the Caller's mug sip stays), the Auditor's phone;
 *   - the light: DESIGN §1.6's drift (`sunAt`), the texel-snapped fit of §3.4 (`fitShadow` on the
 *     rig's `shadowBoxAt`), `syncSun` after the light is placed, and the dome's sun disc;
 *   - the print front (`printFrontAt`), the paused world timeline (`buildWorldTimeline`, driven
 *     by `tl.time(T)`), the visibility rules the timeline does not own, the horizon's day;
 *   - the pad's three written lines, revealed on the pen's own schedule;
 *   - the two-pass render (background pass on near 10 / far 2000, clear depth, main pass);
 *   - the seven `ANCHOR_ALIASES`, registered totally (a missing target throws);
 *   - the scaffold ground: 600 × 600, a 1.6 m dot grid, and a fade to `groundFar` that ENDS
 *     before the key's far plane, so the horizon keys have no hard edge (ERRATA 01:18 b).
 *
 * `setTime(T)` is pure in T. `update()` is wall-clock only: spike springs, head drift (applied,
 * but never a reason to draw: it rides the loop's forced frames), and the rig's parallax.
 */
import * as THREE from 'three';
import { ANCHOR_ALIASES, INTRO_SHOT } from '@/stage/types';
import type { BuildCtx, BusMap, CameraRig, IntroData, Mats, Mode, Pose, Prop, Tier, World } from '@/stage/types';
import { TIER_SHADOW_RES } from '@/stage/quality';
import { peekStage } from '@/stage/Stage';
import { createLadder } from '@/stage/timeline/ladder';
import { GATE_RISE, buildWorldTimeline, pushData } from '@/stage/timeline/chapters';
import { createCameraRig, setFrameExtension } from '@/stage/camera/rig';
import { KEYS } from '@/stage/camera/keys';
import {
  DRIFT_T0, SHADOW_BIAS, SHADOW_NORMAL_BIAS, SUN_COLOR, SUN_INTENSITY, fitShadow, sunAt, sunDirection,
  type OrthoFit,
} from '@/stage/camera/light';
import {
  BITE, GRAIN, attachInkTextures, createMats, setStippleEnabled, syncSun,
} from '@/stage/materials/InkPaperMaterial';
import { WIDTH, edgeLinesFor, setLineResolution } from '@/stage/materials/EdgeLines';
import { createGroundMaterial } from '@/stage/materials/GroundMaterial';
import { CANVAS_FONT_TUPLES, ensureCanvasFonts } from '@/stage/textures/canvasText';
import { createPrinterKit } from '@/stage/kit/printer';
import { createTapeKit, printFrontAt } from '@/stage/kit/tape';
import { createPrintBlocksKit, type PrintBlocksKit } from '@/stage/kit/printBlocks';
import { PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW, PHONE_L, PHONE_T, PHONE_W, createDeskKit } from '@/stage/kit/desk';
import { counterDropFromBoard, createGate } from '@/stage/kit/gate';
import {
  IMPRINT_AIM, IMPRINT_FADE, IMPRINT_FREEZE_T, createImprint, createStamp, imprintAt, retractFromBoard, stowAt,
} from '@/stage/kit/stamp';
import { createBoard } from '@/stage/kit/board';
import { isExampleData } from '@/stage/kit/example';
import { createPlumb } from '@/stage/kit/plumb';
import { POP_T0, createCandles, layAt, type KitBCandlesProp } from '@/stage/kit/candles';
import { createFinishTapes, lineShownAt } from '@/stage/kit/finishTapes';
import { SPIKE_SLIP_NAMES, createSpike, type KitBSpikeProp } from '@/stage/kit/spike';
import { createHorizon } from '@/stage/kit/horizon';
import { createOldRoads } from '@/stage/kit/oldRoads';
import {
  AUDITOR, AUDITOR_REST, CALLER, auditorMoves, callerMoves, createFigure, padToWorld, type PaperFigure,
} from '@/stage/figure';
import { seatedRest } from '@/stage/figure/buildPaper';
import { PEN_T0, padLines, penSchedule } from '@/stage/figure/pen';

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------

/** DESIGN §1.7's two depth passes: the background pass is near 10, far 2000. */
export const BG_NEAR = 10;
export const BG_FAR = 2000;

/** DESIGN §1.3: the ground is a 600 × 600 plane at y 0; lit `#BDB5AE`, bite 0.90. */
export const GROUND_SIZE = 600;
export const GROUND_LIT = '#BDB5AE';
/** DESIGN §1.3: the dot grid, 1.6 m pitch, r 0.05 m, `#9A92A3`, shaded as ground. */
export const GRID = { pitch: 1.6, r: 0.05, tint: '#9A92A3' } as const;
/** DESIGN §1.3 / §1.8 `groundFar`: what the ground reaches and what the dome paints below 0°. */
export const GROUND_FAR = '#CBC5D2';
/** DESIGN §1.3's fade, 120 → 250 m. */
export const FADE = { start: 120, end: 250 } as const;
/** ERRATA 2026-12-05 10:40 (cam8 request): the eye heights over which the aerial fade (`apply`) blends in. */
export const AERIAL_FADE_Y = [160, 190] as const;

/**
 * ERRATA 2026-12-04 01:18 (b): the key's far plane clips the ground (K1 160, K3 240, …). A
 * fade that ends AFTER the far plane leaves a hard edge where the plane stops and the dome's
 * `groundFar` begins. The fade therefore ends at 94 % of the far plane when that is nearer
 * than 250 m, and starts at 45 % of it when that is nearer than 120 m.
 */
export function groundFade(far: number): { start: number; end: number } {
  const end = Math.min(FADE.end, 0.94 * far);
  const start = Math.min(FADE.start, 0.45 * far, end - 1);
  return { start, end };
}

/**
 * DESIGN §1.3: the gate and the board rise and fold flat behind feed cut `4c` (T 27.0–27.6). The
 * gate rises over chapters.ts's `GATE_RISE[mode]` (cam7 polish r1, ERRATA 2026-12-05 05:15 (1)):
 * T 13.6 – 15.4, and T 16.2 – 17.7 on the mobile ladder, after 2a's eye has passed the gate.
 */
const span = (T: number, t0: number, t1: number): number => THREE.MathUtils.clamp((T - t0) / (t1 - t0), 0, 1);
/**
 * The fold's T span per ladder (scene9, "Mobile 4c fold"). Desktop folds over chapters.ts's ramp,
 * T 27.0 – 27.6, while the 4c slot shuts over it. The mobile ladder holds the slot open longer in
 * px: at 390 × 844 (`?shot=1`) the slot was still 445 px tall at V 8.10 (T 27.0), 393 at V 8.20,
 * 246 at V 8.25, 99 at V 8.27 (T 27.51) and 4 at V 8.28 (T 27.539) — so the clock's fold played in
 * the open slot, the gate and board visibly lying down in the K3 → K4 hand-off. On mobile the fold therefore STARTS at T
 * 27.54, the T at which cut 4c's close (p 0 → 0.45 of T 27.0 – 28.2) completes and the slot is
 * shut, and still ends at 27.6, before it reopens (p 0.55, T 27.66). RoadWorld re-asserts the
 * mobile fold after `tl.time` (`apply`), over the clock's ramp into the same `setRaise`.
 */
export const FOLD_T: Readonly<Record<Mode, readonly [number, number]>> = {
  desktop: [27.0, 27.6],
  mobile: [27.54, 27.6],
  reduced: [27.0, 27.6],
};
export function foldAt(T: number, mode: Mode = 'desktop'): number {
  return 1 - span(T, FOLD_T[mode][0], FOLD_T[mode][1]);
}
export function raises(T: number, mode: Mode = 'desktop'): { gate: number; board: number; cleared: boolean } {
  const fold = foldAt(T, mode);
  // 1e-4 snaps the float tail of a fold (T 27.599999… from V 9.2 × 3) to flat, so `cleared`
  // hides the props on the frame they land rather than at an unreachable exact 0.
  const g = span(T, GATE_RISE[mode][0], GATE_RISE[mode][1]) * fold;
  const b = span(T, 21.0, 22.2) * fold;
  return { gate: g < 1e-4 ? 0 : g, board: b < 1e-4 ? 0 : b, cleared: T >= 27.0 };
}

/**
 * ERRATA 2026-12-04 04:35: the flat gate and board are NOT DRAWN until 0.3 s of T before their
 * raise starts (the gate rises from T 13.6, the board from T 21.0). Lying flat at K0 they read as
 * debris on the road; before these T the foreground is the tape alone. Visibility only — the
 * die-cut raise itself (`raises`) is unchanged.
 */
export const GATE_DRAW_T = 13.3;
export const BOARD_DRAW_T = 20.7;
/** The gate's draw T on `mode`'s ladder: the same 0.3 T ahead of its rise (`GATE_RISE`); 15.9 on mobile. */
export function gateDrawT(mode: Mode = 'desktop'): number {
  return GATE_DRAW_T + (GATE_RISE[mode][0] - GATE_RISE.desktop[0]);
}
export function drawnFlat(T: number, mode: Mode = 'desktop'): { gate: boolean; board: boolean } {
  return { gate: T >= gateDrawT(mode), board: T >= BOARD_DRAW_T };
}

/**
 * ERRATA 2026-12-04 14:55 (and 18:10's road wiring): the flat gate and board FADE IN over those
 * 0.3 s of T — gate T 13.3 → 13.6, board T 20.7 → 21.0 — instead of appearing in one frame, since
 * a one-frame pop of a large flat prop reads as a glitch. 0 before the draw T (`drawnFlat` says
 * not drawn), 1 from the raise on; linear in T between, which is linear in scroll (T = 3 V). The
 * prop turns it into an ordered dither on its card (`setFade`): opaque, no second program.
 */
export const FLAT_FADE_T = 0.3;
/**
 * ERRATA 2026-12-05 05:15 (3a ghosts: "no prop sits at partial opacity … for more than two frames
 * of a move"): the BOARD's dither is the last 0.12 T of its 0.3 (T 20.88 → 21.0; drawn from 20.7,
 * at fade 0 until 20.88). Its flat card lies in frame across the tape at 3a's start (a 500 × 28 px
 * strip at 1440), and the 0.3 T dither held it part-drawn for 4 VIEW frames (V 6.92 – 6.98, k .2 –
 * .8); 0.12 T is one 0.02 V frame at 1440 (V 6.98, k .5) — still a dissolve, not 14:55's one-frame
 * pop. The gate keeps 0.3: through its fade (T 13.3 → 13.6) it is out of frame (0 px at 1440).
 */
export const BOARD_FADE_T = 0.12;
export function flatFade(T: number, mode: Mode = 'desktop'): { gate: number; board: number } {
  const boardUp = BOARD_DRAW_T + FLAT_FADE_T;
  return {
    gate: span(T, gateDrawT(mode), gateDrawT(mode) + FLAT_FADE_T),
    board: span(T, boardUp - BOARD_FADE_T, boardUp),
  };
}

/**
 * THE TAPE'S STAMP MARK IS A CROSS-DISSOLVE OF TWO PRINTS (kitB6 verifier must-fix, regression).
 * ERRATA 2026-12-04 22:20 gives K2 its own anamorphic ON RECORD (the stamp kit's `createImprint`,
 * revealed over `IMPRINT_REVEAL` as the die lifts, and dissolved out over `IMPRINT_FADE` as 3a
 * leaves K2's eye). kitA's flat 'imprint' cell (DESIGN §1.4; the violet double frame, and under
 * exampleData 18:15's 'EXAMPLE · ENTRY MARK', the printed tape's matching line) is the mark every
 * LATER key reads — the K6 crane, the aerial hold and its legend. It was held at 0 for every T,
 * so from 3a to the end the hero receipt carried no stamp. It now dissolves IN over the same
 * `IMPRINT_FADE` the anamorphic mark dissolves out over: K2 shows only the anamorphic mark, every
 * key from K3 on shows kitA's, and no frame shows both whole. (The REQUEST to kitA6 to drop the
 * cell is withdrawn.) `IMPRINT_T` is DESIGN §1.4's slam ramp, kept for the record.
 */
export const IMPRINT_T = [18.9, 19.4] as const;
export function kitAImprintAt(T: number): number {
  return span(T, IMPRINT_FADE[0], IMPRINT_FADE[1]);
}

/**
 * The slot the gate's counter prints (ERRATA 2026-12-04 22:20 "live slot, or the fallback when the
 * stage runs on exampleData", read with 18:15 "an example price is never paired with a live
 * slot"). The intro always boots on `exampleData(d)`, which keeps the LIVE slot beside the
 * example's mark: the counter printed the live slot's '527' beside the EXAMPLE · ENTRY MARK
 * board while the HUD chip ticked on past it (kitB6 verifier, `/?dev=1`). On the example's data it
 * prints the example's own slot (`INTRO_SHOT.slot`, …901); on a live payload, the live slot.
 */
export function counterSlot(d: Pick<IntroData, 'slot' | 'solMark' | 'at'>): number {
  return isExampleData(d) ? INTRO_SHOT.slot : d.slot;
}

/**
 * ERRATA 2026-12-04 22:20 (spent props at the close) and 2026-12-05 05:15 (candles at the close):
 * EVERY candle (kit/candles.ts `SPENT_ALL`) and its drop line, the finish tapes, their poles and
 * the fallen ribbon fold flat over the CLOSING half of feed cut 7c (T 45.0–46.2; `cutWindow` shuts
 * over its first 0.45, T 45.0 → 45.54, and opens from 0.55, 45.66), and are flat — not drawn — from
 * T 45.6, inside the shut window. The same schedule as the gate and board at 4c (T 27.0–27.6 inside
 * 27.0–28.2). K7 / M7 then frame the spike and the slips with no candle in the hole; the crane and
 * the aerial (T < 45.0) keep the whole staircase.
 */
export const SPENT_T = [45.0, 45.6] as const;

/**
 * ERRATA 2026-12-05 22:45 ("K4 slot", art8): as 5c's feed cut closes K4's window to a slot (T 32.4
 * → 32.94, V 10.8 → 10.98 at 1440) the slot WIDENS past the hole's sides, and road 1's red STOPPED
 * OUT (its near end at the K4 hole's left edge) slides into it: 10 → 39 of 45 stamp points in the
 * hole at V 10.90 → 10.96 at 1440 (11 → 43 at 1920), a red word reading through the paper's last
 * open line before the result. At 1920 the other STOPPED OUT, road 5's, lies 6 of 45 points inside
 * the hole's right edge through the 4b hold and the whole close — and at the hold road 1's near end
 * is already 5 of 45 points in at 1920 (1 at 1440), a red shard at each edge of the frame while the
 * chart climbs to its TARGET HIT. So both STOPPED OUT stamps are lifted for ALL of K4: from T 27.6,
 * inside 4c's shut window (p .45 → .55 of 27.0 – 28.2, i.e. T 27.54 – 27.66, after the K4 setKey at
 * 27.57) to T 33.0, inside 5c's (32.94 – 33.06, after the K5 setKey at 32.97). Each goes and comes
 * back unseen, so nothing pops off a held frame; K0 – K3 and K5 – K7 (the K6 aerial's legend reads
 * all six stamps) are untouched. Pure in T; the same T on every ladder.
 */
export const SLOT_STAMP_OFF = { roads: [1, 5], t: [27.6, 33.0] } as const;

/**
 * THE AUDITOR'S K2 MARK (ERRATA 2026-12-05 05:15, "K2 Auditor": "his K2 mark moves ~0.6 m off the
 * right gate leg toward the tape, a clear paper gap between his silhouette and the leg at 1440 and
 * 1920"; art6 POLISH #13). From K2's eye (−12.15, 2.4, 64.5) his §2.2 mark (4.80, 30.20) lies on the
 * line of sight to the right leg (6.9, 26): at 1440 V 5.9–6.9 his 25 px silhouette (x 613–639 in the
 * hole) stood wholly in front of the leg's 38 (613–651), and read as part of it.
 *
 * The move is along −x, toward the tape, and it is 0.9 m, not ~0.6: measured with the masks of
 * `aud.js` (renders with each of him and the gate hidden, shadows off), −0.6 m only brings his right
 * edge onto the leg's left edge (gap −3 … +2 px at 1440 and 1920 V 5.9–6.9), −0.8 m opens 5–11 px,
 * −0.9 m opens 9–16 px of paper, −1.0 m 13–22. At −0.9 he stands at x 3.90, on the tape's edge
 * (`TAPE_HALF` 4.0), a step from where §2.2 put him.
 *
 * "KEEP HIS OTHER MARKS": he is at §2.2's mark everywhere else — K0's road, the K3 hold (cam's K3
 * head anchor .82/.70 and the board's right post are solved against it), K4–K7. So the K2 mark is
 * a pose the WORLD switches (`auditorK2At`), on desktop only, and only where he is not seen:
 *   - in, T 8–12: he leaves the frame on 1a by T ~4.5 and re-enters on the 2a → 2b move at
 *     T ~16.1 (measured with `vis.js`, him and his shadow: 0 px in the hole for T 5–16 at 1440);
 *   - back, T 21.0–23.4, smoothstepped: WITH his §2.5 pivot (`auditor.pivot`, same span, same
 *     ease), so the 0.9 m reads as the step he takes as he turns. It cannot be hidden: from the
 *     shifted mark he never leaves 3a's frame (2000–9900 px of him in the hole at 1440, 1920, 1366
 *     and 1280 across T 22.0–22.7, `vis.js`), unlike §2.2's mark, which 3a's pan clears.
 * Mobile keeps §2.2's mark: at M2 he already stands beside the leg (gap +0.7 px at 390 V 5.85), and
 * the M3 camera holds him in frame through all of 3a (T 21.2–23.3), so no return could be hidden.
 */
export const AUDITOR_K2_SHIFT: readonly [number, number] = [-0.9, 0];
export const AUDITOR_K2_IN: readonly [number, number] = [8.0, 12.0];
export const AUDITOR_K2_OUT: readonly [number, number] = [21.0, 23.4];
/** How much of `AUDITOR_K2_SHIFT` the Auditor stands at, at path-time T: 0 (§2.2's mark) → 1 (K2's). */
export function auditorK2At(T: number, mode: Mode): number {
  if (mode !== 'desktop' || !Number.isFinite(T)) return 0;
  const s = (t0: number, t1: number) => { const p = span(T, t0, t1); return p * p * (3 - 2 * p); };
  return s(AUDITOR_K2_IN[0], AUDITOR_K2_IN[1]) * (1 - s(AUDITOR_K2_OUT[0], AUDITOR_K2_OUT[1]));
}
/** The Auditor's rest pose with `k` of the K2 shift applied to its root (the figure's placement). */
export function auditorRestAt(k: number): Pose {
  if (!(k > 0)) return AUDITOR_REST;
  const [x, y, z] = AUDITOR_REST.rootPos;
  return { ...AUDITOR_REST, rootPos: [x + AUDITOR_K2_SHIFT[0] * k, y, z + AUDITOR_K2_SHIFT[1] * k] };
}

/** §2.5's phone: out of the waistcoat pocket mid-move (31.4 → 35.34), in the palm from 32.8. */
export const PHONE_IN_HAND_T = 32.8;

/**
 * ERRATA 2026-12-05 15:40 (figures at the pauses): while a settle runs (figure/idle.ts), one frame
 * in this many is drawn — 30 fps at 60 Hz, against the idle floor's 5.45 (loop.ts `SKIP`). A
 * settle lasts ~2.6 s from a hold's start, and a longer hold chains the next shift 0.05 – 0.3 s
 * after it ends (`SETTLE.chain`), so a held beat draws at 30 fps; only those short waits and a
 * scroll's still frames keep the loop's floor.
 */
export const SETTLE_DRAW_EVERY = 2;

/** DESIGN §9.3 mechanism 8: LOD by camera distance to the figure, L0 < 40 m, L1 to 140 m, L2 beyond. */
export function lodFor(distance: number): 0 | 1 | 2 {
  return distance < 40 ? 0 : distance < 140 ? 1 : 2;
}

/** The loader's dolly-in (§4.1): 1.25 × K0's distance back along its view ray, y ≥ 1.40. */
export const DOLLY = { back: 1.25, minY: 1.4, az0: 6 } as const;

// ---------------------------------------------------------------------------
// the ground: `mat`'s ground variant of InkPaper (GroundMaterial.ts, ERRATA 04:38 (c)) — the dot
// grid and the fade to `groundFar`, built from the constants above.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// the world
// ---------------------------------------------------------------------------

/**
 * The Auditor's phone body: the desk phone's paper (desk.ts `PAPER_LIT`), not the violet-black
 * `#3B3266` it was. At B5 the camera sees its back, held against his `--r-violet` vest, and the
 * dark body read as part of the vest — the phone was not there (kit5 polish, verifier visual note
 * "B5"). A paper card with the prop ink outline reads on violet the way every other prop does.
 */
export const AUDITOR_PHONE_LIT = '#E6E1EC';
/** The screen, toward him: the desk phone's paper-hi. */
export const AUDITOR_PHONE_FACE = '#FDFBF4';

/** The Auditor's phone prop: paper body, paper-hi screen on +Y, the body's ink outline. */
export function buildAuditorPhone(mats: Mats): THREE.Group {
  const phone = new THREE.Group();
  phone.name = 'auditor.phoneProp';
  const phoneBody = new THREE.Mesh(
    new THREE.BoxGeometry(PHONE_W, PHONE_T, PHONE_L),
    mats.make({ lit: AUDITOR_PHONE_LIT, bite: BITE.paper, grain: GRAIN.paper }),
  );
  phoneBody.name = 'auditor.phoneBody';
  phoneBody.castShadow = true;
  const phoneFace = new THREE.Mesh(
    new THREE.PlaneGeometry(PHONE_W * 0.86, PHONE_L * 0.88),
    mats.make({ lit: AUDITOR_PHONE_FACE, bite: BITE.paper, grain: GRAIN.paper }),
  );
  phoneFace.name = 'auditor.phoneFace';
  phoneFace.rotation.x = -Math.PI / 2;
  phoneFace.position.y = PHONE_T / 2 + 0.0006;
  phone.add(phoneBody, phoneFace);
  const outline = edgeLinesFor([phoneBody], { widthPx: WIDTH.prop });
  outline.name = 'auditor.phoneLines';
  phone.add(outline);
  return phone;
}

export interface RoadWorldOpts { tier?: Tier; mobile?: boolean; shot?: boolean }

export interface RoadWorld extends World {
  readonly rig: CameraRig;
  /** The loader's open progress 0 → 1 (§4.1). 1 is the rig's own pose; anything less dollies. */
  setIntroDolly(p: number): void;
  /** Parallax off (shot mode, coarse pointer, `__parkPointer`). */
  setParallax(on: boolean): void;
  /** For the probe: what the glue decided at the last `setTime`. */
  readonly debug: {
    T: number; printFront: number; fade: { start: number; end: number }; visible: Record<string, boolean>;
    /** The flat gate's and board's fade-in (`flatFade`), as the props applied it. */
    flatFade: { gate: number; board: number };
  };
}

type Fit = OrthoFit;

export function createRoadWorld(opts: RoadWorldOpts = {}): RoadWorld {
  const mode: Mode = opts.mobile ? 'mobile' : 'desktop';
  const shot = opts.shot === true;
  let tier: Tier = opts.tier ?? 'high';

  const scene = new THREE.Scene();
  scene.name = 'road';
  const bgScene = new THREE.Scene();
  bgScene.name = 'road.bg';

  const ladder = createLadder(mode);
  const rig = createCameraRig(ladder);
  const camera = rig.camera;

  attachInkTextures();
  const made = new Set<THREE.Material>();
  const base = createMats();
  const mats = { make: (p: Parameters<typeof base.make>[0]) => { const m = base.make(p); made.add(m); return m; } };

  const anchors = new Map<string, THREE.Object3D>();
  const parts: Record<string, unknown> = {};
  const props: Array<{ dispose(): void }> = [];

  function add<P extends Prop<string>>(p: P, into: THREE.Scene = scene): P {
    into.add(p.root);
    props.push(p);
    parts[p.root.name] = p;
    for (const [name, obj] of Object.entries(p.anchors)) anchors.set(obj.name || `${p.root.name}.${name}`, obj);
    return p;
  }

  // ---- the ground ----------------------------------------------------------------------------
  const groundMat = createGroundMaterial({ lit: GROUND_LIT, far: GROUND_FAR, grid: GRID });
  made.add(groundMat);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), groundMat);
  ground.name = 'ground';
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.castShadow = false;
  scene.add(ground);

  // ---- kits that need neither fonts nor the story --------------------------------------------
  const printer = add(createPrinterKit(mats));
  const tape = add(createTapeKit(mats));
  const desk = add(createDeskKit(mats));
  const gate = add(createGate(mats));
  const stamp = add(createStamp(mats));
  // ERRATA 2026-12-04 22:20 (K2 imprint): the stamp's own ON RECORD imprint, aimed from the
  // mode's stamp key so it stands upright, full size, in that key's frame (kit/stamp.ts). Through
  // the K2 hold it is re-aimed from the drawing camera (`aimImprint`); from IMPRINT_FREEZE_T, 2b's
  // end, from the rig's eye there. `apply(0)` below puts the camera back.
  rig.setTime(IMPRINT_FREEZE_T, mode);
  const imprintEye: readonly [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];
  const imprint = add(createImprint(mats, {
    eye: imprintEye,
    ...IMPRINT_AIM[mode === 'mobile' ? 'mobile' : 'desktop'],
  }));
  let imprintAniso = false;
  const board = add(createBoard(mats));
  const plumb = add(createPlumb(mats));
  const finish = add(createFinishTapes(mats));
  const horizon = add(createHorizon(mats, null, 1), bgScene);
  const oldRoads = add(createOldRoads(mats, 1));
  // kitA4 / ERRATA 04:37: the tape's outline rides in the printer's one line draw.
  printer.adoptOutline(tape);

  // ---- figures -------------------------------------------------------------------------------
  const padMatrix = padToWorld({ ...PAD_C, y: PAD_TOP_Y }, PAD_YAW, PAD_W, PAD_L);
  const caller = createFigure(CALLER, mats) as PaperFigure;
  seatedRest(caller, padMatrix);
  // REPIN Critic F9 (scene10): the nib's contact on line 1 ends on the desk's measured last glyph.
  caller.schedule(callerMoves(padMatrix, () => desk.pad.inkEnd(1)));
  const auditor = createFigure(AUDITOR, mats) as PaperFigure;
  auditor.schedule(auditorMoves());
  const figures = [caller, auditor];
  // kitA4 / ERRATA 04:38 (b): the mug is its own mesh; the Caller's sip carries it.
  desk.attachMug(caller.sockets['handL.mug'] ?? null);
  const lods: Array<0 | 1 | 2> = [0, 0];
  const lodProbe = new THREE.Vector3();
  for (const f of figures) {
    if (shot) f.setDrift(false);
    scene.add(f.root);
    parts[f.spec.id] = f;
    for (const [name, o] of Object.entries(f.bones)) anchors.set(`${f.spec.id}.${name}`, o);
    for (const [name, o] of Object.entries(f.sockets)) anchors.set(`${f.spec.id}.${name}`, o);
  }

  // The Auditor's phone (§2.5 beat 5). No owner built one, so road does: desk's own dimensions.
  const phone = buildAuditorPhone(mats);
  // Palm frame: the long edge runs along the hand, the screen faces out of the palm.
  phone.rotation.set(Math.PI / 2, 0, 0);
  auditor.attach(phone, 'handR.phone');
  phone.visible = false;

  // ---- the pad's three lines, on the pen's schedule (§2.6) -----------------------------------
  const strokes = penSchedule(padLines(), PEN_T0).strokes;

  // ---- the sun -------------------------------------------------------------------------------
  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sun.name = 'sun';
  sun.castShadow = true;
  const res0 = TIER_SHADOW_RES[tier];
  sun.shadow.mapSize.set(res0, res0);
  sun.shadow.bias = SHADOW_BIAS;
  sun.shadow.normalBias = SHADOW_NORMAL_BIAS;
  scene.add(sun);
  scene.add(sun.target);

  // ---- built in build() ----------------------------------------------------------------------
  let blocks: PrintBlocksKit | null = null;
  let spike: KitBSpikeProp | null = null;
  let candles: KitBCandlesProp | null = null;
  let tl: ReturnType<typeof buildWorldTimeline> | null = null;
  let built = false;

  // ---- state ---------------------------------------------------------------------------------
  let lastT = 0;
  /** The share of the Auditor's K2 shift his rest carries (`auditorK2At`); 0 is §2.2's mark. */
  let auditorK = 0;
  let dolly = 1;
  let parallax = !shot;
  let cssW = typeof window === 'undefined' ? 1440 : window.innerWidth;
  let cssH = typeof window === 'undefined' ? 900 : window.innerHeight;
  let pointer: BusMap['pointer'] | null = null;
  let offRaf: (() => void) | null = null;
  let offPointer: (() => void) | null = null;
  let onDown: ((e: PointerEvent) => void) | null = null;
  /** Frames since the last drawn settle frame (`SETTLE_DRAW_EVERY`). */
  let settleTick = 0;
  // The settle (figure/idle.ts) sets its speed from the drawing camera: a point → CSS px.
  const viewV = new THREE.Vector3();
  const view = (p: THREE.Vector3): readonly [number, number] | null => {
    viewV.copy(p).project(camera);
    if (!(viewV.z < 1) || Math.abs(viewV.x) > 1.5 || Math.abs(viewV.y) > 1.5) return null;
    return [((viewV.x + 1) / 2) * cssW, ((1 - viewV.y) / 2) * cssH];
  };
  for (const f of figures) f.setView(shot ? null : view);
  const debug: RoadWorld['debug'] = { T: 0, printFront: 0, fade: { ...FADE }, visible: {}, flatFade: { gate: 0, board: 0 } };

  const k0 = KEYS.K0;
  const k0Look = new THREE.Vector3(...k0.look);
  const dollyStart = (() => {
    const pos = new THREE.Vector3(...k0.pos);
    const v = pos.sub(k0Look).multiplyScalar(DOLLY.back).add(k0Look);
    v.y = Math.max(v.y, DOLLY.minY);
    return v;
  })();
  const dollyQ0 = (() => {
    // A camera looks down −Z, so the start orientation is a camera's lookAt, not an Object3D's.
    const c = new THREE.PerspectiveCamera();
    c.position.copy(dollyStart);
    c.lookAt(k0Look);
    return c.quaternion.clone();
  })();
  const tmpQ = new THREE.Quaternion();

  function placeSun(T: number): void {
    let az: number;
    let el: number;
    if (T < DRIFT_T0 && dolly < 1) {
      az = THREE.MathUtils.lerp(DOLLY.az0, sunAt(0).azDeg, dolly);
      el = sunAt(0).elevDeg;
    } else {
      const s = sunAt(T);
      az = s.azDeg;
      el = s.elevDeg;
    }
    const dir = sunDirection(az, el);
    const fit: Fit = fitShadow(rig.shadowBoxAt(T), dir, sun.shadow.mapSize.x);
    sun.position.copy(fit.position);
    sun.target.position.copy(fit.target);
    const c = sun.shadow.camera;
    c.left = fit.left; c.right = fit.right; c.bottom = fit.bottom; c.top = fit.top;
    c.near = fit.near; c.far = fit.far;
    c.updateProjectionMatrix();
    sun.updateMatrixWorld(true);
    sun.target.updateMatrixWorld(true);
    // Position first, THEN the shader's copy, so the terminator and the shadow map agree.
    syncSun(sun);
    horizon.setSunDirection(dir);
  }

  function applyDolly(): void {
    if (dolly >= 1) return;
    const p = dolly;
    tmpQ.copy(camera.quaternion);
    camera.position.lerpVectors(dollyStart, camera.position, p);
    camera.quaternion.copy(dollyQ0).slerp(tmpQ, p);
    camera.updateMatrixWorld(true);
  }

  function applyLod(): void {
    figures.forEach((f, i) => {
      f.bones.pelvis.getWorldPosition(lodProbe);
      const next = lodFor(lodProbe.distanceTo(camera.position));
      if (next !== lods[i]) { lods[i] = next; f.setLod(next); }
    });
  }

  function applyVisibility(T: number): void {
    const r = raises(T, mode);
    // ERRATA 04:35: not drawn while still lying flat ahead of the raise (see `drawnFlat`), and
    // ERRATA 14:55: faded in over the 0.3 s before it (`flatFade`); at fade 0 nothing is drawn.
    const flat = drawnFlat(T, mode);
    const fade = flatFade(T, mode);
    gate.setFade(fade.gate);
    board.setFade(fade.board);
    gate.root.visible = flat.gate && fade.gate > 0 && !(r.cleared && r.gate <= 0);
    board.root.visible = flat.board && fade.board > 0 && !(r.cleared && r.board <= 0);
    plumb.root.visible = r.board > 0;
    // Stowed (`stowAt` 1, T ≥ 22.2) the stamp lies behind the beam, out of every story frame: 0 px
    // of it or its shadow in the hole at 1440 / 1920 / 1366 / 1280 and 390 / 360 / 768 / 1024 from
    // T 22.2 through the K3 hold (`vis.js`, kitB7) — so it is not drawn there (2 calls and a caster).
    stamp.root.visible = r.gate > 0 && stowAt(T) < 1;
    // The imprint is drawn for K2 and dissolves out in 3a (`imprintAt`); it never outlives the stamp.
    imprint.root.visible = r.gate > 0;
    phone.visible = T >= PHONE_IN_HAND_T;
    // An unpopped candle collapses under the ground and draws nothing, but its four instanced
    // meshes, outlines and drops are frustumCulled false: 6 calls for no pixel before T 28.4.
    if (candles) candles.root.visible = T >= POP_T0;
    debug.visible = {
      gate: gate.root.visible, board: board.root.visible, plumb: plumb.root.visible,
      stamp: stamp.root.visible && stamp.state().fade > 0, imprint: imprint.root.visible && imprint.mesh.visible,
      phone: phone.visible, candles: candles?.root.visible ?? false,
    };
    debug.flatFade = { gate: gate.fade, board: board.fade };
  }

  function applyPad(T: number): void {
    for (let i = 0; i < strokes.length && i < 3; i += 1) {
      const [a, b] = strokes[i];
      desk.pad.reveal(i as 0 | 1 | 2, span(T, a, b));
    }
  }

  /**
   * The imprint's eye (kit/stamp.ts `IMPRINT_FREEZE_T`). Through the K2 hold, the camera it is
   * drawn with, parallax and all, so it stands upright at every V and under any pointer. From
   * 2b's end, the rig's eye there plus whatever §3.3's parallax has added since `apply` placed the
   * camera (`baseEye`): scrolling then leaves the mark where it was printed — it shears as 3a
   * leaves K2, and dissolves — while the pointer's orbit still does not lean it.
   */
  const baseEye = new THREE.Vector3();
  const aimNow: [number, number, number] = [0, 0, 0];
  function aimImprint(): void {
    if (!imprint.mesh.visible) return;
    const held = lastT <= IMPRINT_FREEZE_T;
    aimNow[0] = (held ? baseEye.x : imprintEye[0]) + camera.position.x - baseEye.x;
    aimNow[1] = (held ? baseEye.y : imprintEye[1]) + camera.position.y - baseEye.y;
    aimNow[2] = (held ? baseEye.z : imprintEye[2]) + camera.position.z - baseEye.z;
    imprint.reaim(aimNow);
  }

  function apply(T: number): void {
    lastT = T;
    debug.T = T;
    rig.setTime(T, mode);
    applyDolly();
    baseEye.copy(camera.position);
    groundMat.setFar(camera.far);
    // ERRATA 2026-12-05 10:40 "M6 on landscape tablets" (cam8 request): the fade runs ALONG THE
    // GROUND from the point under the lens, 120 → 250 m. C6 hangs 194 m up, 124 m west of the plain,
    // so a landscape hole's ground runs 25 → 340 m from that point and its east edge is all
    // `groundFar` (lilac; ΔL* +6.2 / Δb* −10.2 against the strip at 25 %, 1024 / 1133 / 1200). For an
    // eye over AERIAL_FADE_Y the fade scales with the height (× 1.3 → × 2.6), never nearer than
    // §1.3's and still inside the far-plane guard. K6 (152 m) and every walking key are under it.
    const air = span(camera.position.y, AERIAL_FADE_Y[0], AERIAL_FADE_Y[1]);
    if (air > 0) {
      const f = groundMat.uniforms.uGroundFade.value as THREE.Vector2;
      const cap = 0.94 * camera.far;
      const s = Math.min(Math.max(f.x, 1.3 * camera.position.y), cap - 1);
      const e = Math.min(Math.max(f.y, 2.6 * camera.position.y), cap);
      f.set(f.x + (s - f.x) * air, f.y + (e - f.y) * air);
    }
    debug.fade = groundFade(camera.far);
    placeSun(T);
    const pf = printFrontAt(T);
    tape.uPrintFront.value = pf;
    if (blocks) blocks.uPrintFront.value = pf;
    debug.printFront = pf;
    if (tl) tl.time(Math.min(T, tl.duration()));
    // kitA's flat stamp cell dissolves in as the K2 anamorphic mark dissolves out (`kitAImprintAt`).
    // Re-asserted after `tl.time`, pure in T, over `cam`'s chapters.ts slam ramp into the same field.
    blocks?.setReveal('imprint', kitAImprintAt(T));
    // FOLD_T: on the mobile ladder the gate and board stand until the 4c slot has shut (T 27.54),
    // then fold by 27.6 — re-asserted over the clock's 27.0 – 27.6 ramp. Standing, both read 1
    // (each rise's overshoot settles to exactly 1.0 by its end); desktop keeps the clock's ramp.
    if (mode === 'mobile' && T >= FOLD_T.desktop[0]) {
      const fold = foldAt(T, mode);
      gate.setRaise(fold);
      board.setRaise(fold);
    }
    // ERRATA 2026-12-04 22:20, K3 stamp, option A: the stamp rides the board's rise (the hinge k
    // the timeline just applied) up its rod — then ERRATA 2026-12-05 05:15 (3a ghosts): it leaves by
    // MOTION, never opacity — the arm swings up behind the beam (`stowAt`). Re-asserted, pure in T.
    const raise = board.state().raise;
    stamp.setRetract(retractFromBoard(T, raise));
    stamp.setStow(stowAt(T));
    // ERRATA 2026-12-05 10:40 (cam8 request, "no stamp hanging over the road before the gate
    // stands"): the stamp hangs from the beam, so it rides the gate's hinge through the rise. Its
    // root sits on the gate's hinge axis (0, 0, STAMP_Z = GATE_Z), so the same x turn carries it with
    // the beam; once standing (hinge 0) the root is identity and every later frame is unchanged.
    stamp.root.rotation.x = THREE.MathUtils.degToRad(gate.state().hingeDeg);
    // The '901' counter rides down its leg and through the road as the board rises (`counterDropFromBoard`).
    gate.setCounterDrop(counterDropFromBoard(T, raise));
    imprint.setReveal(imprintAt(T));
    aimImprint();
    const spent = span(T, SPENT_T[0], SPENT_T[1]);
    candles?.setSpent(spent);
    // sceneF r18: under the K6 aerial the chart lays itself on the tape (kit/candles.ts `LAY_T`),
    // so each candle reads on its own minute; mobile's M6 is an oblique and keeps the heights.
    candles?.setLay(layAt(T, mode === 'desktop'));
    finish.setSpent(spent);
    // scene10 (ERRATA 2026-12-06 18:06): the printed target line folds inside the 5c cut's shut window.
    finish.setLine(lineShownAt(T));
    applyVisibility(T);
    applyPad(T);
    const slotOff = T >= SLOT_STAMP_OFF.t[0] && T < SLOT_STAMP_OFF.t[1];
    for (const road of SLOT_STAMP_OFF.roads) oldRoads.setStampShown(road, !slotOff);
    horizon.setTime(T);
    // The Auditor's K2 mark (`auditorK2At`): his rest's root, switched while he is out of frame.
    const ak = auditorK2At(T, mode);
    if (ak !== auditorK) {
      auditorK = ak;
      auditor.setRest(auditorRestAt(ak));
    }
    for (const f of figures) f.setTime(T);
    desk.setMugTime(T);
    applyLod();
  }

  function registerAliases(): void {
    for (const [alias, full] of Object.entries(ANCHOR_ALIASES)) {
      const target = anchors.get(full);
      if (!target) throw new Error(`RoadWorld: alias '${alias}' has no anchor '${full}'`);
      anchors.set(alias, target);
    }
  }

  const world: RoadWorld = {
    id: 'road',
    scene,
    bgScene,
    camera,
    anchors,
    parts,
    rig,
    debug,

    async build(ctx: BuildCtx) {
      if (built) return;
      // DESIGN §5.10: the decal atlases cannot draw before the canvas families resolve.
      const fonts = ensureCanvasFonts();
      ctx.registry.add('PAPER', fonts, { label: () => `canvas fonts (${CANVAS_FONT_TUPLES.length})` });
      await fonts;

      blocks = add(createPrintBlocksKit(mats, tape, ctx.story, ctx.data));
      spike = add(createSpike(mats, [...SPIKE_SLIP_NAMES], 1));
      spike.setSprings(ctx.tier !== 'low');
      candles = add(createCandles(mats, ctx.story));

      // The board's 5 × 7 table has no comma: the slot goes in ungrouped (kitb, ERRATA). On the
      // example call's data its second row is `EXAMPLE · ENTRY MARK` (ERRATA 2026-12-04 18:15).
      board.setData(ctx.data);
      // ERRATA 2026-12-04 22:20: the counter prints the slot's last three digits in paper dots —
      // the live slot, or the example call's own (…901) on exampleData, beside a board that says
      // EXAMPLE, never PHOENIX (18:15). `exampleData` keeps the live slot: `counterSlot` swaps it.
      gate.setSlot(counterSlot(ctx.data));
      gate.setCounter(counterSlot(ctx.data), 1);
      // ERRATA 2026-12-06 01:55 / 20:45: the example's slot on the plate carries its EXAMPLE label.
      gate.setExample(isExampleData(ctx.data));
      // The phone's source row says EXAMPLE under the example's mark (ERRATA 2026-12-04 18:15).
      desk.setStory(ctx.story.tp, ctx.story.sl, ctx.data.solMark, isExampleData(ctx.data));

      registerAliases();
      // ERRATA 2026-12-05 15:40 "Frame pacing": the far dolls exist from load (Stage's pre-warm).
      for (const f of figures) f.prepareDoll();
      tl = buildWorldTimeline(world, ladder, parts);
      // A paused timeline has never rendered a tween that starts after T, so every prop would
      // keep its CONSTRUCTED pose (the gate and the board stand raised) until the playhead first
      // crossed it. One pass to the end and back writes every ramp's start value.
      tl.progress(1);
      tl.progress(0);
      built = true;

      ctx.registry.add('PRINTER', Promise.resolve('road.kits'));
      ctx.registry.add('PEOPLE', Promise.resolve('road.figures'));
      apply(lastT);
    },

    setTime(T: number) {
      apply(T);
    },

    update(dt: number, norm: number) {
      let moved = false;
      if (spike && spike.step(dt)) moved = true;
      // Head drift and the breathing idle (ERRATA 2026-12-05 15:40, figure/idle.ts) advance their
      // wall clocks here but are never a reason to draw: the pose is written by `flush()` in
      // `render`, so the loop's forced frame (every 11th) carries it and an idle hold stays at
      // ≈ 5.5 rendered frames a second — and a skipped frame costs no IK, skinning or line refresh.
      if (!shot) for (const f of figures) f.update(dt);
      // ...except while a settle or a link of its chain carries a figure across its stance
      // (idle.ts, 2 – 3.5 s each): then every SETTLE_DRAW_EVERY-th frame draws, so the shift reads
      // as a glide (≈ 0.17 px a step at 30 fps), not as 0.9 px steps at the forced frames' 5.45
      // fps, and a 1 s window measures 1 s of it (± 33 ms, not ± 183).
      if (!shot && (caller.settling() || auditor.settling())) {
        settleTick = (settleTick + 1) % SETTLE_DRAW_EVERY;
        if (settleTick === 0) moved = true;
      } else {
        settleTick = 0;
      }
      if (rig.update(norm, parallax ? pointer : null)) {
        applyDolly();
        aimImprint();
        moved = true;
      }
      return moved;
    },

    render(r: THREE.WebGLRenderer) {
      // ERRATA 2026-12-04 22:20: the imprint's texture takes the renderer's max anisotropy. Only
      // the renderer knows it; set before the imprint's first draw (it is hidden until T 19.5).
      if (!imprintAniso) {
        imprint.setAnisotropy(r.capabilities.getMaxAnisotropy());
        imprintAniso = true;
      }
      // The idle's pose, written on the frame that draws it; its shadow follows on that frame (the
      // stage re-renders the map only on a T step, and a breathing body under a frozen map would
      // carry its own old shadow across itself).
      let breathed = false;
      for (const f of figures) if (f.flush()) breathed = true;
      if (breathed) r.shadowMap.needsUpdate = true;
      const near = camera.near;
      const far = camera.far;
      camera.near = BG_NEAR;
      camera.far = BG_FAR;
      camera.updateProjectionMatrix();
      r.render(bgScene, camera);
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
      r.clearDepth();
      r.render(scene, camera);
    },

    resize(w: number, h: number, dpr: number, _mode?: Mode, frameH?: number) {
      cssW = w;
      cssH = h;
      // sceneF r18 (WK18-01, viewport.ts): the lens is the FRAME's, the canvas may run past it.
      const fh = frameH !== undefined && frameH > 0 ? frameH : h;
      camera.aspect = fh > 0 ? w / fh : 1440 / 900;
      setFrameExtension(camera, fh > 0 ? h / fh : 1);
      camera.updateProjectionMatrix();
      setLineResolution(w, h, dpr);
      apply(lastT);
    },

    setTier(t: Tier) {
      tier = t;
      sun.shadow.mapSize.set(TIER_SHADOW_RES[t], TIER_SHADOW_RES[t]);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      setStippleEnabled(t === 'high' || t === 'mid');
      spike?.setSprings(t !== 'low');
    },

    setData(d: IntroData) {
      pushData(parts, d);
      // `pushData` reaches the print blocks and the board; the counter's digits follow the slot —
      // the example's own while the board says EXAMPLE (`counterSlot`).
      gate.setSlot(counterSlot(d));
      gate.setExample(isExampleData(d));
    },

    setIntroDolly(p: number) {
      const next = THREE.MathUtils.clamp(p, 0, 1);
      if (next === dolly) return;
      dolly = next;
      apply(lastT);
      const stage = peekStage();
      stage?.requestShadow();
      stage?.requestFrame();
    },

    setParallax(on: boolean) {
      parallax = on && !shot;
      if (!parallax) pointer = null;
    },

    start() {
      setStippleEnabled(tier === 'high' || tier === 'mid');
      const stage = peekStage();
      if (stage && !offRaf) {
        // DESIGN §3.6's world priority 3. One rAF: a subscriber on the loop's bus.
        offRaf = stage.bus.on('raf', ({ dt, norm }) => {
          if (world.update(dt, norm, pointer ?? IDLE)) stage.requestFrame();
        }, 3);
        offPointer = stage.bus.on('pointer', (p) => { if (parallax) pointer = p; });
      }
      if (typeof window !== 'undefined' && !onDown) {
        onDown = (e: PointerEvent) => {
          if (!spike || lastT < 45) return;
          const el = e.target as Element | null;
          if (el?.closest?.('a,button,input,textarea,select,[role="button"]')) return;
          const i = spike.flickAt(e.clientX, e.clientY, cssW, cssH, camera);
          if (i >= 0) peekStage()?.requestFrame();
        };
        window.addEventListener('pointerdown', onDown, { passive: true });
      }
    },

    stop() {
      offRaf?.();
      offRaf = null;
      offPointer?.();
      offPointer = null;
      if (onDown && typeof window !== 'undefined') window.removeEventListener('pointerdown', onDown);
      onDown = null;
    },

    dispose() {
      world.stop();
      tl?.kill();
      tl = null;
      for (const p of props) p.dispose();
      props.length = 0;
      for (const f of figures) { f.root.removeFromParent(); f.dispose(); }
      phone.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      ground.geometry.dispose();
      sun.shadow.map?.dispose();
      sun.dispose();
      for (const m of made) m.dispose();
      made.clear();
      anchors.clear();
      scene.clear();
      bgScene.clear();
    },
  };

  apply(0);
  return world;
}

const IDLE: BusMap['pointer'] = { x: 0, y: 0, nx: 0, ny: 0, coarse: false, overHole: false };
