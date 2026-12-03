import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GRAIN_MEAN, GRAIN_SIGMA, GRAIN_SIZE, grainData } from './grain';
import { worleyData, worleyStats } from './worley';
import { STIPPLE_SPRAY_LO, STIPPLE_SPRAY_MEAN } from '../materials/inkpaper.glsl';

// The grain tile is generated at runtime (BUILD-PLAN §1 rule 6), so its levelling is the only
// thing between §1.7's "levelled to mean 0.5" and whatever the generator happens to emit.
describe('grain tile', () => {
  const g = grainData();

  it('is 256² and levelled to §1.7 mean 0.5 and σ 1/6 after quantisation', () => {
    expect(g.data.length).toBe(GRAIN_SIZE * GRAIN_SIZE);
    expect(Math.abs(g.mean - GRAIN_MEAN)).toBeLessThan(0.002);
    expect(Math.abs(g.sigma - GRAIN_SIGMA)).toBeLessThan(0.002);
    expect(g.clippedPct).toBeLessThan(0.1);
  });

  it('is deterministic (BUILD-PLAN §1 rule 7)', () => {
    expect(Buffer.from(grainData().data).equals(Buffer.from(g.data))).toBe(true);
  });

  it('is dark at the feature point: a bounded dark side and a sparse light tail', () => {
    // positive skew — the polarity grain.ts documents and the lab measured; the mirror flips it
    let hi = 0;
    let lo = 0;
    for (const v of g.data) {
      const z = (v / 255 - g.mean) / g.sigma;
      if (z > 2.5) hi += 1;
      if (z < -2.5) lo += 1;
    }
    expect(hi).toBeGreaterThan(0);
    expect(lo).toBe(0);
  });

  it('the high-pass removes the tile-scale component it exists to remove', () => {
    // variance of 64-texel (5-cell) block means, with and without the high-pass. Measured
    // 0.395 against 3.091 (0.13×); at 32 texels it is 0.64× and at 128 0.008×, so the cut sits
    // where GRAIN_HIGHPASS_CELLS puts it. It does NOT touch the tile's column means (67.5 vs
    // 70.8), which is why inkpaper.glsl.ts still needs its grazing fade.
    const blockVar = (d: Uint8Array) => {
      const B = 64;
      const means: number[] = [];
      for (let by = 0; by < GRAIN_SIZE; by += B) {
        for (let bx = 0; bx < GRAIN_SIZE; bx += B) {
          let s = 0;
          for (let y = by; y < by + B; y += 1) for (let x = bx; x < bx + B; x += 1) s += d[y * GRAIN_SIZE + x];
          means.push(s / (B * B));
        }
      }
      const m = means.reduce((a, b) => a + b, 0) / means.length;
      return means.reduce((a, b) => a + (b - m) ** 2, 0) / means.length;
    };
    const off = grainData({ highpassCells: 0 });
    expect(blockVar(g.data)).toBeLessThan(blockVar(off.data) / 4);
  });

  it('leaves the stipple Worley lattice byte-identical', () => {
    const sha = createHash('sha256').update(worleyData()).digest('hex');
    expect(sha.startsWith('230ce496')).toBe(true);
  });

  // The stipple's octave crossfade blends about this mean; a regenerated tile must move it too.
  it('pins STIPPLE_SPRAY_MEAN to the Worley tile it blends', () => {
    expect(STIPPLE_SPRAY_MEAN).toBeCloseTo(worleyStats(worleyData()).mean, 4);
  });

  // ERRATA 21:24's binary fringe maps its weight into the spray's own range from this floor;
  // a regenerated tile with a different low tail would shorten or lengthen the fringe.
  it('pins STIPPLE_SPRAY_LO to the Worley tile’s 0.5 % quantile', () => {
    const v = Array.from(worleyData(), (b) => b / 255).sort((a, b) => a - b);
    expect(STIPPLE_SPRAY_LO).toBeCloseTo(v[Math.floor(0.005 * v.length)], 3);
  });
});
