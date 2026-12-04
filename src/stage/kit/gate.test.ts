/**
 * src/stage/kit/gate.test.ts — the slot counter prints in paper dots. Owner `kitB`.
 *
 * ERRATA 2026-12-04 22:20, "Slot counter at K2/K3": the counter "prints its digits in paper dots
 * (live slot, or the fallback when the stage runs on exampleData, never paired with PHOENIX per
 * 18:15), or is dropped; never a blank violet box". Two defects made the box blank: the digits
 * were `printInk` on a face the shade law turns world violet at K2, and the flip landed only at
 * k 1 while `cam`'s T 24.6 re-flip is primed to k 0 by the timeline's rewind, so the window was
 * empty before T 24.6 (measured on the running world: `counter().k` 0 at V 6.4 and 6.6).
 *
 * `vitest.config.ts` is `environment: "node"`: the gate's canvas is a recording fake.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMats } from '../materials/InkPaperMaterial';
import { INKPAPER_FRAG } from '../materials/inkpaper.glsl';
import { INTRO_SHOT } from '../types';
import { PRINT_INK } from '../textures/canvasText';
import {
  COUNTER_DOT_HEX, COUNTER_DOT_NEEDLE, DOT_DIGITS, counterDigits, counterFadeAt, counterSlideRows, createGate, patchCounterDots,
} from './gate';

const arcs: Array<{ x: number; y: number }> = [];
const canvases: Array<{ width: number; height: number }> = [];
function fakeDocument() {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'arc') return (x: number, y: number) => { arcs.push({ x, y }); };
      if (k === 'measureText') return (s: string) => ({ width: 10 * String(s).length, actualBoundingBoxAscent: 7 });
      return () => undefined;
    },
    set(t, k, v) { t[k as string] = v; return true; },
  });
  return {
    createElement: () => { const c = { width: 0, height: 0, getContext: () => ctx, style: {} }; canvases.push(c); return c; },
    documentElement: {},
  };
}
const g = globalThis as Record<string, unknown>;
let keepDoc: unknown;
let keepGCS: unknown;
beforeAll(() => {
  keepDoc = g.document;
  keepGCS = g.getComputedStyle;
  g.document = fakeDocument();
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
});
afterAll(() => {
  g.document = keepDoc;
  g.getComputedStyle = keepGCS;
});

const dotsIn = (s: string): number => [...s].reduce((n, ch) => n + (DOT_DIGITS[ch] ?? []).join('').split('#').length - 1, 0);

describe('the counter digits (ERRATA 2026-12-04 22:20)', () => {
  it('prints the slot\'s last three digits; the example call prints its own …901; absent is dashes', () => {
    expect(counterDigits(INTRO_SHOT.slot)).toBe('901');
    expect(counterDigits(7)).toBe('007');
    expect(counterDigits(312_447_000)).toBe('000');
    // §5.8: an absent slot is dashes, never a silently wrong 000
    expect(counterDigits(0)).toBe('---');
    expect(counterDigits(Number.NaN)).toBe('---');
    for (const ch of '0123456789-') {
      expect(DOT_DIGITS[ch]).toHaveLength(7);
      for (const row of DOT_DIGITS[ch]) expect(row).toMatch(/^[.#]{5}$/);
    }
  });

  it('the flip rests at BOTH ends: k 0 and k 1 are the digits in place', () => {
    expect(counterSlideRows(0)).toBe(0);
    expect(counterSlideRows(1)).toBe(0);
    expect(counterSlideRows(0.49)).toBe(9);     // out of the bottom
    expect(counterSlideRows(0.5)).toBe(-9);     // the next ones above the window
    expect(counterSlideRows(0.25)).toBe(5);
    expect(counterSlideRows(0.75)).toBe(-5);
  });

  it('the dots composite after the shade law, in paper', () => {
    expect(INKPAPER_FRAG.split(COUNTER_DOT_NEEDLE).length - 1).toBe(1);
    const out = patchCounterDots(INKPAPER_FRAG);
    expect(out).not.toBeNull();
    expect(out!.split('color = mix(color, uCounterDot, inkCov);').length - 1).toBe(1);
    expect(out!.indexOf('uniform vec3 uCounterDot;')).toBeLessThan(out!.indexOf('void main() {'));
    // Positive control: a fragment without the needle is refused, not half-patched.
    expect(patchCounterDots('void main() { gl_FragColor = vec4(1.0); }')).toBeNull();
  });
});

describe('createGate: the counter is never a blank box', () => {
  it('holds the slot across cam\'s setCounter(0, k) re-flip, and draws every dot at k 0 and k 1', () => {
    const gate = createGate(createMats());
    gate.setSlot(INTRO_SHOT.slot);
    expect(gate.counter().digits).toBe('901');
    const want = dotsIn('901');
    expect(want).toBeGreaterThan(30);
    // chapters.ts primes its T 24.6 ramp to k 0: the digits stay, every dot in the window
    arcs.length = 0;
    gate.setCounter(0, 0);
    expect(gate.counter().digits).toBe('901');
    expect(arcs).toHaveLength(want);
    // mid-flip: out of the window, and nothing is drawn outside it
    arcs.length = 0;
    gate.setCounter(0, 0.49);
    expect(arcs).toHaveLength(0);
    arcs.length = 0;
    gate.setCounter(0, 1);
    expect(arcs).toHaveLength(want);
    // Positive control: a real slot through setCounter changes the digits.
    gate.setCounter(123_456_789, 1);
    expect(gate.counter().digits).toBe('789');
    gate.dispose();
  });

  it('the material samples the gate\'s OWN canvas texture, so a redraw reaches the GPU', () => {
    const gate = createGate(createMats());
    let solid: THREE.Mesh | null = null;
    gate.root.traverse((o) => { if (o.name === 'gate.solid') solid = o as THREE.Mesh; });
    expect(solid).not.toBeNull();
    const mat = (solid as unknown as THREE.Mesh).material as THREE.ShaderMaterial;
    const tex = mat.uniforms.uDecalMap.value as THREE.Texture;
    expect(tex.name).toBe('gate.counter');
    const v0 = tex.version;
    gate.setSlot(5);
    expect(tex.version).toBeGreaterThan(v0);
    // the dot colour is the tape's paper, in linear
    const c = mat.uniforms.uCounterDot.value as THREE.Color;
    expect(c.getHexString()).toBe(new THREE.Color(COUNTER_DOT_HEX).getHexString());
    expect(mat.customProgramCacheKey()).toBe('rcpt-gate-counter-dots');
    // still two draws standing (kitB4, ERRATA 04:37: gate ≤ 2)
    gate.setRaise(1);
    expect(gate.state().draws).toBe(2);
    gate.dispose();
  });
});

describe('the counter stands down while the board rises (kitB6 polish, K3 \'9SOL-PERP\')', () => {
  it('is printed through K2, gone by the board\'s standing, smooth between', () => {
    expect(counterFadeAt(19.2)).toBe(1);                 // K2, V 6.4
    expect(counterFadeAt(21.0)).toBe(1);
    expect(counterFadeAt(21.6)).toBeCloseTo(0.5, 12);
    expect(counterFadeAt(22.2)).toBe(0);
    for (const T of [24.0, 25.5, 26.9]) expect(counterFadeAt(T)).toBe(0);   // the K3 hold, V 8.5 = T 25.5
    for (let T = 20.9; T < 22.3; T += 0.01) expect(Math.abs(counterFadeAt(T + 0.05) - counterFadeAt(T))).toBeLessThan(0.1);
  });

  it('at 0 the window is the plate\'s paper and no dot is drawn — a blank plaque, never a violet box', () => {
    const gate = createGate(createMats());
    gate.setSlot(INTRO_SHOT.slot);
    let solid: THREE.Mesh | null = null;
    gate.root.traverse((o) => { if (o.name === 'gate.solid') solid = o as THREE.Mesh; });
    const geo = (solid as unknown as THREE.Mesh).geometry;
    const C = geo.attributes.color as THREE.BufferAttribute;
    const n = C.count;
    const windowHex = (): string => new THREE.Color(C.getX(n - 1), C.getY(n - 1), C.getZ(n - 1)).getHexString();
    // the window is the merge's last part, printed in printInk
    expect(windowHex()).toBe(new THREE.Color(PRINT_INK).getHexString());
    // its neighbour, the plate, is the card paper the window turns to
    const plateHex = new THREE.Color(C.getX(n - 7), C.getY(n - 7), C.getZ(n - 7)).getHexString();
    expect(plateHex).not.toBe(windowHex());
    arcs.length = 0;
    gate.setCounterFade(0);
    expect(arcs).toHaveLength(0);
    expect(windowHex()).toBe(plateHex);
    for (let i = n - 6; i < n; i += 1) expect(new THREE.Color(C.getX(i), C.getY(i), C.getZ(i)).getHexString()).toBe(plateHex);
    expect(gate.counter().fade).toBe(0);
    // cam's T 24.6 re-flip lands on a blank plaque: still nothing drawn
    arcs.length = 0;
    gate.setCounter(0, 0.7);
    gate.setCounter(0, 1);
    expect(arcs).toHaveLength(0);
    // Positive control: back at 1 every dot prints and the window is printInk again.
    arcs.length = 0;
    gate.setCounterFade(1);
    expect(arcs).toHaveLength(dotsIn('901'));
    expect(windowHex()).toBe(new THREE.Color(PRINT_INK).getHexString());
    gate.dispose();
  });
});
