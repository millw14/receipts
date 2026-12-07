/**
 * src/stage/types.ts — THE CONTRACT.
 *
 * BUILD-PLAN v1.1 §4, written by `core` in Wave 0 and FROZEN at the contract commit.
 * Ten owners import this file; a change after C0 costs a REQUESTS round trip for all of
 * them (BUILD-PLAN §1 rule 2: this is an integrator seam file after C0).
 *
 * Every name, field and anchor string below is BUILD-PLAN §4's, verbatim.
 *
 * §4 lists some members as bodiless `export function` / `export const` declarations, which
 * a real module cannot contain. Each of those appears here as an exported SIGNATURE TYPE
 * named for its factory (`CreatePrinter`, `StoryFrom`, …) plus a comment naming the module
 * and owner that exports the value. Annotate your implementation with the signature type and
 * the compiler holds you to the contract:
 *
 *     export const createPrinter: CreatePrinter = (m) => { … };
 *
 * Runnable no-op implementations of every one of them live in `src/stage/stub/index.ts`
 * under the real names, so an owner who needs something they do not own can import the stub
 * and keep building. The integrator deletes a stub in the same merge that lands its real
 * module (BUILD-PLAN §1 rule 11).
 */
import type * as THREE from 'three';

// `gsap.core.Timeline` is a global ambient namespace type that ships with gsap. The empty
// type-only import pulls gsap's declarations into this file's program and emits nothing.
import type {} from 'gsap';
import { EXAMPLE_PIN } from './exampleCall';

export type Vec3 = readonly [number, number, number];
export type Tier = 'high' | 'mid' | 'low' | 'mobile';
export type Mode = 'desktop' | 'mobile' | 'reduced';
export type WorldId = 'road';                       // one world: ProofWorld and FooterWorld are deleted
export type KeyId = 'K0'|'K1'|'K2'|'K3'|'K4'|'K5'|'K6'|'K7'|'M0'|'M1'|'M2'|'M3'|'M4'|'M5'|'M6'|'M7';
export type HoleName = 'hero'|'nav'|'textL'|'textR'|'slot'|'full'|'mobile'|'mobileHero';
export type EaseName = 'ink'|'pen'|'slam'|'toss'|'rail'|'railLong'|'drift'|'smooth'|'shutter'|`feed${number}`;

// ---- live data + story -------------------------------------------------
export interface LeaderRow {
  rank: number; wallet: string; calls: number;
  winRate: number;        // 0..1
  avgReturn: number;      // signed fraction, e.g. 0.0241
  last10: Array<'W' | 'L'>;
}
/**
 * The intro's one payload. DESIGN §5.8, which SUPERSEDES BUILD-PLAN §4 on this
 * interface — §4 carried the v1.0 shape and the DESIGN-wins rule was never run
 * on it (ERRATA 2026-12-03 03:4x). Six of the seven fields differed:
 *
 *   §4 (wrong)                       §5.8 (this, and what /api/intro emits)
 *   at: number        ms epoch       at: string        ISO 8601 UTC
 *   source: …'partial'…              source: …'cache'…   §5.8 rule 2's flip
 *   slot: number | null              slot: number        0 when unknown
 *   solMark: number | null           solMark: number     142.31 when unknown
 *   top5: LeaderRow[] | null         top5: LeaderRow[]   [] when unknown
 *   ridge: number[] | null           ridge: number[]     [] when unknown
 *
 * NOTHING here is nullable but `featuredId`, and that is load-bearing, not
 * tidying: `/api/intro` owes all seven fields on EVERY response including the
 * one where every upstream is dead (see that route's header), and §5.8's hook
 * returns `INTRO_FALLBACK` until the first poll lands, so no consumer ever sees
 * a hole. A card that renders `undefined` does not show a spinner — it shows a
 * gap in a beat the camera is already flying through. Print `data.slot` and
 * `data.ridge` directly; do not write a null guard for a state that cannot
 * occur. `'partial'` exists nowhere in DESIGN and is not a state.
 *
 * `source` is read by the §4.2 LIVE chip and `/dev` only; it is never printed
 * in the intro.
 */
export interface IntroData {
  slot: number;                  // Solana slot, integer; 0 = unknown, printed as em dashes
  solMark: number;               // SOL-PERP mark, USD, 2 dp
  at: string;                    // ISO 8601 UTC of the server read
  source: 'live' | 'cache' | 'fallback';
  featuredId: string | null;     // newest status === 'target' among the last 50 settled
  top5: LeaderRow[];             // length 0..5; [] renders §8.4's one designed empty row
  ridge: number[];               // 120 daily closes, oldest first; [] = use horizon.ts's seeded series
}

