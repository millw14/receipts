/**
 * src/stage/timeline/chapters.test.ts — the two numbers in `chapters.ts` that a frame cannot
 * show you. Added at the Wave 1b-b merge, because `overshoot()` shipped as a NO-OP and nothing
 * on the branch could have caught it: the hinge still rose, it just never went past its final
 * angle, so §3.2's "8 % overshoot" and "12 % overshoot" were invisible rather than wrong.
 */
import { describe, expect, it } from 'vitest';
import { STAGGER } from '@/design/tokens';
import { POP_DUR, POP_STAGGER, POP_T0 } from '../kit/candles';
import { TICK_COUNT as KIT_TICK_COUNT, TICK_EVERY as KIT_TICK_EVERY } from '../kit/printBlocks';
import { CANDLE_COUNT, FIRST_TOUCH } from '../story';
import type { World } from '../types';
import {
  BOARD_OVERSHOOT, CANDLE_31_T, CANDLE_END_T, CANDLE_POP_DUR, CANDLE_STAGGER, CANDLE_T0, ENTRY_T0, ENTRY_T1,
  GATE_OVERSHOOT, GATE_RISE, OUTCOME_PARTS, OUTCOME_T0, OUTCOME_T1, RESULT_T0, RESULT_T1, SNAP_DUR, TICK_COUNT, TICK_EVERY,
  buildWorldTimeline, overshoot, tickWindow,
} from './chapters';
import { createLadder } from './ladder';

/** The curve's maximum and where it falls, on a fine grid of its own u. */
function peak(o: number): { max: number; at: number } {
  let max = -Infinity;
  let at = 0;
  for (let i = 0; i <= 200_000; i += 1) {
    const u = i / 200_000;
    const k = overshoot(u, o);
    if (k > max) { max = k; at = u; }
  }
  return { max, at };
}

describe('overshoot() — DESIGN §3.2\'s hinge follow-through', () => {
  it('pins the two authored overshoots', () => {
    expect(GATE_OVERSHOOT).toBe(0.08);
    expect(BOARD_OVERSHOOT).toBe(0.12);
  });

  it('lands k(0) = 0 and k(1) = 1 exactly, so neither endpoint moves', () => {
    for (const o of [0, GATE_OVERSHOOT, BOARD_OVERSHOOT]) {
      expect(overshoot(0, o), `k(0) at o ${o}`).toBe(0);
      expect(overshoot(1, o), `k(1) at o ${o}`).toBe(1);
      // And it clamps rather than extrapolating, which is what makes it safe as an ease.
      expect(overshoot(-0.5, o)).toBe(0);
      expect(overshoot(1.5, o)).toBe(1);
    }
  });

  /**
   * THE REGRESSION THIS FILE EXISTS FOR. The shipped curve was `rise + o · sin(πt)(1 − t)`,
   * whose maximum is EXACTLY 1.0 at u = 1 for both values — measured over 1 000 001 samples —
   * because the bump peaks near u 0.3 where the rise is still low and has decayed to nothing
   * by the time the rise approaches 1. The assertion below fails on that curve.
   */
  it('actually overshoots: the peak is 1 + o, not 1', () => {
    const g = peak(GATE_OVERSHOOT);
    const b = peak(BOARD_OVERSHOOT);
    expect(g.max).toBeCloseTo(1 + GATE_OVERSHOOT, 5);
    expect(b.max).toBeCloseTo(1 + BOARD_OVERSHOOT, 5);
    // Strictly past the final angle, which is the clause "overshoot" means.
    expect(g.max).toBeGreaterThan(1);
    expect(b.max).toBeGreaterThan(1);
    // The bigger overshoot peaks higher, and both peak INSIDE the move rather than at its end.
    expect(b.max).toBeGreaterThan(g.max);
    for (const p of [g, b]) {
      expect(p.at).toBeGreaterThan(0.4);
      expect(p.at).toBeLessThan(0.8);
    }
    // o = 0 is the plain smooth rise and must not overshoot at all.
    expect(peak(0).max).toBe(1);
  });

  it('rises monotonically to the peak and settles monotonically after it', () => {
    for (const o of [GATE_OVERSHOOT, BOARD_OVERSHOOT]) {
      const { at } = peak(o);
      let prev = -Infinity;
      for (let u = 0; u <= at; u += 0.001) {
        const k = overshoot(u, o);
        expect(k, `rise at u ${u.toFixed(3)}`).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = k;
      }
      prev = Infinity;
      for (let u = at; u <= 1; u += 0.001) {
        const k = overshoot(u, o);
        expect(k, `settle at u ${u.toFixed(3)}`).toBeLessThanOrEqual(prev + 1e-12);
        prev = k;
      }
    }
  });
});

