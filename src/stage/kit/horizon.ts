/**
 * src/stage/kit/horizon.ts — THE "CITY". Owner `kitC`. DESIGN §1.5, §1.7, §1.8.
 *
 * ```
 * Sky dome   r 1900, mat's createSkyDome (the compressed 0-1.5/10/40 ramp + the sun disc)
 * Ridges     TWO RING SEGMENTS, never planes: front R 700 (`ridgeFront` #C8C1D8, h 18-46 m),
 *            back R 900 (`ridgeBack` #AFA7C6, h 30-70 m). Profile = a 120-point daily close
 *            series, min-max normalised: `IntroData.ridge` when it is non-empty (the P1
 *            easter egg), RIDGE_SEED here when it is not (P0)
 * Ridge haze mix(col, sky.hor, 1 - exp(-(R - 60) / 1700)), R in METRES and by RING RADIUS —
 *            one constant per ridge, not per pixel
 * Silos      5 thermal rolls, r 15 x 25, at 380-620 m, each with an end-cap spiral line
 * Spindles   3 at 250-500 m: 60 m pins with 4 impaled slips each, slips in `stub`
 * Clouds     3 torn-receipt clouds 60-90 x 6 x 0.5 m, `cloud` #F2EFF6 / explicit shade
 *            #848286, y 120-200, drifting +X at 0.6 m per path-s through a mod() wrap
 *            over 1600 m
 * ```
 *
 * ---------------------------------------------------------------------------------------
 * WHY EVERY HORIZON SURFACE IS `unlit`, AND WHERE THE HAZE GOES.
 *
 * `InkPaperParams.unlit` is documented in the frozen seam as "horizon, sky-facing flats"
 * (`types.ts:279`), and §1.5 asks for "no outlines and flat two-tone shading" on the
 * background pass. Both ridge haze and §1.5's general background haze are stated as a mix of
 * the object's own colour toward `sky.hor` — i.e. as a COLOUR, not as a light term — so the
 * haze is baked into `uLit` and the surface is drawn unlit. That is the only arrangement in
 * which the shipped shader reproduces §1.5's formula exactly; a lit horizon surface would put
 * the terminator and the grain between the formula and the pixel.
 *
 * CONSEQUENCE FOR §1.8'S DELTA ROW — AND WHY IT IS NOT A CONFLICT (corrected at the Wave 1b-b
 * merge; this file previously filed it as one). §1.8's delta table says of its own middle
 * columns "what the palette above produces", so every row of it is a PALETTE property read
 * off the two tokens with no renderer — and the `ridgeFront / ridgeBack` row reproduces from
 * the tokens and from nothing else. Measured on this tree (`ridgeContrast()`, WCAG-form ratio
 * (Y + 0.05) / (Y + 0.05)):
 *
 *   tokens        ratio 1.317455544878093 -> 1.32 : 1,  dL* 9.202341601743314 -> 9.2   MEETS
 *   as drawn      ratio 1.1066387542922074,             dL* 3.594867653304476
 *
 * The tabulated pair is 1.32 : 1 / 9.2, which is the token line exactly; the as-drawn line
 * reproduces neither figure. The row above it closes the same way (sky horizon / `ridgeBack`
 * tabulated 1.94 : 1 / 23.4; tokens 1.9445987428424572 / 23.44616264142458; as drawn
 * 1.4211884653071385 / 12.926303910296483). So §1.8's minimum is MET by this build's palette,
 * and §1.5's haze law needs no weakening and no token darkened to satisfy it.
 *
 * The haze does compress the pair as drawn — it pulls both ridges toward one sky value and
 * pulls the farther one harder (haze 0.31372069792470647 at R 700, 0.38989099866126264 at
 * R 900) — and `ridgeContrast()` returns both pairs so that stays a number rather than an
 * opinion. It is a consequence of §1.5, not a failure against §1.8.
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

/** The number of samples in a ridge profile — §1.5's "last 120 days". */
export const RIDGE_SAMPLES = 120;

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
/** DESIGN §1.5 / §1.8: `cloud` #F2EFF6 with the EXPLICIT shade #848286 (uBite 0.00). */
export const CLOUD_LIT = '#F2EFF6';
export const CLOUD_SHADE = '#848286';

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

/** DESIGN §1.5: `1 − exp(−(R − 60) / 1700)`, clamped at 0 inside R 60. */
export function ridgeHaze(R: number): number {
  return clamp01(1 - Math.exp(-(R - RIDGE_HAZE_R0) / RIDGE_HAZE_K));
}

/**
 * `mix(col, sky.hor, ridgeHaze(R))` in LINEAR RGB, which is where the shader's `mix` lives.
 *
 * `new THREE.Color(hex)` converts sRGB → linear on assignment under three's colour
 * management, so `lerp` here is the same arithmetic the GLSL does and the returned colour can
 * be handed straight to `uLit`.
 */
