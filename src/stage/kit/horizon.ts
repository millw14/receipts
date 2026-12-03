/**
 * src/stage/kit/horizon.ts — THE "CITY". Owner `kitC`. DESIGN §1.5, §1.7, §1.8.
 *
 * ```
 * Sky dome   r 1900, mat's createSkyDome (the compressed 0-1.5/10/40 ramp + the sun disc)
 * Ridges     TWO RING SEGMENTS, never planes: front R 700 (`ridgeFront` #C8C1D8, h 18-46 m),
 *            back R 900 (`ridgeBack` #AFA7C6, h 30-70 m). Profile = a 120-point daily close
 *            series, min-max normalised: `IntroData.ridge` when it is non-empty (the P1
 *            easter egg), RIDGE_SEED here when it is not (P0). PIECEWISE-LINEAR through the
 *            120 closes — the series drawn as a LINE chart — with a torn deckle of <= 0.4 m
 *            along the edge (ERRATA 2026-12-03 18:18). Each ring runs down past the plain to
 *            y -RIDGE_SKIRT, so no strip of dome shows between the ground's far edge and the
 *            ridge's foot (see THE WHITE STRIP below)
 * Ridge haze RE-TUNED (ERRATA 18:18, ridge rings only): mix(col, sky.haze, 0.10 x (1 -
 *            exp(-(R - 60) / 1700))), R in METRES and by RING RADIUS — one constant per
 *            ridge, not per pixel. §1.8's ridge rows are graded AS DRAWN; see below
 * Silos      5 thermal rolls, r 15 x 25, at 380-620 m, each with an end-cap spiral line
 * Spindles   3 at 250-500 m: 60 m pins with 4 impaled slips each, slips in `stub`
 * Clouds     3 torn-receipt clouds 60-90 x 6 x 0.5 m, `cloud` #F2EFF6 / explicit shade
 *            #D2C9E3 (ERRATA 18:20: a paper-family violet on the world ink's hue axis, was
 *            #848286), each a slit-edged strip with TORN ends, y 120-200, drifting +X at
 *            0.6 m per path-s through a mod() wrap over 1600 m
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * THE RIDGE ROWS, GRADED AS DRAWN (ERRATA 2026-12-03 18:18). The 1b-b build hazed both rings
 * toward `sky.hor` by the full `1 - exp(-(R - 60)/1700)` (0.314 at R 700, 0.390 at R 900),
 * which lifted them to L* 84.0 and 80.5 against an L* 86 band: 1.10 : 1 and dL* 3.5 as drawn,
 * both rings above L* 78 so the heroHole census could not see them at all, and the merged K0
 * frame read as faint lilac rectangles. The tokens stay (§1.8); the haze is what moved. Its
 * TARGET is now `sky.haze`, the 1.5° band the ridges actually stand in, and its STRENGTH is
 * 0.10 of the law. Why so little: the binding row is sky horizon / ridgeBack >= 1.5 : 1,
 * graded against the sky directly above the back ridge as drawn (L* 86.2, the stricter of the
 * two readings) — even the UNHAZED token only reaches 1.60 : 1 there, and at strength 0.28
 * the row fails. 0.10 leaves 1.57 : 1 with every other row clear: ridgeFront / ridgeBack
 * 1.30 : 1 and dL* 8.85, ridgeFront under the sky above it by dL* 6.9, and ridgeFront still
 * L* 79.6 — above the paper line, which matters because its ~13 % of the hero hole would
 * otherwise drop into the mid band and break §1.8's midPct <= 25.
 *
 * THE WHITE STRIP (found at the 1b-b art gate). The merged K0 frame carried a hard L* 93.5
 * band ~10 CSS px tall just above the ground. It is NOT §1.5's horizon band: it lies BELOW the
 * geometric horizon (K0 horizon CSS y 677.8, strip 688-698) where `mat`'s dome deliberately
 * paints `sky.hor` flat ("the ground plane covers it in every key"). The ground does not: it
 * ends 300 m out (402 m from the K0 eye, -0.385°) and the ridge's foot stands at y 0 on the
 * R 700 ring (802 m, -0.193°), so 0.19° of flat dome showed between them. The ridges now
 * carry a skirt to y -RIDGE_SKIRT, so inside the 260° arc every ray that clears the ground's
 * far edge lands on ridge, and the land reads continuous up to the torn edge.
 *
 * WHY EVERY HORIZON SURFACE IS `unlit`, AND WHERE THE HAZE GOES.
 *
 * `InkPaperParams.unlit` is documented in the frozen seam as "horizon, sky-facing flats"
 * (`types.ts:279`), and §1.5 asks for "no outlines and flat two-tone shading" on the
 * background pass. Both ridge haze and §1.5's general background haze are stated as a mix of
 * the object's own colour toward `sky.hor` — i.e. as a COLOUR, not as a light term — so the
 * haze is baked into `uLit` and the surface is drawn unlit. That is the only arrangement in
 * which the shipped shader reproduces §1.5's formula exactly; a lit horizon surface would put
 * the terminator and the grain between the formula and the pixel. `ridgeContrast()` returns
 * the token pair and the hazed (as-uploaded) pair with no renderer; the GRADED numbers are
 * read off the rendered K0 frame, because the sky behind a ridge is a per-pixel ramp.
 *
 * THE BACKGROUND DRAW BUDGET (§9.3: background pass <= 9) is spent here, all of it:
 * sky 1 + ridgeFront 1 + ridgeBack 1 + silos 1 + silo spirals 1 + spindle pins 1 +
 * spindle slips 1 + clouds 1 = 8. The sun disc is NOT a ninth: `mat`'s dome shader draws the
 * 2.2 deg disc and the 6 deg halo itself, so `sunDisc` here is an anchor Object3D on the sun
 * ray and nothing is drawn for it.
 *
 * SILOS LIE DOWN, axis along Z, caps toward +Z. §1.5 pairs the cylinder with "an end-cap
 * spiral line", and a standing silo's cap is horizontal: it is invisible from K0 (y 2.7,
 * looking level) and 400 m outside the K6 frame, so the spiral would be geometry nobody can
 * ever see. Lying on its side the cap faces the hero camera and the spiral reads as the end
 * of a paper roll, which is what "thermal-roll" describes.
 * ---------------------------------------------------------------------------------------
 */
