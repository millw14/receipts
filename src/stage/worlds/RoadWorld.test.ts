/**
 * src/stage/worlds/RoadWorld.test.ts — the glue RoadWorld owns, measured in node. Owner `road`.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KEYS } from '@/stage/camera/keys';
import { AUDITOR, AUDITOR_REST } from '@/stage/figure';
import { createMats } from '@/stage/materials/InkPaperMaterial';
import { printFrontAt } from '@/stage/kit/tape';
import { CUT_CLOSE_P, CUT_OPEN_P, CUT_SETKEY_P, createLadder } from '@/stage/timeline/ladder';
import { roadRows } from '@/stage/kit/oldRoads';
import { ANCHOR_ALIASES } from '@/stage/types';
import {
  AUDITOR_K2_IN, AUDITOR_K2_OUT, AUDITOR_K2_SHIFT, AUDITOR_PHONE_LIT, BOARD_DRAW_T, BOARD_FADE_T, FADE, FLAT_FADE_T, GATE_DRAW_T, IMPRINT_T,
  FOLD_T, SLOT_STAMP_OFF, SPENT_T, auditorK2At, auditorRestAt, buildAuditorPhone, counterSlot, drawnFlat, flatFade, foldAt, gateDrawT, groundFade, kitAImprintAt,
  raises,
} from './RoadWorld';
import { GATE_RISE } from '@/stage/timeline/chapters';
import { BEAM_Y, IMPRINT_FADE, IMPRINT_REVEAL, REST_Y, RETRACT_RISE, imprintAt } from '@/stage/kit/stamp';
import { COUNTER_DROP, counterDigits } from '@/stage/kit/gate';
import { INTRO_SHOT, type IntroData } from '@/stage/types';
import { storyFrom } from '@/stage/story';
import { exampleStory, isExampleData } from '@/stage/kit/example';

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
  it('fades the flat gate in over T 13.3 → 13.6 and the board over 20.88 → 21.0, ending as each rise starts', () => {
    expect(FLAT_FADE_T).toBe(0.3);
    expect(BOARD_FADE_T).toBe(0.12);
    const at = (T: number) => flatFade(T);
    expect(at(13.3).gate).toBe(0);
    expect(at(13.45).gate).toBeCloseTo(0.5, 9);
    expect(at(13.6).gate).toBeCloseTo(1, 9);
    expect(at(20.7).board).toBe(0);
    expect(at(20.85).board).toBe(0);
    expect(at(20.88).board).toBe(0);
    expect(at(20.94).board).toBeCloseTo(0.5, 9);
    expect(at(21.0).board).toBeCloseTo(1, 9);
    // ERRATA 05:15: at most one 0.02 V VIEW frame at 1440 (T = 3V) holds the board part-drawn
    const partial = Array.from({ length: 31 }, (_, i) => 6.8 + i * 0.01).filter((V) => Math.abs(V * 50 - Math.round(V * 50)) < 1e-9)
      .filter((V) => { const k = at(3 * V).board; return k > 0 && k < 1; });
    expect(partial.map((V) => V.toFixed(2))).toEqual(['6.98']);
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

  type Gate = { counter(): { digits: string; example: boolean; fade: number; drop: number; plateTopY: number; drawn: boolean } };
  type Stamp = { state(): { retract: number; stow: number; fade: number; dieBottomY: number; lowestY: number; draws: number } };
  type Figure = { bones: { root: THREE.Object3D } };
  async function built(data: IntroData) {
    const { createRoadWorld } = await import('./RoadWorld');
    const w = createRoadWorld({ shot: true });
    const registry = { add: () => undefined } as unknown as Parameters<typeof w.build>[0]['registry'];
    // as the intro boots it (REPIN X6): the example's data builds on the example's real candles
    const story = isExampleData(data) ? exampleStory() : storyFrom(data.solMark, Date.parse(data.at));
    await w.build({ registry, story, data, tier: 'high', mode: 'desktop', seed: 1 });
    return w;
  }

  it('on exampleData the counter keeps the example\'s …901 through build and setData, whatever the live slot', async () => {
    // the intro's `exampleData(d)`: the example's mark and clock, the LIVE slot
    const data: IntroData = { ...INTRO_SHOT, slot: 477_548_527, source: 'live' };
    const w = await built(data);
    const gate = w.parts.gate as Gate;
    expect(gate.counter().digits).toBe('901');
    // ERRATA 2026-12-06 01:55 / 20:45: the example's slot on the plate carries the EXAMPLE label.
    expect(gate.counter().example).toBe(true);
    w.setData!({ ...data, slot: 477_548_558 });
    expect(gate.counter().digits).toBe('901');
    expect(gate.counter().example).toBe(true);
    // a live payload (its own mark and read time) prints the live slot, with no EXAMPLE label
    w.setData!({ ...data, slot: 477_548_600, solMark: 61.2, at: '2026-12-05T00:00:00.000Z' });
    expect(gate.counter().digits).toBe('600');
    expect(gate.counter().example).toBe(false);
    w.dispose();
  });

  it('K3 (ERRATA 05:15, 3a ghosts): the stamp has ridden the board up and swung behind the beam, the counter has dropped under the road — opaque throughout', async () => {
    const w = await built(INTRO_SHOT);
    const stamp = w.parts.stamp as Stamp;
    const gate = w.parts.gate as Gate;
    w.setTime(20.25);                                     // K2
    expect(stamp.state()).toMatchObject({ retract: 0, stow: 0, fade: 1, draws: 2 });
    expect(gate.counter()).toMatchObject({ fade: 1, drop: 0, drawn: true });
    w.setTime(21.42);                                     // the board has stood: the stamp is parked, the counter is down
    expect(stamp.state().retract).toBeGreaterThan(0.999);
    expect(stamp.state().stow).toBeGreaterThan(0);
    expect(stamp.state().fade).toBe(1);
    expect(gate.counter().drop).toBeGreaterThan(0.98);     // raise 0.992 → r² 0.985: the plate's top is at the road
    expect(gate.counter().plateTopY).toBeLessThan(0.01);
    // every sample through 3a: never a partial opacity on either
    for (let T = 20.6; T <= 24.0; T += 0.02) {
      w.setTime(T);
      expect(stamp.state().fade).toBe(1);
      expect(gate.counter().fade).toBe(1);
    }
    for (const T of [24.0, 25.2, 26.4, 26.9]) {           // the K3 hold
      w.setTime(T);
      expect(stamp.state()).toMatchObject({ retract: 1, stow: 1, fade: 1 });
      expect(stamp.state().dieBottomY).toBeCloseTo(REST_Y + RETRACT_RISE, 9);
      expect(stamp.state().lowestY).toBeGreaterThan(BEAM_Y - 0.7);
      expect(gate.counter()).toMatchObject({ fade: 1, drop: 1, drawn: false });
      expect(gate.counter().plateTopY).toBeCloseTo(-0.12, 9);
      // stowed behind the beam it is out of frame (measured 0 px, every aspect), so not drawn
      expect(w.debug.visible.stamp).toBe(false);
    }
    // mid-swing it is drawn, whole (the motion is how it leaves)
    w.setTime(21.7);
    expect(w.debug.visible.stamp).toBe(true);
    expect(stamp.state()).toMatchObject({ fade: 1, draws: 2 });
    // scrubbed back to K2 it is all there again (pure in T)
    w.setTime(20.25);
    expect(stamp.state()).toMatchObject({ retract: 0, stow: 0, fade: 1, draws: 2 });
    expect(gate.counter()).toMatchObject({ drop: 0, drawn: true });
    expect(w.debug.visible.stamp).toBe(true);
    expect(COUNTER_DROP).toBeGreaterThan(7.4);
    w.dispose();
  });

  it('the Auditor stands at K2\'s mark only on desktop, and on his own mark again for the K3 hold', async () => {
    const w = await built(INTRO_SHOT);
    const root = (w.parts.auditor as unknown as Figure).bones.root;
    const x0 = AUDITOR_REST.rootPos[0];
    for (const [T, want] of [[0, x0], [6.0, x0], [12.0, x0 + AUDITOR_K2_SHIFT[0]], [19.2, x0 + AUDITOR_K2_SHIFT[0]], [21.0, x0 + AUDITOR_K2_SHIFT[0]],
      [23.4, x0], [25.5, x0], [40, x0], [12.0, x0 + AUDITOR_K2_SHIFT[0]], [0, x0]] as const) {
      w.setTime(T);
      expect(root.position.x, `T ${T}`).toBeCloseTo(want, 6);
      expect(root.position.z, `T ${T}`).toBeCloseTo(AUDITOR_REST.rootPos[2], 6);
    }
    w.dispose();
  });
});

describe('the Auditor\'s K2 mark (ERRATA 2026-12-05 05:15, "K2 Auditor")', () => {
  it('moves him 0.9 m toward the tape for K2, switched in while he is out of frame and back with his pivot', () => {
    expect(AUDITOR_K2_SHIFT).toEqual([-0.9, 0]);
    expect(AUDITOR_K2_IN).toEqual([8.0, 12.0]);
    expect(AUDITOR_K2_OUT).toEqual([21.0, 23.4]);
    for (const T of [0, 4.5, 7.99, 23.4, 24.0, 25.5, 30, 46]) expect(auditorK2At(T, 'desktop'), `T ${T}`).toBe(0);
    for (const T of [12.0, 16.2, 17.7, 19.2, 20.25, 21.0]) expect(auditorK2At(T, 'desktop'), `T ${T}`).toBe(1);
    expect(auditorK2At(10.0, 'desktop')).toBeCloseTo(0.5, 12);
    expect(auditorK2At(22.2, 'desktop')).toBeCloseTo(0.5, 12);
    // mobile keeps his §2.2 mark everywhere
    for (let T = 0; T < 47; T += 0.25) expect(auditorK2At(T, 'mobile')).toBe(0);
    expect(auditorK2At(Number.NaN, 'desktop')).toBe(0);
    // the return is a step, not a cut: no change over 0.03 between samples 0.05 T (1/60 V) apart
    for (let T = 7.5; T < 24; T += 0.01) expect(Math.abs(auditorK2At(T + 0.05, 'desktop') - auditorK2At(T, 'desktop'))).toBeLessThan(0.04);
  });

  it('auditorRestAt moves only the rest root, by k of the shift; k 0 is AUDITOR_REST itself', () => {
    expect(auditorRestAt(0)).toBe(AUDITOR_REST);
    expect(auditorRestAt(Number.NaN)).toBe(AUDITOR_REST);
    const r = auditorRestAt(0.5);
    expect(r.rootPos[0]).toBeCloseTo(AUDITOR_REST.rootPos[0] - 0.45, 12);
    expect(r.rootPos[1]).toBe(AUDITOR_REST.rootPos[1]);
    expect(r.rootPos[2]).toBe(AUDITOR_REST.rootPos[2]);
    expect(r.rootYaw).toBe(AUDITOR_REST.rootYaw);
    // positive control: the shifted mark is off the right leg's sight-line by the measured 0.9 m
    expect(auditorRestAt(1).rootPos[0]).toBeCloseTo(3.9, 12);
  });
});

describe('RoadWorld — no STOPPED OUT stamp in K4 or its slot (ERRATA 2026-12-05 22:45, scene9)', () => {
  /**
   * SLOT_STAMP_OFF lifts the two STOPPED OUT stamps for all of K4: it starts inside 4c's shut
   * window after the K4 setKey and ends inside 5c's after the K5 setKey, on every ladder (the cut
   * T windows are the same on desktop and mobile), so neither stamp leaves or returns on screen.
   */
  it('lifts exactly the STOPPED OUT roads, from 4c\'s shut window to 5c\'s', () => {
    const stopped = roadRows().filter((r) => r.label === 'STOPPED OUT').map((r) => r.i);
    expect([...SLOT_STAMP_OFF.roads]).toEqual(stopped);
    for (const mode of ['desktop', 'mobile'] as const) {
      const ladder = createLadder(mode);
      const win = (id: string) => {
        const ch = ladder.chapters.find((c) => c.id === id)!;
        const len = ch.t1 - ch.t0;
        return { shut: ch.t0 + CUT_CLOSE_P * len, key: ch.t0 + CUT_SETKEY_P * len, open: ch.t0 + CUT_OPEN_P * len };
      };
      const c4 = win('4c');
      const c5 = win('5c');
      expect(SLOT_STAMP_OFF.t[0]).toBeGreaterThan(c4.key);
      expect(SLOT_STAMP_OFF.t[0]).toBeLessThan(c4.open);
      expect(SLOT_STAMP_OFF.t[1]).toBeGreaterThan(c5.key);
      expect(SLOT_STAMP_OFF.t[1]).toBeLessThan(c5.open);
      // Positive control: the 5c close itself is inside the span, and the K6 aerial is not.
      expect(c5.shut).toBeGreaterThan(SLOT_STAMP_OFF.t[0]);
      expect(c5.shut).toBeLessThan(SLOT_STAMP_OFF.t[1]);
    }
    expect(43.2).toBeGreaterThan(SLOT_STAMP_OFF.t[1]);
  });
});

