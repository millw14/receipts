/**
 * src/stage/figure/index.ts — the five exports BUILD-PLAN §4 names for owner `fig`, in one
 * place: `createFigure`, `createDoll`, `travelTime`, `solveTwoBone`, `penTrack`, plus the two
 * `FigureSpec`s and the two rest poses `cast.ts` holds.
 *
 * This is the module an integrator re-points `src/stage/stub/figure.ts`'s importers at
 * (BUILD-PLAN §1 rule 11), so the surface here is deliberately the stub's surface and nothing
 * more: same names, same signatures, same meanings.
 */
export { createFigure } from './buildPaper';
export type { PaperFigure } from './buildPaper';
export { createDoll, dollProfile, DOLL_HEIGHT, DOLL_TRIS } from './dolls';
export { travelTime, callerMoves, auditorMoves, CASCADE_CAP, HEAD_OFFSET, WRITE_LEAN_DEG } from './moves';
export { solveTwoBone, solveArmToTip, maxTipReach, penTipWorld, POLE_OFFSET } from './ik';
export { penTrack, padToWorld, padLines, penSchedule, PAD_LINES_V, HOVER_H } from './pen';
/**
 * `REST_OFFSET` and `PELVIS_SEATED_Y` are here because `src/stage/stub/figure.ts` exports
 * them and `src/stage/stub/index.ts:77` re-exports `REST_OFFSET` from `./figure`: without
 * them the rule-11 re-point at the landing merge does not resolve. Those two plus the eleven
 * names above are exactly the stub's surface — compared name by name at Wave 1b-b.
 */
export {
  AUDITOR, AUDITOR_REST, CALLER, CALLER_REST, HH, PELVIS_SEATED_Y, REST_OFFSET,
  SLOTS, SLOT_BITE, SLOT_SHADE, restFor,
} from './cast';
export type { Slot } from './cast';
export { createRig, PEN_TIP_LOCAL, WRIST_X_DEG } from './rig';
export type { Rig } from './rig';
export { evalPose, smoothstep } from './pose';
export { FIGURE_EDGE_DEG } from './lines';
