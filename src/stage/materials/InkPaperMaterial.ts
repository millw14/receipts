/**
 * src/stage/materials/InkPaperMaterial.ts — the one material every prop and figure renders
 * through. Owner `mat`.
 *
 * The GLSL is `inkpaper.glsl.ts`; this file is the uniform wiring, the `uBite` table of
 * DESIGN §1.7, the shared uniform objects of BUILD-PLAN §4's `InkUniforms`, and the cache that
 * makes `Mats.make()` cheap.
 *
 * THREE THINGS THAT ARE NOT NEGOTIABLE HERE.
 *
 *  1. **One program.** `mat`'s §5 accept (3) measures it. Every per-material value in §1.7 and
 *     §1.8 is a uniform; the shader SOURCE is one string, shared by reference, so three gives
 *     every plain InkPaper material the same `customFragmentShaderID` and therefore the same
 *     program. `inkPaperShaderStats()` reports the distinct source/define/side/blend tuples
 *     across every material this module has made, which is the checkable form of the claim.
 *     `PRINT_DECAL` and `OUTCOME_INK` are deliberate extra programs (see the GLSL header).
 *  2. **Shade is absolute.** `bite` mixes the lit colour's 0.26 floor toward `WORLD_INK`, and
 *     a material with an explicit `shade` bypasses the law entirely. There is no `shadeTint`
 *     field and no `SHADE_TINT` constant in this module (§1.7, and §1.8's retired-colour grep).
 *  3. **`uSunDir` is the one light direction.** `InkUniforms.uSunDir` is a single shared object
 *     in WORLD space, pointing TOWARD the sun. The sun's COLOUR and intensity come from
 *     `directionalLights[0]`, which is what §1.7 means by "reads `directionalLights[0]` only".
 *     Call `syncSun(light)` once per frame after moving the light and the two cannot disagree;
 *     a world that moves the light and forgets is the one way to get a lit frame with the
 *     shadows on the wrong side, with no error anywhere.
 */
import * as THREE from 'three';
import type {
  CreateInkPaperMaterial, InkPaperParams, InkUniforms, Mats, Vec3,
} from '../types';
import { sunAt } from '../camera/light';
import { sharedGrainTexture } from '../textures/grain';
import { sharedWorleyTexture } from '../textures/worley';
import { annotateCutEdges, CUT_EDGE_ATTRIBUTE, CUT_FAR } from './cutEdges';
import {
  INKPAPER_FRAG, INKPAPER_VERT, INKPAPER_VERT_DECAL, SHADE_LIT_FLOOR, SHADOW_SLOPE_TEXELS,
  TAPE_GLOW_HEX, TERMINATOR, TERMINATOR_WIDTH, WORLD_INK_LINEAR,
} from './inkpaper.glsl';

/**
 * DESIGN §1.1 / §1.7 / §1.8: `world.ink` `#3E2F8F` in LINEAR Rec. 709 — the value the shader
 * multiplies by. The same three numbers `src/stage/stub/materials.ts` exported in Wave 0.
 */
export const WORLD_INK: Vec3 = WORLD_INK_LINEAR as unknown as Vec3;

/**
 * DESIGN §1.7's ink-bite table, verbatim. A material whose row says "0.00 (explicit shade)"
 * passes `shade` instead and never reads a bite at all.
 */
export const BITE = {
  /** ground, old roads */
  ground: 0.9,
  /** printer body, gate, stamp body, board, spike base and pin */
  structure: 0.94,
  /** tape, print decals, paper props, stubs, spike slips */
  paper: 0.6,
  /** die-cut card (flat gate / board before they rise) */
  diecut: 0.74,
  /** shirt, waistcoat, trousers, visor */
  cloth: 0.55,
  /** highlighter (`hiWorld`) */
  highlighter: 0.42,
  /** skin */
  skin: 0.26,
  /** clouds, hair, sweater, candle green, candle red, stamp inks — all pass `shade` */
  explicit: 0,
} as const;

