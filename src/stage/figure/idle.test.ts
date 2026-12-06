/**
 * src/stage/figure/idle.test.ts — the breathing idle (ERRATA 2026-12-05 15:40, "Figures at the
 * pauses (§2.4 rule 7 amended)"). The law in idle.ts, then the figure that wears it: alive under
 * `update` at every T, the authored pose exactly under `setDrift(false)` (?shot) and before its
 * first update, the soles flat on the paper through the sway. The px it buys at each pause camera
 * is measured in the browser (scene9 `t/idlesim.js`), not here.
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
  BREATH_DEPTH, BREATH_S, FADE_IN_S, IDLE, INHALE, SWAY, breathCurve, createIdle, fadeIn, swayAt,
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
    idle.advance(0.75);
    expect(Math.abs(idle.offsets().ankle)).toBeGreaterThan(0);
  });

  it('is calm: no bone turns faster than 5°/s (the shoulders\' rise on the deepest inhale, 4.8°/s) and the sway under 1.6°/s, inside its amplitudes', () => {
    for (const who of ['caller', 'auditor'] as const) {
      const spec = IDLE[who];
      const idle = createIdle(spec);
      idle.advance(FADE_IN_S);
      let prev = idle.offsets();
      let worstRate = 0; let swayRate = 0;
      for (let i = 0; i < 90 * 60; i += 1) {
        idle.advance(DT);
        const o = idle.offsets();
        o.bones.forEach(([b, x, y, z], k) => {
          const p = prev.bones[k];
          worstRate = Math.max(worstRate, Math.abs(x - p[1]) / DT, Math.abs(y - p[2]) / DT, Math.abs(z - p[3]) / DT);
          const lim = [0, 1, 2].map((j) => Math.abs((spec.breath[b]?.[j] ?? 0) * BREATH_DEPTH[1]) + Math.abs(spec.swayA[b]?.[j] ?? 0) + Math.abs(spec.swayB[b]?.[j] ?? 0));
          expect(Math.abs(x)).toBeLessThanOrEqual(lim[0] + 1e-9);
          expect(Math.abs(y)).toBeLessThanOrEqual(lim[1] + 1e-9);
          expect(Math.abs(z)).toBeLessThanOrEqual(lim[2] + 1e-9);
        });
        swayRate = Math.max(swayRate, Math.abs(o.ankle - prev.ankle) / DT);
        expect(Math.abs(o.ankle)).toBeLessThanOrEqual(spec.ankle + 1e-9);
        prev = o;
      }
      expect(worstRate, who).toBeLessThan(5);
      expect(worstRate, who).toBeGreaterThan(0.3);
      expect(swayRate, who).toBeLessThan(1.6);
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

  it('plants his soles: the sway turns him on his ankles, the feet stay flat on y 0 (no toe through the paper)', () => {
    const f = auditor();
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
    expect(crownTravel).toBeGreaterThan(0.025);                         // he did sway (cm at the crown)
    expect(lo).toBeGreaterThan(-0.00005);                               // ±0.05 mm, the stance test's own
    expect(hi).toBeLessThan(0.00005);
    // POSITIVE CONTROL: the same angle as a tilt of the root (the soles' centre), the feet riding
    // it, digs a toe or a heel through the paper by millimetres
    const g = auditor();
    g.setDrift(false);
    g.setTime(25.5);
    const a = THREE.MathUtils.degToRad(IDLE.auditor.ankle);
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
});
