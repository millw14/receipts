/**
 * src/stage/timeline/ladder.ts — the scroll ladder and the scale audit. Owner `core`.
 *
 * DESIGN §3.2 (desktop, 17.0 V), §9.1 (mobile, 15.65 V) and §9.2 (reduced, 4.6 V). The three
 * `totalV` values never change.
 *
 * `T = 3 V` holds on DESKTOP ONLY. On mobile each chapter spans the SAME T window as its
 * desktop counterpart but a different V length, so the world and the §2.5 human move tables —
 * all written in T — transfer to mobile with no edit. The mean factor is 3.259 T per V.
 *
 * This file also carries `auditLadder()`, DESIGN §3.0's scale discipline, because it is the
 * LADDER that is audited and the audit needs no renderer. `cam`'s `camera/rig.ts` and
 * `tools/solve.mjs` import `cameraAt` and `auditLadder` from here rather than re-deriving the
 * interpolation; one implementation, one set of numbers.
 */
import { distanceOf, FILM_GAUGE, KEYS, upOf } from '../camera/keys';
import type { CameraAudit, CameraKey, Chapter, ChapterId, KeyId, Ladder, LadderState, Mode, Vec3, WindowSpan, WindowState } from '../types';

// ---------------------------------------------------------------------------
// DESIGN §3.2's hold-in / hold-out and the one camera ease
// ---------------------------------------------------------------------------

/** DESIGN §3.2: every approach is 0.15 V hold-in + the move + 0.20 V hold-out. */
export const HOLD_IN_V = 0.15;
export const HOLD_OUT_V = 0.20;

/**
 * `--r-ease-rail-long` `cubic-bezier(.355, 0, .645, 1)`, the ONE ease every camera move uses.
 * For a symmetric `cubic-bezier(a, 0, 1−a, 1)` the peak derivative is exactly `1/(1−a)`, so
 * a = 0.355 gives the measured **1.550×**. `rail` (a = 0.6) is a 2.50× ease and is RETIRED
 * from camera use: the 1.1 V B3 approach on `rail` would peak at 4.88 dbl/V, over the cap.
 */
export const RAIL_LONG: readonly [number, number, number, number] = [0.355, 0, 0.645, 1];
export const RAIL_LONG_PEAK = 1.55;

function bezierAxis(p1: number, p2: number, u: number): number {
  const v = 1 - u;
  return 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u;
}

