/**
 * src/stage/exampleCall.ts — THE EXAMPLE CALL, pinned to real history. Owner `stage` (core seam).
 *
 * ERRATA 2026-12-06 01:55 ("The example call next to a live mark"): the intro's example call is a
 * REAL Phoenix SOL-PERP call, re-scored with the app's own rules, so every number it prints is true:
 *
 *   stamp   2026-11-23 13:54:17 UTC (mid-minute, like scripts/seed-demo.ts)
 *   entry   72.41 = the close of the real one-minute MARK candle of the stamp minute (13:54),
 *           inside that candle (call/entryCheck `entryInCandle`), as every demo receipt is
 *   target  +8 % → 78.20, stop −4 % → 69.51 (story.ts round2, TARGET_PCT / STOP_PCT)
 *   result  TARGET at the 14:26 bar (high 78.37), the 32nd minute after the stamp minute, so
 *           chart candle 31; return 7.996133 % (score.ts returnPct), printed +8.00 %
 *
 * `bars` are the forty real one-minute mark candles AFTER the stamp minute (13:55 … 14:34), read
 * with the app's own reader: getMarkBars("SOL", …, "1m") → Phoenix /v1/candles_v2/SOL, mark OHLC.
 * The chart the stage draws IS these candles (story.ts `storyFromBars`), so anyone can rerun it.
 * Re-check: scr/design/REPIN.md "Verified candle".
 *
 * `slot` is NOT the stamp block's slot (Phoenix candles carry none): it is the example's EXAMPLE-
 * tagged stand-in (ERRATA 2026-12-06 01:55 "Slots on one frame"). Pin the real slot here when one is read.
 *
 * DATA ONLY: no imports, so the contract (types.ts) can read it without pulling code.
 */
/** One real one-minute mark candle (open time `t`, ms epoch, UTC). The one bar shape: story.ts
 *  `storyFromBars` reads it too. */
export interface ExampleBar { readonly t: number; readonly o: number; readonly h: number; readonly l: number; readonly c: number }