/** DESIGN §1.7's grain intensities, by the same rows. */
export const GRAIN = {
  /**
   * printer body and candles: "so the massing reads clean" — DESIGN §1.8's σ_L* ≈ 1 on
   * `printerFace`, which BUILD-PLAN §5 mat accept (4c) grades at 0.8–1.2.
   *
   * NOT §1.7's LITERAL .25. At .25 the 1b lab's `printerFace` patch measured σ_L* **0.5711**
   * — 43 % under the target, outside §1.7's ± 20 % tuning band, and visible as a printer body
   * with less tooth than the tape beside it. σ_L* is linear in this intensity (see GRAIN_AMP's
   * derivation: the perturbation is `c · (1 + A · uGrain · d)`), so the target sets the number.
   * On the 1b tile that was 0.44 (measured 1.0047). On the rebuilt Worley tile at GRAIN_AMP
   * 0.765 (mat2, 2026-12-03) 0.44 read 1.15–1.2, at the band's top, so it is **0.36**:
   * `printerFace` 0.989 at 1440 × 900 DPR 1.8, 1.026 at 1920 × 1080 DPR 1.42, 1.008 and
   * 1.014 at DPR 1 — all inside (4c)'s 0.8–1.2. Since ERRATA 2026-12-04 18:10 the shade side
   * reads its grain half an octave finer at 0.84 (SHADE_GRAIN_* in inkpaper.glsl.ts, mat5
   * polish) and the same four read 0.848 / 0.855 / 0.841 / 0.848 (1440 DPR 1.8, 1920 DPR 1.42,
   * 1440 DPR 1, 1920 DPR 1), still inside: the band's floor is where 18:10's fibre band and
   * this row meet (see SHADE_GRAIN_OCTAVES). ERRATA 2026-12-04 22:20 (option (b)) drops
   * (4c)'s floor to 0.6 so the shade fibre can read ≤ 140 % of the DOM paper: at
   * SHADE_GRAIN_GAIN 0.62 the four read 0.627 / 0.632 / 0.620 / 0.625 (mat6).
   *
   * It is the PRINTER ROW's number and moves nothing else graded: `tapeFace` and
   * `callerFigure` are on GRAIN.paper and GRAIN.figure. The two readings §1.7 and §1.8 give for this row cannot both be literal —
   * §1.7's "σ_Y targets: ≈ 4 … ≈ 7 … and .25 on the printer body" reads .25 as a σ target in
   * a list of σ targets, while §1.8 states σ ≈ 1 for the same patch — and §1.8 is the one
   * with an acceptance on it. Logged for the integrator, not resolved here.
   */
  clean: 0.36,
  /**
   * paper surfaces (σ_L* ≈ 4). Also the Caller's EARCUPS (her `accent` slot, lit `#E9E64A`, with the
   * pen clip; mat7 polish r1, ERRATA 2026-12-05 05:15 "figure mottle beyond the sweater"): a bright
   * face at her head, and at `GRAIN.figure` the noisiest thing on her once the knit was quieted.
   * B1 (1440 dpr 2, scroll 3240, 16 px tiles, mat6's A / B): earcup A 5.611 / B 4.140 at L* 87.9
   * on 1.0 → A 3.076 / B 2.307 at 0.5, against the desk top beside her at L* 84.6, A 3.067 / B
   * 2.296 — the lit paper at its own tone, which is what a bright slot matches (the printer face
   * is the dark slots' mate). WIRED in buildPaper.ts `slotMaterial`'s grain line.
   */
  paper: 0.5,
  /** figures (σ_L* ≈ 7) */
  figure: 1,
  /**
   * The Caller's sweater (her `top` / `top2` slots, lit `#443493`): ERRATA 2026-12-04 22:20, "the
   * Caller's sweater matches the printer face". Her sweater is a violet mass beside the violet
   * printer, and at `GRAIN.figure` it read four times the printer face's fibre (the art pass's
   * "camouflage" at K1). It is a LIT ink face, so the shade fibre (SHADE_GRAIN_*) never reaches
   * it; this row is that fibre's intensity carried onto it.
   *
   * MEASURED, like GRAIN_AMP (mat6, /?shot=1 1440 × 900 dpr 2 at K1, scroll 3240, the sweater's
   * baked per-vertex grain set in page; 32 px tiles; A = mat5v's 3–12 px annulus, B = the DoG):
   *   sweater chest / lower chest / left arm  A 2.108 / 2.493 / 2.723, B 1.514 / 1.843 / 2.033 at 1.0
   *                                       →  A 0.389 / 0.468 / 0.495, B 0.289 / 0.364 / 0.370 at 0.18
   *   the printer face beside her             A 0.459, B 0.342 (SHADE_GRAIN_GAIN 0.62)
   * so at 0.18 the sweater's mean reads 0.451 / 0.341 against the printer's 0.459 / 0.342, and
   * 127 % / 130 % of the DOM paper at L* 29.1 (A 0.354 / B 0.263 on 32 px tiles). It is about
   * GRAIN.clean × SHADE_GRAIN_GAIN × the tone law at the sweater's L* 28.9 (0.36 × 0.62 × 0.846 =
   * 0.189), a little under because a lit face keeps the coarser lit blob, which puts more of its
   * σ in the band.
   *
   * WIRED in buildPaper.ts `slotMaterial`'s grain line: the Caller's `top` and `top2`, and since
   * mat7 polish r1 (ERRATA 2026-12-05 05:15, "figure mottle beyond the sweater") her other dark
   * violets, the HOOD (`hair`, `#302171`) and the SHOES (`shoes`, `#16112B`, which also dress her
   * headband). With the sweater and trousers quieted the hood became the noisiest face on her, a
   * mottled cap over a smooth knit. Measured as above (A / B):
   *   B1 hood, 1440 dpr 2 (32 px)   A 1.644, B 1.205 at 1.0 → A 0.356, B 0.352 at 0.18 (L* 17.0)
   *   M1 shoes, 390 dpr 2 (16 px)   A 1.029 / 1.105, B 0.947 / 1.106 at 1.0
   *                              →  A 0.296 / 0.294, B 0.490 / 0.800 at 0.18 (L* 6.9; B reads the
   *                                 toe's facet edge in a 16 px tile)
   *   the printer face              B1 A 0.459, B 0.342; M1 A 0.408, B 0.316
   */
  sweater: 0.18,
  /**
   * The Caller's trousers (her `bottom` slot, lit `#6F6A9E`, bite 0.55): ERRATA 2026-12-05 05:15,
   * "figure mottle beyond the sweater" — her trousers and the legs under her read as quiet as the
   * printer face beside them. At `GRAIN.figure` they carried the same mottle the sweater did
   * before 22:20, about seven times the printer's; the lower legs at M1 are this slot too.
   *
   * MEASURED by mat6's method (/?shot=1 1440 × 900 dpr 2 at K1, scroll 3240; and M1, 390 × 844
   * dpr 2, scroll 2659; A = mat5v's 3–12 px annulus, B = the DoG; the M1 shins are 18 px facets,
   * so they and the printer beside them take 16 px tiles):
   *   K1 left thigh (11 tiles)     A 3.441, B 2.477 at 1.0 → A 0.394, B 0.286 at 0.11 (0.464 / 0.340 at 0.13)
   *   M1 shins, lit facets (16 px)  A 3.351 / 3.435, B 2.810 / 2.853 at 1.0
   *                              →  A 0.396 / 0.405, B 0.350 / 0.350 at 0.11 (0.458 / 0.506, 0.408 / 0.414 at 0.13)
   *   the printer face             K1 A 0.459, B 0.342 (32 px); M1 A 0.408, B 0.316 (16 px)
   * 0.11 is the largest of the steps tried that holds both views at or under the printer on A;
   * at 0.13 the M1 shins read 112–124 % of it. A positive control at 0.0 reads A 0 / B 0 on the
   * same tiles, so the metric is reading this slot's grain and not the ink edge beside it. The
   * figure is lit at L* 47 against the printer's 22, which is why the factor sits below the
   * sweater's 0.18: the tone law gives the lighter face more σ at the same amplitude.
   *
   * WIRED in buildPaper.ts `slotMaterial`'s grain line (the Caller's `bottom`).
   */
  trousers: 0.11,
  /** flat crowd dolls */
  doll: 0.6,
} as const;

