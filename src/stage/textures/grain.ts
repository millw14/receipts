/**
 * src/stage/textures/grain.ts — the paper grain. Owner `mat`.
 *
 * GENERATED AT RUNTIME (BUILD-PLAN §1 rule 6). The lattice, the octave weights and the
 * levelling are ours.
 *
 * WHAT IT IS FOR. DESIGN §1.7: "Grain. Mono, levelled to mean 0.5 and applied as overlay in
 * linear space. Two triplanar octaves in world space, picked by `o = log2(viewDepth)` and
 * crossfaded by `fract(o)`, so blobs stay 1–1.5 CSS px from 96 m to 1.5 m." This file is the
 * tile; `inkpaper.glsl.ts` is the sampling and the blend.
 *
 * SIZE. 384 x 384, one byte per texel, from DESIGN §9.3's texture budget: "Grain 384² R8 +
 * mips 0.19" MB. 384 * 384 * 4/3 = 196 608 bytes = 0.1875 MB, which is the budgeted figure at
 * one byte per texel.
 *
 * THE LEVELLING IS THE POINT. §1.7 asks for mean 0.5; the shader's amplitude constant is
 * derived from a KNOWN sigma as well (see `GRAIN_SIGMA` and `inkpaper.glsl.ts`'s GRAIN_AMP
 * derivation), so the generator measures its own fBm and remaps it to exactly
 * (mean 0.5, sigma GRAIN_SIGMA) before quantising. Without that the shader's grain amplitude
 * would be a guess against whatever sigma the octave weights happened to produce, and
 * §1.8's sigma_L* targets — 4 on `tapeFace`, 7 on the figures, 1 on `printerFace` — would not
 * be reachable by construction.
 */
import * as THREE from 'three';
import { lcg } from './worley';

/** DESIGN §9.3's texture-budget line: grain is 384² R8. */
export const GRAIN_SIZE = 384;

/**
 * Four octaves. Derivation: the tile has to carry structure from its own 2-texel Nyquist
 * (the finest blob, which is what the depth-tracked tile scale maps onto 1–1.5 CSS px) up to
 * a quarter of the tile, so that the grain reads as fibre rather than as television static.
 * Four octaves on a 384 tile means lattices of 48, 96, 192 and 384 cells — the coarsest cell
 * is 8 texels wide, the finest is 1, and the 1:8 spread is the fibre-to-clump ratio of a real
 * thermal roll held at arm's length.
 */
export const GRAIN_OCTAVES = 4;

/** Per-octave amplitude falloff. 0.5 is the plain 1/f spectrum: pink noise, not white. */
export const GRAIN_GAIN = 0.5;

/** §1.7's requirement, verbatim: the tile is levelled to mean 0.5. */
export const GRAIN_MEAN = 0.5;

/**
 * The sigma the tile is levelled to, as a fraction of full scale.
 *
 * 1/6 exactly, so that mean ± 3 sigma is [0, 1] and the quantisation to a byte clips the
 * 0.27 % of samples past 3 sigma rather than a visible share of them. Picking the sigma here
 * rather than letting the fBm decide it is what lets `inkpaper.glsl.ts` derive its grain
 * amplitude from DESIGN §1.8's sigma_L* targets algebraically.
 */
export const GRAIN_SIGMA = 1 / 6;

/** BUILD-PLAN §1 rule 7's determinism seed — see `worley.ts`'s note on the default. */
export const GRAIN_SEED = 0x52435054;

export interface GrainOpts {
  size?: number;
  octaves?: number;
  gain?: number;
  seed?: number;
  /** Levelling target; defaults to §1.7's mean 0.5 and this file's sigma 1/6. */
  mean?: number;
  sigma?: number;
}

/** Smootherstep, `6t^5 - 15t^4 + 10t^3`: C2 at the lattice, so no octave shows its grid. */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * One octave of tileable value noise: a `n x n` lattice of random values, bilinearly
 * interpolated with `fade` and wrapped modulo `n`, evaluated on a `size x size` grid.
 */
