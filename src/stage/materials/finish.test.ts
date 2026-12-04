/**
 * src/stage/materials/finish.test.ts — mat4's three shader-side rulings, pinned in node. Owner `mat`.
 *
 * These read the shader SOURCE: what a frame looks like is measured in the browser (the lane's
 * stills and instruments), what must not silently change is pinned here.
 */
import { describe, expect, it } from 'vitest';
import {
  GRAIN_GRAZE_END, GRAIN_GRAZE_START, GRAIN_SHEET, INKPAPER_FRAG, STIPPLE_FALLOFF, STIPPLE_FRINGE_CSS,
} from './inkpaper.glsl';
import { DEPTH_PULL, outlineMaterial, WIDTH } from './EdgeLines';

describe('the sheet grain (ERRATA 01:12)', () => {
  it('leaves ERRATA 01:17 (3) alone: the world grain still fades 6 -> 14', () => {
    expect([GRAIN_GRAZE_START, GRAIN_GRAZE_END]).toEqual([6, 14]);
    expect(GRAIN_SHEET).toBe(1);
  });

  it('is the complement of the world grain\'s fade, read on the direction from the lens', () => {
    expect(INKPAPER_FRAG).toContain('vec3 sheetDir = normalize(vWorld - cameraPosition);');
    expect(INKPAPER_FRAG).toContain('* sqrt(max(1.0 - graze * graze, 0.0));');
    expect(INKPAPER_FRAG).toContain('g = graze * g + sheetK * gs;');
  });

  it('keeps a facing surface on the 1b-d expression, term for term', () => {
    // gAmp is graze unless the sheet grain was read; the multiply is the old line with gAmp for graze.
    expect(INKPAPER_FRAG).toContain('float gAmp = graze;');
    expect(INKPAPER_FRAG).toMatch(/color \*= max\(1\.0 \+ [0-9.]+ \* uGrainK \* gAmp \* \(2\.0 \* g\), 0\.0\);/);
  });

  it('takes the lens direction\'s derivatives outside the per-pixel branch', () => {
    const d = INKPAPER_FRAG.indexOf('vec3 sheetDx = dFdx(sheetDir);');
    const branch = INKPAPER_FRAG.indexOf('if (sheetK > 0.001) {');
    expect(d).toBeGreaterThan(0);
    expect(branch).toBeGreaterThan(d);
    expect(INKPAPER_FRAG.slice(branch)).not.toMatch(/dFd[xy]\(/);
  });
});

describe('the stipple fringe (ERRATA 21:24, 01:18 (a))', () => {
  it('keeps its reach and thins by the cube of the weight', () => {
    expect(STIPPLE_FRINGE_CSS).toBe(8);
    expect(STIPPLE_FALLOFF).toBe(3);
    expect(INKPAPER_FRAG).toContain('pow(w, 3.0)');
  });
});

describe('outlines (ERRATA 23:39 (a))', () => {
  it('are pulled toward the lens along the view ray, every width', () => {
    for (const w of [WIDTH.prop, WIDTH.figure, WIDTH.plumb, WIDTH.slip]) {
      const m = outlineMaterial(w);
      expect(m.uniforms.depthPull.value).toBe(DEPTH_PULL);
      expect(m.vertexShader).toContain('uniform float depthPull;');
      // The clip position is scaled as a whole (xy, z about the projection's offset, w): the
      // point keeps its place on screen.
      expect(m.vertexShader).toContain('clip.xy *= pull;');
      expect(m.vertexShader).toContain('clip.w *= pull;');
    }
    // A clone (kitB's candle wicks clone the shared material) keeps the pull.
    expect(outlineMaterial(WIDTH.prop).clone().uniforms.depthPull.value).toBe(DEPTH_PULL);
  });
});