/**
 * The per-frame uniforms every InkPaper material shares BY REFERENCE. BUILD-PLAN §4's
 * `InkUniforms`.
 *
 * Shared objects, not copies: `setLineResolution()` and `syncSun()` write one `uniform` and
 * all thirty-odd materials see it. `UniformsUtils.merge` clones, so `createInkPaperMaterial`
 * re-points these five back onto the merged set after the clone — see the comment there.
 */
export const inkUniforms: InkUniforms = {
  /**
   * WORLD space, TOWARD the sun. The default is the sun at path time 0 as `cam`'s light.ts states
   * it — `sunAt(0)`, i.e. AZ_0 / ELEV_0 (ERRATA 2026-12-04 01:13: −15.4° / 8.2°) — read from there
   * and not copied (ERRATA 2026-12-04 18:10, "every stale sun copy reads light.ts"). It is only the
   * value a material sees before a world's first `syncSun`. The literal −18° / 10° (DESIGN §1.6's
   * loader start, before 01:13) was the stale copy this replaces.
   */
  uSunDir: { value: sunDirFrom(sunAt(0).azDeg, sunAt(0).elevDeg) },
  /** DEVICE px (CSS size × DPR). DESIGN §1.7: line widths are "in device px". */
  uResolution: { value: new THREE.Vector2(1, 1) },
  uGrainTex: { value: null },
  uWorleyTex: { value: null },
  /** Global stipple gate. DESIGN §9.3: off on the Low and Mobile tiers. */
  uStipple: { value: 1 },
};

