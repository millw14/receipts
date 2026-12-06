/**
 * src/stage/stub/kit.ts — a compiling no-op for every prop factory in BUILD-PLAN §4.
 * Owner `core`. Every box and anchor position is DESIGN §1.3's.
 *
 * STATE AT THE C1b-a MERGE (integrator, BUILD-PLAN §1 rule 11 — "the integrator deletes a stub
 * in the same merge that lands its real module, so no module is ever shadowed"):
 *
 *   - THE FOUR DERIVED PLACEMENTS BELOW ARE NO LONGER DEFINED HERE. `candleY`/`candleZ`,
 *     `slipY`/`SLIP_TOP_REST` and `PRINT_FRONT_START`/`PRINT_FRONT_CLAMP` now RE-EXPORT
 *     `kitB`'s and `kitA`'s real modules, so `stub.test.ts`'s "stub derived placements" block
 *     grades the shipped constants instead of a second copy of them. Verified identical before
 *     the swap: 6.0 / 24.5, candleY(8) 14.2, candleY(-4) 3.4, candleZ(31) 68.1, slipY(0) 0.45,
 *     slipY(24) 10.53, SLIP_TOP_REST [0, 10.95, 92]. **`SLIP_TOP_REST` HAS SINCE MOVED**, and
 *     the re-export is why nothing here had to change with it: DESIGN §4.11 was amended on
 *     2026-12-03 and `kit/spike.ts` now derives it as (0.760519, 10.695197, 92.185529), the
 *     middle of slip 24's leading top edge. The old triple sat on the pin's yaw axis and so
 *     could not swing. This file's `createSpike` reads the shipped constant for its `slipTop`
 *     anchor, so the stub followed the amendment with no change to the factory.
 *
 *   - THE ELEVEN PROP FACTORIES BELOW ARE NO LONGER REACHABLE THROUGH `@/stage/stub`.
 *     `stub/index.ts` forwards all eleven to `kitA`'s and `kitB`'s real modules, so no importer
 *     can be handed a placeholder box. They survive here for ONE caller — `stub/world.ts`'s
 *     `createStubRoadWorld`, which `road` replaces in Wave 2 — and they are NOT dead code until
 *     then. They could not be swapped for the real props: `desk`, `gate`, `stamp`, `printBlocks`
 *     and `spike` all call `document.createElement('canvas')` at construction, and `vitest.config.ts`
 *     runs `environment: "node"`, so `stub.test.ts`'s four `createStubRoadWorld()` tests would
 *     throw. Filed as a `[to-core]`/`[to-road]` REQUESTS line; `?world=road` still measures
 *     placeholder geometry and no kit accept may be run against it.
 *
 *   - `createHorizon`, `createOldRoads`, `createCrowd` and `createCoins` are STILL REAL STUBS:
 *     `kitC` has not landed, and `@/stage/stub` is still their only source.
 */
import * as THREE from 'three';
import { anchorPct, CANDLE_COUNT } from '../story';
import type {
  BoardProp, CandlesProp, CoinsProp, CreateBoard, CreateCandles, CreateCoins, CreateCrowd,
  CreateDeskSet, CreateFinishTapes, CreateGate, CreateHorizon, CreateOldRoads, CreatePlumb,
  CreatePrinter, CreatePrintBlocks, CreateSpike, CreateStamp, CreateTape, CrowdProp,
  DeskSetProp, FinishTapesProp, GateProp, HorizonProp, OldRoadsProp, PlumbProp, PrintBlocksProp,
  SpikeProp, StampProp, TapeProp,
} from '../types';
import { stubProp, stubPropNoAnchors, type Box } from './prop';
// The four derived placements, taken from the SHIPPED modules rather than re-declared here.
import { candleY, candleZ } from '../kit/candles';
import { SLIP_TOP_REST, slipY } from '../kit/spike';
import { PRINT_FRONT_CLAMP, PRINT_FRONT_START } from '../kit/tape';

/**
 * DESIGN §1.4: `uPrintFront` is held at 6.0 m through the hero and CLAMPED at 24.5 m.
 * REPOINTED at C1b-a to `kitA`'s real `kit/tape.ts` (rule 11).
 */
export { PRINT_FRONT_CLAMP, PRINT_FRONT_START };