/**
 * §5.8's fallback column, as one value.
 *
 * Every client-side consumer of the fallback state MUST use this object rather
 * than its own literal, because §5.8 rule 4 pins the whole payload under
 * `?shot=1` and issues no fetch at all — which is the only reason acceptance
 * stills are byte-comparable between owners. Three hand-copied literals is
 * exactly how two owners' frames drift apart on a digit nobody is looking at.
 *
 * `at` is the epoch so a still is stable; `source: 'fallback'` is what makes the
 * LIVE chip read FALLBACK rather than claim a mark it does not have. The server
 * has its own `fallback(at)` in `src/app/api/intro/route.ts` carrying the real
 * read time — same six values, one live field; the two agree by review against
 * §5.8's table, and this comment is the pointer between them.
 */
export const INTRO_FALLBACK: IntroData = {
  slot: 0,
  solMark: 142.31,
  at: '1970-01-01T00:00:00.000Z',
  source: 'fallback',
  featuredId: null,
  top5: [],
  ridge: [],
};

/**
 * The PINNED `?shot=1` dataset (DESIGN §5.8 rule 4, §9.6).
 *
 * NOT `INTRO_FALLBACK`, and this is the distinction people get wrong:
 *
 *   INTRO_SHOT      a pinned dataset. `?shot=1` issues no fetch and uses this, so
 *                   two owners' stills are byte-comparable. The HUD prints a real
 *                   nine-digit slot, which is the only way an acceptance still
 *                   exercises `DotoNum`'s comma grouping — §4.1's loader mock
 *                   (`SLOT {312,447,901}`), §9.4's style tile and §9.6's
 *                   `?autoplay=1` row all show exactly this number.
 *   INTRO_FALLBACK  the ABSENT-data state: slot 0, printed `———,———,———`. What a
 *                   failed poll yields in production, what §5.8 rule 2 reverts to,
 *                   and what the hook returns before the first poll lands.
 *
 * Both carry `source: 'fallback'` (§5.8's table), so the LIVE chip never claims a
 * mark that was not fetched — the pinned slot is printed beside a chip that says
 * it is not live, which is what keeps a deterministic still from reading as a
 * claim about the chain. Rule 2's revert is a runtime double-failure path and does
 * not apply here, because `?shot=1` fetches nothing to fail.
 *
 * THE VALUES ARE THE EXAMPLE CALL'S (ERRATA 2026-12-06 01:55, scr/design/REPIN.md): `slot`,
 * `solMark` and `at` read `EXAMPLE_PIN` (src/stage/exampleCall.ts) — its EXAMPLE-tagged slot, its
 * entry (a real Phoenix one-minute close) and its stamp — so a `?shot=1` frame shows the same
 * example call the live intro shows, and `isExampleData(INTRO_SHOT)` holds. No number is written
 * here; re-pinning is exampleCall.ts and its test.
 *
 * `top5: []` is deliberate: it renders §8.4's designed empty row, a state that has
 * to be verified and the honest one until real calls are posted. `domC` verifies
 * the five-row layout in its own `/dev/_views/domC` harness, with synthetic rows
 * that never ship.
 */
export const INTRO_SHOT: IntroData = {
  slot: EXAMPLE_PIN.slot,               // the example's EXAMPLE-tagged slot (ERRATA 2026-12-06 01:55)
  solMark: EXAMPLE_PIN.stampCandle.c,   // the example's entry, a real Phoenix close (REPIN.md)
  at: EXAMPLE_PIN.stamp,                // §9.6's fixed clock = the example's stamp
  source: 'fallback',
  featuredId: null,
  top5: [],
  ridge: [],
};
export interface Candle { i: number; t: string; o: number; h: number; l: number; c: number; post: boolean } // absolute prices
export interface StoryValues { entry: number; tp: number; sl: number; candles: Candle[]; firstTouch: 31; t31: string; h31: number; ret: 0.08 }
/** `storyFrom` — story.ts, pure, tested. Owner `core`. */
export type StoryFrom = (mark: number, nowMs: number, seed?: number) => StoryValues;

