/**
 * src/stage/materials/inkpaper.glsl.ts — the two-ink toon GLSL. Owner `mat`.
 *
 * ORIGINAL (BUILD-PLAN §1 rule 6): the shade law, the stipple edge measure, the triplanar
 * grain and every constant below are ours or DESIGN v1.1's, and each number carries its
 * derivation. The only borrowed code is three's own `ShaderChunk` includes, which are what
 * `lights: true`, instancing, skinning and the PCF shadow map are built out of.
 *
 * ONE PROGRAM. BUILD-PLAN §5's `mat` accept (3) is that `renderer.info.programs` shows ONE
 * InkPaper program, so every per-material difference in DESIGN §1.7 and §1.8 — lit, explicit
 * shade, `uBite`, terminator, grain intensity, stipple, glow, unlit, dither — is a UNIFORM
 * and not a `#define` and not a second source string. The four `#define`s §1.7 does name
 * (`PRINT_DECAL`, `OUTCOME_INK`, `INSTANCED`, `NO_SHADOW`) are handled as follows:
 *   - `PRINT_DECAL` and `OUTCOME_INK` are real defines, because they add a sampler and a
 *     colour the other 30 materials would otherwise pay for. kitA's decals and the beat-4
 *     outcome surfaces are the only users, and each one is a deliberate second program.
 *   - `INSTANCED` is NOT ours: three injects `USE_INSTANCING` from `InstancedMesh` itself,
 *     and the standard `<project_vertex>` / `<defaultnormal_vertex>` includes below honour it.
 *     Same for `USE_SKINNING` from `SkinnedMesh`. Hand-rolling either would have produced a
 *     third and fourth program for no gain.
 *   - `NO_SHADOW` is a uniform (`uShadowOn`), because `receiveShadow` is already a per-object
 *     uniform in three and a define here would split the program in two the moment a figure
 *     (which does not receive) stood next to a prop (which does).
 *
 * SHADE IS AN ABSOLUTE WORLD INK. DESIGN §1.7, verbatim, and the whole reason this file
 * exists: a multiplicative tint cannot make a dark value out of a light one, which is what
 * produced the washed-out mid-lavender frame §1.8 measures at ink 0.6 % / mid 39.6 %. There
 * is no `shadeTint` field and no `SHADE_TINT` constant anywhere in this module.
 */

/** DESIGN §1.7 / §1.8: `world.ink` `#3E2F8F` in LINEAR Rec. 709. */
export const WORLD_INK_LINEAR: readonly [number, number, number] = [0.0482, 0.0284, 0.2747];

/** DESIGN §1.8: `tape.glow` `#FDFBF4`, emissive-flat on a backlit sheet face. */
export const TAPE_GLOW_HEX = '#FDFBF4';

/** DESIGN §1.7's terminator: `smoothstep(0.105, 0.125, max(ndl, 0.0))`. */
export const TERMINATOR = 0.105;
export const TERMINATOR_WIDTH = 0.02;

/** DESIGN §1.7: shade is `mix(lit * 0.26, INK, uBite)`. */
export const SHADE_LIT_FLOOR = 0.26;

/** DESIGN §1.7: "Faces turned away from the sun take 0.62 × the shade" → `1 - 0.38 * back`. */
export const BACKFACE_DROP = 0.38;

/**
 * Stipple: the band width in METRES at a cast shadow's edge. DESIGN §1.7, "Inside the 1.0 m
 * band at a cast shadow's edge".
 */
export const STIPPLE_BAND_M = 1.0;

/**
 * Stipple: the edge measure's gain.
 *
 * DERIVATION. `edge` is built from four extra shadow taps at exactly `STIPPLE_BAND_M` in the
 * light's tangent plane, and is the mean absolute disagreement between those taps and the
 * fragment's own shadow value. A fragment sitting ON a straight shadow edge has two of four
 * taps on the far side, so the raw measure is 0.5; a fragment one full metre inside has one
 * of four, so 0.25; a fragment further than one metre from any edge has none, so 0. A gain of
 * 2.0 therefore maps "on the edge" to 1.0 and saturates nothing else, which is exactly
 * §1.7's "visible only within 1.0 m of the shadow edge".
 */
export const STIPPLE_EDGE_GAIN = 2.0;

