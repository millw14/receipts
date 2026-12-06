/**
 * src/stage/kit/finishTapes.test.ts — the finish tapes' ONE draw. Owner `kitB`.
 *
 * DESIGN §9.3 lists "finish tapes 1 instanced". Polish 2 puts the four poles, the six ribbon
 * pieces and the 24 end-cap edges in one InstancedMesh on the candles' ink-line material. The
 * poles keep the shade LAW at the structure bite (the sentinel), the ribbons their authored
 * shades, and the flash and the beat-4 gate are a CPU mix of each instance's lit.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { INSTANCE_INK_ATTRIBUTE } from '../materials/InkPaperMaterial';
import type { Mats } from '../types';
import { GREEN, INSTANCE_LINE_ATTRIBUTE, LAW_SHADE_SENTINEL, RED, STAND_IN } from './candles';
import {
  FLASH_K, HI_WORLD, LINE_X, LINE_Z0, LINE_Z1, POLE_EDGES, POLE_LINE_PX, POLE_LIT, POLE_X, RIBBON_H, STOP_FADE,
  STOP_INK, STOP_Y, TARGET_Y, Z0, Z1, createFinishTapes, spentFold, LINE_FOLD_T, lineShownAt, linePrintedAt,
} from './finishTapes';
import { GROUND_LIT } from '../materials/GroundMaterial';
import { exampleStory } from './example';
import { candleY, candleZ } from './candles';
import { WIDTH } from '../materials/EdgeLines';
import { PRINTER_LIT } from './printer';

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
const close = (a: THREE.Color, b: THREE.Color) => {
  expect(a.r).toBeCloseTo(b.r, 6);
  expect(a.g).toBeCloseTo(b.g, 6);
  expect(a.b).toBeCloseTo(b.b, 6);
};

describe('createFinishTapes: one instanced draw (DESIGN 9.3)', () => {
  it('is one InstancedMesh of 67 and nothing else that draws', () => {
    // 34 until kitB6: + 32 pole edges (ERRATA 2026-12-04 22:20, the poles' 1.5 px outline),
    // which ride the same draw; + 1 printed target line (scene10, ERRATA 2026-12-06 18:06).
    const t = createFinishTapes(NO_MATS);
    expect(meshesOf(t.root)).toHaveLength(1);
    expect(drawables(t.root)).toHaveLength(1);
    expect(t.outlines).toBeNull();
    expect(t.state().instances).toBe(34 + 4 * POLE_EDGES + 1);
    expect(meshesOf(t.root)[0].count).toBe(67);
    t.dispose();
  });

  it('draws nothing until raised, then one', () => {
    const t = createFinishTapes(NO_MATS);
    t.setRaise(0);
    expect(t.state().draws).toBe(0);
    t.setRaise(1);
    expect(t.state().draws).toBe(1);
    t.dispose();
  });

  it('poles take the shade law (sentinel); ribbons carry authored shades; caps are lines', () => {
    const t = createFinishTapes(NO_MATS);
    const mesh = meshesOf(t.root)[0];
    const ink = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const flag = mesh.geometry.getAttribute(INSTANCE_LINE_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    for (let i = 0; i < 4; i += 1) {
      expect(ink.getX(i)).toBe(LAW_SHADE_SENTINEL);
      expect(flag.getX(i)).toBe(0);
    }
    const red = new THREE.Color(STOP_INK.shade);
    const green = new THREE.Color(GREEN.shade);
    for (let i = 4; i < 10; i += 1) {
      expect(ink.getX(i)).toBeGreaterThanOrEqual(0);
      expect(ink.getX(i)).toBeCloseTo(i >= 8 ? red.r : green.r, 6);
      expect(flag.getX(i)).toBe(0);
    }
    for (let i = 10; i < 34; i += 1) {
      expect([flag.getX(i), flag.getY(i)]).toEqual([1, 0]);   // solid, never dashed
    }
    t.dispose();
  });

  it('target halves: stand-in until beat 4, then green, and the flash lerps to highlighter', () => {
    const t = createFinishTapes(NO_MATS);
    const mesh = meshesOf(t.root)[0];
    const got = new THREE.Color();
    const standIn = new THREE.Color(STAND_IN);
    const greenLit = new THREE.Color(GREEN.lit);
    const hi = new THREE.Color(HI_WORLD);
    t.setRaise(1);
    t.setSnap(0);
    t.setOutcomeInk(0);
    mesh.getColorAt(4, got);
    close(got, standIn);
    t.setOutcomeInk(1);
    mesh.getColorAt(4, got);
    close(got, greenLit);
    // Positive control: the gate is live (the first rewrite left every half violet here).
    expect(got.getHex()).not.toBe(standIn.getHex());
    // Mid-flash, beat 4 half on: standIn → (green → hi, flash) by 0.5.
    t.setOutcomeInk(0.5);
    t.setSnap(FLASH_K * 0.5);
    const flash = t.state().flash;
    expect(flash).toBe(1);
    const want = standIn.clone().lerp(greenLit.clone().lerp(hi, flash), 0.5);
    for (const i of [4, 5, 6, 7]) {
      mesh.getColorAt(i, got);
      close(got, want);
    }
    // The printed target line (the last instance) flashes with the halves.
    mesh.getColorAt(66, got);
    close(got, want);
    // The stop ribbons never flash: standIn → the stop's lighter red by the same 0.5.
    mesh.getColorAt(8, got);
    close(got, standIn.clone().lerp(new THREE.Color(STOP_INK.lit), 0.5));
    t.dispose();
  });
});

describe('ERRATA 2026-12-04 22:20: the poles are outlined printer stock, and the rig folds at 7c', () => {
  it('the poles are the printer body\'s paper under the shade law', () => {
    expect(new THREE.Color(POLE_LIT).getHex()).toBe(new THREE.Color(PRINTER_LIT).getHex());
    const t = createFinishTapes(NO_MATS);
    const mesh = meshesOf(t.root)[0];
    const ink = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    for (let i = 0; i < 4; i += 1) expect(ink.getX(i)).toBe(LAW_SHADE_SENTINEL);
    t.dispose();
  });

  it('each pole carries 8 line instances at the 1.5 px plumb width, on its own corners', () => {
    expect(POLE_LINE_PX).toBe(1.5);
    expect(POLE_LINE_PX).toBe(WIDTH.plumb);
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    const mesh = meshesOf(t.root)[0];
    const flag = mesh.geometry.getAttribute(INSTANCE_LINE_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    const first = 34;
    const m = new THREE.Matrix4();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const poles: Array<[number, number]> = [[-POLE_X, Z0], [POLE_X, Z0], [-POLE_X, Z1], [POLE_X, Z1]];
    for (let p = 0; p < 4; p += 1) {
      let uprightTop = 0;
      for (let e = 0; e < POLE_EDGES; e += 1) {
        const i = first + p * POLE_EDGES + e;
        // a line, not dashed, at 1.5 / 1.1 of the material's width
        expect(flag.getX(i)).toBeCloseTo(WIDTH.plumb / WIDTH.prop, 6);
        expect(flag.getY(i)).toBe(0);
        mesh.getMatrixAt(i, m);
        a.set(0, 0, 0).applyMatrix4(m);
        b.set(0, 1, 0).applyMatrix4(m);
        // every edge stays within the post's 0.17 m corner radius of its pole
        for (const v of [a, b]) expect(Math.hypot(v.x - poles[p][0], v.z - poles[p][1])).toBeLessThan(0.175);
        if (e < 4) { expect(a.y).toBeCloseTo(0, 6); uprightTop = Math.max(uprightTop, b.y); }
        else { expect(a.y).toBeCloseTo(TARGET_Y, 6); expect(b.y).toBeCloseTo(TARGET_Y, 6); }
      }
      expect(uprightTop).toBeCloseTo(TARGET_Y, 6);
    }
    t.dispose();
  });

  it('setSpent folds poles, ribbons and the fallen halves flat, and at 1 nothing draws', () => {
    expect(spentFold(0)).toBe(1);
    expect(spentFold(0.5)).toBeCloseTo(0.5, 12);
    expect(spentFold(1)).toBe(0);
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    t.setSnap(1);
    expect(t.state().draws).toBe(1);
    t.setSpent(0.5);
    expect(t.state().targetY).toBeCloseTo(TARGET_Y * 0.5, 9);
    expect(t.state().halves.every((h) => h.y <= TARGET_Y * 0.5 + 1e-9)).toBe(true);
    t.setSpent(1);
    expect(t.state().spent).toBe(1);
    expect(t.state().draws).toBe(0);
    // scrubbing back restores it
    t.setSpent(0);
    expect(t.state().draws).toBe(1);
    expect(t.state().targetY).toBeCloseTo(TARGET_Y, 9);
    t.dispose();
  });
});

/** CIE L* of a THREE.Color (linear rgb, the D65 Y). */
function lStar(c: THREE.Color): number {
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

describe('ERRATA 2026-12-06 18:06: the target line at the payoff (scene10)', () => {
  const box = (mesh: THREE.InstancedMesh, i: number) => {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    // the unit ink box spans x ±0.5, y 0 → 1, z ±0.5
    return new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5)).applyMatrix4(m);
  };

  it('prints the target line in the chart\'s plane, y 14.2, candle 0\'s near face to candle 39\'s far face', () => {
    expect(LINE_X).toBe(0);
    expect(LINE_Z0).toBeCloseTo(candleZ(0) - 0.5, 9);
    expect(LINE_Z1).toBeCloseTo(candleZ(39) + 0.5, 9);
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    t.setSnap(0.5);
    const mesh = meshesOf(t.root)[0];
    const b = box(mesh, 66);
    // float32 instance matrices: 1e-5 m
    expect(b.min.y).toBeCloseTo(TARGET_Y - RIBBON_H / 2, 4);
    expect(b.max.y).toBeCloseTo(TARGET_Y + RIBBON_H / 2, 4);
    expect(b.min.z).toBeCloseTo(LINE_Z0, 4);
    expect(b.max.z).toBeCloseTo(LINE_Z1, 4);
    expect(Math.abs(b.min.x - LINE_X)).toBeLessThan(0.02);
    expect(Math.abs(b.max.x - LINE_X)).toBeLessThan(0.02);
    t.dispose();
  });

  it('folds away inside the 5c cut\'s fully shut window, and never before the payoff (POSITIVE CONTROL: on, it is drawn)', () => {
    // The 5c cut is T 32.4 – 33.6; `cutWindow` shuts over its first 0.45 and opens from 0.55.
    expect(LINE_FOLD_T).toBeGreaterThan(32.4 + 0.45 * 1.2);
    expect(LINE_FOLD_T).toBeLessThan(32.4 + 0.55 * 1.2);
    for (const T of [27.2, 28.0, 31.3, 31.45, 32.2, 32.9]) expect(lineShownAt(T), `T ${T}`).toBe(true);
    for (const T of [33.0, 33.4, 40.2, 43.3, 45.0, 51]) expect(lineShownAt(T), `T ${T}`).toBe(false);
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    t.setSnap(1);
    const mesh = meshesOf(t.root)[0];
    const on = box(mesh, 66);
    expect(on.max.z - on.min.z).toBeGreaterThan(40);
    t.setLine(false);
    const off = box(mesh, 66);
    expect(off.max.x - off.min.x + off.max.y - off.min.y + off.max.z - off.min.z).toBeLessThan(1e-9);
    // the ribbons and poles are untouched by it
    expect(box(mesh, 0).max.y - box(mesh, 0).min.y).toBeGreaterThan(1);
    t.setLine(true);
    const back = box(mesh, 66);
    expect(back.max.z - back.min.z).toBeCloseTo(on.max.z - on.min.z, 6);
    t.dispose();
  });

  it('is PRINTED AT THE TOUCH: not drawn before the snap, drawn from its first instant (scene10 polish; POSITIVE CONTROL: the ribbons are up before it)', () => {
    expect(linePrintedAt(0)).toBe(false);
    expect(linePrintedAt(1e-6)).toBe(true);
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    const mesh = meshesOf(t.root)[0];
    // Before the touch: the two target halves on each side stand whole at y 14.2 — the line does not.
    const pre = box(mesh, 66);
    expect(pre.max.x - pre.min.x + pre.max.y - pre.min.y + pre.max.z - pre.min.z).toBeLessThan(1e-9);
    expect(t.state().halves.every((h) => Math.abs(h.y - TARGET_Y) < 1e-9 && h.length === h.fullLength)).toBe(true);
    // The touch: the snap's first instant prints it, in the flash.
    t.setSnap(1e-4);
    const at = box(mesh, 66);
    expect(at.max.z - at.min.z).toBeGreaterThan(40);
    expect(t.state().flash).toBe(1);
    // A rewind to before the touch takes it away again (the timeline scrubs both ways).
    t.setSnap(0);
    const back = box(mesh, 66);
    expect(back.max.z - back.min.z).toBeLessThan(1e-9);
    t.dispose();
  });

  it('stays put through the touch while the ribbons on the poles still break (21:21)', () => {
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    const mesh = meshesOf(t.root)[0];
    t.setSnap(1e-4);
    const before = box(mesh, 66);
    for (const sn of [0.05, FLASH_K, 0.25, 0.5, 0.8, 1]) {
      t.setSnap(sn);
      const b = box(mesh, 66);
      expect(b.min.distanceTo(before.min)).toBeLessThan(1e-9);
      expect(b.max.distanceTo(before.max)).toBeLessThan(1e-9);
    }
    // positive control: the x ±4.4 halves did move (they recoil to the poles and hang)
    const halves = t.state().halves;
    expect(halves.every((h) => h.length < h.fullLength)).toBe(true);
    expect(halves.every((h) => h.pitchDeg > 80)).toBe(true);
    // and it folds with the rig at 7c
    t.setSpent(1);
    expect(t.state().draws).toBe(0);
    t.dispose();
  });

  it('on the real chart, candle 31 is the first body to cross it and every candle before 31 stands clear below it', () => {
    const story = exampleStory();
    const pct = (p: number) => ((p - story.entry) / story.entry) * 100;
    const lo = TARGET_Y - RIBBON_H / 2;
    const hi = TARGET_Y + RIBBON_H / 2;
    story.candles.slice(0, 31).forEach((b) => {
      expect(candleY(pct(b.h))).toBeLessThan(lo);
    });
    const c31 = story.candles[31];
    const bodyLo = candleY(pct(Math.min(c31.o, c31.c)));
    const bodyHi = candleY(pct(Math.max(c31.o, c31.c)));
    // the body straddles the whole printed strip: the line goes in on one face and out the other
    expect(bodyLo).toBeLessThan(lo);
    expect(bodyHi).toBeGreaterThan(hi);
  });

  it('the stop ribbons stay red and true but print lighter than the target', () => {
    expect(STOP_Y).toBe(3.4);
    expect(STOP_FADE).toBeGreaterThan(0);
    expect(STOP_FADE).toBeLessThan(1);
    const stop = new THREE.Color(STOP_INK.lit);
    const red = new THREE.Color(RED.lit);
    const green = new THREE.Color(GREEN.lit);
    const ground = new THREE.Color(GROUND_LIT);
    // the hex rounds the linear mix to 8 bits a channel
    const mix = red.clone().lerp(ground, STOP_FADE);
    for (const c of ['r', 'g', 'b'] as const) expect(Math.abs(stop[c] - mix[c])).toBeLessThan(0.006);
    // still red: its hue is the outcome red's (r the largest channel), only lighter
    expect(stop.r).toBeGreaterThan(stop.g);
    expect(stop.r).toBeGreaterThan(stop.b);
    // lighter than the target's green and than the full red, against the ground's paper
    const dGround = (c: THREE.Color) => Math.abs(lStar(ground) - lStar(c));
    expect(dGround(stop)).toBeLessThan(dGround(green));
    expect(dGround(stop)).toBeLessThan(dGround(red));
    // the stop ribbons are still drawn, at y 3.4, both sides
    const t = createFinishTapes(NO_MATS);
    t.setRaise(1);
    expect(t.state().stopY).toBeCloseTo(STOP_Y, 9);
    t.dispose();
  });
});