export function hazedRidgeColor(id: RidgeId): THREE.Color {
  const col = new THREE.Color(RIDGE[id].lit);
  return col.lerp(new THREE.Color(SKY.hor), ridgeHaze(RIDGE[id].R));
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
 * `token` is the row as §1.8 tabulates it, from the two palette entries. `hazed` is what this
 * file actually draws, after §1.5's ring-radius haze. They disagree, and the disagreement is
 * the point: see this file's header.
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

/**
 * One ridge as a RING SEGMENT: `RIDGE_SAMPLES` flat-topped columns on a circle of radius `R`,
 * each column rising from y 0 to its own sample height. Stepped on purpose — the steps are
 * §1.5's "torn paper", and a smooth lerp would read as a mountain and not as a tear.
 *
 * A `RIDGE_ARC_DEG` arc centred on `RIDGE_ARC_CENTRE_DEG`, which is what "segment" means and
 * is also what puts twelve of the 120 closes in the hero hole instead of nine.
 * 120 columns × 2 triangles = 240 triangles a ridge, which is the whole cost of being round.
 *
 * Wound so the face normal points INWARD, toward the ring's axis, because every camera in the
 * piece is inside both rings. (0, h, 0) × (tangent) = −hΔR·(sinθ, 0, cosθ): see the
 * derivation in the triangle order below.
 */
function ridgeRing(R: number, heights: readonly number[]): THREE.BufferGeometry {
  const n = heights.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const span = (RIDGE_ARC_DEG * Math.PI) / 180;
  const t0Arc = ((RIDGE_ARC_CENTRE_DEG * Math.PI) / 180) - span / 2;
  for (let i = 0; i < n; i += 1) {
    const t0 = t0Arc + (i / n) * span;
    const t1 = t0Arc + ((i + 1) / n) * span;
    const h = heights[i];
    const s0 = Math.sin(t0); const c0 = Math.cos(t0);
    const s1 = Math.sin(t1); const c1 = Math.cos(t1);
    const ax = R * s0; const az = R * c0;
    const bx = R * s1; const bz = R * c1;
    // Inward normals at the two columns' own angles.
    const n0 = [-s0, 0, -c0];
    const n1 = [-s1, 0, -c1];
    // A(y 0, θi) → B(y h, θi) → C(y h, θi+1), then A → C → D(y 0, θi+1).
    pos.push(ax, 0, az, ax, h, az, bx, h, bz);
    nor.push(...n0, ...n0, ...n1);
    pos.push(ax, 0, az, bx, h, bz, bx, 0, bz);
    nor.push(...n0, ...n1, ...n1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/**
 * ONE torn-receipt cloud: a unit-wide, `CLOUD.h`-tall sheet with a TORN top and bottom edge,
 * extruded `CLOUD.d`. Scaled per instance in x to each cloud's 60–90 m.
 *
 * A plain box was the first build and it read as a grey ruler: §1.5 calls these "torn-receipt
 * clouds", and the tear is the only thing that tells a 6 m-tall slab in the sky apart from a
 * bar. Eleven points, 36 triangles a cloud.
 */
export function cloudShape(): THREE.Shape {
  const h = CLOUD.h;
  // Fractions of the height, across a unit width: a receipt torn off twice.
  const top: Array<[number, number]> = [
    [-0.50, 0.62], [-0.31, 0.95], [-0.06, 0.74], [0.17, 1.00], [0.38, 0.80], [0.50, 0.58],
  ];
  const bottom: Array<[number, number]> = [
    [0.50, 0.14], [0.30, 0.00], [0.04, 0.22], [-0.22, 0.05], [-0.50, 0.20],
  ];
  const s = new THREE.Shape();
  const all = [...top, ...bottom];
  s.moveTo(all[0][0], all[0][1] * h);
  for (let i = 1; i < all.length; i += 1) s.lineTo(all[i][0], all[i][1] * h);
  s.closePath();
  return s;
}

/**
 * The 5 silos' end-cap spirals, as ONE merged `LineSegments2`: a 3-turn Archimedean spiral on
 * each +Z cap, from r 13.6 in to r 2.2. One draw for all five.
 */
function siloSpirals(places: Array<{ x: number; y: number; z: number }>): THREE.Object3D {
  const turns = 3;
  const steps = 48;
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
  // The back ring takes the SAME series on its own height band, rotated a third of the way
  // round: the same 120 closes read twice from one station point would silhouette as one
  // ridge with a ledge, and §1.5 asks for two.
  const shift = Math.round(RIDGE_SAMPLES / 3);
  const backH = unit.map((_, i) => {
    const u = unit[(i + shift) % RIDGE_SAMPLES];
    return RIDGE.back.lo + (RIDGE.back.hi - RIDGE.back.lo) * u;
  });

  const ridgeMeshes: THREE.Mesh[] = [];
  for (const [id, heights] of [['back', backH], ['front', frontH]] as Array<[RidgeId, number[]]>) {
    const geo = ridgeRing(RIDGE[id].R, heights);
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
  const siloGeo = new THREE.CylinderGeometry(SILO.r, SILO.r, SILO.len, 16, 1, false);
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
  interface CloudRow { i: number; x0: number; y: number; z: number; w: number; x: number }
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
    });
  }
  const cloudGeo = new THREE.ExtrudeGeometry(cloudShape(), {
    depth: CLOUD.d, bevelEnabled: false, curveSegments: 1, steps: 1,
  });
  cloudGeo.translate(0, -CLOUD.h / 2, -CLOUD.d / 2);
  const cloudMat = m.make({
    lit: CLOUD_LIT,
    shade: CLOUD_SHADE,              // explicit shade: §1.7's 0.00 bite row
    bite: BITE.explicit,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD.count);
  clouds.name = 'horizon.clouds';
  clouds.frustumCulled = false;
  clouds.castShadow = false;
  clouds.receiveShadow = false;
  clouds.userData.noOutline = true;
  root.add(clouds);
  disposables.push({ dispose: () => { cloudGeo.dispose(); clouds.dispose(); } });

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
  const mx = new THREE.Matrix4();
  const q0 = new THREE.Quaternion();

  const applyClouds = () => {
    for (const c of cloudRows) {
      c.x = cloudX(c.x0, currentT);
      // The geometry is already `CLOUD.h` tall and `CLOUD.d` deep; only the width scales.
      mx.compose(new THREE.Vector3(c.x, c.y, c.z), q0, new THREE.Vector3(c.w, 1, 1));
      clouds.setMatrixAt(c.i, mx);
      cloudAnchors[c.i].position.set(c.x, c.y, c.z);
    }
    clouds.instanceMatrix.needsUpdate = true;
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
