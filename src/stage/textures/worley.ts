/**
 * src/stage/textures/worley.ts — the cast-shadow stipple's spray. Owner `mat`.
 *
 * GENERATED AT RUNTIME (BUILD-PLAN §1 rule 6): no image file, no borrowed noise table. The
 * cell layout, the distance metric and the levelling below are ours, and every constant
 * carries its derivation.
 *
 * WHAT IT IS FOR. DESIGN §1.7's stipple: inside a 1.0 m band at a cast shadow's edge the
 * shadow term becomes `s' = pow(mix(1.0, s * (0.1 + 0.9 * spray), edge), 2.0)`, and `spray`
 * is this texture, sampled TRIPLANAR IN WORLD SPACE so the specks sit on the ground rather
 * than on the screen. A screen-space fetch is the one mistake that matters here: it looks
 * identical in a still and swims under a one-centimetre dolly, which is exactly what §5's
 * `mat` accept (4) measures.
 *
 * SIZE. 256 x 256, one byte per texel, from DESIGN §9.3's texture budget line: "Worley
 * 256² R8 + mips 0.09" MB. 256 * 256 * 4/3 = 87 381 bytes = 0.0833 MB at one byte per texel,
 * which is the budgeted figure; the R8 format is what makes that true rather than four times
 * it.
 *
 * CELLS. 8 across the tile, so one cell is 32 texels. Derivation: the texture is sampled
 * with linear filtering and a mip chain, and a cell boundary has to survive both. At 32
 * texels per cell the F1 falloff is resolved over 16 texels from the feature point to the
 * cell wall, so mip level 2 (one quarter resolution, 8 texels per half-cell) still carries
 * the cell, and the regular 8 x 8 lattice never becomes visible as a grid because the jitter
 * is a full cell wide. Fewer cells would read as blobs rather than a speckle; more would be
 * eaten by the first mip the moment the stipple is minified.
 *
 * TILEABLE. The cell index wraps modulo `cells`, so the feature point a texel on the right
 * edge is nearest to may live in the column at x = 0. The texture is therefore seamless in
 * both axes, which is required: the triplanar fetch runs on `fract()` of a world coordinate
 * divided by the tile size, so every tile boundary in the world is a texture seam.
 */
import * as THREE from 'three';

/** DESIGN §9.3's texture-budget line: Worley is 256² R8. */
export const WORLEY_SIZE = 256;

/** 8 cells across the tile → 32 texels per cell. See the header for the derivation. */
export const WORLEY_CELLS = 8;

/**
 * BUILD-PLAN §1 rule 7's determinism seed. The texture is generated the same way with or
 * without `?shot=1`; this is only the default so that two owners' stills agree byte for byte
 * without either of them passing a seed.
 */
export const WORLEY_SEED = 0x52435054;

export interface WorleyOpts {
  size?: number;
  cells?: number;
  seed?: number;
  /**
   * `1 - F1 / cellDiagonal` is the default (bright at the feature point, dark at the cell
   * wall). `'f2f1'` returns the normalised `F2 - F1` instead, which reads as a web of cell
   * walls rather than a field of dots. The stipple wants dots, so the default is `'f1'`.
   */
  metric?: 'f1' | 'f2f1';
}

/**
 * A 32-bit linear congruential generator, Numerical Recipes' multiplier and increment
 * (1664525, 1013904223), used here only to place the jittered feature points. It is a
 * published general-purpose PRNG, not a value taken from any reference design, and the
 * stipple needs repeatability rather than statistical quality.
 */
export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * The raw single-channel texel data, 0..255, `size * size` bytes long.
 *
 * Pure, so it runs in vitest with no WebGL context and `mat`'s own numbers are checkable
 * without a browser.
 */
export function worleyData(opts: WorleyOpts = {}): Uint8Array {
  const v = worleyField(opts);
  const out = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i += 1) out[i] = Math.round(Math.max(0, Math.min(1, v[i])) * 255);
  return out;
}

/**
 * The same field as `worleyData`, UNQUANTISED: one double per texel, the metric before the
 * byte rounding. `worleyData` is exactly `round(clamp(worleyField(o)) * 255)`, so the
 * stipple's texture is byte-identical to the one every 1b accept was measured on.
 *
 * Exported for `grain.ts` (mat2, 2026-12-03), which builds DESIGN §5.7's grain — "Worley F1
 * 256², levelled to mean 0.5" — from the same lattice code at its own cell count, and needs
 * the field at full precision to level it before it quantises.
 */
