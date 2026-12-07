/**
 * src/stage/kit/candles.test.ts — the candles' ONE draw. Owner `kitB`.
 *
 * ERRATA 2026-12-04 04:37 holds the candles to one main-pass draw. Polish 2 folds the body edges
 * and the drop lines into the instanced fills: line instances are expanded to screen-space quads
 * by a patch on mat's InkPaper source (`patchInkLineShaders`). These assertions pin the four
 * strings that patch anchors on against the SHIPPED shader, so a change to `inkpaper.glsl.ts`
 * fails here in node rather than as boxes on screen, and they pin the instance layout the
 * shader reads.
 *
 * `environment: "node"`: nothing here needs a GL context. `createCandles` builds an
 * InstancedMesh and a ShaderMaterial and never draws.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { INSTANCE_INK_ATTRIBUTE } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX } from '../materials/EdgeLines';
import { INKPAPER_FRAG, INKPAPER_VERT } from '../materials/inkpaper.glsl';
import { CANDLE_COUNT, FIRST_TOUCH, storyFrom } from '../story';
import type { Mats } from '../types';
import { KEYS } from '../camera/keys';
import {
  GREEN, INK_LINES_DEFINE, INK_LINES_PATCHABLE, INK_LINE_NEEDLES, INSTANCE_LINE_ATTRIBUTE,
  LAW_SHADE_SENTINEL, LAY_FLOOR, LAY_T, PARK_Y, candleZ, layAt, layY, PER_CANDLE, POP_DUR, POP_STAGGER, POP_T0, RED, SPENT_ALL, SPENT_DROPS, STAND_IN,
  createCandles, patchInkLineShaders, setLineFlag,
} from './candles';

const count = (src: string, needle: string) => src.split(needle).length - 1;
const story = storyFrom(142.31, Date.UTC(2026, 11, 3));
/** Both factories ignore the cache (their material is a patched variant). */
const NO_MATS = {} as Mats;

function meshesOf(root: THREE.Object3D): THREE.InstancedMesh[] {
  const out: THREE.InstancedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) out.push(o as THREE.InstancedMesh); });
  return out;
}
function drawables(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) out.push(o); });
  return out;
}

describe('the ink-line patch on mat InkPaper source', () => {
  it('finds each needle exactly once in the shipped vertex and fragment stages', () => {
    expect(count(INKPAPER_VERT, INK_LINE_NEEDLES.vertMain)).toBe(1);
    expect(count(INKPAPER_VERT, INK_LINE_NEEDLES.vertTail)).toBe(1);
    expect(count(INKPAPER_FRAG, INK_LINE_NEEDLES.fragMain)).toBe(1);
    expect(count(INKPAPER_FRAG, INK_LINE_NEEDLES.fragShade)).toBe(1);
    expect(INK_LINES_PATCHABLE).toBe(true);
  });

  it('the positive control: a source missing a needle is refused, not half-patched', () => {
    expect(patchInkLineShaders(INKPAPER_VERT.replace(INK_LINE_NEEDLES.vertTail, ''), INKPAPER_FRAG)).toBeNull();
    expect(patchInkLineShaders(INKPAPER_VERT, INKPAPER_FRAG.replace(INK_LINE_NEEDLES.fragShade, ''))).toBeNull();
    // Twice is refused too: the patch would land on the wrong copy.
    expect(patchInkLineShaders(INKPAPER_VERT, `${INKPAPER_FRAG}\n${INK_LINE_NEEDLES.fragShade}`)).toBeNull();
  });

  it('keeps every patched line behind the define, so an unpatched program is unchanged', () => {
    const p = patchInkLineShaders(INKPAPER_VERT, INKPAPER_FRAG)!;
    expect(count(p.vert, `#ifdef ${INK_LINES_DEFINE}`)).toBe(2);
    expect(count(p.frag, `#ifdef ${INK_LINES_DEFINE}`)).toBe(3);
    expect(count(p.vert, `attribute vec2 ${INSTANCE_LINE_ATTRIBUTE};`)).toBe(1);
    // The shade line survives verbatim in the #else branch, and the sentinel test is in the #if.
    expect(count(p.frag, INK_LINE_NEEDLES.fragShade)).toBe(1);
    expect(count(p.frag, 'uHasShade * step(0.0, explicitShade.r)')).toBe(1);
    expect(LAW_SHADE_SENTINEL).toBeLessThan(0);
  });
});

