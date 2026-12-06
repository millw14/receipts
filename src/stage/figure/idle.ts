/**
 * src/stage/figure/idle.ts — THE BREATHING IDLE AND THE SETTLE. Owner `fig` (scene9). ERRATA
 * 2026-12-05 15:40, "Figures at the pauses (§2.4 rule 7 amended)": "during every autoplay pause and
 * every held frame the foreground figures visibly live: head and shoulder sway ≥ 2 px at 1440 dpr 1
 * over 1 s (a slow breathing idle), never a freeze-frame, still drawn on the loop's forced frames;
 * ?shot keeps drift off".
 *
 * WHY RULE 7 ALONE WAS A FREEZE-FRAME. §2.4 rule 7's head drift runs only in a HOLD — no authored
 * move on that figure within ±0.5 s — and at five of the six autoplay pauses the paused T sits
 * inside one (1b: the Caller's pen hovers between lines 2 and 3, 10.39–11.47; 2b: the Auditor's
 * cascade and startle; 3b: his pitch to the plumb, 24.6–26.3; 4b: his turn, 28.6–30.4; 5b: the
 * thumb tap, 35.4). A paused T is a frozen pose, so the r9 checker measured 0 changed px on the
 * figures over 1 s. Where it did run, ±2° of head yaw moves a crown 4 mm: 0.02 px at 3b.
 *
 * WHY A SWAY ALONE CANNOT KEEP THE RULE (scene9 r11 checker). A bounded motion on one screen axis
 * turns round, and a 1 s window centred on the turn moves 0 px: the first sway (sums of sines)
 * gave 1-s travels from 0.9 to 6.6 px at the same pause in two runs, depending on where in its
 * cycle the pause landed. Only a path that winds in the PLANE of the screen keeps a floor, and at
 * the pause cameras (elevation 0.4–3°) the plane's second axis is vertical, which a standing body
 * cannot give at 42 px/m (2b: the floor needs ±3 cm of vertical travel at the shoulders). So the
 * idle is these layers, additive on top of rest ∘ moves, at EVERY T:
 *
 *   - BREATH: one breath every 3.9 – 5.1 s, each period and depth re-rolled from the figure's own
 *     seed, so no two breaths are the same length (no metronome). An inhale is 42 % of the cycle and
 *     the exhale the rest, eased at both ends (`breathCurve`): the chest opens (spine and chest
 *     extend, −X), and both shoulders rise (the clavicles, ±Z: clavL's bone runs +X, clavR's −X).
 *   - SWAY: two slow quasi-periodic channels (three incommensurate sines each, 5.3 – 16.7 s, the
 *     band of a standing body's own sway), small (a few tenths of a degree), so the body is never
 *     still under a scroll and never repeats.
 *   - THE SETTLE: a weight shift that starts the moment the path clock stops (`held`), the way a
 *     body settles when it stops — each hold carries its figure from one side of its stance to the
 *     other. Its velocity eases in over 0.15 s, holds one speed for at least SETTLE.runS, and
 *     eases out over 0.7 s, so every 1 s window inside a 1.6 s pause sees the same travel (the
 *     ruled 2 px is a FLOOR, not a median). The speed is set at the hold's start from the CAMERA:
 *     SETTLE.pxPerS of crown travel on screen (`rate()`, the figure's own projection of one degree
 *     of lean), clamped to the figure's calm band — so a far figure leans a little more and a near
 *     one a little less, and the motion reads the same at every pause. A hold that finds a shift
 *     under way (a still frame mid-scroll started it) keeps it only if it runs at THIS camera's
 *     pace, at full speed, with the room to cover the hold; otherwise the hold starts its own from
 *     where the figure stands (`SETTLE.retime`), so no pause opens on a shift that was timed for
 *     another camera (one that started out of view runs at the band's floor: scene9p r3, the 390
 *     5b Auditor at 1.6 px) or on one that is slowing to turn.
 *   - THE CHAIN: a hold that outlasts its settle (a reader resting on a beat: "every held frame")
 *     goes on shifting — the next link starts 0.05 – 0.3 s after the last ends, back the other
 *     way, to a re-rolled far side at a re-rolled pace (`SETTLE.chain`), eased in over 0.4 s, so
 *     the figure sways from foot to foot for as long as the hold lasts, never on a beat. Only the
 *     turns dip under 2 px over 1 s (scene9c r2 `t/longhold.mjs`; the law's own sim, scene9p r2
 *     `t/chainsim.ts`: under 1.2 s of window starts at the slowest, clamped, figure).
 *
 * The STANDING Auditor settles as a standing body does, an inverted pendulum on his ankles: he
 * turns about the LINE THROUGH BOTH ANKLES (`ankle`, buildPaper's `swayOnAnkles`), the one rigid
 * turn that keeps both feet where they stand; each foot takes the turn back, so both soles stay
 * flat on the paper, exactly, and crossed arms, hands on hips and the phone ride with him (no limb
 * can pass through the paper). The SEATED Caller settles from the waist, side to side (spine Z):
 * her root carries the chair-height pelvis and the legs, which stay put; both her arms are IK'd
 * after the Eulers, so the pen and the hand on the desk hold.
 *
 * Calm: no bone turns faster than 5°/s (the shoulders on an inhale), the settle and every link at
 * most 2.4°/s (the Auditor on his ankles at 2b, where he is 42 px/m), the sway's head turn (neck Y)
 * under 1.1°/s and every other sway under 0.2°/s. `idle.test.ts` pins the law; the px at each
 * pause camera are measured in the browser (scene9p `t/sway.mjs`, scene9c `t/longhold.mjs`).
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
 * THE SETTLE's law (above). `pxPerS` is the crown's screen speed it aims for, CSS px at the camera
 * it starts under: ERRATA's 2 px over 1 s with room for the chain's turns, so a long hold's median
 * second carries ≥ 4 px at the near figures (the c47ec1a sway's 3.3 – 4.0 px, scene9c r2), still
 * under the calm band's 2.2 – 2.4°/s; `rampIn` / `rampOut` the velocity's eases; `runS` the least
 * time at full speed, so a 1.6 s autoplay pause (and its first 1 s window, which carries the
 * ease-in) never sees it slow.
 */
