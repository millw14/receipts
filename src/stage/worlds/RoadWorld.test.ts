/**
 * src/stage/worlds/RoadWorld.test.ts — the glue RoadWorld owns, measured in node. Owner `road`.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KEYS } from '@/stage/camera/keys';
import { AUDITOR } from '@/stage/figure';
import { createMats } from '@/stage/materials/InkPaperMaterial';
import { printFrontAt } from '@/stage/kit/tape';
import { CUT_CLOSE_P, CUT_OPEN_P, createLadder } from '@/stage/timeline/ladder';
import { ANCHOR_ALIASES } from '@/stage/types';
import {
  AUDITOR_PHONE_LIT, BOARD_DRAW_T, FADE, FLAT_FADE_T, GATE_DRAW_T, IMPRINT_T, SPENT_T,
  buildAuditorPhone, counterSlot, drawnFlat, flatFade, groundFade, kitAImprintAt, raises,
} from './RoadWorld';
import { IMPRINT_FADE, IMPRINT_REVEAL, imprintAt } from '@/stage/kit/stamp';
import { counterDigits } from '@/stage/kit/gate';
import { INTRO_SHOT, type IntroData } from '@/stage/types';
import { storyFrom } from '@/stage/story';

/** CIE L* of an sRGB hex. */
function lStar(hex: string): number {
  const c = new THREE.Color(hex); // three stores linear: r, g, b are already linear here
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

describe('the Auditor\'s phone (kit5 polish, B5: "the phone is invisible, dark back on violet vest")', () => {
  it('is paper with the prop ink outline, and stands 40+ L* off his waistcoat', () => {
    const phone = buildAuditorPhone(createMats());
    const body = phone.getObjectByName('auditor.phoneBody') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const lines = phone.getObjectByName('auditor.phoneLines') as THREE.Object3D & { geometry?: THREE.BufferGeometry };
    expect(body).toBeTruthy();
    expect(lines).toBeTruthy();
    // A box outlines at 12 edges (35° threshold): the outline is real geometry, not an empty draw.
    const segs = (lines.geometry as THREE.BufferGeometry & { instanceCount?: number }).instanceCount ?? 0;
    expect(segs).toBe(12);
    const lit = body.material.uniforms.uLit.value as THREE.Color;
    expect(lit.getHexString()).toBe(new THREE.Color(AUDITOR_PHONE_LIT).getHexString());
    const vest = AUDITOR.palette.top2;
    expect(vest).toBe('#5B5590');
    expect(lStar(AUDITOR_PHONE_LIT) - lStar(vest)).toBeGreaterThan(40);
    // POSITIVE CONTROL: the old body `#3B3266` is darker than the vest it was held against, by
    // less than 20 L*, and has no outline — the verifier's invisible phone.
    expect(Math.abs(lStar('#3B3266') - lStar(vest))).toBeLessThan(20);
  });
});

describe('ground fade (ERRATA 01:18 b)', () => {
  it('ends before every desktop key far plane, so the plane never shows a hard edge', () => {
    for (const id of ['K0', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7'] as const) {
      const far = KEYS[id].far;
      const f = groundFade(far);
      expect(f.end, id).toBeLessThan(far);
      expect(f.start, id).toBeLessThan(f.end);
      expect(f.end, id).toBeLessThanOrEqual(FADE.end);
    }
  });
  it('keeps DESIGN §1.3s 120 → 250 m when the far plane allows it', () => {
    expect(groundFade(420)).toEqual({ start: 120, end: 250 });
  });
  it('a positive control: the unclamped fade WOULD end past K1s far plane', () => {
    expect(FADE.end).toBeGreaterThan(KEYS.K1.far);
  });
});

describe('visibility rules', () => {
  it('the gate and board stand from their rise to the fold, then vanish', () => {
    expect(raises(12).gate).toBe(0);
    expect(raises(15.4).gate).toBe(1);
    expect(raises(22.2).board).toBe(1);
    const after = raises(27.6);
    expect(after.cleared).toBe(true);
    expect(after.gate).toBe(0);
    expect(after.board).toBe(0);
  });

  it('snaps the float tail of the fold at the matrix stop (V 9.2 → T 27.599999…) to flat', () => {
    const T = 9.2 * 3;
    expect(T).not.toBe(27.6); // the float tail is real, or this test proves nothing
    expect(raises(T).gate).toBe(0);
    expect(raises(T).board).toBe(0);
    // Positive control: mid-fold is still standing.
    expect(raises(27.3).gate).toBeGreaterThan(0.4);
  });

  /**
   * ERRATA 2026-12-04 14:55 (landed by 18:10's road wiring): the flat gate fades in over T 13.3 →
   * 13.6 and the board over 20.7 → 21.0, instead of appearing in one frame. Desktop T = 3 V, so
   * the scroll stops a reader can land on (V × 900 px) are T 13.3 / 13.45 / 13.6 and 20.7 / 20.85
   * / 21.0 — the six frames rendered for the record.
   */
  it('fades the flat gate in over T 13.3 → 13.6 and the board over 20.7 → 21.0, ending as each rise starts', () => {
    expect(FLAT_FADE_T).toBe(0.3);
    const at = (T: number) => flatFade(T);
    expect(at(13.3).gate).toBe(0);
    expect(at(13.45).gate).toBeCloseTo(0.5, 9);
    expect(at(13.6).gate).toBeCloseTo(1, 9);
    expect(at(20.7).board).toBe(0);
    expect(at(20.85).board).toBeCloseTo(0.5, 9);
    expect(at(21.0).board).toBeCloseTo(1, 9);
    // On the scroll's own float T (V × 3): 4.4833… × 3 is mid-fade, not a step.
    expect(at(4.035e3 / 900 * 3).gate).toBeGreaterThan(0.45);
    expect(at(4.035e3 / 900 * 3).gate).toBeLessThan(0.55);
    // The fade ends where the die-cut raise begins, and starts where `drawnFlat` first draws.
    expect(GATE_DRAW_T + FLAT_FADE_T).toBeCloseTo(13.6, 12);
    expect(BOARD_DRAW_T + FLAT_FADE_T).toBeCloseTo(21.0, 12);
    expect(raises(13.6).gate).toBe(0);
    expect(raises(13.61).gate).toBeGreaterThan(0);
    for (const T of [13.29, 13.3, 13.31, 20.69, 20.7, 20.71]) {
      const d = drawnFlat(T);
      expect(at(T).gate > 0 ? d.gate : true, `gate T ${T}`).toBe(true);
      expect(at(T).board > 0 ? d.board : true, `board T ${T}`).toBe(true);
    }
    // Monotone in T, and the gate's fade does not move the board's.
    let prev = -1;
    for (let T = 13.0; T <= 14.0; T += 0.01) { const k = at(T).gate; expect(k).toBeGreaterThanOrEqual(prev); prev = k; }
    expect(at(13.6).board).toBe(0);
    // Positive control: the drawn flag alone (the pre-14:55 behaviour) is a one-frame step.
    expect(Number(drawnFlat(13.3).gate) - Number(drawnFlat(13.29).gate)).toBe(1);
    expect(at(13.31).gate - at(13.29).gate).toBeLessThan(0.05);
  });

  it('the imprint ramps over the slam, contact at 18.9', () => {
    expect(IMPRINT_T).toEqual([18.9, 19.4]);
  });

  it('the tape\'s stamp mark cross-dissolves: the K2 anamorphic mark out, kitA\'s flat frame in, over one span', () => {
    // K2 shows only the anamorphic mark; no frame before the dissolve shows kitA's
    for (const T of [18.9, 19.4, IMPRINT_REVEAL[1], 20.25, 20.7, IMPRINT_FADE[0]]) expect(kitAImprintAt(T)).toBe(0);
    // every later key reads kitA's: the K3 hold, the K6 crane (V 13.4) and aerial (V 14.7), K7
    for (const T of [IMPRINT_FADE[1], 24.0, 40.2, 44.1, 51.0]) {
      expect(kitAImprintAt(T)).toBe(1);
      expect(imprintAt(T)).toBe(0);
    }
    // across the dissolve the two sum to one print: never two whole marks, never none
    for (let T = IMPRINT_FADE[0]; T <= IMPRINT_FADE[1]; T += 0.02) expect(kitAImprintAt(T) + imprintAt(T)).toBeCloseTo(1, 9);
  });

  it('the spent props fold while 7c closes and are gone before it opens, on both artboards', () => {
    for (const mode of ['desktop', 'mobile'] as const) {
      const c = createLadder(mode).chapters.find((ch) => ch.id === '7c')!;
      const len = c.t1 - c.t0;
      // the fold starts with the cut, not before: K6's hold never sees a candle sink
      expect(SPENT_T[0], mode).toBe(c.t0);
      // flat (out of the draw) inside the shut window, before it opens on K7
      expect(SPENT_T[1], mode).toBeGreaterThanOrEqual(c.t0 + CUT_CLOSE_P * len);
      expect(SPENT_T[1], mode).toBeLessThan(c.t0 + CUT_OPEN_P * len);
    }
    // Positive control: a fold that ran the whole cut would still be standing as the window opens.
    const c = createLadder('desktop').chapters.find((ch) => ch.id === '7c')!;
    expect(c.t1).toBeGreaterThan(c.t0 + CUT_OPEN_P * (c.t1 - c.t0));
  });
});

describe('print front', () => {
  it('reads ≈ 15 m at the dive (T 5.7) and clamps at 24.5 m', () => {
    expect(printFrontAt(5.7)).toBeGreaterThan(10);
    expect(printFrontAt(5.7)).toBeLessThan(20);
    expect(printFrontAt(51)).toBeCloseTo(24.5, 6);
  });
});

describe('anchor aliases', () => {
  it('the seven RoadWorld registers', () => {
    expect(Object.keys(ANCHOR_ALIASES).sort()).toEqual(
      ['audHead', 'c31top', 'callerHead', 'pad', 'phone', 'printerSlot', 'spikeTop'],
    );
  });
});

describe('the counter\'s slot (ERRATA 22:20 with 18:15: an example price is never paired with a live slot)', () => {
  // `exampleData(d)` (intro/fx/introCopy.ts) keeps the LIVE slot and swaps in the example's mark and clock
  const exampleShaped = (slot: number): IntroData => ({ ...INTRO_SHOT, slot, source: 'live' });
  it('on the example\'s data the counter prints the example\'s own slot, whatever the live slot is', () => {
    expect(counterDigits(counterSlot(exampleShaped(477_548_527)))).toBe('901');
    expect(counterDigits(counterSlot(exampleShaped(477_559_344)))).toBe('901');
    expect(counterDigits(counterSlot(INTRO_SHOT))).toBe('901');
  });
  it('on a live payload it prints the live slot', () => {
    const live: IntroData = { ...INTRO_SHOT, slot: 477_548_527, solMark: 61.2, at: '2026-12-05T00:00:00.000Z', source: 'live' };
    expect(counterDigits(counterSlot(live))).toBe('527');
  });
  it('positive control: the slot setData used to pass straight through printed the live digits beside EXAMPLE', () => {
    expect(counterDigits(exampleShaped(477_548_527).slot)).toBe('527');
  });
});

describe('the built world, in node on a recording canvas', () => {
  const g = globalThis as Record<string, unknown>;
  let keepDoc: unknown;
  let keepGCS: unknown;
  beforeAll(() => {
    keepDoc = g.document;
    keepGCS = g.getComputedStyle;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(t, k) {
        if (k in t) return t[k as string];
        if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 2 });
        if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4) });
        if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set(t, k, v) { t[k as string] = v; return true; },
    });
    g.document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }),
      documentElement: {},
      fonts: { load: async () => [], ready: Promise.resolve(), check: () => true },
    };
    g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  });
  afterAll(() => {
    g.document = keepDoc;
    g.getComputedStyle = keepGCS;
  });

  type Gate = { counter(): { digits: string; fade: number } };
  type Stamp = { state(): { retract: number; fade: number; dieBottomY: number; draws: number } };
  async function built(data: IntroData) {
    const { createRoadWorld } = await import('./RoadWorld');
    const w = createRoadWorld({ shot: true });
    const registry = { add: () => undefined } as unknown as Parameters<typeof w.build>[0]['registry'];
    await w.build({ registry, story: storyFrom(data.solMark, Date.parse(data.at)), data, tier: 'high', mode: 'desktop', seed: 1 });
    return w;
  }

  it('on exampleData the counter keeps the example\'s …901 through build and setData, whatever the live slot', async () => {
    // the intro's `exampleData(d)`: the example's mark and clock, the LIVE slot
    const data: IntroData = { ...INTRO_SHOT, slot: 477_548_527, source: 'live' };
    const w = await built(data);
    const gate = w.parts.gate as Gate;
    expect(gate.counter().digits).toBe('901');
    w.setData!({ ...data, slot: 477_548_558 });
    expect(gate.counter().digits).toBe('901');
    // a live payload (its own mark and read time) prints the live slot
    w.setData!({ ...data, slot: 477_548_600, solMark: 61.2, at: '2026-12-05T00:00:00.000Z' });
    expect(gate.counter().digits).toBe('600');
    w.dispose();
  });

  it('K3: the stamp has ridden the board to its park and dissolved; the counter has stood down', async () => {
    const w = await built(INTRO_SHOT);
    const stamp = w.parts.stamp as Stamp;
    const gate = w.parts.gate as Gate;
    w.setTime(20.25);                                     // K2
    expect(stamp.state()).toMatchObject({ retract: 0, fade: 1, draws: 2 });
    expect(gate.counter().fade).toBe(1);
    w.setTime(21.42);                                     // the board has stood: the stamp is parked
    expect(stamp.state().retract).toBeGreaterThan(0.999);
    expect(stamp.state().fade).toBe(1);
    for (const T of [24.0, 25.2, 26.4, 26.9]) {           // the K3 hold
      w.setTime(T);
      expect(stamp.state()).toMatchObject({ retract: 1, fade: 0, draws: 0 });
      expect(stamp.state().dieBottomY).toBeCloseTo(8.9, 9);
      expect(gate.counter().fade).toBe(0);
      expect(w.debug.visible.stamp).toBe(false);
    }
    // scrubbed back to K2 it is all there again (pure in T)
    w.setTime(20.25);
    expect(stamp.state()).toMatchObject({ retract: 0, fade: 1, draws: 2 });
    w.dispose();
  });
});
