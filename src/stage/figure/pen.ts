/**
 * src/stage/figure/pen.ts — DESIGN §2.6's three lines, their timing and the baseline wave.
 * Owner `fig`.
 *
 * PAD SPACE, ONCE. §2.6: "Pad space is u → +X (right on the page), v → −Z toward her." So a
 * pad point is `(u, h, −v)` in the pad's own frame and `padToWorld` carries it to the world —
 * `h` is the height above the paper, which is 0 on contact and §2.6's 0.045 between strokes.
 * Nothing else in the module knows where the desk is, which is what keeps `fig` free of a
 * dependency on `kitA`'s desk: the caller builds the matrix from `kit/desk.ts`'s own PAD_*
 * constants, so there is one source for the pad's placement and it is not this file.
 *
 * TIMING IS DERIVED, NOT TYPED. Every duration here is `travelTime(cm)` on §2.6's own lengths,
 * so the schedule cannot disagree with §2.4's law: 3.5 cm → 0.755, the 5 cm return → 0.95,
 * 7.5 cm → 1.275, the 6 cm return → 1.08, 2.0 cm → 0.56. Cumulated from t0 = 7.4 that gives
 * 8.155 / 9.105 / 10.38 / 11.46 / 12.02 against §2.6's printed 8.16 / 9.11 / 10.39 / 11.47 /
 * 12.03 — §2.6 rounds each boundary UP to 2 dp, so the two agree to 10 ms and the derived
 * numbers are the ones a test can check against the law.
 *
 * THE WAVE IS THE WHOLE STROKE. §2.6: "amplitude 2.2 mm, period 3.2 mm, over the word length."
 * It is a displacement in **v** (along the page, across the baseline), not in height: a
 * ballpoint does not bounce off the paper, it wobbles across the ruled line. `down` stays true
 * for the whole stroke and the tip's `h` is exactly 0 there, which is what makes the 4 mm
 * pen-to-pad accept a measurement of the IK and not of the wave.
 */
import * as THREE from 'three';
import type { IKTrack, PadLine, PenTrack } from '../types';
import { travelTime } from './moves';

/** §2.6: the three baselines, metres from the pad's top edge — a true 14 mm pitch. */
export const PAD_LINES_V = [0.060, 0.074, 0.088] as const;
/** §2.6's three lines: text, length in cm, and the baseline each sits on. */
export const PAD_LINE_CM = [3.5, 7.5, 2.0] as const;
/** §2.6: "Line returns are hovers of 5 cm (0.95 s) and 6 cm (1.08 s)". */
export const RETURN_CM = [5.0, 6.0] as const;
/** §2.6: "between strokes the tip hovers 4.5 cm above it". */
export const HOVER_H = 0.045;
/** §2.6's baseline wave. */
export const WAVE_AMP = 0.0022;
export const WAVE_PERIOD = 0.0032;
/** §2.6: the pen starts at T 7.4. */
export const PEN_T0 = 7.4;
/**
 * The left margin of the writing area, metres from the pad's left edge — where the nib touches down
 * on every line AND where the desk's ink starts (kit/desk.ts `PAD_X0` is this constant). It was
 * 0.018 here against the desk's 0.025, so with the contact ending on the ink's last glyph (F9) the
 * revealed ink ran up to 0.7 mm ahead of the nib through the stroke, and lines 0 and 2 wrote 7 mm
 * left of their ink (scene10 polish). One constant: the nib's start and end both sit on the ink.
 */
export const PAD_MARGIN_U = 0.025;

/**
 * §2.6's three lines, as the contract's `PadLine[]`. `{tp}`/`{sl}` are filled by the pad.
 *
 * REPIN Critic F9 (ERRATA 2026-12-06 17:00, scene10): line 1 writes fully and the nib STOPS ON ITS
 * LAST GLYPH. `inkEndU` is where the desk measured line 1's ink to end (kit/desk.ts
 * `pad.inkEnd(1)`, metres from the pad's left edge, from the story's own levels and the face's
 * metrics), so the nib's contact runs from `PAD_MARGIN_U` to there. Before, it ran §2.6's 7.5 cm
 * and overshot the shorter ink (repinS: 1.69 cm; 0.93 cm on this tree's live levels, scene10). The
 * stroke's TIME stays on `PAD_LINE_CM`, so §2.6's schedule and the world's reveal windows do not
 * move: the nib covers the shorter contact in the same 1.275 s.
 */
export function padLines(inkEndU?: () => number): PadLine[] {
  const ink = inkEndU ? () => (inkEndU() - PAD_MARGIN_U) * 100 : undefined;
  return [
    { text: 'SOL ↑ long', cm: PAD_LINE_CM[0], v: PAD_LINES_V[0] },
    { text: '{tp} / {sl}', cm: PAD_LINE_CM[1], v: PAD_LINES_V[1], ...(ink ? { ink } : {}) },
    { text: '24h', cm: PAD_LINE_CM[2], v: PAD_LINES_V[2] },
  ];
}

/** The nib's contact length on `line`, cm: its live ink when it has one (finite, > 0), else `cm`. */
export function contactCm(line: PadLine): number {
  const k = line.ink ? line.ink() : NaN;
  return Number.isFinite(k) && k > 0 ? k : line.cm;
}

export interface PenSchedule {
  /** Per line: [t0, t1] of the stroke, path seconds. */
  strokes: Array<[number, number]>;
  /** Per gap: [t0, t1] of the hover between stroke i and i + 1. */
  returns: Array<[number, number]>;
  end: number;
}