// ---- bus + loop -------------------------------------------------------
export interface LadderState { V: number; chapter: ChapterId; p: number; T: number; mode: Mode }
export interface BusMap {
  // dt is seconds clamped to 1/60 and norm is `dt / (1/60)` — DESIGN §3.6's FrameState, which
  // overrides §4's `norm = dt/0.016` (a 0.4 % difference). loop.ts's FRAME is the one constant.
  raf: { t: number; dt: number; norm: number };
  resize: { w: number; h: number; dpr: number; mobile: boolean };
  pointer: { x: number; y: number; nx: number; ny: number; coarse: boolean; overHole: boolean };
  progress: LadderState;
  'stage:render': { frame: number; skipped: boolean };
  'stage:covered': boolean;
  tier: Tier;
  data: IntroData;
}
export interface Bus {
  on<E extends keyof BusMap>(e: E, fn: (p: BusMap[E]) => void, priority?: number): () => void; // lower runs first
  emit<E extends keyof BusMap>(e: E, p: BusMap[E]): void;
}
// loop.ts: gsap.ticker + lagSmoothing(0) → bus 'raf'. THE ONE rAF IN THE APPLICATION.
// Priorities: -1 ladder→world.setTime, 0 lenis.raf (constructed `autoRaf: false`, fed ticker-seconds × 1000),
//             1 Director.tick, 3 world.update, 100 render. startLoop(bus) / stopLoop() are idempotent.
//
// DESIGN §3.6 supersedes the priority list above and `loop.ts` implements DESIGN: Lenis runs
// FIRST, at -1, and the ladder samples its smoothed scroll at 0. With the v1.0 order every
// frame read the previous frame's scroll and the world lagged the DOM by one frame.
// See ERRATA; BUS_PRIORITY below is the one authority in code.
export const BUS_PRIORITY = {
  /** `lenis.raf(t * 1000)` — advances the smoothed scroll and writes scrollY. DESIGN §3.6. */
  lenis: -1,
  /** `ladder.at(V)` → `world.setTime(T)`, with `V = lenis.scroll / innerHeight`. */
  ladder: 0,
  /** `Director.tick` — publishes FrameState, drives tracked timelines, resolves anchors. */
  director: 1,
  /** `world.update(dt, norm, pointer)` — parallax, head drift, springs. */
  world: 3,
  /** render. */
  render: 100,
} as const;

// ---- stage ------------------------------------------------------------
export interface Stage {
  readonly renderer: THREE.WebGLRenderer; readonly bus: Bus; readonly tier: Tier; readonly dpr: number; readonly mode: Mode;
  mount(host: HTMLElement): void;            // ref-counted; one canvas ever
  unmount(): void;
  addWorld(w: World): void;
  setActive(id: WorldId): void;
  setCovered(covered: boolean): void;            // pauses rendering
  setHole(rect: { x: number; y: number; w: number; h: number }): void; // CSS px, for aim offsets + crosshair
  project(anchor: string): AnchorPoint | null;   // CSS px of a named anchor in the active world
  compileAll(): Promise<void>;                   // renderer.compile + one render
  requestFrame(): void;                          // marks the frame dirty for the render-on-demand loop
  readonly firstRender: Promise<void>;
  dispose(): void;
}
/** `getStage` — Stage.ts. Owner `core`. */
export type GetStage = (opts?: { mode?: Mode; tier?: Tier; shot?: boolean }) => Stage;

export type LoadLine = 'PAPER' | 'INK' | 'PRINTER' | 'PEOPLE' | 'CLOCK' | 'MARK';
export interface LoadRegistry {
  add(line: LoadLine, p: Promise<unknown>, o?: { timeoutMs?: number; label?: (v: unknown) => string }): void;
  onSettle(fn: (line: LoadLine, ok: boolean, label: string) => void): () => void; // replays settled lines
  all(): Promise<void>;                          // allSettled + min 1.4 s, max 6.0 s
}

// ---- worlds -----------------------------------------------------------
export interface BuildCtx { registry: LoadRegistry; story: StoryValues; data: IntroData; tier: Tier; mode: Mode; seed: number }
export interface World {
  readonly id: WorldId;
  readonly scene: THREE.Scene; readonly bgScene: THREE.Scene | null; readonly camera: THREE.PerspectiveCamera;
  readonly anchors: Map<string, THREE.Object3D>;  // printerSlot, pad, audHead, callerHead, c31top, phone, spikeTop, …
  /**
   * Every prop and figure the world built, keyed by its ROOT NAME: `printer`, `tape`,
   * `blocks`, `desk`, `gate`, `stamp`, `board`, `plumb`, `candles`, `finishTapes`, `spike`,
   * `horizon`, `oldRoads`, `crowd`, `coins`, `caller`, `auditor`. Same spellings as
   * `/dev/stage?only=`.
   *
   * BUILD-PLAN §4's `World` omits this member, but §5's kitA, kitB and domC acceptance
   * commands all read `__rcpt.stage.worlds[0].parts.<name>` — `parts.blocks.uPrintFront`,
   * `parts.printer.profileAt(-12.2)`, `parts.spike.flick(…)` — and §4's own
   * `buildWorldTimeline(world, ladder, parts)` takes the same bag as its third argument.
   * Three P0 owners cannot run their accept without it, so it is declared here, typed
   * exactly as §4 types that argument. See ERRATA.
   *
   * `unknown`, not a union of prop types: a value's real type is the return type of the
   * factory that built it, and that factory belongs to a kit owner, not to the contract.
   * Narrow at the use site — `world.parts.spike as SpikeProp` — so adding a prop never
   * reopens this file.
   */
  readonly parts: Readonly<Record<string, unknown>>;
  build(ctx: BuildCtx): Promise<void>;
  setTime(T: number): void;                       // pure in T: camera, light, props, figures. Continuous across feed cuts
  update(dt: number, norm: number, pointer: BusMap['pointer']): boolean; // wall-clock only; returns true if anything moved
  render(r: THREE.WebGLRenderer): void;           // bg pass, clear depth, main pass
  /** `w × h` is the canvas, CSS px; `frameH` (default `h`) the height the frame is composed in (viewport.ts). */
  resize(w: number, h: number, dpr: number, mode: Mode, frameH?: number): void;
  setTier(t: Tier): void;
  setData(d: IntroData): void;                    // live digits, slot imprint text
  start(): void; stop(): void; dispose(): void;
}
// Anchor keys are `${prop}.${anchor}`. DESIGN short names are aliases registered by RoadWorld:
// printerSlot=printer.slot, pad=desk.pad, audHead=auditor.head, callerHead=caller.head,
// c31top=candles.c31top, phone=auditor.handR.phone, spikeTop=spike.slipTop.
//
// `spikeTop` is `spike.slipTop`, NOT `spike.pinTop`. BUILD-PLAN §4's alias line said pinTop and
// contradicted both DESIGN §3.6 rule 6 and §4's own `createSpike.slipTop` doc comment; DESIGN
// wins (see ERRATA). It is the live leading edge of the topmost impaled slip, re-read every
// frame, so the proof card's leader line stays attached as the stack grows.
/** The seven anchor aliases `RoadWorld` registers. Registering an eighth is a RoadWorld change. */
export const ANCHOR_ALIASES = {
  printerSlot: 'printer.slot',
  pad: 'desk.pad',
  audHead: 'auditor.head',
  callerHead: 'caller.head',
  c31top: 'candles.c31top',
  phone: 'auditor.handR.phone',
  spikeTop: 'spike.slipTop',
} as const;
export type AnchorAlias = keyof typeof ANCHOR_ALIASES;