export function worleyField(opts: WorleyOpts = {}): Float64Array {
  const size = opts.size ?? WORLEY_SIZE;
  const cells = opts.cells ?? WORLEY_CELLS;
  const metric = opts.metric ?? 'f1';
  const rnd = lcg(opts.seed ?? WORLEY_SEED);

  // One jittered feature point per cell, in texel coordinates.
  const fx = new Float32Array(cells * cells);
  const fy = new Float32Array(cells * cells);
  const step = size / cells;
  for (let cy = 0; cy < cells; cy += 1) {
    for (let cx = 0; cx < cells; cx += 1) {
      const i = cy * cells + cx;
      fx[i] = (cx + rnd()) * step;
      fy[i] = (cy + rnd()) * step;
    }
  }

  // Normaliser: the farthest a texel can be from the feature point of its own cell when the
  // search covers the 3 x 3 neighbourhood is one cell diagonal.
  const norm = step * Math.SQRT2;
  const out = new Float64Array(size * size);

  for (let y = 0; y < size; y += 1) {
    const cy0 = Math.floor(y / step);
    for (let x = 0; x < size; x += 1) {
      const cx0 = Math.floor(x / step);

      let f1 = Infinity;
      let f2 = Infinity;
      // The 3 x 3 neighbourhood is sufficient: a jittered point never leaves its own cell,
      // so no nearer point can live two cells away.
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const cx = (((cx0 + dx) % cells) + cells) % cells;
          const cy = (((cy0 + dy) % cells) + cells) % cells;
          const i = cy * cells + cx;
          // Unwrap the neighbour's position into this texel's frame, so the metric is
          // computed on the torus and the tile is seamless.
          const px = fx[i] + (cx0 + dx - cx) * step;
          const py = fy[i] + (cy0 + dy - cy) * step;
          const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
        }
      }

      const v = metric === 'f2f1'
        ? Math.min((f2 - f1) / norm, 1)
        : 1 - Math.min(f1 / norm, 1);
      out[y * size + x] = v;
    }
  }

  return out;
}

/** mean and standard deviation of the texel data, in 0..1 units. For tests and `?stats`. */
export function worleyStats(data: Uint8Array): { mean: number; sigma: number } {
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) sum += data[i];
  const mean = sum / data.length / 255;
  let varSum = 0;
  for (let i = 0; i < data.length; i += 1) {
    const d = data[i] / 255 - mean;
    varSum += d * d;
  }
  return { mean, sigma: Math.sqrt(varSum / data.length) };
}

/**
 * The anisotropy the stipple spray asks for; three clamps it to the GPU's maximum. 16, as the
 * grain's (`GRAIN_ANISOTROPY`) and for the same reason. Since the 1b-b-r art pass the spray is
 * picked per octave so that a cell is about 1.75 CSS px ACROSS the receiver
 * (`STIPPLE_CELL_CSS`); a shadow edge on the ground is seen at a grazing angle, and with
 * isotropic filtering the hardware picks the mip from the DEPTH axis, averaging every cell
 * across the road too, so the fringe became a smooth grey band: with the octave pair and no
 * anisotropy, K1's fringe σ fell from 3.32 to 1.68 L*; with 16 it is 2.45, and its horizontal
 * autocorrelation at lag 3 is −0.09 against lit ground's −0.11.
 */
export const WORLEY_ANISOTROPY = 16;

/**
 * A repeating, mipmapped R8 texture of `worleyData`.
 *
 * `RepeatWrapping` is load-bearing, not tidiness: the shader's triplanar fetch uses the raw
 * world coordinate divided by the tile size, with no `fract()` of its own, so clamping would
 * smear one texel across every tile but the first.
 */
export function createWorleyTexture(opts: WorleyOpts = {}): THREE.DataTexture {
  const size = opts.size ?? WORLEY_SIZE;
  const tex = new THREE.DataTexture(worleyData(opts), size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.name = 'rcpt.worley';
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = WORLEY_ANISOTROPY;
  tex.colorSpace = THREE.NoColorSpace;    // a mask, never a colour: no sRGB decode
  tex.needsUpdate = true;
  return tex;
}

let shared: THREE.DataTexture | null = null;

/**
 * The one Worley texture the whole stage shares. Every InkPaper material points
 * `inkUniforms.uWorleyTex` at this, so the 0.09 MB of DESIGN §9.3's budget is spent once.
 */
export function sharedWorleyTexture(): THREE.DataTexture {
  shared ??= createWorleyTexture();
  return shared;
}

/** HMR and `stage.dispose()`. A second `sharedWorleyTexture()` regenerates. */
export function disposeSharedWorleyTexture(): void {
  shared?.dispose();
  shared = null;
}