describe('chapters.ts — DESIGN §1.3 / §4.8 schedules', () => {
  it('keeps the candle schedule: T0 28.4, the snap at 31.3, and ONE stagger everywhere', () => {
    expect(CANDLE_T0).toBe(28.4);
    expect(CANDLE_31_T).toBe(31.3);
    expect(CANDLE_POP_DUR).toBe(0.25);
    // ERRATA 2026-12-03 18:22: 0.0854, not §4.8's printed 0.094 — and every consumer reads it
    // from tokens.ts, so the prop and the timeline cannot drift apart again.
    expect(STAGGER.candle).toBe(0.0854);
    expect(CANDLE_STAGGER).toBe(STAGGER.candle);
    expect(POP_STAGGER).toBe(STAGGER.candle);
    expect(POP_T0).toBe(CANDLE_T0);
    expect(POP_DUR).toBe(CANDLE_POP_DUR);
  });

  /**
   * THE FIXED SCHEDULE. At the Wave 1b-b merge this case RECORDED §4.8's inversion: at a 0.094
   * stagger candle 31 started popping at 28.4 + 31 × 0.094 = 31.314, 14 ms AFTER the target
   * ribbon's snap at T 31.3 that it is supposed to cause, and landed 264 ms after it. The
   * orchestrator ruled the stagger the free variable (ERRATA 2026-12-03 18:22), because the
   * result print and B4's hold are timed off the snap. Set STAGGER.candle back to 0.094 and
   * every assertion below that names candle 31 fails.
   */
  it('candle 31 pops T 31.0474 → 31.2974 and lands BEFORE the T 31.3 snap it causes', () => {
    const pop31 = CANDLE_T0 + FIRST_TOUCH * CANDLE_STAGGER;
    const land31 = pop31 + CANDLE_POP_DUR;
    expect(FIRST_TOUCH).toBe(31);
    expect(pop31).toBeCloseTo(31.0474, 10);
    expect(land31).toBeCloseTo(31.2974, 10);
    expect(land31).toBeLessThan(CANDLE_31_T);
    // 2.6 ms of daylight between the candle landing and the ribbon snapping, not −14 ms.
    expect((CANDLE_31_T - land31) * 1000).toBeCloseTo(2.6, 6);
    // Candle 0 still pops exactly at §4.8's T 28.4.
    expect(CANDLE_T0 + 0 * CANDLE_STAGGER).toBe(28.4);
  });

  it('candle 39 lands at T 31.9806, inside B4\'s hold on both ladders', () => {
    const land39 = CANDLE_T0 + (CANDLE_COUNT - 1) * CANDLE_STAGGER + CANDLE_POP_DUR;
    expect(CANDLE_COUNT).toBe(40);
    expect(land39).toBeCloseTo(31.9806, 10);
    expect(CANDLE_END_T).toBeCloseTo(land39, 12);
    for (const mode of ['desktop', 'mobile'] as const) {
      const hold = createLadder(mode).chapters.find((c) => c.id === '4b');
      expect(hold, `${mode} 4b`).toBeDefined();
      if (!hold) continue;
      expect(hold.t0).toBe(28.2);
      expect(hold.t1).toBe(32.4);
      expect(CANDLE_T0).toBeGreaterThanOrEqual(hold.t0);
      expect(land39).toBeLessThanOrEqual(hold.t1);
    }
  });

  /**
   * The world timeline is the one production caller of `setPopped`, so the schedule has to
   * survive it. It used to end the candle tween at T0 + 40 × stagger — the 41st candle's
   * START — and a finished tween holds its last value, so candles 38 and 39 froze part-grown.
   */
  it('the world timeline drives setPopped through the END of candle 39\'s pop', () => {
    const seen: number[] = [];
    const candles = { setPopped: (T: number) => { seen.push(T); }, setOutcomeInk: () => {} };
    const world = { parts: {} } as unknown as World;
    const tl = buildWorldTimeline(world, createLadder('desktop'), { candles });
    expect((tl.data as { skipped: string[] }).skipped).not.toContain('candles.setPopped');

    tl.time(CANDLE_31_T);
    expect(seen.at(-1)).toBeCloseTo(CANDLE_31_T, 9);
    tl.time(40);
    const last = seen.at(-1) ?? 0;
    expect(last).toBeCloseTo(CANDLE_END_T, 9);
    // Candle 39's own pop progress at the last T the prop ever receives: 1, not part-grown.
    const u39 = (last - (CANDLE_T0 + 39 * CANDLE_STAGGER)) / CANDLE_POP_DUR;
    expect(u39).toBeGreaterThanOrEqual(1 - 1e-9);
    tl.kill();
  });
});