import * as THREE from 'three';
import { BITE } from '../materials/InkPaperMaterial';
import { OUTLINE_HEX, WIDTH, outlineMaterial } from '../materials/EdgeLines';
import { LineSegments2 } from '../materials/lines/LineSegments2';
import { LineSegmentsGeometry } from '../materials/lines/LineSegmentsGeometry';
import { SKY, createSkyDome, hazeAt, type SkyDome } from '../materials/SkyDome';
import { lcg } from '../textures/worley';
import type { CreateHorizon, HorizonProp, Mats } from '../types';

// ---------------------------------------------------------------------------
// §1.5's numbers.
// ---------------------------------------------------------------------------

/** DESIGN §1.5 / §1.8: the two ridge rings, their radii, their height bands, their tokens. */
export const RIDGE = {
  front: { R: 700, lo: 18, hi: 46, lit: '#C8C1D8' },
  back: { R: 900, lo: 30, hi: 70, lit: '#AFA7C6' },
} as const;
export type RidgeId = keyof typeof RIDGE;

/** DESIGN §1.5: ridge haze is `1 − exp(−(R − 60) / 1700)`, by RING RADIUS, R in metres. */
export const RIDGE_HAZE_R0 = 60;
export const RIDGE_HAZE_K = 1700;
/**
 * ERRATA 2026-12-03 18:18: "the haze's strength and target may be re-tuned for the two ridge
 * rings only". Strength scales §1.5's law; the target is the 1.5° band's `sky.haze`, which is
 * the sky the ridges stand in. Derivation in this file's header.
 */
export const RIDGE_HAZE_STRENGTH = 0.1;
export const RIDGE_HAZE_TARGET: string = SKY.haze;   // `sky.haze` #DCD3E8

/** The number of samples in a ridge profile — §1.5's "last 120 days". */
export const RIDGE_SAMPLES = 120;

/**
 * ERRATA 2026-12-03 18:18 (2): the torn-paper deckle along each ridge edge. Amplitude <= 0.4 m
 * (the ruling's ceiling), ALTERNATING up/down, |offset| = 0.24 + 0.16 r² m (fine fibre with
 * the odd full-depth tooth), spacing 0.35 + 0.65 q² m along the arc (r, q seeded uniforms).
 *
 * WHY THESE BOUNDS — the "no constant-height run > 8 CSS px" floor is met by the edge's own
 * construction, not by the luck of the series. Neighbours alternate, so they always differ by
 * >= 2 × 0.24 m; the flattest stretch of silhouette is the crest of one tooth, and the edge
 * stays inside one device row there for about spacing / |offset| = 1.00 / 0.24 = 4.2 DEVICE
 * px — independent of distance and of zoom, because both the tooth's height and its width
 * scale with the same metres-to-pixels factor — PROVIDED the tooth is at least ~1 device px
 * tall. That proviso is why the floor is 0.24 and not lower: at 0.15 the K0 teeth at dpr 1
 * (1440 × 900, the "mid" tier) are sub-pixel, rasterise flat, and the back ridge held one row
 * for 16 CSS px. At 0.24 the same frame measures 5 / 7 CSS px (front / back).
 * Measured on the way here: a 2.16 m / 0.12 m ceiling (18 device px) held a K0 row for 8.89 CSS
 * px at 1440 × 900, and 1.50 / 0.12 (12.5 device px) held one for 7.75 CSS px at 1920 × 1080,
 * dpr 1.42 — so the bound is device-px-limited exactly as derived.
 */
export const RIDGE_DECKLE_M = 0.4;
export const RIDGE_DECKLE_MIN_M = 0.24;
export const RIDGE_DECKLE_STEP_M: readonly [number, number] = [0.35, 1.0];
/**
 * How far below the plain each ring runs. K0 needs 2.7 m (the ray over the ground's far edge
 * at 402 m reaches the R 700 ring at y −2.7); a raised camera needs more —
 * `H × (1 − dRing / dGroundEdge)`, e.g. −120 m for a 60 m eye 250 m from the edge — and the
 * skirt costs no triangle, so it is generous.
 */
export const RIDGE_SKIRT = 200;
/**
 * The back ring reads the SAME series, rotated by this many closes. One station point reading
 * the same 120 closes twice silhouettes as one ridge with a ledge, and §1.5 asks for two.
 * 54, measured on K0's frame rather than taken as a round third: at the 1b-b shift of 40 the
 * front ridge's top edge met the sky in 0 columns of the K0 frame (the back ring stood above
 * it everywhere), so §1.8's new "ridgeFront vs the sky directly above it" row had no pixels to
 * grade. At 54 the front ring crests the back at the left of the frame (CSS x 0 → 144 at
 * 1440 × 900, where the silos leave it bare) and the back ring rises behind it from there to
 * the right edge, so both silhouettes meet the sky.
 */
export const RIDGE_BACK_SHIFT = 54;

/**
 * §1.5's word is "ring SEGMENT", so the 120 columns span an ARC and not the whole circle.
 *
 * 260° centred on −Z. Why not 360°: the hero hole is 26.28° of horizontal field at K0, and a
 * full ring puts 120 ÷ (360/26.28) = **8.8** of the 120 closes in that window — a skyline of
 * nine steps, which reads as a flat wall and is the exact failure §1.5's sentence exists to
 * prevent. On 260° the same window holds 12.1. Why not narrower: K4 stands at x −175 and
 * looks along +X, which is θ 90°, so the arc has to reach at least from θ 60° to θ 300° or
 * the aerial-approach key sees the arc's own cut end.
 */
export const RIDGE_ARC_DEG = 260;
/** The arc is centred on −Z (θ 180° in `ridgeRing`'s parametrisation), which is K0's look. */
export const RIDGE_ARC_CENTRE_DEG = 180;