// ---- materials (materials/InkPaperMaterial.ts, EdgeLines.ts, Silhouette.ts) ----
// `export const WORLD_INK: Vec3` — #3E2F8F linear: [0.0482, 0.0284, 0.2747].
// Exported by materials/InkPaperMaterial.ts, owner `mat`.
export interface InkPaperParams {
  lit: THREE.ColorRepresentation;
  shade?: THREE.ColorRepresentation;          // explicit shade bypasses the shade law entirely
  bite?: number;                              // uBite 0..1, DESIGN §1.7 table; default 0.60
  terminator?: number;                        // 0.105
  terminatorWidth?: number;                   // 0.020  → smoothstep(0.105, 0.125)
  grain?: number;                             // 0.44 printer/candles, 0.5 paper, 1.0 figures, 0.6 dolls — GRAIN.clean ships at 0.44, not §1.7's .25: §1.8 tables σ_L* ≈ 1 and carries the acceptance, .25 was read as a σ target in §1.7's list of σ targets, and 0.25 × 1.0/0.5711 = 0.4378
  stipple?: boolean;                          // forced off on low/mobile
  receiveShadow?: boolean;                    // default true; figures false
  decal?: { map: THREE.Texture; printFront: { value: number }; s0: number; s1: number }; // PRINT_DECAL
  outcome?: { standIn: THREE.ColorRepresentation; uOutcomeInk: { value: number } };      // OUTCOME_INK
  glow?: boolean;                             // tape.glow: emissive-flat on backlit sheet faces
  instanced?: boolean; skinned?: boolean;
  dither?: number;                            // 1 opaque; 0.35 post-exit candles
  unlit?: boolean;                            // horizon, sky-facing flats
}
/** `createInkPaperMaterial` — materials/InkPaperMaterial.ts. Owner `mat`. */
export type CreateInkPaperMaterial = (p: InkPaperParams) => THREE.ShaderMaterial;
/** `inkUniforms` — materials/InkPaperMaterial.ts. Owner `mat`. */
export interface InkUniforms {
  uSunDir: { value: THREE.Vector3 }; uResolution: { value: THREE.Vector2 };
  uGrainTex: { value: THREE.Texture | null }; uWorleyTex: { value: THREE.Texture | null }; uStipple: { value: number };
}
export interface EdgeLinesOpts { thresholdDeg?: number; widthPx?: number; color?: THREE.ColorRepresentation; dash?: [number, number] }
/** `edgeLinesFor` — materials/EdgeLines.ts. Owner `mat`. Merged LineSegments2, baked in root space. */
export type EdgeLinesFor = (objects: THREE.Object3D[], o?: EdgeLinesOpts) => THREE.Object3D;
/** `silhouetteFor` — materials/Silhouette.ts. Owner `mat`. Inverted hull, BackSide, renderOrder -1. */
export type SilhouetteFor = (mesh: THREE.Mesh | THREE.SkinnedMesh, widthPx?: number) => THREE.Mesh;
/** `setLineResolution` — materials/EdgeLines.ts. Owner `mat`. */
export type SetLineResolution = (w: number, h: number, dpr: number) => void;