/**
 * Stipple: metres of the receiver's own space per Worley tile.
 *
 * DERIVATION. `worley.ts` puts 8 cells in a tile, so one speck is one eighth of this. A torn
 * ink speck on a thermal roll is a fibre clump of 3–4 cm at the 13 m printer's scale, so
 * 8 × 3.75 cm = 0.30 m. Fixed in OBJECT space (DESIGN §1.7), never scaled by depth: that is
 * what makes the stipple stay on the ground under the one-centimetre dolly of `mat`'s accept
 * (4). A screen-space or depth-tracked scale measures identically in a still and swims.
 */
export const STIPPLE_TILE_M = 0.3;

/**
 * Grain: the overlay amplitude.
 *
 * DERIVATION, and it is the one tuned number in this file (§1.7: "Only the grain σ targets
 * and the stipple amplitude may be tuned, within ±20 %").
 *
 * A literal Porter-Duff overlay compresses hard against a near-white base. On `tape`
 * (Y 0.8720) the headroom is 1 − Y = 0.128, so overlay's entire output range is 0.256 of Y;
 * against a uniform blend layer that is σ_Y = 0.0739, and σ_L* = (dL* per dY)·σ_Y = 42.35 ×
 * 0.0739 = 3.13 at intensity 1.0 — so it cannot reach §1.7's σ_L* ≈ 4 at intensity 0.5 at
 * all, let alone the figures' ≈ 7. We therefore overlay the levelled noise MULTIPLICATIVELY,
 * which is the paper-fibre model and is symmetric about the base:
 *
 *     c' = c * (1 + A * uGrain * d),   d = 2 * (g - 0.5)
 *
 * with `g` levelled by `grain.ts` to mean 0.5 and σ = 1/6 exactly. Then
 * σ_L* = (dL* per dY) · Y · A · uGrain · 2σ_g, which is:
 *
 *   tape  Y 0.8720, dL* per dY 42.35, uGrain 0.5  →  σ_L* =  6.16 · A   (§1.8 target 4, band 3–5)
 *   skin  Y 0.7911, dL* per dY 45.22, uGrain 1.0  →  σ_L* = 11.93 · A   (§1.8 target 7, band 6–8)
 *   printer Y 0.6555, dL* per dY 51.20, uGrain .44 →  σ_L* =  4.93 · A  (§1.8 target 1)
 *
 * A = 0.60 puts the two GATED targets inside their bands simultaneously — tape 3.69 and
 * skin 7.16 — which no single amplitude does for all three, because §1.8's 4 / 7 / 1 are not
 * proportional to its own 0.5 / 1.0 / 0.25 intensities (proportionality would read 4 / 8 / 2).
 * `printerFace` IS NOT THIS ROW. The line above is the printer's LIT face; §1.8's patch and
 * the lab's anchor both sit on the printer's BACK face, which the shade law takes to
 * Y ≈ 0.0173 and dL* per dY · Y to 10.0 rather than 33.6 — a third of the lit figure — so the
 * same intensity realises about a third of the σ there. That is why the row read 0.5711 at
 * uGrain .25 and why raising it to .44 lands §1.8's ≈ 1 exactly (measured 1.0047) while the
 * lit face stays well inside "the massing reads clean". The 1.7 this comment used to predict
 * was the lit-face figure measured against a back-face target; it was never a deviation, it
 * was two different surfaces. See GRAIN.clean.
 *
 * The figure above is the ANALYTIC amplitude before mip filtering, which cuts the realised σ.
 * The measured value is in `mat`'s hand-off.
 */
export const GRAIN_AMP = 0.95;
/*
 * 0.95 IS MEASURED, NOT DERIVED. The figure above is the amplitude the analytic σ wants with
 * an unfiltered texture; the realised σ is smaller, because a 1-px blob read through a mip
 * chain is an average of several. `mat`'s lab reads the two surfaces §1.8 puts a band on,
 * with `grain.ts`'s anisotropy 4 in place:
 *
 *   A = 0.60  →  tapeFace 2.598   callerFigure 4.428     (ratio 1.70)
 *   bands        3 – 5            6 – 8
 *
 * σ is linear in A, so the two bands are A ∈ [0.693, 1.155] and A ∈ [0.813, 1.084]; 0.95 is
 * the middle of the overlap and lands 4.11 and 7.01 against §1.8's targets of 4 and 7. The
 * lit printer face comes out 1.36 against its ≈ 1, which is the one the three cannot all
 * have at once and is logged as a deviation.
 */