export const SETTLE = {
  pxPerS: 5.0,
  rampIn: 0.15,
  rampOut: 0.7,
  runS: 1.75,
  /**
   * A hold must see this long at full speed (an autoplay pause is 1.6 s): a settle already under
   * way when it starts (a still frame in the scroll's last 0.3 s ramp) runs on to cover it.
   */
  coverS: 1.6,
  /**
   * A shift under way at a hold's onset runs on only if its pace is inside this band × the camera's
   * rate now (it was timed for the camera of the still frame that started it: out of view, that is
   * the band's floor); outside it, still easing out, or short of the room to cover the hold, the
   * hold starts its own onset from where the figure stands.
   */
  retime: [0.8, 1.25],
  /**
   * THE CHAIN. A hold that outlasts its settle (a reader resting on a beat) never parks: the next
   * shift starts `gapS` after the last ends, back the other way, so the figure keeps living through
   * every held second (ERRATA 15:40 "every held frame"). Each link re-rolls its wait (`gapS`), its
   * far side (`reach`, × the onset settle's travel at this camera) and its pace (`pace`, × the
   * camera's rate), so no two shifts are the same length and the chain never ticks. A link starts
   * softer than the onset (`rampIn`): a body that has just stopped turns back without a jolt.
   */
  chain: { gapS: [0.05, 0.3], reach: [0.42, 0.62], pace: [0.94, 1.08], rampIn: 0.4 },
  /** Between holds the lean parks at half a settle's travel at the current camera, at this pace. */
  parkDegPerS: 0.6,
  /** The furthest a settle or a park leans, × the figure's own `settle.maxLean`. */
  maxLean: 1,
} as const;