/**
 * The CSS-px viewport height, shared BY REFERENCE like `inkUniforms`. The grain's vertex stage
 * reads it to turn view depth into depth on the reference lens (inkpaper.glsl.ts,
 * GRAIN_F_REF_CSS). `setLineResolution(w, h, dpr)` writes it with `h`, so every world that
 * already sizes its outlines sizes its grain too.
 *
 * NOT a field of BUILD-PLAN §4's `InkUniforms`: that interface is in `types.ts`, the frozen
 * seam, so this is a separate object re-pointed onto every material the same way. 0 means
 * "never sized", and the shader then falls back to §5.7's rule on the raw view depth.
 */
export const grainFrame: { uCssHeight: { value: number } } = {
  uCssHeight: { value: 0 },
};

/**
 * The cut edges' switch (ERRATA 2026-12-04 04:41; inkpaper.glsl.ts CUT_LIFT), shared BY REFERENCE
 * like `grainFrame`: 1 draws them, 0 is the frame without them — the lane's before/after control,
 * flipped from the console on any one material's `uniforms.uCutEdge`.
 */
export const cutFrame: { uCutEdge: { value: number } } = {
  uCutEdge: { value: 1 },
};

/**
 * Annotate a geometry with its cut edges the first time an InkPaper material draws it.
 *
 * DEFERRED TO A MICROTASK, ON PURPOSE. three uploads a geometry's attributes when it projects the
 * object, before any material hook runs; an attribute added DURING the draw is recorded in the
 * vertex-array cache as present-but-unbound and is then never bound (WebGLBindingStates compares
 * the attribute OBJECT, which no longer changes). Added after the frame, it is absent from this
 * draw — which reads the material's default, CUT_FAR, i.e. no cut edges for one frame — and is
 * uploaded and bound on the next. Skinned figures are left out: their creases are the hex tubes'
 * and DESIGN §2.3 draws figures with their own silhouette and score lines.
 *
 * The annotation belongs to the `position` attribute it was computed from. A kit part that
 * REPLACES its positions (oldRoads.ts rebuilds its imprint quads once the stencil face loads)
 * gets its stale `cutEdge` dropped here — the draw then reads the default — and a new one after
 * the frame, so a count that changed can never be read past its end. Positions moved IN PLACE
 * keep theirs: a rigid move (spike.ts's slips) keeps every distance on the face.
 */
const cutFor = new WeakMap<THREE.BufferGeometry, THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null>();
export function scheduleCutEdges(geometry: THREE.BufferGeometry, object: THREE.Object3D): void {
  const pos = geometry.getAttribute('position') ?? null;
  const seen = cutFor.get(geometry);
  if (seen === null || (seen !== undefined && seen === pos)) return;
  if (seen !== undefined) geometry.deleteAttribute(CUT_EDGE_ATTRIBUTE);
  if ((object as THREE.SkinnedMesh).isSkinnedMesh || !pos) { cutFor.set(geometry, null); return; }
  cutFor.set(geometry, pos);
  queueMicrotask(() => {
    if (geometry.getAttribute('position') === pos) annotateCutEdges(geometry);
  });
}