// ---- prop kit (src/stage/kit/*) -----------------------------------------
export interface Prop<A extends string = string> {
  readonly root: THREE.Object3D;               // world-placed per DESIGN §1.3
  readonly anchors: Record<A, THREE.Object3D>; // empty Object3Ds named `${prop}.${anchor}`
  readonly outlines: THREE.Object3D | null;
  dispose(): void;
}
export interface Mats { make(p: InkPaperParams): THREE.ShaderMaterial }    // cached by params key

export type PrinterProp = Prop<'slot'|'top'|'back'|'baseL'|'baseR'|'feed'|'led'|'badge'|'rollEnd'|'hangFace'>;
/** `createPrinter` — kit/printer.ts. Owner `kitA`. */
export type CreatePrinter = (m: Mats) => PrinterProp;

export type TapeProp = Prop<'mid'|'end'|'endR'|'tear'> & {
  pathAt(s: number): { pos: THREE.Vector3; normal: THREE.Vector3; tangent: THREE.Vector3 };
  uPrintFront: { value: number };
};
/** `createTape` — kit/tape.ts. Owner `kitA`. */
export type CreateTape = (m: Mats) => TapeProp;

export type RevealBlock = 'imprint' | 'entry' | 'ticks' | 'result';
export type PrintBlocksProp = Prop<'b1'|'b2'|'note'|'barcode'|'imprint'|'entry'|'ticks'|'result'> & {
  setData(d: IntroData): void;
  /** The stamp's own Worley threshold, 1 -> 0 over T 18.9..19.4 (DESIGN 1.4). */
  setImprint(k: number): void;
  /**
   * The five blocks past the 24.5 m uPrintFront clamp are not printed by the printer and
   * each carries its own uReveal in [0, 1] (DESIGN 1.4). `i` selects the tick for 'ticks'
   * and is ignored for the other three. No block past z 24.5 is gated on uPrintFront, and
   * the 24.5 m clamp is never raised to reach them.
   */
  setReveal(block: RevealBlock, k: number, i?: number): void;
};
/** `createPrintBlocks` — kit/printBlocks.ts. Owner `kitA`. */
export type CreatePrintBlocks = (m: Mats, tape: TapeProp, s: StoryValues, d: IntroData) => PrintBlocksProp;

export type DeskSetProp = Prop<'desk'|'deskFL'|'deskFR'|'pad'|'phone'|'mug'|'chair'> & {
  pad: {
    reveal(line: 0|1|2, u: number): void; setLens(uv: [number, number] | null, r: number): void;
    /** Where line `line`'s ink ends, metres from the pad's left edge (pen `u`). scene10, F9. */
    inkEnd(line: 0|1|2): number;
  };
};
/** `createDeskSet` — kit/desk.ts. Owner `kitA`. */
export type CreateDeskSet = (m: Mats) => DeskSetProp;

export type GateProp = Prop<'beamL'|'beamR'|'legFootR'|'counter'> & {
  setRaise(k: number): void; setCounter(slot: number, k: number): void;
};
/** `createGate` — kit/gate.ts. Owner `kitB`. */
export type CreateGate = (m: Mats) => GateProp;

export type StampProp = Prop<'mid'|'rest'|'contact'> & { setDrop(k: number): void; setSquash(s: number): void };
/** `createStamp` — kit/stamp.ts. Owner `kitB`. */
export type CreateStamp = (m: Mats) => StampProp;

export type BoardProp = Prop<'center'|'L'|'R'|'plumbTop'> & {
  setRaise(k: number): void; setText(mark: string, slot: string): void; setLock(k: number): void;
};
/** `createBoard` — kit/board.ts. Owner `kitB`. */
export type CreateBoard = (m: Mats) => BoardProp;

export type PlumbProp = Prop<'top'|'bob'> & { setDrop(k: number, swingDeg: number): void };
/** `createPlumb` — kit/plumb.ts. Owner `kitB`. */
export type CreatePlumb = (m: Mats) => PlumbProp;

export type CandlesProp = Prop<'c0'|'c20'|'c31top'|'c39'> & { setPopped(T: number): void; setOutcomeInk(k: number): void };
/** `createCandles` — kit/candles.ts. Owner `kitB`. */
export type CreateCandles = (m: Mats, s: StoryValues) => CandlesProp;

export type FinishTapesProp = Prop<'tpStart'|'tpEnd'|'slStart'> & { setRaise(k: number): void; setSnap(k: number): void };
/** `createFinishTapes` — kit/finishTapes.ts. Owner `kitB`. */
export type CreateFinishTapes = (m: Mats) => FinishTapesProp;

export type SpikeProp = Prop<'base'|'pinTop'|'slip0'|'slip24'|'slipTop'> & {
  flick(ray: THREE.Ray, impulse?: number): boolean;   // impulse default 4.5, about the pin axis
  step(dt: number): boolean;                          // springs: pos k 14/c 2.2, rot k 22/c 2.6; returns true while moving
  setSprings(on: boolean): void;                      // off under reduced motion; no idle bob
  /**
   * The live world point of the leading edge of the TOPMOST slip, re-read every frame and
   * moving with that slip's springs. `RoadWorld` registers the anchor name `spikeTop` as an
   * alias of this object (DESIGN 3.6 rule 6, 4.11); (0, 10.95, 92.0) at rest with 25 slips
   * is the static fallback, not the value.
   */
  readonly slipTop: THREE.Object3D;
};
/** `createSpike` — kit/spike.ts. Owner `kitB`. */
export type CreateSpike = (m: Mats, names: string[], seed: number) => SpikeProp;

