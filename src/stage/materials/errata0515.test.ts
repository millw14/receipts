/**
 * src/stage/materials/errata0515.test.ts — mat7's rows of ERRATA 2026-12-05 05:15, pinned in node.
 * Owner `mat`.
 *
 * Like errata1810 / errata2220 these read the shader SOURCE and the JS mirrors of its constants.
 * The accepts themselves (≤ 4 L* per frame on every +Z face across 3a; the Caller's trousers as
 * quiet as the printer face) are measured in the browser, and the numbers are in the notes on
 * BACK_BLEND_LO (inkpaper.glsl.ts) and GRAIN.trousers (InkPaperMaterial.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  BACK_BLEND_HI, BACK_BLEND_LO, BACK_FLAT_HI, BACK_FLAT_LO, INKPAPER_FRAG, TERMINATOR,
} from './inkpaper.glsl';
import { GRAIN } from './InkPaperMaterial';

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The shader's `back` on a flat face (flatK 1), mirrored. */
const backFlat = (ndl: number) => 1 - smoothstep(BACK_BLEND_LO, BACK_BLEND_HI, ndl);
/** The shader's luminance-even glow weight, mirrored (float64). */
const glowBack = (back: number, yFace: number, yGlow: number) => {
  if (!(back > 0 && back < 1)) return back;
  const cr = (1 - back) * Math.cbrt(yFace) + back * Math.cbrt(yGlow);
  return Math.abs(yGlow - yFace) > 1e-5 ? Math.min(1, Math.max(0, (cr ** 3 - yFace) / (yGlow - yFace))) : back;
};
const lstar = (Y: number) => (Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.2963 * Y);

describe('ERRATA 2026-12-05 05:15: +Z panel pop at 3a', () => {
  it('blends back over N·L ±0.10 and finishes before the terminator opens', () => {
    expect([BACK_BLEND_LO, BACK_BLEND_HI]).toEqual([-0.1, 0.1]);
    // Past HI a +Z face is on the sun side with back exactly 0, so the lit flip (TERMINATOR) and
    // the backface blend never overlap: they are two separate events on the clock.
    expect(BACK_BLEND_HI).toBeLessThan(TERMINATOR);
    expect(backFlat(BACK_BLEND_LO)).toBe(1);
    expect(backFlat(BACK_BLEND_HI)).toBe(0);
    expect(backFlat(0)).toBeCloseTo(0.5, 12);
  });

  it('keeps the binary step on curved faces and blends only flat ones', () => {
    expect(INKPAPER_FRAG).toContain(
      `float flatK = 1.0 - smoothstep(${BACK_FLAT_LO.toExponential(2)}, ${BACK_FLAT_HI.toExponential(2)}, fwidth(ndl));`);
    expect(INKPAPER_FRAG).toContain(
      `float back  = mix(1.0 - step(0.0, ndl), 1.0 - smoothstep(${BACK_BLEND_LO.toFixed(4)}, ${BACK_BLEND_HI.toFixed(4)}, ndl), flatK);`);
    expect(BACK_FLAT_LO).toBeLessThan(BACK_FLAT_HI);
    // The old binary line is gone: nothing else in the program reads a second `back`.
    expect(INKPAPER_FRAG).not.toContain('float back = 1.0 - step(0.0, ndl);');
  });

  it('gates the glow luminance-even, and spares the print as before', () => {
    expect(INKPAPER_FRAG).toContain('float glowBack = back;');
    expect(INKPAPER_FRAG).toContain('if (uGlow > 0.0 && back > 0.0 && back < 1.0) {');
    expect(INKPAPER_FRAG).toContain('color = mix(color, uGlowColor, uGlow * glowBack * (1.0 - inkCov));');
    expect(INKPAPER_FRAG).not.toContain('color = mix(color, uGlowColor, uGlow * back * (1.0 - inkCov));');
  });

  it('leaves every fully backlit or fully lit face on the binary answer, bit for bit', () => {
    // back 0 and 1 skip the branch: the weight IS back, so K0's hero header (back exactly 1) and
    // every sun-side face are unchanged.
    for (const yFace of [0.002, 0.05, 0.3]) for (const b of [0, 1]) expect(glowBack(b, yFace, 0.95)).toBe(b);
  });

  it('walks the paper\'s L* evenly with back between shade and glow', () => {
    // Tape paper in shade (≈ L* 22) toward the glow #FDFBF4 (≈ L* 98.6): the composite's L* is
    // linear in back, so equal steps of back are equal steps of L*.
    const yFace = 0.0352, yGlow = 0.9629;
    const L0 = lstar(yFace), L1 = lstar(yGlow);
    for (const b of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const w = glowBack(b, yFace, yGlow);
      const L = lstar(yFace + (yGlow - yFace) * w);
      expect(L).toBeCloseTo(L0 + (L1 - L0) * b, 6);
    }
    // A plain linear weight would spend almost half the swing in the first quarter of back.
    const lin = lstar(yFace + (yGlow - yFace) * 0.25);
    expect((lin - L0) / (L1 - L0)).toBeGreaterThan(0.45);
  });
});

describe('ERRATA 2026-12-05 05:15: figure mottle beyond the sweater', () => {
  it('ships the trousers factor measured against the printer face', () => {
    expect(GRAIN.trousers).toBe(0.11);
    expect(GRAIN.trousers).toBeLessThan(GRAIN.sweater);
    expect(GRAIN.trousers).toBeLessThan(GRAIN.figure);
  });
});