/**
 * DESIGN §1.6's azimuth convention: `atan2(x, −z)` of the direction TOWARD the sun, 0° behind
 * the printer, −90° from −X; elevation from the ground. Exported so a world never has to
 * re-derive the trigonometry, and so `uSunDir` and the `DirectionalLight` are built from one
 * formula.
 */
export function sunDirFrom(azDeg: number, elevDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azDeg);
  const el = THREE.MathUtils.degToRad(elevDeg);
  return out.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
}

/** Write `uSunDir` directly, in world space, pointing toward the sun. */
export function setSunDirection(dir: THREE.Vector3): void {
  inkUniforms.uSunDir.value.copy(dir).normalize();
}

/**
 * The one safe way to move the sun: position the light, then call this.
 *
 * It copies the light's own direction (`position − target.position`, normalised) into
 * `uSunDir`, so the shader's terminator and the shadow map can never disagree about where the
 * sun is.
 */
export function syncSun(light: THREE.DirectionalLight): void {
  inkUniforms.uSunDir.value
    .copy(light.position)
    .sub(light.target.position)
    .normalize();
}

/** DESIGN §9.3's tier table: stipple on for High and Mid, off for Low and Mobile. */
export function setStippleEnabled(on: boolean): void {
  inkUniforms.uStipple.value = on ? 1 : 0;
}

/** Attach the two generated tiles. Idempotent; safe to call on every world build. */
export function attachInkTextures(): void {
  inkUniforms.uGrainTex.value ??= sharedGrainTexture();
  inkUniforms.uWorleyTex.value ??= sharedWorleyTexture();
}

// ---------------------------------------------------------------------------
// the factory
// ---------------------------------------------------------------------------

interface Made {
  material: THREE.ShaderMaterial;
  vert: string;
  frag: string;
  defines: string;
  side: THREE.Side;
  transparent: boolean;
}

const made: Made[] = [];

const GLOW = new THREE.Color(TAPE_GLOW_HEX);

/**
 * BUILD-PLAN §4's `createInkPaperMaterial`.
 *
 * Defaults are DESIGN §1.7's: `bite` 0.60 (the paper row), terminator 0.105 over 0.020, grain
 * 0.5, stipple on, `receiveShadow` true.
 */
export const createInkPaperMaterial: CreateInkPaperMaterial = (p: InkPaperParams) => createInkPaperVariant(p);

/**
 * `createInkPaperMaterial` plus a named VARIANT of the same source: extra defines (each one an
 * `#ifdef` block inside inkpaper.glsl.ts, so the variant is the same law with one more term) and
 * the uniforms those blocks read. This is how a variant is made WITHOUT `onBeforeCompile` string
 * patches: the registry below sees its define set, so `inkPaperShaderStats()` counts it honestly
 * as a second program, and nothing depends on a needle surviving an edit of the shader.
 *
 * The one variant today is the ground (GroundMaterial.ts, `GROUND`).
 */
