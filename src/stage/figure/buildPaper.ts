/**
 * src/stage/figure/buildPaper.ts — `createFigure`, the P0 paper build. Owner `fig`.
 * DESIGN §2.3 (geometry, materials, the three outline layers), §2.4 rule 7 (head drift).
 *
 * ONE STRUCTURAL DECISION WORTH THE PARAGRAPH: **`root` STAYS AT IDENTITY AND THE PLACEMENT
 * LIVES ON THE ROOT BONE.**
 *
 * three's skinning computes `modelViewMatrix * bindMatrixInverse * Σ w·(bone.matrixWorld ·
 * boneInverse) · bindMatrix · p`, where the bone matrices are WORLD matrices. If the five
 * `SkinnedMesh`es were children of a `root` that carried the figure's world position, that
 * position would arrive twice — once through `bone.matrixWorld` and once through the mesh's
 * own `modelMatrix` — and the Caller would render at (−16.8, 0, 16.7) instead of (−8.4, 0,
 * 8.36). So `setRest`/`setTime` write `rootPos` and `rootYaw` onto `bones.root`, a real
 * `THREE.Bone`, and every mesh sits at identity under `root`. `root` is still the handle a
 * world adds to the scene and every socket still reports the right world transform, so
 * nothing outside this file can tell the difference — except `frustumCulled`, which is off
 * because a bind-pose bounding sphere centred on the origin would cull the figure the moment
 * it moved.
 *
 * MATERIALS. One per palette slot actually used, through `Mats.make`, with the slot's §1.7
 * bite, its explicit shade if §2.1 gives one, `grain` = `GRAIN.figure` (1.0, §1.7's "≈ 7 on
 * figures") and `receiveShadow: false` (§1.6: "figures cast shadows but do not receive them").
 * A chain's geometry is grouped by slot.
 *
 * ONE BODY, ONE HULL (fig5, ERRATA 12-04 04:37). The parts — five chains, two thumbs and the
 * rigid accessories — are still built, named and parented exactly as before, because the edge
 * pass, the hand floors, the score lines and the tests all read them; but they sit on
 * `PARTS_LAYER`, which no camera enables, and what DRAWS is `<id>.body`: every part baked into
 * one non-indexed `SkinnedMesh` whose vertices carry their slot's ink (`body.ts`), plus
 * `<id>.body.silhouette`, one inverted hull over the solid parts' draw range of the same buffers.
 * A figure is four draws in the main pass (body, hull, edges, score); the per-part build paid
 * one per slot group, per hull and per edge set of every part. Measured on `/?shot=1` with both
 * figures mounted: 124 → 65 main-pass calls at 3b, 110 → 51 at K5. If the per-vertex program
 * cannot be patched (`vertexInkShaders` returns null) the parts draw themselves, hull each, as
 * they did.
 *
 * THE OUTLINE STACK, in §2.3's own order: (1) edge lines at 65°, 1.2 device px, CPU-skinned in
 * `lines.ts`, one merged `LineSegments2` per figure; (2) the inverted hull from `mat`'s
 * `silhouetteFor`, `renderOrder −1`; (3) the authored score lines, one merged `LineSegments2`
 * per figure — 180 segments on the Caller (§2.3's 148, ERRATA 20:25's hem and 23:32's window
 * sides) and 238 on the Auditor (§2.3's 206 and ERRATA 12-04 03:40's inseam, thighs and shins), built from the
 * ring and arc helpers so the count is a property of the data and not a comment.
 */
import * as THREE from 'three';
import { GRAIN, WORLD_INK_LINEAR } from '../materials/InkPaperMaterial';
import { silhouetteFor } from '../materials/Silhouette';
import { WIDTH } from '../materials/EdgeLines';
import type {
  BoneName, CreateFigure, Figure, FigureSpec, Mats, Move, Pose, SocketName, Vec3,
} from '../types';
import {
  AUDITOR_RING_SCALE, CALLER_RINGS, SLOT_BITE, SLOT_SHADE, type Slot, radiusAt, restFor,
} from './cast';
import { CHAINS, CHAIN_NAMES, DEG, type ChainName, type Rig, createRig } from './rig';
import { AUDITOR_CROWN_APEX, CAP_APEX, HEAD_SIDES, chainGeometry, planRings, thumbGeometry } from './skin';
import {
  FIGURE_EDGE_DEG, SkinnedLines, edgePointsFor, hardEdges, polylinePoints, ringPoints, runPoints,
  type SkinPoint,
} from './lines';
import {
  BAND, CUP, GARTER, HEAD_CENTRE_Y, VISOR, bandMesh, bandPath, bobCut, brimWidth, cropMesh,
  cupMesh, garterMesh, hairMesh, noseMesh, penClipMesh, penMesh, pencilMesh, windowRings,
  visorInkLit, visorMesh,
} from './accessories';
import { evalPose } from './pose';
import { axisOverlaps, type EasedIKTrack } from './moves';
import {
  flexToFloor, palmFromDownDeg, rollPalmDown, solveArmToGrip, solveArmToTip, solveArmToWrist, type HandFloor,
} from './ik';
import { HOVER_H, padLines, penTrack } from './pen';
import { createDoll } from './dolls';
import { IDLE, SETTLE, createIdle, type IdleState } from './idle';
import { PARTS_LAYER, mergeBody, vertexInkMaterial, type BodyPart, type MergedBody } from './body';

const _ankleL = new THREE.Vector3();
const _ankleR = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _qTurn = new THREE.Quaternion();
const _qPar = new THREE.Quaternion();
const _qFoot = new THREE.Quaternion();
const _top = new THREE.Vector3();
const _piv = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _arm = new THREE.Vector3();
const _disp = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _qAx = new THREE.Quaternion();

/** A point in the world → CSS px on the drawing camera, or null when it is behind it or far off. */
export type FigureView = (p: THREE.Vector3) => readonly [number, number] | null;

/**
 * The breathing idle's standing sway (idle.ts): the whole body turns by `angle` (radians) about the
 * line through both ankles (the foot bones' origins), the one rigid turn that leaves both ankles
 * where they stand, and then each foot takes the turn back, so it keeps its world orientation: both
 * soles stay exactly where the authored pose put them, flat on the paper, at every instant of the
 * sway. Everything above the ankles (arms, hands, phone) rides the same turn, so nothing moves
 * against anything. The matrices must be current; the root's and the feet's are refreshed here.
 */
function swayOnAnkles(bones: Record<BoneName, THREE.Object3D>, angle: number): void {
  const root = bones.root;
  const parent = root.parent;
  bones.footL.getWorldPosition(_ankleL);
  bones.footR.getWorldPosition(_ankleR);
  if (parent) { parent.worldToLocal(_ankleL); parent.worldToLocal(_ankleR); }
  _axis.subVectors(_ankleL, _ankleR);
  if (_axis.lengthSq() < 1e-8) return;
  _qTurn.setFromAxisAngle(_axis.normalize(), angle);
  // The root, in its parent's space: p' = R (p − ankleR) + ankleR, q' = R q.
  root.position.sub(_ankleR).applyQuaternion(_qTurn).add(_ankleR);
  root.quaternion.premultiply(_qTurn);
  root.updateMatrixWorld(true);
  // The same turn in world, undone at each foot: foot' = (Pw R Pw⁻¹)⁻¹ foot, as a world turn.
  if (parent) {
    parent.getWorldQuaternion(_qPar);
    _qTurn.premultiply(_qPar).multiply(_qPar.invert());
  }
  _qTurn.invert();
  for (const name of ['footL', 'footR'] as const) {
    const foot = bones[name];
    foot.getWorldQuaternion(_qFoot).premultiply(_qTurn);
    foot.parent!.getWorldQuaternion(_qPar);
    foot.quaternion.copy(_qPar.invert().multiply(_qFoot));
    foot.updateMatrixWorld(true);
  }
}

/** §2.4 rule 7: the drift's rate band, its bound, and its return. */
export const DRIFT = { minDegPerS: 0.3, maxDegPerS: 1.0, boundDeg: 2.0, returnS: 0.6, guardS: 0.5 } as const;

