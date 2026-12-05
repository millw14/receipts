/**
 * src/stage/materials/errata0515.test.ts — mat7's rows of ERRATA 2026-12-05 05:15, pinned in node.
 * Owner `mat`.
 *
 * Like errata1810 / errata2220 these read the shader SOURCE and the JS mirrors of its constants.
 * The accepts themselves (the +Z faces across 3a; the Caller's trousers, hood, shoes and earcups)
 * are measured in the browser, and the numbers are in the notes on BACK_BLEND_LO and
 * GLOW_HUE_POW (inkpaper.glsl.ts) and GRAIN.trousers (InkPaperMaterial.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  BACK_BLEND_HI, BACK_BLEND_LO, BACK_FLAT_HI, BACK_FLAT_LO, BACK_LEVEL_HI, BACK_LEVEL_LO, GLOW_HUE_POW,
  INKPAPER_FRAG, TERMINATOR,
} from './inkpaper.glsl';
import { GRAIN } from './InkPaperMaterial';
import { sunDirectionAt } from '../camera/light';

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The shader's `back` on a flat face (flatK 1), mirrored. */
const backFlat = (ndl: number) => 1 - smoothstep(BACK_BLEND_LO, BACK_BLEND_HI, ndl);
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lin = (hex: string): V3 => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as V3;
const lumY = (c: V3) => dot(c, [0.2126, 0.7152, 0.0722]);
const lstar = (Y: number) => (Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.2963 * Y);
/** The shader's linToOklab / oklabToLin, mirrored (float64). */
const toLab = (c: V3): V3 => {
  const l = [dot(c, [0.4122214708, 0.5363325363, 0.0514459929]), dot(c, [0.2119034982, 0.6806995451, 0.1073969566]), dot(c, [0.0883024619, 0.2817188376, 0.6299787005])].map((x) => Math.cbrt(Math.max(x, 0))) as V3;
  return [dot(l, [0.2104542553, 0.7936177850, -0.0040720468]), dot(l, [1.9779984951, -2.4285922050, 0.4505937099]), dot(l, [0.0259040371, 0.7827717662, -0.8086757660])];
};
const toLin = (L: V3): V3 => {
  const m = [L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2], L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2], L[0] - 0.0894841775 * L[1] - 1.2914855480 * L[2]].map((x) => x * x * x) as V3;
  return [dot(m, [4.0767416621, -3.3077115913, 0.2309699292]), dot(m, [-1.2684380046, 2.6097574011, -0.3413193965]), dot(m, [-0.0041960863, -0.7034186147, 1.7076147010])].map((x) => Math.max(x, 0)) as V3;
};
/** The shader's glow composite on bare paper (uGlow 1, inkCov 0), mirrored: back 0 / 1 take the plain mix. */
const glowed = (face: V3, glow: V3, back: number): V3 => {
  if (!(back > 0 && back < 1)) return face.map((x, k) => x * (1 - back) + glow[k] * back) as V3; // GLSL mix()
  const a = toLab(face), g = toLab(glow), w = back ** GLOW_HUE_POW;
  return toLin([a[0] + (g[0] - a[0]) * back, a[1] + (g[1] - a[1]) * w, a[2] + (g[2] - a[2]) * w]);
};
const chroma = (c: V3) => { const l = toLab(c); return Math.hypot(l[1], l[2]); };
const hue = (c: V3) => { const l = toLab(c); return ((Math.atan2(l[2], l[1]) * 180) / Math.PI + 360) % 360; };