export function createInkPaperVariant(
  p: InkPaperParams,
  variant: { defines?: Record<string, string>; uniforms?: Record<string, THREE.IUniform> } = {},
): THREE.ShaderMaterial {
  attachInkTextures();

  const decal = p.decal !== undefined;
  const outcome = p.outcome !== undefined;

  const defines: Record<string, string> = {};
  if (decal) defines.PRINT_DECAL = '';
  if (outcome) defines.OUTCOME_INK = '';
  // Per-instance explicit shade and dither (see `setInstanceInk`). The per-instance LIT colour
  // needs no define of ours: three sets USE_INSTANCING_COLOR from the mesh's `instanceColor`.
  if (p.instanced === true) defines.INSTANCE_INK = '';
  Object.assign(defines, variant.defines);

  const vert = decal ? INKPAPER_VERT_DECAL : INKPAPER_VERT;
  const frag = INKPAPER_FRAG;

  const locals: Record<string, THREE.IUniform> = {
    uLit: { value: new THREE.Color(p.lit) },
    uShade: { value: new THREE.Color(p.shade ?? 0x000000) },
    uHasShade: { value: p.shade === undefined ? 0 : 1 },
    uBite: { value: p.bite ?? BITE.paper },
    uTerminator: { value: p.terminator ?? TERMINATOR },
    uTerminatorWidth: { value: p.terminatorWidth ?? TERMINATOR_WIDTH },
    uGrainK: { value: p.grain ?? GRAIN.paper },
    uStippleOn: { value: p.stipple === false ? 0 : 1 },
    // DESIGN §1.6: "Figures cast shadows but do not receive them." The contract's
    // `receiveShadow` default is true; `NO_SHADOW` is this uniform, not a define.
    uShadowOn: { value: p.receiveShadow === false ? 0 : 1 },
    // Set per DRAW below, from the object's castShadow (see SHADOW_SLOPE_TEXELS).
    uSlopeTexels: { value: SHADOW_SLOPE_TEXELS },
    uGlow: { value: p.glow ? 1 : 0 },
    uGlowColor: { value: GLOW.clone() },
    uUnlit: { value: p.unlit ? 1 : 0 },
    uDither: { value: p.dither ?? 1 },
  };

  if (decal) {
    locals.uDecalMap = { value: p.decal!.map };
    locals.uDecalS0 = { value: p.decal!.s0 };
    locals.uDecalS1 = { value: p.decal!.s1 };
  }
  if (outcome) {
    locals.uStandIn = { value: new THREE.Color(p.outcome!.standIn) };
  }

  // `merge` deep-clones every uniform, which is right for the locals and WRONG for the five
  // shared objects: a clone would give this material a private copy of `uSunDir` and it would
  // silently stop following the light. They are re-pointed at the originals afterwards. The
  // decal's `printFront` and the outcome's `uOutcomeInk` are the caller's own objects for the
  // same reason — kitA drives one `uPrintFront` for the whole tape.
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, locals]);
  uniforms.uSunDir = inkUniforms.uSunDir;
  uniforms.uResolution = inkUniforms.uResolution;
  uniforms.uGrainTex = inkUniforms.uGrainTex;
  uniforms.uWorleyTex = inkUniforms.uWorleyTex;
  uniforms.uStipple = inkUniforms.uStipple;
  uniforms.uCssHeight = grainFrame.uCssHeight;
  uniforms.uCutEdge = cutFrame.uCutEdge;
  if (decal) uniforms.uPrintFront = p.decal!.printFront;
  if (outcome) uniforms.uOutcomeInk = p.outcome!.uOutcomeInk;
  // A variant's uniforms are the caller's own objects, by reference, like the shared ones.
  Object.assign(uniforms, variant.uniforms);

  const material = new THREE.ShaderMaterial({
    name: 'InkPaper',
    vertexShader: vert,
    fragmentShader: frag,
    uniforms,
    defines,
    lights: true,
    // Opaque, always. The dither is an ordered discard precisely so that a 0.35-dithered
    // candle does not flip `transparent` and buy a second program (§9.3's `opaque` bit is
    // part of three's program cache key).
    transparent: false,
    fog: false,
  });
  // A geometry with no `cutEdge` (not yet annotated, or never: skinned, unlit, the ground) reads
  // this, so the shader sees CUT_FAR in every slot and draws no cut edge.
  // three's type lists only its own three defaults; WebGLBindingStates reads any name in it.
  (material.defaultAttributeValues as Record<string, number[]>)[CUT_EDGE_ATTRIBUTE] = [CUT_FAR, CUT_FAR, CUT_FAR, CUT_FAR];
  // Horizon objects (unlit) have no outlines (DESIGN §1.7) and no cut edges; the ground variant's
  // edges are at the horizon fade.
  const wantsCut = p.unlit !== true && !(variant.defines && 'GROUND' in variant.defines);

  // THE SLOPE OFFSET FOLLOWS THE OBJECT, NOT THE MATERIAL (SHADOW_SLOPE_TEXELS). Only a
  // surface that casts can acne on itself, and a receiver that does not cast pays the offset as
  // shadow edges pulled back toward their casters (K0's numbers are in SHADOW_SLOPE_TEXELS; the
  // lab cube's contact seam was §1.6's bias, closed by SHADOW_BIAS_TEXELS), so a shared material — one paper on the
  // tape and on the ground — must switch per draw. A uniform, not a define: one program (§9.3). three uploads a
  // ShaderMaterial's uniforms only when the material changes between draws or when
  // uniformsNeedUpdate is set, so a change is flagged here, and only a change.
  const slope = uniforms.uSlopeTexels;
  material.onBeforeRender = (_renderer, _scene, _camera, geometry, object) => {
    if (wantsCut) scheduleCutEdges(geometry, object);
    const want = object.castShadow ? SHADOW_SLOPE_TEXELS : 0;
    if (slope.value !== want) {
      slope.value = want;
      material.uniformsNeedUpdate = true;
    }
  };

  made.push({ material, vert, frag, defines: JSON.stringify(defines), side: material.side, transparent: false });
  return material;
}