/** A small deterministic PRNG, so a drift is reproducible and a test can measure it. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PaperFigure extends Figure {
  /** The triangle count of the figure's own meshes, hull EXCLUDED. */
  readonly triangles: number;
  /** The triangle count including the inverted hulls, which share the same geometry. */
  readonly trianglesWithHull: number;
  readonly scoreSegments: number;
  readonly edgeSegments: number;
  readonly rig: Rig;
  readonly moves: readonly Move[];
  /** The pen tip's world point as the figure stands. */
  penTip(out?: THREE.Vector3): THREE.Vector3;
  /** The last `solveArmToTip` residual for the writing arm, metres. */
  readonly ikResidual: number;
  /**
   * ERRATA 04:37: the ONE skinned mesh that draws the figure (`body.ts`), and each authoring
   * part's run of vertices in it. `null` / empty when the per-vertex program is unavailable and
   * the parts draw themselves.
   */
  readonly body: THREE.SkinnedMesh | null;
  readonly parts: readonly BodyPart[];
  /** Head drift's current offset, degrees [yaw, pitch]. 0 under `setDrift(false)`. */
  driftOffset(): [number, number];
  /**
   * ERRATA 2026-12-05 15:40 (§2.4 rule 7 amended): `update()` only advances the wall clocks (the
   * drift and the breathing idle, `idle.ts`) and marks the pose stale; `flush()` writes it, once,
   * on a frame that is drawn (RoadWorld's `render`). True when it wrote a pose.
   */
  flush(): boolean;
  /** The breathing idle's clock and channels (for the probe). */
  idleState(): IdleState;
  /**
   * The drawing camera, as a projector (RoadWorld): the settle (idle.ts) asks it, when a hold
   * starts, how many px one degree of its lean moves the crown, and sets its speed from that.
   */
  setView(view: FigureView | null): void;
  /**
   * A settle (idle.ts) is under way on a figure the camera sees: the world draws it more often than
   * the idle floor. A figure whose crown is out of the view (its last `settleRate` ask) settles
   * unseen and asks for no frames, so a hold with no figure in view keeps the loop's floor.
   */
  settling(): boolean;
  /**
   * Builds the L2 doll now, hidden, instead of on the frame the figure first goes far (a mid-scroll
   * 8 ms solve at 4c / 7c): RoadWorld calls it at build, so Stage's pre-warm uploads it with the rest.
   */
  prepareDoll(): void;
  /** min and max measured dihedral on the hex tubes, degrees. §1.7's 60° crease. */
  creaseRange(): [number, number];
  /**
   * The world y the WRITING wrist must stay above — the paper's own plane. `seatedRest` sets
   * it from the pad matrix it is already given; `null` turns the constraint off and restores
   * §2.6's pole-only solve, which puts her hand inside the desk (see `ik.ts`).
   */
  setWritePlane(y: number | null): void;
  readonly writePlaneY: number | null;
  /**
   * fig4: the world y NO vertex of the writing mitten (or its thumb) may go under — the pad's
   * own top. `seatedRest` sets it; `null` turns it off and leaves the wrist floor alone.
   */
  setHandFloor(y: number | null): void;
  readonly handFloorY: number | null;
  /**
   * fig5 polish: the world y the WRITING elbow joint may not go under while the hand floor is
   * on (`HANDR_ELBOW_FLOOR`; `seatedRest` sets it). `null` turns it off — the positive control.
   */
  setElbowFloor(y: number | null): void;
  readonly elbowFloorY: number | null;
  /** The writing hand's own vertices in hand-local space, the points `handFloor` holds up. */
  readonly handPointsR: readonly THREE.Vector3[];
  /** Degrees of swivel the constraint added at the current T. 0 when it was not needed. */
  readonly wristSwivelDeg: number;
  /**
   * fig2: HOLD the resting left wrist on a world point (with an elbow floor) every frame no
   * IK move drives `armL`, the way the writing wrist's floor is held — a hand resting on a
   * desk stays on the desk while the torso leans. `null` restores the rest Eulers alone.
   */
  setRestHand(target: THREE.Vector3 | null, minElbowY?: number): void;
  /**
   * fig4: the held left hand's palm normal, degrees from straight down, after `rollPalmDown`
   * and `flexToFloor` at the current T. `null` while no rest hold ran (an IK move or an
   * authored arm move had the arm).
   */
  readonly restPalmDeg: number | null;
  /** fig4: the held left hand's wrist flex onto the desk (`flexToFloor`), degrees, or `null`. */
  readonly restFlexDeg: number | null;
}

/**
 * The skin slot's grain, × `GRAIN.figure`. fig2: at the 300 px holds the mittens read as
 * crumpled lumps at the full 1.0 — 0.8 is the bottom of §1.7's ± 20 % tuning band. The blob
 * SCALE on figures at ~5 m is `mat`'s (filed against the tape and printer too), not this.
 */
export const SKIN_GRAIN_K = 0.8;

const slotMaterial = (m: Mats, spec: FigureSpec, slot: Slot): THREE.ShaderMaterial => m.make({
  lit: spec.palette[slot],
  shade: SLOT_SHADE[spec.id][slot],
  bite: SLOT_BITE[spec.id][slot],
  grain: slot === 'skin' ? GRAIN.figure * SKIN_GRAIN_K : spec.id !== 'caller' ? GRAIN.figure : slot === 'top' || slot === 'top2' || slot === 'hair' || slot === 'shoes' ? GRAIN.sweater : slot === 'bottom' ? GRAIN.trousers : slot === 'accent' ? GRAIN.paper : GRAIN.figure,
  receiveShadow: false,
});

/**
 * The Caller's head score lines' segment counts: §2.3's fringe 16 and band 12, ERRATA 20:25's hem
 * line, 16 — the fringe's own count — and ERRATA 23:32's two window sides, hem to fringe. 23:32's
 * sides were 8 each (one segment per head band and a split on the longer ones); fig7's profile
 * (`WINDOW_PROFILE`) puts a corner on every one of `windowRings`' 11 bands, and `resampleCorners`
 * keeps every corner, so each side is 11: one segment a band.
 */
export const SCORE = { fringe: 16, hem: 16, band: 12, side: 11, inseam: 8 } as const;
/** ERRATA 12-04 03:40 (5): the Auditor's inseam score starts this far down the thigh. */
export const INSEAM_FROM = 0.12;
/**
 * fig5 polish: and ends this far down the SHIN — the trouser hem. The last 6 % of the shin is
 * behind his own shoe from K5 (the stroke's last station, run to the ankle joint, has the left
 * foot 123 mm in front of it on the K5 camera line).
 */
export const INSEAM_TO = 0.94;

/**
 * Score rings sit this far proud of the ring they decorate, as a FACTOR of its radius (the art
 * pass's rule: "the hem ring = the pelvis ring radius at 30 % × 1.02, never a free constant").
 */
export const SCORE_PROUD = 1.02;

/**
 * A polyline resampled to exactly `n` segments, every corner kept: each edge gets segments in
 * proportion to its length (at least one), so a line on a hex edge never cuts a corner.
 */
export function resampleCorners(pts: THREE.Vector3[], n: number): THREE.Vector3[] {
  const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
  const total = lens.reduce((a, b) => a + b, 0);
  const counts = lens.map((l) => Math.max(1, Math.floor((l / total) * n)));
  // Hand the remainder to the edges with the largest leftover share.
  const order = lens.map((l, i) => ({ i, rem: (l / total) * n - counts[i] })).sort((a, b) => b.rem - a.rem);
  for (let r = n - counts.reduce((a, b) => a + b, 0), q = 0; r > 0; r -= 1, q += 1) counts[order[q % order.length].i] += 1;
  // The one-segment floor can OVER-allot (fig4 round 4: ERRATA 23:32's hem starts and ends on
  // a 2.1 mm stub at each window corner, which took 17 of the hem's 16). Take the surplus back
  // from the most finely cut edges, so a line is always exactly `n` when it has ≤ n edges.
  for (let over = counts.reduce((a, b) => a + b, 0) - n; over > 0; over -= 1) {
    let k = -1;
    for (let e = 0; e < counts.length; e += 1) {
      if (counts[e] > 1 && (k < 0 || lens[e] / counts[e] < lens[k] / counts[k])) k = e;
    }
    if (k < 0) break;
    counts[k] -= 1;
  }
  const out: THREE.Vector3[] = [pts[0].clone()];
  for (let e = 0; e < lens.length; e += 1) {
    for (let s2 = 1; s2 <= counts[e]; s2 += 1) out.push(pts[e].clone().lerp(pts[e + 1], s2 / counts[e]));
  }
  return out;
}

/**
 * The skinned tube's own influences at `t` along `bone` (fig4 polish): the two planned rings that
 * bracket `t` on that bone, their weights lerped, returned as the secondary influence. A score
 * ring drawn with these deforms with the band it sits on — at the 0.94 fillet the forearm ring
 * is 50/50 with the hand, so a cuff ring skinned 1.0 to the forearm parted from the cuff by up to
 * 0.05 m whenever the hand turned (the Caller's rolled-down left mitten at K1).
 */
export function tubeBlendAt(
  rig: Rig, spec: FigureSpec, bone: Exclude<BoneName, 'root'>, t: number,
): { b2: number; w2: number } {
  const chain = (Object.keys(CHAINS) as ChainName[]).find((c) => (CHAINS[c] as readonly string[]).includes(bone))!;
  const rings = planRings(rig, spec, chain).filter((x) => x.bone === bone).sort((a, b) => a.t - b.t);
  const own = rig.boneIndex[bone];
  const otherW = (x: (typeof rings)[number]) => (x.b1 === own ? (x.b2 === own ? 0 : x.w2) : x.w1);
  const otherB = (x: (typeof rings)[number]) => (x.b1 === own ? x.b2 : x.b1);
  let lo = rings[0];
  let hi = rings[rings.length - 1];
  for (let i = 0; i + 1 < rings.length; i += 1) {
    if (rings[i].t <= t && t <= rings[i + 1].t) { lo = rings[i]; hi = rings[i + 1]; break; }
  }
  const f = hi.t > lo.t ? THREE.MathUtils.clamp((t - lo.t) / (hi.t - lo.t), 0, 1) : 0;
  const w2 = otherW(lo) * (1 - f) + otherW(hi) * f;
  const b2 = otherW(hi) > 0 ? otherB(hi) : otherB(lo);
  return { b2, w2 };
}