/** The travel one (onset) settle needs at `rate` deg/s: the ease-in, the run and the ease-out. */
export function settleTravel(rate: number): number {
  return rate * (SETTLE.rampIn / 2 + SETTLE.runS + SETTLE.rampOut / 2);
}

/**
 * The settle's distance along its path after `t` s, at speed `rate` with a constant run of
 * `run` s: the velocity is a smoothstep up over `a` (the onset's `rampIn` unless given), flat over
 * `run`, a smoothstep down over `b` (`rampOut`). C1 everywhere (the velocity is continuous and
 * starts and ends at 0).
 */
export function settleAt(t: number, rate: number, run: number, a: number = SETTLE.rampIn, b: number = SETTLE.rampOut): number {
  if (t <= 0) return 0;
  if (t < a) { const u = t / a; return rate * a * (u * u * u - (u * u * u * u) / 2); }
  if (t < a + run) return rate * (a / 2 + (t - a));
  const v = Math.min((t - a - run) / b, 1);
  return rate * (a / 2 + run + b * (v - v * v * v + (v * v * v * v) / 2));
}

/**
 * Per figure: degrees at a full breath (`breath`) and at a full sway (`swayA`, `swayB`) per bone,
 * Euler XYZ, ADDED to the authored pose; `ankle`, degrees at a full sway A, of the whole body's turn
 * about the line through both ankles (0 for the seated Caller); `settle`, the weight shift: its
 * weights per degree of lean (`bones`, Euler XYZ; `ankle`, the turn on the ankles) and its calm
 * band of speeds, deg/s.
 */
export interface IdleSpec {
  breath: Partial<Record<BoneName, Vec3>>;
  swayA: Partial<Record<BoneName, Vec3>>;
  swayB: Partial<Record<BoneName, Vec3>>;
  ankle: number;
  settle: { bones: Partial<Record<BoneName, Vec3>>; ankle: number; rate: readonly [number, number]; maxLean: number };
  seed: number;
}