export type HorizonProp = Prop<'sunDisc'> & { setTime(T: number): void };   // bgScene only
/** `createHorizon` — kit/horizon.ts. Owner `kitC`. */
export type CreateHorizon = (m: Mats, ridge: number[] | null, seed: number) => HorizonProp;

export type OldRoadsProp = Prop<never>;                                       // P1
/** `createOldRoads` — kit/oldRoads.ts. Owner `kitC`. */
export type CreateOldRoads = (m: Mats, seed: number) => OldRoadsProp;

export type CrowdProp = Prop<never> & { setStanding(n: number): void };       // P1
/** `createCrowd` — kit/crowd.ts. Owner `kitC`. */
export type CreateCrowd = (m: Mats, seed: number) => CrowdProp;

export type CoinsProp = Prop<never> & { setRoll(k: number): void };           // P1
/** `createCoins` — kit/coins.ts. Owner `kitC`. */
export type CreateCoins = (m: Mats) => CoinsProp;

// ---- figures (src/stage/figure/*) ---------------------------------------
export type BoneName = 'root'|'pelvis'|'spine'|'chest'|'neck'|'head'|'clavL'|'clavR'|'upperArmL'|'upperArmR'|'forearmL'|'forearmR'|'handL'|'handR'|'thighL'|'thighR'|'shinL'|'shinR'|'footL'|'footR';
export type SocketName = 'head.top'|'head.eyes'|'head.ear.R'|'handR.pen'|'handR.phone'|'handL.mug'|'chest.pocket';
export type Euler3 = Vec3;                      // degrees, XYZ, relative to rest
export interface FigureSpec {
  id: 'caller' | 'auditor'; boneScale: Partial<Record<BoneName, number>>; seated: boolean;
  build: 'paper' | 'clay'; headHeight: number;  // 0.240 caller, 0.2514 auditor
  rings: Partial<Record<BoneName, readonly [number, number, number]>>;  // r at 0/50/100 % of the segment
  /**
   * NINE slots, not seven: a seven-slot palette cannot carry the Caller's cuffs or the
   * Auditor's waistcoat-over-shirt (DESIGN 2.1). `top2` is the second torso layer and
   * equals `top` when the figure has only one; `cuff` is the stub-coloured cuff/collar;
   * `visor` is unused on the Caller. Each slot takes the uBite of its 1.7 row.
   */
  palette: Record<'hair'|'skin'|'top'|'top2'|'bottom'|'cuff'|'shoes'|'accent'|'visor', string>;
}
export interface Pose { rootPos: Vec3; rootYaw: number; bones: Partial<Record<BoneName, Euler3>> }
export interface IKTrack { chain: 'armR' | 'armL'; pole: Vec3; target(T: number): THREE.Vector3 } // world space
export interface Move {
  id: string; t0: number; t1: number;          // path seconds
  bones?: Partial<Record<BoneName, { from: Euler3; to: Euler3 }>>;
  rootYaw?: { from: number; to: number };
  ik?: IKTrack;
  overshoot?: { bone: BoneName; deg: number }; // elbow follow-through, settles in 0.4 s
}
export interface Figure {
  readonly spec: FigureSpec; readonly root: THREE.Object3D;
  readonly bones: Record<BoneName, THREE.Object3D>; readonly sockets: Record<SocketName, THREE.Object3D>;
  setRest(p: Pose): void;
  schedule(moves: Move[]): void;               // throws if two moves overlap on one bone
  setTime(T: number): void;                    // pure: rest ∘ active moves (smoothstep)
  update(dtWall: number): boolean;             // head drift 0.3–1.0°/s, ±2°, only when no move within ±0.5 s
  setDrift(on: boolean): void;
  setLod(level: 0 | 1 | 2): void;              // L1 drops score lines + hull; L2 swaps to the doll cut-out
  attach(obj: THREE.Object3D, socket: SocketName, fromT?: number): void;
  activeAt(T: number): string[];               // move ids (for tests and the dev panel)
  dispose(): void;
}
/** `createFigure` — figure/buildPaper.ts. Owner `fig`. cast.ts provides CALLER, AUDITOR specs. */
export type CreateFigure = (spec: FigureSpec, m: Mats) => Figure;
export type DollProp = Prop<'hinge'>;
/** `createDoll` — figure/dolls.ts. Owner `fig`. Extruded cut-out, 120 tris. */
export type CreateDoll = (which: 'A' | 'B', m: Mats) => DollProp;
/** `travelTime` — figure/moves.ts. Owner `fig`. 0.3 + 0.13·cm. */
export type TravelTime = (cm: number) => number;
/** `solveTwoBone` — figure/ik.ts. Owner `fig`. */
export type SolveTwoBone = (
  shoulder: THREE.Vector3, l1: number, l2: number, target: THREE.Vector3, pole: THREE.Vector3,
) => { upper: THREE.Quaternion; fore: THREE.Quaternion };
export interface PadLine {
  text: string; cm: number; v: number;                                       // v = metres from pad top
  /**
   * REPIN Critic F9 (scene10): the nib's CONTACT length in cm, read live (the desk's measured ink
   * on line 1, from the pen's margin to the last glyph). `cm` keeps the stroke's TIME either way.
   */
  ink?: () => number;
}
/** `penTrack` — figure/pen.ts. Owner `fig`. */
export type PenTrack = (
  lines: PadLine[], t0: number, padToWorld: THREE.Matrix4,
) => IKTrack & { progress(T: number): { line: number; u: number; down: boolean } };

