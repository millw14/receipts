/**
 * src/design/glyphs/paths.ts — the Receipts glyph set. Owner `dsys`, Wave 1a.
 *
 * DESIGN v1.1 §6: every mark is ours. Single-stroke SVG on a 24 x 24 viewBox,
 * stroke 1.75, drawn with `pathLength=1` so a dashoffset of 1 -> 0 animates any
 * glyph. Two groups: 17 hand marks (round caps and joins) and 18 UI marks
 * (square caps, mitred joins, plus the §6.1 house signature).
 *
 * PROVENANCE (DESIGN §6.1). Every glyph in this file was drawn from scratch on
 * the 24 x 24 grid. None is traced from, imported from, or derived from any
 * icon library, and none carries a coordinate taken from any reference site.
 *
 * THE HOUSE SIGNATURE IS COMPUTED, NOT DRAWN BY EYE (§6.1 rule 2). Each UI mark
 * is authored as plain polylines; `applyNotch` then finds the mark's LONGEST
 * STRAIGHT EDGE, measures 30 % along it from the edge's start point in path
 * order, and splices a 1.5u-wide, 1.5u-deep square step into it, biting toward
 * the glyph's centre. That is why the signature is present and MEASURABLE on
 * every UI glyph rather than approximately on most of them: the geometry is
 * derived from one function, and `GLYPH_NOTCHES` publishes the edge, its
 * length, the fraction and the notch size for every mark so a harness can check
 * all eighteen without reading the path strings.
 *
 * Exports `GLYPH_NAMES` and `GLYPH_PATHS` in the shape REQUESTS asks for, so
 * `/dev/glyphs/page.tsx` (owner `core`) can stop reading `src/stage/stub/glyphs.ts`.
 *
 * React + CSS only: no gsap, three or lenis anywhere under `src/design/**`
 * (BUILD-PLAN §1 rule 5).
 */

/** DESIGN §6: stroke 1.75 on the 24 x 24 grid, with no per-icon exceptions. */
export const GLYPH_STROKE = 1.75;
/** The one grid every mark is drawn on. */
export const GLYPH_VIEWBOX = 24;
/** DESIGN §6: marks draw at 120 px/s; `pathLength` 1 makes that one normalised run. */
export const MARK_DRAW_PX_PER_S = 120;
/** DESIGN §6.1 rule 2: the notch is 1.5u wide and 1.5u deep. */
export const NOTCH_U = 1.5;
/** DESIGN §6.1 rule 2: centred at 30 % of the longest straight edge. */
export const NOTCH_AT = 0.3;

/** DESIGN §6: hand marks take ROUND caps and joins, UI marks SQUARE (§6.1 rule 1). */
export type GlyphGroup = "hand" | "ui";

type Pt = readonly [number, number];

/**
 * The authored form of one glyph.
 *
 * `polys` are straight polylines — the only segments the notch may land on.
 * `curves` are raw `d` fragments for the arcs and freehand sweeps a hand mark
 * needs; they are appended untouched and are never notched.
 */
interface GlyphSpec {
  readonly group: GlyphGroup;
  readonly polys?: readonly (readonly Pt[])[];
  readonly curves?: readonly string[];
}

const C = GLYPH_VIEWBOX / 2; // 12, the grid centre the notch bites toward

const r3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * A serrated run of `teeth` V-teeth from `a` to `b`, apex `depth` below the run.
 * The logo's tear edge and nothing else; the HUD tape's teeth are §7.2's, in CSS.
 */
function teeth(a: Pt, b: Pt, count: number, depth: number): Pt[] {
  const out: Pt[] = [a];
  const dx = (b[0] - a[0]) / count;
  const dy = (b[1] - a[1]) / count;
  for (let i = 0; i < count; i++) {
    out.push([a[0] + dx * (i + 0.5), a[1] + dy * (i + 0.5) + depth]);
    out.push([a[0] + dx * (i + 1), a[1] + dy * (i + 1)]);
  }
  return out;
}

/**
 * ERRATA 2026-12-03 19:12: the overshoot arc is drawn at rx, ry x 1.06, with the
 * ring's start rotated 8 deg off the major axis. As first built, the overshoot
 * retraced the ellipse it had just closed, so every hand ring rendered as a clean
 * CSS pill: a pen that passes its own start never lands back on its own line.
 */
export const RING_OVERSHOOT_GROW = 1.06;
/** Degrees the start is rotated (screen y-down, so negative is counter-clockwise: up off 3 o'clock). */
export const RING_START_DEG = -8;