/**
 * DESIGN §1.3: candle price height `y = 7.0 + 0.9 × (% from entry)` (+8 % is 14.2, −4 % is 3.4)
 * and the 40 candle stations `z_i = 34 + 1.1·i` (candle 31 at z 68.1).
 * REPOINTED at C1b-a to `kitB`'s real `kit/candles.ts` (rule 11).
 */
export { candleY, candleZ };

// ---- printer: body 14.5 W x 19.0 D, front top edge y 9.0, bulge apex y 13.85 at z -12.2 ----
export const createPrinter: CreatePrinter = (m) =>
  stubProp<'slot' | 'top' | 'back' | 'baseL' | 'baseR' | 'feed' | 'led' | 'badge' | 'rollEnd' | 'hangFace'>(
    'printer',
    [[-7.25, 0, -19], [7.25, 13.85, 0]],
    {
      slot: [0, 9.0, -0.6],          // 8.6 x 0.4, 36 tear-bar teeth
      top: [0, 13.85, -12.2],        // the roll-bulge apex, r 17.8 arc centred (0, -3.91, -12.2)
      back: [0, 12.5, -19],
      baseL: [-6.65, 0.15, -0.6],    // feet 1.2 x 0.3 x 1.2, inset 0.6
      baseR: [6.65, 0.15, -0.6],
      feed: [5.2, 2.6, 0.05],        // r 0.55
      led: [5.2, 4.0, 0.05],         // r 0.18
      badge: [-7.25, 6.0, -9.5],     // RCPT1, LEFT panel, #3B3266
      rollEnd: [-7.25, 9.5, -12.2],  // spiral, outer r 3.6, inner r 1.1, 11 turns
      hangFace: [0, 6.0, 0.9],       // the hanging tape face, y 3..9 at z 0.9
    },
    m,
    0xd8d2c8,
  );

// ---- tape: 8.0 wide, out of the slot to y 10, curls, hangs at z 0.9, flat y 0.02 z 2.1..84 ----
export const createTape: CreateTape = (m) => {
  const base = stubProp<'mid' | 'end' | 'endR' | 'tear'>(
    'tape',
    [[-4, 0, -0.6], [4, 10, 84]],
    {
      mid: [0, 0.02, 43],
      end: [0, 0.02, 84],
      endR: [4.0, 0.02, 84],
      tear: [0, 0.02, 84],           // serrated, 16 teeth, depth 0.35
    },
    m,
    0xf3f0e8,
    [
      [[-4, 3.0, 0.88], [4, 10.0, 0.92]],    // the hanging face at z 0.9, y 3..10
      [[-4, 0.01, 2.1], [4, 0.03, 84]],      // the flat run on the ground, 0.02 thick
    ],
  );
  const uPrintFront = { value: PRINT_FRONT_START };
  const prop: TapeProp = {
    ...base,
    uPrintFront,
    pathAt(s: number) {
      // Stub: the flat run only. The real path is the slot -> lip curl (r 0.9) -> hang ->
      // ground curl (r 1.2) -> flat, owner kitA.
      const z = Math.min(Math.max(s, 2.1), 84);
      return {
        pos: new THREE.Vector3(0, 0.02, z),
        normal: new THREE.Vector3(0, 1, 0),
        tangent: new THREE.Vector3(0, 0, 1),
      };
    },
  };
  return prop;
};

// ---- print blocks: DESIGN §1.4's table of tape positions ----
export const createPrintBlocks: CreatePrintBlocks = (m, _tape, _s, _d) => {
  void _tape; void _s; void _d;
  const base = stubProp<'b1' | 'b2' | 'note' | 'barcode' | 'imprint' | 'entry' | 'ticks' | 'result'>(
    'blocks',
    [[-4, 0, 3], [4, 0.1, 84]],
    {
      b1: [0, 0.03, 5.5],        // z 4..7
      b2: [0, 0.03, 12],         // z 7..17
      note: [0, 0.03, 18],       // z 17..19
      barcode: [0, 0.03, 23],    // z 21.5..24.5 — the last block the print front reaches
      imprint: [0, 0.03, 26],    // z 25..27, made by the stamp
      entry: [0, 0.03, 28.8],    // z 28.2..29.4
      ticks: [-3.6, 0.03, 60],   // x -3.6, beside every 5th candle
      result: [0, 0.03, 80.5],   // z 78..83
    },
    m,
    0xf3f0e8,
  );
  // The stub records nothing: a stub that remembered a reveal but never drew it would read as
  // working. kitA's printBlocks.ts holds the real uReveal uniforms.
  const prop: PrintBlocksProp = { ...base, setData() {}, setImprint() {}, setReveal() {} };
  return prop;
};

