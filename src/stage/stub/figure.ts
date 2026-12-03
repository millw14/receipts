/**
 * src/stage/stub/figure.ts — compiling no-ops for `fig`'s five exports. Owner `core`.
 *
 * The SKELETON is real: DESIGN §2.2's rest-offset table, built as a parented Object3D
 * hierarchy with the seven real sockets at their real local offsets, scaled per bone by
 * `spec.boneScale`. That is the part other owners depend on — `road` attaches the phone to
 * `handR.phone` and `core`'s world stub aliases `auditor.head`, so those transforms have to
 * be where DESIGN puts them. What is missing is the SKIN (§2.3's hex tubes), the move
 * evaluation and the IK: `setTime` holds the rest pose and `solveTwoBone` returns identity,
 * so a stubbed arm stays at rest rather than reaching somewhere plausible but wrong.
 */
import * as THREE from 'three';
import type {
  BoneName, CreateDoll, CreateFigure, DollProp, Figure, FigureSpec, IKTrack, Move, PenTrack, Pose,
  SocketName, SolveTwoBone, TravelTime, Vec3,
} from '../types';
import { stubProp } from './prop';

/** DESIGN §2.0: one head-height, in metres. */
export const HH = { caller: 0.240, auditor: 0.2514 } as const;

/** DESIGN §2.2's rest offsets, in metres, for the CALLER. `spec.boneScale` scales each. */
export const REST_OFFSET: Record<Exclude<BoneName, 'root'>, Vec3> = {
  pelvis: [0, 0.92, 0],       // 0.52 seated — `seated` picks it below
  spine: [0, 0.10, 0],
  chest: [0, 0.20, 0],
  neck: [0, 0.20, 0],
  head: [0, 0.09, 0],
  clavL: [0.04, 0.16, 0],
  clavR: [-0.04, 0.16, 0],
  upperArmL: [0.15, 0, 0],
  upperArmR: [-0.15, 0, 0],
  forearmL: [0, -0.28, 0],
  forearmR: [0, -0.28, 0],
  handL: [0, -0.24, 0],
  handR: [0, -0.24, 0],
  thighL: [0.085, -0.04, 0],
  thighR: [-0.085, -0.04, 0],
  shinL: [0, -0.42, 0],
  shinR: [0, -0.42, 0],
  footL: [0, -0.42, 0],
  footR: [0, -0.42, 0],
};

/** DESIGN §2.2: the seated pelvis sits at 0.52 instead of 0.92. */
export const PELVIS_SEATED_Y = 0.52;

const PARENT: Record<Exclude<BoneName, 'root'>, BoneName> = {
  pelvis: 'root', spine: 'pelvis', chest: 'spine', neck: 'chest', head: 'neck',
  clavL: 'chest', clavR: 'chest',
  upperArmL: 'clavL', upperArmR: 'clavR',
  forearmL: 'upperArmL', forearmR: 'upperArmR',
  handL: 'forearmL', handR: 'forearmR',
  thighL: 'pelvis', thighR: 'pelvis',
  shinL: 'thighL', shinR: 'thighR',
  footL: 'shinL', footR: 'shinR',
};

const BONE_ORDER = Object.keys(PARENT) as Array<Exclude<BoneName, 'root'>>;

/** DESIGN §2.2's socket offsets, local to their bone, in metres. */
const SOCKET: Record<SocketName, { bone: BoneName; at: Vec3 }> = {
  'head.top': { bone: 'head', at: [0, 0.24, 0] },
  'head.eyes': { bone: 'head', at: [0, 0.06, 0.08] },
  'head.ear.R': { bone: 'head', at: [-0.085, 0.04, 0] },
  'handR.pen': { bone: 'handR', at: [0, -0.12, 0.02] },
  'handR.phone': { bone: 'handR', at: [0, -0.09, 0.03] },
  'handL.mug': { bone: 'handL', at: [0, -0.09, 0.03] },
  'chest.pocket': { bone: 'chest', at: [-0.09, 0.10, 0.06] },
};

const DEG = Math.PI / 180;

