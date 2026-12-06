/**
 * src/stage/figure/idle.test.ts — the breathing idle and the settle (ERRATA 2026-12-05 15:40,
 * "Figures at the pauses (§2.4 rule 7 amended)"). The law in idle.ts, then the figure that wears
 * it: alive under `update` at every T, a settle from the frame the path clock stops, its speed set
 * from the camera, the authored pose exactly under `setDrift(false)` (?shot) and before its first
 * update, the soles flat on the paper through the lean. The px it buys at each pause camera are
 * measured in the browser (scene9p `t/sway.mjs`, `t/settlesim.js`), not here.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createMats } from '../materials/InkPaperMaterial';
import { PAD_C, PAD_L, PAD_TOP_Y, PAD_W, PAD_YAW } from '../kit/desk';
import { createFigure, seatedRest, type PaperFigure } from './buildPaper';
import { AUDITOR, CALLER } from './cast';
import { auditorMoves, callerMoves } from './moves';
import { padToWorld } from './pen';
import {
  BREATH_DEPTH, BREATH_S, FADE_IN_S, IDLE, INHALE, SETTLE, SWAY, breathCurve, createIdle, fadeIn,
  settleAt, settleTravel, swayAt,
} from './idle';
import type { BoneName } from '../types';

const mats = createMats();
const PAD = padToWorld({ ...PAD_C, y: PAD_TOP_Y }, PAD_YAW, PAD_W, PAD_L);
const DT = 1 / 60;

function caller(): PaperFigure {
  const f = createFigure(CALLER, mats) as PaperFigure;
  seatedRest(f, PAD);
  f.schedule(callerMoves(PAD));
  return f;
}
function auditor(): PaperFigure {
  const f = createFigure(AUDITOR, mats) as PaperFigure;
  f.schedule(auditorMoves());
  return f;
}
const at = (f: PaperFigure, b: BoneName) => {
  f.root.updateMatrixWorld(true);
  return new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld);
};
const crown = (f: PaperFigure) => {
  f.root.updateMatrixWorld(true);
  return new THREE.Vector3().setFromMatrixPosition(f.sockets['head.top'].matrixWorld);
};
/** Every bone's world position, flattened (a pose's fingerprint). */
const pose = (f: PaperFigure) => {
  f.root.updateMatrixWorld(true);
  return (Object.keys(f.rig.bones) as BoneName[]).flatMap((b) => new THREE.Vector3().setFromMatrixPosition(f.rig.bones[b].matrixWorld).toArray());
};
/** The lowest skinned vertex of one of his legs, world y (figure.test.ts's `legLow`). */
const legLow = (f: PaperFigure, n: 'legL' | 'legR') => {
  f.root.updateMatrixWorld(true);
  const m = f.root.getObjectByName(`auditor.${n}`) as THREE.SkinnedMesh;
  m.skeleton.update();
  const v = new THREE.Vector3();
  let low = Infinity;
  for (let i = 0; i < m.geometry.getAttribute('position').count; i += 1) low = Math.min(low, m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).y);
  return low;
};
const run = (f: PaperFigure, s: number) => { for (let i = 0; i < Math.round(s / DT); i += 1) f.update(DT); f.flush(); };

describe('the breath', () => {
  it('rises 0 → 1 over the inhale (42 %), falls over the exhale, C1 at every join', () => {
    expect(INHALE).toBe(0.42);
    expect(breathCurve(0)).toBeCloseTo(0, 12);
    expect(breathCurve(INHALE)).toBeCloseTo(1, 12);
    expect(breathCurve(1 - 1e-12)).toBeCloseTo(0, 9);
    const d = (p: number) => (breathCurve(p + 1e-6) - breathCurve(p - 1e-6)) / 2e-6;
    // zero slope at the top and at the cycle's join (so a re-rolled depth can never step)
    expect(Math.abs(d(INHALE))).toBeLessThan(1e-3);
    expect(Math.abs(breathCurve(1e-6) - breathCurve(0)) / 1e-6).toBeLessThan(1e-3);
    for (let p = 0; p < 1; p += 0.001) {
      expect(breathCurve(p)).toBeGreaterThanOrEqual(0);
      expect(breathCurve(p)).toBeLessThanOrEqual(1 + 1e-12);
    }
    // the inhale is quicker than the exhale
    expect(d(INHALE / 2)).toBeGreaterThan(-d(INHALE + (1 - INHALE) / 2));
  });

  it('is never a metronome: each breath re-rolls its length inside 3.9–5.1 s', () => {
    expect(BREATH_S).toEqual([3.9, 5.1]);
    expect(BREATH_DEPTH).toEqual([0.8, 1.1]);
    const idle = createIdle(IDLE.auditor);
    const tops: number[] = [];
    let prev = idle.state().breath; let rising = false;
    for (let i = 0; i < 120 * 60; i += 1) {
      idle.advance(DT);
      const b = idle.state().breath;
      if (rising && b < prev) tops.push(idle.state().t);
      rising = b > prev; prev = b;
    }
    const gaps = tops.slice(1).map((t, i) => t - tops[i]);
    expect(gaps.length).toBeGreaterThan(22);
    for (const g of gaps) { expect(g).toBeGreaterThan(3.9 - 0.05); expect(g).toBeLessThan(5.1 + 0.05); }
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    expect(sd).toBeGreaterThan(0.2);
  });
});