// ---- camera + timeline (camera/*, timeline/*) ---------------------------
export interface CameraKey { id: KeyId; pos: Vec3; look: Vec3; f: number; up?: Vec3; hole: HoleName; far: number; shadowBox: [Vec3, Vec3] }
/** `KEYS: Record<KeyId, CameraKey>` — camera/keys.ts (DESIGN §3.1). Owner `core`. */
export type Keys = Record<KeyId, CameraKey>;
export type ChapterId = 'H'|'1a'|'1b'|'2a'|'2b'|'3a'|'3b'|'4c'|'4b'|'5c'|'5b'|'6'|'6h'|'7c'|'7b';
export interface Chapter { id: ChapterId; v0: number; v1: number; t0: number; t1: number; from?: KeyId; to: KeyId | null; via?: Vec3; cut?: boolean; window: WindowSpan[] }
export interface WindowSpan { from: WindowState; to: WindowState; v0: number; v1: number; ease: EaseName }
export interface Ladder { readonly chapters: readonly Chapter[]; readonly totalV: number; at(V: number): LadderState; vOf(id: ChapterId, p?: number): number; tOfV(V: number): number }
/** `createLadder` — timeline/ladder.ts. Owner `core`. totalV 17.0 desktop / 15.65 mobile / 4.6 reduced. */
export type CreateLadder = (mode: Mode) => Ladder;
export interface CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  setTime(T: number, mode: Mode): void;        // log-distance interpolation on railLong, lens lerped in log space
  setKey(id: KeyId): void;                     // the instantaneous change a feed cut fires
  /**
   * Scrubbed key-to-key move. Position is DESIGN §3.2's formula: `target(t) + dir(t) ·
   * exp(lerp(ln d0, ln d1, railLong(t)))`, with the log-distance and `f` the ONLY quantities
   * eased on `railLong`.
   *
   * ORIENTATION IS ONE QUATERNION SLERP of the two end poses — it is NOT a look-at basis
   * rebuilt per frame from a lerped target plus a separately slerped `up`, and the crane's
   * `Chapter.via` does NOT enter it. Both of those were measured and rejected before C0
   * (`CRANE_VIA_NOTE` in `timeline/ladder.ts`, lines 260-280, binding on `cam`): rebuilding
   * the basis puts the crane at 145.6 deg/V and taking `via` literally at 303.3 deg/V, both
   * over the 90 cap, because `cross(up, dir)` is ill-conditioned exactly where the crane's
   * view direction passes through vertical. The slerp reproduces all eight of DESIGN §3.0's
   * quaternion deltas to the last printed digit.
   *
   * `cam` imports `cameraAt`, `auditLadder`, `railLong`, `remapMove` and `poseAngleDeg` from
   * `timeline/ladder.ts` rather than re-deriving any of this (REQUESTS, `[cam]`).
   */
  setPath(from: KeyId, to: KeyId, t: number): void;
  update(norm: number, pointer: BusMap['pointer'] | null): boolean; // parallax; off during cuts, ×0.5 at K7
  shadowBoxAt(T: number): THREE.Box3;
  /** The ease a segment uses, by token name. 'railLong' for every approach and the crane, 'cut' for 4c/5c/7c, 'hold' for a static key. */
  easeOf(from: KeyId, to: KeyId): 'railLong' | 'cut' | 'hold';
  audit(): CameraAudit;
}
export interface CameraAudit {
  maxDoublingsPerV: number;       // PEAK over sliding 0.05 V windows, windows straddling a cut EXCLUDED
  maxDegPerV: number;             // world-quaternion angle / 0.05, same windows, same exclusion
  excludedWindows: number;        // 273 on both artboards: 3 cuts x (0.45 / 0.005 + 1)
}
/** `createCameraRig` — camera/rig.ts. Owner `cam`. */
export type CreateCameraRig = (ladder: Ladder) => CameraRig;
/** `buildWorldTimeline` — timeline/chapters.ts. Owner `cam`. Paused; labels = chapter ids. */
export type BuildWorldTimeline = (world: World, ladder: Ladder, parts: Record<string, unknown>) => gsap.core.Timeline;