/**
 * An ellipse as two half-arcs, then a closing overshoot arc of `over` degrees (§6).
 *
 * With `over > 0` (a HAND ring) the pen starts `RING_START_DEG` off the major
 * axis, closes the ellipse back on that start, and the overshoot then runs on
 * an ellipse `RING_OVERSHOOT_GROW` x larger about the same centre, so the tail
 * passes OUTSIDE the start and ends `over` degrees past it — 0.51u outside the
 * first stroke at the ring glyph's rx 8.5, about a third of the 1.75 stroke.
 * The arc command's radii are the grown ones, so the tail curves with the
 * larger ellipse rather than cutting a chord.
 *
 * With `over === 0` (the `clock` face, a UI mark) the result is the plain closed
 * circle from 3 o'clock, byte-identical to the first build (its trailing arc is
 * zero-length and draws nothing): a UI mark has no pen.
 */
export function ringPath(rx: number, ry: number, over: number): string {
  if (over <= 0) {
    return (
      `M${r3(C + rx)} ${C}` +
      `A${rx} ${ry} 0 1 1 ${r3(C - rx)} ${C}` +
      `A${rx} ${ry} 0 1 1 ${r3(C + rx)} ${C}` +
      `A${rx} ${ry} 0 0 1 ${r3(C + rx)} ${C}`
    );
  }
  const rad = (d: number) => (d * Math.PI) / 180;
  const at = (deg: number, k: number) => `${r3(C + k * rx * Math.cos(rad(deg)))} ${r3(C + k * ry * Math.sin(rad(deg)))}`;
  const s = RING_START_DEG;
  const k = RING_OVERSHOOT_GROW;
  return (
    `M${at(s, 1)}` +
    `A${rx} ${ry} 0 1 1 ${at(s + 180, 1)}` +
    `A${rx} ${ry} 0 1 1 ${at(s, 1)}` +
    `A${r3(k * rx)} ${r3(k * ry)} 0 0 1 ${at(s + over, k)}`
  );
}

/**
 * The hand loop of the circled numerals: a circle of radius `r` left open by
 * `gap` of its circumference (§6: "open hand loop with a 10% gap").
 */
function openLoop(r: number, gap: number): string {
  const half = (gap / 2) * 2 * Math.PI; // radians of half the gap
  const sx = r3(C + r * Math.cos(half));
  const sy = r3(C + r * Math.sin(half));
  const ex = r3(C + r * Math.cos(-half));
  const ey = r3(C + r * Math.sin(-half));
  return `M${sx} ${sy}A${r} ${r} 0 1 1 ${ex} ${ey}`;
}

/* ------------------------------------------------------------------------- *
 * The authored glyphs, in DESIGN §6's order.
 * ------------------------------------------------------------------------- */

const LOOP = openLoop(9, 0.1);

