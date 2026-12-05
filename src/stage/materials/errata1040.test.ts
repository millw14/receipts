/**
 * src/stage/materials/errata1040.test.ts — mat8's ruling from ERRATA 2026-12-05 10:40 ("K5
 * printer finish"), pinned in node. Owner `mat`.
 *
 * The K5 "front terminator" is the tape's cast shadow on the printer's flat front face, and its
 * stair-step was the stipple fringe's per-pixel lip. The FACING FADE thins the dots out on a
 * standing receiver seen square-on and keeps the cut's lip as the hardened shadow dilated by
 * STIPPLE_FACE_LIP × r. The frames are measured in the browser (scr/out/mat8: t/edge.mjs, the
 * 20 + 4 stop A/B); what must not silently change is pinned here, as errata1810.test.ts does for
 * the overhead fade.
 */
import { describe, expect, it } from 'vitest';
import {
  INKPAPER_FRAG, STIPPLE_FACE_END, STIPPLE_FACE_LEVEL_HI, STIPPLE_FACE_LEVEL_LO, STIPPLE_FACE_LIP,
  STIPPLE_FACE_START,
} from './inkpaper.glsl';

const f4 = (x: number) => x.toFixed(4);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** JS mirror of the shader's facingK. */
const facingK = (ndv: number, ny: number) =>
  smoothstep(STIPPLE_FACE_START, STIPPLE_FACE_END, Math.abs(ndv))
  * (1 - smoothstep(STIPPLE_FACE_LEVEL_LO, STIPPLE_FACE_LEVEL_HI, Math.abs(ny)));

describe('ERRATA 10:40 K5: the stipple\'s facing fade', () => {
  it('has the measured constants', () => {
    expect([STIPPLE_FACE_START, STIPPLE_FACE_END]).toEqual([0.88, 0.94]);
    expect([STIPPLE_FACE_LEVEL_LO, STIPPLE_FACE_LEVEL_HI]).toEqual([0.8, 0.95]);
    expect(STIPPLE_FACE_LIP).toBe(0.15);
    expect(STIPPLE_FACE_START).toBeLessThan(STIPPLE_FACE_END);
    expect(STIPPLE_FACE_LEVEL_LO).toBeLessThan(STIPPLE_FACE_LEVEL_HI);
  });

  it('computes facingK from |N·V| and |N.y| before the early-out', () => {
    const ndv = 'float ndvS = abs(dot(N, normalize(cameraPosition - vWorld)));';
    const fk =
      `float facingK = smoothstep(${f4(STIPPLE_FACE_START)}, ${f4(STIPPLE_FACE_END)}, ndvS)\n`
      + `                  * (1.0 - smoothstep(${f4(STIPPLE_FACE_LEVEL_LO)}, ${f4(STIPPLE_FACE_LEVEL_HI)}, abs(N.y)));`;
    const gate = 'if (edgeBand >= 0.001 && receiveShadow && uShadowOn > 0.5 && c0 > 0.0005) {';
    expect(INKPAPER_FRAG).toContain(ndv);
    expect(INKPAPER_FRAG).toContain(fk);
    expect(INKPAPER_FRAG.split(ndv).length).toBe(2);     // one |N·V|, shared with the grazing fade
    expect(INKPAPER_FRAG.indexOf(ndv)).toBeLessThan(INKPAPER_FRAG.indexOf(fk));
    expect(INKPAPER_FRAG.indexOf(fk)).toBeLessThan(INKPAPER_FRAG.indexOf(gate));
    expect(INKPAPER_FRAG).toMatch(/float gz = smoothstep\([0-9.]+, [0-9.]+, ndvS\);/);
  });

  it('thins the DOTS through the fade, binary as before, and leaves the ring alone', () => {
    const fade = 'w *= 1.0 - facingK;';
    const theta = INKPAPER_FRAG.search(/float theta = mix\([0-9.]+, 1\.0, pow\(w, [0-9.]+\)\);/);
    const ink = 'float ink = (1.0 - smoothstep(theta - aa, theta + aa, sprayG)) * step(0.0001, w);';
    expect(INKPAPER_FRAG.split(fade).length).toBe(2);
    expect(theta).toBeGreaterThan(INKPAPER_FRAG.indexOf(fade));
    expect(INKPAPER_FRAG.indexOf(ink)).toBeGreaterThan(theta);
    expect(INKPAPER_FRAG).toContain('shadow = c0 * (1.0 - ink);');
    expect(INKPAPER_FRAG).toContain('float ang = spray * 6.2831853;');
    // errata1810's pin on the fringe weight is untouched.
    expect(INKPAPER_FRAG).toMatch(/float w = clamp\(.*\) \* \(1\.0 - overheadK\);/);
  });

  it('keeps the cut\'s lip as the hardened shadow dilated by LIP × r, only where the fade acts', () => {
    const lip = [
      'if (facingK > 0.0001) {',
      `float rl = r * ${f4(STIPPLE_FACE_LIP)};`,
      'float lip = min(min(shadowAtWorld(sp + t * rl, c0), shadowAtWorld(sp - t * rl, c0)),',
      'min(shadowAtWorld(sp + b * rl, c0), shadowAtWorld(sp - b * rl, c0)));',
      'shadow = min(shadow, lip);',
    ];
    let at = INKPAPER_FRAG.indexOf('shadow = c0 * (1.0 - ink);');
    for (const line of lip) {
      const i = INKPAPER_FRAG.indexOf(line, at);
      expect(i, line).toBeGreaterThan(at);
      at = i;
    }
  });

  it('acts on standing faces seen square-on, never on level receivers or oblique views', () => {
    // The K5 front face: standing (N.y 0), seen square-on.
    expect(facingK(1, 0)).toBe(1);
    expect(facingK(STIPPLE_FACE_END, 0)).toBe(1);
    // Oblique: the base fringe, unchanged.
    for (let ndv = 0; ndv <= STIPPLE_FACE_START; ndv += 0.01) expect(facingK(ndv, 0)).toBe(0);
    // Level receivers (the ground, desk tops): left to the overhead fade, whatever the view.
    for (let ndv = 0; ndv <= 1; ndv += 0.01) {
      expect(facingK(ndv, 1)).toBe(0);
      expect(facingK(ndv, -1)).toBe(0);
      expect(facingK(ndv, STIPPLE_FACE_LEVEL_HI)).toBe(0);
    }
    // Monotone in |N·V| on a standing face: the dots thin out, they do not flicker back.
    for (let ndv = 0.8; ndv < 1; ndv += 0.005) expect(facingK(ndv + 0.005, 0)).toBeGreaterThanOrEqual(facingK(ndv, 0));
  });
});
