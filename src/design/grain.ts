/**
 * src/design/grain.ts — the DOM grain tile (DESIGN v1.1 §5.7). Owner `dsys`.
 *
 * A SIGNED ALPHA-NOISE TILE WITH NORMAL BLENDING, not an overlay layer. A
 * document-tall `mix-blend-mode: overlay` layer mis-rasterises in tall captures
 * and costs a full-page compositing surface, so the tile carries its own signed
 * ink and the layer blends normally.
 *
 * The tile: 384 x 384, value noise (2 octaves, 48px and 12px) at 0.6 plus white
 * noise at 0.4, histogram-levelled to mean 0.5 and sigma 0.11. Then, with
 * `d = n - 0.5` the signed deviation of a tile pixel:
 *
 *   d >= 0  ->  rgba(255, 255, 255, |d| x 38 / 255)
 *   d <  0  ->  rgba( 34,  29,  43, |d| x 46 / 255)
 *
 * The two gains are what make the halves land at the same PERCEPTUAL amplitude
 * on paper, where the distance to white is 19 levels and the distance to ink is
 * 202. On iOS both drop by 0.75x, to 28 / 34, because the display's own dither
 * adds to it.
 *
 * It attaches to `#r-grain`, which the root layout renders as the last child of
 * `<body>` carrying no styling at all: this module sets `position`, the blob
 * background and `pointer-events: none`, so an unmounted grain layer is inert
 * rather than a stray full-viewport overlay (the `[to-dsys]` REQUESTS line).
 *
 * No gsap, three or lenis (BUILD-PLAN §1 rule 5). It is plain canvas.
 */

/** §5.7: the tile is 384 x 384. */
export const GRAIN_TILE = 384;
/** §5.7: the two value-noise octaves, in px of the tile. */
export const GRAIN_OCTAVES = [48, 12] as const;
/** §5.7: value noise at 0.6, white noise at 0.4. */
export const GRAIN_MIX = { value: 0.6, white: 0.4 } as const;
/** §5.7: the levelling target. */
export const GRAIN_TARGET = { mean: 0.5, sigma: 0.11 } as const;
/** §5.7: the white-half and ink-half gains, and the iOS factor. */
export const GRAIN_GAIN = { white: 38, ink: 46 } as const;
export const GRAIN_IOS_FACTOR = 0.75;
/** The ink half is `--r-ink` #221D2B, written as a literal because a canvas
 *  cannot read a CSS custom property per pixel. */
export const GRAIN_INK = [34, 29, 43] as const;
/** The default seed. `0x52435054` is "RCPT"; `?shot=1` uses the same one. */
export const GRAIN_SEED = 0x52435054;

export interface GrainStats {
  /** The raw field's mean and sigma, before levelling. */
  rawMean: number;
  rawSigma: number;
  /** The levelled field's mean and sigma — the §5.7 target, measured. */
  mean: number;
  sigma: number;
  /** The gains actually used, after the iOS factor. */
  gains: { white: number; ink: number };
}

export interface GrainHandle {
  /** The host element the tile was attached to. */
  el: HTMLElement;
  stats: GrainStats;
  /** Detach, restore the host to inert and revoke the blob URL. */
  dispose(): void;
}

/** One handle per host, so `attachGrain` is idempotent under StrictMode. */
const HOSTS = new WeakMap<HTMLElement, GrainHandle>();

/** A stable 32-bit hash of a lattice point: the value-noise lattice value. */
function latticeValue(ix: number, iy: number, seed: number): number {
  let h = seed ^ 0x811c9dc5;
  h = Math.imul(h ^ (ix + 0x9e3779b9), 0x01000193) >>> 0;
  h = Math.imul(h ^ (iy + 0x85ebca6b), 0x01000193) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491) >>> 0;
  h ^= h >>> 13;
  return (h >>> 8) / 0x01000000; // [0, 1)
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/**
 * One octave of tiling value noise. The lattice period is `TILE / cell`, which
 * is 8 at 48px and 32 at 12px — both whole, so the tile wraps seamlessly and the
 * `background-repeat: repeat` has no visible seam.
 */
function octave(x: number, y: number, cell: number, seed: number): number {
  const period = GRAIN_TILE / cell;
  const fx = x / cell;
  const fy = y / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smooth(fx - ix);
  const ty = smooth(fy - iy);
  const wrap = (i: number): number => ((i % period) + period) % period;
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);
  const y0 = wrap(iy);
  const y1 = wrap(iy + 1);
  const v00 = latticeValue(x0, y0, seed);
  const v10 = latticeValue(x1, y0, seed);
  const v01 = latticeValue(x0, y1, seed);
  const v11 = latticeValue(x1, y1, seed);
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}

/** `true` on an iOS display, where the panel's own dither adds to the grain. */
export function isIosDisplay(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ reports as a Mac; the touch points are what separate them.
  return /Macintosh/.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
}

/**
 * Build the tile. Returns the canvas and the measured statistics, so the
 * levelling is checkable rather than asserted.
 */