describe('createCandles: one instanced draw (ERRATA 2026-12-04 04:37)', () => {
  const lastPop = POP_T0 + POP_STAGGER * (CANDLE_COUNT - 1) + POP_DUR;

  it('is one InstancedMesh and nothing else that draws; no separate outline object', () => {
    const c = createCandles(NO_MATS, story);
    expect(meshesOf(c.root)).toHaveLength(1);
    expect(drawables(c.root)).toHaveLength(1);
    expect(c.outlines).toBeNull();
    const mat = meshesOf(c.root)[0].material as THREE.ShaderMaterial;
    expect(mat.defines?.[INK_LINES_DEFINE]).toBeDefined();
    expect(mat.defines?.INSTANCE_INK).toBeDefined();
    c.dispose();
  });

  it('draws nothing before the first pop, then exactly the popped prefix', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    c.setPopped(POP_T0 - 0.1);
    expect(c.state()).toMatchObject({ popped: 0, draws: 0, instances: 0 });
    expect(mesh.visible).toBe(false);
    // Positive control for the count: mid-run, a strict prefix.
    c.setPopped(POP_T0 + POP_STAGGER * 10 + 0.01);
    const mid = c.state().popped;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(CANDLE_COUNT);
    expect(mesh.count).toBe(mid * PER_CANDLE);
    c.setPopped(lastPop + 1);
    expect(c.state()).toMatchObject({ popped: CANDLE_COUNT, draws: 1, instances: CANDLE_COUNT * PER_CANDLE });
    expect(c.state().lineInstances).toBe(CANDLE_COUNT * 13);
    expect(mesh.count).toBe(CANDLE_COUNT * PER_CANDLE);
    c.dispose();
  });

  it('flags body and wick solid, the 12 edges as lines and the drop as the one dashed line', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const flag = mesh.geometry.getAttribute(INSTANCE_LINE_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const ink = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const outline = new THREE.Color(OUTLINE_HEX);
    for (const n of [0, 17, CANDLE_COUNT - 1]) {
      const b = n * PER_CANDLE;
      for (let k = 0; k < PER_CANDLE; k += 1) {
        const line = k >= 2;
        expect([flag.getX(b + k), flag.getY(b + k)], `candle ${n} instance ${k}`).toEqual([line ? 1 : 0, k === 14 ? 1 : 0]);
        if (line) expect(ink.getX(b + k)).toBeCloseTo(outline.r, 6);
      }
    }
    c.dispose();
  });

  it('parks an unpopped candle: every line zero-length, below the ground', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    c.setPopped(POP_T0 + 0.01);                     // candle 0 only
    expect(c.state().popped).toBe(1);
    const m = mesh.instanceMatrix.array as Float32Array;
    const last = (CANDLE_COUNT - 1) * PER_CANDLE;
    for (let k = 2; k < PER_CANDLE; k += 1) {
      const o = (last + k) * 16;
      expect(Array.from(m.subarray(o, o + 12)).every((v) => v === 0)).toBe(true);
      expect(m[o + 13]).toBe(PARK_Y);
    }
    // Positive control: candle 0's first edge is a real segment (its y column is not zero).
    const o0 = 2 * 16;
    expect(Math.hypot(m[o0 + 4], m[o0 + 5], m[o0 + 6])).toBeGreaterThan(0);
    c.dispose();
  });

  it('mixes body and wick from the violet stand-in to the outcome ink, linearly, on the CPU', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const green = c.rows()[0].green ? GREEN : RED;
    const got = new THREE.Color();
    for (const k of [0, 0.25, 1]) {
      c.setOutcomeInk(k);
      const want = new THREE.Color(STAND_IN).lerp(new THREE.Color(green.lit), k);
      for (const i of [0, 1]) {
        mesh.getColorAt(i, got);
        expect(got.r).toBeCloseTo(want.r, 6);
        expect(got.g).toBeCloseTo(want.g, 6);
        expect(got.b).toBeCloseTo(want.b, 6);
      }
    }
    // The edges never take the mix: they stay outline ink.
    mesh.getColorAt(2, got);
    expect(got.getHex()).toBe(new THREE.Color(OUTLINE_HEX).getHex());
    c.dispose();
  });
});