/**
 * fig6, ERRATA 12-04 18:10 ("removes the hooked cuff tab at K1 (drop or flatten the cuff score ring
 * on the left wrist)"). The share of the resting left hand's palm-down roll that the FOREARM
 * carries (`pronateInForearm`); the hand keeps the rest.
 *
 * THE TAB WAS NOT THE RING. Dropping the 92 % ring (the Caller's score count 180 → 156, confirmed
 * live) left the tab exactly where it was in the K1 T 9.5 crop at dpr 2; on the `?ids=1` mask it is
 * ARM px whose dominant bone is the HAND, standing in a loop over the mitten's back. fig4's
 * `rollPalmDown` turns the mitten palm-down by a twist about the hand's own length — −139.4° at
 * T 9.5 (−141.8° at T 0), all of it at the wrist — and a linear-blend skin cannot twist a ring that
 * far: the 50/50 wrist ring shrinks to cos(139.4°/2) = 0.35 of itself and the cuff band folds over
 * the pinch, which K1, looking down the forearm, sees end-on as a hooked tab.
 *
 * Anatomy pronates in the forearm, so half of that twist goes there: each of the elbow and wrist
 * rings then turns ~70° (shrink 0.82). The hand's WORLD pose is identical (palm 6.3° off down,
 * flex 5.3°, the wrist on (−8.25, 0.784, 8.96) — every 23:34 grade unchanged), the forearm turns
 * about its own axis through the wrist, so no joint moves. Rendered at K1 T 9.5, dpr 2: k 0 the
 * hook; k 0.5 a clean cuff; k 1 a clean cuff and a 139° crease at the elbow. With the twist out of
 * the wrist the ring is a flat line round the cuff again, so it stays: §2.3's "both arms".
 */
export const PRONATE_K = 0.5;

/**
 * Move `k` of the hand's twist about its own long axis (local Y) onto the forearm's, keeping the
 * hand's WORLD orientation exactly: forearm ← forearm · Ry(kθ), hand ← Ry(−kθ) · hand. The forearm
 * turns about its own axis, which runs through the wrist, so no joint moves.
 */
export function pronateInForearm(rig: Rig, side: 'L' | 'R', k: number): number {
  const hand = rig.bones[side === 'L' ? 'handL' : 'handR'];
  const fore = rig.bones[side === 'L' ? 'forearmL' : 'forearmR'];
  const q = hand.quaternion;
  const theta = 2 * Math.atan2(q.y, q.w);              // the twist part of a swing-twist about Y
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), k * theta);
  fore.quaternion.multiply(r);
  hand.quaternion.premultiply(r.invert());
  fore.updateWorldMatrix(false, true);
  return THREE.MathUtils.radToDeg(theta);
}

/**
 * §2.3's score-line table, with §2.3's own segment counts. Head lines are authored in
 * `headCentre`'s frame (see `accessories.ts`), so they ride the meshes they draw on. Rings on
 * a skinned tube take the tube's own influences there (`tubeBlendAt`); the garters' rings stay
 * rigid on the upper arm, like the torus they score.
 */
function scorePoints(rig: Rig, spec: FigureSpec, headCentre: THREE.Object3D): SkinPoint[] {
  const pts: SkinPoint[] = [];
  const r = (b: Exclude<BoneName, 'root'>, t: number): number => radiusAt(spec.rings[b]!, t);
  const on = (b: Exclude<BoneName, 'root'>, t: number) => tubeBlendAt(rig, spec, b, t);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  if (spec.id === 'caller') {
    // "Collar ring at chest 85 % (r 0.176)" — 24.
    pts.push(...ringPoints(rig, 'chest', 0.85, 0.176, 24, 1, 'hex', on('chest', 0.85)));
    // "cuff rings at forearm 92 %, both arms" — 24 each. (fig6: the left one is NOT the hooked tab
    // at K1 — see `PRONATE_K` — so both stay.)
    pts.push(...ringPoints(rig, 'forearmL', 0.92, r('forearmL', 0.92) * SCORE_PROUD, 24, 1, 'hex', on('forearmL', 0.92)));
    pts.push(...ringPoints(rig, 'forearmR', 0.92, r('forearmR', 0.92) * SCORE_PROUD, 24, 1, 'hex', on('forearmR', 0.92)));
    // ERRATA 23:32: "Score lines run on the fringe, on both window sides and on the hem." All
    // on the shell's cut edges, 1 mm proud: the fringe across the face window (§2.3's 16), each
    // window side from the hem up to the fringe (`SCORE.side`), and the hem round the whole cut ring 0,
    // window edge → back → window edge (20:25's 16).
    {
      // fig7: on `windowRings`, so both side scores follow `WINDOW_PROFILE`'s cuts.
      const cuts = windowRings(HEAD_SIDES).map((rg) => bobCut(rg, HEAD_SIDES, 0.001));
      const fi = cuts.length - 1;
      pts.push(...polylinePoints(rig, 'head', headCentre, resampleCorners(cuts[fi].winShell, SCORE.fringe)));
      for (const end of [0, -1]) {
        const side = cuts.map((ct) => ct.shell.at(end)!);
        pts.push(...polylinePoints(rig, 'head', headCentre, resampleCorners(side, SCORE.side)));
      }
      const hem = cuts[0].shell.filter((p, i, a) => i === 0 || p.distanceTo(a[i - 1]) > 1e-9);
      pts.push(...polylinePoints(rig, 'head', headCentre, resampleCorners(hem, SCORE.hem)));
    }
    // "headphone band arc" — 12. 1 mm over the band's crest (fig5: the crest IS the band's path), from
    // one cup's top over the crown apex to the other's, every corner of the path kept.
    {
      const crest = bandPath(BAND.proud + 0.001, CUP.y + CUP.r, HEAD_SIDES);
      pts.push(...polylinePoints(rig, 'head', headCentre, resampleCorners(crest, SCORE.band)));
    }
    // "sweater hem ring at pelvis 30 %" — 48.
    pts.push(...ringPoints(rig, 'pelvis', 0.30, r('pelvis', 0.30) * SCORE_PROUD, 48, 1, 'hex', on('pelvis', 0.30)));
    return pts;
  }

  // "Visor brim front edge" — 24. The brim's top-front edge, over the front half (bearing
  // 0 → π, z ≥ 0) — the same bearings `visorMesh` builds the brim on.
  {
    const tilt = Math.tan(VISOR.tiltDeg * DEG);
    const run: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i += 1) {
      const a = (i / 24) * Math.PI;
      const w = brimWidth(a);
      const rr = VISOR.outer + w + 0.001;
      run.push(V(Math.cos(a) * rr, VISOR.bottomY - w * tilt + 0.001, Math.sin(a) * rr));
    }
    pts.push(...polylinePoints(rig, 'head', headCentre, run));
  }
  // "waistcoat hem ring at pelvis 45 %" — 46.
  pts.push(...ringPoints(rig, 'pelvis', 0.45, r('pelvis', 0.45) * SCORE_PROUD, 46, 1, 'hex', on('pelvis', 0.45)));
  // "waistcoat front: 2 vertical strokes 0.055 apart from chest 20 % to pelvis 45 %" — 8 each.
  {
    rig.bones.chest.updateWorldMatrix(true, false);
    rig.bones.pelvis.updateWorldMatrix(true, false);
    const top = new THREE.Vector3(0, rig.segment.chest.len * 0.20, 0).applyMatrix4(rig.bones.chest.matrixWorld);
    const bot = new THREE.Vector3(0, rig.segment.pelvis.len * 0.45, 0).applyMatrix4(rig.bones.pelvis.matrixWorld);
    for (const dx of [-0.0275, 0.0275]) {
      // On the hex's front FLAT (apothem 0.866 r), 2 % proud — not 0.92 r, which floated them
      // 7 mm off the chest.
      const a = top.clone(); a.x += dx; a.z += r('chest', 0.20) * 0.866 * SCORE_PROUD;
      const b = bot.clone(); b.x += dx; b.z += r('pelvis', 0.45) * 0.866 * SCORE_PROUD;
      pts.push(...runPoints(rig, ['chest', 'spine', 'pelvis'], a, b, 8));
    }
  }
  // "sleeve-garter rings at upperArm 78 %, both arms" — 24 each. ROUND, on the torus's crown:
  // the garter mesh is a circular torus, not a hex.
  const gr = (b: 'upperArmL' | 'upperArmR') => r(b, GARTER.at) + GARTER.tube * 1.5 + 0.0005;
  pts.push(...ringPoints(rig, 'upperArmL', GARTER.at, gr('upperArmL'), 24, 1, 'circle'));
  pts.push(...ringPoints(rig, 'upperArmR', GARTER.at, gr('upperArmR'), 24, 1, 'circle'));
  // "collar ring at chest 88 %" — 24.
  pts.push(...ringPoints(rig, 'chest', 0.88, r('chest', 0.88) * SCORE_PROUD, 24, 1, 'hex', on('chest', 0.88)));
  // "cuff rings at forearm 94 %" — 24 each.
  pts.push(...ringPoints(rig, 'forearmL', 0.94, r('forearmL', 0.94) * SCORE_PROUD, 24, 1, 'hex', on('forearmL', 0.94)));
  pts.push(...ringPoints(rig, 'forearmR', 0.94, r('forearmR', 0.94) * SCORE_PROUD, 24, 1, 'hex', on('forearmR', 0.94)));
  // fig5, ERRATA 12-04 03:40 (5): "the legs read as two, with a gap of ≥ 2 css px between the
  // shins below the knee OR AN INK SCORE ON THE INSEAM" — 8 each, front and back. His thighs hang
  // flush (cast.ts `AUDITOR_THIGH_X`): their hex sections overlap on the midline, so the
  // trousers are one column down to the knee. The groove where the two inner faces meet is the
  // literal inseam, but in his stride (left leg forward 15°, `AUDITOR_STANCE_BONES`) the other
  // thigh stands in front of it from every key: measured on `/dev/figure?hide=score`, a stroke in
  // the groove showed 20 px at K5 and 0 px at K3. So the two strokes ride the ridges that ARE
  // exposed: the FRONT one on the forward (left) thigh's inner-front ridge, the BACK one on the
  // rear (right) thigh's inner-back ridge, `SCORE_PROUD` off the hex's own vertex, from
  // `INSEAM_FROM` to the knee.
  //
  // fig5 polish: and on DOWN THE SHINS to the hem (`INSEAM_TO`), the same two ridges, 8 each. Below the knee
  // the legs do part, but not at once: at K5 T 35.6 the first 19 of the 153 shin rows (device
  // y 1600–1618 at dpr 2) show 2–3 device px of ground between them, under 03:40 (5)'s 2 css px,
  // and the stroke stopped exactly where that began. The gap cannot be opened without moving
  // §2.3's shin radii or 23:36's solved stance, so 03:40 (5)'s other branch — "or an ink score
  // on the inseam" — is carried through those rows instead: the forward shin's inner-front ridge
  // IS its inner outline at K5, so the stroke inks the gap's own edge.
  for (const [bone, sx, sz, from, to] of [
    ['thighL', -1, 1, INSEAM_FROM, 1], ['thighR', 1, -1, INSEAM_FROM, 1],
    ['shinL', -1, 1, 0, INSEAM_TO], ['shinR', 1, -1, 0, INSEAM_TO],
  ] as const) {
    const run: THREE.Vector3[] = [];
    for (let i = 0; i <= SCORE.inseam; i += 1) {
      const t = from + (to - from) * (i / SCORE.inseam);
      const rr = r(bone, t) * SCORE_PROUD;
      run.push(V(sx * rr / 2, -rig.segment[bone].len * t, sz * 0.866 * rr));
    }
    pts.push(...polylinePoints(rig, bone, rig.bones[bone], run));
  }
  return pts;
}

