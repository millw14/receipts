/**
 * src/stage/materials/finish.test.ts — mat4's shader-side rulings, pinned in node. Owner `mat`.
 *
 * These read the shader SOURCE: what a frame looks like is measured in the browser (the lane's
 * stills and instruments), what must not silently change is pinned here.
 */
import { describe, expect, it } from 'vitest';
import {
  GRAIN_FAR_END, GRAIN_FAR_START, GRAIN_GRAZE_END, GRAIN_GRAZE_START, GRAIN_SHEET, GRAIN_SHEET_BUCKET,
  GRAIN_SHEET_SKIP, INKPAPER_FRAG, STIPPLE_FALLOFF, STIPPLE_FRINGE_CSS,
} from './inkpaper.glsl';
import { DEPTH_PULL, outlineMaterial, WIDTH } from './EdgeLines';
import { createGroundMaterial } from './GroundMaterial';
import { createInkPaperMaterial } from './InkPaperMaterial';
import { silhouetteMaterial } from './Silhouette';

describe('the sheet grain (ERRATA 01:12)', () => {
  it('leaves ERRATA 01:17 (3) alone: the world grain still fades 6 -> 14', () => {
    expect([GRAIN_GRAZE_START, GRAIN_GRAZE_END]).toEqual([6, 14]);
    expect(GRAIN_SHEET).toBe(1.27);
  });

  it('is the complement of the world grain\'s fade', () => {
    expect(INKPAPER_FRAG).toContain('* sqrt(max(1.0 - graze * graze, 0.0))');
    expect(INKPAPER_FRAG).toContain('g = graze * g + sheetK * gs;');
  });

  it('is read at the SURFACE point, never on the direction from the lens (mat4 polish)', () => {
    // The first build's coordinate was normalize(vWorld - cameraPosition): the grain slid over
    // the print under every camera translation. Every tap now takes the world point.
    expect(INKPAPER_FRAG).not.toContain('sheetDir');
    expect(INKPAPER_FRAG).not.toMatch(/dFd[xy]\(\s*normalize\(\s*vWorld - cameraPosition/);
    const taps = INKPAPER_FRAG.match(/sheetLevel\(sp, sx, sy, th, /g) ?? [];
    expect(taps.length).toBe(4);                    // 2 depth octaves x 2 stretch octaves
    for (const plane of ['sp = vWorld.xz;', 'sp = vWorld.zy;', 'sp = vWorld.xy;']) {
      expect(INKPAPER_FRAG).toContain(plane);
    }
    // The camera sets only the crossfade weights: the direction and the stretch are quantised.
    expect(INKPAPER_FRAG).toContain('float kk = floor(kap);');
    expect(INKPAPER_FRAG).toMatch(/float n = ceil\(PI \* exp2\(k\) \/ [0-9.]+\);/);
    expect(GRAIN_SHEET_BUCKET).toBe(1);
  });

  it('re-tiles every tap: no bare repeat of the tile (mat4 polish 2)', () => {
    // A plain repeat put one tile period on screen and one tile row on each screen row wherever
    // the lens looked down a bucket's axis: a weave with hairlines at K4, K7 and K0 (horizontal
    // autocorrelation 0.12-0.20 at the tile's lag; under 0.05 re-tiled). The tap goes through
    // the world grain's hex re-tiling, and nothing else in the sheet path fetches the tile.
    const tap = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float sheetTap('), INKPAPER_FRAG.indexOf('float sheetLevel('));
    expect(tap).toContain('return grainPlane(q, qx, qy, salt);');
    expect(tap).not.toContain('textureGrad(');
    const level = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float sheetLevel('), INKPAPER_FRAG.indexOf('One PCF shadow lookup'));
    expect(level).not.toContain('textureGrad(');
    // One salt per (level, bucket), so two buckets never read the same patch offsets.
    expect(level).toContain('base + uint(ja)');
    expect(level).toContain('base + uint(jb)');
  });

  it('skips a tap only where it is under 3 % of the blend', () => {
    expect(GRAIN_SHEET_SKIP).toBeGreaterThan(0);
    expect(GRAIN_SHEET_SKIP).toBeLessThanOrEqual(0.03);
    expect(INKPAPER_FRAG).toContain(`if (wt * (1.0 - w) >= ${GRAIN_SHEET_SKIP.toFixed(4)}) a = sheetTap(`);
    expect(INKPAPER_FRAG).toContain(`if (wt * w >= ${GRAIN_SHEET_SKIP.toFixed(4)})`);
  });

  it('fades out toward the horizon, past every K0 tape pixel', () => {
    // K0's nearest tape is squeezed 11.9:1 (GRAIN_SHEET's note) and must keep all of it.
    expect(GRAIN_FAR_START).toBeGreaterThan(11.9);
    expect(GRAIN_FAR_END).toBeGreaterThan(GRAIN_FAR_START);
    expect(INKPAPER_FRAG).toContain('* farK;');
  });

  it('keeps a facing surface on the 1b-d expression, term for term', () => {
    // gAmp is graze unless the sheet grain was read; the multiply is the old line with gAmp for graze.
    expect(INKPAPER_FRAG).toContain('float gAmp = graze;');
    expect(INKPAPER_FRAG).toMatch(/color \*= max\(1\.0 \+ [0-9.]+ \* uGrainK \* gAmp \* \(2\.0 \* g\), 0\.0\);/);
  });

  it('takes the surface point\'s derivatives outside the per-pixel branch', () => {
    const d = INKPAPER_FRAG.indexOf('vec3 sheetDx = dFdx(vWorld);');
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

  it('leave the fills where they are: no polygon offset on a fill or a hull (mat4 polish)', () => {
    // Stepping the fills back instead of pulling the lines was tried and withdrawn: it shifts
    // two fills against each other where they meet and took the lab's stipple-band accept (4a)
    // from 100 % to 91.39 % (EdgeLines.ts, DEPTH_PULL's note).
    const fills = [
      createInkPaperMaterial({ lit: '#ffffff' }),
      createInkPaperMaterial({ lit: '#ffffff', shade: '#000000' }),
      createGroundMaterial(),
      silhouetteMaterial(),
    ];
    for (const m of fills) expect(m.polygonOffset).toBe(false);
  });
});