describe('spent props: the post-exit candles fold behind 7c (ERRATA 2026-12-04 22:20)', () => {
  const lastPop = POP_T0 + POP_STAGGER * (CANDLE_COUNT - 1) + POP_DUR;

  it('folds EVERY candle (0-39) into its low and the chart out of the draw; 0 restores (ERRATA 2026-12-05 05:15)', () => {
    expect(SPENT_ALL).toBe(true);
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    c.setPopped(lastPop + 1);
    expect(c.state().popped).toBe(CANDLE_COUNT);
    // half-way: every candle, before the first touch and after it, is half grown
    c.setSpent(0.5);
    for (const r of c.rows()) expect(r.pop, `candle ${r.i}`).toBeCloseTo(0.5, 6);
    expect(c.state().popped).toBe(CANDLE_COUNT);
    // spent: nothing is in `count` and the one draw is off — no candle can read at K7 / M7
    c.setSpent(1);
    expect(c.state()).toMatchObject({ spent: 1, popped: 0, draws: 0, instances: 0 });
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBe(false);
    for (const r of c.rows()) expect(r.pop, `candle ${r.i}`).toBe(0);
    // Positive control: the same candles, not spent, are all in the draw (the crane and the aerial
    // come before the fold and keep the whole staircase).
    c.setSpent(0);
    expect(c.state().popped).toBe(CANDLE_COUNT);
    expect(mesh.count).toBe(CANDLE_COUNT * PER_CANDLE);
    expect(mesh.visible).toBe(true);
    c.dispose();
  });

  it('a fold never leaves a gap in the popped prefix, at any k', () => {
    const c = createCandles(NO_MATS, story);
    c.setPopped(lastPop + 1);
    for (let k = 0; k <= 1.0001; k += 0.05) {
      c.setSpent(k);
      const pops = c.rows().map((r) => r.pop);
      const popped = pops.filter((g) => g > 0).length;
      // every popped candle sits before every folded one, so `count` (a prefix) cuts only folded ones
      expect(pops.slice(0, popped).every((g) => g > 0), `k ${k.toFixed(2)}`).toBe(true);
      expect(c.state().popped).toBe(popped);
    }
    c.dispose();
  });

  it('every drop line draws back up into its low on the same fold (SPENT_DROPS)', () => {
    expect(SPENT_DROPS).toBe(true);
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const I_DROP = PER_CANDLE - 1;
    const M = () => mesh.instanceMatrix.array as Float32Array;
    /** The drop line's run in metres (its matrix's y column) and its top (the origin). */
    const drop = (n: number) => {
      const o = (n * PER_CANDLE + I_DROP) * 16;
      return { len: Math.hypot(M()[o + 4], M()[o + 5], M()[o + 6]), top: M()[o + 13] };
    };
    const body = (n: number) => M()[(n * PER_CANDLE) * 16 + 5];      // the body's y scale
    c.setPopped(lastPop + 1);
    const rows = c.rows();
    // Positive control, not spent: each drop runs from the candle's low to the tape (y 0.02).
    c.setSpent(0);
    for (const r of rows) expect(drop(r.i).len, `candle ${r.i}`).toBeCloseTo(r.lowY - 0.02, 4);
    // half-way: half the run (the fold's smoothstep is 0.5 at 0.5), still hanging from the low
    c.setSpent(0.5);
    for (const r of rows.filter((q) => q.i <= FIRST_TOUCH)) {
      expect(drop(r.i).len, `candle ${r.i}`).toBeCloseTo((r.lowY - 0.02) * 0.5, 4);
      expect(drop(r.i).top).toBeCloseTo(r.lowY, 6);
    }
    // nearly spent: the drops are almost gone and the bodies shrink into their lows with them
    c.setSpent(0.9);
    for (const r of rows) {
      expect(drop(r.i).len, `candle ${r.i}`).toBeLessThan((r.lowY - 0.02) * 0.03);
      expect(body(r.i), `candle ${r.i}`).toBeLessThan(Math.max(r.bodyHi - r.bodyLo, 1e-4) * 0.03 + 1e-4);
    }
    // spent: every instance parked (zero-length lines; the line path throws them out of the clip volume)
    c.setSpent(1);
    for (const r of rows) expect(drop(r.i).len, `candle ${r.i}`).toBe(0);
    c.dispose();
  });

  it('the line flag carries a width scale, never under the material\'s own width', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const flag = () => mesh.geometry.getAttribute(INSTANCE_LINE_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    setLineFlag(mesh, 3, true, false, 1.5);
    expect([flag().getX(3), flag().getY(3)]).toEqual([1.5, 0]);
    setLineFlag(mesh, 3, true, true, 0.4);
    expect([flag().getX(3), flag().getY(3)]).toEqual([1, 1]);
    setLineFlag(mesh, 3, false, true, 2);
    expect([flag().getX(3), flag().getY(3)]).toEqual([0, 0]);
    // and the vertex stage scales the width by it
    const p = patchInkLineShaders(INKPAPER_VERT, INKPAPER_FRAG)!;
    expect(count(p.vert, 'float kbW = uKbLineWidth * max( instanceLine.x, 1.0 );')).toBe(1);
    c.dispose();
  });
});