/**
 * §2.2's seated rest ARMS, solved rather than tabulated.
 *
 * §2.2 gives the two arms as targets, not angles — "left arm: forearm on the desk, hand IK to
 * (−8.20, 0.77, 8.92); right arm: IK to the pen (§2.6)" — and §2.5's first row asks the pen to
 * hover 4.5 cm over the pad with NO move running. So the rest pose has to carry the solved
 * Eulers: this runs both solves on the figure as §2.2's torso poses it, reads the three (or
 * two) bone rotations back, and returns the complete `Pose`.
 *
 * It is a separate call and not part of `createFigure` because the pad's placement is
 * `kit/desk.ts`'s, and `figure/*` holding a desk import would make `fig` depend on `kitA` for
 * a constant. The caller passes the matrix.
 *
 * The left arm is REACHABLE (fig2, measured: 0.397 m from her left shoulder against a 0.620 m
 * two-bone reach, `leftShort` 0); what sank it was the elbow, not the reach — see
 * `HANDL_REST_TARGET` and `HANDL_ELBOW_FLOOR`.
 */
/**
 * The writing wrist's floor: the paper plane PLUS §2.3's `handR` ring radius at 50 % (its
 * maximum, 0.034 m on the Caller), so the whole mitten lies ON the pad instead of 3 cm of it
 * inside the paper.
 *
 * ERRATA 2026-12-03 18:26 put this to the 1b-b art pass, which viewed K1 at the B1 hold at dpr
 * 2 with and without it and ADOPTED it: without, the pad plane slices the mitten and its cuff
 * ring flat and the hand reads as a white stub sunk in the paper; with, the hand rests on the
 * paper. The cost the integrator measured — swivel to 69.9°, elbow factor 0.873 — was judged
 * on the picture and accepted. The pad's own origin in world space is `(0, 0, 0)` in pad
 * space, whose h = 0 IS the writing surface, so this needs no `kit/desk.ts` import.
 */
export function writePlaneFor(fig: PaperFigure, padMatrix: THREE.Matrix4): number {
  return padTopFor(padMatrix) + fig.spec.rings.handR![1];
}

/** The pad's writing surface, world y — the floor `setHandFloor` holds the whole mitten over. */
export function padTopFor(padMatrix: THREE.Matrix4): number {
  return new THREE.Vector3(0, 0, 0).applyMatrix4(padMatrix).y;
}

/**
 * A hand's own vertices — the chain mesh's and the thumb's, every vertex weighted ≥ 0.5 to that
 * hand — in HAND-LOCAL space (through the skeleton's bind inverse), deduplicated to 0.1 mm.
 * These are the points `ik.ts`'s hand floor carries round the swivel axis.
 */
