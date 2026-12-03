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
 * A chain's geometry is grouped by slot, so one `SkinnedMesh` draws as one call per slot it
 * contains and the nine inks cost at most nine.
 *
 * THE OUTLINE STACK, in §2.3's own order: (1) edge lines at 65°, 1.2 device px, CPU-skinned in
 * `lines.ts`; (2) one inverted hull per mesh from `mat`'s `silhouetteFor`, `renderOrder −1`;
 * (3) the authored score lines, one merged `LineSegments2` per figure, 148 segments on the
 * Caller and 206 on the Auditor — the counts §2.3 tabulates, built from the ring and arc
 * helpers so the count is a property of the data and not a comment.
 */
import * as THREE from 'three';
import { GRAIN } from '../materials/InkPaperMaterial';
import { silhouetteFor } from '../materials/Silhouette';
import { WIDTH } from '../materials/EdgeLines';
import type {
  BoneName, CreateFigure, Figure, FigureSpec, Mats, Move, Pose, SocketName,
} from '../types';
import { SLOT_BITE, SLOT_SHADE, type Slot, radiusAt, restFor } from './cast';
import { CHAIN_NAMES, DEG, type ChainName, type Rig, createRig } from './rig';
import { chainGeometry, thumbGeometry } from './skin';
import {
  FIGURE_EDGE_DEG, SkinnedLines, arcPoints, edgePointsFor, hardEdges, ringPoints, runPoints,
  type SkinPoint,
} from './lines';
import {
  BAND, CUP, GARTER, bandMesh, cupMesh, garterMesh, hairMesh, noseMesh, pencilMesh, visorMesh,
} from './accessories';
import { evalPose } from './pose';
import { axisOverlaps } from './moves';
import { solveArmToTip, solveArmToWrist } from './ik';
import { HOVER_H, padLines, penTrack } from './pen';
import { createDoll } from './dolls';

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
  /** Head drift's current offset, degrees [yaw, pitch]. 0 under `setDrift(false)`. */
  driftOffset(): [number, number];
  /** min and max measured dihedral on the hex tubes, degrees. §1.7's 60° crease. */
  creaseRange(): [number, number];
  /**
   * The world y the WRITING wrist must stay above — the paper's own plane. `seatedRest` sets
   * it from the pad matrix it is already given; `null` turns the constraint off and restores
   * §2.6's pole-only solve, which puts her hand inside the desk (see `ik.ts`).
   */
  setWritePlane(y: number | null): void;
  readonly writePlaneY: number | null;
  /** Degrees of swivel the constraint added at the current T. 0 when it was not needed. */
  readonly wristSwivelDeg: number;
}

const slotMaterial = (m: Mats, spec: FigureSpec, slot: Slot): THREE.ShaderMaterial => m.make({
  lit: spec.palette[slot],
  shade: SLOT_SHADE[spec.id][slot],
  bite: SLOT_BITE[spec.id][slot],
  grain: GRAIN.figure,
  receiveShadow: false,
});

