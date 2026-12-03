/**
 * src/intro/eases.ts — the ONE place a Receipts ease becomes a GSAP ease. Owner `road`.
 *
 * `src/design/tokens.ts` holds the seven authored beziers of DESIGN §5.5 as plain
 * `[x1, y1, x2, y2]` ARRAYS and imports no gsap, because `src/design/**` is React + CSS with
 * no gsap, three or lenis (BUILD-PLAN §1 rule 5, enforced by `no-restricted-imports`). This
 * module is the other half of that split: it imports the arrays and registers each one as a
 * `CustomEase` under its token name, so every owner writes `ease: 'railLong'` and nobody
 * re-types a control point.
 *
 * Nothing here re-derives a number. `EASE` is the single source; a bezier that disagrees with
 * DESIGN §5.5 is a `tokens.ts` fix through REQUESTS, not a local correction.
 *
 * TWO TOKENS IN §5.5's TABLE ARE NOT BEZIERS and therefore have no `EASE` entry:
 *
 *   - `smooth` is `3t² − 2t³` — "JS only", every human joint. Registered here with
 *     `gsap.registerEase` so `ease: 'smooth'` resolves, and exported as `smooth()` for a
 *     caller that wants the scalar.
 *   - `feed(n)` is "`ink` quantised to n steps (CustomEase from a stepped path)". Built on
 *     demand by `feedEase(n)` and cached, because `n` is per call site (`feed(8)` deals a
 *     beat card in, `feed(12)` prints the manifesto, `feed(4)` is the button's mini tape).
 *
 * `shutter` is in §5.5's table too and is deliberately NOT an ease: it is 0.175 s of `toss`
 * closing plus 0.175 s of `ink` opening, two tweens on one timeline. `SHUTTER` carries those
 * phases; `easeOf('shutter')` throws rather than silently returning half of it.
 *
 * THE STEPPED PATH HAS A 2 % RISER, AND IT MUST. A true staircase repeats an x, and a
 * zero-width x segment defeats CustomEase's lookup table: measured on `feed(4)`, a path of
 * exact verticals evaluated to 34.75 at t 0.1 and 27.37 at t 0.5 instead of 0.688 and 0.901 —
 * values that would fling a card off screen with no error anywhere. Each riser is 8 % of one
 * tread (2 % of the whole ease at n = 4, 0.67 % at n = 12), the plateaus sit exactly on the
 * `ink` curve, and the result is monotonic.
 */
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { DUR, EASE } from '@/design/tokens';
import type { EaseName } from '@/stage/types';

/** `EASE`'s keys: the seven authored beziers. Narrower than `types.ts`'s `EaseName`. */
export type BezierEaseName = keyof typeof EASE;

/** Fraction of one tread spent on the riser between steps. See the header. */
const RISER = 0.08;

/** Steps `feedEase` will build. A call site outside this range is a bug, not a new token. */
const FEED_MIN = 2;
const FEED_MAX = 64;

let registered = false;
const feedBuilt = new Set<number>();

/** `[x1, y1, x2, y2]` → the SVG path CustomEase parses. */
function bezierPath(p: readonly [number, number, number, number]): string {
  return `M0,0 C${p[0]},${p[1]} ${p[2]},${p[3]} 1,1`;
}

/**
 * The scalar value of a cubic-bezier ease at `t`, by bisecting x(s) = t and reading y(s).
 *
 * Used only to place the treads of a stepped `feed(n)` path. 60 bisections resolve x to
 * ~1e-18, far past the four digits §5.5 quotes, and it runs at build time for one ease rather
 * than per frame.
 */
function bezierAt(p: readonly [number, number, number, number], t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = p;
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 60; i += 1) {
    s = (lo + hi) / 2;
    const u = 1 - s;
    const x = 3 * u * u * s * x1 + 3 * u * s * s * x2 + s * s * s;
    if (x < t) lo = s;
    else hi = s;
  }
  const u = 1 - s;
  return 3 * u * u * s * y1 + 3 * u * s * s * y2 + s * s * s;
}