describe('the sway', () => {
  it('is three incommensurate sines per channel, normalised to ±1, and never repeats', () => {
    for (const ch of [SWAY.a, SWAY.b]) {
      for (let t = 0; t < 200; t += 0.37) expect(Math.abs(swayAt(ch, [0, 1, 2], t))).toBeLessThanOrEqual(1);
      // not periodic over a minute: no lag 2–60 s brings the channel back within 1 % everywhere
      for (let lag = 2; lag <= 60; lag += 0.5) {
        let worst = 0;
        for (let t = 0; t < 30; t += 0.25) worst = Math.max(worst, Math.abs(swayAt(ch, [0, 1, 2], t + lag) - swayAt(ch, [0, 1, 2], t)));
        expect(worst, `lag ${lag}`).toBeGreaterThan(0.01);
      }
    }
  });
});

describe('createIdle', () => {
  it('is reproducible from its seed, and the two figures never breathe in step', () => {
    const a = createIdle(IDLE.auditor); const b = createIdle(IDLE.auditor); const c = createIdle(IDLE.caller);
    for (let i = 0; i < 600; i += 1) { a.advance(DT); b.advance(DT); c.advance(DT); }
    expect(a.offsets()).toEqual(b.offsets());
    expect(a.state().breath).not.toBeCloseTo(c.state().breath, 3);
  });

  it('fades in over 1.5 s from exactly nothing', () => {
    expect(FADE_IN_S).toBe(1.5);
    expect(fadeIn(0)).toBe(0);
    expect(fadeIn(FADE_IN_S)).toBe(1);
    const idle = createIdle(IDLE.auditor);
    const o = idle.offsets();
    expect(o.ankle).toBe(0);
    for (const [, x, y, z] of o.bones) expect([x, y, z]).toEqual([0, 0, 0]);
    for (let i = 0; i < 45; i += 1) idle.advance(DT, true);
    expect(Math.abs(idle.offsets().ankle)).toBeGreaterThan(0);
  });

  it('is calm: no bone turns faster than 5°/s, the settle at most its band\'s top, every offset inside its amplitudes', () => {
    for (const who of ['caller', 'auditor'] as const) {
      const spec = IDLE[who];
      const idle = createIdle(spec);
      idle.advance(FADE_IN_S);
      let prev = idle.offsets();
      let worstRate = 0; let leanRate = 0;
      const cap = SETTLE.maxLean * spec.settle.maxLean;
      // 90 s of holds and scrolls, the camera asking the band's top (a far figure: the widest lean)
      for (let i = 0; i < 90 * 60; i += 1) {
        idle.advance(DT, (i % 900) < 500, () => 99);
        const o = idle.offsets();
        o.bones.forEach(([b, x, y, z], k) => {
          const p = prev.bones[k];
          worstRate = Math.max(worstRate, Math.abs(x - p[1]) / DT, Math.abs(y - p[2]) / DT, Math.abs(z - p[3]) / DT);
          const lim = [0, 1, 2].map((j) => Math.abs((spec.breath[b]?.[j] ?? 0) * BREATH_DEPTH[1]) + Math.abs(spec.swayA[b]?.[j] ?? 0)
            + Math.abs(spec.swayB[b]?.[j] ?? 0) + Math.abs((spec.settle.bones[b]?.[j] ?? 0) * cap));
          expect(Math.abs(x)).toBeLessThanOrEqual(lim[0] + 1e-9);
          expect(Math.abs(y)).toBeLessThanOrEqual(lim[1] + 1e-9);
          expect(Math.abs(z)).toBeLessThanOrEqual(lim[2] + 1e-9);
        });
        leanRate = Math.max(leanRate, Math.abs(o.ankle - prev.ankle) / DT);
        expect(Math.abs(o.ankle)).toBeLessThanOrEqual(spec.ankle + spec.settle.ankle * cap + 1e-9);
        expect(Math.abs(idle.state().lean)).toBeLessThanOrEqual(cap + 1e-9);
        prev = o;
      }
      expect(worstRate, who).toBeLessThan(5);
      expect(worstRate, who).toBeGreaterThan(0.3);
      if (spec.settle.ankle) expect(leanRate, who).toBeLessThanOrEqual(spec.settle.rate[1] + 1e-6);
    }
  });
});

