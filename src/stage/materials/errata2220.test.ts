/**
 * src/stage/materials/errata2220.test.ts — mat6's ruling from ERRATA 2026-12-04 22:20, "Fibre in
 * shade" (option (b)), pinned in node. Owner `mat`.
 *
 * Like errata1810.test.ts these read the shader SOURCE and the JS mirrors of its constants; the
 * band itself (≤ 140 % of the DOM paper at the same tone, by both of mat5's metrics) is measured
 * in the browser, and the numbers are in SHADE_GRAIN_OCTAVES's note in inkpaper.glsl.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  INKPAPER_FRAG, SHADE_GRAIN_GAIN, SHADE_GRAIN_GAIN_FLAT, SHADE_GRAIN_TONE_L,
} from './inkpaper.glsl';
import { GRAIN } from './InkPaperMaterial';

/** The shader's L* of a linear luminance, mirrored (CIE 1976, the same two branches). */
const lstar = (Y: number) => (Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.2963 * Y);
/** The shader's tone factor, mirrored. */
const toneK = (L: number) => Math.min(1, (SHADE_GRAIN_TONE_L + 16) / (Math.max(L, 0) + 16));
/** sRGB hex channel → linear. */
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lumOf = (hex: number) => 0.2126 * lin((hex >> 16) & 255) + 0.7152 * lin((hex >> 8) & 255) + 0.0722 * lin(hex & 255);

describe('ERRATA 2026-12-04 22:20: fibre in shade, option (b)', () => {
  it('ships the gain mat5 named for option (b), and the tone law\'s reference at the K0 printer face', () => {
    expect(SHADE_GRAIN_GAIN).toBe(0.62);
    expect(SHADE_GRAIN_GAIN_FLAT).toBe(0.3);                 // the ground and grazing faces are not re-ruled
    // L_ref is the K0 printer face's shade (measured L* 22.2): the four ruled faces sit at 22.2-29.
    expect(SHADE_GRAIN_TONE_L).toBe(22);
  });

  it('scales only the FACING shade gain by the tone law, so lit paper and the ground are untouched', () => {
    expect(INKPAPER_FRAG).toContain('float toneY = dot(color, vec3(0.2126, 0.7152, 0.0722));');
    expect(INKPAPER_FRAG).toContain('float toneL = toneY > 0.008856 ? 116.0 * pow(toneY, 1.0 / 3.0) - 16.0 : 903.2963 * toneY;');
    expect(INKPAPER_FRAG).toContain(`float toneK = min(1.0, ${(SHADE_GRAIN_TONE_L + 16).toFixed(4)} / (max(toneL, 0.0) + 16.0));`);
    // shadeK 0 => mix(1.0, x, 0.0) = 1.0 exactly; faceK 0 (GROUND) => the FLAT gain, no toneK.
    expect(INKPAPER_FRAG).toContain(
      `float shadeGain = mix(1.0, mix(${SHADE_GRAIN_GAIN_FLAT.toFixed(4)}, ${SHADE_GRAIN_GAIN.toFixed(4)} * toneK, faceK), shadeK);`,
    );
    expect(INKPAPER_FRAG.split('float toneK = ').length).toBe(2);
  });

  it('reads the tone of the colour the grain multiplies: after the glow and unlit mixes, before the grain', () => {
    const unlit = INKPAPER_FRAG.indexOf('color = mix(color, lit_lin, uUnlit);');
    const tone = INKPAPER_FRAG.indexOf('float toneY = dot(color,');
    const grain = INKPAPER_FRAG.indexOf('color *= max(1.0 + ');
    expect(unlit).toBeGreaterThan(0);
    expect(tone).toBeGreaterThan(unlit);
    expect(grain).toBeGreaterThan(tone);
    // Nothing writes `color` between the tone read and the grain multiply.
    expect(INKPAPER_FRAG.slice(tone, grain)).not.toMatch(/\bcolor\s*(\*|\+|-)?=[^=]/);
  });

  it('mirrors CIE L* with continuous branches, and the world ink reads L* 26.9', () => {
    expect(lstar(0.008856)).toBeCloseTo(903.2963 * 0.008856, 2);
    expect(Math.abs(lstar(0.0088561) - lstar(0.0088559))).toBeLessThan(1e-3);
    expect(lstar(lumOf(0x3e2f8f))).toBeCloseTo(26.85, 1);   // #3E2F8F, the world ink
    expect(lstar(1)).toBeCloseTo(100, 6);
  });

  it('never RAISES the gain: a face at or under L_ref keeps the multiplicative fibre', () => {
    for (const L of [0, 5, 10, 14, 20, 22]) expect(toneK(L)).toBe(1);
    for (let L = 22.5; L <= 100; L += 2.5) {
      expect(toneK(L)).toBeLessThan(1);
      expect(toneK(L)).toBeGreaterThan(0);
    }
  });

  it('takes the 3a faces\' tone excess off: (L + 16) is the whole of it', () => {
    // At one gain the 3a board (L* 28.8) read 1.144x (A) / 1.171x (B) the K0 printer (22.2) against
    // the DOM; the multiplicative law predicts (28.8 + 16) / (22.2 + 16) = 1.173.
    expect((28.8 + 16) / (22.2 + 16)).toBeCloseTo(1.173, 3);
    // The law takes the board to the K0 printer's footing within 2 %: toneK(28.8) / toneK(22.2).
    expect(toneK(28.8) / toneK(22.2)).toBeCloseTo((22.2 + 16) / (28.8 + 16), 1);
    expect(toneK(28.8)).toBeCloseTo(38 / 44.8, 6);
  });
});

describe('ERRATA 2026-12-04 22:20: the Caller\'s sweater matches the printer face', () => {
  it('carries the printer face\'s shade fibre onto her lit sweater, at the measured 0.18', () => {
    expect(GRAIN.sweater).toBe(0.18);
    expect(GRAIN.sweater).toBeLessThan(GRAIN.clean);
    // The printer's own shade fibre at the sweater's lit tone (#443493, L* 28.9):
    const L = lstar(lumOf(0x443493));
    expect(L).toBeCloseTo(28.88, 1);
    const carried = GRAIN.clean * SHADE_GRAIN_GAIN * toneK(L);
    expect(Math.abs(GRAIN.sweater / carried - 1)).toBeLessThan(0.1);
    // The other figure rows are not re-ruled.
    expect(GRAIN.figure).toBe(1);
  });
});