export function buildGrainTile(opts: { seed?: number; ios?: boolean } = {}): {
  canvas: HTMLCanvasElement;
  stats: GrainStats;
} {
  const seed = opts.seed ?? GRAIN_SEED;
  const ios = opts.ios ?? isIosDisplay();
  const n = GRAIN_TILE;
  const field = new Float32Array(n * n);

  /*
   * The two octaves fall off by half, normalised to sum to 1 (2/3 at 48px,
   * 1/3 at 12px), so the 48px structure carries the paper's grain and the 12px
   * one its tooth. `white` is per-pixel, which is what gives the tile the
   * high-frequency half §5.7 asks for at 0.4.
   */
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = (2 / 3) * octave(x, y, GRAIN_OCTAVES[0], seed) + (1 / 3) * octave(x, y, GRAIN_OCTAVES[1], seed ^ 0x5bf03635);
      const w = latticeValue(x, y, seed ^ 0x27d4eb2f);
      field[y * n + x] = GRAIN_MIX.value * v + GRAIN_MIX.white * w;
    }
  }

  // Histogram-level to the §5.7 target: an affine map on the measured moments.
  let sum = 0;
  for (let i = 0; i < field.length; i++) sum += field[i];
  const rawMean = sum / field.length;
  let varsum = 0;
  for (let i = 0; i < field.length; i++) varsum += (field[i] - rawMean) ** 2;
  const rawSigma = Math.sqrt(varsum / field.length);
  const k = rawSigma > 1e-9 ? GRAIN_TARGET.sigma / rawSigma : 0;

  let lsum = 0;
  let lvar = 0;
  for (let i = 0; i < field.length; i++) {
    const v = Math.min(1, Math.max(0, GRAIN_TARGET.mean + (field[i] - rawMean) * k));
    field[i] = v;
    lsum += v;
  }
  const mean = lsum / field.length;
  for (let i = 0; i < field.length; i++) lvar += (field[i] - mean) ** 2;
  const sigma = Math.sqrt(lvar / field.length);

  const gains = ios
    ? { white: GRAIN_GAIN.white * GRAIN_IOS_FACTOR, ink: GRAIN_GAIN.ink * GRAIN_IOS_FACTOR }
    : { white: GRAIN_GAIN.white, ink: GRAIN_GAIN.ink };

  const canvas = document.createElement("canvas");
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("grain: no 2d context");
  const img = ctx.createImageData(n, n);
  for (let i = 0; i < field.length; i++) {
    const d = field[i] - 0.5;
    const o = i * 4;
    if (d >= 0) {
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(Math.min(255, d * gains.white));
    } else {
      img.data[o] = GRAIN_INK[0];
      img.data[o + 1] = GRAIN_INK[1];
      img.data[o + 2] = GRAIN_INK[2];
      img.data[o + 3] = Math.round(Math.min(255, -d * gains.ink));
    }
  }
  ctx.putImageData(img, 0, 0);

  return { canvas, stats: { rawMean, rawSigma, mean, sigma, gains } };
}

/**
 * Attach the grain to its host. Idempotent: a second call disposes the first,
 * so StrictMode's mount -> unmount -> mount leaves exactly one layer and
 * `?shot=1` stills are byte-comparable (BUILD-PLAN §1 rule 8).
 */
export function attachGrain(
  opts: { host?: HTMLElement | string; seed?: number; ios?: boolean } = {},
): GrainHandle | null {
  if (typeof document === "undefined") return null;
  const sel = opts.host ?? "#r-grain";
  const el = typeof sel === "string" ? document.querySelector<HTMLElement>(sel) : sel;
  if (!el) return null;

  const prev = HOSTS.get(el);
  prev?.dispose();

  const { canvas, stats } = buildGrainTile({ seed: opts.seed, ios: opts.ios });

  let url: string | null = null;
  let disposed = false;
  const apply = (src: string) => {
    if (disposed) return;
    el.style.position = "fixed";
    el.style.inset = "0";
    el.style.pointerEvents = "none";
    el.style.backgroundImage = `url(${src})`;
    el.style.backgroundRepeat = "repeat";
    // The per-pixel alpha carries the strength, so the LAYER is fully opaque and
    // blends NORMALLY. This is the whole point of the signed tile (§5.7).
    el.style.mixBlendMode = "normal";
    el.style.opacity = "1";
    el.style.zIndex = "2147483645";
    el.dataset.rcptGrain = "1";
  };

  /*
   * A blob URL, per §5.7, with a data URL as the synchronous fallback: a still
   * taken in the same frame as the attach must not catch a grainless paper, and
   * `toBlob` is a task later. The blob replaces it as soon as it resolves.
   */
  apply(canvas.toDataURL("image/png"));
  canvas.toBlob((blob) => {
    if (!blob || disposed) return;
    url = URL.createObjectURL(blob);
    apply(url);
  }, "image/png");

  const handle: GrainHandle = {
    el,
    stats,
    dispose() {
      if (disposed) return;
      disposed = true;
      HOSTS.delete(el);
      if (url) URL.revokeObjectURL(url);
      // Back to inert: the host carries no styling of its own (REQUESTS).
      el.style.position = "";
      el.style.inset = "";
      el.style.pointerEvents = "";
      el.style.backgroundImage = "";
      el.style.backgroundRepeat = "";
      el.style.mixBlendMode = "";
      el.style.opacity = "";
      el.style.zIndex = "";
      delete el.dataset.rcptGrain;
    },
  };
  HOSTS.set(el, handle);
  return handle;
}