describe('the settle (a weight shift from the frame the clock stops)', () => {
  const run = SETTLE.runS;
  it('glides: the velocity eases in over 0.15 s, holds, eases out over 0.7 s; C1, and the travel is the law\'s', () => {
    expect(SETTLE.rampIn).toBe(0.15);
    expect(SETTLE.rampOut).toBe(0.7);
    const r = 2;
    const end = SETTLE.rampIn + run + SETTLE.rampOut;
    expect(settleAt(0, r, run)).toBe(0);
    expect(settleAt(end, r, run)).toBeCloseTo(settleTravel(r), 9);
    expect(settleAt(end + 3, r, run)).toBeCloseTo(settleTravel(r), 9);
    const v = (t: number) => (settleAt(t + 1e-5, r, run) - settleAt(t - 1e-5, r, run)) / 2e-5;
    expect(v(1e-5)).toBeLessThan(0.01);
    expect(v(end - 1e-5)).toBeLessThan(0.01);
    for (let t = SETTLE.rampIn + 0.001; t < SETTLE.rampIn + run; t += 0.05) expect(v(t)).toBeCloseTo(r, 6);
    for (let t = 0; t < end; t += 0.002) {
      expect(v(t)).toBeGreaterThanOrEqual(-1e-6);
      expect(v(t)).toBeLessThanOrEqual(r + 1e-6);
      expect(Math.abs(v(t + 0.002) - v(t))).toBeLessThan(0.05);   // no velocity step anywhere
    }
  });

  it('starts on the first still frame, at the camera\'s rate, and keeps every 1 s window of a 1.6 s pause at ≥ 0.9 of it', () => {
    for (const who of ['caller', 'auditor'] as const) {
      const spec = IDLE[who];
      for (const asked of [0.7, 1.4, 2.2]) {
        const idle = createIdle(spec);
        for (let i = 0; i < 600; i += 1) idle.advance(DT, false, () => asked);   // a scroll: parks
        expect(idle.state().settling).toBeNull();
        const lean: number[] = [];
        for (let i = 0; i < 100; i += 1) { idle.advance(DT, true, () => asked); lean.push(idle.state().lean); }
        expect(idle.state().settling).toBeCloseTo(asked, 9);
        // window starts 0 … 0.6 s after the onset, ends ≤ 1.6 s
        for (let a = 0; a <= 36; a += 1) {
          expect(Math.abs(lean[a + 60] - lean[a]), `${who} ${asked} @${a}`).toBeGreaterThanOrEqual(0.9 * asked);
        }
      }
    }
  });

  it('crosses the stance and alternates: parked at half its travel, it ends at half on the other side', () => {
    const spec = IDLE.auditor;
    const idle = createIdle(spec);
    const r = 1.2;
    for (let i = 0; i < 900; i += 1) idle.advance(DT, false, () => r);
    const parked = idle.state().lean;
    expect(Math.abs(parked)).toBeCloseTo(settleTravel(r) / 2, 6);
    let side = Math.sign(parked);
    for (let k = 0; k < 4; k += 1) {
      for (let i = 0; i < 2.5 * 60; i += 1) idle.advance(DT, true, () => r);     // a hold: one settle (it ends in the scroll)
      for (let i = 0; i < 600; i += 1) idle.advance(DT, false, () => r);         // a scroll
      const now = idle.state().lean;
      expect(Math.sign(now)).toBe(-side);
      expect(Math.abs(now)).toBeCloseTo(settleTravel(r) / 2, 6);
      side = Math.sign(now);
    }
  });

  it('parks at the camera\'s half travel, at 0.6°/s, and inside the figure\'s cap', () => {
    for (const who of ['caller', 'auditor'] as const) {
      const spec = IDLE[who];
      const idle = createIdle(spec);
      let prev = idle.state().lean;
      for (const r of [0.4, 2.0, 0.8, 99]) {
        for (let i = 0; i < 12 * 60; i += 1) {
          idle.advance(DT, false, () => r);
          const l = idle.state().lean;
          expect(Math.abs(l - prev) / DT).toBeLessThanOrEqual(SETTLE.parkDegPerS + 1e-9);
          prev = l;
        }
        const want = Math.min(settleTravel(Math.min(r, spec.settle.rate[1])) / 2, spec.settle.maxLean);
        expect(Math.abs(idle.state().lean), `${who} ${r}`).toBeCloseTo(want, 6);
      }
    }
  });

  it('takes the band: no view is its floor, a far camera its top', () => {
    for (const who of ['caller', 'auditor'] as const) {
      const [lo, hi] = IDLE[who].settle.rate;
      const a = createIdle(IDLE[who]); a.advance(DT, true, () => null);
      expect(a.state().settling).toBe(lo);
      const b = createIdle(IDLE[who]); b.advance(DT, true, () => 1e6);
      expect(b.state().settling).toBe(hi);
      const c = createIdle(IDLE[who]); c.advance(DT, true);
      expect(c.state().settling).toBe(lo);
      expect(hi).toBeLessThanOrEqual(2.6);   // calm: the settle's top, deg/s
    }
  });

  it('chains in a long hold: the next shift 0.05–0.3 s after the last, back the other way, never on a beat, never in a scroll', () => {
    expect(SETTLE.chain.gapS).toEqual([0.05, 0.3]);
    for (const who of ['caller', 'auditor'] as const) {
      const [, hi] = IDLE[who].settle.rate;
      for (const r of [0.8, 1.6, 99]) {
        const idle = createIdle(IDLE[who]);
        for (let i = 0; i < 600; i += 1) idle.advance(DT, false, () => r);
        expect(idle.state().settles).toBe(0);
        const starts: number[] = []; const ends: number[] = []; const sides: number[] = []; const paces: number[] = [];
        let was = false;
        for (let i = 0; i < 60 * 60; i += 1) {
          idle.advance(DT, true, () => r);
          const st = idle.state();
          const on = st.settling !== null;
          if (on && !was) { starts.push(i * DT); paces.push(st.settling!); }
          if (!on && was) { ends.push(i * DT); sides.push(Math.sign(st.lean)); }
          was = on;
        }
        expect(starts.length, `${who} ${r}`).toBeGreaterThan(16);
        for (let k = 1; k < starts.length; k += 1) {
          const gap = starts[k] - ends[k - 1];
          expect(gap).toBeGreaterThan(0.05 - DT);
          expect(gap).toBeLessThan(0.3 + 2 * DT);
        }
        // from side to side, every link
        for (let k = 1; k < sides.length; k += 1) expect(sides[k]).toBe(-sides[k - 1]);
        // inside the calm band, and never a metronome: the links' lengths and paces spread
        for (const p of paces) expect(p).toBeLessThanOrEqual(hi + 1e-9);
        const lens = starts.slice(1).map((s0, k) => s0 - starts[k]);
        expect(Math.max(...lens) - Math.min(...lens), `${who} ${r}`).toBeGreaterThan(0.3);
        if (r < hi) expect(Math.max(...paces) - Math.min(...paces)).toBeGreaterThan(0.05 * r);
        // the hold ends: the shift under way finishes, and no new one starts in the scroll
        const n = idle.state().settles;
        for (let i = 0; i < 10 * 60; i += 1) idle.advance(DT, false, () => r);
        expect(idle.state().settles).toBe(n);
        expect(idle.state().settling).toBeNull();
      }
    }
  });

  it('keeps a long hold moving: every 1 s window over 14 s of hold at ≥ 0.64 of the rate, but at the turns (under 1.25 s of starts)', () => {
    // 0.64 of the rate is 2 px at the slowest figure, the clamped 2b Auditor (2.4°/s at 1.31 px/°,
    // 3.1 px/s); every other main figure runs at SETTLE.pxPerS, where 2 px is 0.4 of it.
    const hold = (who: 'caller' | 'auditor', r: number, pre: number) => {
      const idle = createIdle(IDLE[who]);
      for (let i = 0; i < Math.round((pre + 2) / DT); i += 1) idle.advance(DT, false, () => r);
      const lean: number[] = [];
      for (let i = 0; i < 14 * 60; i += 1) { idle.advance(DT, true, () => r); lean.push(idle.state().lean); }
      const d = lean.slice(0, -60).map((l, i) => Math.abs(lean[i + 60] - l) / r);
      let runS = 0; let worst = 0;
      for (const x of d) { if (x < 0.64) { runS += DT; worst = Math.max(worst, runS); } else runS = 0; }
      return { worst, med: [...d].sort((x, y) => x - y)[d.length >> 1] };
    };
    for (const who of ['caller', 'auditor'] as const) {
      const [, hi] = IDLE[who].settle.rate;
      for (const r of [0.6, 1.2, hi]) {
        for (const pre of [0, 3.3, 7.9]) {
          const { worst, med } = hold(who, r, pre);
          expect(worst, `${who} ${r} +${pre}`).toBeLessThan(1.25);
          expect(med, `${who} ${r} +${pre}`).toBeGreaterThan(0.75);
        }
      }
    }
    // POSITIVE CONTROL: the same law with r1's wait between shifts (2.5 – 5.5 s) stands still for seconds
    const chain = SETTLE.chain as unknown as { gapS: readonly [number, number] };
    const keep = chain.gapS;
    chain.gapS = [2.5, 5.5];
    try {
      expect(hold('auditor', 1.2, 0).worst).toBeGreaterThan(2.5);
      expect(hold('caller', 1.2, 3.3).worst).toBeGreaterThan(2.5);
    } finally {
      chain.gapS = keep;
    }
  });

  it('a still frame mid-scroll cannot rob the next hold: a settle under way runs on to cover it', () => {
    expect(SETTLE.coverS).toBe(1.6);
    const r = 1.5;
    const mk = () => {
      const idle = createIdle(IDLE.auditor);
      for (let i = 0; i < 600; i += 1) idle.advance(DT, false, () => r);
      idle.advance(DT, true, () => r);                                  // one still frame: a settle starts
      return idle;
    };
    // a still frame 0.2 s before the hold (the autoplay ramp's last frames): its own run covers it
    const a = mk();
    for (let i = 0; i < 12; i += 1) a.advance(DT, false, () => r);
    const la: number[] = [];
    for (let i = 0; i < 100; i += 1) { a.advance(DT, true, () => r); la.push(a.state().lean); }
    expect(a.state().settles).toBe(1);
    for (let k = 0; k <= 36; k += 1) expect(Math.abs(la[k + 60] - la[k])).toBeGreaterThanOrEqual(0.9 * r);
    // ... and 0.85 s before: it runs on, the same way, at the same speed
    const b = mk();
    for (let i = 0; i < 50; i += 1) b.advance(DT, false, () => r);
    const lb: number[] = [];
    for (let i = 0; i < 100; i += 1) { b.advance(DT, true, () => r); lb.push(b.state().lean); }
    expect(b.state().settles).toBe(1);
    for (let k = 0; k <= 36; k += 1) expect(Math.abs(lb[k + 60] - lb[k]), `@${k}`).toBeGreaterThanOrEqual(0.9 * r);
    // POSITIVE CONTROL: the settle's own run, unextended, slows inside that hold's last windows
    const run = settleTravel(r) / r - (SETTLE.rampIn + SETTLE.rampOut) / 2;
    const t0 = 51 * DT;
    expect(settleAt(t0 + 1.6, r, run) - settleAt(t0 + 0.6, r, run)).toBeLessThan(0.9 * r);
  });

  it('a hold opens at its own camera\'s pace: a shift timed for another camera, or easing out, gives way to the onset', () => {
    expect(SETTLE.retime).toEqual([0.8, 1.25]);
    const r = 1.5;
    /** The least 1 s travel over a 1.6 s pause's windows (starts 0 … 0.6 s), at `rate`. */
    const pause = (idle: ReturnType<typeof createIdle>) => {
      const l: number[] = [];
      for (let i = 0; i < 100; i += 1) { idle.advance(DT, true, () => r); l.push(idle.state().lean); }
      let min = Infinity;
      for (let k = 0; k <= 36; k += 1) min = Math.min(min, Math.abs(l[k + 60] - l[k]));
      return { min, settling: l.length ? idle.state().settling : null };
    };
    /** Parked under this camera; one still frame mid-scroll under `still`'s; `scrollS` more of scroll. */
    const mk = (who: 'caller' | 'auditor', still: number | null, scrollS: number) => {
      const idle = createIdle(IDLE[who]);
      for (let i = 0; i < 600; i += 1) idle.advance(DT, false, () => r);
      idle.advance(DT, true, () => still);
      for (let i = 0; i < Math.round(scrollS / DT); i += 1) idle.advance(DT, false, () => r);
      return idle;
    };
    for (const who of ['caller', 'auditor'] as const) {
      const [lo, hi] = IDLE[who].settle.rate;
      // 1. the still frame saw the figure out of view (the band's floor): scene9p r3, the 390 5b
      //    Auditor opened his pause on a 0.3°/s shift, 1.6 px over the pause's first second
      const a = mk(who, null, 1.5);
      expect(a.state().settling).toBe(lo);
      const pa = pause(a);
      expect(pa.min, `${who} floor`).toBeGreaterThanOrEqual(0.9 * r);
      // 2. ... a far camera (the band's top): the hold slows it to its own pace
      const b = mk(who, 1e6, 0.5);
      expect(b.state().settling).toBe(hi);
      expect(pause(b).min, `${who} top`).toBeGreaterThanOrEqual(0.9 * r);
      // 3. this camera, but easing out to turn as the hold starts
      const c = mk(who, r, 2.2);
      const sc = c.state().settling;
      expect(sc).not.toBeNull();
      expect(pause(c).min, `${who} easing out`).toBeGreaterThanOrEqual(0.9 * r);
      // each opened a shift of its own at the hold's camera, inside the cap
      for (const x of [a, b, c]) {
        expect(Math.abs(x.state().lean)).toBeLessThanOrEqual(SETTLE.maxLean * IDLE[who].settle.maxLean + 1e-9);
      }
    }
    // POSITIVE CONTROL: with the band opened, the floor's shift runs on into the hold at its own pace
    const keep = SETTLE.retime;
    (SETTLE as unknown as { retime: readonly [number, number] }).retime = [0, Infinity];
    try {
      expect(pause(mk('auditor', null, 1.5)).min).toBeLessThan(0.5 * r);
    } finally {
      (SETTLE as unknown as { retime: readonly [number, number] }).retime = keep;
    }
  });
});

