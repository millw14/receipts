/**
 * src/stage/textures/grain.ts — the paper grain tile. Owner `mat` (rebuilt by mat2, 2026-12-03).
 *
 * GENERATED AT RUNTIME (BUILD-PLAN §1 rule 6). The cell layout, the levelling and the cell
 * count are ours; the lattice is `worley.ts`'s.
 *
 * WHAT IT IS. DESIGN §5.7, verbatim: "WebGL grain: Worley F1 256² (`RepeatWrapping`,
 * mipmapped), levelled to mean 0.5; two triplanar octaves at world scales s and 2s,
 * `s = 2^floor(log2(viewDepth)) × 0.012 m`, crossfaded by `fract(log2 depth)`." §1.7 states
 * the purpose: "so blobs stay 1–1.5 CSS px from 96 m to 1.5 m". This file is the tile;
 * `inkpaper.glsl.ts` is the sampling and the blend.
 *
 * WHY IT WAS REBUILT. The 1b tile was a four-octave VALUE-noise fBm on a 384² lattice with
 * gain 0.5 — so 75 % of its variance sat in the coarsest octave, an 8-texel bilinear lattice —
 * sampled at a tile 5.5× larger than §5.7's s. On the merged K0 frame that measured, with
 * `grainscope.mjs` (autocorrelation FWHM, calibrated on plates of known blob size):
 * hanging tape face 3.95 CSS px blobs, printer body 4.43 CSS px, ground 14.7 × 0.76 px
 * streaks — three to four times §1.7's 1–1.5 px, and the value lattice's axis-aligned cells
 * read as blocks. A Worley F1 field is isotropic (jittered points, Euclidean distance), has
 * no lattice to show, and is what §5.7 names.
 *
 * POLARITY: DARK AT THE FEATURE POINT, CHOSEN BY MEASUREMENT. The levelled field is
 * `F1 / cellDiagonal`: darkest at a feature point, lightest at the Voronoi vertices. F1 is
 * bounded below (0, at the point) with a long upper tail, so this polarity has a bounded dark
 * side and sparse light flecks. Measured off grainData() as shipped (high-pass on): −2.41 σ to
 * +3.00 σ, 0.44 % of texels beyond +2.5 σ and none beyond −2.5 σ.
 * The mirror (sparse dark specks) was built and measured on the lab and rejected: at 1440 ×
 * 900 DPR 1.8 it raised tapeFace 3.40 → 3.80 and callerFigure 7.35 → 8.19 (both, so the ratio
 * between them did not move), and it made σ DEPEND ON DPR — callerFigure +5.2 % and tapeFace
 * −16.2 % at DPR 1 against DPR 1.8, where this polarity reads −1.2 % and −10.4 %. With
 * GRAIN_AMP brought down to hold the card under 8, the mirror's tapeFace at DPR 1 fell to
 * 2.85, below accept (1)'s 3. Recorded here because the first version of this comment called
 * this polarity "ink specks" and asserted the opposite tail; both claims were wrong.
 *
 * SIZE. 256², R8, mipmapped: DESIGN §5.7's and §9.3's "Worley 256² R8 + mips". The 1b tile
 * was 384² against §9.3's "Grain 384² R8 + mips 0.19" line; this one is 0.083 MB, under it.
 */
import * as THREE from 'three';
import { worleyField } from './worley';

/** DESIGN §5.7: the grain is a 256² Worley F1. */
export const GRAIN_SIZE = 256;

/**
 * Feature points across the tile. NOT in DESIGN — §5.7 fixes the tile (256²) and its world
 * scale (s = 0.012 m × 2^floor(log2 depth)) but not the cell count, which is what turns that
 * scale into a blob size on screen.
 *
 * DERIVATION, then MEASUREMENT. At §5.7's s and the hero lens (K0, f 75 at 1440 CSS px,
 * 3085.7 CSS px per radian) one tile spans 37.0 CSS px at the start of an octave and 18.5 at
 * its end. F1's autocorrelation FWHM is 0.67 of the cell (measured off the generated tile:
 * 10.31 texels at 16 cells, 8.54 at 20, 7.02 at 24, 5.25 at 32), so at 20 cells the start-of-
 * octave blob is 8.54 / 256 × 37.0 = 1.23 CSS px — the middle of §1.7's 1–1.5. The value
 * actually shipped is the one `grainscope.mjs` measured on the rendered frame after the mip
 * chain, MSAA and the DPR 1.8 → 2 compositor upscale; see the hand-off for the numbers.
 */
export const GRAIN_CELLS = 20;

/** §1.7's requirement, verbatim: the tile is levelled to mean 0.5. */
export const GRAIN_MEAN = 0.5;

/**
 * The sigma the tile is levelled to, as a fraction of full scale. 1/6, so the byte
 * quantisation barely clips (the field spans −2.41 σ to +3.00 σ = 0.098 … 1.0; 0.032 % of
 * texels clip at 255), and so `inkpaper.glsl.ts` can normalise its octave and triplanar blends
 * against a KNOWN sigma.
 */
export const GRAIN_SIGMA = 1 / 6;