const SPECS = {
  /* ---- Hand marks (§6): one stroke, visible overshoot, round caps ---- */
  "num-1": { group: "hand", curves: [LOOP, "M10.6 9.7C11.1 9.1 11.6 8.5 12.1 8C12 10.7 12.1 13.5 12 16.1"] },
  "num-2": { group: "hand", curves: [LOOP, "M9.7 9.6C10.4 7.7 14 8.2 14.1 10.3C14.2 12.4 10.1 13.6 9.8 16.1C11.3 16 12.9 16.1 14.4 16"] },
  "num-3": { group: "hand", curves: [LOOP, "M9.9 8.7C12.4 7.4 14.6 9.7 12.7 11.4C14.9 11.9 14.7 15.7 11.4 15.9C10.6 16 10 15.6 9.7 15"] },
  "num-4": { group: "hand", curves: [LOOP, "M13.4 16.1C13.5 13.4 13.3 10.7 13.4 8C11.9 10 10.5 11.9 9.5 13.6C11.2 13.7 12.9 13.6 14.6 13.6"] },
  "num-5": { group: "hand", curves: [LOOP, "M14 8C12.7 8.1 11.4 8 10.1 8.1C10 9.2 10 10.3 9.9 11.4C12.5 10.5 14.9 11.8 14.5 13.9C14.1 15.9 11.5 16.6 9.8 15.2"] },
  "num-6": { group: "hand", curves: [LOOP, "M14 8.3C11.1 8.7 9.7 11 9.8 13.2C9.9 15.4 11.7 16.4 12.9 15.9C14.3 15.3 14.6 13.1 13.1 12.4C11.7 11.7 10.1 12.5 9.9 13.7"] },
  "arrow-straight": {
    group: "hand",
    curves: ["M3.4 12.6C8.9 11.7 15 12 20.6 11.3", "M17.3 8.4C18.4 9.4 19.5 10.4 20.6 11.3C19.5 12.4 18.4 13.4 17.2 14.3"],
  },
  "arrow-curl-down": {
    group: "hand",
    curves: ["M4.4 5.4C12.6 4.9 19.7 8.1 18.9 14.8", "M16 12C17 13.2 17.9 14.4 18.9 15.6C19.9 14.4 20.8 13.1 21.7 11.9"],
  },
  "arrow-hook": {
    group: "hand",
    curves: ["M4.5 19.4C3.9 11.2 9.6 5.5 19.2 6.2", "M16.2 3.3C17.3 4.2 18.3 5.2 19.3 6.2C18.3 7.3 17.2 8.3 16.2 9.3"],
  },
  tick: { group: "hand", curves: ["M4.5 12.3C6.6 13.5 8.6 16 9.8 18.4C12.1 12.9 15.4 7.8 19.5 4.6"] },
  cross: {
    group: "hand",
    curves: ["M5.5 5.3C9.6 9.5 14.4 14.2 18.7 18.9", "M18.5 5.5C14.4 9.8 9.8 14.5 5.5 18.7"],
  },
  ring: { group: "hand", curves: [ringPath(8.5, 7.4, 12)] },
  "underline-wave": { group: "hand", curves: ["M3.7 15C6.3 11.7 9 18.1 11.8 15C14.6 11.9 17.3 18.4 20.5 14.5"] },
  "bracket-l": { group: "hand", curves: ["M14.7 3.5C10.4 6.4 8.7 9.4 8.7 12C8.7 14.9 10.6 17.9 14.4 20.5"] },
  "bracket-r": { group: "hand", curves: ["M9.3 3.5C13.6 6.4 15.3 9.4 15.3 12C15.3 14.9 13.4 17.9 9.6 20.5"] },
  asterisk: {
    group: "hand",
    curves: ["M12 3.7C11.8 8.5 12.2 15.4 11.9 20.3", "M4.7 7.5C9 10.1 15.1 13.8 19.3 16.5", "M19.3 7.5C15.1 10.1 9 13.8 4.7 16.5"],
  },
  signature: {
    group: "hand",
    curves: [
      "M3 16.7C5.4 10.2 7.5 17.1 10 11.5",
      "M10 11.5C12.2 6.9 13.5 17.1 17.3 12.3",
      "M15.3 18.3C17.4 17.1 19.4 16 21 15.3",
    ],
  },

  /* ---- UI marks (§6.1): square caps, mitred joins, one computed tear notch ---- */
  logo: {
    group: "ui",
    polys: [
      [[5, 3] as Pt, [19, 3] as Pt, [19, 18] as Pt, ...teeth([19, 18], [5, 18], 5, 2.4), [5, 3] as Pt],
      [[8, 7.8] as Pt, [16, 7.8] as Pt],
      [[8, 11.2] as Pt, [13, 11.2] as Pt],
      [[16.4, 14.4] as Pt, [17, 14.4] as Pt],
    ],
  },
  slot: {
    group: "ui",
    polys: [
      [[4, 9] as Pt, [20, 9] as Pt, [20, 15] as Pt, [4, 15] as Pt, [4, 9] as Pt],
      [[7, 12] as Pt, [17, 12] as Pt],
    ],
  },
  printer: {
    group: "ui",
    polys: [
      [[4, 10] as Pt, [20, 10] as Pt, [20, 19] as Pt, [4, 19] as Pt, [4, 10] as Pt],
      [[8, 10] as Pt, [8, 5] as Pt, [16, 5] as Pt, [16, 10] as Pt],
      [[7.5, 13.4] as Pt, [16.5, 13.4] as Pt],
    ],
  },
  stamp: {
    group: "ui",
    polys: [
      [[4, 20] as Pt, [20, 20] as Pt],
      [[8, 13] as Pt, [16, 13] as Pt, [16, 17.4] as Pt, [8, 17.4] as Pt, [8, 13] as Pt],
      [[10.4, 13] as Pt, [10.4, 6.6] as Pt, [13.6, 6.6] as Pt, [13.6, 13] as Pt],
    ],
  },
  copy: {
    group: "ui",
    polys: [
      [[9, 4] as Pt, [19, 4] as Pt, [19, 14] as Pt],
      [[5, 9] as Pt, [15, 9] as Pt, [15, 20] as Pt, [5, 20] as Pt, [5, 9] as Pt],
    ],
  },
  external: {
    group: "ui",
    polys: [
      [[12, 5] as Pt, [5, 5] as Pt, [5, 19] as Pt, [19, 19] as Pt, [19, 12] as Pt],
      [[14, 5] as Pt, [19, 5] as Pt, [19, 10] as Pt],
      [[19, 5] as Pt, [11.6, 12.4] as Pt],
    ],
  },
  "chevron-r": { group: "ui", polys: [[[9, 4] as Pt, [17, 12] as Pt, [9, 20] as Pt]] },
  "chevron-d": { group: "ui", polys: [[[4, 9] as Pt, [12, 17] as Pt, [20, 9] as Pt]] },
  wallet: {
    group: "ui",
    polys: [
      [[4, 7] as Pt, [20, 7] as Pt, [20, 19] as Pt, [4, 19] as Pt, [4, 7] as Pt],
      [[20, 11] as Pt, [14, 11] as Pt, [14, 15] as Pt, [20, 15] as Pt],
    ],
  },
  search: {
    group: "ui",
    polys: [
      [[5, 4] as Pt, [15, 4] as Pt, [15, 14] as Pt, [5, 14] as Pt, [5, 4] as Pt],
      [[15, 14] as Pt, [20, 19] as Pt],
    ],
  },
  close: {
    group: "ui",
    polys: [
      [[5, 5] as Pt, [19, 19] as Pt],
      [[19, 5] as Pt, [5, 19] as Pt],
    ],
  },
  menu: {
    group: "ui",
    polys: [
      [[4, 6] as Pt, [20, 6] as Pt],
      [[4, 12] as Pt, [20, 12] as Pt],
      [[4, 18] as Pt, [20, 18] as Pt],
    ],
  },
  sort: {
    group: "ui",
    polys: [
      [[6, 4] as Pt, [6, 17.5] as Pt],
      [[3.4, 14.9] as Pt, [6, 17.5] as Pt, [8.6, 14.9] as Pt],
      [[18, 20] as Pt, [18, 6.5] as Pt],
      [[15.4, 9.1] as Pt, [18, 6.5] as Pt, [20.6, 9.1] as Pt],
    ],
  },
  check: { group: "ui", polys: [[[4, 12] as Pt, [9.5, 17.5] as Pt, [20, 7] as Pt]] },
  x: {
    group: "ui",
    polys: [
      [[4, 4] as Pt, [20, 4] as Pt, [20, 20] as Pt, [4, 20] as Pt, [4, 4] as Pt],
      [[8.4, 8.4] as Pt, [15.6, 15.6] as Pt],
      [[15.6, 8.4] as Pt, [8.4, 15.6] as Pt],
    ],
  },
  clock: {
    group: "ui",
    polys: [[[12, 6] as Pt, [12, 12] as Pt, [16.6, 14.6] as Pt]],
    curves: [ringPath(8, 8, 0)],
  },
  link: {
    group: "ui",
    polys: [
      [[9, 6] as Pt, [5, 6] as Pt, [5, 18] as Pt, [9, 18] as Pt],
      [[15, 6] as Pt, [19, 6] as Pt, [19, 18] as Pt, [15, 18] as Pt],
      [[8, 12] as Pt, [16, 12] as Pt],
    ],
  },
  download: {
    group: "ui",
    polys: [
      [[12, 4] as Pt, [12, 15] as Pt],
      [[7.6, 10.6] as Pt, [12, 15] as Pt, [16.4, 10.6] as Pt],
      [[4, 20] as Pt, [20, 20] as Pt],
    ],
  },
} as const satisfies Record<string, GlyphSpec>;

