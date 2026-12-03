/**
 * src/stage/stub/index.ts — THE STUB SET. Owner `core`.
 *
 * BUILD-PLAN §4 lists every factory the ten owners build. `types.ts` carries each one's
 * SIGNATURE TYPE; this module carries a runnable no-op for each under the REAL §4 name, so an
 * owner who needs something they do not own writes
 *
 *     import { createPrinter } from '@/stage/stub';
 *
 * builds against it, and swaps the import for `@/stage/kit/printer` when `kitA` lands. Every
 * stub has the real signature, the real anchor names and DESIGN §1.3's bounding box.
 *
 * `types.ts` could not hold these: §4 writes them as bodiless `export function` declarations,
 * which no real module can contain. `export declare function` would have compiled and then
 * thrown at runtime with nothing to point at — so they are real functions here instead.
 *
 * THE INTEGRATOR DELETES EACH STUB in the same merge that lands its real module
 * (BUILD-PLAN §1 rule 11). Nothing outside `src/stage/stub/**` and `src/app/(dev)/**` may
 * import from here in a merged branch; the dev pages are the one legitimate consumer, because
 * they have to render before Wave 1 exists.
 *
 * WHAT IS NOT STUBBED, because `core` ships the real thing in Wave 0:
 *   `storyFrom` (story.ts) · `KEYS` (camera/keys.ts) · `createLadder`, `auditLadder`,
 *   `cameraAt`, `vOfT` (timeline/ladder.ts) · `getStage` (Stage.ts) · `createBus` (bus.ts) ·
 *   `startLoop` (loop.ts) · `createLoadRegistry` (loadRegistry.ts).
 * Import those from their own modules — never from here.
 */

// ---- materials (owner `mat`) -------------------------------------------
// NOT STUBS ANY MORE. `mat`'s real modules landed in the C1a commit, so
// `src/stage/stub/materials.ts` was DELETED at merge time (BUILD-PLAN §1 rule 11) and this
// barrel forwards to the real files. Keeping the MeshLambertMaterial placeholders would have
// shadowed the shade law — DESIGN §1.7/§1.8 is the whole look, and a lambert stand-in passes
// `tsc` while rendering the wrong world for every Wave 1b kit owner.
export { WORLD_INK, createInkPaperMaterial, inkUniforms } from '../materials/InkPaperMaterial';
export { edgeLinesFor, setLineResolution } from '../materials/EdgeLines';
export { silhouetteFor } from '../materials/Silhouette';

// ---- the prop kit (owners `kitA`, `kitB`, `kitC`) -----------------------
// REPOINTED AT C1b-a (BUILD-PLAN §1 rule 11): `kitA`'s four props and `kitB`'s seven landed, so
// all eleven now forward to the real modules and NO importer can be handed a placeholder box.
// The stub bodies in `./kit` are no longer reachable from here; they survive for `./world`'s
// `createStubRoadWorld` alone, which `road` replaces in Wave 2. They were not swapped in there
// because `desk`, `gate`, `stamp`, `printBlocks` and `spike` build a `document.createElement`
// canvas at construction and `vitest.config.ts` is `environment: "node"` — `stub.test.ts` would
// throw. So `/dev/stage?world=road` STILL RENDERS PLACEHOLDER GEOMETRY: filed to REQUESTS, and
// a kit accept must be run on the owner's own world (`?world=kitA`, `?world=kitb`), never road.
export { createPrinter } from '../kit/printer';
export { createTape, PRINT_FRONT_CLAMP, PRINT_FRONT_START } from '../kit/tape';
export { createPrintBlocks } from '../kit/printBlocks';
export { createDeskSet } from '../kit/desk';
export { createGate } from '../kit/gate';
export { createStamp } from '../kit/stamp';
export { createBoard } from '../kit/board';
export { createPlumb } from '../kit/plumb';
export { candleY, candleZ, createCandles } from '../kit/candles';
export { createFinishTapes } from '../kit/finishTapes';
export { createSpike, SLIP_TOP_REST, slipY } from '../kit/spike';

// `kitC` has NOT landed. These four are still real stubs and `@/stage/stub` is still the only
// place to get them.
export { createCoins, createCrowd, createHorizon, createOldRoads } from './kit';

// ---- figures (owner `fig`) ---------------------------------------------
export {
  createFigure,
  createDoll,
  travelTime,
  solveTwoBone,
  penTrack,
  // cast.ts's two specs and DESIGN §2.2's two rest poses.
  CALLER,
  AUDITOR,
  CALLER_REST,
  AUDITOR_REST,
  HH,
  REST_OFFSET,
  DOLL_HEIGHT,
} from './figure';

// ---- camera + timeline (owner `cam`) ------------------------------------
// `createCameraRig().audit()` delegates to `core`'s own `auditLadder`, so the stub reports
// the REAL scale figures. A zero-returning audit would be the worst lie in this file.
export { createCameraRig, buildWorldTimeline } from './camera';

// ---- the world (owner `road`) -------------------------------------------
export {
  createStubRoadWorld,
  sunDirection,
  SUN_T0,
  SUN_COLOR,
  SUN_INTENSITY,
  SHADOW_BIAS,
  SHADOW_NORMAL_BIAS,
  GROUND_SIZE,
  IDLE_POINTER,
} from './world';

// ---- the Director (owner `road`) ----------------------------------------
// NOT A STUB ANY MORE. `road`'s real `src/intro/director.ts` landed in the same Wave 0
// contract commit as this file, so `src/stage/stub/director.ts` was DELETED at merge time
// (BUILD-PLAN §1 rule 11) and this barrel forwards to the real module. `getDirector()`
// attaches itself to `peekStage()`'s bus, so `/dev/stage?dom=director` needs no other change;
// a harness with no WebGL context calls `configureDirector({ bus })` instead. Keeping the
// stub would have shadowed the real Director for every Wave 1b DOM owner.
export { getDirector, disposeDirector } from '@/intro/director';

// ---- shared scaffolding, for a stub an owner writes themselves -----------
export { createStubMats, lambert, stubProp, stubPropNoAnchors } from './prop';
export type { Box } from './prop';

// ---- canvas text (owner `mat`, src/stage/textures/canvasText.ts) ---------
// REPOINTED AT C1a (BUILD-PLAN §1 rule 11). `src/stage/stub/textures.ts` is deleted and
// `debug.ts`'s import moved with it, which is exactly what `mat`'s own `[to-core]` REQUESTS
// line asked for: until it moved, `mat` accept (6) exercised the stub instead of the shipped
// module. `mat` verified the swap is a no-op for that check — the stub and the real
// `canvasFont` return byte-identical strings on the same page.
export {
  FONTS,
  canvasFont,
  ensureCanvasFonts,
  canvasFontsReady,
  CANVAS_FONT_TUPLES,
} from '../textures/canvasText';
export type { CanvasFamily } from '../textures/canvasText';