describe('the chart lays itself on the tape under the aerial (sceneF r18: candle 31 must read at its own minute at K6)', () => {
  const lastPop = POP_T0 + POP_STAGGER * (CANDLE_COUNT - 1) + POP_DUR;
  const TAPE = 0.02;
  /** Where the K6 lens sees a point at (0, y, z) on the tape: its ray from the eye to the tape's plane. */
  const onTape = (y: number, z: number) => {
    const [, ey, ez] = KEYS.K6.pos;
    return ez + (z - ez) * (ey - TAPE) / (ey - y);
  };
  const tops = (mesh: THREE.InstancedMesh) => {
    const M = mesh.instanceMatrix.array as Float32Array;
    // the body's matrix: origin at its bottom (y 13), its height the y scale (y 5)
    return (n: number) => ({ lo: M[n * PER_CANDLE * 16 + 13], hi: M[n * PER_CANDLE * 16 + 13] + M[n * PER_CANDLE * 16 + 5] });
  };

  it('lays on the crane\'s rise overhead, desktop only, eased; nonsense stands', () => {
    expect(LAY_T).toEqual([41.7, 42.6]);
    expect(layAt(41.7, true)).toBe(0);
    expect(layAt(40, true)).toBe(0);
    expect(layAt(42.15, true)).toBeCloseTo(0.5, 12);
    expect(layAt(42.6, true)).toBe(1);
    for (const T of [43.2, 45.0, 51]) expect(layAt(T, true)).toBe(1);     // K6's hold and on (the chart is spent at 7c)
    for (const T of [40, 42.15, 43.2, 45]) expect(layAt(T, false)).toBe(0); // M6 is an oblique: the heights read there
    expect(layAt(Number.NaN, true)).toBe(0);
    expect(layY(10, 0)).toBe(10);
    expect(layY(TAPE, 1)).toBeCloseTo(LAY_FLOOR, 12);
  });

  it('laid, every body sits on its own minute from the K6 lens; standing, candle 31\'s top is three candles off (POSITIVE CONTROL)', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const body = tops(mesh);
    c.setPopped(lastPop + 1);
    const pitch = candleZ(1) - candleZ(0);
    // standing: the high of candle 31 lands ~3 candles past its own z (the measured K6 bug)
    const r31 = c.rows().find((r) => r.i === FIRST_TOUCH)!;
    expect(onTape(body(FIRST_TOUCH).hi, r31.z) - r31.z).toBeGreaterThan(2.5 * pitch);
    c.setLay(1);
    expect(c.state().lay).toBe(1);
    for (const r of c.rows()) {
      const b = body(r.i);
      // on the paper, never through it
      expect(b.lo, `candle ${r.i}`).toBeGreaterThan(TAPE);
      expect(b.hi, `candle ${r.i}`).toBeLessThan(0.5);
      // its top on its own minute to a tenth of a candle, the far end of the row included
      expect(Math.abs(onTape(b.hi, r.z) - r.z), `candle ${r.i}`).toBeLessThan(0.1 * pitch);
    }
    // the anchors ride it: c31top's projected z is candle 31's
    expect(Math.abs(onTape(c.anchors.c31top.position.y, c.anchors.c31top.position.z) - r31.z)).toBeLessThan(0.1 * pitch);
    // Positive control: unlaid, every height is back
    c.setLay(0);
    expect(onTape(body(FIRST_TOUCH).hi, r31.z) - r31.z).toBeGreaterThan(2.5 * pitch);
    expect(c.anchors.c31top.position.y).toBeGreaterThan(10);
    c.dispose();
  });

  it('keeps the chart\'s own shape (each candle\'s order low ≤ body ≤ high) and folds spent on the laid chart', () => {
    const c = createCandles(NO_MATS, story);
    const mesh = meshesOf(c.root)[0];
    const M = () => mesh.instanceMatrix.array as Float32Array;
    c.setPopped(lastPop + 1);
    c.setLay(1);
    for (const r of c.rows()) {
      const o = r.i * PER_CANDLE * 16;
      const bodyLo = M()[o + 13];
      const bodyHi = bodyLo + M()[o + 5];
      const wickLo = M()[o + 16 + 13];
      const wickHi = wickLo + M()[o + 16 + 5];
      expect(wickLo).toBeLessThanOrEqual(bodyLo + 1e-6);
      expect(bodyHi).toBeLessThanOrEqual(wickHi + 1e-4);
      expect(wickLo).toBeCloseTo(layY(r.lowY, 1), 6);
    }
    // the close still takes the whole laid chart out of the draw
    c.setSpent(1);
    expect(c.state()).toMatchObject({ lay: 1, spent: 1, popped: 0, draws: 0 });
    c.dispose();
  });
});