/** DESIGN §1.5: 5 silos, r 15 × 25, at 380–620 m. */
export const SILO = { count: 5, r: 15, len: 25, near: 380, far: 620 } as const;
/** DESIGN §1.5: 3 spindles at 250–500 m, 60 m pins, 4 impaled slips each. */
export const SPINDLE = { count: 3, h: 60, r: 0.45, near: 250, far: 500, slips: 4 } as const;
/** DESIGN §1.5: 3 clouds, 60–90 × 6 × 0.5 m, at y 120–200. */
export const CLOUD = { count: 3, wMin: 60, wMax: 90, h: 6, d: 0.5, yMin: 120, yMax: 200 } as const;
/** DESIGN §1.5: clouds drift +X at 0.6 m per path-s through a `mod()` wrap over 1600 m. */
export const CLOUD_DRIFT = 0.6;
export const CLOUD_WRAP = 1600;
/**
 * DESIGN §1.5 / §1.8: `cloud` #F2EFF6 with an EXPLICIT shade (uBite 0.00).
 *
 * THE SHADE IS #D2C9E3 (ERRATA 2026-12-03 18:20; `#848286` is void — a neutral grey at
 * L* 54.6, inside the 45–78 band §1.8 forbids, and the darkest thing in the upper frame).
 * CIELAB L* 82.39, C* 14.18, h 304.16° — the world ink #3E2F8F sits at h 303.71°, so this is a
 * paper-family violet on the ink's own hue axis, 0.45° off it after 8-bit rounding. Chosen BY
 * THE AS-DRAWN WINDOW, not by taste: the sky behind the K0 clouds is L* ≈ 89.0 (so <= 84.0
 * clears dL* 5) and ridgeFront as drawn is L* 79.6 (so > 79.6 keeps the clouds lighter than
 * both ridges); 82.4 sits inside both with ~1.6 L* to spare each way, and a little more
 * chroma than ridgeFront's C* 12.6 so the violet reads in the cloud and not only in the haze.
 *
 * NO DISTANCE HAZE on the clouds, deliberately. §1.5's background haze at the clouds'
 * 860–1340 m is 0.62–0.77 toward `sky.hor`; applied to any shade it lands within ~2 L* of the
 * sky and the ruling's dL* >= 5 becomes unreachable, and a token dark enough to survive it
 * (L* ≈ 53) is exactly the grey the ruling voided. The shade is therefore drawn as authored,
 * which is what makes "the hex" and "as drawn" the same number.
 */
export const CLOUD_LIT = '#F2EFF6';
export const CLOUD_SHADE = '#D2C9E3';
/** The clouds' TORN ends (ERRATA 18:20): fibre teeth in metres, and how far a tear slants. */
export const CLOUD_TEAR = { teeth: [0.22, 0.75] as const, slant: [1.2, 4.2] as const, bite: [1.0, 1.9] as const };

/**
 * DESIGN §1.5's day mix: "from beat 3 the zenith lerps toward `sky.topDay` with the light
 * drift's normalised u". Beat 3's hold is T 24.0–27.0 (§1.6's derivation) and the drift ends
 * at T 34.0 (§1.6), so the mix runs 24.0 → 34.0 — the tail of the same drift, gated at beat 3.
 */
export const DAY_T0 = 24.0;
export const DAY_T1 = 34.0;

/** The seed for every placement in this file, so two runs put the same roll in the same spot. */
export const HORIZON_SEED = 0x52435048;

/**
 * §1.5: horizon objects take "flat two-tone shading", so their grain is ZERO.
 *
 * Not a taste call. §1.7's grain crossfades its two octaves by `o = log2(viewDepth)` to keep
 * blobs "1–1.5 CSS px from 96 m to 1.5 m"; the ridges are at 700–900 m, seven octaves past
 * that range's far end, and `GRAIN.paper` on them rendered as per-pixel salt and pepper
 * across the whole hero band. `uGrainK` 0 is what "flat" means in the shipped shader.
 */
export const HORIZON_GRAIN = 0;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---------------------------------------------------------------------------
// The P0 ridge profile.
// ---------------------------------------------------------------------------

/**
 * `kit/horizon.ts`'s seeded fallback series — DESIGN §1.5's P0 ridge.
 *
 * 120 synthetic daily closes, NOT a recorded price history: a geometric random walk with a
 * mild upward drift, from one fixed seed, so the P0 ridge is identical in every still and in
 * every owner's gate. The live SOL-PERP series is the P1 easter egg and arrives as
 * `IntroData.ridge` (§5.8), which `createHorizon` prefers whenever it is non-empty.
 *
 * Raw closes, oldest first, in the same shape §5.8 gives: `normaliseRidge` does the min-max.
 */
export const RIDGE_SEED: readonly number[] = (() => {
  const rnd = lcg(HORIZON_SEED);
  const out: number[] = [];
  let p = 118;
  for (let i = 0; i < RIDGE_SAMPLES; i += 1) {
    // ±3.1 % a day with a +0.22 % drift: a skyline with real runs in it rather than noise.
    p *= 1 + 0.0022 + (rnd() - 0.5) * 0.062;
    out.push(p);
  }
  return out;
})();

/**
 * Min-max normalise a close series onto 0..1 and resample it to `RIDGE_SAMPLES` points.
 *
 * A flat series (every close equal) normalises to 0.5 and not to 0/0: a ridge of height `lo`
 * all the way round is a wall, which is the exact failure §1.5's "ring segments and not
 * straight planes" exists to prevent.
 */