/** §2.3's score-line table, with §2.3's own segment counts. */
function scorePoints(rig: Rig, spec: FigureSpec): SkinPoint[] {
  const pts: SkinPoint[] = [];
  const r = (b: Exclude<BoneName, 'root'>, t: number): number => radiusAt(spec.rings[b]!, t);
  const k = spec.boneScale.head ?? 1;

  if (spec.id === 'caller') {
    // "Collar ring at chest 85 % (r 0.176)" — 24.
    pts.push(...ringPoints(rig, 'chest', 0.85, 0.176, 24));
    // "cuff rings at forearm 92 %, both arms" — 24 each.
    pts.push(...ringPoints(rig, 'forearmL', 0.92, r('forearmL', 0.92) + 0.001, 24));
    pts.push(...ringPoints(rig, 'forearmR', 0.92, r('forearmR', 0.92) + 0.001, 24));
    // "fringe arc across the head front at head-local y +0.052, x −0.082 → +0.082" — 16.
    pts.push(...arcPoints(
      rig, 'head',
      new THREE.Vector3(-0.082 * k, 0.052 * k, 0.062 * k),
      new THREE.Vector3(0.082 * k, 0.052 * k, 0.062 * k),
      16, 0.012 * k,
    ));
    // "headphone band arc" — 12.
    pts.push(...arcPoints(
      rig, 'head',
      new THREE.Vector3(-BAND.major * k, CUP.y * k, 0),
      new THREE.Vector3(BAND.major * k, CUP.y * k, 0),
      12, 0,
    ));
    // "sweater hem ring at pelvis 30 %" — 48.
    pts.push(...ringPoints(rig, 'pelvis', 0.30, r('pelvis', 0.30) + 0.002, 48));
    return pts;
  }

  // "Visor brim front edge" — 24.
  {
    const bi = rig.boneIndex.head;
    rig.bones.head.updateWorldMatrix(true, false);
    const m = rig.bones.head.matrixWorld;
    const n = 24;
    const rOut = 0.204 * k;        // visor outer 0.104 + brim 0.100
    const yBrim = (0.044 / 2) * k;
    for (let i = 0; i < n; i += 1) {
      const a0 = -Math.PI / 2 + (i / n) * Math.PI;
      const a1 = -Math.PI / 2 + ((i + 1) / n) * Math.PI;
      const at = (a: number) => new THREE.Vector3(
        Math.cos(a) * rOut, -yBrim - 0.100 * Math.tan(15 * DEG) * k, Math.sin(a) * rOut,
      ).applyMatrix4(m);
      pts.push({ p: at(a0), b1: bi, w1: 1, b2: bi, w2: 0 });
      pts.push({ p: at(a1), b1: bi, w1: 1, b2: bi, w2: 0 });
    }
  }
  // "waistcoat hem ring at pelvis 45 %" — 46.
  pts.push(...ringPoints(rig, 'pelvis', 0.45, r('pelvis', 0.45) + 0.002, 46));
  // "waistcoat front: 2 vertical strokes 0.055 apart from chest 20 % to pelvis 45 %" — 8 each.
  {
    rig.bones.chest.updateWorldMatrix(true, false);
    rig.bones.pelvis.updateWorldMatrix(true, false);
    const top = new THREE.Vector3(0, rig.segment.chest.len * 0.20, 0).applyMatrix4(rig.bones.chest.matrixWorld);
    const bot = new THREE.Vector3(0, rig.segment.pelvis.len * 0.45, 0).applyMatrix4(rig.bones.pelvis.matrixWorld);
    for (const dx of [-0.0275, 0.0275]) {
      const a = top.clone(); a.x += dx; a.z += r('chest', 0.20) * 0.92;
      const b = bot.clone(); b.x += dx; b.z += r('pelvis', 0.45) * 0.92;
      pts.push(...runPoints(rig, ['chest', 'spine', 'pelvis'], a, b, 8));
    }
  }
  // "sleeve-garter rings at upperArm 78 %, both arms" — 24 each.
  pts.push(...ringPoints(rig, 'upperArmL', GARTER.at, r('upperArmL', GARTER.at) + GARTER.tube, 24));
  pts.push(...ringPoints(rig, 'upperArmR', GARTER.at, r('upperArmR', GARTER.at) + GARTER.tube, 24));
  // "collar ring at chest 88 %" — 24.
  pts.push(...ringPoints(rig, 'chest', 0.88, r('chest', 0.88) + 0.002, 24));
  // "cuff rings at forearm 94 %" — 24 each.
  pts.push(...ringPoints(rig, 'forearmL', 0.94, r('forearmL', 0.94) + 0.001, 24));
  pts.push(...ringPoints(rig, 'forearmR', 0.94, r('forearmR', 0.94) + 0.001, 24));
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
 * The left target is 533.6 mm from his/her left shoulder against a 520 mm two-bone reach, so
 * that arm clamps 13.6 mm short with the elbow locked — §2.2's own number, reported in the
 * result with the right arm's.
 */
export function seatedRest(fig: PaperFigure, padMatrix: THREE.Matrix4): Pose {
  const base = restFor(fig.spec);
  fig.setRest(base);
  const rig = fig.rig;

  // THE PAPER PLANE, read out of the matrix the caller already hands us: the pad's own origin
  // in world space is `(0, 0, 0)` in pad space, and its h = 0 IS the writing surface, so this
  // is `PAD_TOP_Y` without `figure/*` importing `kit/desk.ts` for it.
  //
  // The floor is that plane EXACTLY, which is the constraint as it was filed: the wrist ORIGIN
  // stays above the paper. The hand is a tube around that origin, §2.3's `handR` ring radius
  // 0.026–0.034 m, so on the bare plane its lower surface can still sit up to 34 mm under the
  // paper. Raising the floor by that radius does work and costs 17° more swivel (max |swivel|
  // 69.895° instead of 53.312°, elbow y 0.873 instead of 0.838) — measured, not guessed — but
  // whether the hand should REST on the paper or hover at the origin is a §2.6 question and
  // wants an eye on the frame, so it is reported rather than chosen here. One `+ handR` on
  // this line is the whole change if the answer is yes.
  const planeY = new THREE.Vector3(0, 0, 0).applyMatrix4(padMatrix).y;
  fig.setWritePlane(planeY);

  const track = penTrack(padLines(), 0, padMatrix);
  const hover = track.target(-1);        // before the first stroke: above line 1's start
  const right = solveArmToTip(rig, 'R', hover, undefined, planeY);
  const left = solveArmToWrist(rig, 'L', new THREE.Vector3(-8.20, 0.77, 8.92));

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
  const planeY = new THREE.Vector3(0, 0, 0).applyMatrix4(padMatrix).y;
  const track = penTrack(padLines(), 0, padMatrix);
  const right = solveArmToTip(fig.rig, 'R', track.target(-1), undefined, planeY);
  const left = solveArmToWrist(fig.rig, 'L', new THREE.Vector3(-8.20, 0.77, 8.92));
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
    const built = chainGeometry(rig, spec, chain as ChainName);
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
    const t = thumbGeometry(rig, side);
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
  const addAccessory = (mesh: THREE.Mesh, bone: BoneName, slot: Slot) => {
    mesh.material = slotMaterial(m, spec, slot);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.name = `${spec.id}.${mesh.name}`;
    rig.bones[bone].add(mesh);
    accessories.push(mesh);
    const idx = mesh.geometry.getIndex();
    triangles += idx ? idx.count / 3 : mesh.geometry.getAttribute('position').count / 3;
  };

  if (spec.id === 'caller') {
    addAccessory(hairMesh(), 'head', 'hair');
    addAccessory(cupMesh(1), 'head', 'accent');
    addAccessory(cupMesh(-1), 'head', 'accent');
    addAccessory(bandMesh(), 'head', 'shoes');     // §2.1: "band `outline`" — the shoes' ink
  } else {
    addAccessory(visorMesh(), 'head', 'visor');
    addAccessory(noseMesh(), 'head', 'skin');
    addAccessory(garterMesh(rig, 'L'), 'upperArmL', 'accent');
    addAccessory(garterMesh(rig, 'R'), 'upperArmR', 'accent');
    const pencil = pencilMesh();
    rig.sockets['head.ear.R'].add(pencil);
    pencil.material = slotMaterial(m, spec, 'accent');
    pencil.castShadow = true;
    pencil.receiveShadow = false;
    accessories.push(pencil);
    const pidx = pencil.geometry.getIndex();
    triangles += pidx ? pidx.count / 3 : pencil.geometry.getAttribute('position').count / 3;
  }

  // Accessory scale: §2.3's accessory numbers are the Caller's, so the Auditor's ride his
  // head factor — the one §2.3 defends at 0.988, not the bone-length 1.04.
  const headK = spec.id === 'auditor' ? 0.988 : 1;
  for (const a of accessories) if (a.parent === rig.bones.head || a.parent === rig.sockets['head.ear.R']) a.scale.setScalar(headK);

  // ---- layer 2: the inverted hulls ----------------------------------------
  for (const mesh of [...meshes, ...accessories]) {
    const hull = silhouetteFor(mesh as THREE.SkinnedMesh);
    mesh.parent!.add(hull);
    hull.scale.copy(mesh.scale);
    hulls.push(hull);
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
  // The accessories are rigid children of a bone, so their hard edges are skinned 1.0 to it.
  for (const a of accessories) {
    const { pairs } = hardEdges(a.geometry, FIGURE_EDGE_DEG);
    const pos = a.geometry.getAttribute('position');
    const boneName = (Object.keys(rig.bones) as BoneName[]).find((b) => rig.bones[b] === a.parent
      || rig.bones[b] === a.parent?.parent) ?? 'head';
    const bi = rig.boneIndex[boneName];
    a.updateMatrix();
    const toBone = a.matrix.clone();
    const bindBone = rig.bones[boneName].matrixWorld.clone();
    for (const [u, v] of pairs) {
      for (const i of [u, v]) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(toBone).applyMatrix4(bindBone);
        edgePts.push({ p, b1: bi, w1: 1, b2: bi, w2: 0 });
      }
    }
  }
  const edges = new SkinnedLines(edgePts, WIDTH.figure, `${spec.id}.edges`);
  root.add(edges.object);

  // ---- layer 3: the authored score lines ----------------------------------
  const score = new SkinnedLines(scorePoints(rig, spec), WIDTH.figure, `${spec.id}.score`);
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
  let lod: 0 | 1 | 2 = 0;
  let doll: ReturnType<typeof createDoll> | null = null;
  let ikResidual = 0;
  /** The paper plane the writing wrist must stay above. `null` until `setWritePlane`. */
  let writePlaneY: number | null = null;
  let wristSwivelDeg = 0;

  // §2.2's standing note "feet 0.22 apart" is NOT applied as a pose change: §2.2's own thigh
  // offset ±0.085 scaled by his 1.19 already puts his feet 0.2023 m apart, and moving a bone
  // off its tabled rest offset would move `auditor.head`, which `core` aliases. The 18 mm is
  // reported, not patched. `figure.test.ts` measures the gap.

  const apply = () => {
    const ev = evalPose(rest, scheduled, T);

    rig.bones.root.position.set(rest.rootPos[0], rest.rootPos[1], rest.rootPos[2]);
    rig.bones.root.rotation.set(0, ev.rootYaw * DEG, 0);

    // Clear, then write: a bone a move stopped driving must return to rest.
    for (const b of Object.keys(rig.bones) as BoneName[]) {
      if (b === 'root') continue;
      const e = ev.bones.get(b) ?? rest.bones[b] ?? [0, 0, 0];
      rig.bones[b].rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
    }

    // §2.4 rule 7's drift rides on top of the authored head pose.
    if (driftOn && (driftYaw !== 0 || driftPitch !== 0)) {
      const h = rig.bones.head;
      h.rotation.y += driftYaw * DEG;
      h.rotation.x += driftPitch * DEG;
    }

    root.updateMatrixWorld(true);

    // The IK runs after the Eulers, because it needs the torso's final transform.
    for (const { chain, move, t } of ev.ik) {
      const side = chain === 'armL' ? 'L' : 'R';
      const target = move.ik!.target(t);
      // The writing arm carries the paper plane; the mug arm (armL) does not — its target is
      // the wrist's own point, 22 cm above the desk, and it has no hand frame to swivel.
      const res = solveArmToTip(rig, side, target, undefined,
        chain === 'armR' ? writePlaneY ?? undefined : undefined);
      if (chain === 'armR') { ikResidual = res.residual; wristSwivelDeg = res.swivelDeg; }
      // A later euler move on one of the chain's bones wins over the solve (the pen-to-rest).
      for (const b of ev.ikOverride) {
        const e = ev.bones.get(b);
        if (e) rig.bones[b].rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
      }
      root.updateMatrixWorld(true);
    }

    rig.skeleton.update();
    edges.refresh(rig);
    score.refresh(rig);
  };

  const figure: PaperFigure = {
    spec,
    root,
    bones: rig.bones,
    sockets: rig.sockets,
    rig,
    get moves() { return scheduled; },
    get triangles() { return triangles; },
    get trianglesWithHull() { return triangles * 2; },
    get scoreSegments() { return score.segments; },
    get edgeSegments() { return edges.segments; },
    get ikResidual() { return ikResidual; },
    /** The crease-angle range the 65° edge pass measured — §1.7's "a hex crease is 60°". */
    creaseRange() { return [creaseMin, creaseMax] as [number, number]; },

    setWritePlane(y) { writePlaneY = y; apply(); },
    get writePlaneY() { return writePlaneY; },
    get wristSwivelDeg() { return wristSwivelDeg; },

    setRest(p) { rest = p; apply(); },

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
      apply();
    },

    setTime(t) { T = t; apply(); },

    /**
     * §2.4 rule 7, wall clock: "During holds only (no authored move active on that figure
     * within ±0.5 s), the head yaw/pitch random-walks at 0.3–1.0°/s, bounded ±2° around the
     * authored pose. It returns to 0 offset over 0.6 s when a move starts."
     */
    update(dtWall) {
      if (!driftOn) return false;
      const hold = scheduled.every((mv) => T < mv.t0 - DRIFT.guardS || T > mv.t1 + DRIFT.guardS);
      const before = [driftYaw, driftPitch] as const;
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
      const moved = driftYaw !== before[0] || driftPitch !== before[1];
      if (moved) apply();
      return moved;
    },

    setDrift(on) {
      driftOn = on;
      if (!on) { driftYaw = 0; driftPitch = 0; driftRate = [0, 0]; apply(); }
    },

    /** §2.3's LOD: L1 drops the score lines and the hull, L2 swaps to the doll cut-out. */
    setLod(level) {
      lod = level;
      score.object.visible = level < 1;
      for (const h of hulls) h.visible = level < 1;
      edges.object.visible = level < 2;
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