/**
 * The high-pass, as the side of the box the tile's low frequencies are measured over, in cells.
 * NOT in DESIGN — a property of the tile, not of its scale or its levelling.
 *
 * WHY. A Worley tile is not spatially uniform at scales above its cell: where the jittered points
 * happen to sit far apart the F1 field is lighter, where they cluster it is darker. Facing the
 * lens that is invisible under the 1-px grain. But wherever the pixel footprint averages many
 * cells — the tape and road lying on the ground at K0, squeezed 5–16× — the fine grain cancels
 * and what is left is exactly that slow component, and it is the SAME in every tile, so it
 * prints as a repeating row of arcs one tile apart. It was visible on the merged K0 frame's
 * ground tape before this file was rebuilt (the 1b fBm had the same flaw at 8 texels), and the
 * footprint compensation in `inkpaper.glsl.ts`, which gives back the variance the footprint
 * removes, made it plainly visible. Subtracting the field's own local mean (three box passes
 * on the torus ≈ a Gaussian of σ 0.58 × this many cells) removes the slow component and
 * leaves the 1-px blob untouched: the blob's FWHM is 0.67 of a cell, the cut is several cells.
 */
export const GRAIN_HIGHPASS_CELLS = 2;

/** BUILD-PLAN §1 rule 7's determinism seed. Distinct from the stipple's, so the two never align. */
export const GRAIN_SEED = 0x47524e31;

export interface GrainOpts {
  size?: number;
  cells?: number;
  seed?: number;
  /** GRAIN_HIGHPASS_CELLS by default; 0 turns the high-pass off (the control). */
  highpassCells?: number;
  /** Levelling target; defaults to §1.7's mean 0.5 and this file's sigma 1/6. */
  mean?: number;
  sigma?: number;
}

/**
 * Three passes of a `w`-texel box along x then y, wrapping at the tile edge (the tile repeats,
 * so its local mean must too). Three boxes of width w approximate a Gaussian of σ ≈ 0.5 w.
 */
function torusBoxBlur3(src: Float64Array, size: number, w: number): Float64Array {
  let a = Float64Array.from(src);
  let b = new Float64Array(src.length);
  const half = Math.floor(w / 2);
  const span = 2 * half + 1;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let axis = 0; axis < 2; axis += 1) {
      for (let row = 0; row < size; row += 1) {
        const at = (i: number) => {
          const j = ((i % size) + size) % size;
          return axis === 0 ? row * size + j : j * size + row;
        };
        let acc = 0;
        for (let i = -half; i <= half; i += 1) acc += a[at(i)];
        for (let i = 0; i < size; i += 1) {
          b[at(i)] = acc / span;
          acc += a[at(i + half + 1)] - a[at(i - half)];
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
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
 * The raw single-channel texel data plus the realised statistics. Pure, so the levelling is
 * checkable in vitest with no WebGL context.
 */
export function grainData(opts: GrainOpts = {}): GrainResult {
  const size = opts.size ?? GRAIN_SIZE;
  const cells = opts.cells ?? GRAIN_CELLS;
  const targetMean = opts.mean ?? GRAIN_MEAN;
  const targetSigma = opts.sigma ?? GRAIN_SIGMA;

  // worleyField's 'f1' metric is 1 − F1/diag (light at the point). Flip it: dark at the point.
  const f = worleyField({ size, cells, seed: opts.seed ?? GRAIN_SEED, metric: 'f1' });
  const n = f.length;
  const g = new Float64Array(n);
  for (let i = 0; i < n; i += 1) g[i] = 1 - f[i];
  const hpCells = opts.highpassCells ?? GRAIN_HIGHPASS_CELLS;
  if (hpCells > 0) {
    const lo = torusBoxBlur3(g, size, Math.max(1, Math.round((hpCells * size) / cells)));
    for (let i = 0; i < n; i += 1) g[i] -= lo[i];
  }
  let s = 0;
  for (let i = 0; i < n; i += 1) s += g[i];
  const m = s / n;
  let v = 0;
  for (let i = 0; i < n; i += 1) { const d = g[i] - m; v += d * d; }
  const k = targetSigma / (Math.sqrt(v / n) || 1);

  const data = new Uint8Array(n);
  let clipped = 0;
  for (let i = 0; i < n; i += 1) {
    const x = targetMean + (g[i] - m) * k;
    if (x <= 0 || x >= 1) clipped += 1;
    data[i] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }

  let qs = 0;
  for (let i = 0; i < n; i += 1) qs += data[i];
  const qMean = qs / n / 255;
  let qv = 0;
  for (let i = 0; i < n; i += 1) { const d = data[i] / 255 - qMean; qv += d * d; }

  return { data, mean: qMean, sigma: Math.sqrt(qv / n), clippedPct: (clipped / n) * 100 };
}

/**
 * The anisotropy the grain asks for. three clamps it to `capabilities.getMaxAnisotropy()`.
 *
 * 16, not the 1b tile's 4. The road at K0 is seen 1.5–3° below the horizon, so a texel is
 * squeezed 20–40× more along depth than across it. With 4 samples the hardware picks its mip
 * from (major axis / 4), which blurs ACROSS the road too: the merged K0 ground read as
 * 14.7 × 0.76 CSS px horizontal streaks. 16 samples hold the across-axis blob to its own size
 * on everything up to a 16:1 squeeze; past that the shader's grazing fade takes over.
 */
export const GRAIN_ANISOTROPY = 16;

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
  tex.anisotropy = GRAIN_ANISOTROPY;
  tex.colorSpace = THREE.NoColorSpace;    // a mask, never a colour: no sRGB decode
  tex.needsUpdate = true;
  return tex;
}

let shared: THREE.DataTexture | null = null;

/** The one grain tile the whole stage shares; 0.083 MB, spent once. */
export function sharedGrainTexture(): THREE.DataTexture {
  shared ??= createGrainTexture();
  return shared;
}

/** HMR and `stage.dispose()`. A second `sharedGrainTexture()` regenerates. */
export function disposeSharedGrainTexture(): void {
  shared?.dispose();
  shared = null;
}