/** `3t² − 2t³` (DESIGN §5.5, "JS only"). Every human joint interpolates on this. */
export function smooth(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * `ink` quantised to `n` treads: the printing ease. One tread per printed line, so
 * `feed(8)` deals a beat card down from the slot bar in eight advances of the platen.
 */
function feedPath(n: number): string {
  const tread = 1 / n;
  const riser = tread * RISER;
  let d = 'M0,0';
  for (let i = 0; i < n; i += 1) {
    const y = bezierAt(EASE.ink, (i + 1) / n).toFixed(6);
    // Rise over `riser`, then hold flat to the end of the tread.
    d += ` L${(i * tread + riser).toFixed(6)},${y} L${((i + 1) * tread).toFixed(6)},${y}`;
  }
  return d;
}

/**
 * Register the plugin and every named ease. Idempotent, so it is safe at module scope, in a
 * StrictMode double-effect and across an HMR re-evaluation.
 */
export function registerEases(): void {
  if (registered) return;
  registered = true;

  gsap.registerPlugin(CustomEase);

  for (const name of Object.keys(EASE) as BezierEaseName[]) {
    CustomEase.create(name, bezierPath(EASE[name]));
  }

  // Not a bezier, so not a CustomEase: `ease: 'smooth'` resolves to the scalar form.
  gsap.registerEase('smooth', smooth);
}

/**
 * The GSAP ease name for `feed(n)`, building and caching the CustomEase on first use.
 * Returns the NAME, not the function, so a timeline can be written `{ ease: feedEase(8) }`
 * and still read as a token in a snapshot.
 */
export function feedEase(n: number): `feed${number}` {
  if (!Number.isInteger(n) || n < FEED_MIN || n > FEED_MAX) {
    throw new Error(
      `[eases] feed(${n}): steps must be an integer in [${FEED_MIN}, ${FEED_MAX}]. `
      + 'DESIGN §5.5 quantises `ink` to one tread per printed line; a non-integer tread count '
      + 'is a call-site bug, not a new token.',
    );
  }
  registerEases();
  const name = `feed${n}` as const;
  if (!feedBuilt.has(n)) {
    feedBuilt.add(n);
    CustomEase.create(name, feedPath(n));
  }
  return name;
}

/**
 * The shutter of DESIGN §5.5 and §4.16: `toss` closing, then `ink` opening, 0.35 s in all.
 * Both halves come off `DUR.shutter`, so the split follows tokens.ts rather than a literal.
 */
export const SHUTTER = {
  close: { ease: 'toss', dur: DUR.shutter / 2 },
  open: { ease: 'ink', dur: DUR.shutter / 2 },
} as const;

/**
 * Resolve any `EaseName` from the frozen contract to a registered GSAP ease name.
 *
 * `shutter` throws: it is two tweens, and returning either half of it would quietly give a
 * nav jump half a shutter. Use `SHUTTER`.
 */
export function easeOf(name: EaseName): string {
  registerEases();
  if (name === 'shutter') {
    throw new Error(
      '[eases] `shutter` is not an ease: DESIGN §5.5 defines it as 0.175 s of `toss` closing '
      + 'plus 0.175 s of `ink` opening. Build the two tweens from `SHUTTER`.',
    );
  }
  if (name === 'smooth') return 'smooth';
  if (name in EASE) return name;
  const feed = /^feed(\d+)$/.exec(name);
  if (feed) return feedEase(Number(feed[1]));
  throw new Error(`[eases] unknown ease \`${name}\`. The set is DESIGN §5.5's, declared in tokens.ts.`);
}

/** Evaluate a registered ease at `t`. For tests and the dev view; not a per-frame path. */
export function sampleEase(name: EaseName, t: number): number {
  const fn = gsap.parseEase(easeOf(name));
  if (typeof fn !== 'function') throw new Error(`[eases] \`${name}\` did not register`);
  return fn(t);
}

registerEases();