/** The schedule §2.6 tabulates, computed from `travelTime` and the line lengths. */
export function penSchedule(lines: PadLine[], t0 = PEN_T0): PenSchedule {
  const strokes: Array<[number, number]> = [];
  const returns: Array<[number, number]> = [];
  let t = t0;
  for (let i = 0; i < lines.length; i += 1) {
    const d = travelTime(lines[i].cm);
    strokes.push([t, t + d]);
    t += d;
    if (i + 1 < lines.length) {
      const r = travelTime(RETURN_CM[Math.min(i, RETURN_CM.length - 1)]);
      returns.push([t, t + r]);
      t += r;
    }
  }
  return { strokes, returns, end: t };
}

const smooth = (x: number): number => {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * BUILD-PLAN §4's `penTrack`. The returned object is an `IKTrack` whose `target(T)` is the PEN
 * TIP's world point at path second T, plus `progress(T)` for the pad canvas's own reveal.
 */
export const penTrack: PenTrack = (lines: PadLine[], t0: number, padToWorld: THREE.Matrix4) => {
  const sched = penSchedule(lines, t0);
  const padPoint = (u: number, v: number, h: number, out = new THREE.Vector3()): THREE.Vector3 =>
    out.set(u, h, -v).applyMatrix4(padToWorld);

  const progress = (T: number): { line: number; u: number; down: boolean } => {
    if (lines.length === 0) return { line: 0, u: 0, down: false };
    if (T <= sched.strokes[0][0]) return { line: 0, u: 0, down: false };
    for (let i = 0; i < lines.length; i += 1) {
      const [a, b] = sched.strokes[i];
      if (T <= b) return { line: i, u: (T - a) / (b - a), down: true };
      if (i < sched.returns.length) {
        const [ra, rb] = sched.returns[i];
        if (T <= rb) return { line: i, u: 1, down: false };
        void ra;
      }
    }
    return { line: lines.length - 1, u: 1, down: false };
  };

  const target = (T: number): THREE.Vector3 => {
    const p = progress(T);
    const line = lines[Math.min(p.line, lines.length - 1)];
    // The nib's CONTACT length (the ink, F9), not the stroke's timing length.
    const len = contactCm(line) / 100;

    if (p.down) {
      const u = PAD_MARGIN_U + len * p.u;
      // The wave rides ACROSS the baseline, in v.
      const v = line.v + Math.sin((u / WAVE_PERIOD) * Math.PI * 2) * WAVE_AMP;
      return padPoint(u, v, 0);
    }

    // BEFORE THE FIRST STROKE the pen is parked, not returning: §2.5's T 0 → 7.4 row wants it
    // "hovering 4.5 cm above the pad". This case has to be taken before the return branch,
    // because `progress` reports line 0 for it and line 0 HAS a return — measured: without
    // this, `target(0)` ran the return's `smooth((0 − 8.155) / 0.95)` clamp, which is 0, and
    // parked the tip ON the paper at line 1's end, 0 mm above the pad instead of 45.
    if (T <= sched.strokes[0][0]) return padPoint(PAD_MARGIN_U, lines[0].v, HOVER_H);

    // A hover: lift off the end of this line, arc over, land at the start of the next.
    const i = p.line;
    if (i >= sched.returns.length) {
      // Before the first stroke, or after the last: park above the line's start / end.
      const atEnd = T > sched.strokes[sched.strokes.length - 1][1];
      const u = atEnd ? PAD_MARGIN_U + len * 1 : PAD_MARGIN_U;
      return padPoint(u, line.v, HOVER_H);
    }
    const [ra, rb] = sched.returns[i];
    const k = smooth((T - ra) / (rb - ra));
    const from = { u: PAD_MARGIN_U + len, v: line.v };
    const nextLine = lines[i + 1];
    const to = { u: PAD_MARGIN_U, v: nextLine.v };
    const u = from.u + (to.u - from.u) * k;
    const v = from.v + (to.v - from.v) * k;
    // A half-sine lift so the pen leaves and meets the paper vertically.
    const h = Math.sin(Math.PI * k) * HOVER_H;
    return padPoint(u, v, h);
  };

  const track: IKTrack & { progress(T: number): { line: number; u: number; down: boolean } } = {
    chain: 'armR',
    // §2.6's pole, as an OFFSET from the shoulder in figure space; `solveArmToTip` adds it.
    pole: [-0.30, -0.40, 0.10],
    target,
    progress,
  };
  return track;
};

/**
 * The pad→world matrix for a pad placed at `c` with `yaw`, whose writing origin is the
 * top-left corner of the writing area. Pure: the caller supplies `kit/desk.ts`'s constants.
 *
 * `c.y` IS THE WRITING SURFACE, not the pad's centre: pass `kit/desk.ts`'s `PAD_TOP_Y`
 * (0.757) and not `PAD_C.y` (0.755, the centre of an 8 mm pad). The pen rides this plane at
 * h = 0, so a 2 mm error here puts the nib inside the paper.
 */
export function padToWorld(
  c: { x: number; y: number; z: number },
  yaw: number,
  padW: number,
  padL: number,
): THREE.Matrix4 {
  // u = 0 at the pad's LEFT edge (the writing margin is added by `target()`, so one number
  // moves the ink and the hand together); v = 0 at the TOP edge, which is the one furthest
  // from her (+Z), because §2.6's v runs "−Z toward her".
  const local = new THREE.Matrix4().makeTranslation(-padW / 2, 0, padL / 2);
  return new THREE.Matrix4()
    .makeTranslation(c.x, c.y, c.z)
    .multiply(new THREE.Matrix4().makeRotationY(yaw))
    .multiply(local);
}