/**
 * The checkable form of "ONE InkPaper program".
 *
 * three keys a `ShaderMaterial`'s program on its two shader SOURCES, its define set, and the
 * side/blend booleans; nothing else in `createInkPaperMaterial` varies between materials. So
 * if `variants` is 1, every material this module has made resolves to one program, and
 * `renderer.info.programs` carries exactly one InkPaper entry however many other shaders
 * (sky, lines, silhouette, shadow depth) are in the frame.
 */
export function inkPaperShaderStats(): {
  materials: number;
  variants: number;
  keys: string[];
} {
  const keys = new Set<string>();
  for (const m of made) {
    keys.add([
      m.vert === INKPAPER_VERT ? 'vert' : 'vertDecal',
      m.frag === INKPAPER_FRAG ? 'frag' : 'fragOther',
      m.defines,
      String(m.material.side),
      String(m.material.transparent),
    ].join('|'));
  }
  return { materials: made.length, variants: keys.size, keys: [...keys] };
}

/** Drop the registry `inkPaperShaderStats()` reads. For HMR and `stage.dispose()`. */
export function resetInkPaperRegistry(): void {
  made.length = 0;
}

/**
 * BUILD-PLAN §4's `Mats`, cached by params key.
 *
 * Every kit factory takes `m: Mats` and calls `m.make(p)`; two props asking for the same
 * paper get the SAME `ShaderMaterial`, which is what keeps the draw-call budget of §9.3
 * reachable (three batches by material) and what makes `renderer.info.programs` short.
 *
 * The key is the params object's own fields, in a fixed order. `decal` and `outcome` carry
 * live uniform objects, so a material with either is never cached — two decals that shared a
 * material would share a print front.
 */
export function createMats(): Mats {
  const cache = new Map<string, THREE.ShaderMaterial>();
  return {
    make(p: InkPaperParams): THREE.ShaderMaterial {
      if (p.decal !== undefined || p.outcome !== undefined) return createInkPaperMaterial(p);
      const key = JSON.stringify([
        new THREE.Color(p.lit).getHex(),
        p.shade === undefined ? null : new THREE.Color(p.shade).getHex(),
        p.bite ?? BITE.paper,
        p.terminator ?? TERMINATOR,
        p.terminatorWidth ?? TERMINATOR_WIDTH,
        p.grain ?? GRAIN.paper,
        p.stipple !== false,
        p.receiveShadow !== false,
        p.glow === true,
        p.unlit === true,
        p.dither ?? 1,
        p.instanced === true,
      ]);
      let m = cache.get(key);
      if (!m) {
        m = createInkPaperMaterial(p);
        cache.set(key, m);
      }
      return m;
    },
  };
}

// ---------------------------------------------------------------------------
// per-instance ink (ERRATA 2026-12-04 04:37)
// ---------------------------------------------------------------------------

/** One instance's ink. `shade` and `dither` are read only by a material made with `instanced: true`. */
export interface InstanceInk {
  /** The instance's lit colour. It MULTIPLIES the material's `lit`, so make that `#ffffff`. */
  lit: THREE.ColorRepresentation;
  /** An explicit shade, replacing the material's own `shade` for this instance. */
  shade?: THREE.ColorRepresentation;
  /** Ordered-dither level, 1 opaque (DESIGN §4.8's post-exit candles are 0.35). */
  dither?: number;
}