export function normaliseRidge(series: readonly number[]): number[] {
  if (series.length === 0) return new Array<number>(RIDGE_SAMPLES).fill(0.5);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of series) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return new Array<number>(RIDGE_SAMPLES).fill(0.5);
  const span = hi - lo;
  const unit = series.map((v) => (span <= 0 || !Number.isFinite(v) ? 0.5 : (v - lo) / span));
  if (unit.length === RIDGE_SAMPLES) return unit;
  // Linear resample, so a series of any length still gives one sample per ring column.
  const out: number[] = [];
  for (let i = 0; i < RIDGE_SAMPLES; i += 1) {
    const u = (i / (RIDGE_SAMPLES - 1)) * (unit.length - 1);
    const a = Math.floor(u);
    const b = Math.min(a + 1, unit.length - 1);
    out.push(unit[a] + (unit[b] - unit[a]) * (u - a));
  }
  return out;
}

/** DESIGN §1.5's law `1 − exp(−(R − 60) / 1700)`, clamped at 0 inside R 60 — unscaled. */
export function ridgeHazeLaw(R: number): number {
  return clamp01(1 - Math.exp(-(R - RIDGE_HAZE_R0) / RIDGE_HAZE_K));
}

/** The haze factor the ridges are DRAWN with: the law × `RIDGE_HAZE_STRENGTH` (ERRATA 18:18). */
export function ridgeHaze(R: number): number {
  return RIDGE_HAZE_STRENGTH * ridgeHazeLaw(R);
}

/**
 * `mix(col, RIDGE_HAZE_TARGET, ridgeHaze(R))` in LINEAR RGB, which is where the shader's `mix`
 * lives.
 *
 * `new THREE.Color(hex)` converts sRGB → linear on assignment under three's colour
 * management, so `lerp` here is the same arithmetic the GLSL does and the returned colour can
 * be handed straight to `uLit`.
 */
export function hazedRidgeColor(id: RidgeId): THREE.Color {
  const col = new THREE.Color(RIDGE[id].lit);
  return col.lerp(new THREE.Color(RIDGE_HAZE_TARGET), ridgeHaze(RIDGE[id].R));
}

/** Rec. 709 relative luminance of a LINEAR triple — the same function `debug.ts` uses. */
function lum(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}
/** CIE L* from relative luminance, D65, the full piecewise form. */
function lStar(Y: number): number {
  return Y <= 0.008856 ? 903.2963 * Y : 116 * Math.cbrt(Y) - 16;
}

export interface RidgePair {
  frontY: number; backY: number; ratio: number;
  frontL: number; backL: number; dL: number;
}

/**
 * §1.8's `ridgeFront / ridgeBack` delta row, computed BOTH ways with no renderer.
 *
 * `token` is the two palette entries. `hazed` is the colour this file uploads after the
 * re-tuned ring-radius haze — what an unlit, grain-free ridge draws, up to 8-bit rounding.
 * The GRADE is taken on the rendered frame (ERRATA 18:18); this is its arithmetic check.
 */
export function ridgeContrast(): { token: RidgePair; hazed: RidgePair } {
  const pair = (f: THREE.Color, b: THREE.Color): RidgePair => {
    const fy = lum(f);
    const by = lum(b);
    return {
      frontY: fy, backY: by, ratio: by > 0 ? fy / by : Infinity,
      frontL: lStar(fy), backL: lStar(by), dL: lStar(fy) - lStar(by),
    };
  };
  return {
    token: pair(new THREE.Color(RIDGE.front.lit), new THREE.Color(RIDGE.back.lit)),
    hazed: pair(hazedRidgeColor('front'), hazedRidgeColor('back')),
  };
}

// ---------------------------------------------------------------------------
// Clouds.
// ---------------------------------------------------------------------------

/**
 * DESIGN §1.5's drift and wrap: `+X at 0.6 m per path-s` through a `mod()` over 1600 m,
 * centred so the band runs x −800 → +800.
 *
 * PURE in (x0, T), which is what lets the "no pop" accept be a measurement: the wrap is a
 * single discontinuity of exactly `CLOUD_WRAP` metres and `cloudWrapT` says when each cloud
 * reaches it.
 */
export function cloudX(x0: number, T: number): number {
  const half = CLOUD_WRAP / 2;
  const x = x0 + CLOUD_DRIFT * T + half;
  return ((x % CLOUD_WRAP) + CLOUD_WRAP) % CLOUD_WRAP - half;
}

/** The first path-time at which a cloud starting at `x0` crosses the wrap seam. */
export function cloudWrapT(x0: number): number {
  const half = CLOUD_WRAP / 2;
  return (half - x0) / CLOUD_DRIFT;
}

// ---------------------------------------------------------------------------
// Geometry.
// ---------------------------------------------------------------------------

/** The angle of close `i` on the arc: the 120 closes span it end to end, evenly. */
export function closeTheta(i: number, n: number = RIDGE_SAMPLES): number {
  const span = (RIDGE_ARC_DEG * Math.PI) / 180;
  const t0 = ((RIDGE_ARC_CENTRE_DEG * Math.PI) / 180) - span / 2;
  return t0 + (i / (n - 1)) * span;
}

export interface RidgeEdge {
  /** Arc angle of every edge vertex, ascending. */
  theta: number[];
  /** Height of every edge vertex, metres. */
  y: number[];
  /** The straight line through the closes at that vertex, before the deckle. */
  line: number[];
  /** Index into theta/y of close i, for i in 0..n-1. */
  closeAt: number[];
}

/**
 * ONE ridge's top edge: PIECEWISE-LINEAR through its closes — the series as a LINE chart
 * (ERRATA 2026-12-03 18:18), never a step — plus a torn-paper deckle between them.
 *
 * Each close sits exactly on its own vertex (deckle 0 there), so the polyline provably passes
 * through all 120 closes; between two closes the vertices lie on the straight segment joining
 * them, offset up or down by the deckle, alternating, |offset| in [RIDGE_DECKLE_MIN_M 0.24,
 * RIDGE_DECKLE_M 0.40] m, one every 0.35–1.0 m of arc (the last gap before a close <= 1.175 m).
 *
 * PURE in (R, heights, seed): the same arguments give the same edge, so a test can check it
 * with no renderer.
 */