function valueOctave(size: number, n: number, rnd: () => number): Float32Array {
  const lat = new Float32Array(n * n);
  for (let i = 0; i < lat.length; i += 1) lat[i] = rnd();

  const out = new Float32Array(size * size);
  const scale = n / size;
  for (let y = 0; y < size; y += 1) {
    const gy = y * scale;
    const y0 = Math.floor(gy);
    const ty = fade(gy - y0);
    const y0w = ((y0 % n) + n) % n;
    const y1w = (y0w + 1) % n;
    for (let x = 0; x < size; x += 1) {
      const gx = x * scale;
      const x0 = Math.floor(gx);
      const tx = fade(gx - x0);
      const x0w = ((x0 % n) + n) % n;
      const x1w = (x0w + 1) % n;
      const a = lat[y0w * n + x0w];
      const b = lat[y0w * n + x1w];
      const c = lat[y1w * n + x0w];
      const d = lat[y1w * n + x1w];
      out[y * size + x] = (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
    }
  }
  return out;
}

export interface GrainResult {
  data: Uint8Array;
  /** The realised mean and sigma AFTER quantisation, in 0..1 units. */
  mean: number;
  sigma: number;
  /** Share of samples the byte quantisation clipped at 0 or 1, in per cent. */
  clippedPct: number;
}

/**
 * The raw single-channel texel data plus the realised statistics.
 *
 * Pure, so the levelling is checkable in vitest with no WebGL context.
 */
export function grainData(opts: GrainOpts = {}): GrainResult {
  const size = opts.size ?? GRAIN_SIZE;
  const octaves = opts.octaves ?? GRAIN_OCTAVES;
  const gain = opts.gain ?? GRAIN_GAIN;
  const targetMean = opts.mean ?? GRAIN_MEAN;
  const targetSigma = opts.sigma ?? GRAIN_SIGMA;
  const rnd = lcg(opts.seed ?? GRAIN_SEED);

  // Coarsest lattice first. `size >> (octaves - 1)` cells for the coarsest, doubling up to
  // `size` cells for the finest, so the finest octave's feature is 1 texel wide — the tile's
  // own Nyquist, which is what the depth-tracked tile scale maps onto 1–1.5 CSS px.
  const sum = new Float32Array(size * size);
  let amp = 1;
  for (let o = 0; o < octaves; o += 1) {
    const n = Math.max(2, size >> (octaves - 1 - o));
    const oct = valueOctave(size, n, rnd);
    for (let i = 0; i < sum.length; i += 1) sum[i] += oct[i] * amp;
    amp *= gain;
  }

  // Measure, then remap to the target mean and sigma. This is the levelling §1.7 asks for.
  let s = 0;
  for (let i = 0; i < sum.length; i += 1) s += sum[i];
  const m = s / sum.length;
  let v = 0;
  for (let i = 0; i < sum.length; i += 1) { const d = sum[i] - m; v += d * d; }
  const sd = Math.sqrt(v / sum.length) || 1;
  const k = targetSigma / sd;

  const data = new Uint8Array(size * size);
  let clipped = 0;
  for (let i = 0; i < sum.length; i += 1) {
    const x = targetMean + (sum[i] - m) * k;
    if (x <= 0 || x >= 1) clipped += 1;
    data[i] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }

  let qs = 0;
  for (let i = 0; i < data.length; i += 1) qs += data[i];
  const qMean = qs / data.length / 255;
  let qv = 0;
  for (let i = 0; i < data.length; i += 1) { const d = data[i] / 255 - qMean; qv += d * d; }

  return {
    data,
    mean: qMean,
    sigma: Math.sqrt(qv / data.length),
    clippedPct: (clipped / data.length) * 100,
  };
}

/** A repeating, mipmapped R8 texture of `grainData`. See `worley.ts` on why wrapping matters. */
export function createGrainTexture(opts: GrainOpts = {}): THREE.DataTexture {
  const size = opts.size ?? GRAIN_SIZE;
  const tex = new THREE.DataTexture(grainData(opts).data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.name = 'rcpt.grain';
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  /**
   * ANISOTROPY, AND IT IS NOT A POLISH SETTING.
   *
   * DESIGN §1.7 asks for blobs of 1–1.5 CSS px "from 96 m to 1.5 m", and `GRAIN_TILE0_M`
   * holds the tile at that size by doubling it with view depth. On a surface facing the lens
   * that works. On the ROAD it does not: a floor seen at 10° of depression is minified about
   * six times harder along the depth axis than across it, trilinear filtering picks its level
   * from the larger derivative, and the blobs are averaged away down that axis. Measured in
   * the lab: σ_L* on lit tape came out 1.59 where the analytic figure for the same amplitude
   * is 3.69 — and on the caller's card, which faces the lens, 4.32 against 7.16. One
   * amplitude cannot then put `tapeFace` in 3–5 and `callerFigure` in 6–8 at once, because
   * the measured ratio 2.73 is outside the 2.67 the two bands allow.
   *
   * Four samples cost one extra fetch per plane on the grazing surfaces only (the hardware
   * takes one on the rest) and bring the ratio back toward the 1.94 the intensities imply.
   * three clamps this to `capabilities.getMaxAnisotropy()`, so 4 is safe everywhere.
   */
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;    // a mask, never a colour: no sRGB decode
  tex.needsUpdate = true;
  return tex;
}

let shared: THREE.DataTexture | null = null;

/** The one grain tile the whole stage shares; 0.19 MB of DESIGN §9.3's budget, spent once. */
export function sharedGrainTexture(): THREE.DataTexture {
  shared ??= createGrainTexture();
  return shared;
}

/** HMR and `stage.dispose()`. A second `sharedGrainTexture()` regenerates. */
export function disposeSharedGrainTexture(): void {
  shared?.dispose();
  shared = null;
}