/**
 * The glyph names, in DESIGN §6's order.
 *
 * `GlyphName` is BOTH a type and a value here on purpose. The type is the union
 * every consumer narrows against (`PaperButtonProps.icon` is a `GlyphName`), and
 * the value is the frozen list of valid names, so a name arriving at runtime —
 * from a dev query string, a CMS field or a harness — can be checked against the
 * same single source instead of against a hand-copied array. BUILD-PLAN §5's
 * Wave 1a accept reads the module namespace for exactly these two names.
 */
export const GLYPH_NAMES = Object.keys(SPECS) as ReadonlyArray<keyof typeof SPECS>;

export type GlyphName = keyof typeof SPECS;

/** Which group a name belongs to, which is what decides its caps and joins. */
export const GLYPH_GROUP: Readonly<Record<GlyphName, GlyphGroup>> = Object.fromEntries(
  GLYPH_NAMES.map((n) => [n, SPECS[n].group]),
) as Record<GlyphName, GlyphGroup>;

/** DESIGN §6.1 rule 1, as the two SVG presentation values each group takes. */
export const GLYPH_CAPS: Readonly<Record<GlyphGroup, "round" | "butt">> = { hand: "round", ui: "butt" };
export const GLYPH_JOINS: Readonly<Record<GlyphGroup, "round" | "miter">> = { hand: "round", ui: "miter" };