/** The geometry attribute `INSTANCE_INK` reads: rgb explicit shade (linear), a dither. */
export const INSTANCE_INK_ATTRIBUTE = 'instanceInk';

const _ink = new THREE.Color();

/**
 * Write instance `i`'s ink on an `InstancedMesh` drawn with an InkPaper material, so N props in
 * N colours are ONE draw call.
 *
 * TWO LEVELS, and the first needs nothing from the material:
 *
 *  1. `lit` goes to three's own `mesh.instanceColor` (`setColorAt`). The renderer then defines
 *     `USE_INSTANCING_COLOR` for that mesh and the shader multiplies `uLit` by it. With the
 *     shade LAW (no `shade` on the material) that is everything: the law derives each
 *     instance's shade and back from its own lit, as §1.7 does for any paper.
 *  2. `shade` and `dither` go to a vec4 `instanceInk` attribute on the mesh's GEOMETRY, which
 *     only a material made with `instanced: true` reads (`INSTANCE_INK`). The explicit shade is
 *     used where the material itself has a `shade` (any value: it only switches the law off).
 *     A material made with `instanced: true` MUST be drawn with this attribute present — an
 *     absent attribute reads as GL's generic value, not as "opaque, no shade" — so call this
 *     for every instance. The attribute is sized to the mesh's capacity
 *     (`instanceMatrix.count`); an `InstancedMesh` with per-instance ink must not share its
 *     geometry with one of a different capacity.
 *
 * Colours are converted like every `uLit`: sRGB in, linear stored.
 *
 * Shadows: the depth pass is three's and ignores ink, so a dithered instance still casts a
 * solid shadow — as the four-mesh candles' ghosts did.
 */
export function setInstanceInk(mesh: THREE.InstancedMesh, i: number, ink: InstanceInk): void {
  mesh.setColorAt(i, _ink.set(ink.lit));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const reads = (mesh.material as THREE.ShaderMaterial).defines?.INSTANCE_INK !== undefined;
  if (!reads && ink.shade === undefined && ink.dither === undefined) return;

  const cap = mesh.instanceMatrix.count;
  let attr = mesh.geometry.getAttribute(INSTANCE_INK_ATTRIBUTE) as THREE.InstancedBufferAttribute | undefined;
  if (!attr || attr.count !== cap) {
    const data = new Float32Array(cap * 4);
    for (let k = 0; k < cap; k += 1) data[k * 4 + 3] = 1;          // opaque until written
    attr = new THREE.InstancedBufferAttribute(data, 4);
    mesh.geometry.setAttribute(INSTANCE_INK_ATTRIBUTE, attr);
  }
  if (ink.shade !== undefined) {
    _ink.set(ink.shade);
    attr.setXYZ(i, _ink.r, _ink.g, _ink.b);
  }
  attr.setW(i, ink.dither ?? 1);
  attr.needsUpdate = true;
}

/** The shade the law produces for a set of params, in LINEAR RGB — §1.8's "Shade" column.
 *
 *  Pure arithmetic, no renderer: it is the same five lines as the GLSL, so a world can print
 *  what the shader is about to draw and `mat`'s contrast table is checkable without a frame.
 *  `back` is 1 on a face turned from the sun.
 */
export function shadeOf(p: InkPaperParams, back = 0): [number, number, number] {
  const lit = new THREE.Color(p.lit);
  if (p.shade !== undefined) {
    const s = new THREE.Color(p.shade);
    return [s.r, s.g, s.b];
  }
  const bite = p.bite ?? BITE.paper;
  const drop = 1 - 0.38 * back;
  const mixOne = (l: number, ink: number) =>
    (l * SHADE_LIT_FLOOR + (ink - l * SHADE_LIT_FLOOR) * bite) * drop;
  return [
    mixOne(lit.r, WORLD_INK_LINEAR[0]),
    mixOne(lit.g, WORLD_INK_LINEAR[1]),
    mixOne(lit.b, WORLD_INK_LINEAR[2]),
  ];
}

export { WORLD_INK_LINEAR };
