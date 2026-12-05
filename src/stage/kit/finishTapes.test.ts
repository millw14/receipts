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
  FLASH_K, HI_WORLD, POLE_EDGES, POLE_LINE_PX, POLE_LIT, POLE_X, TARGET_Y, Z0, Z1, createFinishTapes, spentFold,
} from './finishTapes';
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
  it('is one InstancedMesh of 66 and nothing else that draws', () => {
    // 34 until kitB6: + 32 pole edges (ERRATA 2026-12-04 22:20, the poles' 1.5 px outline),
    // which ride the same draw.
    const t = createFinishTapes(NO_MATS);
    expect(meshesOf(t.root)).toHaveLength(1);
    expect(drawables(t.root)).toHaveLength(1);
    expect(t.outlines).toBeNull();
    expect(t.state().instances).toBe(34 + 4 * POLE_EDGES);
    expect(meshesOf(t.root)[0].count).toBe(66);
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
    const red = new THREE.Color(RED.shade);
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
    // The stop ribbons never flash: standIn → red by the same 0.5.
    mesh.getColorAt(8, got);
    close(got, standIn.clone().lerp(new THREE.Color(RED.lit), 0.5));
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
