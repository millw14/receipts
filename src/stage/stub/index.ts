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
export {
  WORLD_INK,
  createInkPaperMaterial,
  inkUniforms,
  edgeLinesFor,
  silhouetteFor,
  setLineResolution,
} from './materials';

// ---- the prop kit (owners `kitA`, `kitB`, `kitC`) -----------------------
export {
  createPrinter,
  createTape,
  createPrintBlocks,
  createDeskSet,
  createGate,
  createStamp,
  createBoard,
  createPlumb,
  createCandles,
  createFinishTapes,
  createSpike,
  createHorizon,
  createOldRoads,
  createCrowd,
  createCoins,
  // Derived placements a kit owner needs before their own module exists.
  candleY,
  candleZ,
  slipY,
  SLIP_TOP_REST,
  PRINT_FRONT_START,
  PRINT_FRONT_CLAMP,
} from './kit';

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
// NOT a placeholder: DESIGN §5.10 specifies `canvasFont` completely, and `debug.ts` has to
// expose `__rcpt.canvasFont` in Wave 0. The integrator repoints debug.ts's import.
export { FONTS, canvasFont, ensureCanvasFonts, CANVAS_FONT_TUPLES } from './textures';
export type { CanvasFamily } from './textures';