/** A fake prop that records the last value each setter received; `undefined` = never written. */
function inkRecorder() {
  const last: Record<string, number | undefined> = {};
  const parts: Record<string, unknown> = {};
  for (const n of OUTCOME_PARTS) {
    parts[n] = { setOutcomeInk: (k: number) => { last[n] = k; } };
  }
  (parts.candles as Record<string, unknown>).setPopped = () => {};
  return { last, parts };
}

describe('chapters.ts — DESIGN §4.8 "First green": the outcome inks', () => {
  /**
   * THE BLOCKER THIS EXISTS FOR (Wave 1b-b-r art direction). The shipped timeline's only
   * `uOutcomeInk` driver was `ramp('candles', 'setOutcomeInk', 32.1, 33.0)`: candles read 0
   * at every T from 28.4 to 32.1, and `finishTapes` and `oldRoads` were never written at all.
   * B4 — "Scored by candles" — was a violet chart for its whole hold. Restore that line and
   * every assertion below that reads 1 inside B4 fails.
   */
  it('ramps 0 → 1 over T 28.4–29.4 on candles, finish tapes AND older roads', () => {
    expect(OUTCOME_T0).toBe(28.4);
    expect(OUTCOME_T1).toBe(29.4);
    expect([...OUTCOME_PARTS]).toEqual(['candles', 'finishTapes', 'oldRoads']);

    const { last, parts } = inkRecorder();
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('desktop'), parts);
    const skipped = (tl.data as { skipped: string[] }).skipped;
    for (const n of OUTCOME_PARTS) expect(skipped).not.toContain(`${n}.setOutcomeInk`);

    // Before candle 0 pops: nothing green anywhere (unwritten, or written 0).
    tl.time(28.3);
    for (const n of OUTCOME_PARTS) expect(last[n] ?? 0, `${n} at 28.3`).toBe(0);
    // Halfway through the ramp, all three together.
    tl.time(28.9);
    for (const n of OUTCOME_PARTS) expect(last[n], `${n} at 28.9`).toBeCloseTo(0.5, 9);
    // Fully on at 29.4, and still on through the rest of B4's hold and the crane.
    for (const T of [29.4, 30.0, 31.3, 32.1, 37.2, 45]) {
      tl.time(T);
      for (const n of OUTCOME_PARTS) expect(last[n], `${n} at ${T}`).toBe(1);
    }
    // Scrubbing back before beat 4 withdraws it again: green is withheld until beat 4 (§0).
    tl.time(20);
    for (const n of OUTCOME_PARTS) expect(last[n], `${n} back at 20`).toBe(0);
    tl.kill();
  });

  it('a world without older roads records the skip and still drives the other two', () => {
    const { last, parts } = inkRecorder();
    delete parts.oldRoads;
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('mobile'), parts);
    expect((tl.data as { skipped: string[] }).skipped).toContain('oldRoads.setOutcomeInk');
    tl.time(29.4);
    expect(last.candles).toBe(1);
    expect(last.finishTapes).toBe(1);
    expect(last.oldRoads).toBeUndefined();
    tl.kill();
  });
});