export const EXAMPLE_PIN = {
  market: 'SOL',
  dir: 'long',
  horizonH: 24,
  stamp: '2026-11-23T13:54:17.000Z',
  slot: 312_447_901,
  /** 13:54 UTC, the stamp minute. Its close is the entry. */
  stampCandle: { t: 1795442040000, o: 72.34, h: 72.42, l: 72.32, c: 72.41 },
  /** 13:55 … 14:34 UTC: chart candles 0 … 39. Candle 31 (14:26) is the first touch of the target. */
  bars: [
    { t: 1795442100000, o: 72.41, h: 72.99, l: 72.41, c: 72.99 }, //  0 13:55
    { t: 1795442160000, o: 73, h: 74.31, l: 73, c: 74.31 }, //  1 13:56
    { t: 1795442220000, o: 74.31, h: 75.31, l: 74.3, c: 75.01 }, //  2 13:57
    { t: 1795442280000, o: 75.01, h: 75.98, l: 75.01, c: 75.77 }, //  3 13:58
    { t: 1795442340000, o: 75.77, h: 76.68, l: 75.77, c: 76.62 }, //  4 13:59
    { t: 1795442400000, o: 76.61, h: 76.61, l: 75.71, c: 75.84 }, //  5 14:00
    { t: 1795442460000, o: 75.97, h: 76.01, l: 75.68, c: 75.9 }, //  6 14:01
    { t: 1795442520000, o: 75.86, h: 76.45, l: 75.79, c: 76.45 }, //  7 14:02
    { t: 1795442580000, o: 76.5, h: 76.55, l: 76.25, c: 76.34 }, //  8 14:03
    { t: 1795442640000, o: 76.34, h: 76.34, l: 75.93, c: 75.93 }, //  9 14:04
    { t: 1795442700000, o: 75.95, h: 76, l: 75.27, c: 75.27 }, // 10 14:05
    { t: 1795442760000, o: 75.28, h: 75.42, l: 75.21, c: 75.28 }, // 11 14:06
    { t: 1795442820000, o: 75.28, h: 75.53, l: 75.23, c: 75.52 }, // 12 14:07
    { t: 1795442880000, o: 75.51, h: 75.64, l: 75.44, c: 75.44 }, // 13 14:08
    { t: 1795442940000, o: 75.44, h: 75.54, l: 75.32, c: 75.33 }, // 14 14:09
    { t: 1795443000000, o: 75.33, h: 75.76, l: 75.33, c: 75.76 }, // 15 14:10
    { t: 1795443060000, o: 75.79, h: 75.91, l: 75.72, c: 75.76 }, // 16 14:11
    { t: 1795443120000, o: 75.76, h: 75.83, l: 75.68, c: 75.8 }, // 17 14:12
    { t: 1795443180000, o: 75.8, h: 76.13, l: 75.8, c: 76.11 }, // 18 14:13
    { t: 1795443240000, o: 76.11, h: 76.49, l: 76.11, c: 76.4 }, // 19 14:14
    { t: 1795443300000, o: 76.4, h: 76.4, l: 76.16, c: 76.2 }, // 20 14:15
    { t: 1795443360000, o: 76.2, h: 76.97, l: 76.19, c: 76.85 }, // 21 14:16
    { t: 1795443420000, o: 76.82, h: 76.95, l: 76.76, c: 76.88 }, // 22 14:17
    { t: 1795443480000, o: 76.88, h: 76.92, l: 76.54, c: 76.66 }, // 23 14:18
    { t: 1795443540000, o: 76.66, h: 76.82, l: 76.66, c: 76.74 }, // 24 14:19
    { t: 1795443600000, o: 76.74, h: 77.27, l: 76.74, c: 77.09 }, // 25 14:20
    { t: 1795443660000, o: 77.09, h: 77.09, l: 76.67, c: 76.84 }, // 26 14:21
    { t: 1795443720000, o: 76.84, h: 77.01, l: 76.83, c: 77 }, // 27 14:22
    { t: 1795443780000, o: 76.97, h: 77.07, l: 76.97, c: 77.04 }, // 28 14:23
    { t: 1795443840000, o: 77.02, h: 77.37, l: 76.96, c: 77.37 }, // 29 14:24
    { t: 1795443900000, o: 77.37, h: 78.03, l: 77.36, c: 78.03 }, // 30 14:25
    { t: 1795443960000, o: 78.08, h: 78.37, l: 78.08, c: 78.34 }, // 31 14:26
    { t: 1795444020000, o: 78.36, h: 78.4, l: 78.13, c: 78.17 }, // 32 14:27
    { t: 1795444080000, o: 78.16, h: 78.23, l: 78.1, c: 78.18 }, // 33 14:28
    { t: 1795444140000, o: 78.19, h: 78.27, l: 78, c: 78.01 }, // 34 14:29
    { t: 1795444200000, o: 78.02, h: 78.02, l: 77.15, c: 77.32 }, // 35 14:30
    { t: 1795444260000, o: 77.32, h: 77.53, l: 77.32, c: 77.52 }, // 36 14:31
    { t: 1795444320000, o: 77.52, h: 77.62, l: 77.31, c: 77.42 }, // 37 14:32
    { t: 1795444380000, o: 77.42, h: 77.52, l: 77.23, c: 77.23 }, // 38 14:33
    { t: 1795444440000, o: 77.23, h: 77.34, l: 77.13, c: 77.31 }, // 39 14:34
  ],
} as const satisfies {
  market: string; dir: 'long'; horizonH: number; stamp: string; slot: number;
  stampCandle: ExampleBar; bars: readonly ExampleBar[];
};

/** The example's entry: the stamp candle's close. */
export const EXAMPLE_ENTRY: number = EXAMPLE_PIN.stampCandle.c;