/** The measured house signature of one UI mark (§6.1 rule 2). */
export interface GlyphNotch {
  /** The longest straight edge, start then end, in path order. */
  readonly edge: readonly [Pt, Pt];
  readonly edgeLen: number;
  /** Where the notch's centre sits along that edge, as a fraction of its length. */
  readonly atFrac: number;
  readonly width: number;
  readonly depth: number;
}

const len = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Splice the §6.1 tear notch into the longest straight edge of `polys`.
 *
 * The notch is a square step: out along the edge's inward normal by 1.5u, 1.5u
 * across, and back. "Inward" is the normal whose tip lands nearer the grid
 * centre, so the bite is taken out of the mark rather than hung off it — the
 * same tooth shape as the HUD tape's serrated short ends, at 24-grid scale.
 */
function applyNotch(polys: readonly (readonly Pt[])[]): { polys: Pt[][]; notch: GlyphNotch } {
  let best = { poly: 0, seg: 0, l: -1 };
  polys.forEach((p, pi) => {
    for (let i = 0; i < p.length - 1; i++) {
      const l = len(p[i], p[i + 1]);
      if (l > best.l + 1e-9) best = { poly: pi, seg: i, l };
    }
  });

  const src = polys[best.poly];
  const a = src[best.seg];
  const b = src[best.seg + 1];
  const L = best.l;
  const dx = (b[0] - a[0]) / L;
  const dy = (b[1] - a[1]) / L;
  const at = NOTCH_AT * L;
  const half = NOTCH_U / 2;

  // The mid-point of the notch mouth, and the two candidate normals.
  const mx = a[0] + dx * at;
  const my = a[1] + dy * at;
  const nA: Pt = [-dy, dx];
  const nB: Pt = [dy, -dx];
  const near = (n: Pt): number => Math.hypot(mx + n[0] * NOTCH_U - C, my + n[1] * NOTCH_U - C);
  const n = near(nA) <= near(nB) ? nA : nB;

  const p0: Pt = [a[0] + dx * (at - half), a[1] + dy * (at - half)];
  const p1: Pt = [p0[0] + n[0] * NOTCH_U, p0[1] + n[1] * NOTCH_U];
  const p2: Pt = [p1[0] + dx * NOTCH_U, p1[1] + dy * NOTCH_U];
  const p3: Pt = [p2[0] - n[0] * NOTCH_U, p2[1] - n[1] * NOTCH_U];

  const out = polys.map((p) => p.map((q) => [q[0], q[1]] as Pt));
  out[best.poly].splice(best.seg + 1, 0, p0, p1, p2, p3);

  return {
    polys: out,
    notch: { edge: [a, b], edgeLen: r3(L), atFrac: NOTCH_AT, width: NOTCH_U, depth: NOTCH_U },
  };
}

const polysToD = (polys: readonly (readonly Pt[])[]): string =>
  polys
    .map((p) => p.map(([x, y], i) => `${i === 0 ? "M" : "L"}${r3(x)} ${r3(y)}`).join(""))
    .join("");

const built = GLYPH_NAMES.map((name) => {
  const spec: GlyphSpec = SPECS[name];
  const curves = (spec.curves ?? []).join("");
  if (spec.group === "hand" || !spec.polys) return { name, d: `${polysToD(spec.polys ?? [])}${curves}`, notch: null };
  const { polys, notch } = applyNotch(spec.polys);
  return { name, d: `${polysToD(polys)}${curves}`, notch };
});

/**
 * Every glyph's `d`, keyed by name. One `path` each, `pathLength=1` at the call
 * site, so a dashoffset of 1 -> 0 draws any mark (§6).
 */
export const GLYPH_PATHS: Readonly<Record<GlyphName, string>> = Object.fromEntries(
  built.map((g) => [g.name, g.d]),
) as Record<GlyphName, string>;

/**
 * The computed house signature of every UI mark, so it is checkable without
 * re-parsing a path string. Hand marks are absent from this map by design.
 */
export const GLYPH_NOTCHES: Readonly<Partial<Record<GlyphName, GlyphNotch>>> = Object.fromEntries(
  built.filter((g) => g.notch).map((g) => [g.name, g.notch as GlyphNotch]),
) as Partial<Record<GlyphName, GlyphNotch>>;

/** `true` for a string that names a glyph in this set. */
export const isGlyphName = (s: string): s is GlyphName => (GLYPH_NAMES as readonly string[]).includes(s);
