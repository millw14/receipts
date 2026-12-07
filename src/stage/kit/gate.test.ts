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
  COUNTER_DOT_HEX, COUNTER_DOT_NEEDLE, COUNTER_DROP, COUNTER_DROP_T, COUNTER_H, COUNTER_W, COUNTER_Y, DOT_DIGITS, LEG_EDGE_PARK_Y, LEG_H, LEG_W, LEG_X,
  legEdgeSpans,
  LINE_GROUP, LINE_GROUP_ATTRIBUTE, counterDigits, counterDropFromBoard, counterFadeAt, counterSlideRows, createGate, inPlateBox, inPlateDepth, paperLineMaterial, patchCounterDots, patchPlateDepth,
  patchPlateDissolve, EXAMPLE_LABEL, EXAMPLE_ROWS, COUNTER_WINDOW_W, COUNTER_WINDOW_H, COUNTER_PX_PER_M,
} from './gate';

const arcs: Array<{ x: number; y: number }> = [];
const texts: Array<{ s: string; x: number; y: number; op: string }> = [];
const fills: Array<{ x: number; y: number; w: number; h: number; op: string }> = [];
const canvases: Array<{ width: number; height: number }> = [];
function fakeDocument() {
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === 'arc') return (x: number, y: number) => { arcs.push({ x, y }); };
      if (k === 'fillText') return (s: string, x: number, y: number) => { texts.push({ s, x, y, op: String(t.globalCompositeOperation ?? 'source-over') }); };
      if (k === 'fillRect') return (x: number, y: number, w: number, h: number) => { fills.push({ x, y, w, h, op: String(t.globalCompositeOperation ?? 'source-over') }); };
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
    expect(mat.customProgramCacheKey()).toBe('rcpt-gate-counter-dots+plate');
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

  it('the plate test: the plate and window are in it, the leg under and around them is not', () => {
    const PZ: [number, number, number] = [0, 0, 1];
    const NZ: [number, number, number] = [0, 0, -1];
    const PX: [number, number, number] = [1, 0, 0];
    const PY: [number, number, number] = [0, 1, 0];
    // the window's centre, the plate's front corner, its top, its end, its overhanging back face
    expect(inPlateBox(-LEG_X, COUNTER_Y, LEG_W / 2 + 0.084, PZ)).toBe(true);
    expect(inPlateBox(-LEG_X - COUNTER_W / 2, COUNTER_Y + COUNTER_H / 2, LEG_W / 2 + 0.08, PZ)).toBe(true);
    expect(inPlateBox(-LEG_X, COUNTER_Y + COUNTER_H / 2, LEG_W / 2 + 0.001, PY)).toBe(true);
    expect(inPlateBox(-LEG_X + COUNTER_W / 2, COUNTER_Y, LEG_W / 2 + 0.04, PX)).toBe(true);
    expect(inPlateBox(-LEG_X + 1.0, COUNTER_Y, LEG_W / 2, NZ)).toBe(true);
    // MSAA extrapolates an edge pixel's position past its face (the 1 px ticks at 1440 V 7.4):
    // a centimetre or ten past the plate's corner is still the plate
    expect(inPlateBox(-LEG_X + COUNTER_W / 2 + 0.08, COUNTER_Y - COUNTER_H / 2 - 0.08, LEG_W / 2 + 0.08, PZ)).toBe(true);
    expect(inPlateBox(-LEG_X + COUNTER_W / 2, COUNTER_Y, LEG_W / 2 - 0.06, PX)).toBe(true);
    // the leg's own front face behind the plate, its sides, its back, the leg above and below the plate
    expect(inPlateBox(-LEG_X, COUNTER_Y, LEG_W / 2, PZ)).toBe(false);
    expect(inPlateBox(-LEG_X + LEG_W / 2, COUNTER_Y, 0, PX)).toBe(false);
    expect(inPlateBox(-LEG_X, COUNTER_Y, -LEG_W / 2, NZ)).toBe(false);
    expect(inPlateBox(-LEG_X, COUNTER_Y + COUNTER_H, LEG_W / 2, PZ)).toBe(false);
    expect(inPlateBox(-LEG_X, COUNTER_Y - COUNTER_H, LEG_W / 2, PZ)).toBe(false);
    // the right leg's counterpart is never in it
    expect(inPlateBox(LEG_X, COUNTER_Y, LEG_W / 2 + 0.05, PZ)).toBe(false);
    // Every vertex of the plate and window (the merge's last 36 + 6) is in it; no leg, beam or tab
    // vertex is — by the colour pass's test and by the shadow pass's.
    const gate = createGate(createMats());
    const solid = gate.root.getObjectByName('gate.solid') as THREE.Mesh;
    const P = solid.geometry.attributes.position;
    const N = solid.geometry.attributes.normal;
    const PLATE_VERTS = 36 + 6;
    let inside = 0;
    for (let i = 0; i < P.count; i += 1) {
      const isPlate = i >= P.count - PLATE_VERTS;
      expect(inPlateBox(P.getX(i), P.getY(i), P.getZ(i), [N.getX(i), N.getY(i), N.getZ(i)]), `vertex ${i}`).toBe(isPlate);
      expect(inPlateDepth(P.getX(i), P.getY(i), P.getZ(i)), `vertex ${i}`).toBe(isPlate);
      if (isPlate) inside += 1;
    }
    expect(inside).toBe(PLATE_VERTS);
    gate.dispose();
  });

  it('the dissolve is patched into the colour pass and the shadow pass', () => {
    const frag = patchPlateDissolve(patchCounterDots(INKPAPER_FRAG)!);
    expect(frag).not.toBeNull();
    expect(frag!.split('kbInPlate(vObject, vNObject) && bayer4(gl_FragCoord.xy) > uPlateFade) discard;').length - 1).toBe(1);
    expect(frag!.indexOf('uniform float uPlateFade;')).toBeLessThan(frag!.indexOf('void main() {'));
    // Positive control: a fragment without InkPaper's object-space varying is refused.
    expect(patchPlateDissolve('void main() { gl_FragColor = vec4(1.0); }')).toBeNull();
    const depth = { vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
    expect(patchPlateDepth(depth)).toBe(true);
    expect(depth.vertexShader).toContain('vKbObject = transformed;');
    expect(depth.fragmentShader).toContain('kbInPlate(vKbObject) && kbPlateBayer4(gl_FragCoord.xy) > uPlateFade) discard;');
    expect(patchPlateDepth({ vertexShader: 'void main() {}', fragmentShader: 'void main() {}' })).toBe(false);
    // and the solid gate draws its shadow with that material
    const gate = createGate(createMats());
    const solid = gate.root.getObjectByName('gate.solid') as THREE.Mesh;
    expect(solid.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
    gate.dispose();
  });

  it('dissolves the WHOLE counter on one threshold; the window keeps its ink and every dot (never a blank box)', () => {
    const gate = createGate(createMats());
    gate.setSlot(INTRO_SHOT.slot);
    gate.setRaise(1);
    const solid = gate.root.getObjectByName('gate.solid') as THREE.Mesh;
    const mat = solid.material as THREE.ShaderMaterial;
    const lines = gate.root.getObjectByName('gate.outline.solid') as THREE.Mesh;
    const lmat = lines.material as THREE.ShaderMaterial;
    const C = solid.geometry.attributes.color as THREE.BufferAttribute;
    const n = C.count;
    const hex = (i: number): string => new THREE.Color(C.getX(i), C.getY(i), C.getZ(i)).getHexString();
    const ink = new THREE.Color(PRINT_INK).getHexString();
    for (const k of [1, 0.5, 0.15, 0]) {
      arcs.length = 0;
      gate.setCounterFade(k);
      // the plate, the shadow pass (same uniform object) and the plate's lines share one threshold
      expect(mat.uniforms.uPlateFade.value).toBe(k);
      expect(lmat.uniforms.uGroupFade.value).toBe(k);
      // the window stays printInk and the digits are not redrawn fainter: no blank window at any k
      for (let i = n - 6; i < n; i += 1) expect(hex(i)).toBe(ink);
      expect(gate.counter().fade).toBe(k);
      expect(gate.counter().drawn).toBe(k > 0);
    }
    // the dots are drawn at full strength whenever the canvas is drawn (fade has no say)
    gate.setCounter(0, 0.7);
    arcs.length = 0;
    gate.setCounter(0, 1);
    expect(arcs).toHaveLength(dotsIn('901'));
    // the shared program is untouched: other props' lines keep group fade 1
    expect(paperLineMaterial().uniforms.uGroupFade.value).toBe(1);
    expect(lmat).not.toBe(paperLineMaterial());
    expect(lmat.fragmentShader).toBe(paperLineMaterial().fragmentShader);
    // still two draws standing (kitB4, ERRATA 04:37: gate ≤ 2)
    expect(gate.state().draws).toBe(2);
    // Positive control: back at 1 nothing is dropped.
    gate.setCounterFade(1);
    expect(mat.uniforms.uPlateFade.value).toBe(1);
    gate.dispose();
  });

  it('the plate\'s 12 cut edges dissolve out; the leg score it covered dissolves in', () => {
    const gate = createGate(createMats());
    const lines = gate.root.getObjectByName('gate.outline.solid') as THREE.Mesh;
    const G = lines.geometry.getAttribute(LINE_GROUP_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const S = lines.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
    const E = lines.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
    expect(G.count).toBe(S.count);
    let out = 0;
    let inn = 0;
    let inEdge = 0;
    for (let i = 0; i < G.count; i += 1) {
      const g = G.getX(i);
      const mid = [(S.getX(i) + E.getX(i)) / 2, (S.getY(i) + E.getY(i)) / 2, (S.getZ(i) + E.getZ(i)) / 2];
      if (g === LINE_GROUP.out) {
        out += 1;
        // both ends on the plate's corners (a back edge's middle runs along the leg's face)
        expect(inPlateDepth(S.getX(i), S.getY(i), S.getZ(i))).toBe(true);
        expect(inPlateDepth(E.getX(i), E.getY(i), E.getZ(i))).toBe(true);
      } else if (g === LINE_GROUP.in) {
        // on the left leg's front face, across the plate's height: a score dash down its middle,
        // or the stretch of one of its two front edges the plate covers (sceneF r18)
        const edge = Math.abs(Math.abs(mid[0] + LEG_X) - LEG_W / 2) < 1e-6;
        if (edge) inEdge += 1; else inn += 1;
        if (!edge) expect(mid[0]).toBeCloseTo(-LEG_X, 6);
        expect(mid[2]).toBeCloseTo(LEG_W / 2, 6);
        expect(Math.abs(mid[1] - COUNTER_Y)).toBeLessThan(COUNTER_H / 2 + 0.4);
      } else {
        expect(g).toBe(LINE_GROUP.none);
      }
    }
    expect(out).toBe(12);
    // 1.4 m of plate + 2 × 0.12 m clearance at a 0.34 m period: at least 4 dashes come in
    expect(inn).toBeGreaterThanOrEqual(4);
    expect(inEdge).toBe(2);
    // the line shader carries the groups (vertex attribute, fragment discard)
    const m = paperLineMaterial();
    expect(m.vertexShader).toContain(`attribute float ${LINE_GROUP_ATTRIBUTE};`);
    expect(m.fragmentShader).toContain('float kbKeep = vKbGroup < 1.5 ? uGroupFade : 1.0 - uGroupFade;');
    gate.dispose();
  });
});

describe('the counter leaves by MOTION (ERRATA 2026-12-05 05:15, 3a ghosts: "the 901 counter drops with the board\'s rise")', () => {
  it('rides the board\'s raise down: 0 before the rise, all the way under the road once the board stands', () => {
    expect(COUNTER_DROP_T).toEqual([21.0, 22.2]);
    // the whole plate goes under the road (plate top + clearance)
    expect(COUNTER_Y + COUNTER_H / 2 - COUNTER_DROP).toBeLessThan(0);
    expect(counterDropFromBoard(19.2, 0)).toBe(0);              // K2, V 6.4
    expect(counterDropFromBoard(20.99, 0.5)).toBe(0);           // a stale raise before the rise moves nothing
    expect(counterDropFromBoard(21.2, 0.5)).toBeCloseTo(0.25, 12);
    expect(counterDropFromBoard(21.42, 1)).toBe(1);
    expect(counterDropFromBoard(21.66, 1.12)).toBe(1);          // the board's 12 % overshoot holds it under
    for (const T of [22.2, 24.0, 25.5, 26.9, 27.3]) expect(counterDropFromBoard(T, 0.3)).toBe(1);   // K3 hold, fold
    expect(counterDropFromBoard(21.2, Number.NaN)).toBe(0);
    for (let r = 0; r < 1; r += 0.05) expect(counterDropFromBoard(21.5, r + 0.05)).toBeGreaterThan(counterDropFromBoard(21.5, r));
  });

  it('setCounterDrop slides the plate, its window and its 12 edges down the leg; opaque; uncovers the leg score', () => {
    const gate = createGate(createMats());
    gate.setSlot(INTRO_SHOT.slot);
    gate.setRaise(1);
    const solid = gate.root.getObjectByName('gate.solid') as THREE.Mesh;
    const mat = solid.material as THREE.ShaderMaterial;
    const P = solid.geometry.attributes.position as THREE.BufferAttribute;
    const lines = gate.root.getObjectByName('gate.outline.solid') as THREE.Mesh;
    const lmat = lines.material as THREE.ShaderMaterial;
    const G = lines.geometry.getAttribute(LINE_GROUP_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const S = lines.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
    const E = lines.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
    const PLATE_VERTS = 36 + 6;
    const y0 = Array.from({ length: P.count }, (_, i) => P.getY(i));
    const sy0 = Array.from({ length: S.count }, (_, i) => [S.getY(i), E.getY(i)]);
    const g0 = Array.from({ length: G.count }, (_, i) => G.getX(i));
    const outs = g0.flatMap((g, i) => (g === LINE_GROUP.out ? [i] : []));
    const ins = g0.flatMap((g, i) => (g === LINE_GROUP.in ? [i] : []));
    const onEdgeLine = (i: number) => Math.abs(Math.abs(S.getX(i) + LEG_X) - LEG_W / 2) < 1e-6 && Math.abs(S.getX(i) - E.getX(i)) < 1e-6
      && Math.abs(S.getZ(i) - LEG_W / 2) < 1e-6 && Math.abs(E.getZ(i) - LEG_W / 2) < 1e-6;
    const legEdges = Array.from({ length: S.count }, (_, i) => i).filter(onEdgeLine);
    expect(legEdges).toHaveLength(6);
    expect(outs).toHaveLength(12);
    expect(gate.counter()).toMatchObject({ drop: 0, fade: 1, drawn: true });
    for (const k of [0.25, 0.6, 1]) {
      gate.setCounterDrop(k);
      const dy = COUNTER_DROP * k;
      for (let i = 0; i < P.count; i += 1) {
        const want = i >= P.count - PLATE_VERTS ? y0[i] - dy : y0[i];   // legs, beam and tabs stay
        expect(P.getY(i)).toBeCloseTo(want, 5);
      }
      for (let i = 0; i < S.count; i += 1) {
        if (legEdges.includes(i)) continue;   // the split front edges: their own test below
        const plate = outs.includes(i);
        expect(S.getY(i)).toBeCloseTo(plate ? sy0[i][0] - dy : sy0[i][0], 5);
        expect(E.getY(i)).toBeCloseTo(plate ? sy0[i][1] - dy : sy0[i][1], 5);
      }
      // never a dissolve: the plate's threshold and the lines' group fade stay 1
      expect(mat.uniforms.uPlateFade.value).toBe(1);
      expect(lmat.uniforms.uGroupFade.value).toBe(1);
      // the plate's 12 edges stay `out` (drawn at group fade 1)
      for (const i of outs) expect(G.getX(i)).toBe(LINE_GROUP.out);
      // a leg dash is held back exactly where the plate (± its clearance) now covers it
      const top = COUNTER_Y + COUNTER_H / 2 - dy + 0.12;
      const bottom = COUNTER_Y - COUNTER_H / 2 - dy - 0.12;
      let covered = 0;
      for (let i = 0; i < G.count; i += 1) {
        if (g0[i] === LINE_GROUP.out) continue;
        if (legEdges.includes(i)) { expect(G.getX(i)).toBe(g0[i]); continue; }
        const onLegFront = Math.abs((S.getX(i) + E.getX(i)) / 2 + LEG_X) < 1e-6 && Math.abs((S.getZ(i) + E.getZ(i)) / 2 - LEG_W / 2) < 1e-6
          && Math.abs(S.getX(i) - E.getX(i)) < 1e-6;
        if (!onLegFront) { expect(G.getX(i)).toBe(g0[i]); continue; }
        const lo = Math.min(S.getY(i), E.getY(i));
        const hi = Math.max(S.getY(i), E.getY(i));
        const want = hi > bottom && lo < top ? LINE_GROUP.in : LINE_GROUP.none;
        expect(G.getX(i), `dash ${i} at ${lo.toFixed(2)}–${hi.toFixed(2)}, k ${k}`).toBe(want);
        if (want === LINE_GROUP.in) covered += 1;
      }
      if (k === 1) expect(covered).toBe(0);                 // under the road: the score runs unbroken
      expect(gate.counter().drop).toBe(k);
      expect(gate.counter().drawn).toBe(k < 1);
    }
    // the dots print on the window's own uv, so they ride with it: still every dot
    gate.setCounter(0, 0.7);
    arcs.length = 0;
    gate.setCounter(0, 1);
    expect(arcs).toHaveLength(dotsIn('901'));
    // still two draws standing (kitB4, ERRATA 04:37: gate ≤ 2)
    expect(gate.state().draws).toBe(2);
    // Positive control: back at 0 everything is where it was built, and the covered dashes are held again.
    gate.setCounterDrop(0);
    for (let i = 0; i < P.count; i += 1) expect(P.getY(i)).toBeCloseTo(y0[i], 6);
    for (let i = 0; i < S.count; i += 1) {
      expect(S.getY(i)).toBeCloseTo(sy0[i][0], 6);
      expect(E.getY(i)).toBeCloseTo(sy0[i][1], 6);
    }
    for (let i = 0; i < G.count; i += 1) expect(G.getX(i)).toBe(g0[i]);
    expect(ins.length).toBeGreaterThanOrEqual(4);
    gate.dispose();
  });
});

describe('the leg\'s two front edges stop at the plate (sceneF r18: "the gate post\'s outline lines drawn across the plate", M2 390 and K2)', () => {
  /** The drawn (group none) pieces and the held-back (group in) pieces on the vertical line x, z. */
  const piecesOn = (gate: ReturnType<typeof createGate>, x: number, z: number) => {
    const lines = gate.root.getObjectByName('gate.outline.solid') as THREE.Mesh;
    const G = lines.geometry.getAttribute(LINE_GROUP_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const S = lines.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute;
    const E = lines.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute;
    const drawn: Array<[number, number]> = [];
    const held: Array<[number, number]> = [];
    for (let i = 0; i < S.count; i += 1) {
      const on = Math.abs(S.getX(i) - x) < 1e-6 && Math.abs(E.getX(i) - x) < 1e-6 && Math.abs(S.getZ(i) - z) < 1e-6 && Math.abs(E.getZ(i) - z) < 1e-6;
      if (!on) continue;
      const span: [number, number] = [Math.min(S.getY(i), E.getY(i)), Math.max(S.getY(i), E.getY(i))];
      if (span[1] <= 0) continue;   // parked under the road
      (G.getX(i) === LINE_GROUP.in ? held : drawn).push(span);
    }
    return { drawn: drawn.sort((a, b) => a[0] - b[0]), held };
  };

  it('the spans: below, covered, above the plate; the covered stretch IS the plate\'s height; whole again under the road', () => {
    const s0 = legEdgeSpans(0);
    expect(s0.below![0]).toBe(0);
    expect(s0.below![1]).toBeCloseTo(COUNTER_Y - COUNTER_H / 2, 12);
    expect(s0.covered![0]).toBeCloseTo(COUNTER_Y - COUNTER_H / 2, 12);
    expect(s0.covered![1]).toBeCloseTo(COUNTER_Y + COUNTER_H / 2, 12);
    expect(s0.above).toEqual([COUNTER_Y + COUNTER_H / 2, LEG_H]);
    // halfway down the leg the split rides with the plate
    const h = legEdgeSpans(0.5);
    expect(h.covered![1] - h.covered![0]).toBeCloseTo(COUNTER_H, 12);
    expect(h.covered![0]).toBeCloseTo(COUNTER_Y - COUNTER_H / 2 - COUNTER_DROP / 2, 12);
    // under the road: nothing below or covered, the edge drawn whole
    const s1 = legEdgeSpans(1);
    expect(s1.below).toBeNull();
    expect(s1.covered).toBeNull();
    expect(s1.above).toEqual([0, LEG_H]);
    // nonsense in, the built pose out
    expect(legEdgeSpans(Number.NaN)).toEqual(s0);
    expect(LEG_EDGE_PARK_Y).toBeLessThan(0);
  });

  it('standing, each left front edge is drawn below and above the plate and held back across it; the right leg is whole (POSITIVE CONTROL)', () => {
    const gate = createGate(createMats());
    const b = COUNTER_Y - COUNTER_H / 2;
    const t = COUNTER_Y + COUNTER_H / 2;
    for (const x of [-LEG_X - LEG_W / 2, -LEG_X + LEG_W / 2]) {
      const { drawn, held } = piecesOn(gate, x, LEG_W / 2);
      expect(drawn).toHaveLength(2);
      expect(drawn[0][0]).toBeCloseTo(0, 6);
      expect(drawn[0][1]).toBeCloseTo(b, 6);
      expect(drawn[1][0]).toBeCloseTo(t, 6);
      expect(drawn[1][1]).toBeCloseTo(LEG_H, 6);
      // no drawn ink crosses the plate
      for (const [lo, hi] of drawn) expect(hi <= b + 1e-6 || lo >= t - 1e-6).toBe(true);
      expect(held).toHaveLength(1);
      expect(held[0][0]).toBeCloseTo(b, 6);
      expect(held[0][1]).toBeCloseTo(t, 6);
    }
    // the right leg carries no plate: its front edges are the single whole cut they always were
    for (const x of [LEG_X - LEG_W / 2, LEG_X + LEG_W / 2]) {
      const { drawn, held } = piecesOn(gate, x, LEG_W / 2);
      expect(drawn).toEqual([[expect.closeTo(0, 6), expect.closeTo(LEG_H, 6)]]);
      expect(held).toHaveLength(0);
    }
    // the left leg's back edges are not split either
    expect(piecesOn(gate, -LEG_X - LEG_W / 2, -LEG_W / 2).drawn).toHaveLength(1);
    gate.dispose();
  });

  it('the split rides the counter down, and the edge is whole once the plate is under the road', () => {
    const gate = createGate(createMats());
    gate.setRaise(1);
    for (const k of [0.3, 0.75]) {
      gate.setCounterDrop(k);
      const sp = legEdgeSpans(k);
      const { drawn, held } = piecesOn(gate, -LEG_X - LEG_W / 2, LEG_W / 2);
      const want = [sp.below, sp.above].filter((v): v is readonly [number, number] => v !== null && v[1] > 0);
      expect(drawn).toHaveLength(want.length);
      drawn.forEach((d, i) => { expect(d[0]).toBeCloseTo(want[i][0], 6); expect(d[1]).toBeCloseTo(want[i][1], 6); });
      expect(held).toHaveLength(sp.covered ? 1 : 0);
    }
    gate.setCounterDrop(1);
    for (const x of [-LEG_X - LEG_W / 2, -LEG_X + LEG_W / 2]) {
      const { drawn, held } = piecesOn(gate, x, LEG_W / 2);
      expect(drawn).toEqual([[expect.closeTo(0, 6), expect.closeTo(LEG_H, 6)]]);
      expect(held).toHaveLength(0);
    }
    gate.dispose();
  });
});

describe('the plate says it is the example\'s (ERRATA 2026-12-06 01:55 "Slots on one frame", 20:45)', () => {
  const W = Math.round(COUNTER_WINDOW_W * COUNTER_PX_PER_M);
  const H = Math.round(COUNTER_WINDOW_H * COUNTER_PX_PER_M);
  const reset = () => { arcs.length = 0; texts.length = 0; fills.length = 0; };

  it('prints a paper EXAMPLE label with the word knocked out under the example\'s digits, and keeps the flip above it', () => {
    const gate = createGate(createMats());
    gate.setSlot(INTRO_SHOT.slot);
    reset();
    gate.setExample(true);
    expect(gate.counter().example).toBe(true);
    expect(gate.counter().digits).toBe('901');
    // The label: one paper fill inside the window, and the word cut OUT of it (destination-out).
    const L = EXAMPLE_ROWS.label;
    const paper = fills.filter((f) => f.op === 'source-over');
    expect(paper).toEqual([{ x: L.x, y: L.y, w: L.w, h: L.h, op: 'source-over' }]);
    expect(L.x).toBeGreaterThanOrEqual(0); expect(L.x + L.w).toBeLessThanOrEqual(W);
    expect(L.y).toBeGreaterThan(0); expect(L.y + L.h).toBeLessThanOrEqual(H);
    const word = texts.filter((t) => t.s === EXAMPLE_LABEL);
    expect(word).toHaveLength(1);
    expect(word[0].op).toBe('destination-out');
    expect(word[0].y).toBeGreaterThan(L.y); expect(word[0].y).toBeLessThan(L.y + L.h);
    // Every digit dot is drawn, and every one is above the label.
    expect(arcs).toHaveLength(dotsIn('901'));
    expect(Math.max(...arcs.map((a) => a.y)) + EXAMPLE_ROWS.pitch * 0.42).toBeLessThan(L.y);
    // Mid-flip the digits leave the flap's row; none is drawn over the label.
    for (const k of [0.1, 0.25, 0.4, 0.49, 0.5, 0.6, 0.75, 0.9]) {
      reset();
      gate.setCounter(0, k);
      for (const a of arcs) expect(a.y + EXAMPLE_ROWS.pitch * 0.42).toBeLessThan(L.y);
      expect(texts.filter((t) => t.s === EXAMPLE_LABEL)).toHaveLength(1);
    }
    gate.dispose();
  });

  it('prints no label on a live payload — the one-row display it always was (POSITIVE CONTROL: on, then off)', () => {
    const gate = createGate(createMats());
    gate.setSlot(312_501_118);
    gate.setExample(true);
    reset();
    gate.setExample(false);
    expect(gate.counter().example).toBe(false);
    expect(texts.filter((t) => t.s === EXAMPLE_LABEL)).toHaveLength(0);
    expect(fills).toHaveLength(0);
    expect(arcs).toHaveLength(dotsIn('118'));
    // The live layout centres the digits in the whole window, as before.
    const ys = arcs.map((a) => a.y);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(H / 2, 6);
    gate.dispose();
  });
});