describe('the figure wears it (ERRATA 2026-12-05 15:40)', () => {
  it('is alive at every T, inside a move as much as in a hold: the crown travels over a second', () => {
    // 10.8 (1b, the pen between lines), 25.5 (3b, inside his pitch), 35.4 (5b, the thumb tap)
    for (const [mk, T] of [[caller, 10.8], [auditor, 25.5], [auditor, 35.4], [auditor, 19.2]] as const) {
      const f = mk();
      f.setTime(T);
      run(f, 3);
      let moved = 0;
      for (let s = 0; s < 20; s += 1) {
        const a = crown(f);
        run(f, 1);
        moved = Math.max(moved, crown(f).distanceTo(a));
      }
      // a second's travel of the crown: millimetres, never zero (`idlesim.js` turns it into px)
      expect(moved, `${f.spec.id} @${T}`).toBeGreaterThan(0.004);
      expect(moved, `${f.spec.id} @${T}`).toBeLessThan(0.05);
      f.dispose();
    }
  });

  it('settles from the frame the path clock stops, at SETTLE.pxPerS of crown on the camera it stands under', () => {
    // an orthographic camera down −Z, K px per metre: the crown's screen speed is the law's
    for (const [mk, T, K] of [[auditor, 25.5, 40], [auditor, 35.4, 160], [caller, 10.8, 400], [caller, 10.8, 150]] as const) {
      const f = mk();
      const view = (p: THREE.Vector3) => [640 + p.x * K, 400 - p.y * K] as const;
      f.setView(view);
      f.setTime(T);
      // a scroll: the clock moves every frame, nothing settles
      for (let i = 0; i < 150; i += 1) { f.setTime(T + (i % 2) * 1e-6); f.update(DT); f.flush(); }
      expect(f.settling(), `${f.spec.id} scroll`).toBe(false);
      f.setTime(T);
      f.update(DT);                                       // the frame that moved
      f.update(DT); f.flush();                            // the first still frame
      expect(f.settling(), `${f.spec.id} onset`).toBe(true);
      const rate = f.idleState().settling!;
      const px: Array<readonly [number, number]> = [];
      for (let i = 0; i < 100; i += 1) { f.update(DT); f.flush(); px.push(view(crown(f))); }
      const [lo, hi] = IDLE[f.spec.id].settle.rate;
      const d = Math.hypot(px[90][0] - px[30][0], px[90][1] - px[30][1]);
      if (rate > lo && rate < hi) {
        // the breath rides on top: within 25 % of the law's speed
        expect(d, `${f.spec.id} K ${K}`).toBeGreaterThan(SETTLE.pxPerS * 0.75);
        expect(d, `${f.spec.id} K ${K}`).toBeLessThan(SETTLE.pxPerS * 1.25);
      }
      f.dispose();
    }
  });

  it('asks no frames for a settle the camera cannot see: a crown out of the view settles unseen', () => {
    const f = auditor();
    let seen = false;                                       // the crown off the screen (RoadWorld's view: null)
    f.setView((p: THREE.Vector3) => (seen ? [640 + p.x * 40, 400 - p.y * 40] as const : null));
    f.setTime(25.5);
    for (let i = 0; i < 150; i += 1) { f.setTime(25.5 + (i % 2) * 1e-6); f.update(DT); f.flush(); }
    f.setTime(25.5);
    f.update(DT);
    f.update(DT); f.flush();                                // the first still frame
    expect(f.idleState().settling).toBe(IDLE.auditor.settle.rate[0]);   // it settles, at the band's floor
    for (let i = 0; i < 30; i += 1) { f.update(DT); expect(f.settling()).toBe(false); }   // ...and asks for no frames
    // POSITIVE CONTROL: the camera moves him into the view mid-settle (one scroll frame): it asks again
    seen = true;
    expect(f.settling()).toBe(false);                       // the camera has not moved: no new look
    f.setTime(25.5 + 1e-6); f.update(DT);
    expect(f.idleState().settling).not.toBeNull();
    expect(f.settling()).toBe(true);
    f.dispose();
  });

  it('is off under setDrift(false) (?shot) and before the first update: the authored pose, exactly', () => {
    for (const mk of [caller, auditor]) {
      const f = mk(); const g = mk();
      g.setDrift(false);
      for (const T of [10.8, 19.2, 25.5, 35.4]) {
        f.setTime(T); g.setTime(T);
        expect(pose(f)).toEqual(pose(g));
      }
      // live, then off: back to the authored pose, and update / flush leave it alone
      run(f, 4);
      expect(pose(f)).not.toEqual(pose(g));
      f.setDrift(false);
      expect(pose(f)).toEqual(pose(g));
      expect(f.update(DT)).toBe(false);
      expect(f.flush()).toBe(false);
      expect(pose(f)).toEqual(pose(g));
      f.dispose(); g.dispose();
    }
  });

  it('writes the pose once per drawn frame: update marks it, flush writes it, a setTime frame stands', () => {
    const f = auditor();
    f.setTime(25.5);
    expect(f.flush()).toBe(false);
    run(f, 2);
    expect(f.flush()).toBe(false);          // run() flushed it already
    f.update(DT);
    expect(f.flush()).toBe(true);
    expect(f.flush()).toBe(false);
    // a scroll frame: setTime writes the pose (with the idle), the same frame's update keeps it
    f.setTime(25.6);
    f.update(DT);
    expect(f.flush()).toBe(false);
    f.update(DT);
    expect(f.flush()).toBe(true);
    f.dispose();
  });

  it('plants his soles: the settle turns him on his ankles, the feet stay flat on y 0 (no toe through the paper)', () => {
    const f = auditor();
    // a far camera (20 px/m): the settle takes its band's top, the widest lean
    f.setView((p) => [640 + p.x * 20, 400 - p.y * 20] as const);
    const g0 = auditor();
    g0.setDrift(false);
    let lo = Infinity; let hi = -Infinity; let crownTravel = 0;
    for (const T of [19.2, 25.5, 35.4]) {
      g0.setTime(T);
      const still = crown(g0);
      f.setTime(T);
      for (let s = 0; s < 24; s += 1) {
        run(f, 1.3);
        crownTravel = Math.max(crownTravel, crown(f).distanceTo(still));
        for (const leg of ['legL', 'legR'] as const) { const y = legLow(f, leg); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      }
    }
    expect(crownTravel).toBeGreaterThan(0.06);                          // he did settle (cm at the crown)
    expect(lo).toBeGreaterThan(-0.00005);                               // ±0.05 mm, the stance test's own
    expect(hi).toBeLessThan(0.00005);
    // POSITIVE CONTROL: the same angle as a tilt of the root (the soles' centre), the feet riding
    // it, digs a toe or a heel through the paper by millimetres
    const g = auditor();
    g.setDrift(false);
    g.setTime(25.5);
    const a = THREE.MathUtils.degToRad(IDLE.auditor.settle.maxLean);
    g.rig.bones.root.rotation.set(a, g.rig.bones.root.rotation.y, a, 'YXZ');
    expect(Math.min(legLow(g, 'legL'), legLow(g, 'legR'))).toBeLessThan(-0.002);
    f.dispose(); g.dispose(); g0.dispose();
  });

  it('keeps the seated Caller in her chair: pelvis and hands hold while the chest breathes', () => {
    const f = caller();
    f.setTime(10.8);
    const pelvis = at(f, 'pelvis'); const handL = at(f, 'handL'); const head = crown(f);
    let worstPelvis = 0; let worstHand = 0; let worstHead = 0;
    for (let s = 0; s < 30; s += 1) {
      run(f, 1.1);
      worstPelvis = Math.max(worstPelvis, at(f, 'pelvis').distanceTo(pelvis));
      worstHand = Math.max(worstHand, at(f, 'handL').distanceTo(handL));
      worstHead = Math.max(worstHead, crown(f).distanceTo(head));
    }
    expect(worstPelvis).toBeLessThan(1e-9);
    expect(worstHand).toBeLessThan(0.002);
    expect(worstHead).toBeGreaterThan(0.005);
    expect(worstHead).toBeLessThan(0.04);
    f.dispose();
  });

  it('holds her hands and her chair at the widest lean: a far camera, the band\'s top, the chain at her cap', () => {
    const f = caller(); const g = caller();
    g.setDrift(false);
    f.setView((p: THREE.Vector3) => [640 + p.x * 5, 400 - p.y * 5] as const);   // 5 px/m: the rate clamps at the top
    f.setTime(10.8); g.setTime(10.8);
    const pelvis = at(g, 'pelvis'); const handL = at(g, 'handL');
    g.root.updateMatrixWorld(true);
    const tip = g.penTip();
    const cap = SETTLE.maxLean * IDLE.caller.settle.maxLean;
    let maxLean = 0; let worstPelvis = 0; let worstHand = 0; let worstTip = 0;
    for (let i = 0; i < 30 * 60; i += 1) {
      f.update(DT);
      if (i % 2) continue;
      f.flush();
      maxLean = Math.max(maxLean, Math.abs(f.idleState().lean));
      worstPelvis = Math.max(worstPelvis, at(f, 'pelvis').distanceTo(pelvis));
      worstHand = Math.max(worstHand, at(f, 'handL').distanceTo(handL));
      f.root.updateMatrixWorld(true);
      worstTip = Math.max(worstTip, f.penTip().distanceTo(tip));
    }
    expect(f.idleState().settles).toBeGreaterThan(8);
    expect(maxLean).toBeGreaterThan(0.99 * cap);
    expect(maxLean).toBeLessThanOrEqual(cap + 1e-9);
    expect(worstPelvis).toBeLessThan(1e-9);
    // the hand on the desk and the pen's tip hold (the pen hand's wrist turns about the held tip)
    expect(worstHand).toBeLessThan(1e-6);
    expect(worstTip).toBeLessThan(1e-6);
    f.dispose(); g.dispose();
  });
});