// ---- desk set: top 1.30 x 0.65 x 0.04 at y 0.75, centre (-8.40, 0, 9.00) ----
export const createDeskSet: CreateDeskSet = (m) => {
  const base = stubProp<'desk' | 'deskFL' | 'deskFR' | 'pad' | 'phone' | 'mug' | 'chair'>(
    'desk',
    [[-9.10, 0, 8.00], [-7.70, 0.95, 9.40]],
    {
      desk: [-8.40, 0.75, 9.00],
      deskFL: [-9.02, 0, 8.70],
      deskFR: [-7.78, 0, 8.70],
      pad: [-8.50, 0.755, 8.95],   // 0.21 x 0.30 x 0.008, yaw -6
      phone: [-8.05, 0.76, 9.00],  // 0.072 x 0.150 x 0.008, yaw 8
      mug: [-7.95, 0.75, 9.15],    // r 0.045 x 0.095
      chair: [-8.40, 0.46, 8.32],
    },
    m,
    0xcbc5d2,
  );
  const prop: DeskSetProp = {
    ...base,
    pad: { reveal() {}, setLens() {}, inkEnd: () => NaN },
  };
  return prop;
};

// ---- gate: legs 0.7 x 15.0 x 0.7 at x +-6.9 z 26; beam 14.8 x 0.9 x 0.9 at y 15.0..15.9 ----
export const createGate: CreateGate = (m) => {
  const base = stubProp<'beamL' | 'beamR' | 'legFootR' | 'counter'>(
    'gate',
    [[-7.40, 0, 25.50], [7.40, 15.90, 26.50]],
    {
      beamL: [-6.9, 15.45, 26],
      beamR: [6.9, 15.45, 26],
      legFootR: [6.9, 0, 26],
      counter: [-6.9, 6.7, 26],   // P1 split-flap, 2.4 x 1.4 at y 6.0..7.4
    },
    m,
    0xbdb5ae,
    [
      [[-7.25, 0, 25.65], [-6.55, 15.0, 26.35]],    // leg L, 0.7 x 15.0 x 0.7 at x -6.9
      [[6.55, 0, 25.65], [7.25, 15.0, 26.35]],      // leg R
      [[-7.40, 15.0, 25.55], [7.40, 15.9, 26.45]],  // beam, 14.8 x 0.9 x 0.9
      [[-8.10, 6.0, 25.9], [-5.70, 7.4, 26.1]],     // P1 counter, 2.4 x 1.4
    ],
  );
  const prop: GateProp = { ...base, setRaise() {}, setCounter() {} };
  return prop;
};

// ---- stamp: body 5.4 x 3.0 x 1.8, die 5.0 x 0.35 x 1.6; rest y 5.5, contact y 0.06 ----
export const createStamp: CreateStamp = (m) => {
  const base = stubProp<'mid' | 'rest' | 'contact'>(
    'stamp',
    [[-2.70, 0, 25.10], [2.70, 16.00, 26.90]],
    { mid: [0, 7.0, 26], rest: [0, 5.5, 26], contact: [0, 0.06, 26] },
    m,
    0xbdb5ae,
    [
      [[-2.70, 5.85, 25.10], [2.70, 8.85, 26.90]],   // body 5.4 x 3.0 x 1.8, above the die
      [[-2.50, 5.50, 25.20], [2.50, 5.85, 26.80]],   // die 5.0 x 0.35 x 1.6, bottom at rest y 5.5
    ],
  );
  const prop: StampProp = { ...base, setDrop() {}, setSquash() {} };
  return prop;
};

// ---- board: 9.0 x 2.2 x 0.3 on posts at x +-4.6; centre (0, 5.2, 28.8) ----
export const createBoard: CreateBoard = (m) => {
  const base = stubProp<'center' | 'L' | 'R' | 'plumbTop'>(
    'board',
    [[-4.75, 0, 28.65], [4.75, 6.30, 28.95]],
    { center: [0, 5.2, 28.8], L: [-4.5, 5.2, 28.8], R: [4.5, 5.2, 28.8], plumbTop: [2.4, 4.1, 28.8] },
    m,
    0xbdb5ae,
    [
      [[-4.50, 4.10, 28.65], [4.50, 6.30, 28.95]],   // board 9.0 x 2.2 x 0.3, centre y 5.2
      [[-4.75, 0, 28.65], [-4.45, 4.10, 28.95]],     // post L, 0.3 x 4.1 x 0.3 at x -4.6
      [[4.45, 0, 28.65], [4.75, 4.10, 28.95]],       // post R
    ],
  );
  const prop: BoardProp = { ...base, setRaise() {}, setText() {}, setLock() {} };
  return prop;
};

