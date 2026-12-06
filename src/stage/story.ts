/**
 * src/stage/story.ts — the story values: entry, levels and forty candles. Owner `core`.
 *
 * TWO builders, one shape (`StoryValues`):
 *
 *   storyFromBars(entry, bars)  the intro's EXAMPLE call (ERRATA 2026-12-06 01:55, REPIN.md): the
 *                               forty REAL one-minute candles after its stamp (exampleCall.ts),
 *                               verbatim, refused unless they earn `firstTouch: 31` and `ret: 0.08`.
 *                               `exampleStory()` (kit/example.ts) is its one caller; introCopy
 *                               re-exports it from REPIN D1, so the intro boots the stage on it.
 *   storyFrom(mark, nowMs, seed) the seeded generator below, for the tests and the stub: DESIGN
 *                               §4.8's illustrative walk. REPIN D1 and DV1–DV4 move introCopy and
 *                               the dev views onto exampleStory(); after them no shipped path uses it.
 *
 * storyFrom, DESIGN §4.8 "Story values". Pure and tested: the same `(mark, nowMs, seed)` always
 * gives the same forty candles.
 *
 *   Target  +8 %   Stop  −4 %   (the composer's TARGET {tp} / STOP {sl}, §4.5)
 *   Anchor curve, % from entry, piecewise linear through
 *     (0, 0) (9, −2.4) (18, 2.0) (24, 4.6) (28, 6.1) (31, 7.4) (39, 6.0)
 *   plus seeded noise ±0.35 %. Wicks ±|n| · 0.6 %.
 *   Highs clamp to ≤ 7.6 % for i < 31; candle 31's high is forced to +8.04 %.
 *   Lows stay ≥ −3.2 %, so the stop is never touched.
 *   Candle 31 closes exactly at the target, so the return is +8.00 %.
 *   Labels are (load time − 40 min + i min), UTC.
 */
import type { ExampleBar } from './exampleCall';
import type { Candle, StoryFrom, StoryValues } from './types';

/** BUILD-PLAN §1 rule 7's deterministic seed: 'RCPT' as big-endian ASCII. */
export const STORY_SEED = 0x52435054;

/** DESIGN §4.5 / §4.8. */
export const TARGET_PCT = 8;
export const STOP_PCT = -4;
/** DESIGN §4.8: candle 31 is the first touch of the target. */
export const FIRST_TOUCH = 31 as const;
export const CANDLE_COUNT = 40;

/** The anchor curve's control points, (candle index, % from entry). DESIGN §4.8. */
export const ANCHOR_CURVE: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [9, -2.4], [18, 2.0], [24, 4.6], [28, 6.1], [31, 7.4], [39, 6.0],
];

const NOISE_PCT = 0.35;
const WICK_PCT = 0.6;
const HIGH_CLAMP_PCT = 7.6;
const LOW_CLAMP_PCT = -3.2;
const TOUCH_HIGH_PCT = 8.04;
const MINUTE_MS = 60_000;
const LEAD_MINUTES = 40;