describe('chapters.ts — DESIGN §1.4 "Each tick reveals with its own candle"', () => {
  it('eight ticks, one beside every 5th candle — the same count the kit draws', () => {
    expect(TICK_EVERY).toBe(5);
    expect(TICK_COUNT).toBe(8);
    expect(TICK_EVERY).toBe(KIT_TICK_EVERY);
    expect(TICK_COUNT).toBe(KIT_TICK_COUNT);
  });

  it('tick i fades in over candle 5i\'s pop: tick 0 from 28.4, tick 7 from 31.389', () => {
    for (let i = 0; i < TICK_COUNT; i += 1) {
      const [t0, t1] = tickWindow(i);
      expect(t0, `tick ${i} start`).toBeCloseTo(CANDLE_T0 + CANDLE_STAGGER * i * TICK_EVERY, 12);
      expect(t1 - t0, `tick ${i} fade`).toBeCloseTo(CANDLE_POP_DUR, 12);
    }
    expect(tickWindow(0)[0]).toBe(28.4);
    expect(tickWindow(7)[0]).toBeCloseTo(31.389, 9);
    expect(tickWindow(7)[1]).toBeCloseTo(31.639, 9);
  });

  /**
   * THE MAJOR THIS EXISTS FOR. Production called `setReveal('ticks', k)` with no index, which
   * the kit reads as tick 0, so ticks 1–7 never printed (measured: `{"0":1}` at every T). The
   * first two assertions below fail on that line; the tick-7 pair fails on any schedule that
   * staggers the ticks by their own index (all eight in by T 29.08).
   */
  it('production writes every tick by index, each with its own candle', () => {
    const tick: number[] = new Array<number>(TICK_COUNT).fill(0);
    const writes = new Set<number>();
    const blocks = {
      setImprint: () => {},
      setReveal: (block: string, k: number, i = 0) => {
        if (block !== 'ticks') return;
        tick[i] = k;
        writes.add(i);
      },
    };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('desktop'), { blocks });

    tl.time(40);
    expect([...writes].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(tick).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);

    tl.time(20);
    expect(tick.every((k) => k === 0)).toBe(true);
    // The art director's pair: tick 7 (beside candle 35) is still blank at T 31.38 and fully
    // printed at T 31.65.
    tl.time(31.38);
    expect(tick[7]).toBe(0);
    expect(tick[6]).toBe(1);
    tl.time(31.65);
    expect(tick[7]).toBe(1);
    // And at T 30.0 exactly ticks 0–3 are in (candle 20 lands 30.358; tick 4 starts 30.108).
    tl.time(30.0);
    expect(tick.map((k) => (k >= 1 ? 1 : 0))).toEqual([1, 1, 1, 1, 0, 0, 0, 0]);
    tl.kill();
  });
});

describe('chapters.ts — ERRATA 2026-12-03 21:21: the target ribbon BREAKS over 0.6 s', () => {
  /**
   * The snap ran CANDLE_31_T → +0.4 while kitB's harness and DESIGN §4.8 ran 0.6, so every K4
   * frame an art director judged was timed differently from production. The flash and the
   * EASE.slam recoil are finishTapes's own; the timeline drives `setSnap(k)` LINEARLY over
   * the 0.6 s, and the ease must not be applied twice. Restore `+ 0.4` and the 31.7 / 31.9
   * assertions fail.
   */
  it('drives setSnap linearly T 31.3 → 31.9, landing inside B4\'s hold', () => {
    expect(SNAP_DUR).toBe(0.6);
    let snap: number | undefined;
    const finishTapes = { setRaise: () => {}, setSnap: (k: number) => { snap = k; }, setOutcomeInk: () => {} };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('desktop'), { finishTapes });
    tl.time(31.25);
    expect(snap ?? 0).toBe(0);
    tl.time(31.3 + 0.1);
    // gsap rounds its tween values to 1e-6, so 5 dp here.
    expect(snap).toBeCloseTo(0.1 / 0.6, 5);
    tl.time(31.6);
    expect(snap).toBeCloseTo(0.5, 5);
    tl.time(31.7);
    expect(snap).toBeLessThan(1);
    tl.time(31.9);
    expect(snap).toBe(1);
    tl.time(32.4);
    expect(snap).toBe(1);
    expect(CANDLE_31_T + SNAP_DUR).toBeLessThanOrEqual(32.4);
    tl.kill();
  });
});

describe('chapters.ts — the ENTRY line prints T 25.6 → 26.2 (§1.4, BUILD-PLAN kitB row)', () => {
  /** It ran 25.4 → 26.3 against its own header; core2's art director caught it. */
  it('reveals entry over exactly [25.6, 26.2]', () => {
    expect([ENTRY_T0, ENTRY_T1]).toEqual([25.6, 26.2]);
    let entry: number | undefined;
    const blocks = {
      setImprint: () => {},
      setReveal: (block: string, k: number) => { if (block === 'entry') entry = k; },
    };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('desktop'), { blocks });
    tl.time(25.5);
    expect(entry ?? 0).toBe(0);
    tl.time(25.9);
    expect(entry).toBeCloseTo(0.5, 5);
    tl.time(26.2);
    expect(entry).toBe(1);
    tl.time(26.25);
    expect(entry).toBe(1);
    tl.kill();
  });
});