export const createFigure: CreateFigure = (spec, m) => {
  const root = new THREE.Object3D();
  root.name = `${spec.id}.root`;

  const bones = { root } as Record<BoneName, THREE.Object3D>;
  for (const b of BONE_ORDER) {
    const o = new THREE.Object3D();
    o.name = `${spec.id}.${b}`;
    const k = spec.boneScale[b] ?? 1;
    const off = REST_OFFSET[b];
    const y = b === 'pelvis' && spec.seated ? PELVIS_SEATED_Y : off[1];
    o.position.set(off[0] * k, y * k, off[2] * k);
    bones[PARENT[b]].add(o);
    bones[b] = o;
  }

  const sockets = {} as Record<SocketName, THREE.Object3D>;
  for (const name of Object.keys(SOCKET) as SocketName[]) {
    const { bone, at } = SOCKET[name];
    const o = new THREE.Object3D();
    o.name = `${spec.id}.${name}`;
    const k = spec.boneScale[bone] ?? 1;
    o.position.set(at[0] * k, at[1] * k, at[2] * k);
    bones[bone].add(o);
    sockets[name] = o;
  }

  // One box per figure so a stubbed figure is visible in /dev/stage. The real build is
  // DESIGN §2.3's skinned hex tubes with ring radii from `spec.rings`.
  const hh = spec.headHeight;
  const crown = hh * (spec.id === 'caller' ? 6.75 : 7.40);
  const shoulderW = hh * (spec.id === 'caller' ? 1.58 : 1.59);
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(shoulderW, crown, shoulderW * 0.42),
    m.make({ lit: spec.palette.top, bite: 0.55, receiveShadow: false }),
  );
  body.name = `${spec.id}.stub`;
  body.position.set(0, crown / 2, 0);
  body.castShadow = true;
  root.add(body);

  let rest: Pose | null = null;
  const scheduled: Move[] = [];
  let drift = false;
  let lod: 0 | 1 | 2 = 0;

  const applyRest = () => {
    if (!rest) return;
    root.position.set(rest.rootPos[0], rest.rootPos[1], rest.rootPos[2]);
    root.rotation.set(0, rest.rootYaw * DEG, 0);
    for (const [name, e] of Object.entries(rest.bones) as Array<[BoneName, Vec3]>) {
      bones[name]?.rotation.set(e[0] * DEG, e[1] * DEG, e[2] * DEG);
    }
  };

  const figure: Figure = {
    spec,
    root,
    bones,
    sockets,
    setRest(p) { rest = p; applyRest(); },
    /**
     * The contract's one invariant: two moves may not overlap on the same bone. The stub
     * enforces it, because an owner who authors an overlap wants to know now, not in Wave 2.
     */
    schedule(moves) {
      const seen = new Map<BoneName, Array<[number, number, string]>>();
      for (const mv of [...scheduled, ...moves]) {
        for (const b of Object.keys(mv.bones ?? {}) as BoneName[]) {
          const list = seen.get(b) ?? [];
          for (const [t0, t1, id] of list) {
            if (mv.t0 < t1 - 1e-9 && t0 < mv.t1 - 1e-9) {
              throw new Error(`figure(${spec.id}).schedule: '${mv.id}' overlaps '${id}' on bone '${b}'`);
            }
          }
          list.push([mv.t0, mv.t1, mv.id]);
          seen.set(b, list);
        }
      }
      scheduled.push(...moves);
    },
    /** No-op past the rest pose. `fig`'s buildPaper.ts evaluates rest ∘ active moves. */
    setTime() { applyRest(); },
    update() { return false; },                 // the stub never drifts
    setDrift(on) { drift = on; },
    setLod(level) { lod = level; body.visible = level < 2; },
    attach(obj, socket) { sockets[socket].add(obj); },
    activeAt(T) { return scheduled.filter((mv) => T >= mv.t0 && T <= mv.t1).map((mv) => mv.id); },
    dispose() {
      body.geometry.dispose();
      root.clear();
      scheduled.length = 0;
      void drift; void lod;
    },
  };
  return figure;
};

/** DESIGN §2.7: Doll-A 1.58 m, Doll-B 1.74 m, 0.02 thick, 120 triangles. */
export const DOLL_HEIGHT = { A: 1.58, B: 1.74 } as const;

export const createDoll: CreateDoll = (which, m) => {
  const h = DOLL_HEIGHT[which];
  const prop: DollProp = stubProp<'hinge'>(
    `doll${which}`,
    [[-0.22, 0, -0.01], [0.22, h, 0.01]],
    { hinge: [0, 0, 0] },      // the ground hinge the crowd rotates about
    m,
    0x6f6a9e,
  );
  return prop;
};

/** DESIGN §2.4: reach time in seconds for a travel of `cm` centimetres. Exact, not a stub. */
export const travelTime: TravelTime = (cm) => 0.3 + 0.13 * cm;

/**
 * IDENTITY, not a solve. A stubbed arm stays in its rest pose, which is obvious on screen;
 * a plausible-looking wrong solve would not be. `fig`'s figure/ik.ts has the real law
 * (law of cosines on the two segment lengths, the pole vector fixing the elbow plane).
 */