describe('ERRATA 2026-12-05 05:15: +Z panel pop at 3a', () => {
  it('blends back over N·L [−0.04, 0.10] and finishes before the terminator opens', () => {
    expect([BACK_BLEND_LO, BACK_BLEND_HI]).toEqual([-0.04, 0.1]);
    // Past HI a +Z face is on the sun side with back exactly 0, so the lit flip (TERMINATOR) and
    // the backface blend never overlap: they are two separate events on the clock.
    expect(BACK_BLEND_HI).toBeLessThan(TERMINATOR);
    expect(backFlat(BACK_BLEND_LO)).toBe(1);
    expect(backFlat(BACK_BLEND_HI)).toBe(0);
  });

  it('holds every +Z face fully backlit on K2\'s and 3a\'s held frames, and fully turned by the walk', () => {
    // ERRATA 2026-12-04 22:20 'Colour pop': never across a held frame. A +Z face's N·L is the sun
    // direction's z (light.ts). 2b runs from T 17.7 and 3a's still hold-in to T 21.15 (its move
    // leaves at 21.15 on desktop, 21.11 on mobile): back is EXACTLY 1 on every one of those frames,
    // so the panel's glow, the gate, the board and the printer face cannot change while the camera
    // stands. The whole blend lands on the 3a move, before the +Z walk (T 22.0 – 23.3).
    for (let i = 0; i <= 345; i += 1) {
      const T = 17.7 + i * 0.01;
      expect(backFlat(sunDirectionAt(T).z), `T ${T.toFixed(2)}`).toBe(1);
    }
    // The blend's end is read off the clock (r8 integration: on cam7's light.ts it lands at
    // T ~22.2, so a literal 22.0 start failed the merged tree). It must land on 3a's move
    // (T 21.15 – 23.4), and from there through the +Z walk's end (T 23.3) back is exactly 0.
    let done = NaN;
    for (let i = 0; i <= 225; i += 1) {
      const T = 21.15 + i * 0.01;
      if (backFlat(sunDirectionAt(T).z) === 0) { done = T; break; }
    }
    expect(done, 'the +Z blend ends on the 3a move').toBeLessThan(22.5);
    for (let T = done; T <= 23.3 + 1e-9; T += 0.05) {
      expect(backFlat(sunDirectionAt(T).z), `T ${T.toFixed(2)}`).toBe(0);
    }
  });

  it('keeps the binary step on curved faces and blends only flat ones', () => {
    expect(INKPAPER_FRAG).toContain(
      `float flatK = (1.0 - smoothstep(${BACK_FLAT_LO.toExponential(2)}, ${BACK_FLAT_HI.toExponential(2)}, fwidth(ndl)))`);
    expect(INKPAPER_FRAG).toContain(
      `float back  = mix(1.0 - step(0.0, ndl), 1.0 - smoothstep(${BACK_BLEND_LO.toFixed(4)}, ${BACK_BLEND_HI.toFixed(4)}, ndl), flatK);`);
    expect(BACK_FLAT_LO).toBeLessThan(BACK_FLAT_HI);
    // The old binary line is gone: nothing else in the program reads a second `back`.
    expect(INKPAPER_FRAG).not.toContain('float back = 1.0 - step(0.0, ndl);');
  });

  it('keeps the binary step on near-level faces: the blend is for faces that stand', () => {
    // mat7 verifier r1 NIT: K0's low sun (elevation 8.2°) puts the printer roof's top facets at
    // N·L ∈ (0, 0.10), inside the band; faceted, so fwidth(N·L) is 0 and the flatness gate passes
    // them. The level gate multiplies flatK, so a face within ~18° of level takes the step exactly.
    expect(INKPAPER_FRAG).toContain(
      `* (1.0 - smoothstep(${BACK_LEVEL_LO.toFixed(4)}, ${BACK_LEVEL_HI.toFixed(4)}, abs(N.y)));`);
    expect(BACK_LEVEL_LO).toBeLessThan(BACK_LEVEL_HI);
    const levelK = (ny: number) => 1 - smoothstep(BACK_LEVEL_LO, BACK_LEVEL_HI, Math.abs(ny));
    // Every +Z face the 3a row measures stands (N.y ≈ 0): the gate is exactly 1 there, so the
    // panel, gate legs, board and printer face blend as before.
    for (const ny of [0, 0.1, -0.3, 0.5, BACK_LEVEL_LO]) expect(levelK(ny)).toBe(1);
    // The roof's top facets at K0: N·L ∈ (0, 0.10) for θ 2.6–8.5° off level (N.y ≥ 0.989) → the step exactly.
    const sun = sunDirectionAt(0);
    for (const deg of [3, 5, 8]) {
      const th = (deg * Math.PI) / 180;
      const n: V3 = [0, Math.cos(th), Math.sin(th)];
      const ndl = dot(n, [sun.x, sun.y, sun.z]);
      expect(ndl, `θ ${deg}`).toBeGreaterThan(0); // inside the band on the sun side: the case the gate is for
      expect(ndl, `θ ${deg}`).toBeLessThan(BACK_BLEND_HI);
      expect(levelK(n[1]), `θ ${deg}`).toBe(0);
    }
  });

  it('walks the partial frames in OKLab and spares the print as before', () => {
    expect(GLOW_HUE_POW).toBe(2);
    expect(INKPAPER_FRAG).toContain('float glowBack = back;');
    expect(INKPAPER_FRAG).toContain('if (uGlow > 0.0 && back > 0.0 && back < 1.0) {');
    expect(INKPAPER_FRAG).toContain(`mix(labFace.yz, labGlow.yz, pow(back, ${GLOW_HUE_POW.toFixed(4)}))`);
    expect(INKPAPER_FRAG).toContain('color = mix(color, glowTo, uGlow * (1.0 - inkCov));');
    // back 0 and 1 keep the old composite, and the shade fibre still reads the glow's weight.
    expect(INKPAPER_FRAG).toContain('color = mix(color, uGlowColor, uGlow * glowBack * (1.0 - inkCov));');
    expect(INKPAPER_FRAG).toContain('max(uGlow * glowBack * (1.0 - inkCov), cutK)');
  });

  it('leaves every fully backlit or fully lit face on the binary answer, bit for bit', () => {
    // back 0 and 1 skip the branch, so K0's hero header (back exactly 1) and every sun-side face
    // are the old mix exactly.
    const glow = lin('#FDFBF4');
    for (const face of [lin('#605A89'), lin('#3E2F8F'), lin('#F3F0E8')]) {
      expect(glowed(face, glow, 0)).toEqual(face);
      expect(glowed(face, glow, 1)).toEqual(glow);
    }
  });

  it('walks the paper\'s L* evenly with back, and leans violet, not grey, on the way', () => {
    // The TRADE CALL panel at 1440 (V 7.30, df2167e + this row): its shade is #605A89, L* 40.6,
    // OKLCh C 0.074 at h 289; the glow #FDFBF4 is L* 98.6, C 0.009 at h 94.
    const face = lin('#605A89'), glow = lin('#FDFBF4');
    const L0 = lstar(lumY(face)), L1 = lstar(lumY(glow)), C0 = chroma(face), h0 = hue(face);
    let prev = L0;
    for (let i = 1; i < 20; i += 1) {
      const b = i / 20, c = glowed(face, glow, b), L = lstar(lumY(c));
      // Lightness by back: within 0.25 L* of the straight walk, so equal steps of back are equal
      // steps of L* (the 4 L* per frame accept reads L*), and monotone.
      expect(Math.abs(L - (L0 + (L1 - L0) * b)), `b ${b}`).toBeLessThan(0.25);
      expect(L).toBeGreaterThan(prev);
      prev = L;
      // In gamut: nothing is clipped on the way.
      for (const x of toLin(toLab(c))) expect(x).toBeLessThanOrEqual(1);
      // The violet holds: hue within 6° of the shade's while back ≤ 0.8.
      if (b <= 0.8) expect(Math.abs(hue(c) - h0), `b ${b}`).toBeLessThan(6);
    }
    // At the middle of the walk (L* 69.5) the sheet keeps ~72 % of the shade's chroma; a straight
    // mix in linear light at the same L* (the r6 composite's path) keeps 28 %: the grey card.
    expect(chroma(glowed(face, glow, 0.5))).toBeGreaterThan(0.65 * C0);
    const Lmid = (L0 + L1) / 2;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i += 1) { const m = (lo + hi) / 2; if (lstar(lumY(face.map((x, k) => x * (1 - m) + glow[k] * m) as V3)) < Lmid) lo = m; else hi = m; }
    expect(chroma(face.map((x, k) => x * (1 - lo) + glow[k] * lo) as V3)).toBeLessThan(0.35 * C0);
  });
});

describe('ERRATA 2026-12-05 05:15: figure mottle beyond the sweater', () => {
  it('ships the trousers factor measured against the printer face', () => {
    expect(GRAIN.trousers).toBe(0.11);
    expect(GRAIN.trousers).toBeLessThan(GRAIN.sweater);
    expect(GRAIN.trousers).toBeLessThan(GRAIN.figure);
  });
});