// ---- the Director (binds DOM to the ladder; no per-frame React state) ----
export interface FrameState {
  readonly V: number; readonly T: number; readonly chapter: ChapterId; readonly p: number;
  readonly mode: Mode; readonly dt: number; readonly norm: number;
  readonly insets: Insets; readonly hole: DOMRect; readonly pointer: BusMap['pointer'];
}
export interface AnchorPoint { x: number; y: number; visible: boolean }      // CSS px, viewport space
export type Unsub = () => void;
export interface Director {
  /** Register a PAUSED timeline against a chapter; the Director calls tl.progress(q) while the chapter is live,
   *  and tl.progress(0|1) exactly once on leave. It never plays or seeks on its own. */
  track(ch: ChapterId, tl: gsap.core.Timeline, o?: { range?: [number, number] }): Unsub;
  /** Edge-triggered: on() once on chapter enter, off() once on leave. Mobile bands, wall-clock sequences. */
  toggle(ch: ChapterId, on: (s: FrameState) => void, off: (s: FrameState) => void): Unsub;
  /** Every frame at bus priority 1. Imperative DOM writes only; a React setter here throws in development. */
  onFrame(fn: (s: FrameState) => void, priority?: number): Unsub;
  /** Projected world anchor, resolved once per frame; fires only when x/y moved > 0.5 px or visible changed. */
  anchor(name: string, fn: (p: AnchorPoint) => void): Unsub;
  /** Chapter change only. THE ONLY DIRECTOR CALL ALLOWED TO DRIVE REACT STATE. */
  onChapter(fn: (ch: ChapterId, prev: ChapterId | null) => void): Unsub;
  readonly state: FrameState;
}
/** `getDirector` — src/intro/director.ts, owner `road`; idempotent, StrictMode-safe. */
export type GetDirector = () => Director;

// ---- DOM (src/intro/*, src/design/*) -------------------------------------
export type WindowState = 'closed'|'slot'|'hero'|'nav'|'textL'|'textR'|'full'|'covered'|'mobile'|'mobileHero';
export interface Insets { top: number; right: number; bottom: number; left: number }   // CSS px
export interface PaperWindowApi {
  set(s: WindowState): void;
  tweenTo(s: WindowState, o?: { dur?: number; ease?: EaseName }): gsap.core.Timeline;
  scrub(a: WindowState, b: WindowState, p: number): void;
  cut(to: WindowState, onClosed: () => void): gsap.core.Timeline;   // feed cut: fires onClosed when hole height < 2 px
  blink(onClosed: () => void): gsap.core.Timeline;                  // shutter, 0.35 s total
  insets(): Insets; hole(): DOMRect; onChange(fn: (i: Insets) => void): () => void;
}

// ---- debug (src/stage/debug.ts) ------------------------------------------
export type PatchName = 'heroHole'|'roadBand'|'printerFace'|'tapeFace'|'candleBand'|'audFigure'|'callerFigure';
export interface Patch { mean: [number, number, number]; sigmaY: number; inkPct: number; paperPct: number; midPct: number }  // midPct === 100 - inkPct - paperPct, the 45 <= L* <= 78 band, cap 25 % (DESIGN 1.8)
export interface Probe {
  V: number; T: number; chapter: ChapterId; key: KeyId; window: WindowState;
  anchors: Record<string, AnchorPoint | null>;
  info: { canvases: number; triangles: number; calls: number; bgCalls: number; programs: number; textures: number; textureMB: number };
}
export interface LeakReport { triggers: number; lenis: number; canvases: number; tickers: number }
export interface FpsReport { median: number; p5: number; renderedPerSecond: number; skippedPct: number }
/**
 * window.__rcpt = { stage, ladder, director, rig, info(), fps(n), project(name), patch(name), probe(),
 *                   setKey(id), still(id), commits(), canvasFont(fam, wght, px, style?), leak() }
 * commits() -> the React Profiler's cumulative commit count (DESIGN 3.6's accept)
 * window.__rcptLeak = () => ({ triggers, lenis, canvases, tickers })
 * fps(n) → { median, p5, renderedPerSecond, skippedPct }   — only meaningful under --headed
 */
export interface RcptDebug {
  stage: Stage | null;
  ladder: Ladder | null;
  director: Director | null;
  rig: CameraRig | null;
  info(): Probe['info'];
  fps(n: number): Promise<FpsReport>;
  project(name: string): AnchorPoint | null;
  patch(name: PatchName): Patch | null;
  probe(): Probe;
  setKey(id: KeyId): void;
  still(id: KeyId): void;
  commits(): number;
  canvasFont(fam: string, wght: number, px: number, style?: string): string;
  leak(): LeakReport;
}
