/**
 * src/stage/materials/GroundMaterial.test.ts — the ground variant's contract, in node. Owner `mat`.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createInkPaperMaterial, inkPaperShaderStats, resetInkPaperRegistry } from './InkPaperMaterial';
import { GROUND_CLIP, GROUND_FADE, GROUND_FAR, GROUND_GRID, GROUND_LIT, createGroundMaterial, groundFade } from './GroundMaterial';
import { INKPAPER_FRAG } from './inkpaper.glsl';

describe('the ground variant (ERRATA 04:38 (c))', () => {
  it('is InkPaper with one more define, not a patched copy', () => {
    resetInkPaperRegistry();
    const plain = createInkPaperMaterial({ lit: GROUND_LIT });
    const ground = createGroundMaterial();
    expect(ground.fragmentShader).toBe(plain.fragmentShader);
    expect(ground.vertexShader).toBe(plain.vertexShader);
    expect(ground.defines).toEqual({ GROUND: '' });
    expect(ground.onBeforeCompile.toString()).toBe(plain.onBeforeCompile.toString());
    // Counted honestly: a second program, by its define set.
    expect(inkPaperShaderStats().variants).toBe(2);
    resetInkPaperRegistry();
  });

  it('carries DESIGN §1.3\'s values', () => {
    const g = createGroundMaterial();
    const lin = (hex: string) => new THREE.Color(hex);
    expect((g.uniforms.uLit.value as THREE.Color).equals(lin(GROUND_LIT))).toBe(true);
    expect((g.uniforms.uGridTint.value as THREE.Color).equals(lin(GROUND_GRID.tint))).toBe(true);
    expect((g.uniforms.uGroundFar.value as THREE.Color).equals(lin(GROUND_FAR))).toBe(true);
    expect(g.uniforms.uGridPitch.value).toBe(1.6);
    expect(g.uniforms.uGridR.value).toBe(0.05);
    expect((g.uniforms.uGroundFade.value as THREE.Vector2).toArray()).toEqual([GROUND_FADE.start, GROUND_FADE.end]);
  });

  it('fits the fade to the far plane (ERRATA 01:18 (b)), and guards the plane itself', () => {
    expect(groundFade(420)).toEqual({ start: 120, end: 250 });
    for (const far of [160, 240, 260, 300, 420, 520, 620]) {
      const f = groundFade(far);
      expect(f.end).toBeLessThanOrEqual(0.94 * far + 1e-9);
      expect(f.start).toBeLessThan(f.end);
    }
    const g = createGroundMaterial();
    // Before the first setFar the guard is off: no far plane is known.
    expect((g.uniforms.uGroundClip.value as THREE.Vector2).x).toBeGreaterThan(1e6);
    g.setFar(160);
    expect((g.uniforms.uGroundFade.value as THREE.Vector2).toArray()).toEqual([72, 150.39999999999998]);
    expect((g.uniforms.uGroundClip.value as THREE.Vector2).toArray()).toEqual([GROUND_CLIP.start * 160, GROUND_CLIP.end * 160]);
  });

  it('fades along the ground, not by eye distance (ERRATA 01:18 (a))', () => {
    const block = INKPAPER_FRAG.slice(INKPAPER_FRAG.lastIndexOf('#ifdef GROUND'));
    expect(block).toContain('length(vWorld.xz - cameraPosition.xz)');
    // Every ground term sits inside the define: a prop's program never pays for it.
    const outside = INKPAPER_FRAG.split('#ifdef GROUND').map((s, i) => (i === 0 ? s : s.slice(s.indexOf('#endif')))).join('');
    expect(outside).not.toMatch(/uGroundFa|uGrid/);
  });
});