/** mulberry32, the seeded PRNG DESIGN §4.8 names. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Piecewise-linear interpolation of the anchor curve at candle `i`. */
export function anchorPct(i: number): number {
  const pts = ANCHOR_CURVE;
  if (i <= pts[0][0]) return pts[0][1];
  const last = pts[pts.length - 1];
  if (i >= last[0]) return last[1];
  for (let k = 1; k < pts.length; k += 1) {
    const [x1, y1] = pts[k];
    if (i <= x1) {
      const [x0, y0] = pts[k - 1];
      return y0 + ((y1 - y0) * (i - x0)) / (x1 - x0);
    }
  }
  return last[1];
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** `hh:mm`, UTC, so the label is identical on every machine. */
export function hhmm(ms: number): string {
  const d = new Date(ms);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export const storyFrom: StoryFrom = (mark, nowMs, seed = STORY_SEED): StoryValues => {
  const entry = mark;
  const tp = round2(entry * (1 + TARGET_PCT / 100));
  const sl = round2(entry * (1 + STOP_PCT / 100));

  const rnd = mulberry32(seed);
  const price = (pct: number) => entry * (1 + pct / 100);
  const candles: Candle[] = [];

  let openPct = 0;
  for (let i = 0; i < CANDLE_COUNT; i += 1) {
    // Draw in a fixed order every candle, including 31, so overriding 31 never shifts the
    // sequence for 32..39.
    const nNoise = rnd() * 2 - 1;
    const nHi = rnd() * 2 - 1;
    const nLo = rnd() * 2 - 1;

    let closePct = anchorPct(i) + nNoise * NOISE_PCT;
    // The target exits exactly at the target.
    if (i === FIRST_TOUCH) closePct = TARGET_PCT;

    const bodyHi = Math.max(openPct, closePct);
    const bodyLo = Math.min(openPct, closePct);

    let highPct = bodyHi + Math.abs(nHi) * WICK_PCT;
    let lowPct = bodyLo - Math.abs(nLo) * WICK_PCT;

    // DESIGN §4.8 clamps highs to <= 7.6 % only for i < 31, so the run into the target is
    // never a near-miss. Candle 31's high is forced to +8.04 %. Past 31 there is NO high
    // clamp: candle 32 opens at the +8.00 % exit, so clamping it to 7.6 % would put the high
    // below the open and produce an impossible candle.
    if (i === FIRST_TOUCH) highPct = TOUCH_HIGH_PCT;
    else if (i < FIRST_TOUCH) highPct = Math.min(highPct, HIGH_CLAMP_PCT);
    lowPct = Math.max(lowPct, LOW_CLAMP_PCT);

    candles.push({
      i,
      t: hhmm(nowMs - LEAD_MINUTES * MINUTE_MS + i * MINUTE_MS),
      o: price(openPct),
      h: price(highPct),
      l: price(lowPct),
      c: price(closePct),
      post: i > FIRST_TOUCH,
    });

    openPct = closePct;
  }

  const touch = candles[FIRST_TOUCH];
  return {
    entry,
    tp,
    sl,
    candles,
    firstTouch: FIRST_TOUCH,
    t31: touch.t,
    h31: touch.h,
    ret: 0.08,
  };
};

/**
 * The story from REAL one-minute candles (ERRATA 2026-12-06 01:55, scr/design/REPIN.md): the
 * forty bars after the stamp minute, verbatim, with the same +8 % / −4 % levels as `storyFrom`.
 * Throws unless the bars EARN the contract's literals — forty consecutive minutes, the target
 * untouched before candle 31, the stop untouched through candle 31 (a bar that touches both counts
 * as the stop, score.ts), candle 31's high at or over the target, and the target's return printing
 * as +8.00 % — so `firstTouch: 31` and `ret: 0.08` are never a claim the candles do not make.
 */
export function storyFromBars(entry: number, bars: readonly ExampleBar[]): StoryValues {
  const tp = round2(entry * (1 + TARGET_PCT / 100));
  const sl = round2(entry * (1 + STOP_PCT / 100));
  const fail = (why: string): never => { throw new Error(`storyFromBars: ${why}`); };
  if (bars.length !== CANDLE_COUNT) fail(`${bars.length} bars, want ${CANDLE_COUNT}`);
  bars.forEach((b, i) => {
    if (b.t !== bars[0].t + i * MINUTE_MS) fail(`bar ${i} is not minute ${i}`);
    if (!(b.l <= Math.min(b.o, b.c) && b.h >= Math.max(b.o, b.c))) fail(`bar ${i} is not a candle`);
    if (i <= FIRST_TOUCH && b.l <= sl) fail(`bar ${i} touches the stop`);
    if (i < FIRST_TOUCH && b.h >= tp) fail(`bar ${i} touches the target before candle ${FIRST_TOUCH}`);
  });
  if (!(bars[FIRST_TOUCH].h >= tp)) fail(`candle ${FIRST_TOUCH} does not touch the target`);
  if ((((tp - entry) / entry) * 100).toFixed(2) !== TARGET_PCT.toFixed(2)) fail(`the target's return does not print +${TARGET_PCT.toFixed(2)}%`);

  const candles: Candle[] = bars.map((b, i) => ({ i, t: hhmm(b.t), o: b.o, h: b.h, l: b.l, c: b.c, post: i > FIRST_TOUCH }));
  const touch = candles[FIRST_TOUCH];
  return { entry, tp, sl, candles, firstTouch: FIRST_TOUCH, t31: touch.t, h31: touch.h, ret: 0.08 };
}