describe('RoadWorld — the mobile 4c fold waits for the shut slot (scene9)', () => {
  /**
   * FOLD_T: on the mobile ladder the gate and board stand through the open 4c slot and fold only
   * once it has shut (T 27.54, cut 4c's close p 0.45 of 27.0 – 28.2), flat by 27.6, before the
   * reopen (p 0.55, T 27.66). Desktop keeps the clock's 27.0 – 27.6. Fold mobile from 27.0 again
   * and the first block fails.
   */
  it('mobile stands to 27.54, folds by 27.6; desktop folds 27.0 – 27.6', () => {
    const shut = 27.0 + CUT_CLOSE_P * 1.2;
    const reopen = 27.0 + CUT_OPEN_P * 1.2;
    expect(FOLD_T.mobile[0]).toBeCloseTo(shut, 9);
    expect(FOLD_T.mobile[1]).toBeLessThan(reopen);
    for (const T of [27.0, 27.2, 27.4, 27.5, 27.539]) {
      expect(raises(T, 'mobile').gate).toBe(1);
      expect(raises(T, 'mobile').board).toBe(1);
    }
    expect(raises(27.57, 'mobile').gate).toBeCloseTo(0.5, 6);
    expect(raises(27.6, 'mobile')).toEqual({ gate: 0, board: 0, cleared: true });
    expect(raises(9.2 * 3, 'mobile').gate).toBe(0);
    // desktop: unchanged, and a positive control that the mobile hold is real
    expect(FOLD_T.desktop).toEqual([27.0, 27.6]);
    expect(raises(27.3).gate).toBeCloseTo(0.5, 6);
    expect(raises(27.3, 'desktop')).toEqual(raises(27.3));
    expect(raises(27.3, 'mobile').gate).toBeGreaterThan(raises(27.3).gate);
    expect(foldAt(27.0)).toBe(1);
    expect(foldAt(27.6)).toBe(0);
  });
});