function bezierAxisDeriv(p1: number, p2: number, u: number): number {
  const v = 1 - u;
  return 3 * v * v * p1 + 6 * v * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/** y(x) for a cubic-bezier timing function: Newton on x(u) = t, bisection as the fallback. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let u = t;
  for (let i = 0; i < 8; i += 1) {
    const x = bezierAxis(x1, x2, u) - t;
    if (Math.abs(x) < 1e-9) return bezierAxis(y1, y2, u);
    const dx = bezierAxisDeriv(x1, x2, u);
    if (Math.abs(dx) < 1e-9) break;
    u -= x / dx;
  }
  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 60; i += 1) {
    u = (lo + hi) / 2;
    if (bezierAxis(x1, x2, u) < t) lo = u; else hi = u;
  }
  return bezierAxis(y1, y2, u);
}

export function railLong(t: number): number {
  return cubicBezier(RAIL_LONG[0], RAIL_LONG[1], RAIL_LONG[2], RAIL_LONG[3], t);
}

// ---------------------------------------------------------------------------
// The three ladders
// ---------------------------------------------------------------------------

type Row = {
  id: ChapterId;
  v0: number; v1: number; t0: number; t1: number;
  from?: ChapterId extends never ? never : Chapter['from'];
  to: Chapter['to'];
  via?: Vec3;
  cut?: boolean;
  win: Array<[WindowState, WindowState, number, number, WindowSpan['ease']]>;
};

/** Window transitions inside a chapter, in ABSOLUTE V. A `from === to` span is a hold. */
function spans(rows: Row['win']): WindowSpan[] {
  return rows.map(([from, to, v0, v1, ease]) => ({ from, to, v0, v1, ease }));
}

/**
 * DESIGN §3.5: a feed cut is 0.4 V. Close runs 0.00 → 0.45 on `toss`, `setKey` fires at
 * 0.45 → 0.50 on the first frame the hole is under 2 px, and the window opens 0.55 → 1.00 on
 * `ink`. `CUT_SETKEY_P` is where the camera is replaced.
 */
export const CUT_CLOSE_P = 0.45;
export const CUT_OPEN_P = 0.55;
export const CUT_SETKEY_P = 0.475;

function cutWindow(v0: number, v1: number, hold: WindowState, dest: WindowState): Row['win'] {
  const len = v1 - v0;
  return [
    [hold, 'slot', v0, v0 + CUT_CLOSE_P * len, 'toss'],
    ['slot', dest, v0 + CUT_OPEN_P * len, v1, 'ink'],
  ];
}

/** DESIGN §3.2. Fifteen chapters, 17.0 V, T = 3 V throughout. */
const DESKTOP: Row[] = [
  { id: 'H',  v0: 0.0,  v1: 0.8,  t0: 0.0,  t1: 2.4,  to: 'K0', win: [['hero', 'hero', 0.0, 0.4, 'smooth'], ['hero', 'nav', 0.4, 0.8, 'ink']] },
  { id: '1a', v0: 0.8,  v1: 3.0,  t0: 2.4,  t1: 9.0,  from: 'K0', to: 'K1', win: [['nav', 'nav', 0.8, 2.3, 'smooth'], ['nav', 'textR', 2.3, 3.0, 'ink']] },
  { id: '1b', v0: 3.0,  v1: 4.2,  t0: 9.0,  t1: 12.6, to: 'K1', win: [['textR', 'textR', 3.0, 4.2, 'smooth']] },
  { id: '2a', v0: 4.2,  v1: 5.9,  t0: 12.6, t1: 17.7, from: 'K1', to: 'K2', win: [['textR', 'nav', 4.2, 4.6, 'ink'], ['nav', 'nav', 4.6, 5.3, 'smooth'], ['nav', 'textL', 5.3, 5.9, 'ink']] },
  { id: '2b', v0: 5.9,  v1: 6.9,  t0: 17.7, t1: 20.7, to: 'K2', win: [['textL', 'textL', 5.9, 6.9, 'smooth']] },
  { id: '3a', v0: 6.9,  v1: 8.0,  t0: 20.7, t1: 24.0, from: 'K2', to: 'K3', win: [['textL', 'textR', 6.9, 8.0, 'ink']] },
  { id: '3b', v0: 8.0,  v1: 9.0,  t0: 24.0, t1: 27.0, to: 'K3', win: [['textR', 'textR', 8.0, 9.0, 'smooth']] },
  { id: '4c', v0: 9.0,  v1: 9.4,  t0: 27.0, t1: 28.2, from: 'K3', to: 'K4', cut: true, win: cutWindow(9.0, 9.4, 'textR', 'textL') },
  { id: '4b', v0: 9.4,  v1: 10.8, t0: 28.2, t1: 32.4, to: 'K4', win: [['textL', 'textL', 9.4, 10.8, 'smooth']] },
  { id: '5c', v0: 10.8, v1: 11.2, t0: 32.4, t1: 33.6, from: 'K4', to: 'K5', cut: true, win: cutWindow(10.8, 11.2, 'textL', 'textL') },
  { id: '5b', v0: 11.2, v1: 12.4, t0: 33.6, t1: 37.2, to: 'K5', win: [['textL', 'textL', 11.2, 12.4, 'smooth']] },
  { id: '6',  v0: 12.4, v1: 14.4, t0: 37.2, t1: 43.2, from: 'K5', to: 'K6', via: [20, 60, 60], win: [['textL', 'nav', 12.4, 12.9, 'ink'], ['nav', 'nav', 12.9, 14.4, 'smooth']] },
  { id: '6h', v0: 14.4, v1: 15.0, t0: 43.2, t1: 45.0, to: 'K6', win: [['nav', 'nav', 14.4, 15.0, 'smooth']] },
  { id: '7c', v0: 15.0, v1: 15.4, t0: 45.0, t1: 46.2, from: 'K6', to: 'K7', cut: true, win: cutWindow(15.0, 15.4, 'nav', 'textL') },
  { id: '7b', v0: 15.4, v1: 17.0, t0: 46.2, t1: 51.0, to: 'K7', win: [['textL', 'textL', 15.4, 17.0, 'smooth']] },
];

/**
 * DESIGN §9.1. The same fifteen chapters and the same T windows, 15.65 V.
 *
 * The four move lengths are SOLVED, not chosen: dive 2.05, B2 approach 1.65, B3 approach 1.20,
 * crane 2.55. Each move's remapped window is `len − 0.35`, its mean dbl/V is
 * `Δlog2(distance) / window` and its peak is that × 1.550. Setting the peak to the 4.0 cap and
 * solving for `len` gives 2.00 / 1.63 / 0.78 / 2.53, each rounded UP to the nearest 0.05 V,
 * except the B3 approach, held at 1.20 V because its 73.2°/V rotation — not its scale — is the
 * binding constraint. v1.0's 13.6 V ladder gave the dive 1.60 V, a 5.40 peak, failing the cap
 * outright.
 */
const MOBILE: Row[] = [
  { id: 'H',  v0: 0.00,  v1: 0.60,  t0: 0.0,  t1: 2.4,  to: 'M0', win: [['mobileHero', 'mobileHero', 0.00, 0.60, 'smooth']] },
  { id: '1a', v0: 0.60,  v1: 2.65,  t0: 2.4,  t1: 9.0,  from: 'M0', to: 'M1', win: [['mobileHero', 'mobile', 0.60, 2.65, 'ink']] },
  { id: '1b', v0: 2.65,  v1: 3.65,  t0: 9.0,  t1: 12.6, to: 'M1', win: [['mobile', 'mobile', 2.65, 3.65, 'smooth']] },
  { id: '2a', v0: 3.65,  v1: 5.30,  t0: 12.6, t1: 17.7, from: 'M1', to: 'M2', win: [['mobile', 'mobile', 3.65, 5.30, 'smooth']] },
  { id: '2b', v0: 5.30,  v1: 6.10,  t0: 17.7, t1: 20.7, to: 'M2', win: [['mobile', 'mobile', 5.30, 6.10, 'smooth']] },
  { id: '3a', v0: 6.10,  v1: 7.30,  t0: 20.7, t1: 24.0, from: 'M2', to: 'M3', win: [['mobile', 'mobile', 6.10, 7.30, 'smooth']] },
  { id: '3b', v0: 7.30,  v1: 8.10,  t0: 24.0, t1: 27.0, to: 'M3', win: [['mobile', 'mobile', 7.30, 8.10, 'smooth']] },
  { id: '4c', v0: 8.10,  v1: 8.50,  t0: 27.0, t1: 28.2, from: 'M3', to: 'M4', cut: true, win: cutWindow(8.10, 8.50, 'mobile', 'mobile') },
  { id: '4b', v0: 8.50,  v1: 9.70,  t0: 28.2, t1: 32.4, to: 'M4', win: [['mobile', 'mobile', 8.50, 9.70, 'smooth']] },
  { id: '5c', v0: 9.70,  v1: 10.10, t0: 32.4, t1: 33.6, from: 'M4', to: 'M5', cut: true, win: cutWindow(9.70, 10.10, 'mobile', 'mobile') },
  { id: '5b', v0: 10.10, v1: 11.10, t0: 33.6, t1: 37.2, to: 'M5', win: [['mobile', 'mobile', 10.10, 11.10, 'smooth']] },
  { id: '6',  v0: 11.10, v1: 13.65, t0: 37.2, t1: 43.2, from: 'M5', to: 'M6', win: [['mobile', 'mobile', 11.10, 13.65, 'smooth']] },
  { id: '6h', v0: 13.65, v1: 14.05, t0: 43.2, t1: 45.0, to: 'M6', win: [['mobile', 'mobile', 13.65, 14.05, 'smooth']] },
  { id: '7c', v0: 14.05, v1: 14.45, t0: 45.0, t1: 46.2, from: 'M6', to: 'M7', cut: true, win: cutWindow(14.05, 14.45, 'mobile', 'mobile') },
  { id: '7b', v0: 14.45, v1: 15.65, t0: 46.2, t1: 51.0, to: 'M7', win: [['mobile', 'mobile', 14.45, 15.65, 'smooth']] },
];

/**
 * DESIGN §9.2. Eight stills, 4.6 V, no camera moves at all — which is why `audit()` is never
 * run against it. Each chapter reuses the ChapterId of the beat HOLD it stands for, so
 * `Director.onChapter` consumers need no second vocabulary, and keeps its desktop T window so
 * the figures sit in that beat's end pose.
 *
 * `to` names the DESKTOP key. `mobile`'s `StillsFallback` maps K* -> M* by artboard; the still
 * set is `{K0..K7, M0..M7}-{d,m}.webp`, 32 files (DESIGN §9.2).
 */
const REDUCED: Row[] = [
  { id: 'H',  v0: 0.0, v1: 0.5, t0: 0.0,  t1: 2.4,  to: 'K0', win: [['hero', 'hero', 0.0, 0.5, 'shutter']] },
  { id: '1b', v0: 0.5, v1: 1.1, t0: 9.0,  t1: 12.6, to: 'K1', win: [['textR', 'textR', 0.5, 1.1, 'shutter']] },
  { id: '2b', v0: 1.1, v1: 1.7, t0: 17.7, t1: 20.7, to: 'K2', win: [['textL', 'textL', 1.1, 1.7, 'shutter']] },
  { id: '3b', v0: 1.7, v1: 2.3, t0: 24.0, t1: 27.0, to: 'K3', win: [['textR', 'textR', 1.7, 2.3, 'shutter']] },
  { id: '4b', v0: 2.3, v1: 2.9, t0: 28.2, t1: 32.4, to: 'K4', win: [['textL', 'textL', 2.3, 2.9, 'shutter']] },
  { id: '5b', v0: 2.9, v1: 3.5, t0: 33.6, t1: 37.2, to: 'K5', win: [['textL', 'textL', 2.9, 3.5, 'shutter']] },
  { id: '6h', v0: 3.5, v1: 3.9, t0: 43.2, t1: 45.0, to: 'K6', win: [['nav', 'nav', 3.5, 3.9, 'shutter']] },
  { id: '7b', v0: 3.9, v1: 4.6, t0: 46.2, t1: 51.0, to: 'K7', win: [['textL', 'textL', 3.9, 4.6, 'shutter']] },
];

export const TOTAL_V: Record<Mode, number> = { desktop: 17.0, mobile: 15.65, reduced: 4.6 };
/** DESIGN §3.5: the three feed cuts, on both artboards. */
export const CUT_CHAPTERS: readonly ChapterId[] = ['4c', '5c', '7c'];

const ROWS: Record<Mode, Row[]> = { desktop: DESKTOP, mobile: MOBILE, reduced: REDUCED };

function toChapter(r: Row): Chapter {
  const c: Chapter = { id: r.id, v0: r.v0, v1: r.v1, t0: r.t0, t1: r.t1, to: r.to, window: spans(r.win) };
  if (r.from) c.from = r.from;
  if (r.via) c.via = r.via;
  if (r.cut) c.cut = true;
  return c;
}

export const createLadder: (mode: Mode) => Ladder = (mode) => {
  const chapters = ROWS[mode].map(toChapter);
  const totalV = TOTAL_V[mode];

  function indexAt(V: number): number {
    const v = Math.min(Math.max(V, 0), totalV);
    for (let i = 0; i < chapters.length; i += 1) {
      if (v < chapters[i].v1 || i === chapters.length - 1) return i;
    }
    return chapters.length - 1;
  }

  function at(V: number): LadderState {
    const v = Math.min(Math.max(V, 0), totalV);
    const ch = chapters[indexAt(v)];
    const len = ch.v1 - ch.v0;
    const p = len <= 0 ? 0 : Math.min(Math.max((v - ch.v0) / len, 0), 1);
    return { V: v, chapter: ch.id, p, T: ch.t0 + p * (ch.t1 - ch.t0), mode };
  }

  function vOf(id: ChapterId, p = 0): number {
    const ch = chapters.find((c) => c.id === id);
    if (!ch) throw new Error(`ladder(${mode}): no chapter '${id}'`);
    return ch.v0 + p * (ch.v1 - ch.v0);
  }

  return { chapters, totalV, at, vOf, tOfV: (V) => at(V).T };
};

// ---------------------------------------------------------------------------
// Pure 3-vector math. No three.js: DESIGN §3.0's audit runs in vitest with no renderer, and
// `cam`'s tools/solve.mjs runs in 0.2 s in bare node.
// ---------------------------------------------------------------------------

type V3 = [number, number, number];

const sub = (a: Vec3, b: Vec3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const cross = (a: Vec3, b: Vec3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(a: Vec3): V3 {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function mix(a: Vec3, b: Vec3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * CRANE_VIA_NOTE — binding on `cam`.
 *
 * DESIGN §3.2 says the crane is "a quadratic Bézier through the via point (20, 60, 60), with
 * the same log-distance rule measured to the lookAt". Taken literally — direction derived from
 * that Bézier, `dir = unit(bezier(t) − target(t))` — the crane's rotation is no longer linear
 * in `t`: it bunches up as the camera passes over the lookAt, and `audit()` measures
 * **303.3 °/V**, which fails the 90 °/V cap outright.
 *
 * DESIGN's own audited figure for the crane is **85.2 °/V = 140.6° / 1.65 V**, and 140.6° is
 * exactly the world-quaternion angle between K5's and K6's end poses, measured here to the
 * last printed digit. §3.2 also states, of the crane specifically, that easing distance but
 * not direction is "what keeps `maxDegPerV` inside its cap on the crane" and that "rotation is
 * linear in the remapped `t`" — which is true of a slerp and false of the Bézier. The
 * quadratic Bézier reading contradicts §3.0's table; the slerp reading reproduces it.
 *
 * So `Chapter.via` is carried on the frozen interface but does NOT enter the position or the
 * orientation. If `cam` wants the via point's visible arc it must come from something that
 * leaves the angular rate at its mean, and the change has to be re-audited: a Bézier position
 * path fails the cap. (Since ERRATA 2026-12-03 21:15 no move slerps `dir` at all: position is
 * DERIVED from the orientation — see `cameraAt`.)
 */
export const CRANE_VIA_NOTE = 'via does not drive dir; see CRANE_VIA_NOTE in ladder.ts' as const;

/** A unit quaternion, (x, y, z, w). */
export type Quat = [number, number, number, number];

/** A camera pose: world position plus the world orientation quaternion. */
export interface Pose6 { pos: V3; q: Quat }

/** The three.js look-at basis: the camera eyes down −Z, so +Z points back from the subject. */
function basisFrom(pos: Vec3, look: Vec3, up: Vec3): [V3, V3, V3] {
  const bz = unit(sub(pos, look));
  let bx = cross(up, bz);
  if (len3(bx) < 1e-6) bx = cross(Math.abs(bz[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], bz);
  bx = unit(bx);
  const by = cross(bz, bx);
  return [bx, by, bz];
}

/** Rotation matrix (basis as columns) to quaternion, the standard branch-on-trace form. */
function quatFromBasis(bx: V3, by: V3, bz: V3): Quat {
  const [m00, m10, m20] = bx;
  const [m01, m11, m21] = by;
  const [m02, m12, m22] = bz;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

function quatDot(a: Quat, b: Quat): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/** Shortest-arc quaternion slerp. Constant axis, constant rate — linear in `t`. */
export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  let d = quatDot(a, b);
  let q: Quat = [b[0], b[1], b[2], b[3]];
  if (d < 0) { q = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
  if (d > 0.9995) {
    const o: Quat = [
      a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t,
      a[2] + (q[2] - a[2]) * t, a[3] + (q[3] - a[3]) * t,
    ];
    const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
    return [o[0] / l, o[1] / l, o[2] / l, o[3] / l];
  }
  const theta = Math.acos(Math.min(Math.max(d, -1), 1));
  const s = Math.sin(theta);
  const w1 = Math.sin((1 - t) * theta) / s;
  const w2 = Math.sin(t * theta) / s;
  return [a[0] * w1 + q[0] * w2, a[1] * w1 + q[1] * w2, a[2] * w1 + q[2] * w2, a[3] * w1 + q[3] * w2];
}

function poseFrom(pos: Vec3, look: Vec3, up: Vec3): Pose6 {
  const [bx, by, bz] = basisFrom(pos, look, up);
  return { pos: [pos[0], pos[1], pos[2]], q: quatFromBasis(bx, by, bz) };
}

/** The WORLD-QUATERNION angle between two camera orientations, in degrees. Not pitch, not yaw. */
export function poseAngleDeg(a: Pose6, b: Pose6): number {
  const d = Math.min(Math.abs(quatDot(a.q, b.q)), 1);
  return (2 * Math.acos(d) * 180) / Math.PI;
}

/** The remapped move parameter: 0.15 V of hold-in, then the move, then 0.20 V of hold-out. */
export function remapMove(p: number, lenV: number): number {
  const span = 1 - (HOLD_IN_V + HOLD_OUT_V) / lenV;
  if (span <= 0) return Math.min(Math.max(p, 0), 1);
  return Math.min(Math.max((p - HOLD_IN_V / lenV) / span, 0), 1);
}

// ---------------------------------------------------------------------------
// ERRATA 2026-12-03 21:15 — orientation first, position derived; roll held while the horizon shows
// ---------------------------------------------------------------------------

const Y_UP: V3 = [0, 1, 0];

/** `v` rotated by the unit quaternion `q`: v + w·t + q.xyz × t, with t = 2 · q.xyz × v. */
export function rotateByQuat(q: Quat, v: Vec3): V3 {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
}

/** The camera's view direction: three.js cameras look down their local −Z. */
export function forwardOf(q: Quat): V3 {
  return rotateByQuat(q, [0, 0, -1]);
}

/**
 * HORIZON ROLL, in degrees: the angle of the camera's right axis out of the horizontal plane,
 * signed by `atan2(right.y, up.y)`. 0 means the horizon projects LEVEL. It is undefined only when
 * the camera looks exactly along world Y, where there is no horizon to tilt.
 */
export function rollDeg(q: Quat): number {
  const bx = rotateByQuat(q, [1, 0, 0]);
  const by = rotateByQuat(q, [0, 1, 0]);
  return (Math.atan2(bx[1], by[1]) * 180) / Math.PI;
}

/** The zero-roll orientation looking along `fwd`: three.js's look-at basis with up (0, 1, 0). */
function levelQuat(fwd: Vec3): Quat {
  const bz = unit([-fwd[0], -fwd[1], -fwd[2]]);
  let bx = cross(Y_UP, bz);
  if (len3(bx) < 1e-9) bx = cross([1, 0, 0], bz);
  bx = unit(bx);
  return quatFromBasis(bx, cross(bz, bx), bz);
}

function quatAngle(a: Quat, b: Quat): number {
  return 2 * Math.acos(Math.min(Math.abs(quatDot(a, b)), 1));
}

/**
 * THE GATE FRAME. ERRATA 21:15: "Roll may begin only once the horizon's projected fy is < 0 for
 * the current vertical FOV." `cameraAt` is a pure function of the ladder — the rig, the audit and
 * `tools/solve.mjs` all call it with no viewport — so the gate is taken against the TALLEST frame
 * the ladder is drawn in, and then it holds on every shorter one:
 *
 *     tan(vertical half-angle) = HORIZON_GATE_HW × (FILM_GAUGE / 2) / f(t)
 *
 * three.js sets the film height to `filmGauge / aspect` on a landscape frame and to `filmGauge`
 * in portrait, so `HW` is the frame's h/w on landscape and 1 in portrait. Desktop 0.80 is a 5:4
 * monitor (1280 × 1024): above DESIGN's desktop matrix (16:10 0.625; 16:9 with the hero's
 * k 1.155 and its +Δfy shift ≈ 0.685), and the "taller than 16:10" branch of keys.ts's
 * `aspectAdaptation` only shrinks it further (k 1, Δfy < 0). Mobile 1.0 is any portrait frame.
 * A desktop-artboard window taller than 5:4 (≥ 1240 px wide and nearly square) is NOT covered;
 * covering it costs the crane ≈ 1.2 °/V of its cap margin (see `cameraAt`).
 */
export const HORIZON_GATE_HW: Readonly<Record<Mode, number>> = { desktop: 0.8, mobile: 1.0, reduced: 0.8 };
/** Extra pitch past the gate before roll may begin, so the horizon clears the frame top. */
export const ROLL_RELEASE_MARGIN_DEG = 0.5;

/** tan of the gate frame's vertical half-angle at focal length `f` (mm). */
export function gateTanHalfV(mode: Mode, f: number): number {
  return (HORIZON_GATE_HW[mode] * FILM_GAUGE) / 2 / f;
}

/**
 * How one move turns: two legs at ONE constant angular rate.
 *
 * `seg1` is LEVEL: zero-roll orientations whose heading `h` and pitch `p` are lerped linearly.
 * That is the cheapest level path there is, not just a convenient one: a zero-roll frame turns
 * at angular velocity ḣ·Ŷ + ṗ·r̂ with r̂ (the camera's right) horizontal, so its rate is exactly
 * √(ḣ² + ṗ²) — the (heading, pitch) plane is FLAT for level frames, straight lines are its
 * shortest paths, and the rate is constant along them. (A great circle of view directions with
 * level frames measured 0.70 % slower than the slerp on mobile 3a; this measures 0.16 %.)
 * `seg2` is one quaternion slerp from `qr` (level, at the release heading and pitch) to the end
 * key. `tr` is the move-t of the hand-over, set so both legs share one angular rate.
 *   level    both keys are level: seg1 runs the whole move (tr = 1), roll is 0 throughout.
 *   release  the end key rolls (K6, M6): seg1 tilts the horizon out of the gate frame, then
 *            seg2 brings the roll in — roll begins only after the horizon has gone.
 *   slerp    both keys roll, or the horizon is never in frame: the plain slerp.
 * A move whose START key rolls is planned end-to-start and read backwards (`reversed`).
 */
export interface MovePlan {
  kind: 'level' | 'release' | 'slerp';
  reversed: boolean;
  tr: number;
  qa: Quat;
  qb: Quat;
  /** seg1's start and end heading / pitch, radians. `hr − ha` is the unwrapped heading turn. */
  ha: number;
  pa: number;
  hr: number;
  pr: number;
  qr: Quat;
  /** seg1 + seg2, in degrees: the move's whole rotation. */
  totalDeg: number;
  /** The pitch at which roll is released, degrees (release plans only). */
  releasePitchDeg: number | null;
}

const ROLL_EPS_DEG = 1e-6;
const DEG = Math.PI / 180;

function headingPitchDir(h: number, p: number): V3 {
  return [Math.cos(p) * Math.sin(h), Math.sin(p), Math.cos(p) * Math.cos(h)];
}
const headingOf = (f: V3): number => Math.atan2(f[0], f[2]);
const pitchOf = (f: V3): number => Math.asin(Math.min(Math.max(f[1], -1), 1));
/** The signed heading turn a → b, in (−π, π]. */
function headingTurn(a: number, b: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

const isRolled = (q: Quat): boolean => {
  const f = forwardOf(q);
  return Math.abs(f[1]) > 1 - 1e-12 || Math.abs(rollDeg(q)) > ROLL_EPS_DEG;
};

/** f(t) on a move, eased in log space on `railLong` (§3.2). */
function lensF(a: CameraKey, b: CameraKey, t: number): number {
  return Math.exp(Math.log(a.f) + (Math.log(b.f) - Math.log(a.f)) * railLong(t));
}

function slerpPlanOf(qa: Quat, qb: Quat): MovePlan {
  const fa = forwardOf(qa);
  return {
    kind: 'slerp', reversed: false, tr: 0, qa, qb, ha: headingOf(fa), pa: pitchOf(fa), hr: headingOf(fa),
    pr: pitchOf(fa), qr: qa, totalDeg: quatAngle(qa, qb) / DEG, releasePitchDeg: null,
  };
}

/**
 * Plan a move whose START is level and whose END rolls. The release sits at the gate pitch
 * plus `ROLL_RELEASE_MARGIN_DEG` below the horizon, at the heading that makes the whole rotation
 * (seg1 + seg2) shortest: a 2.5° scan over ±90° of heading turn, then a golden section. The gate
 * depends on f at the hand-over and the hand-over on the split, so the two are iterated to a
 * fixed point (eight rounds; on the shipped keys it settles in four).
 */
function planRelease(a: CameraKey, b: CameraKey, mode: Mode, fAt: (t: number) => number): MovePlan {
  const qa = poseFrom(a.pos, a.look, upOf(a)).q;
  const qb = poseFrom(b.pos, b.look, upOf(b)).q;
  const fa = forwardOf(qa);
  const ha = headingOf(fa);
  const pa = pitchOf(fa);
  const pb = pitchOf(forwardOf(qb));

  const cost = (dh: number, pr: number) => {
    const l1 = Math.hypot(dh, pr - pa);
    return { dh, l1, l2: quatAngle(levelQuat(headingPitchDir(ha + dh, pr)), qb) };
  };

  let tr = 0.2;
  let best = cost(0, pa);
  let pr = pa;
  for (let round = 0; round < 8; round += 1) {
    pr = -(Math.atan(gateTanHalfV(mode, fAt(tr))) + ROLL_RELEASE_MARGIN_DEG * DEG);
    // The horizon is already above the gate frame at the start: nothing to hold.
    if (pa <= pr) return slerpPlanOf(qa, qb);
    // The END key shows the horizon with its roll: no level path can reach it. Never true of
    // the shipped keys (ladder.test.ts proves it); the slerp is the honest fallback.
    if (pb > pr) return slerpPlanOf(qa, qb);
    let bh = 0;
    let bc = Infinity;
    for (let dh = -90; dh <= 90; dh += 2.5) {
      const c = cost(dh * DEG, pr);
      if (c.l1 + c.l2 < bc) { bc = c.l1 + c.l2; bh = dh * DEG; }
    }
    let lo = bh - 2.5 * DEG;
    let hi = bh + 2.5 * DEG;
    for (let i = 0; i < 48; i += 1) {
      const c1 = cost(lo + (hi - lo) * 0.381966, pr);
      const c2 = cost(lo + (hi - lo) * 0.618034, pr);
      if (c1.l1 + c1.l2 <= c2.l1 + c2.l2) hi = c2.dh; else lo = c1.dh;
    }
    best = cost((lo + hi) / 2, pr);
    tr = best.l1 / (best.l1 + best.l2);
  }
  const hr = ha + best.dh;
  return {
    kind: 'release', reversed: false, tr, qa, qb, ha, pa, hr, pr, qr: levelQuat(headingPitchDir(hr, pr)),
    totalDeg: (best.l1 + best.l2) / DEG, releasePitchDeg: pr / DEG,
  };
}

function buildPlan(a: CameraKey, b: CameraKey, mode: Mode): MovePlan {
  const qa = poseFrom(a.pos, a.look, upOf(a)).q;
  const qb = poseFrom(b.pos, b.look, upOf(b)).q;
  const rollA = isRolled(qa);
  const rollB = isRolled(qb);
  if (!rollA && !rollB) {
    const fa = forwardOf(qa);
    const fb = forwardOf(qb);
    const ha = headingOf(fa);
    const pa = pitchOf(fa);
    const hr = ha + headingTurn(ha, headingOf(fb));
    const pr = pitchOf(fb);
    return {
      kind: 'level', reversed: false, tr: 1, qa, qb, ha, pa, hr, pr, qr: qb,
      totalDeg: Math.hypot(hr - ha, pr - pa) / DEG, releasePitchDeg: null,
    };
  }
  if (!rollA) return planRelease(a, b, mode, (t) => lensF(a, b, t));
  if (!rollB) return { ...planRelease(b, a, mode, (t) => lensF(a, b, 1 - t)), reversed: true };
  return slerpPlanOf(qa, qb);
}

const PLANS = new Map<string, MovePlan>();
const keySig = (k: CameraKey): string => `${k.pos.join(',')}|${k.look.join(',')}|${k.f}|${upOf(k).join(',')}`;

/**
 * The plan for the move `a → b` on `mode`, cached on the keys' VALUES (pos, look, f, up), so a
 * tool that edits a key in place gets a fresh plan rather than a stale one.
 */
export function movePlan(a: CameraKey, b: CameraKey, mode: Mode): MovePlan {
  const sig = `${mode}#${keySig(a)}#${keySig(b)}`;
  let p = PLANS.get(sig);
  if (!p) { p = buildPlan(a, b, mode); PLANS.set(sig, p); }
  return p;
}

/** The orientation a plan gives at move-t `t` (the remapped t, linear in V). */
export function planQuat(p: MovePlan, t: number): Quat {
  const s = p.reversed ? 1 - t : t;
  if (p.kind === 'slerp') return quatSlerp(p.qa, p.qb, s);
  if (s <= p.tr) {
    const u = p.tr > 0 ? s / p.tr : 1;
    return levelQuat(headingPitchDir(p.ha + (p.hr - p.ha) * u, p.pa + (p.pr - p.pa) * u));
  }
  return quatSlerp(p.qr, p.qb, (s - p.tr) / (1 - p.tr));
}

/** The lookAt the ladder interpolates at `V`: the key's on a hold or cut, lerped on a move. */
export function lookAtAt(ladder: Ladder, V: number): V3 {
  const ch = chapterAt(ladder, V);
  if (ch.cut || !ch.from) {
    const k = KEYS[keyAt(ladder, V)];
    return [k.look[0], k.look[1], k.look[2]];
  }
  const a = KEYS[ch.from];
  const b = KEYS[ch.to ?? ch.from];
  return mix(a.look, b.look, remapMove(ladder.at(V).p, ch.v1 - ch.v0));
}

/**
 * The camera pose at scroll position `V`. ERRATA 2026-12-03 21:15 re-rules DESIGN §3.2:
 *
 *     q(t)   = the move's orientation (`movePlan`, below), linear in the remapped t
 *     pos(t) = look(t) − forward(q(t)) · d(t),   d(t) = exp(lerp(ln d0, ln d1, railLong(t)))
 *
 * so the camera looks at its own lookAt BY CONSTRUCTION. Until 21:15 the position came from a
 * separately slerped unit offset `dir(t)`; on the crane that `dir` and the slerped orientation
 * parted by 29.04° at V 13.35–13.40, and the hero road and printer left the frame for ~0.7 V.
 * `target` is still lerped linearly and only the log-distance and `f` ride `railLong`, so every
 * move's doublings/V is unchanged to the last digit.
 *
 * ROLL. "Roll is held at 0° until the horizon has left the frame." A move between two level
 * keys (every move but the crane) is level throughout: zero-roll frames with heading and pitch
 * lerped linearly, which is the shortest level path and runs at a constant angular rate. The crane ends on K6's up (1, 0, 0) — a 48.8°
 * roll — so it tilts level until the horizon is above the gate frame (`HORIZON_GATE_HW`) and
 * only then slerps the rest of the way (`MovePlan`). That costs rotation, and it cannot be
 * free: the single slerp is the unique shortest — and so the unique lowest-peak — path between
 * two orientations, and it rolls the horizon from the first frame of the move (−7.9° by
 * V 12.70). The cheapest level-first path found yaws the hand-over 21.38° off K5's heading
 * (release pitch −15.41°, hand-over at t 0.2016) and measures 88.7332 °/V on desktop against
 * the slerp's 85.2083 (mobile 44.1 → 44.18), inside the 90 °/V cap. ladder.test.ts holds both the cap and the exact figures.
 *
 * Holds are evaluated as STATIC keys. DESIGN §3.0's audited tables list only the four moves
 * and the three cuts, and the authored intra-hold refinements (H's ×0.97 dolly, K2's 1.0° pan,
 * K3's 6° tilt, K5's 3 % dolly + 0.8° tilt) are the world timeline's — `cam`'s `chapters.ts` —
 * and all sit two orders of magnitude under both caps.
 */
export function cameraAt(ladder: Ladder, V: number): Pose6 & { f: number; d: number } {
  const s = ladder.at(V);
  const ch = ladder.chapters.find((c) => c.id === s.chapter);
  if (!ch) throw new Error(`cameraAt: no chapter for V ${V}`);

  const resolve = (id: Chapter['to']) => {
    if (!id) throw new Error(`cameraAt: chapter '${ch.id}' has no key`);
    return KEYS[id];
  };

  // A feed cut is a REPLACEMENT, not a move: constant before the midpoint, constant after.
  if (ch.cut) {
    const k = s.p < CUT_SETKEY_P ? resolve(ch.from ?? ch.to) : resolve(ch.to);
    return { ...poseFrom(k.pos, k.look, upOf(k)), f: k.f, d: distanceOf(k) };
  }

  if (!ch.from) {
    const k = resolve(ch.to);
    return { ...poseFrom(k.pos, k.look, upOf(k)), f: k.f, d: distanceOf(k) };
  }

  const a = KEYS[ch.from];
  const b = resolve(ch.to);
  const t = remapMove(s.p, ch.v1 - ch.v0);
  const e = railLong(t);

  const look = mix(a.look, b.look, t);
  const d0 = distanceOf(a);
  const d1 = distanceOf(b);
  const d = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * e);
  const f = Math.exp(Math.log(a.f) + (Math.log(b.f) - Math.log(a.f)) * e);   // lens eased in log space

  // ORIENTATION FIRST. It is never a basis rebuilt per frame from a slerped dir and a slerped up:
  // on the crane `up` turns +Y -> +X while the view passes near vertical, `cross(up, dir)` is
  // ill-conditioned there and the audit measured 145.6 °/V. The plan's two legs (a level
  // great-circle leg and a quaternion slerp) are both gimbal-free and run at one constant rate.
  const q = planQuat(movePlan(a, b, s.mode), t);

  // POSITION SECOND, from the orientation (ERRATA 21:15): the camera's +Z points back from the
  // subject, so pos = look + back · d = look − forward · d.
  const back = rotateByQuat(q, [0, 0, 1]);
  const pos: V3 = [look[0] + back[0] * d, look[1] + back[1] * d, look[2] + back[2] * d];

  return { pos, q, f, d };
}

// ---------------------------------------------------------------------------
// DESIGN §3.0 — audit()
// ---------------------------------------------------------------------------

/** DESIGN §3.0: 0.005 V step, 0.05 V sliding window. At 1440×900 the step is 4.5 px of
 *  scroll — under one wheel notch — so no move can hide between samples. */
export const AUDIT_STEP_V = 0.005;
export const AUDIT_WINDOW_V = 0.05;
/** DESIGN §3.0's caps. They apply to BOTH artboards; there is no desktop-only exemption. */
export const CAP_DOUBLINGS_PER_V = 4.0;
export const CAP_DEG_PER_V = 90;
/** DESIGN §3.5: 0.45 / 0.005 + 1 = 91 dropped window starts per cut × 3 non-overlapping cuts. */
export const EXPECTED_EXCLUDED_WINDOWS = 273;

export interface AuditDetail extends CameraAudit {
  /** Where each peak was found, for the dev panel and for `tools/solve.mjs`'s report. */
  atDoublings: number;
  atDeg: number;
  sampledWindows: number;
  /** Peak of both series per chapter, cuts reported as `excluded`. */
  perChapter: Array<{ id: ChapterId; doublingsPerV: number; degPerV: number; excluded: boolean }>;
}

/**
 * The scale audit of DESIGN §3.0, with the cut exclusion IN THE ALGORITHM.
 *
 * For each window start `V` on the 0.005 V grid:
 *   `doublings/V = |log2(d(V + 0.05) / d(V))| / 0.05`, where `d` is |position − lookAt|;
 *   `deg/V`      = the WORLD-QUATERNION angle between the two ends / 0.05 — not pitch, not yaw.
 *
 * **A window is DROPPED, not scored 0, when any part of it lies inside a feed-cut chapter.**
 * The camera is not moved through a cut, it is REPLACED, and a replacement is not a move. The
 * three desktop cuts jump 3.229 / 3.700 / 1.334 doublings and 111.1° / 114.9° / 87.6°
 * instantaneously, and the mobile cuts 1.539 / 3.047 / 3.920 and 142.1° / 179.0° / 100.8°; a
 * window straddling one would report ≈ 26.67–78.40 doublings/V and ≈ 1 752–3 580 °/V and fail
 * the caps by construction. (RE-MEASURED 2026-12-03 by cam2 after the K3/K4 look-only nudges
 * and ERRATA 18:10's K7 re-solve; the figures were 1.338 doublings, 110.9° / 120.1°,
 * ≈ 26.75–78.40 doublings/V and ≈ 2 016–3 580 °/V.) (7c's figures and both ranges were re-measured at the Wave 1b-b
 * merge: cam's K0/K7 re-solve moved 7c from 2.867 / 130.0, and the old "57–74 / 2 000–2 600"
 * was the desktop three alone, before that solve. DESIGN §3.0:623 still carries the stale
 * pair and is filed for the orchestrator.) Scoring them 0 would be a lie about the data. v1.0 asserted this
 * exclusion only in prose, which is the bug this closes.
 */
export function auditLadder(ladder: Ladder): AuditDetail {
  if (ladder.chapters.every((c) => !c.from)) {
    throw new Error(
      'auditLadder: the reduced ladder has no camera moves at all, so DESIGN §9.2 does not run audit() against it.',
    );
  }

  const cuts = ladder.chapters.filter((c) => c.cut).map((c) => ({ v0: c.v0, v1: c.v1 }));
  const eps = 1e-9;
  const lastStart = ladder.totalV - AUDIT_WINDOW_V;
  const steps = Math.round(lastStart / AUDIT_STEP_V);

  const straddlesCut = (v: number): boolean =>
    cuts.some((c) => v + AUDIT_WINDOW_V >= c.v0 - eps && v <= c.v1 + eps);

  const chapterOf = (v: number): ChapterId => ladder.at(v).chapter;

  const per = new Map<ChapterId, { doublingsPerV: number; degPerV: number; excluded: boolean }>();
  for (const c of ladder.chapters) per.set(c.id, { doublingsPerV: 0, degPerV: 0, excluded: Boolean(c.cut) });

  let maxDoublingsPerV = 0;
  let maxDegPerV = 0;
  let atDoublings = 0;
  let atDeg = 0;
  let excludedWindows = 0;
  let sampledWindows = 0;

  for (let i = 0; i <= steps; i += 1) {
    const v = i * AUDIT_STEP_V;
    if (straddlesCut(v)) {
      excludedWindows += 1;
      continue;
    }
    sampledWindows += 1;

    const a = cameraAt(ladder, v);
    const b = cameraAt(ladder, v + AUDIT_WINDOW_V);

    const doublingsPerV = Math.abs(Math.log2(b.d / a.d)) / AUDIT_WINDOW_V;
    const degPerV = poseAngleDeg(a, b) / AUDIT_WINDOW_V;

    if (doublingsPerV > maxDoublingsPerV) { maxDoublingsPerV = doublingsPerV; atDoublings = v; }
    if (degPerV > maxDegPerV) { maxDegPerV = degPerV; atDeg = v; }

    const row = per.get(chapterOf(v + AUDIT_WINDOW_V / 2));
    if (row) {
      row.doublingsPerV = Math.max(row.doublingsPerV, doublingsPerV);
      row.degPerV = Math.max(row.degPerV, degPerV);
    }
  }

  return {
    maxDoublingsPerV,
    maxDegPerV,
    excludedWindows,
    atDoublings,
    atDeg,
    sampledWindows,
    perChapter: ladder.chapters.map((c) => ({ id: c.id, ...per.get(c.id)! })),
  };
}

/** The instantaneous jump a cut makes, for the record. DESIGN §3.5 tabulates all six. */
export function cutJump(ladder: Ladder, id: ChapterId): { doublings: number; deg: number } {
  const ch = ladder.chapters.find((c) => c.id === id);
  if (!ch?.cut || !ch.from || !ch.to) throw new Error(`cutJump: '${id}' is not a feed cut`);
  const a = KEYS[ch.from];
  const b = KEYS[ch.to];
  return {
    doublings: Math.abs(Math.log2(distanceOf(b) / distanceOf(a))),
    deg: poseAngleDeg(poseFrom(a.pos, a.look, upOf(a)), poseFrom(b.pos, b.look, upOf(b))),
  };
}

/**
 * The inverse of `tOfV`. `CameraRig.setTime(T, mode)` takes PATH SECONDS, and only the
 * desktop ladder satisfies T = 3V — the mobile ladder shares desktop's T windows with its
 * own V lengths (2.05 / 1.65 / 1.20 / 2.55 V on the four moves, 15.65 V in all), so dividing
 * by 3 is wrong there by up to 1.35 V. Every consumer that holds a T and needs a V goes
 * through here. Both artboards' T windows are identical, so `T` is artboard-independent and
 * this is the one place the two diverge.
 */
export function vOfT(ladder: Ladder, T: number): number {
  const chapters = ladder.chapters;
  const first = chapters[0];
  const last = chapters[chapters.length - 1];
  if (T <= first.t0) return first.v0;
  if (T >= last.t1) return last.v1;
  for (const c of chapters) {
    if (T < c.t1 || c === last) {
      const len = c.t1 - c.t0;
      const p = len <= 0 ? 0 : (T - c.t0) / len;
      return c.v0 + Math.min(Math.max(p, 0), 1) * (c.v1 - c.v0);
    }
  }
  return last.v1;
}

/** The chapter live at `V`, as an object rather than an id. Throws on an unknown state. */
export function chapterAt(ladder: Ladder, V: number): Chapter {
  const id = ladder.at(V).chapter;
  const ch = ladder.chapters.find((c) => c.id === id);
  if (!ch) throw new Error(`chapterAt: no chapter for V ${V}`);
  return ch;
}

/**
 * The key a chapter is SHOWING at progress `p` — the one `__rcpt.probe().key` reports.
 * On a move this is the destination; on a cut it is `from` before the midpoint and `to`
 * after, which is the frame-exact answer the cut's acceptance checks.
 */
export function keyAt(ladder: Ladder, V: number): KeyId {
  const ch = chapterAt(ladder, V);
  if (ch.cut && ch.from) return ladder.at(V).p < CUT_SETKEY_P ? ch.from : (ch.to ?? ch.from);
  if (ch.to) return ch.to;
  if (ch.from) return ch.from;
  throw new Error(`keyAt: chapter '${ch.id}' names no key`);
}

/**
 * DESIGN §3.2's ease token for a segment, by name. `'railLong'` for every approach and the
 * crane, `'cut'` for 4c / 5c / 7c, `'hold'` when the two keys are the same.
 */
export function easeBetween(ladder: Ladder, from: KeyId, to: KeyId): 'railLong' | 'cut' | 'hold' {
  if (from === to) return 'hold';
  const ch = ladder.chapters.find((c) => c.from === from && c.to === to);
  if (ch?.cut) return 'cut';
  return 'railLong';
}
