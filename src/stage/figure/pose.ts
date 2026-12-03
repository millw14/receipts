/**
 * src/stage/figure/pose.ts — §2.4's evaluation law: rest ∘ the active moves. Owner `fig`.
 *
 * `setTime(T)` has to be PURE in T (`types.ts`: "pure: rest ∘ active moves (smoothstep)"), so
 * this module holds no state at all: it takes a rest pose, a script and a T, and returns the
 * Eulers. Everything stateful — the drift's random walk, the skeleton — is `buildPaper.ts`'s.
 *
 * THE LAW, in the order §2.4 states it:
 *
 *   rule 1  Every move is `smoothstep(3t² − 2t³)` from → to. No other curve appears anywhere.
 *   rule 9  A bone's Euler is composed additively in XYZ order, and two moves may share a
 *           bone only on different axes. So the value on ONE axis comes from ONE move — the
 *           latest-started move driving that (bone, axis) — and the three axes are then summed
 *           into the bone's Euler on top of the rest value. "Latest started" is well defined
 *           precisely because the no-same-axis-overlap invariant holds; `schedule` enforces it.
 *   rule 5  `overshoot` is the elbow's follow-through: one excursion of `deg`, which peaks at
 *           the move's end and decays to zero over 0.4 s. It is applied on the bone's X, the
 *           axis every §2.5 forearm cell uses.
 *
 * A FINISHED MOVE KEEPS ITS `to`, and an unstarted one contributes nothing. That is what makes
 * a script a sequence rather than a set of impulses: the Auditor's right forearm sits at its
 * hips value from 22.31 until the phone reach picks it up at 31.4, and the pose at T 30 is the accumulated
 * result of everything that has run, with no integration and no history — a re-entrant
 * `setTime(T)` at any T gives the same answer, which is what a scrubbed timeline needs.
 */
import type { BoneName, Euler3, Move, Pose } from '../types';

/** §2.4 rule 1: smoothstep, the only curve in the figure's motion. */
export function smoothstep(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}

/** §2.4 rule 5: the overshoot decays over this, in path seconds. */
export const OVERSHOOT_SETTLE = 0.4;

export interface PoseEval {
  /** ABSOLUTE Euler per bone, degrees: the rest value plus the per-axis move values. */
  bones: Map<BoneName, Euler3>;
  rootYaw: number;
  /** The latest-started IK move per chain, with its own clamped time. */
  ik: Array<{ chain: 'armL' | 'armR'; move: Move; t: number }>;
  /** Bones inside an IK chain that a LATER euler move drives: applied after the solve. */
  ikOverride: BoneName[];
  active: string[];
}

const IK_BONES: Record<'armL' | 'armR', BoneName[]> = {
  armL: ['upperArmL', 'forearmL', 'handL'],
  armR: ['upperArmR', 'forearmR', 'handR'],
};

/** The value a move contributes on one axis at T: 0 before `t0`, `to` after `t1`. */
function valueAt(mv: Move, bone: BoneName, axis: 0 | 1 | 2, T: number): number {
  const ft = mv.bones?.[bone];
  if (!ft) return 0;
  const k = smoothstep((T - mv.t0) / Math.max(mv.t1 - mv.t0, 1e-9));
  let v = ft.from[axis] + (ft.to[axis] - ft.from[axis]) * k;
  if (mv.overshoot && mv.overshoot.bone === bone && axis === 0 && T > mv.t1) {
    const d = (T - mv.t1) / OVERSHOOT_SETTLE;
    if (d < 1) v += mv.overshoot.deg * Math.sin(Math.PI * d) * (1 - d);
  }
  return v;
}

/** Evaluate `rest ∘ moves` at path second T. Pure. */
export function evalPose(rest: Pose, moves: readonly Move[], T: number): PoseEval {
  const bones = new Map<BoneName, Euler3>();
  const active: string[] = [];

  // Seed every bone the rest pose names.
  for (const [name, e] of Object.entries(rest.bones) as Array<[BoneName, Euler3]>) {
    bones.set(name, [e[0], e[1], e[2]]);
  }

  // Per (bone, axis): the latest-started move that drives it and has begun.
  const latest = new Map<string, Move>();
  const latestIk = new Map<'armL' | 'armR', Move>();
  for (const mv of moves) {
    if (T >= mv.t0) {
      if (mv.bones) {
        for (const [name, ft] of Object.entries(mv.bones) as Array<[BoneName, { from: Euler3; to: Euler3 }]>) {
          for (const axis of [0, 1, 2] as const) {
            if (ft.from[axis] === ft.to[axis] && !(mv.overshoot?.bone === name && axis === 0)) continue;
            const k = `${name}:${axis}`;
            const prev = latest.get(k);
            if (!prev || mv.t0 > prev.t0) latest.set(k, mv);
          }
        }
      }
      if (mv.ik) {
        const prev = latestIk.get(mv.ik.chain);
        if (!prev || mv.t0 > prev.t0) latestIk.set(mv.ik.chain, mv);
      }
    }
    if (T >= mv.t0 && T <= mv.t1) active.push(mv.id);
  }

  for (const [k, mv] of latest) {
    const [name, axisStr] = k.split(':');
    const bone = name as BoneName;
    const axis = Number(axisStr) as 0 | 1 | 2;
    const cur = bones.get(bone) ?? ([0, 0, 0] as Euler3);
    const next: [number, number, number] = [cur[0], cur[1], cur[2]];
    next[axis] = (rest.bones[bone]?.[axis] ?? 0) + valueAt(mv, bone, axis, T);
    bones.set(bone, next);
  }

  // rootYaw is absolute (it is not an `Euler3`), so the latest started move wins outright.
  let rootYaw = rest.rootYaw;
  let yawT = -Infinity;
  for (const mv of moves) {
    if (mv.rootYaw && T >= mv.t0 && mv.t0 > yawT) {
      yawT = mv.t0;
      const k = smoothstep((T - mv.t0) / Math.max(mv.t1 - mv.t0, 1e-9));
      rootYaw = mv.rootYaw.from + (mv.rootYaw.to - mv.rootYaw.from) * k;
    }
  }

  const ik: PoseEval['ik'] = [];
  const ikOverride: BoneName[] = [];
  for (const [chain, mv] of latestIk) {
    ik.push({ chain, move: mv, t: Math.min(T, mv.t1) });
    for (const b of IK_BONES[chain]) {
      for (const axis of [0, 1, 2] as const) {
        const other = latest.get(`${b}:${axis}`);
        if (other && other.t0 > mv.t0 && !ikOverride.includes(b)) ikOverride.push(b);
      }
    }
  }

  return { bones, rootYaw, ik, ikOverride, active };
}