export const solveTwoBone: SolveTwoBone = (shoulder, l1, l2, target, pole) => {
  void shoulder; void l1; void l2; void target; void pole;
  return { upper: new THREE.Quaternion(), fore: new THREE.Quaternion() };
};

/** A pen track that never moves off the pad origin. `fig`'s figure/pen.ts writes the lines. */
export const penTrack: PenTrack = (lines, t0, padToWorld) => {
  const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(padToWorld);
  const track: IKTrack & { progress(T: number): { line: number; u: number; down: boolean } } = {
    chain: 'armR',
    pole: [0, 0, -1],
    target: () => origin.clone(),
    progress(T) {
      // Honest about WHICH line would be live, silent about where on it.
      const total = lines.reduce((a, l) => a + travelTime(l.cm), 0);
      if (total <= 0 || T < t0) return { line: 0, u: 0, down: false };
      let acc = t0;
      for (let i = 0; i < lines.length; i += 1) {
        const dur = travelTime(lines[i].cm);
        if (T < acc + dur) return { line: i, u: (T - acc) / dur, down: true };
        acc += dur;
      }
      return { line: lines.length - 1, u: 1, down: false };
    },
  };
  return track;
};

// ---------------------------------------------------------------------------
// cast.ts — `fig` owns the real one. These two specs are DESIGN §2.0/§2.1/§2.2's numbers.
// ---------------------------------------------------------------------------

/** DESIGN §2.2's "Auditor ×" column, bone for bone. */
const AUDITOR_SCALE: Partial<Record<BoneName, number>> = {
  pelvis: 1.12, spine: 1.12, chest: 1.10, neck: 1.05, head: 1.04,
  clavL: 1.05, clavR: 1.05,
  upperArmL: 1.18, upperArmR: 1.18,
  forearmL: 1.21, forearmR: 1.21,
  handL: 1.12, handR: 1.12,
  thighL: 1.19, thighR: 1.19,
  shinL: 1.19, shinR: 1.19,
  footL: 1.17, footR: 1.17,
};

/**
 * DESIGN §2.1's nine inks. `rings` is left empty: §2.3's ring radii per segment are `fig`'s
 * and a wrong radius would change the silhouette, which is the one thing §2.7 measures.
 * `visor` is unused on the Caller and carries the cuff ink so the slot is never undefined.
 */
export const CALLER: FigureSpec = {
  id: 'caller',
  boneScale: {},
  seated: true,
  build: 'paper',
  headHeight: HH.caller,
  rings: {},
  palette: {
    hair: '#302171', skin: '#EDE5DA', top: '#443493', top2: '#443493',
    bottom: '#6F6A9E', cuff: '#E6E1EC', shoes: '#16112B', accent: '#E9E64A', visor: '#E6E1EC',
  },
};

/** DESIGN §2.1. `hair` is not tabulated for the Auditor; the table's one hair ink is used. */
export const AUDITOR: FigureSpec = {
  id: 'auditor',
  boneScale: AUDITOR_SCALE,
  seated: false,
  build: 'paper',
  headHeight: HH.auditor,
  rings: {},
  palette: {
    hair: '#302171', skin: '#EDE5DA', top: '#F7F3EA', top2: '#5B5590',
    bottom: '#302171', cuff: '#E6E1EC', shoes: '#16112B', accent: '#E9E64A', visor: '#E6E1EC',
  },
};

/** DESIGN §2.2's "Caller seated rest pose", degrees, XYZ. */
export const CALLER_REST: Pose = {
  rootPos: [-8.40, 0, 8.36],
  rootYaw: 0,
  bones: {
    thighL: [-88, 0, 0], thighR: [-88, 0, 0],
    shinL: [92, 0, 0], shinR: [92, 0, 0],
    footL: [-4, 0, 0], footR: [-4, 0, 0],
    spine: [8, 0, 0], chest: [6, 0, 0], head: [14, 0, 0],
  },
};

/**
 * DESIGN §2.2's "Auditor standing rest pose". §2.2 writes the crossed arms as
 * `upperArm X −35, Y ∓30 (inward)`: the figure faces +Z with its left at +X, so inward for
 * the LEFT arm is a negative yaw and for the right a positive one.
 */
export const AUDITOR_REST: Pose = {
  rootPos: [4.80, 0, 30.20],
  rootYaw: -90,
  bones: {
    pelvis: [0, 0, 2],
    upperArmL: [-35, -30, 0], upperArmR: [-35, 30, 0],
    forearmL: [-115, 0, 0], forearmR: [-115, 0, 0],
  },
};