// ---- plumb: from (2.4, 4.1, 28.8) to the bob tip at y 0.03; bob cone r 0.25 x 0.6 ----
export const createPlumb: CreatePlumb = (m) => {
  const base = stubProp<'top' | 'bob'>(
    'plumb',
    [[2.15, 0, 28.55], [2.65, 4.10, 29.05]],
    { top: [2.4, 4.1, 28.8], bob: [2.4, 0.33, 28.8] },
    m,
  );
  const prop: PlumbProp = { ...base, setDrop() {} };
  return prop;
};

// ---- candles: 40 instanced, body 1.0 x h x 1.0, z_i = 34 + 1.1i ----
export const createCandles: CreateCandles = (m, s) => {
  // 40 bodies, 1.0 x h x 1.0, each at its own z. The real heights come from the STORY, so the
  // stub uses `s.candles` when it has them and §4.8's anchor curve when it does not — never
  // one solid 44 m wall down the road, which is what an AABB blockout would be here.
  const parts: Box[] = [];
  for (let i = 0; i < CANDLE_COUNT; i += 1) {
    const c = s.candles[i];
    const pct = c ? ((Math.max(c.o, c.c) - s.entry) / s.entry) * 100 : anchorPct(i);
    const lowPct = c ? ((Math.min(c.o, c.c) - s.entry) / s.entry) * 100 : Math.min(anchorPct(i), 0);
    const z = candleZ(i);
    parts.push([[-0.5, Math.min(candleY(lowPct), candleY(pct)), z - 0.5], [0.5, Math.max(candleY(pct), candleY(lowPct) + 0.1), z + 0.5]]);
  }
  const base = stubProp<'c0' | 'c20' | 'c31top' | 'c39'>(
    'candles',
    [[-0.50, 0, 33.50], [0.50, candleY(8.04), 77.40]],
    {
      c0: [0, candleY(0), candleZ(0)],
      c20: [0, candleY(anchorPct(20)), candleZ(20)],
      c31top: [0, candleY(8.04), candleZ(31)],   // the forced +8.04 % high, z 68.1
      c39: [0, candleY(anchorPct(39)), candleZ(39)],
    },
    m,
    0x2f7f57,
    parts,
  );
  const prop: CandlesProp = { ...base, setPopped() {}, setOutcomeInk() {} };
  return prop;
};

// ---- finish tapes: target ribbon y 14.2, stop y 3.4; poles ONLY at z 33.5 and 80.0, x +-4.4 ----
export const createFinishTapes: CreateFinishTapes = (m) => {
  const base = stubProp<'tpStart' | 'tpEnd' | 'slStart'>(
    'finishTapes',
    [[-4.50, 0, 33.40], [4.50, 14.32, 80.10]],
    { tpStart: [0, 14.2, 33.5], tpEnd: [0, 14.2, 80.0], slStart: [0, 3.4, 33.5] },
    m,
    0xbdb5ae,
    [
      [[-4.40, 14.14, 33.5], [4.40, 14.26, 80.0]],   // target ribbon at y 14.2, 0.12 tall
      [[-4.40, 3.34, 33.5], [4.40, 3.46, 80.0]],     // stop ribbon at y 3.4
      [[-4.52, 0, 33.38], [-4.28, 14.26, 33.62]],    // poles ONLY at z 33.5 and 80.0, x +-4.4
      [[4.28, 0, 33.38], [4.52, 14.26, 33.62]],
      [[-4.52, 0, 79.88], [-4.28, 14.26, 80.12]],
      [[4.28, 0, 79.88], [4.52, 14.26, 80.12]],
    ],
  );
  const prop: FinishTapesProp = { ...base, setRaise() {}, setSnap() {} };
  return prop;
};

