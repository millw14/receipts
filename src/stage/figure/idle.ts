/**
 * src/stage/figure/idle.ts — THE BREATHING IDLE. Owner `fig` (scene9). ERRATA 2026-12-05 15:40,
 * "Figures at the pauses (§2.4 rule 7 amended)": "during every autoplay pause and every held frame
 * the foreground figures visibly live: head and shoulder sway ≥ 2 px at 1440 dpr 1 over 1 s (a slow
 * breathing idle), never a freeze-frame, still drawn on the loop's forced frames; ?shot keeps drift
 * off".
 *
 * WHY RULE 7 ALONE WAS A FREEZE-FRAME. §2.4 rule 7's head drift runs only in a HOLD — no authored
 * move on that figure within ±0.5 s — and at five of the six autoplay pauses the paused T sits
 * inside one (1b: the Caller's pen hovers between lines 2 and 3, 10.39–11.47; 2b: the Auditor's
 * cascade and startle; 3b: his pitch to the plumb, 24.6–26.3; 4b: his turn, 28.6–30.4; 5b: the
 * thumb tap, 35.4). A paused T is a frozen pose, so the r9 checker measured 0 changed px on the
 * figures over 1 s. Where it did run, ±2° of head yaw moves a crown 4 mm: 0.02 px at 3b.
 *
 * WHAT THIS ADDS. A wall-clock layer, additive on top of rest ∘ moves, that runs at EVERY T (inside
 * a move as much as in a hold), so a held frame is never a still:
 *
 *   - BREATH: one breath every 3.9 – 5.1 s, each period and depth re-rolled from the figure's own
 *     seed, so no two breaths are the same length (no metronome). An inhale is 42 % of the cycle and
 *     the exhale the rest, eased at both ends (`breathCurve`): the chest opens (spine and chest
 *     extend, −X), and both shoulders rise (the clavicles, ±Z: clavL's bone runs +X, clavR's −X).
 *   - SWAY: two slow quasi-periodic channels (three incommensurate sines each, 5.3 – 16.7 s, the
 *     band of a standing body's own sway), so the body is never still and never repeats. The
 *     STANDING Auditor sways as a standing body does, an inverted pendulum on his ankles: channel A
 *     turns his whole body about the LINE THROUGH BOTH ANKLES (`ankle`, buildPaper's `swayOnAnkles`),
 *     the one rigid turn that keeps both feet where they stand; each foot then takes the turn back,
 *     so both soles stay flat on the paper, exactly, and nothing else moves against anything:
 *     crossed arms, hands on hips and the phone ride with him, so no limb can pass through the
 *     paper. Channel B bends him a little at the waist (spine), across that line. The SEATED
 *     Caller sways from the waist (spine X / Z): her root carries the chair-height pelvis and the
 *     legs, which stay put; both her arms are IK'd after the Eulers (the pen hand and the hand on
 *     the desk), so the hands hold their targets while the torso lives.
 *
 * Amplitudes are sized to the framings and kept calm: no bone turns faster than 5°/s (the shoulders
 * on an inhale), the sway under 1.6°/s, and the crown never leaves the authored pose by more than a
 * few centimetres. Measured at the 1440 pause cameras over a minute of idle (scene9 `t/idlesim.js`,
 * the median 1 s travel of the head or shoulders): 1b Caller 2.6 px, 3b Auditor 1.5 px, 5b Auditor
 * 2.8 px; 2b (Auditor 1.0 px), 4b and 6h, where the figures are a few px tall, move less than 2 px
 * but are never a still. The most a forced frame (5.45 fps) carries is 1.5 px, so the motion reads
 * as motion, not as stepping. `idle.test.ts` pins the law.
 *
 * Off with `setDrift(false)` — `?shot`, so every still and every stop renders the authored pose.
 */
import type { BoneName, Vec3 } from '../types';

/** One breath's period, seconds: re-rolled each cycle inside this band. */
export const BREATH_S = [3.9, 5.1] as const;
/** One breath's depth (× the bone amplitudes), re-rolled each cycle. */
export const BREATH_DEPTH = [0.8, 1.1] as const;
/** The inhale's share of a cycle; the exhale takes the rest. */
export const INHALE = 0.42;

/**
 * The idle fades in over its first wall seconds (smoothstep), so a figure that has never been
 * updated — a test, a dev page, the first frame behind the loader — holds the authored pose exactly,
 * and the live one never pops into its first offsets.
 */
export const FADE_IN_S = 1.5;

/** The two sway channels' sines: periods (s) and weights. Incommensurate, so the sway never repeats. */
export const SWAY = {
  a: { periods: [5.3, 8.9, 14.1], weights: [1, 0.6, 0.35] },
  b: { periods: [6.1, 10.3, 16.7], weights: [1, 0.55, 0.3] },
} as const;

/**
 * Per figure: degrees at a full breath (`breath`) and at a full sway (`swayA`, `swayB`) per bone,
 * Euler XYZ, ADDED to the authored pose; `ankle`, degrees at a full sway A, of the whole body's turn
 * about the line through both ankles (0 for the seated Caller).
 */