describe('RoadWorld — ERRATA 2026-12-05 05:15 (1): the mobile gate rises after 2a\'s eye has passed it (cam7 request)', () => {
  /**
   * chapters.ts drives the mobile gate over GATE_RISE.mobile (T 16.2 – 17.7). `raises` (which the
   * stamp's and the imprint's visibility read), `drawnFlat` and `flatFade` follow the same table,
   * so no stamp hangs over a flat gate on the mobile ladder (it is in the hole from T ~15.5 at 390).
   * Desktop is unchanged. Read the mobile gate off 13.6 – 15.4 again and these fail.
   */
  it('mobile raises / drawnFlat / flatFade follow GATE_RISE.mobile; desktop is unchanged', () => {
    const [m0, m1] = GATE_RISE.mobile;
    expect(raises(15.4, 'mobile').gate).toBe(0);
    expect(raises(m0, 'mobile').gate).toBe(0);
    expect(raises(m0 + 0.01, 'mobile').gate).toBeGreaterThan(0);
    expect(raises((m0 + m1) / 2, 'mobile').gate).toBeCloseTo(0.5, 6);
    expect(raises(m1, 'mobile').gate).toBe(1);
    expect(raises(21.6, 'mobile').board).toBeCloseTo(0.5, 6);
    expect(gateDrawT('mobile')).toBeCloseTo(m0 - 0.3, 9);
    expect(drawnFlat(gateDrawT('mobile') - 0.01, 'mobile').gate).toBe(false);
    expect(drawnFlat(gateDrawT('mobile'), 'mobile').gate).toBe(true);
    expect(flatFade(m0, 'mobile').gate).toBe(1);
    expect(flatFade(m0 - FLAT_FADE_T / 2, 'mobile').gate).toBeCloseTo(0.5, 6);
    // desktop: the same numbers as before
    expect(gateDrawT()).toBe(GATE_DRAW_T);
    expect(raises(13.6).gate).toBe(0);
    expect(raises(14.5).gate).toBeCloseTo(0.5, 6);
    expect(raises(14.5, 'desktop')).toEqual(raises(14.5));
    expect(drawnFlat(13.3, 'desktop')).toEqual(drawnFlat(13.3));
    expect(flatFade(13.45, 'desktop')).toEqual(flatFade(13.45));
  });
});