// ---- spike: base disc r 1.20 x 0.30 at (0, 0, 92.0); pin r 0.15 x 15.0; 25 slips ----
/**
 * DESIGN §1.3: slip `i` sits at `y = 0.45 + 0.42·i`, so y 0.45 (slip 0) .. 10.53 (slip 24), and
 * §4.11's `slipTop` rest point is (0.760519, 10.695197, 92.185529) with 25 slips — AMENDED
 * 2026-12-03 from (0, 10.95, 92.0), which sat on the pin's yaw axis and could not swing.
 * REPOINTED at C1b-a to `kitB`'s real `kit/spike.ts` (rule 11), which is why the number here
 * is a re-export and not a second copy to keep in step.
 */
export { SLIP_TOP_REST, slipY };

export const createSpike: CreateSpike = (m, _names, _seed) => {
  void _names; void _seed;
  const base = stubProp<'base' | 'pinTop' | 'slip0' | 'slip24' | 'slipTop'>(
    'spike',
    [[-1.60, 0, 90.40], [1.60, 15.00, 93.60]],
    {
      base: [0, 0.15, 92.0],
      pinTop: [0, 15.0, 92.0],
      slip0: [0, slipY(0), 92.0],
      slip24: [0, slipY(24), 92.0],
      slipTop: [SLIP_TOP_REST[0], SLIP_TOP_REST[1], SLIP_TOP_REST[2]],
    },
    m,
    0xe6e1ec,
    [
      [[-1.20, 0, 90.80], [1.20, 0.30, 93.20]],      // base disc r 1.20 x 0.30
      [[-0.15, 0.30, 91.85], [0.15, 15.0, 92.15]],   // pin r 0.15 x 15.0
      // 25 slips, 3.00 x 1.60 x 0.02, at y = 0.45 + 0.42i. The AABB of all this is 3.2 x 15
      // x 3.2 of mostly air, 9 m in front of K0 — see the note in stubProp.
      ...Array.from({ length: 25 }, (_, i): Box => [
        [-1.50, slipY(i) - 0.01, 92.0 - 0.80],
        [1.50, slipY(i) + 0.01, 92.0 + 0.80],
      ]),
    ],
  );
  const prop: SpikeProp = {
    ...base,
    // The stub does not simulate. kitB's springs are pos k 14 / c 2.2, rot k 22 / c 2.6,
    // impulse 4.5 about the pin axis, limit +-150 deg from rest, NO idle bob.
    flick: () => false,
    step: () => false,
    setSprings() {},
    // `slipTop` is LIVE in the real prop: RoadWorld registers `spikeTop` as an alias of this
    // object and projects it fresh every frame, so the proof card's leader line stays attached
    // as the stack grows. The stub holds it at rest, which is the fallback, not the value.
    slipTop: base.anchors.slipTop,
  };
  return prop;
};

// ---- horizon: bgScene only ----
export const createHorizon: CreateHorizon = (m, _ridge, _seed) => {
  void _ridge; void _seed;
  const base = stubProp<'sunDisc'>(
    'horizon',
    [[-1800, 0, -1800], [1800, 900, 1800]],
    // Placeholder direction only; kitC owns the real sun placement from DESIGN §1.6's table.
    { sunDisc: [0, 120, -1500] },
    m,
    0xcbc5d2,
  );
  const prop: HorizonProp = { ...base, setTime() {} };
  return prop;
};

// ---- P1 props ----
export const createOldRoads: CreateOldRoads = (m, _seed) => {
  void _seed;
  // 6 flat tapes, 8 wide, 40-90 long, all at y 0.015, >= 14 m from the hero road.
  const prop: OldRoadsProp = stubPropNoAnchors('oldRoads', [[-60, 0, 20], [60, 0.03, 100]], m, 0xcbc5d2);
  return prop;
};

export const createCrowd: CreateCrowd = (m, _seed) => {
  void _seed;
  // Doll-A 1.58 m x 6, Doll-B 1.74 m x 4, at x +-5.0, z 40-80.
  const base = stubPropNoAnchors('crowd', [[-5.20, 0, 39.50], [5.20, 1.74, 80.50]], m, 0x6f6a9e);
  const prop: CrowdProp = { ...base, setStanding() {} };
  return prop;
};

export const createCoins: CreateCoins = (m) => {
  // r 1.0 x 0.15, rolling (4.8, 1.0, 30) -> the Caller's desk.
  const base = stubPropNoAnchors('coins', [[-9.00, 0, 8.00], [5.80, 2.00, 31.00]], m, 0xe9e64a);
  const prop: CoinsProp = { ...base, setRoll() {} };
  return prop;
};