/**
 * Grain: metres of world per grain tile at the near end of §1.7's depth range.
 *
 * DERIVATION. §1.7 wants blobs 1–1.5 CSS px "from 96 m to 1.5 m". `grain.ts`'s finest octave
 * has a 1-texel feature, so the smallest resolvable blob is 2 texels = tile/192. At the hero
 * key (f 75 at 1440 CSS px, hFOV 23.3°) one CSS px subtends 2·tan(11.65°)/1440 = 2.865e-4
 * radians, so at the near end of the range, 1.5 m, one px is 4.30e-4 m and a 1.25 px blob is
 * 5.37e-4 m. Tile = 192 × 5.37e-4 = 0.103 m → 0.10 m, one tile per 10 cm at 1.5 m.
 *
 * The tile then DOUBLES with every doubling of view depth (`o = log2(viewDepth / GRAIN_D0)`),
 * so the blob stays in the 0.9–1.8 px band across the whole range and the two octaves either
 * side of `o` are crossfaded by `fract(o)` to make it continuous — §1.7's mechanism exactly.
 */
export const GRAIN_TILE0_M = 0.1;

/** The depth the tile scale is anchored at: the near end of §1.7's 1.5 m – 96 m range. */
export const GRAIN_D0_M = 1.5;

/**
 * The vertex shader.
 *
 * Instancing, skinning and the PCF shadow coordinate all come from three's own chunks, so an
 * `InstancedMesh` of 240 candles and a `SkinnedMesh` figure both work with no define of ours.
 *
 * `worldPosition` is computed here rather than by `<worldpos_vertex>`: that chunk only
 * DECLARES the name when `USE_SHADOWMAP` (or an envmap) is on, and the grain needs the world
 * position in every scene, including one with no shadow-casting light.
 */
export const INKPAPER_VERT = /* glsl */ `
// Receipts InkPaperMaterial — vertex. DESIGN §1.7.
#include <common>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>

varying vec3 vNView;
varying vec3 vNWorld;
varying vec3 vWorld;
varying float vViewDepth;
// DESIGN §1.7's cast-shadow stipple reads an OBJECT-space Worley, so the spray is stuck to
// the receiving surface and cannot crawl when that surface moves. The grain is world-space
// by the same section, which is why both frames are carried.
varying vec3 vObject;
varying vec3 vNObject;

void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  // World position, mirroring <worldpos_vertex>'s instancing/batching path but declared
  // unconditionally. <shadowmap_vertex> below reads this exact name.
  vec4 worldPosition = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    worldPosition = batchingMatrix * worldPosition;
  #endif
  #ifdef USE_INSTANCING
    worldPosition = instanceMatrix * worldPosition;
  #endif
  worldPosition = modelMatrix * worldPosition;

  vNView = transformedNormal;
  vNWorld = transformNormalByInverseViewMatrix(transformedNormal, viewMatrix);
  vWorld = worldPosition.xyz;
  // transformed and objectNormal are post-skinning object space: for an InstancedMesh of
  // candles every instance gets the same spray, which is what "does not crawl" means here.
  vObject = transformed;
  vNObject = objectNormal;
  vViewDepth = -mvPosition.z;

  #include <shadowmap_vertex>
}
`;

/**
 * The fragment shader.
 *
 * Read in this order: shadow → stipple → shade law → grain → glow → dither. The shade law is
 * DESIGN §1.7's five lines, unmodified; everything above it produces `shadow` and everything
 * below it perturbs the result.
 */