describe('chapters.ts — ERRATA 2026-12-05 10:40 (4b road tape): the 3D result prints over candle 31\'s snap', () => {
  /**
   * "printBlocks' result.1 block (TARGET HIT) is revealed only from T 31.3 (candle 31's snap), so the
   * scene's stamp and the DOM RESULT row resolve together." Supersedes 2026-12-03 21:17, which ran the
   * print inside feed cut 5c (T 32.7 → 33.3) after K4 had left. Restore 32.7 / 33.3 and the T 31.6 and
   * T 31.9 assertions fail; start it before the snap and the T 31.29 assertion fails.
   */
  it('reveals result over the snap, CANDLE_31_T → + SNAP_DUR: 0 until T 31.3, 1 by T 31.9, inside B4\'s hold', () => {
    expect(RESULT_T0).toBe(CANDLE_31_T);
    expect(RESULT_T1).toBeCloseTo(CANDLE_31_T + SNAP_DUR, 12);
    const l = createLadder('desktop');
    const b4 = l.chapters.find((c) => c.id === '4b');
    expect(RESULT_T1).toBeLessThanOrEqual(b4?.t1 ?? 0);
    let result: number | undefined;
    const blocks = {
      setImprint: () => {},
      setReveal: (block: string, k: number) => { if (block === 'result') result = k; },
    };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, l, { blocks });
    tl.time(31.29);
    expect(result ?? 0).toBe(0);
    tl.time(31.6);
    expect(result).toBeCloseTo(0.5, 5);
    tl.time(31.9);
    expect(result).toBe(1);
    tl.time(32.4);
    expect(result).toBe(1);
    tl.kill();
  });
});

describe('chapters.ts — ERRATA 2026-12-04 04:38 (a): ONE writer for the imprint', () => {
  /**
   * A second ramp called `setImprint(1 - k)` over the same T 18.9 → 19.4 as `reveal('imprint')`,
   * into the same field: the imprint read 1 before the stamp slammed and inverted on a scrub
   * back. Restore `ramp('blocks', 'setImprint', 18.9, 19.4, …)` and `imprintCalls` is no longer 0.
   */
  it('drives the imprint through setReveal only: 0 before T 18.9, 1 from 19.4, forward and back', () => {
    let imprint: number | undefined;
    let imprintCalls = 0;
    const blocks = {
      setImprint: () => { imprintCalls += 1; },
      setReveal: (block: string, k: number) => { if (block === 'imprint') imprint = k; },
    };
    const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder('desktop'), { blocks });
    tl.time(18.8);
    expect(imprint ?? 0).toBe(0);
    tl.time(19.15);
    expect(imprint).toBeCloseTo(0.5, 5);
    tl.time(19.4);
    expect(imprint).toBe(1);
    tl.time(21.0);
    expect(imprint).toBe(1);
    // scrubbing back un-prints it, and never through a second, inverted writer
    tl.time(19.15);
    expect(imprint).toBeCloseTo(0.5, 5);
    tl.time(18.5);
    expect(imprint).toBe(0);
    expect(imprintCalls).toBe(0);
    tl.kill();
  });
});

describe('chapters.ts — ERRATA 2026-12-05 05:15 (1): the mobile gate rises after 2a\'s eye has passed it', () => {
  /**
   * cam7 polish r1. On the mobile ladder the eye crosses the gate's plane at T 14.96, so the
   * desktop rise (T 13.6 – 15.4) ran behind the lens. Desktop keeps §1.3's window; mobile rises
   * T 16.2 – 17.7, ending on 2a's last frame. Put the mobile ramp back on 13.6 and the mobile
   * assertions fail.
   */
  it('drives setRaise over GATE_RISE[mode]: desktop T 13.6 – 15.4, mobile T 16.2 – 17.7', () => {
    expect(GATE_RISE.desktop).toEqual([13.6, 15.4]);
    expect(GATE_RISE.mobile).toEqual([16.2, 17.7]);
    const m = createLadder('mobile');
    expect(m.chapters.find((c) => c.id === '2a')?.t1).toBe(GATE_RISE.mobile[1]);
    for (const mode of ['desktop', 'mobile'] as const) {
      let raise: number | undefined;
      const gate = { setRaise: (k: number) => { raise = k; } };
      const tl = buildWorldTimeline({ parts: {} } as unknown as World, createLadder(mode), { gate });
      const [g0, g1] = GATE_RISE[mode];
      tl.time(g0 + 0.5 * (g1 - g0));
      expect(raise).toBeGreaterThan(0.3);
      expect(raise).toBeLessThan(1 + GATE_OVERSHOOT + 1e-6);
      tl.time(g1);
      expect(raise).toBeCloseTo(1, 5);
      // scrubbed back to just before its window, the gate lies flat again
      tl.time(g0 - 0.05);
      expect(raise).toBe(0);
      // and halfway through the DESIGN §1.3 window: risen on desktop, still flat on mobile
      tl.time(g1);
      tl.time(14.5);
      if (mode === 'desktop') expect(raise).toBeGreaterThan(0.3);
      else expect(raise).toBe(0);
      tl.kill();
    }
  });
});
