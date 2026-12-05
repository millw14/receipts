/**
 * src/stage/materials/errata1810.test.ts — mat5's rulings from ERRATA 2026-12-04 18:10, pinned in
 * node. Owner `mat`.
 *
 * Like finish.test.ts these read the shader SOURCE and the JS mirrors of its constants: the
 * frames themselves are measured in the browser (the lane's stills and instruments). What must
 * not silently change is pinned here.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AZ_0, ELEV_0, sunAt, sunDirection, sunDirectionAt } from '../camera/light';
import { TIER_SHADOW_RES } from '../quality';
import {
  CUT_FACE_HI, CUT_FACE_LO, CUT_FACE_NARROW_HI, CUT_FACE_NARROW_LO, CUT_NARROW_HI, CUT_NARROW_LO,
  CUT_NARROW_M, CUT_NARROW_M_HI, INKPAPER_FRAG, SHADE_GRAIN_DPR_HI, SHADE_GRAIN_DPR_LO,
  SHADE_GRAIN_GAIN, SHADE_GRAIN_GAIN_FLAT, SHADE_GRAIN_OCTAVES, SHADOW_HARD_HI,
  SHADOW_HARD_LO, SHADOW_PCF_TAPS, STIPPLE_OVERHEAD_END, STIPPLE_OVERHEAD_START,
} from './inkpaper.glsl';
import { inkUniforms } from './InkPaperMaterial';
import { createSkyDome, readWindowInsets, SUN_DISC_DEG, SUN_EDGE_FADE_D, sunEdgeFade, WINDOW_INSET_VARS } from './SkyDome';

const near = (a: THREE.Vector3, b: THREE.Vector3, eps = 1e-6) => a.distanceTo(b) < eps;

describe('item 4: the default sun is light.ts\'s', () => {
  it('InkPaper\'s uSunDir starts at sunAt(0), which is AZ_0 / ELEV_0', () => {
    expect(sunAt(0)).toEqual({ azDeg: AZ_0, elevDeg: ELEV_0 });
    const d = inkUniforms.uSunDir.value as THREE.Vector3;
    expect(near(d, sunDirection(AZ_0, ELEV_0))).toBe(true);
    expect(near(d, sunDirectionAt(0))).toBe(true);
  });

  it('the sky\'s disc starts on the same vector', () => {
    const sky = createSkyDome();
    const u = (sky.mesh.material as THREE.ShaderMaterial).uniforms;
    expect(near(u.uSunDir.value as THREE.Vector3, sunDirectionAt(0))).toBe(true);
    sky.dispose();
  });
});

describe('item 3: the sun disc fades within 0.5 d of the paper window', () => {
  it('is half a disc wide and a smoothstep from the edge', () => {
    expect(SUN_EDGE_FADE_D).toBe(0.5);
    const d = 118.5 * 1.8;                              // 1440 x 900: 118.5 CSS px at stage DPR 1.8
    expect(sunEdgeFade(0, d)).toBe(0);
    expect(sunEdgeFade(-5, d)).toBe(0);                 // outside the window: no sun
    expect(sunEdgeFade(0.25 * d, d)).toBeCloseTo(0.5, 6);
    expect(sunEdgeFade(0.5 * d, d)).toBe(1);
    expect(sunEdgeFade(2 * d, d)).toBe(1);
    for (let x = 0; x < 0.5 * d; x += 7) expect(sunEdgeFade(x + 7, d)).toBeGreaterThanOrEqual(sunEdgeFade(x, d));
  });

  it('reads the window from paperWindow\'s inline vars, and none is no window', () => {
    expect(WINDOW_INSET_VARS).toEqual(['--r-win-t', '--r-win-r', '--r-win-b', '--r-win-l']);
    const vars: Record<string, string> = { '--r-win-t': '208.83px', '--r-win-r': '48px', '--r-win-b': '24px', '--r-win-l': '48px' };
    expect(readWindowInsets({ style: { getPropertyValue: (p) => vars[p] ?? '' } })).toEqual([208.83, 48, 24, 48]);
    expect(readWindowInsets({ style: { getPropertyValue: () => '' } })).toEqual([0, 0, 0, 0]);
    expect(readWindowInsets(null)).toEqual([0, 0, 0, 0]);
  });

  it('writes the window and the disc size per draw, in device px', () => {
    const sky = createSkyDome();
    const u = (sky.mesh.material as THREE.ShaderMaterial).uniforms;
    const cam = new THREE.PerspectiveCamera(28.28, 1440 / 900, 0.5, 400);
    cam.updateMatrixWorld();
    const renderer = { getSize: (v: THREE.Vector2) => v.set(1440, 900), getPixelRatio: () => 1.8 } as unknown as THREE.WebGLRenderer;
    sky.mesh.onBeforeRender(renderer, new THREE.Scene(), cam, sky.mesh.geometry, sky.mesh.material as THREE.Material, null as never);
    // No document in node: no insets, so the window is the whole drawing buffer.
    expect((u.uWinPx.value as THREE.Vector4).toArray()).toEqual([0, 0, 1440 * 1.8, 900 * 1.8]);
    const focal = (0.5 * 900 * 1.8) / Math.tan(THREE.MathUtils.degToRad(28.28 / 2));
    expect(u.uDiscPx.value).toBeCloseTo(2 * Math.tan(THREE.MathUtils.degToRad(SUN_DISC_DEG / 2)) * focal, 3);
    sky.dispose();
  });

  it('weights the disc and its halo by the fade, in gl_FragCoord\'s frame', () => {
    const frag = (createSkyDome().mesh.material as THREE.ShaderMaterial).fragmentShader;
    expect(frag).toContain('float edge = min(min(fc.x - uWinPx.x, uWinPx.z - fc.x), min(fc.y - uWinPx.y, uWinPx.w - fc.y));');
    expect(frag).toContain(`smoothstep(0.0, ${SUN_EDGE_FADE_D.toFixed(2)} * max(uDiscPx, 1.0), edge)`);
    expect(frag).toContain('clamp(halo + disc, 0.0, 1.0) * edgeFade');
  });
});

describe('item 5: long narrow faces take a wider small-face window', () => {
  it('raises CUT_FACE_LO/HI only where the face is long and narrow', () => {
    expect([CUT_FACE_LO, CUT_FACE_HI]).toEqual([6, 12]);
    expect(CUT_FACE_NARROW_LO).toBeGreaterThan(CUT_FACE_LO);
    expect(CUT_FACE_NARROW_HI).toBeGreaterThan(CUT_FACE_HI);
    expect(CUT_FACE_NARROW_HI).toBeGreaterThan(CUT_FACE_NARROW_LO);
    // A K1 trestle leg's faces are 7 and 11 hairlines across (18 / 28 device px at dpr 2): both
    // inside the narrow window, so both lose their rims. The 2a gate post's 70 px face does not.
    const hair = 0.55 + 1.0 * 2;
    for (const px of [18, 28]) expect(px / hair).toBeLessThan(CUT_FACE_NARROW_HI);
    expect(70 / hair).toBeGreaterThan(CUT_FACE_NARROW_HI);
    expect(CUT_NARROW_HI).toBeGreaterThan(CUT_NARROW_LO);
    expect(INKPAPER_FRAG).toContain(`float narrowK = smoothstep(${CUT_NARROW_LO.toFixed(1)}, ${CUT_NARROW_HI.toFixed(1)}, aspect)`);
    expect(INKPAPER_FRAG).toContain('float small = smoothstep(smallLo, smallHi, faceInv / wPx);');
  });

  it('only on a thin member: the narrow pair at most 0.06 m apart in the world (mat4\'s thin-side metre)', () => {
    // The 3a gate's 0.70 m legs read 15.7 and 9.4 hairlines from afar, inside the narrow window
    // by screen alone; the desk's legs and stretchers are 0.04 m, the board's posts 0.30 m.
    expect(CUT_NARROW_M).toBe(0.06);
    expect(CUT_NARROW_M_HI).toBeGreaterThan(CUT_NARROW_M);
    expect(CUT_NARROW_M_HI).toBeLessThan(0.3);
    expect(INKPAPER_FRAG).toContain(`* (1.0 - smoothstep(${CUT_NARROW_M.toFixed(4)}, ${CUT_NARROW_M_HI.toFixed(4)}, widthM));`);
    // A pair's world separation: its slot-unit sum over the slot's world gradient, recovered from
    // the screen gradient and the face's own Jacobian.
    expect(INKPAPER_FRAG).toContain('float jdet = max(j00 * j11 - j01 * j01, 1e-30);');
    expect(INKPAPER_FRAG).toContain('float wgA = (j11 * cgx.x * cgx.x - 2.0 * j01 * cgx.x * cgy.x + j00 * cgy.x * cgy.x) / jdet;');
  });

  it('recovers a slot\'s world gradient from screen derivatives (the shader\'s algebra, in JS)', () => {
    // A face plane spanned by two world vectors per screen px; a slot s = a . p with a in-plane.
    const pdx = new THREE.Vector3(0.002, 0.0003, -0.0011);
    const pdy = new THREE.Vector3(-0.0004, 0.0019, 0.0006);
    const n = new THREE.Vector3().crossVectors(pdx, pdy).normalize();
    const a = new THREE.Vector3(17, -9, 4);
    a.sub(n.clone().multiplyScalar(a.dot(n)));             // in the plane
    const gx = a.dot(pdx), gy = a.dot(pdy);
    const j00 = pdx.dot(pdx), j01 = pdx.dot(pdy), j11 = pdy.dot(pdy);
    const det = j00 * j11 - j01 * j01;
    const w2 = (j11 * gx * gx - 2 * j01 * gx * gy + j00 * gy * gy) / det;
    expect(Math.sqrt(w2)).toBeCloseTo(a.length(), 6);
  });
});

describe('item 2: shadow filtering', () => {
  it('raises the Mobile tier\'s map to 2048 and leaves Low at 1024', () => {
    expect(TIER_SHADOW_RES).toEqual({ high: 2048, mid: 2048, low: 1024, mobile: 2048 });
  });

  it('filters with a fixed 3 x 3 tent, not r187\'s noise-rotated Vogel disk', () => {
    expect(SHADOW_PCF_TAPS).toBe(9);
    const pcf = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float shadowPcf('), INKPAPER_FRAG.indexOf('float shadowAtWorld('));
    expect(pcf).toContain('for (int j = -1; j <= 1; j++)');
    expect(pcf).toContain('for (int i = -1; i <= 1; i++)');
    expect(pcf).toContain('float w = float((2 - abs(i)) * (2 - abs(j)));');
    expect(pcf).toContain('acc * 0.0625');                  // the weights sum to 16
    expect(pcf).not.toContain('interleavedGradientNoise');
    let sum = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) sum += (2 - Math.abs(i)) * (2 - Math.abs(j));
    expect(sum).toBe(16);
    // Every lookup still hardens, and the PCF path no longer calls getShadow().
    const at = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float shadowAtWorld('), INKPAPER_FRAG.indexOf('vec3 shadowOffset('));
    expect(at).toContain('float raw = shadowPcf(q, s.shadowMapSize, s.shadowIntensity);');
    expect(at).toContain(`smoothstep(${SHADOW_HARD_LO.toFixed(4)}, ${SHADOW_HARD_HI.toFixed(4)}, raw)`);
    expect(at).toContain('q.z += gShadowBias;');
    expect(at).toContain('q.z -= gShadowBias;');             // USE_REVERSED_DEPTH_BUFFER
  });
});

describe('item 1: the crane and aerial shadows have clean edges', () => {
  it('fades the ink-dot fringe out by the camera\'s pitch, keeping K7 (-18.7 deg)', () => {
    expect(STIPPLE_OVERHEAD_START).toBeGreaterThan(18.7);
    expect(STIPPLE_OVERHEAD_END).toBeLessThan(43.5);         // the crane at scroll 12060
    const s0 = Math.sin(THREE.MathUtils.degToRad(STIPPLE_OVERHEAD_START)).toFixed(6);
    const s1 = Math.sin(THREE.MathUtils.degToRad(STIPPLE_OVERHEAD_END)).toFixed(6);
    expect(INKPAPER_FRAG).toContain(`float overheadK = smoothstep(${s0}, ${s1}, viewMatrix[1][2]);`);
    expect(INKPAPER_FRAG).toContain('if (uStipple * uStippleOn > 0.5 && overheadK < 0.999) {');
    // The weight shrinks, so the dots thin out and stay binary: no grey multiply.
    expect(INKPAPER_FRAG).toMatch(/float w = clamp\(.*\) \* \(1\.0 - overheadK\);/);
  });
});

describe('item 1: shade fibre', () => {
  it('leaves lit paper on the old grain bit for bit', () => {
    // shadeK 0 => shadeShift 0.0 and shadeGain mix(1.0, x, 0.0) = 1.0 exactly.
    // ERRATA 2026-12-05 05:15 carries the glow's own weight (glowBack, equal to back at 0 and 1) here.
    expect(INKPAPER_FRAG).toContain('float shadeK = 1.0 - clamp(max(max(f, uUnlit), max(uGlow * glowBack * (1.0 - inkCov), cutK)), 0.0, 1.0);');
    expect(INKPAPER_FRAG).toContain(`float shadeShift = ${SHADE_GRAIN_OCTAVES.toFixed(4)} * shadeK * faceK * dprK;`);
    // ERRATA 22:20 (mat6) scales the FACING gain by the tone law's toneK; the shape mix(1.0, x, shadeK)
    // is what keeps lit paper exact (errata2220.test.ts pins the tone law itself).
    expect(INKPAPER_FRAG).toContain(`float shadeGain = mix(1.0, mix(${SHADE_GRAIN_GAIN_FLAT.toFixed(4)}, ${SHADE_GRAIN_GAIN.toFixed(4)} * toneK, faceK), shadeK);`);
  });

  it('tells the footprint model the shade blob\'s size', () => {
    expect(INKPAPER_FRAG).toMatch(/float k0 = 1\.0 \/ \([0-9.]+ \* exp2\(shadeShift - t\) \* dpr\);/);
  });

  it('draws the shade grain FINER, never coarser: ERRATA 2026-12-03 20:34 holds blobs to 1-1.5 CSS px', () => {
    // mat5 pass 1 read it 1.5 octaves COARSER (2.8 CSS px blobs, the 20:34 regression). Half an
    // octave finer takes the K0 printer face's blob from 1.67 to 1.15 CSS px; a full one would
    // pass 20:34's 1 CSS px floor.
    expect(SHADE_GRAIN_OCTAVES).toBe(-0.5);
    expect(SHADE_GRAIN_OCTAVES).toBeLessThanOrEqual(0);
    expect(SHADE_GRAIN_OCTAVES).toBeGreaterThan(-1);
    expect(SHADE_GRAIN_GAIN).toBe(0.62);                     // ERRATA 2026-12-04 22:20, option (b) (was mat5's 0.84)
    expect(SHADE_GRAIN_GAIN_FLAT).toBe(0.3);
    const block = INKPAPER_FRAG.slice(INKPAPER_FRAG.indexOf('float shadeK = '), INKPAPER_FRAG.indexOf('float shadeShift = '));
    expect(block).toMatch(/#ifdef GROUND\s+float faceK = 0\.0;\s+#else\s+float faceK = graze;\s+#endif/);
  });

  it('takes the finer blob only on a display dense enough to draw it', () => {
    // At DPR 1 a 1.16 CSS px blob is under the pixel's footprint, the footprint model over-promises
    // and printerFace fell to 0.736 at 1440 x 900; the stage's 1.8 takes the whole shift.
    expect([SHADE_GRAIN_DPR_LO, SHADE_GRAIN_DPR_HI]).toEqual([1.2, 1.6]);
    expect(INKPAPER_FRAG).toContain(`float dprK = smoothstep(${SHADE_GRAIN_DPR_LO.toFixed(4)}, ${SHADE_GRAIN_DPR_HI.toFixed(4)}, dpr);`);
    // dpr is computed once, before the shift reads it.
    expect(INKPAPER_FRAG.indexOf('float dpr = uCssHeight')).toBeLessThan(INKPAPER_FRAG.indexOf('float dprK = '));
    expect(INKPAPER_FRAG.split('float dpr = uCssHeight').length).toBe(2);
  });
});