export function ridgeEdge(R: number, heights: readonly number[], seed: number): RidgeEdge {
  const n = heights.length;
  const rnd = lcg(seed);
  const theta: number[] = [];
  const y: number[] = [];
  const line: number[] = [];
  const closeAt: number[] = [];
  const [s0, s1] = RIDGE_DECKLE_STEP_M;
  let sign = rnd() < 0.5 ? -1 : 1;
  for (let i = 0; i < n; i += 1) {
    const a = closeTheta(i, n);
    closeAt.push(theta.length);
    theta.push(a); y.push(heights[i]); line.push(heights[i]);
    if (i === n - 1) break;
    const dA = closeTheta(i + 1, n) - a;
    const segM = R * dA;                       // metres of arc between the two closes
    let s = s0 + rnd() * (s1 - s0);
    while (s < segM - s0 * 0.5) {
      const u = s / segM;
      const l = heights[i] + (heights[i + 1] - heights[i]) * u;
      // Skewed toward fine fibre (r²) with the occasional full-depth tooth, and a spacing
      // drawn on its own — a pinking-shears zigzag is regular in both, a tear is in neither.
      const r = rnd();
      const mag = RIDGE_DECKLE_MIN_M + r * r * (RIDGE_DECKLE_M - RIDGE_DECKLE_MIN_M);
      theta.push(a + u * dA);
      line.push(l);
      y.push(l + sign * mag);
      sign = -sign;
      const q = rnd();
      s += s0 + q * q * (s1 - s0);
    }
  }
  return { theta, y, line, closeAt };
}

/**
 * One ridge as a RING SEGMENT whose top is `edge` and whose foot runs down to −RIDGE_SKIRT.
 *
 * A `RIDGE_ARC_DEG` arc centred on `RIDGE_ARC_CENTRE_DEG`, which is what "segment" means.
 * Indexed: two vertices per edge vertex (top, foot), two triangles between neighbours —
 * ~6.4 k triangles at R 700 and ~8.2 k at R 900, on the background pass only.
 *
 * Wound so the face normal points INWARD, toward the ring's axis, because every camera in the
 * piece is inside both rings: foot(θj) → top(θj) → top(θj+1), then foot(θj) → top(θj+1) →
 * foot(θj+1), the same order the 1b-b columns used.
 */