export function handLocalPoints(rig: Rig, meshes: readonly THREE.SkinnedMesh[], bone: 'handL' | 'handR'): THREE.Vector3[] {
  const bi = rig.boneIndex[bone];
  const inv = rig.skeleton.boneInverses[bi];
  const seen = new Set<string>();
  const out: THREE.Vector3[] = [];
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const si = g.getAttribute('skinIndex');
    const sw = g.getAttribute('skinWeight');
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      let w = 0;
      for (let c = 0; c < si.itemSize; c += 1) if (si.getComponent(i, c) === bi) w += sw.getComponent(i, c);
      if (w < 0.5) continue;
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(inv);
      const k = `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
  }
  return out;
}

/**
 * §2.2's left-hand rest target, MOVED — reported for the orchestrator, NOT a DESIGN number.
 *
 * §2.2 prints `hand IK to (−8.20, 0.77, 8.92)`. At K1 only a sliver of cuff and the top of the
 * mitten broke the desk top (the 1b-b art pass, MAJOR). The art pass's fix, applied: the same
 * floor the right hand has — wrist ≥ desk top `TOP_Y` 0.75 + `handL` r@50 % 0.034 = 0.784 —
 * and the target 0.02 m nearer her (z 8.90). The mug clearance §2.6 quotes (0.34 m) moves by
 * under 1 cm. DESIGN prints y 0.77, so this wants an ERRATA line beside 18:26; until it is
 * ruled this constant is the one line to revert.
 *
 * That alone did NOT lay the forearm on the desk (fig2, measured, not predicted): the art
 * pass read the sink as a locked elbow 13.6 mm out of reach, but the point is 0.397 m from her
 * shoulder against a 0.620 m reach, and the arm was BENT — §2.6's mirrored pole hung the elbow
 * at y 0.718, 25 mm inside the desk's front edge, the forearm tube up to 69.5 mm into the
 * slab at rest (66.1 mm at §2.2's own point); and the write's 3° lean carries the whole arm a
 * further 28 mm down at the K1 hold (wrist 0.756). Two more things in the same spirit finish
 * the art pass's stated outcome:
 * `HANDL_ELBOW_FLOOR`, and the anchor being HELD every frame (`setRestHand`) the way the
 * writing hand's floor is, so the lean cannot push the resting hand through the desk.
 *
 * ERRATA 23:34 re-ruled it to (−8.25, 0.784, 9.02) (since superseded, below): 5 cm inboard and 12 cm out along the desk,
 * so the elbow stops winging out past her shoulder at K1. The elbow floor, the palm-down roll
 * and the flex onto the desk are unchanged; `figure.test.ts` grades elbow-outboard, palm, floor
 * and the mug against this point and against fig3's (`HANDL_REST_TARGET_FIG3`).
 *
 * fig5 RE-PLACES IT 0.06 m nearer her, to (−8.25, 0.784, 8.96) — reported for an ERRATA line,
 * not smoothed over. ERRATA 12-04 03:35 sat her upright (spine X 30 → 8) on a chair 0.10 m
 * nearer the desk, which carries her LEFT SHOULDER back, net, to z 8.527 at rest and 8.489 after
 * her turn. 23:34's point is then 0.530 m from the shoulder at rest and 0.569 m after the turn,
 * against 0.52 m of arm: measured on it, the wrist stood 10.0 mm short at T 0 and 49.3 mm short
 * for every T ≥ 14.85, on a locked, straight arm. ERRATA 03:39 accepts ≤ 4 mm. The furthest
 * point on 23:34's own line (x −8.25, y 0.784) the turned arm reaches at all is z 8.967; 8.96
 * leaves the elbow 162° (not locked), the wrist error 0 at every T the hand rests, and 23:34's
 * own grade — the elbow ≤ 0.08 m outboard of the shoulder — at 0.070 (z 8.93 bends the arm
 * further and wings the elbow to 0.099: measured, `figure.test.ts`).
 *
 * ERRATA 12-04 18:10 RULES IT: the rest is (−8.25, 0.784, 8.96). This constant, these comments
 * and `figure.test.ts`'s rest block all say so; 23:34's 9.02 is history, kept only as a control
 * (`HANDL_REST_TARGET_2334`). (`kit/desk.ts`'s own `HANDL_REST`, (−8.2, 0.77, 8.92), which aims
 * the mug's handle, is kitA's and is not this point.)
 */
export const HANDL_REST_TARGET = new THREE.Vector3(-8.25, 0.75 + CALLER_RINGS.handL[1], 8.96);
/**
 * ERRATA 23:34's point, (−8.25, 0.784, 9.02): SUPERSEDED — 12-04 18:10 rules 8.96
 * (`HANDL_REST_TARGET`). Kept as the control of fig5's re-placement (see above).
 */
export const HANDL_REST_TARGET_2334 = new THREE.Vector3(-8.25, 0.75 + CALLER_RINGS.handL[1], 9.02);
/** fig3's target, (−8.20, 0.784, 8.90): kept as the positive control of ERRATA 23:34's grade. */
export const HANDL_REST_TARGET_FIG3 = new THREE.Vector3(-8.20, 0.75 + CALLER_RINGS.handL[1], 8.90);

/**
 * The resting LEFT elbow's floor: desk top `TOP_Y` 0.75 + the forearm's ring radius at its
 * elbow end (§2.3 `forearmL` r@0, 0.038), so the forearm lies on the desk instead of through it. Met by the least swivel about shoulder→wrist
 * (`ik.ts`), which cannot move the wrist. Reported with `HANDL_REST_TARGET`.
 */
export const HANDL_ELBOW_FLOOR = 0.75 + CALLER_RINGS.forearmL[0];

/**
 * The WRITING elbow's floor, the right arm's twin of `HANDL_ELBOW_FLOOR`: desk top `TOP_Y` 0.75 +
 * §2.3 `forearmR` r@0 0.038. fig5 polish (the round-5 verifier's regression): 03:35's upright seat
 * hangs the right elbow from a shoulder only 0.22 m over the desk, and §2.6's pole with the
 * mitten floor alone left the JOINT at y 0.761–0.776 through the K1 hold and 0.7345 from her turn
 * to the end, 25–46 mm past the desk's near edge — forearm and upper arm through the top slab.
 *
 * It is one more row of the hand floor's own scan (`ik.ts` `HandFloor.elbowY`): the least swivel
 * about shoulder→tip that clears the paper plane, the mitten floor AND this, rate-limited by the
 * same envelope while a move has the arm, searched bare after it. Measured, T 0–51 at 1/20 s:
 * 0 forearmR / upperArmR skinned vertices in the slab x [−9.05, −7.75], y [0.71, 0.75],
 * z [8.675, 9.325] — against 13,020 / 19,124 vertex-samples at 41f5546 (the verifier's count,
 * reproduced) and 18,212 / 18,320, up to 40 mm deep, on this build with `setElbowFloor(null)`, the
 * control. The joint is never under 0.788 while it is past the edge, the elbow is 0.135 m under
 * the shoulder at its highest (T 7.4, line 1's first stroke), and the tip residual is 2.6e-12 mm.
 * What it costs the hand is in `rig.ts` `WRIST_ROLL_DEG`.
 */
export const HANDR_ELBOW_FLOOR = 0.75 + CALLER_RINGS.forearmR[0];

/**
 * fig4: the desk top (`kit/desk.ts` `TOP_Y` 0.75) the held palm-down left mitten rests its
 * lowest point on (`flexToFloor`), + 1 mm so the contact does not z-fight the desk's own top.
 */
export const HANDL_DESK_Y = 0.75 + 0.001;

/**
 * ERRATA 23:37's per-frame step — no joint more than 10 mm between consecutive 1/60 s samples —
 * for the WRITING arm. The mitten floor's least swivel (`ik.ts` `swivelForHandFloor`) is a
 * steep function of the tip: as a hover lands it climbs 5° a frame (11.25 → 11.35, the elbow
 * 12.6 mm a frame), and on line 2 §2.6's 2.2 mm baseline wave swings it ±4° at the wave's
 * 15 Hz (the wrist 13.1 mm a frame at 9.133). Measured before this, not predicted.
 *
 * So the swivel the arm USES is the smallest `SWIVEL_RATE_DEG_S`-Lipschitz curve that is never
 * short of the least one: the least swivel sampled at `SWIVEL_HZ` over every `armR` IK move
 * (+ `SWIVEL_TAIL_S`), each sample solved with both floors raised `SWIVEL_MARGIN_M` (the linear
 * interpolation's allowance), then one forward and one backward pass. It only turns FURTHER
 * than the least swivel, toward clearance — in practice it starts each turn earlier and lets
 * the wave's dips go — so every floor still holds where it held, the line-3 frames keep their
 * best-slack pose, and the tip is untouched (the axis runs through it). Pure in T: a table,
 * rebuilt when the schedule, rest, write plane or hand floor change.
 */
export const SWIVEL_RATE_DEG_S = 60;
export const SWIVEL_HZ = 120;
export const SWIVEL_TAIL_S = 1;
export const SWIVEL_MARGIN_M = 0.0005;

export function seatedRest(fig: PaperFigure, padMatrix: THREE.Matrix4): Pose {
  const base = restFor(fig.spec);
  fig.setRest(base);
  const rig = fig.rig;

  const planeY = writePlaneFor(fig, padMatrix);
  fig.setWritePlane(planeY);
  const handY = padTopFor(padMatrix);
  fig.setHandFloor(handY);

  const track = penTrack(padLines(), 0, padMatrix);
  const hover = track.target(-1);        // before the first stroke: above line 1's start
  fig.setElbowFloor(HANDR_ELBOW_FLOOR);
  const right = solveArmToTip(rig, 'R', hover, undefined, planeY,
    { y: handY, points: fig.handPointsR, elbowY: HANDR_ELBOW_FLOOR });
  const left = solveArmToWrist(rig, 'L', HANDL_REST_TARGET, HANDL_ELBOW_FLOOR);

  const deg = (b: BoneName): [number, number, number] => {
    const e = new THREE.Euler().setFromQuaternion(rig.bones[b].quaternion, 'XYZ');
    return [
      THREE.MathUtils.radToDeg(e.x), THREE.MathUtils.radToDeg(e.y), THREE.MathUtils.radToDeg(e.z),
    ];
  };
  const pose: Pose = {
    ...base,
    bones: {
      ...base.bones,
      upperArmR: deg('upperArmR'), forearmR: deg('forearmR'), handR: deg('handR'),
      upperArmL: deg('upperArmL'), forearmL: deg('forearmL'),
    },
  };
  fig.setRest(pose);
  fig.setRestHand(HANDL_REST_TARGET, HANDL_ELBOW_FLOOR);
  void right; void left;
  return pose;
}

/** What `seatedRest` achieved, for the record. Re-solves; it does not cache a claim. */
export function seatedRestSolve(fig: PaperFigure, padMatrix: THREE.Matrix4): {
  rightResidual: number; leftResidual: number; leftShort: number; hoverH: number;
  rightWristY: number; rightSwivelDeg: number; rightWristShort: number; planeY: number;
} {
  const base = restFor(fig.spec);
  fig.setRest(base);
  const planeY = writePlaneFor(fig, padMatrix);
  const track = penTrack(padLines(), 0, padMatrix);
  const right = solveArmToTip(fig.rig, 'R', track.target(-1), undefined, planeY,
    { y: padTopFor(padMatrix), points: fig.handPointsR, elbowY: HANDR_ELBOW_FLOOR });
  const left = solveArmToWrist(fig.rig, 'L', HANDL_REST_TARGET, HANDL_ELBOW_FLOOR);
  return {
    rightResidual: right.residual,
    leftResidual: left.residual,
    leftShort: left.reachShort,
    hoverH: HOVER_H,
    rightWristY: right.wristY,
    rightSwivelDeg: right.swivelDeg,
    rightWristShort: right.wristShort,
    planeY,
  };
}

export const createFigure: CreateFigure = (spec: FigureSpec, m: Mats): Figure => {
  const rig = createRig(spec);
  const { root } = rig;

  const meshes: THREE.SkinnedMesh[] = [];
  const hulls: THREE.Mesh[] = [];
  const accessories: THREE.Mesh[] = [];
  let triangles = 0;

  // ---- the five chains -----------------------------------------------------
  for (const chain of CHAIN_NAMES) {
    // The Auditor's crown fan sits flatter, inside his crop (`AUDITOR_CROWN_APEX`).
    const apex = spec.id === 'auditor' && chain === 'torso' ? { start: CAP_APEX.start, end: AUDITOR_CROWN_APEX } : undefined;
    const built = chainGeometry(rig, spec, chain as ChainName, { apex });
    const mesh = new THREE.SkinnedMesh(built.geometry, built.slots.map((s) => slotMaterial(m, spec, s)));
    mesh.name = `${spec.id}.${chain}`;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.bind(rig.skeleton, new THREE.Matrix4());
    meshes.push(mesh);
    triangles += built.triangles;
  }

  // ---- the two thumbs ------------------------------------------------------
  for (const side of ['L', 'R'] as const) {
    const t = thumbGeometry(rig, side, { spread: spec.id === 'caller' });   // fig7: her split
    const mesh = new THREE.SkinnedMesh(t.geometry, slotMaterial(m, spec, 'skin'));
    mesh.name = `${spec.id}.thumb${side}`;
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    root.add(mesh);
    mesh.bind(rig.skeleton, new THREE.Matrix4());
    meshes.push(mesh);
    triangles += t.triangles;
  }

  // ---- §2.3's accessory table ---------------------------------------------
  //
  // HEAD ACCESSORIES HANG FROM THE HEAD CENTRE, not the bone (fig2; see `accessories.ts`).
  // `headCentre` sits at §2.2's centre +0.11 along the bone, scaled by the Auditor's bone-length
  // factor (1.04), and carries the head's two scales: X/Z by the RING factor §2.3 defends
  // (0.988 — his head is narrower than a uniform 1.047 would make it) and Y by the LENGTH
  // factor, so the hair shell and the visor stay fitted to his longer, narrower ovoid (the
  // visor's top lands flush with his crown, as auditor.svg draws it).
  const headLenK = spec.boneScale.head ?? 1;
  const headRingK = spec.id === 'auditor' ? AUDITOR_RING_SCALE.head : 1;
  const headCentre = new THREE.Object3D();
  headCentre.name = `${spec.id}.headCentre`;
  headCentre.position.set(0, HEAD_CENTRE_Y * headLenK, 0);
  headCentre.scale.set(headRingK, headLenK, headRingK);
  rig.bones.head.add(headCentre);

  /**
   * Accessories too thin for the inverted hull: a hull displaced 1.5 px lands IN FRONT of a
   * 4 mm brim or a 12 mm tube's own faces and paints it solid `#16112B` (the 1b-b art pass's
   * hull-on/hull-off pair). Their 65° edges and score lines carry the outline instead.
   */
  const thin = new Set<THREE.Mesh>();
  const addAccessory = (mesh: THREE.Mesh, parent: THREE.Object3D, slot: Slot, isThin = false) => {
    mesh.material = slotMaterial(m, spec, slot);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.name = `${spec.id}.${mesh.name}`;
    parent.add(mesh);
    accessories.push(mesh);
    if (isThin) thin.add(mesh);
    const idx = mesh.geometry.getIndex();
    triangles += idx ? idx.count / 3 : mesh.geometry.getAttribute('position').count / 3;
  };

  if (spec.id === 'caller') {
    addAccessory(hairMesh(), headCentre, 'hair');
    addAccessory(cupMesh(1), headCentre, 'accent');
    addAccessory(cupMesh(-1), headCentre, 'accent');
    addAccessory(bandMesh(), headCentre, 'shoes', true);   // §2.1: "band `outline`"
    // §1.3's P0 pen, in her right hand. kitA's desk.ts: "The PEN is not here … so it is fig's".
    addAccessory(penMesh(), rig.sockets['handR.pen'], 'top', true);
    addAccessory(penClipMesh(), rig.sockets['handR.pen'], 'accent', true);
  } else {
    addAccessory(cropMesh(), headCentre, 'hair');
    const visor = visorMesh();
    addAccessory(visor, headCentre, 'visor', true);
    // ERRATA 23:35: group 1 (brim underside + leading edge) prints the world ink over the card.
    visor.material = [visor.material as THREE.ShaderMaterial, m.make({
      lit: visorInkLit(spec.palette.visor, WORLD_INK_LINEAR),
      bite: SLOT_BITE[spec.id].visor,
      grain: GRAIN.figure,
      receiveShadow: false,
    })];
    addAccessory(noseMesh(), headCentre, 'skin');
    addAccessory(garterMesh(rig, 'L'), rig.bones.upperArmL, 'accent', true);
    addAccessory(garterMesh(rig, 'R'), rig.bones.upperArmR, 'accent', true);
    addAccessory(pencilMesh(), rig.sockets['head.ear.R'], 'accent', true);
  }
  // The pencil rides the head's ring factor, as before; the socket already carries the length.
  for (const a of accessories) if (a.parent === rig.sockets['head.ear.R']) a.scale.setScalar(headRingK);

  // ---- ERRATA 04:37: one skinned body, and layer 2 as ONE inverted hull -----
  //
  // See `body.ts`. The parts above stay in the graph as the authoring layer (every measurement
  // reads them by name) on a layer no camera renders; what draws is their bake, `<id>.body`,
  // and one hull over its solid range. Without the per-vertex program (`vertexInkMaterial` null:
  // `mat` rewrote an anchor) the parts draw as they always did, one hull each.
  let hullTriangles = 0;
  let body: THREE.SkinnedMesh | null = null;
  let merged: MergedBody | null = null;
  const bodyMaterial = vertexInkMaterial(slotMaterial(m, spec, 'skin'));
  if (bodyMaterial) {
    merged = mergeBody(rig, [
      ...meshes.map((mesh) => ({ mesh: mesh as THREE.Mesh, thin: false })),
      ...accessories.map((mesh) => ({ mesh, thin: thin.has(mesh) })),
    ]);
    body = new THREE.SkinnedMesh(merged.geometry, bodyMaterial);
    body.name = `${spec.id}.body`;
    body.castShadow = true;
    body.receiveShadow = false;
    body.frustumCulled = false;
    root.add(body);
    body.bind(rig.skeleton, new THREE.Matrix4());
    for (const part of [...meshes, ...accessories]) part.layers.set(PARTS_LAYER);

    // The hull's source is never added to the scene: `silhouetteFor` takes its geometry and
    // skeleton, and the geometry is the body's own buffers under a shorter draw range.
    const hullSrc = new THREE.SkinnedMesh(merged.hullGeometry);
    hullSrc.name = body.name;
    hullSrc.frustumCulled = false;
    hullSrc.bind(rig.skeleton, new THREE.Matrix4());
    const hull = silhouetteFor(hullSrc);
    root.add(hull);
    hulls.push(hull);
    hullTriangles = merged.hullTriangles;
  } else {
    for (const mesh of [...meshes, ...accessories.filter((a) => !thin.has(a))]) {
      const hidx = mesh.geometry.getIndex();
      hullTriangles += hidx ? hidx.count / 3 : mesh.geometry.getAttribute('position').count / 3;
      const hull = silhouetteFor(mesh as THREE.SkinnedMesh);
      mesh.parent!.add(hull);
      hull.scale.copy(mesh.scale);
      hulls.push(hull);
    }
  }

  // ---- layer 1: the 65° edge lines, CPU-skinned ---------------------------
  const edgePts: SkinPoint[] = [];
  let creaseMin = Infinity;
  let creaseMax = -Infinity;
  for (const mesh of meshes) {
    const { pts, stats } = edgePointsFor(mesh.geometry, FIGURE_EDGE_DEG);
    edgePts.push(...pts);
    for (const d of stats.dihedrals) {
      if (d > 1 && d < 85) { creaseMin = Math.min(creaseMin, d); creaseMax = Math.max(creaseMax, d); }
    }
  }
  // The accessories are rigid descendants of a bone (directly, through a socket, or through
  // `headCentre`), so their hard edges are skinned 1.0 to the nearest bone above them. The rig
  // is still in its BIND pose here (no `setRest` has run), so the accessory's own matrixWorld
  // IS its bind-space transform, whatever chain of Object3Ds carries it.
  const boneOf = new Map<THREE.Object3D, BoneName>(
    (Object.keys(rig.bones) as BoneName[]).map((b) => [rig.bones[b], b]),
  );
  for (const a of accessories) {
    const { pairs } = hardEdges(a.geometry, FIGURE_EDGE_DEG);
    const pos = a.geometry.getAttribute('position');
    let up: THREE.Object3D | null = a.parent;
    while (up && !boneOf.has(up)) up = up.parent;
    const bi = rig.boneIndex[up ? boneOf.get(up)! : 'head'];
    a.updateWorldMatrix(true, false);
    const bind = a.matrixWorld.clone();
    for (const [u, v] of pairs) {
      for (const i of [u, v]) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(bind);
        edgePts.push({ p, b1: bi, w1: 1, b2: bi, w2: 0 });
      }
    }
  }
  const edges = new SkinnedLines(edgePts, WIDTH.figure, `${spec.id}.edges`);
  root.add(edges.object);

  // ---- layer 3: the authored score lines ----------------------------------
  const score = new SkinnedLines(scorePoints(rig, spec, headCentre), WIDTH.figure, `${spec.id}.score`);
  root.add(score.object);

  // ---- state ---------------------------------------------------------------
  let rest: Pose = restFor(spec);
  const scheduled: Move[] = [];
  let T = 0;
  let driftOn = true;
  let driftYaw = 0;
  let driftPitch = 0;
  let driftRate = [0, 0] as [number, number];
  let returning = 0;
  const rand = mulberry32(spec.id === 'caller' ? 0x2171 : 0x5b55);
  // ERRATA 2026-12-05 15:40: the breathing idle (idle.ts), and the pose it leaves stale until a
  // drawn frame flushes it.
  const idle = createIdle(IDLE[spec.id]);
  let stale = false;
  /** `setTime` wrote the pose this frame: the frame's `update` need not mark it stale again. */
  let timed = false;
  /** The path clock moved since the last `update` (the settle starts when it stops). */
  let moved = false;
  let view: FigureView | null = null;
  /** The crown was out of the view when last looked at (`settling()` then asks no frames). */
  let offView = false;
  /** The path clock (and so the camera) moved since `offView` was looked at. */
  let offViewStale = true;
  let lod: 0 | 1 | 2 = 0;
  let doll: ReturnType<typeof createDoll> | null = null;
  let ikResidual = 0;
  /** The paper plane the writing wrist must stay above. `null` until `setWritePlane`. */
  let writePlaneY: number | null = null;
  let handFloorY: number | null = null;
  let elbowFloorY: number | null = null;
  const handPointsR = handLocalPoints(rig, meshes, 'handR');
  let wristSwivelDeg = 0;
  let restHand: { target: THREE.Vector3; minElbowY?: number } | null = null;
  let restPalmDeg: number | null = null;
  let restFlexDeg: number | null = null;
  const handPointsL = handLocalPoints(rig, meshes, 'handL');

  // §2.2's standing note "feet 0.22 apart" is NOT applied as an offset change: his thigh axes
  // sit flush with §2.0's hip width (auditor.svg note 8, cast.ts `AUDITOR_THIGH_X`), 0.1428 m
  // apart. ERRATA 23:36's contrapposto stride is a POSE (cast.ts `AUDITOR_STANCE_BONES`): heels
  // 0.22 m apart along his facing and 0.1828 m across, soles on y 0 through every move.
  // `figure.test.ts` measures both.

  /** The Euler half of a pose: root, every bone from rest ∘ moves, and (optionally) drift. */
  const poseEulers = (ev: ReturnType<typeof evalPose>, drift: boolean) => {
    rig.bones.root.position.set(rest.rootPos[0], rest.rootPos[1], rest.rootPos[2]);
    rig.bones.root.rotation.set(0, ev.rootYaw * DEG, 0);
    const idleNow = drift && driftOn ? idle.offsets() : null;

    // Clear, then write: a bone a move stopped driving must return to rest.
    for (const b of Object.keys(rig.bones) as BoneName[]) {
      if (b === 'root') continue;
      const e = ev.bones.get(b) ?? rest.bones[b] ?? [0, 0, 0];
      rig.bones[b].rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
    }

    // §2.4 rule 7's drift rides on top of the authored head pose.
    if (drift && driftOn && (driftYaw !== 0 || driftPitch !== 0)) {
      const h = rig.bones.head;
      h.rotation.y += driftYaw * DEG;
      h.rotation.x += driftPitch * DEG;
    }
    // ...and the breathing idle on top of both, at every T (idle.ts): additive Euler degrees.
    if (idleNow) {
      for (const [b, x, y, z] of idleNow.bones) {
        const r = rig.bones[b].rotation;
        r.set(r.x + x * DEG, r.y + y * DEG, r.z + z * DEG);
      }
    }

    root.updateMatrixWorld(true);
    // The standing sway: the whole body turns on its ankles, the feet stay flat (idle.ts).
    if (idleNow && idleNow.ankle !== 0) swayOnAnkles(rig.bones, idleNow.ankle * DEG);
  };

  /** The held resting left arm (fig2 + fig4): wrist on its target, elbow floor, palm down. */
  const holdRestHand = (hand: { target: THREE.Vector3; minElbowY?: number }) => {
    solveArmToWrist(rig, 'L', hand.target, hand.minElbowY);
    // fig4: and lay the mitten palm-down on the desk instead of on its edge (`rollPalmDown`),
    // its lowest point on the desk top rather than 19 mm over it (`flexToFloor`).
    rollPalmDown(rig, 'L');
    pronateInForearm(rig, 'L', PRONATE_K);
    restFlexDeg = flexToFloor(rig, 'L', handPointsL, HANDL_DESK_Y);
    restPalmDeg = palmFromDownDeg(rig, 'L');
    root.updateMatrixWorld(true);
  };

  // ERRATA 23:37 — the writing arm's swivel, rate-limited (see `SWIVEL_RATE_DEG_S`).
  const swivel = { dirty: true, a: 0, deg: null as Float64Array | null };
  const writingFloor = (margin: number): HandFloor | undefined => (handFloorY !== null
    ? {
      y: handFloorY + margin, points: handPointsR,
      elbowY: elbowFloorY === null ? undefined : elbowFloorY + margin,
    } : undefined);
  const buildSwivel = () => {
    swivel.dirty = false;
    swivel.deg = null;
    const writing = scheduled.filter((mv) => mv.ik?.chain === 'armR');
    if (handFloorY === null || writing.length === 0) return;
    const a = Math.min(...writing.map((mv) => mv.t0));
    const b = Math.max(...writing.map((mv) => mv.t1)) + SWIVEL_TAIL_S;
    const n = Math.ceil((b - a) * SWIVEL_HZ) + 1;
    const env = new Float64Array(n);
    const plane = writePlaneY === null ? undefined : writePlaneY + SWIVEL_MARGIN_M;
    for (let i = 0; i < n; i += 1) {
      const ev = evalPose(rest, scheduled, a + i / SWIVEL_HZ);
      const k = ev.ik.find((x) => x.chain === 'armR');
      if (!k) continue;
      poseEulers(ev, false);
      // Every least swivel of §2.5's script turns the elbow UP and OUT, one way (measured
      // −139.5° … 0°), so the envelope is taken on −deg; a positive one would be clipped to 0.
      env[i] = Math.max(0, -solveArmToTip(rig, 'R', k.move.ik!.target(k.t), undefined, plane,
        writingFloor(SWIVEL_MARGIN_M)).swivelDeg);
    }
    const step = SWIVEL_RATE_DEG_S / SWIVEL_HZ;
    for (let i = 1; i < n; i += 1) env[i] = Math.max(env[i], env[i - 1] - step);
    for (let i = n - 2; i >= 0; i -= 1) env[i] = Math.max(env[i], env[i + 1] - step);
    swivel.a = a;
    swivel.deg = env;
  };
  const swivelAt = (t: number): number | undefined => {
    const d = swivel.deg;
    if (!d) return undefined;
    const x = (t - swivel.a) * SWIVEL_HZ;
    if (x < 0 || x > d.length - 1) return undefined;
    const i = Math.min(Math.floor(x), d.length - 2);
    const f = x - i;
    return -(d[i] * (1 - f) + d[i + 1] * f);
  };
  const invalidate = () => { swivel.dirty = true; };

  const apply = () => {
    if (swivel.dirty) buildSwivel();
    const ev = evalPose(rest, scheduled, T);
    restPalmDeg = null;
    restFlexDeg = null;

    poseEulers(ev, true);

    // The IK runs after the Eulers, because it needs the torso's final transform.
    for (const { chain, move, t } of ev.ik) {
      const side = chain === 'armL' ? 'L' : 'R';
      const target = move.ik!.target(t);
      // The writing arm carries the paper plane; the mug arm (armL) does not — its target is
      // the wrist's own point, 22 cm above the desk, and it has no hand frame to swivel.
      const floor = chain === 'armR' ? writingFloor(0) : undefined;
      // fig5 (ERRATA 03:39): a track with a `grip` carries a hand-local point at a world hand
      // orientation (the mug on its socket, upright) instead of the pen tip on the writing wrist.
      const grip = (move.ik as EasedIKTrack).grip;
      const res = grip
        ? solveArmToGrip(rig, side, target, [grip.local[0], grip.local[1], grip.local[2]], grip.quat, grip.minElbowY)
        : solveArmToTip(rig, side, target, undefined,
          chain === 'armR' ? writePlaneY ?? undefined : undefined, floor,
          chain === 'armR' ? swivelAt(T) : undefined);
      if (chain === 'armR') { ikResidual = res.residual; wristSwivelDeg = res.swivelDeg; }
      // A later euler move on one of the chain's bones wins over the solve (the pen-to-rest).
      // Its Euler is `rest ∘ move`, and `seatedRest` stored the solved wrist AS the rest, so the
      // move starts on the hand the pen was written with and turns it about the forearm's X.
      for (const b of ev.ikOverride) {
        const e = ev.bones.get(b);
        if (e) rig.bones[b].rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
      }
      root.updateMatrixWorld(true);
      // ERRATA 23:37: an eased IK move starts FROM the held resting arm (the mug lift).
      const w = THREE.MathUtils.smoothstep(t, move.t0, move.t1);
      if (restHand && (move.ik as EasedIKTrack).easeFromRest && w < 1) {
        const chainBones = side === 'L'
          ? (['upperArmL', 'forearmL', 'handL'] as const) : (['upperArmR', 'forearmR', 'handR'] as const);
        const solved = chainBones.map((b) => rig.bones[b].quaternion.clone());
        for (const b of chainBones) {
          const e = ev.bones.get(b) ?? rest.bones[b] ?? [0, 0, 0];
          rig.bones[b].rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
        }
        root.updateMatrixWorld(true);
        holdRestHand(restHand);
        chainBones.forEach((b, i) => rig.bones[b].quaternion.slerp(solved[i], w));
        root.updateMatrixWorld(true);
      }
    }

    // The resting left hand, held (fig2). Only while no IK move has taken `armL` and no euler
    // move drives its bones, so §2.5's mug lift and every authored arm move still win.
    if (restHand && !ev.ik.some((k) => k.chain === 'armL')
      && !scheduled.some((mv) => T >= mv.t0 && mv.bones
        && (mv.bones.upperArmL || mv.bones.forearmL || mv.bones.handL))) {
      holdRestHand(restHand);
    }

    rig.skeleton.update();
    edges.refresh(rig);
    score.refresh(rig);
  };

  /**
   * The settle's speed at the drawing camera (idle.ts, asked on every update with no settle under
   * way: a settle starts at it and the lean parks by it between holds): SETTLE.pxPerS over the crown's px per
   * degree of this figure's lean — the turn on the ankles (about the line through both, as
   * `swayOnAnkles` turns him) and the settle's bones (an X weight turns about the parent's X, the
   * way an Euler's first axis composes; Y and Z about the bone's own). Null without a view or with
   * the crown out of it: idle.ts then takes its band's floor.
   */
  const settleRate = (): number | null => {
    if (!view) return null;
    const st = IDLE[spec.id].settle;
    // getWorldPosition refreshes each chain from the root: the pose last applied, no new solve.
    rig.sockets['head.top'].getWorldPosition(_top);
    _disp.set(0, 0, 0);
    if (st.ankle !== 0) {
      rig.bones.footL.getWorldPosition(_dir);
      rig.bones.footR.getWorldPosition(_piv);
      _dir.sub(_piv);
      if (_dir.lengthSq() > 1e-8) {
        _dir.normalize().cross(_arm.subVectors(_top, _piv));
        _disp.addScaledVector(_dir, st.ankle);
      }
    }
    for (const [name, w] of Object.entries(st.bones) as Array<[BoneName, Vec3]>) {
      const b = rig.bones[name];
      b.getWorldPosition(_piv);
      _arm.subVectors(_top, _piv);
      for (let k = 0; k < 3; k += 1) {
        if (w[k] === 0) continue;
        if (k === 0 && b.parent) b.parent.getWorldQuaternion(_qAx); else b.getWorldQuaternion(_qAx);
        _dir.set(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0).applyQuaternion(_qAx).cross(_arm);
        _disp.addScaledVector(_dir, w[k]);
      }
    }
    // 10° of lean, linear, measured on screen and divided back: px per degree.
    _tip.copy(_top).addScaledVector(_disp, 10 * DEG);
    const a = view(_top);
    const b = view(_tip);
    offView = !a;
    offViewStale = false;
    if (!a || !b) return null;
    const pxPerDeg = Math.hypot(b[0] - a[0], b[1] - a[1]) / 10;
    return pxPerDeg > 1e-6 ? SETTLE.pxPerS / pxPerDeg : null;
  };

  const figure: PaperFigure = {
    spec,
    root,
    bones: rig.bones,
    sockets: rig.sockets,
    rig,
    get moves() { return scheduled; },
    get triangles() { return triangles; },
    // Exact since fig2: the thin accessories carry no hull, so this is no longer `× 2`.
    get trianglesWithHull() { return triangles + hullTriangles; },
    get scoreSegments() { return score.segments; },
    get edgeSegments() { return edges.segments; },
    get ikResidual() { return ikResidual; },
    get body() { return body; },
    get parts() { return merged ? merged.parts : []; },
    /** The crease-angle range the 65° edge pass measured — §1.7's "a hex crease is 60°". */
    creaseRange() { return [creaseMin, creaseMax] as [number, number]; },

    setWritePlane(y) { writePlaneY = y; invalidate(); apply(); },
    setHandFloor(y) { handFloorY = y; invalidate(); apply(); },
    get handFloorY() { return handFloorY; },
    setElbowFloor(y) { elbowFloorY = y; invalidate(); apply(); },
    get elbowFloorY() { return elbowFloorY; },
    get handPointsR() { return handPointsR; },
    get restPalmDeg() { return restPalmDeg; },
    get restFlexDeg() { return restFlexDeg; },
    setRestHand(target, minElbowY) {
      restHand = target ? { target: target.clone(), minElbowY } : null;
      apply();
    },
    get writePlaneY() { return writePlaneY; },
    get wristSwivelDeg() { return wristSwivelDeg; },

    setRest(p) { rest = p; invalidate(); apply(); },

    /**
     * §2.4 rule 9's invariant, enforced per (bone, AXIS) and not per bone. A per-bone test
     * would reject §2.5's own Auditor script, whose startle is an additive chest X over a
     * chest Y cascade — rule 9 permits exactly that and `moves.ts` documents the one case.
     */
    schedule(moves) {
      const all = [...scheduled, ...moves];
      const bad = axisOverlaps(all);
      if (bad.length > 0) {
        const [a, b, bone, axis] = bad[0];
        throw new Error(
          `figure(${spec.id}).schedule: '${a}' overlaps '${b}' on bone '${bone}' axis `
          + `${'XYZ'[axis]} — DESIGN §2.4 rule 9 allows a shared bone only on different axes`,
        );
      }
      scheduled.push(...moves);
      invalidate();
      apply();
    },

    setTime(t) {
      if (t !== T) moved = true;
      T = t; apply(); stale = false; timed = true;
    },

    /**
     * §2.4 rule 7, wall clock: "During holds only (no authored move active on that figure
     * within ±0.5 s), the head yaw/pitch random-walks at 0.3–1.0°/s, bounded ±2° around the
     * authored pose. It returns to 0 offset over 0.6 s when a move starts."
     */
    update(dtWall) {
      if (!driftOn) return false;
      // The breathing idle runs at every T; the pose is written by `flush()` on a drawn frame. On a
      // frame whose `setTime` already wrote it (a scroll), that pose stands: it is one frame of the
      // idle behind, and the figure is not solved twice.
      if (moved) offViewStale = true;
      idle.advance(dtWall, !moved, settleRate);
      moved = false;
      if (timed) timed = false; else stale = true;
      const hold = scheduled.every((mv) => T < mv.t0 - DRIFT.guardS || T > mv.t1 + DRIFT.guardS);
      if (hold) {
        returning = 0;
        for (const i of [0, 1] as const) {
          // Re-roll the rate occasionally so the walk is not a straight line.
          if (rand() < dtWall * 1.5 || driftRate[i] === 0) {
            const mag = DRIFT.minDegPerS + rand() * (DRIFT.maxDegPerS - DRIFT.minDegPerS);
            driftRate[i] = (rand() < 0.5 ? -1 : 1) * mag;
          }
        }
        driftYaw = THREE.MathUtils.clamp(driftYaw + driftRate[0] * dtWall, -DRIFT.boundDeg, DRIFT.boundDeg);
        driftPitch = THREE.MathUtils.clamp(driftPitch + driftRate[1] * dtWall, -DRIFT.boundDeg, DRIFT.boundDeg);
      } else if (driftYaw !== 0 || driftPitch !== 0) {
        returning += dtWall;
        const k = Math.min(1, returning / DRIFT.returnS);
        driftYaw *= 1 - k;
        driftPitch *= 1 - k;
        if (k >= 1) { driftYaw = 0; driftPitch = 0; }
      }
      return true;
    },

    flush() {
      if (!stale) return false;
      stale = false;
      apply();
      return true;
    },

    idleState() { return idle.state(); },

    setView(v) { view = v; offView = false; offViewStale = true; },

    settling() {
      if (!driftOn || !idle.settling()) return false;
      if (offViewStale && view) {
        // a scroll moved the camera since the settle last asked: look again (one projection)
        rig.sockets['head.top'].getWorldPosition(_top);
        offView = !view(_top);
        offViewStale = false;
      }
      return !offView;
    },

    setDrift(on) {
      driftOn = on;
      if (!on) { driftYaw = 0; driftPitch = 0; driftRate = [0, 0]; stale = false; apply(); }
    },

    /** §2.3's LOD: L1 drops the score lines and the hull, L2 swaps to the doll cut-out. */
    prepareDoll() {
      if (doll) return;
      doll = createDoll(spec.id === 'caller' ? 'A' : 'B', m);
      rig.bones.root.add(doll.root);
      doll.root.visible = lod === 2;
    },

    setLod(level) {
      lod = level;
      score.object.visible = level < 1;
      for (const h of hulls) h.visible = level < 1;
      edges.object.visible = level < 2;
      if (body) body.visible = level < 2;
      for (const mesh of meshes) mesh.visible = level < 2;
      for (const a of accessories) a.visible = level < 2;
      if (level === 2) {
        if (!doll) {
          doll = createDoll(spec.id === 'caller' ? 'A' : 'B', m);
          rig.bones.root.add(doll.root);
        }
        doll.root.visible = true;
      } else if (doll) {
        doll.root.visible = false;
      }
    },

    attach(obj, socket: SocketName) { rig.sockets[socket].add(obj); },

    activeAt(t) {
      return scheduled.filter((mv) => t >= mv.t0 && t <= mv.t1).map((mv) => mv.id);
    },

    penTip(out = new THREE.Vector3()) {
      rig.sockets['handR.pen'].updateWorldMatrix(true, false);
      return out.setFromMatrixPosition(rig.sockets['handR.pen'].matrixWorld);
    },

    driftOffset() { return [driftYaw, driftPitch]; },

    dispose() {
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const a of accessories) a.geometry.dispose();
      merged?.geometry.dispose();
      merged?.hullGeometry.dispose();
      bodyMaterial?.dispose();
      edges.dispose();
      score.dispose();
      doll?.dispose();
      root.clear();
      scheduled.length = 0;
      void lod;
    },
  };

  figure.setRest(rest);
  return figure;
};