export const IDLE: Record<'caller' | 'auditor', IdleSpec> = {
  // Seated: the waist settles side to side, the chest breathes, the shoulders rise; the legs and
  // both hands stay.
  caller: {
    // (Her breath is in the shoulders: at 1b the camera sees her at 45°, where a chest that opens
    // carries the crown across the screen, against the settle, by up to 2.8 px/s.)
    breath: { spine: [-0.25, 0, 0], chest: [-0.25, 0, 0], clavL: [0, 0, 3], clavR: [0, 0, -3], neck: [0.15, 0, 0] },
    swayA: { spine: [0.1, 0, 0], neck: [0, 1.2, 0] },
    swayB: { spine: [0, 0.15, 0] },
    ankle: 0,
    settle: { bones: { spine: [0, 0, 1] }, ankle: 0, rate: [0.3, 2.2], maxLean: 2.6 },
    seed: 0x1d1e,
  },
  // Standing: the whole body settles on its ankles; the shoulders rise on the breath (the chest's
  // own opening kept small: at 2b the camera sees him from the side, where it would carry the
  // crown along the settle's screen axis).
  auditor: {
    breath: { spine: [-0.2, 0, 0], chest: [-0.5, 0, 0], clavL: [0, 0, 4.6], clavR: [0, 0, -4.6], neck: [0.25, 0, 0] },
    swayA: { neck: [0, 1.2, 0] },
    swayB: { spine: [0.1, 0, 0.1], neck: [0.1, 0, -0.2] },
    ankle: 0,
    settle: { bones: {}, ankle: 1, rate: [0.3, 2.4], maxLean: 3.0 },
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
  /** The settle's lean now, degrees (signed). */
  readonly lean: number;
  /** A settle is under way (its speed, deg/s), or null. */
  readonly settling: number | null;
  /** Settles started so far. */
  readonly settles: number;
}

export interface Idle {
  /**
   * Advance the wall clock. `held`: the path clock did not move since the last call (a pause, a
   * still scroll). `rate`: the settle's speed for this figure at the current camera, deg/s (null
   * when the figure is out of view: the band's floor), asked for only where it is used: a shift's
   * start, a hold's onset (to judge a shift already under way) and the park between holds.
   */
  advance(dtWall: number, held?: boolean, rate?: () => number | null): void;
  /** The current offsets: degrees per bone (Euler XYZ, additive) and the turn on the ankles. */
  offsets(): { bones: Array<[BoneName, number, number, number]>; ankle: number };
  state(): IdleState;
  /** A settle is under way (`state().settling !== null`, without building the state). */
  settling(): boolean;
}

/** One weight shift: from `from`, in `dir`, at `rate` deg/s, eased in over `a` s and out over `b`. */
interface Settle { from: number; dir: number; rate: number; run: number; t: number; dur: number; a: number; b: number }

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
  // The settle: the lean now, the settle under way, the wait before the chain's next link.
  let lean = 0;
  let side = rand() < 0.5 ? -1 : 1;
  let settle: Settle | null = null;
  let wasHeld = false;
  let wait = 0;
  let settles = 0;
  const [lo, hi] = spec.settle.rate;
  const bones = [...new Set([
    ...Object.keys(spec.breath), ...Object.keys(spec.swayA), ...Object.keys(spec.swayB), ...Object.keys(spec.settle.bones),
  ])] as BoneName[];
  const zero: Vec3 = [0, 0, 0];

  const rateOf = (r: number | null) => Math.min(Math.max(r !== null && Number.isFinite(r) ? r : lo, lo), hi);
  /** This call's camera rate, asked only where it is used (no settle under way). */
  let asked: (() => number | null) | undefined;
  const rateNow = () => rateOf(asked ? asked() : null);

  const cap = SETTLE.maxLean * spec.settle.maxLean;
  /** From `lean` to `to`, at `rate`, eased in over `a`: the run that travel needs at that speed. */
  const shift = (to: number, rate: number, a: number) => {
    const b = SETTLE.rampOut;
    const travel = Math.abs(to - lean);
    const run = Math.max(travel / rate - (a + b) / 2, 0);
    // a travel shorter than the eases (only from the middle, against the cap) runs slower, never faster
    const r = run > 0 ? rate : travel / ((a + b) / 2);
    const dir = to >= lean ? 1 : -1;
    settle = { from: lean, dir, rate: r, run, t: 0, dur: a + run + b, a, b };
    side = dir;
    settles += 1;
  };
  /** THE ONSET: across the stance from `lean`, in `dir`, at `rate`: at least the travel the law needs. */
  const start = (rate: number, dir: number) => {
    const need = settleTravel(rate);
    shift(dir * Math.min(Math.max(need / 2, need + dir * lean), cap), rate, SETTLE.rampIn);
  };
  /** A LINK of the chain: back across, to a re-rolled far side, at a re-rolled pace. */
  const link = (rate: number, dir: number) => {
    const r = Math.min(rate * roll(SETTLE.chain.pace), hi);
    shift(dir * Math.min(settleTravel(rate) * roll(SETTLE.chain.reach), cap), r, SETTLE.chain.rampIn);
  };

  const read = () => {
    const b = breathCurve(phi) * depth;
    const sa = swayAt(SWAY.a, phA, t);
    const sb = swayAt(SWAY.b, phB, t);
    return { b, sa, sb };
  };

  return {
    advance(dt, held = false, rateFn) {
      if (!(dt > 0)) return;
      t += dt;
      phi += dt / period;
      while (phi >= 1) {
        phi -= 1;
        period = roll(BREATH_S);
        depth = roll(BREATH_DEPTH);
      }
      const onset = held && !wasHeld;
      wasHeld = held;
      asked = rateFn;
      let ended = false;
      if (settle) {
        settle.t += dt;
        lean = settle.from + settle.dir * settleAt(settle.t, settle.rate, settle.run, settle.a, settle.b);
        if (settle.t >= settle.dur) {
          settle = null;
          ended = true;
          wait = roll(SETTLE.chain.gapS);
        } else if (onset) {
          // A hold that finds a shift under way (a still frame mid-scroll started it). At this
          // camera's pace and at full speed it runs on, the same way, so the hold's first
          // SETTLE.coverS stay at that speed. Timed for another camera, already easing out, or
          // short of the room to cover the hold, it gives way to the hold's own onset from here:
          // on the way it goes if the stance has the room (or more of it ahead than behind), else
          // back across.
          const s = settle;
          const r = rateNow();
          const want = s.t + SETTLE.coverS - s.a;
          const room = Math.abs(s.dir * cap - s.from) / s.rate - (s.a + s.b) / 2;
          if (s.t < s.a + s.run && s.rate >= SETTLE.retime[0] * r && s.rate <= SETTLE.retime[1] * r && room >= want) {
            s.run = Math.max(s.run, want);
            s.dur = s.a + s.run + s.b;
          } else {
            const ahead = cap - s.dir * lean;
            start(r, ahead >= settleTravel(r) || ahead >= cap + s.dir * lean ? s.dir : -s.dir);
          }
        }
        if (settle) return;
      }
      if (held && onset) {
        // THE ONSET (or a shift that ended on the hold's first frame: the onset follows at once)
        start(rateNow(), lean === 0 ? side : -Math.sign(lean));
      } else if (ended) {
        // the shift ended this frame: the chain's wait (or the park) starts on the next
      } else if (held) {
        // THE CHAIN: the hold outlasted the last shift; after its short wait (the lean holds, the
        // breath goes on) the next goes back the other way.
        if ((wait -= dt) <= 0) link(rateNow(), lean === 0 ? side : -Math.sign(lean));
      } else {
        // PARKED: half a settle's travel out, on the side it stands — at THIS camera, so the next
        // hold's settle crosses the stance at full speed from its first frame (`start`'s need).
        const park = (lean === 0 ? side : Math.sign(lean)) * Math.min(settleTravel(rateNow()) / 2, cap);
        const step = SETTLE.parkDegPerS * dt;
        lean += Math.min(Math.max(park - lean, -step), step);
      }
    },
    offsets() {
      const { b, sa, sb } = read();
      const g = fadeIn(t);
      return scaled(b * g, sa * g, sb * g, lean * g);
    },
    state() {
      const { b, sa, sb } = read();
      return { t, breath: b, swayA: sa, swayB: sb, lean, settling: settle ? settle.rate : null, settles };
    },
    settling: () => settle !== null,
  };

  function scaled(b: number, sa: number, sb: number, ln: number): ReturnType<Idle['offsets']> {
    const out: Array<[BoneName, number, number, number]> = [];
    for (const name of bones) {
      const br = spec.breath[name] ?? zero;
      const a = spec.swayA[name] ?? zero;
      const c = spec.swayB[name] ?? zero;
      const st = spec.settle.bones[name] ?? zero;
      out.push([
        name,
        br[0] * b + a[0] * sa + c[0] * sb + st[0] * ln,
        br[1] * b + a[1] * sa + c[1] * sb + st[1] * ln,
        br[2] * b + a[2] * sa + c[2] * sb + st[2] * ln,
      ]);
    }
    return { bones: out, ankle: spec.ankle * sa + spec.settle.ankle * ln };
  }
}

/** 0 → 1 over FADE_IN_S of wall time, eased. */
export function fadeIn(t: number): number {
  const u = Math.min(Math.max(t / FADE_IN_S, 0), 1);
  return u * u * (3 - 2 * u);
}