export interface IdleSpec {
  breath: Partial<Record<BoneName, Vec3>>;
  swayA: Partial<Record<BoneName, Vec3>>;
  swayB: Partial<Record<BoneName, Vec3>>;
  ankle: number;
  seed: number;
}

export const IDLE: Record<'caller' | 'auditor', IdleSpec> = {
  // Seated: the waist sways, the chest breathes, the shoulders rise; the legs and both hands stay.
  caller: {
    breath: { spine: [-0.9, 0, 0], chest: [-0.7, 0, 0], clavL: [0, 0, 3], clavR: [0, 0, -3], neck: [0.4, 0, 0] },
    swayA: { spine: [1, 0, 0], neck: [0, 1.4, 0] },
    swayB: { spine: [0, 0.6, 1.4] },
    ankle: 0,
    seed: 0x1d1e,
  },
  // Standing: the whole body sways about the ankles; the chest breathes and the shoulders rise.
  auditor: {
    breath: { spine: [-0.6, 0, 0], chest: [-1.3, 0, 0], clavL: [0, 0, 5], clavR: [0, 0, -5], neck: [0.6, 0, 0] },
    swayA: { neck: [0, 1.4, 0] },
    swayB: { spine: [0.6, 0, 2.1], neck: [0.3, 0, -0.5] },
    ankle: 1.8,
    seed: 0xa0d1,
  },
};

/** A small deterministic PRNG (mulberry32), so an idle is reproducible and a test can measure it. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The breath at phase φ ∈ [0, 1): 0 exhaled → 1 at the top of the inhale (φ = INHALE) → 0. Each
 * half is a cosine ease, so the curve is C1 everywhere, the cycle joins with zero slope, and a depth
 * change between two cycles (at 0) can never jump.
 */
export function breathCurve(phi: number): number {
  const p = phi < INHALE ? (0.5 * phi) / INHALE : 0.5 + (0.5 * (phi - INHALE)) / (1 - INHALE);
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * p);
}

/** A sway channel at wall time t: the weighted sines, normalised to [−1, 1]. */
export function swayAt(ch: { periods: readonly number[]; weights: readonly number[] }, phases: readonly number[], t: number): number {
  let s = 0;
  let w = 0;
  for (let i = 0; i < ch.periods.length; i += 1) {
    s += ch.weights[i] * Math.sin((2 * Math.PI * t) / ch.periods[i] + phases[i]);
    w += ch.weights[i];
  }
  return s / w;
}

export interface IdleState {
  /** Wall seconds the idle has run. */
  readonly t: number;
  /** The breath now, 0 … depth. */
  readonly breath: number;
  readonly swayA: number;
  readonly swayB: number;
}

export interface Idle {
  advance(dtWall: number): void;
  /** The current offsets: degrees per bone (Euler XYZ, additive) and the turn on the ankles. */
  offsets(): { bones: Array<[BoneName, number, number, number]>; ankle: number };
  state(): IdleState;
}

export function createIdle(spec: IdleSpec): Idle {
  const rand = prng(spec.seed);
  const roll = (band: readonly [number, number]) => band[0] + rand() * (band[1] - band[0]);
  let t = 0;
  // Start part-way into a breath, at a seeded phase, so two figures never breathe in step.
  let phi = rand();
  let period = roll(BREATH_S);
  let depth = roll(BREATH_DEPTH);
  const phA = SWAY.a.periods.map(() => rand() * 2 * Math.PI);
  const phB = SWAY.b.periods.map(() => rand() * 2 * Math.PI);
  const bones = [...new Set([...Object.keys(spec.breath), ...Object.keys(spec.swayA), ...Object.keys(spec.swayB)])] as BoneName[];
  const zero: Vec3 = [0, 0, 0];

  const read = () => {
    const b = breathCurve(phi) * depth;
    const sa = swayAt(SWAY.a, phA, t);
    const sb = swayAt(SWAY.b, phB, t);
    return { b, sa, sb };
  };

  return {
    advance(dt) {
      if (!(dt > 0)) return;
      t += dt;
      phi += dt / period;
      while (phi >= 1) {
        phi -= 1;
        period = roll(BREATH_S);
        depth = roll(BREATH_DEPTH);
      }
    },
    offsets() {
      const { b, sa, sb } = read();
      const g = fadeIn(t);
      return scaled(b * g, sa * g, sb * g);
    },
    state() {
      const { b, sa, sb } = read();
      return { t, breath: b, swayA: sa, swayB: sb };
    },
  };

  function scaled(b: number, sa: number, sb: number): ReturnType<Idle['offsets']> {
    const out: Array<[BoneName, number, number, number]> = [];
    for (const name of bones) {
      const br = spec.breath[name] ?? zero;
      const a = spec.swayA[name] ?? zero;
      const c = spec.swayB[name] ?? zero;
      out.push([name, br[0] * b + a[0] * sa + c[0] * sb, br[1] * b + a[1] * sa + c[1] * sb, br[2] * b + a[2] * sa + c[2] * sb]);
    }
    return { bones: out, ankle: spec.ankle * sa };
  }
}

/** 0 → 1 over FADE_IN_S of wall time, eased. */
export function fadeIn(t: number): number {
  const u = Math.min(Math.max(t / FADE_IN_S, 0), 1);
  return u * u * (3 - 2 * u);
}