function ridgeRing(R: number, edge: RidgeEdge): THREE.BufferGeometry {
  const m = edge.theta.length;
  const pos = new Float32Array(m * 2 * 3);
  const nor = new Float32Array(m * 2 * 3);
  for (let j = 0; j < m; j += 1) {
    const s = Math.sin(edge.theta[j]);
    const c = Math.cos(edge.theta[j]);
    const x = R * s; const z = R * c;
    pos.set([x, -RIDGE_SKIRT, z, x, edge.y[j], z], j * 6);
    nor.set([-s, 0, -c, -s, 0, -c], j * 6);
  }
  const idx: number[] = [];
  for (let j = 0; j < m - 1; j += 1) {
    const foot0 = 2 * j; const top0 = 2 * j + 1;
    const foot1 = 2 * j + 2; const top1 = 2 * j + 3;
    idx.push(foot0, top0, top1, foot0, top1, foot1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/**
 * ONE torn-receipt cloud's outline, in METRES, centred on its own origin: a slit-edged strip
 * `w` long and at most `CLOUD.h` tall whose two ENDS are torn (ERRATA 2026-12-03 18:20).
 *
 * The 1b-b cloud was one unit outline scaled 60–90× in x, so its tear became long flat runs
 * and its ends were square cuts: a grey bar. A receipt has two kinds of edge, and this draws
 * both: the long edges are the roll's slit — clean, following a gentle lengthwise drift so
 * the strip is not a ruler — and the ends are where it was torn off, so each end is a SLANTED
 * tear line with fibre teeth alternating across it and one deeper bite. Every number is in
 * metres at true size, so the deckle is the same scale on a 60 m cloud and a 90 m one.
 *
 * Returned CLOCKWISE in (x, y), top edge left → right first, as `THREE.ShapeUtils` expects.
 */
export function cloudOutline(w: number, seed: number): Array<[number, number]> {
  const rnd = lcg(seed);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const half = CLOUD.h / 2;
  // Lengthwise drift of the strip's centre line, and a slight narrowing where it turns.
  const waveA = lerp(0.9, 1.4, rnd());
  const waveK = lerp(0.75, 1.25, rnd());
  const waveP = rnd() * Math.PI * 2;
  const thinP = rnd() * Math.PI * 2;
  const yc = (x: number) => waveA * Math.sin((x / w) * Math.PI * 2 * waveK + waveP);
  const hh = (x: number) => half * (0.88 + 0.12 * Math.cos((x / w) * Math.PI * 2 * 1.3 + thinP));

  // Each end's tear: where it meets the top and the bottom slit (one corner pulled in by the
  // slant, so the tear runs across the strip at an angle, as a hand tear does).
  const tear = (end: -1 | 1) => {
    const slant = lerp(CLOUD_TEAR.slant[0], CLOUD_TEAR.slant[1], rnd());
    const topIn = rnd() < 0.5;
    const xTop = end * (w / 2 - (topIn ? slant : 0));
    const xBot = end * (w / 2 - (topIn ? 0 : slant));
    return { xTop, xBot };
  };
  const L = tear(-1);
  const R = tear(1);

  const out: Array<[number, number]> = [];
  // Top slit, left → right, a vertex every ~2 m.
  const nTop = Math.max(8, Math.round((R.xTop - L.xTop) / 2));
  for (let k = 0; k <= nTop; k += 1) {
    const x = lerp(L.xTop, R.xTop, k / nTop);
    out.push([x, yc(x) + hh(x)]);
  }
  // A tear from (xa, top) down to (xb, bottom): teeth alternate across the line, one bite.
  // Irregular in BOTH directions: the rows a tooth sits on are jittered, the teeth lean
  // outward more often than in (fibre pulls out of a tear), and one bite goes deep. A tooth
  // on every row, alternating, read as a comb in the first K0 render of this pass.
  const tearPts = (xa: number, xb: number, end: -1 | 1): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    const steps = 9;
    const biteAt = 2 + Math.floor(rnd() * (steps - 4));
    const yTop = yc(xa) + hh(xa);
    const yBot = yc(xb) - hh(xb);
    for (let k = 1; k < steps; k += 1) {
      const v = (k + (rnd() - 0.5) * 0.7) / steps;
      const x0 = lerp(xa, xb, v);
      const r = rnd();
      let dx = r < 0.3
        ? -lerp(0.05, CLOUD_TEAR.teeth[0], rnd())
        : lerp(CLOUD_TEAR.teeth[0], CLOUD_TEAR.teeth[1], rnd());
      if (k === biteAt) dx = -lerp(CLOUD_TEAR.bite[0], CLOUD_TEAR.bite[1], rnd());   // into the paper
      pts.push([x0 + end * dx, lerp(yTop, yBot, v)]);
    }
    return pts;
  };
  out.push(...tearPts(R.xTop, R.xBot, 1));
  // Bottom slit, right → left.
  const nBot = Math.max(8, Math.round((R.xBot - L.xBot) / 2));
  for (let k = 0; k <= nBot; k += 1) {
    const x = lerp(R.xBot, L.xBot, k / nBot);
    out.push([x, yc(x) - hh(x)]);
  }
  // Left tear: generated top → bottom like the right one, then walked bottom → top.
  out.push(...tearPts(L.xTop, L.xBot, -1).reverse());
  return out;
}

/**
 * The three clouds as ONE draw: each cloud's outline extruded `CLOUD.d`, concatenated into a
 * single non-indexed geometry. Positions are rewritten per `setTime` (3 × ~480 vertices),
 * which keeps three DIFFERENT outlines on one draw call — an InstancedMesh would force one
 * shared outline scaled in x, which is exactly what flattened the 1b-b tear into bars.
 */
function cloudGeometry(rows: Array<{ w: number; seed: number }>): {
  geo: THREE.BufferGeometry; local: Float32Array; ranges: Array<[number, number]>;
} {
  const parts = rows.map((r) => {
    const s = new THREE.Shape();
    const pts = cloudOutline(r.w, r.seed);
    s.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k += 1) s.lineTo(pts[k][0], pts[k][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: CLOUD.d, bevelEnabled: false, curveSegments: 1, steps: 1 });
    g.translate(0, 0, -CLOUD.d / 2);
    return g.index ? g.toNonIndexed() : g;
  });
  const count = parts.reduce((a, g) => a + g.getAttribute('position').count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const ranges: Array<[number, number]> = [];
  let v = 0;
  for (const g of parts) {
    const p = g.getAttribute('position');
    pos.set(p.array as Float32Array, v * 3);
    nor.set(g.getAttribute('normal').array as Float32Array, v * 3);
    const t = g.getAttribute('uv');
    if (t) uv.set(t.array as Float32Array, v * 2);
    ranges.push([v, v + p.count]);
    v += p.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos.slice(), 3);
  pa.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return { geo, local: pos, ranges };
}

/**
 * The 5 silos' end-cap spirals, as ONE merged `LineSegments2`: a 3-turn Archimedean spiral on
 * each +Z cap, from r 13.6 in to r 2.2. One draw for all five.
 */
function siloSpirals(places: Array<{ x: number; y: number; z: number }>): THREE.Object3D {
  const turns = 3;
  // 64 steps a turn: at 16 (the 1b-b build) the spiral read as a polyline of visible chords
  // on the K0 roll ends, which sit ~300 CSS px across in the hero hole.
  const steps = turns * 64;
  const pts: number[] = [];
  for (const p of places) {
    const zc = p.z + SILO.len / 2 + 0.05;
    let px = 0; let py = 0;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = u * turns * Math.PI * 2;
      const r = 13.6 - (13.6 - 2.2) * u;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (i > 0) pts.push(px, py, zc, x, y, zc);
      px = x; py = y;
    }
  }
  const geo = new LineSegmentsGeometry();
  geo.setPositions(pts);
  const mesh = new LineSegments2(geo, outlineMaterial(WIDTH.slip, OUTLINE_HEX));
  mesh.name = 'horizon.siloSpirals';
  mesh.computeLineDistances();
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// The prop.
// ---------------------------------------------------------------------------

export interface KitCHorizonProp extends HorizonProp {
  /** The sky dome, so a world can drive its day mix and sun ray without reaching into it. */
  readonly sky: SkyDome;
  /** Keep the dome's sun disc on the same ray as the InkPaper law and the shadow map. */
  setSunDirection(dir: THREE.Vector3): void;
  /** The 120 normalised ridge samples actually in the geometry, and where they came from. */
  profile(): { source: 'live' | 'seed'; unit: readonly number[]; frontH: number[]; backH: number[] };
  /** Each ridge's drawn top edge: the line through the closes and the deckled vertices. */
  edges(): Record<RidgeId, RidgeEdge>;
  /** The three clouds' live world centres and their wrap seams, for the "no pop" accept. */
  clouds(): Array<{ i: number; x0: number; x: number; y: number; z: number; w: number; wrapT: number }>;
  /** §1.8's `ridgeFront / ridgeBack` delta row, on the TOKENS and on the HAZED colours. */
  contrast(): ReturnType<typeof ridgeContrast>;
  state(): { T: number; day: number; draws: number; triangles: number };
}

/**
 * `satisfies CreateHorizon` and not `: CreateHorizon`, so the frozen contract is checked in
 * full while the richer read-outs survive for the dev rig and the acceptance commands.
 */
export const createHorizon = ((m: Mats, ridge: number[] | null, seed: number): KitCHorizonProp => {
  const root = new THREE.Object3D();
  root.name = 'horizon';

  const live = ridge !== null && ridge.length > 0;
  const unit = normaliseRidge(live ? ridge : RIDGE_SEED);
  void seed; // placement is seeded from HORIZON_SEED; `seed` selects nothing in §1.5.

  const disposables: Array<{ dispose(): void }> = [];
  const anchors: KitCHorizonProp['anchors'] = {} as KitCHorizonProp['anchors'];
  const anchor = (name: string, x: number, y: number, z: number): THREE.Object3D => {
    const o = new THREE.Object3D();
    o.name = `horizon.${name}`;
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };

  // --- the sky dome (mat's) ------------------------------------------------
  const sky = createSkyDome();
  root.add(sky.mesh);
  disposables.push(sky);

  // --- the two ridges -----------------------------------------------------
  const frontH = unit.map((u) => RIDGE.front.lo + (RIDGE.front.hi - RIDGE.front.lo) * u);
  // The back ring takes the SAME series on its own height band, rotated RIDGE_BACK_SHIFT
  // closes: see that constant for why 54 and not a round third.
  const backH = unit.map((_, i) => {
    const u = unit[(i + RIDGE_BACK_SHIFT) % RIDGE_SAMPLES];
    return RIDGE.back.lo + (RIDGE.back.hi - RIDGE.back.lo) * u;
  });
  const edges: Record<RidgeId, RidgeEdge> = {
    front: ridgeEdge(RIDGE.front.R, frontH, HORIZON_SEED ^ 0x0f),
    back: ridgeEdge(RIDGE.back.R, backH, HORIZON_SEED ^ 0xb0),
  };

  const ridgeMeshes: THREE.Mesh[] = [];
  for (const id of ['back', 'front'] as RidgeId[]) {
    const geo = ridgeRing(RIDGE[id].R, edges[id]);
    const mat = m.make({
      lit: hazedRidgeColor(id),
      unlit: true,
      bite: BITE.ground,
      grain: HORIZON_GRAIN,
      stipple: false,
      receiveShadow: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `horizon.ridge${id === 'front' ? 'Front' : 'Back'}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.noOutline = true;   // §1.5: horizon objects have no outlines
    // Back ridge under the front one, both under everything else on the bg pass.
    mesh.renderOrder = id === 'back' ? -900 : -890;
    root.add(mesh);
    ridgeMeshes.push(mesh);
    disposables.push({ dispose: () => geo.dispose() });
  }

  // --- 5 thermal-roll silos ------------------------------------------------
  const rnd = lcg(HORIZON_SEED ^ 0x51);
  const siloPlaces: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < SILO.count; i += 1) {
    const d = SILO.near + (SILO.far - SILO.near) * (i / (SILO.count - 1));
    // Spread them across the plain, away from the hero road's own z axis.
    const x = (i % 2 === 0 ? -1 : 1) * (90 + rnd() * 240);
    siloPlaces.push({ x, y: SILO.r, z: -d });
  }
  // 64 sides, not 16: the caps face the K0 camera at ~300 CSS px across, and a 16-gon's facets
  // read on the silhouette as a low-poly blockout. 5 × 256 triangles, background pass.
  const siloGeo = new THREE.CylinderGeometry(SILO.r, SILO.r, SILO.len, 64, 1, false);
  // Axis along Z, caps toward ±Z: see the header.
  siloGeo.rotateX(Math.PI / 2);
  const siloMean = SILO.near + (SILO.far - SILO.near) / 2;
  const siloMat = m.make({
    lit: new THREE.Color('#D8D3CC').lerp(new THREE.Color(SKY.hor), hazeAt(siloMean)),
    unlit: true,
    bite: BITE.structure,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  const silos = new THREE.InstancedMesh(siloGeo, siloMat, SILO.count);
  silos.name = 'horizon.silos';
  silos.frustumCulled = false;
  silos.castShadow = false;
  silos.receiveShadow = false;
  silos.userData.noOutline = true;
  {
    const mx = new THREE.Matrix4();
    siloPlaces.forEach((p, i) => silos.setMatrixAt(i, mx.makeTranslation(p.x, p.y, p.z)));
    silos.instanceMatrix.needsUpdate = true;
  }
  root.add(silos);
  disposables.push({ dispose: () => { siloGeo.dispose(); silos.dispose(); } });

  const spirals = siloSpirals(siloPlaces);
  root.add(spirals);

  // --- 3 receipt spindles --------------------------------------------------
  const spinPlaces: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < SPINDLE.count; i += 1) {
    const d = SPINDLE.near + (SPINDLE.far - SPINDLE.near) * (i / (SPINDLE.count - 1));
    spinPlaces.push({ x: (i === 1 ? 1 : -1) * (120 + rnd() * 180), z: -d });
  }
  const pinGeo = new THREE.CylinderGeometry(SPINDLE.r, SPINDLE.r, SPINDLE.h, 8, 1, false);
  const spinMean = SPINDLE.near + (SPINDLE.far - SPINDLE.near) / 2;
  const pinMat = m.make({
    lit: new THREE.Color('#D8D3CC').lerp(new THREE.Color(SKY.hor), hazeAt(spinMean)),
    unlit: true,
    bite: BITE.structure,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  const pins = new THREE.InstancedMesh(pinGeo, pinMat, SPINDLE.count);
  pins.name = 'horizon.spindles';
  pins.frustumCulled = false;
  pins.castShadow = false;
  pins.receiveShadow = false;
  pins.userData.noOutline = true;
  {
    const mx = new THREE.Matrix4();
    spinPlaces.forEach((p, i) => pins.setMatrixAt(i, mx.makeTranslation(p.x, SPINDLE.h / 2, p.z)));
    pins.instanceMatrix.needsUpdate = true;
  }
  root.add(pins);
  disposables.push({ dispose: () => { pinGeo.dispose(); pins.dispose(); } });

  // The impaled slips: `stub` at BITE.diecut per the 12-03 ruling, hazed and unlit like every
  // other horizon surface. 4 per spindle, one instanced draw for all twelve.
  const slipGeo = new THREE.BoxGeometry(14, 0.3, 10);
  const slipMat = m.make({
    lit: new THREE.Color('#E6E1EC').lerp(new THREE.Color(SKY.hor), hazeAt(spinMean)),
    unlit: true,
    bite: BITE.diecut,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  const slips = new THREE.InstancedMesh(slipGeo, slipMat, SPINDLE.count * SPINDLE.slips);
  slips.name = 'horizon.spindleSlips';
  slips.frustumCulled = false;
  slips.castShadow = false;
  slips.receiveShadow = false;
  slips.userData.noOutline = true;
  {
    const mx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    let k = 0;
    for (const p of spinPlaces) {
      for (let j = 0; j < SPINDLE.slips; j += 1) {
        const y = 6 + j * 12.5;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (j * 37 * Math.PI) / 180);
        mx.compose(new THREE.Vector3(p.x, y, p.z), q, one);
        slips.setMatrixAt(k, mx);
        k += 1;
      }
    }
    slips.instanceMatrix.needsUpdate = true;
  }
  root.add(slips);
  disposables.push({ dispose: () => { slipGeo.dispose(); slips.dispose(); } });

  // --- 3 clouds ------------------------------------------------------------
  interface CloudRow { i: number; x0: number; y: number; z: number; w: number; x: number; seed: number }
  const cloudRows: CloudRow[] = [];
  for (let i = 0; i < CLOUD.count; i += 1) {
    const u = i / (CLOUD.count - 1);
    cloudRows.push({
      i,
      // Spread across the band so no two reach the wrap seam together, and so none of the
      // three crosses it inside the piece's own T 0..45 (see `cloudWrapT`).
      x0: -520 + i * 330,
      y: CLOUD.yMin + (CLOUD.yMax - CLOUD.yMin) * u,
      z: -760 - i * 240,
      w: CLOUD.wMin + (CLOUD.wMax - CLOUD.wMin) * (1 - u),
      x: 0,
      seed: HORIZON_SEED ^ (0xc10 + i * 0x101),
    });
  }
  const cg = cloudGeometry(cloudRows);
  const cloudGeo = cg.geo;
  const cloudMat = m.make({
    lit: CLOUD_LIT,
    shade: CLOUD_SHADE,              // explicit shade: §1.7's 0.00 bite row
    bite: BITE.explicit,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  const clouds = new THREE.Mesh(cloudGeo, cloudMat);
  clouds.name = 'horizon.clouds';
  clouds.frustumCulled = false;
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  clouds.userData.noOutline = true;
  root.add(clouds);
  disposables.push({ dispose: () => { cloudGeo.dispose(); } });

  const cloudAnchors = cloudRows.map((c) => anchor(`cloud${c.i}`, c.x0, c.y, c.z));

  // --- the sun disc anchor (drawn BY the dome; nothing is added here) ------
  const sunDisc = anchor('sunDisc', 0, 0, 0);
  const sunRay = new THREE.Vector3(0, 0.17, -0.98).normalize();
  const placeSunDisc = () => {
    sunDisc.position.copy(sunRay).multiplyScalar(1500);
  };
  placeSunDisc();

  anchors.sunDisc = sunDisc;
  (anchors as Record<string, THREE.Object3D>).cloud0 = cloudAnchors[0];
  (anchors as Record<string, THREE.Object3D>).cloud1 = cloudAnchors[1];
  (anchors as Record<string, THREE.Object3D>).cloud2 = cloudAnchors[2];

  // --- time ---------------------------------------------------------------
  let currentT = 0;
  let day = 0;
  const cloudPos = cloudGeo.getAttribute('position') as THREE.BufferAttribute;
  const cloudArr = cloudPos.array as Float32Array;

  const applyClouds = () => {
    for (const c of cloudRows) {
      c.x = cloudX(c.x0, currentT);
      // Translate this cloud's own vertex range from its local outline; nothing scales.
      const [v0, v1] = cg.ranges[c.i];
      for (let v = v0; v < v1; v += 1) {
        cloudArr[v * 3] = cg.local[v * 3] + c.x;
        cloudArr[v * 3 + 1] = cg.local[v * 3 + 1] + c.y;
        cloudArr[v * 3 + 2] = cg.local[v * 3 + 2] + c.z;
      }
      cloudAnchors[c.i].position.set(c.x, c.y, c.z);
    }
    cloudPos.needsUpdate = true;
  };

  const setTime = (T: number) => {
    currentT = T;
    day = clamp01((T - DAY_T0) / (DAY_T1 - DAY_T0));
    sky.setDay(day);
    applyClouds();
  };
  setTime(0);

  const triangles = (): number => {
    let t = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh & { count?: number; isInstancedMesh?: boolean };
      const g = mesh.geometry as THREE.BufferGeometry | undefined;
      if (!g || !g.getAttribute) return;
      const p = g.getAttribute('position');
      if (!p) return;
      const per = g.index ? g.index.count / 3 : p.count / 3;
      t += per * (mesh.isInstancedMesh ? (mesh.count ?? 1) : 1);
    });
    return t;
  };

  const prop: KitCHorizonProp = {
    root,
    anchors,
    outlines: null,                  // §1.5: horizon objects have no outlines
    sky,

    setTime,

    setSunDirection(dir: THREE.Vector3) {
      sunRay.copy(dir).normalize();
      sky.setSunDirection(sunRay);
      placeSunDisc();
    },

    profile() {
      return { source: live ? 'live' : 'seed', unit, frontH: [...frontH], backH: [...backH] };
    },

    edges() {
      return edges;
    },

    clouds() {
      return cloudRows.map((c) => ({
        i: c.i, x0: c.x0, x: c.x, y: c.y, z: c.z, w: c.w, wrapT: cloudWrapT(c.x0),
      }));
    },

    contrast: ridgeContrast,

    state() {
      // 8 draws: sky, two ridges, silos, silo spirals, spindle pins, spindle slips, clouds.
      return { T: currentT, day, draws: 8, triangles: triangles() };
    },

    dispose() {
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      const lm = (spirals as LineSegments2).material as THREE.Material | undefined;
      (spirals as LineSegments2).geometry?.dispose();
      void lm;   // outline materials are pooled by EdgeLines and disposed there
      root.clear();
    },
  };

  void ridgeMeshes;
  return prop;
}) satisfies CreateHorizon;
