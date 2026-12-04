/**
 * src/stage/materials/instanceInk.test.ts — the per-instance ink contract (ERRATA 2026-12-04
 * 04:37). Owner `mat`.
 *
 * The picture is proved in the lab (`/dev/stage?world=matlab&strip=1|2`, `__matlab.strip()`);
 * these pin the parts a kit owner builds on and a renderer cannot report: which define each
 * shader STAGE keys on, what `setInstanceInk` writes, and that the lines other owners patch by
 * string are still there.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  INSTANCE_INK_ATTRIBUTE, createInkPaperMaterial, createMats, setInstanceInk,
} from './InkPaperMaterial';
import { INKPAPER_FRAG, INKPAPER_VERT } from './inkpaper.glsl';

describe('per-instance ink', () => {
  it('keys the vertex stage on USE_INSTANCING_COLOR and the fragment stage on USE_COLOR', () => {
    // three writes USE_INSTANCING_COLOR into the VERTEX prefix only; the fragment prefix gets
    // USE_COLOR. A fragment #ifdef USE_INSTANCING_COLOR compiles and silently never runs.
    expect(INKPAPER_VERT).toContain('vInstLit *= instanceColor;');
    expect(INKPAPER_FRAG).not.toContain('USE_INSTANCING_COLOR');
    expect(INKPAPER_FRAG).toMatch(/#ifdef USE_COLOR\s+\/\/[^\n]*\n\s+lit_lin \*= vInstLit;/);
  });

  it('keeps the lines other owners patch by string', () => {
    // road's ground variant (until 04:38 (c) lands) and kitB's coarse dither cell.
    expect(INKPAPER_FRAG).toContain('vec3 lit_lin = uLit;');
    expect(INKPAPER_FRAG).toContain('if (bayer4(gl_FragCoord.xy) > uDither) discard;');
    expect(INKPAPER_FRAG).toContain('gl_FragColor = vec4(max(color, 0.0), 1.0);');
  });

  it('gives `instanced: true` its own define and its own cache entry', () => {
    const mats = createMats();
    const plain = mats.make({ lit: '#ffffff' });
    const inst = mats.make({ lit: '#ffffff', instanced: true });
    expect(inst).not.toBe(plain);
    expect(mats.make({ lit: '#ffffff', instanced: true })).toBe(inst);
    expect(plain.defines.INSTANCE_INK).toBeUndefined();
    expect(inst.defines.INSTANCE_INK).toBe('');
  });

  it('writes lit to instanceColor in linear RGB and needs no attribute on a plain material', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), createInkPaperMaterial({ lit: '#ffffff' }), 3);
    expect(mesh.instanceColor).toBeNull();
    setInstanceInk(mesh, 1, { lit: '#2F7F57' });
    const want = new THREE.Color('#2F7F57');
    expect(mesh.instanceColor).not.toBeNull();
    expect(mesh.instanceColor!.getX(1)).toBeCloseTo(want.r, 6);
    expect(mesh.instanceColor!.getY(1)).toBeCloseTo(want.g, 6);
    expect(mesh.instanceColor!.getZ(1)).toBeCloseTo(want.b, 6);
    expect(want.g).toBeLessThan(0x7f / 255);          // linear, not the sRGB byte
    expect(mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE)).toBeUndefined();
  });

  it('writes shade and dither to instanceInk, opaque until written', () => {
    const mat = createInkPaperMaterial({ lit: '#ffffff', shade: '#ffffff', instanced: true });
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, 4);
    setInstanceInk(mesh, 2, { lit: '#BE4A35', shade: '#6B2619', dither: 0.35 });
    const ink = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute;
    expect(ink.count).toBe(4);
    expect(ink.itemSize).toBe(4);
    const shade = new THREE.Color('#6B2619');
    expect(ink.getX(2)).toBeCloseTo(shade.r, 6);
    expect(ink.getY(2)).toBeCloseTo(shade.g, 6);
    expect(ink.getZ(2)).toBeCloseTo(shade.b, 6);
    expect(ink.getW(2)).toBeCloseTo(0.35, 6);
    for (const i of [0, 1, 3]) expect(ink.getW(i)).toBe(1);
    // A later write without a dither is opaque again, and keeps the attribute object.
    setInstanceInk(mesh, 2, { lit: '#BE4A35', shade: '#6B2619' });
    expect(mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE)).toBe(ink);
    expect(ink.getW(2)).toBe(1);
  });
});