export const INKPAPER_FRAG = /* glsl */ `
// Receipts InkPaperMaterial — fragment. DESIGN §1.7's two-ink toon.
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

// --- per material (uniforms, never defines: ONE program, BUILD-PLAN §5 mat accept 3) ---
uniform vec3  uLit;              // linear
uniform vec3  uShade;            // linear; an EXPLICIT shade bypasses the law entirely
uniform float uHasShade;         // 1 when uShade is authored (hair, sweater, candles, inks)
uniform float uBite;             // DESIGN §1.7's table, 0..1
uniform float uTerminator;       // 0.105
uniform float uTerminatorWidth;  // 0.020
uniform float uGrainK;           // 0.25 printer/candles, 0.5 paper, 1.0 figures, 0.6 dolls
uniform float uStippleOn;        // per material
uniform float uShadowOn;         // 0 = NO_SHADOW (figures cast but do not receive)
uniform float uGlow;             // tape.glow
uniform vec3  uGlowColor;        // linear #FDFBF4
uniform float uUnlit;            // horizon, sky-facing flats
uniform float uDither;           // 1 opaque; 0.35 post-exit candles

// --- shared across every InkPaper material (one object each, see inkUniforms) ---
uniform vec3  uSunDir;           // WORLD space, pointing TOWARD the sun
uniform vec2  uResolution;       // device px (CSS size x DPR)
uniform sampler2D uGrainTex;
uniform sampler2D uWorleyTex;
uniform float uStipple;          // global gate: 0 on the Low and Mobile tiers

#ifdef PRINT_DECAL
  uniform sampler2D uDecalMap;
  uniform float uPrintFront;     // metres along the tape path
  uniform float uDecalS0;
  uniform float uDecalS1;
  varying vec2 vDecalUv;
#endif

#ifdef OUTCOME_INK
  uniform vec3  uStandIn;        // the violet stand-in, linear
  uniform float uOutcomeInk;     // 0 before beat 4, 1 from beat 4
#endif

varying vec3 vNView;
varying vec3 vNWorld;
varying vec3 vWorld;
varying float vViewDepth;
varying vec3 vObject;    // stipple: DESIGN §1.7's object-space Worley
varying vec3 vNObject;

// ---------------------------------------------------------------------------
// 4 x 4 ordered Bayer threshold, arithmetic: no array, no dynamic index, no fetch.
//
// The 2 x 2 Bayer [[0,2],[3,1]] is exactly 2x + 3y - 4xy for x, y in {0, 1}, and the standard
// recursion B4[y][x] = 4*B2[y&1][x&1] + B2[y>>1][x>>1] builds the 4 x 4 from it. The +0.5
// centres the sixteen thresholds on (k + 0.5)/16, so uDither of k/16 keeps exactly k of
// every 16 pixels.
// ---------------------------------------------------------------------------
float bayer2(vec2 p) { return 2.0 * p.x + 3.0 * p.y - 4.0 * p.x * p.y; }

float bayer4(vec2 frag) {
  vec2 q = floor(mod(frag, 4.0));
  vec2 inner = mod(q, 2.0);
  vec2 block = floor(q * 0.5);
  return (4.0 * bayer2(inner) + bayer2(block) + 0.5) / 16.0;
}

// ---------------------------------------------------------------------------
// Triplanar fetch of a single-channel tile, in WORLD space.
//
// Weights are |N|^4 normalised: the fourth power is sharp enough that a face within 20 deg
// of an axis takes 94 % of its value from one plane, so a box face shows one clean tile
// rather than three crossfaded ones, and a sphere still has no visible plane seam.
// ---------------------------------------------------------------------------
float triplanar(sampler2D tex, vec3 p, vec3 n, float tile) {
  vec3 w = abs(n);
  w = w * w * w * w;
  w /= max(w.x + w.y + w.z, 1e-5);
  vec3 q = p / tile;
  float x = texture2D(tex, q.zy).r;
  float y = texture2D(tex, q.xz).r;
  float z = texture2D(tex, q.xy).r;
  return x * w.x + y * w.y + z * w.z;
}

// ---------------------------------------------------------------------------
// One PCF shadow lookup at an arbitrary WORLD position, through the same shadow matrix and
// the same getShadow() the standard path uses. This is what measures the distance to the
// shadow edge in metres rather than in pixels.
// ---------------------------------------------------------------------------
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
// <shadowmap_pars_fragment> declares the map, the DirectionalLightShadow struct and the
// INTERPOLATED coord, but NOT the matrix: three only ever needs it in the vertex stage, where
// <shadowmap_pars_vertex> declares it and <shadowmap_vertex> uses it. The four stipple taps
// are at per-pixel WORLD offsets, so the matrix has to exist in this stage too. Declaring one
// uniform in both stages is one uniform with one location, and three's UniformsLib.lights
// already carries directionalShadowMatrix - WebGLRenderer writes
// lights.state.directionalShadowMatrix into it for every lights:true material, and
// WebGLUniforms uploads only what the program actually declares.
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];

// A TAP THAT LANDS OUTSIDE THE SHADOW CAMERA RETURNS fallback, NOT 1.0.
//
// three's getShadow() returns a hard 1.0 - fully lit - for any coord outside the shadow
// camera's box, which is right for shading and wrong for a DIFFERENCE. The four stipple taps
// reach one metre past the pixel, and a shadow camera is fitted to its caster, so a receiver
// deep inside a shadow that happens to lie within a metre of the box's edge gets taps that
// read "lit" and a full-strength stipple with no shadow edge anywhere near it. Measured in
// the lab: the cube's box is 16.4 m, the road at (4.9, 10.3) sits 0.71 m inside its lower
// edge, and the stipple fired there at 36-49 bytes, 6.74 m from the real shadow boundary -
// 10 % of the band's pixels, out to a p95 of 4.1 m.
//
// Passing the centre's own value as the fallback makes an off-map tap contribute nothing to
// the difference, so the band depends on the shadow's shape and not on how tightly a world
// fitted its shadow camera. Worlds are free to fit the box to the caster, which is what keeps
// the texel density in DESIGN §3.1's table.
float shadowAtWorld(vec3 wp, float fallback) {
  DirectionalLightShadow s = directionalLightShadows[0];
  vec4 c = directionalShadowMatrix[0] * vec4(wp, 1.0);
  vec3 q = c.xyz / c.w;
  bool inside = q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0 && q.z <= 1.0;
  if (!inside) return fallback;
  return getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, c);
}
#endif

void main() {
  // --- ordered dither, DESIGN §1.7's dither (1 opaque, 0.35 post-exit candles). A discard
  // rather than a blend, so the material stays OPAQUE and does not become a second program.
  if (uDither < 0.999) {
    if (bayer4(gl_FragCoord.xy) > uDither) discard;
  }

  vec3 N = normalize(vNWorld);
  vec3 L = normalize(uSunDir);

  vec3 lit_lin = uLit;

  // INK COVERAGE, 0 on bare paper and 1 under solid print. It exists so the backlit glow
  // below can be composited onto the PAPER and not over the print; see that line. Declared
  // here and not inside PRINT_DECAL because the glow line is shared by all 30 materials, and
  // on a material with no decal there is no ink to spare, so the term must read exactly 0.0.
  float inkCov = 0.0;

#ifdef PRINT_DECAL
  // The print front: a decal is visible only once the printer has fed past it. s0..s1 are the
  // decal's own metres along the tape path, so the mask is one step with a half-texel ramp.
  float a = texture2D(uDecalMap, vDecalUv).a;
  float fed = smoothstep(uDecalS0, mix(uDecalS0, uDecalS1, 0.02), uPrintFront);
  inkCov = a * fed;
  lit_lin = mix(lit_lin, vec3(0.0144, 0.0116, 0.0252), inkCov);   // printInk #201C2C, linear
#endif

#ifdef OUTCOME_INK
  // DESIGN §1.7's colour rule: green and red are withheld until beat 4.
  lit_lin = mix(uStandIn, lit_lin, uOutcomeInk);
#endif

  // --- shadow, then the cast-shadow stipple -------------------------------
  float shadow = 1.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  shadow = mix(1.0, getShadowMask(), uShadowOn);

  if (uStipple * uStippleOn > 0.5) {
    // Four taps at exactly STIPPLE_BAND_M in the RECEIVER'S OWN tangent plane. edge is the
    // mean absolute disagreement with our own value: 0.5 on a straight edge, 0.25 one metre
    // in, 0 further out. See STIPPLE_EDGE_GAIN's derivation.
    //
    // THE RECEIVER'S PLANE, NOT THE LIGHT'S, and the difference is the whole accept. A metre
    // in the light's tangent plane is a metre measured in the shadow map, which on a receiver
    // tilted away from the light is 1/sin(angle) of receiver: §1.6's sun sits 21.7° up, so on
    // the road the band reached 1/0.370 = 2.70 m down-sun, and the lab measured a p95 of
    // 4.11 m with a tail to 6.74 m. DESIGN §1.7's metre is a metre of ROAD.
    //
    // It also removes a false positive the lab's debug pass made plain: the cube's whole lit
    // FACE read edgeBand 1. A face lit at the terminator is 82° from the light, so a tap one
    // metre along the light's plane moves the stored depth by nearly a metre while leaving
    // the tap's own depth untouched, and the comparison flips - self-shadow acne, in the
    // difference rather than in the shading. Taps that travel along the receiver move the
    // sample's depth exactly as they move the stored depth, so the two track and the face
    // stays quiet.
    vec3 t = normalize(abs(N.y) > 0.9 ? cross(N, vec3(1.0, 0.0, 0.0)) : cross(N, vec3(0.0, 1.0, 0.0)));
    vec3 b = normalize(cross(N, t));
    float r = ${STIPPLE_BAND_M.toFixed(4)};
    // THE CENTRE IS ITS OWN TAP, not the shadow mask above. That mask comes from the
    // VERTEX-stage shadow coordinate, which carries normalBias 0.02 along the vertex normal;
    // these four come from vWorld with no bias at all. Differencing the two measures the bias
    // as well as the edge, and on a plane seen at a grazing angle it never quite cancels: the
    // lab's probe found the stipple firing on 3.9 % of the frame, at a mean of 31 m from any
    // shadow edge. One more tap, and d is exactly zero wherever the five agree.
    float c0 = shadowAtWorld(vWorld, 1.0);
    float d =
      abs(shadowAtWorld(vWorld + t * r, c0) - c0) +
      abs(shadowAtWorld(vWorld - t * r, c0) - c0) +
      abs(shadowAtWorld(vWorld + b * r, c0) - c0) +
      abs(shadowAtWorld(vWorld - b * r, c0) - c0);
    float edgeBand = clamp(0.25 * d * ${STIPPLE_EDGE_GAIN.toFixed(4)}, 0.0, 1.0);

    // DESIGN §1.7's early-out, BEFORE the Worley fetch: it skips about 94 % of pixels.
    // THE THRESHOLD IS 0.001, verbatim from §1.7's "if (edgeBand < 0.001)" and from §10
    // item 10, which states it a second time and costs it at that same 94 %. This is the
    // complement of §1.7's form, so the comparison is >= and the constant is unchanged.
    //
    // RESTORED 2026-12-03 (ERRATA, orchestrator). This line shipped as >= 0.02 — 20× the
    // spec — with a comment that justified it as "a quarter of one 8-bit step". That
    // arithmetic was wrong twice over. The deepest the spray can reach at a threshold τ is
    // 1 − (1 − 0.9 τ)², so at τ = 0.02 it is 0.03568 of the LINEAR value: on §1.8's shaded
    // road (byte 77, linear 0.0738) that is 9 byte levels, not a quarter of one. At the real
    // τ = 0.001 it is 0.0017991 linear, which through the sRGB transfer at that luminance
    // (d encoded / d linear = 2.01) is 0.068 of ONE byte — an epsilon, which is exactly why
    // §1.7 can afford to put the cut there. 0.02 also shrinks the population mat accept
    // (4a) grades, so the band percentage it yields is measured on a sample the deviation
    // itself created. §1.7's tuning licence covers the grain σ targets and the stipple
    // amplitude within ± 20 %; an early-out threshold is neither.
    if (edgeBand >= 0.001) {
      // OBJECT space, per DESIGN §1.7, with the object-space normal picking the triplanar
      // plane so the spray is isotropic on a rotated receiver as well as on the flat road.
      float spray = triplanar(uWorleyTex, vObject, normalize(vNObject), ${STIPPLE_TILE_M.toFixed(4)});
      shadow = pow(mix(1.0, shadow * (0.1 + 0.9 * spray), edgeBand), 2.0);
    }
  }
#endif

  // --- Receipts shade law. Shade is an absolute world ink, not a tint of lit. ------------
  const vec3 INK = vec3(${WORLD_INK_LINEAR[0]}, ${WORLD_INK_LINEAR[1]}, ${WORLD_INK_LINEAR[2]});   // #3E2F8F, linear

  float ndl   = dot(N, L);
  float f     = smoothstep(uTerminator, uTerminator + uTerminatorWidth, max(ndl, 0.0)) * shadow;
  float back  = 1.0 - step(0.0, ndl);                               // 1 on faces turned from the sun

  vec3 lawShade  = mix(lit_lin * ${SHADE_LIT_FLOOR.toFixed(4)}, INK, uBite) * (1.0 - ${BACKFACE_DROP.toFixed(4)} * back);
  vec3 shade_lin = mix(lawShade, uShade, uHasShade);                // an explicit shade bypasses the law
  vec3 color     = mix(shade_lin, lit_lin, f);
  // --------------------------------------------------------------------------------------

  // NO LIGHT-COLOUR TERM, AND NO AMBIENT. DESIGN §1.7's law ends at the line above, and
  // §1.8 tabulates lit / shade / back as ABSOLUTE sRGB values — tape lit is #F3F0E8,
  // L* 94.8, and that is what the acceptance measures in the frame. Multiplying by
  // directionalLights[0].color (#FFFDF6 × intensity 1.0) pulls every surface 0.5 L* dark
  // and couples §1.8's whole table to a light-intensity number a world owner may change, so
  // the sun's colour lives where §1.5 puts it: in the sky's sun disc. The light exists for
  // shadow and for nothing else; uSunDir is the single source of ndl (see syncSun).
  // There is no ambient term either: the shade side is the world ink above (§1.6).

  // DESIGN §1.8: tape.glow is emissive-flat on a backlit sheet face — N.L < 0 and the sun
  // behind the sheet, which for a camera-facing front face is exactly back.
  //
  // THE GLOW COMPOSITES ONTO THE PAPER, NOT OVER THE PRINT (fixed 2026-12-03, kitA's
  // finding). §1.8's phrase is "emissive-flat on a backlit sheet face", and a backlit sheet
  // glows WHERE THE PAPER IS BARE: paper transmits, ink does not. Ink is absorptive, so the
  // light coming through the sheet is blocked by it and backlit print reads DARK — it is how
  // a till receipt held to a window reads, and it is the only account under which §1.4's
  // header can be "there during the loader" at all. Shipped as uGlow * back the line was a
  // REPLACEMENT over the whole face: the hanging face at z 0.9 faces +Z while §1.6's sun is
  // behind-left from the loader to T 34, so back is 1 across the entire hero and the
  // header's ink — correctly computed 100 lines up, and correctly fed, uPrintFront 6.0 at
  // T 0 over an s span of −7.665 .. 0.215 — was overwritten by flat #FDFBF4 and RECEIPTS /
  // the dashed rule / TRADE CALL read blank. kitA proved it with a &glow=0 knob in its own
  // dev world rather than by argument.
  //
  // WHY THIS FORM AND NOT A RE-APPLY. Sparing the ink leaves the ink texel at the value the
  // shade law already gave it — the print as the front of the sheet reflects it — so one law
  // still owns every ink pixel in the frame and the fix adds no second ink constant to keep
  // in step with :357's. Re-applying printInk OVER the glow would instead paint raw
  // #201C2C on a backlit face, which is flatter than the law's own answer and would make the
  // decal the one surface in the world that ignores §1.7.
  //
  // IT MOVES NO TABULATED VALUE, by construction and not by luck. On bare paper inkCov is
  // exactly 0.0, uGlow * back * (1.0 - 0.0) is the same float as uGlow * back (a
  // multiply by exactly 1.0 is exact in IEEE-754), and mix(x, y, 1.0) is y exactly, so
  // every §1.8 glow swatch is bit-identical to the previous build. Only texels the decal
  // actually inks can change, and they change from the glow to the ink.
  color = mix(color, uGlowColor, uGlow * back * (1.0 - inkCov));

  // Horizon objects and sky-facing flats: flat two-tone, no law at all.
  color = mix(color, lit_lin, uUnlit);

  // --- Grain. DESIGN §1.7: mono, mean 0.5, overlay in LINEAR space, two triplanar octaves in
  // world space picked by log2(viewDepth) and crossfaded by fract(o). See GRAIN_AMP.
  if (uGrainK > 0.001) {
    float o = log2(max(vViewDepth, 0.25) / ${GRAIN_D0_M.toFixed(4)});
    float lo = floor(o);
    float s0 = ${GRAIN_TILE0_M.toFixed(4)} * exp2(lo);
    float g = mix(
      triplanar(uGrainTex, vWorld, N, s0),
      triplanar(uGrainTex, vWorld, N, s0 * 2.0),
      o - lo
    );
    color *= 1.0 + ${GRAIN_AMP.toFixed(4)} * uGrainK * (2.0 * (g - 0.5));
  }

  gl_FragColor = vec4(max(color, 0.0), 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The vertex shader for the `PRINT_DECAL` variant, which needs one more varying.
 *
 * It is a SEPARATE string because `varying vec2 vDecalUv` must not be declared in the 30
 * materials that do not use it; the `#ifdef` would keep the source identical but three keys a
 * program on the define set as well, so a decal material is a second program either way.
 * Honest about it rather than pretending otherwise.
 */
export const INKPAPER_VERT_DECAL = INKPAPER_VERT
  .replace(
    'varying float vViewDepth;',
    'varying float vViewDepth;\nvarying vec2 vDecalUv;',
  )
  .replace(
    '  #include <shadowmap_vertex>',
    '  vDecalUv = uv;\n\n  #include <shadowmap_vertex>',
  );
