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
import { WORLEY_CELLS } from '../textures/worley';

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
 * Stipple: the spray's CELL, in CSS px — one Worley cell (`WORLEY_CELLS` = 8 to a tile) as the
 * reference lens draws it at the start of the octave. The tile itself is picked per fragment by
 * the grain's own lens-aware octave rule (vGrainDepth, two octaves crossfaded by fract), so
 *
 *     tile = 2^floor(log2 depth') × WORLEY_CELLS × STIPPLE_CELL_CSS / GRAIN_F_REF_CSS
 *          = 2^floor(log2 depth') × 0.004537 m
 *
 * and a cell measures 1.75 CSS px at an octave's start and its end, 1.24 / 2.47 for the two
 * octaves at its middle (geometric mean 1.75): the "1.5–2 CSS px at every key" of the
 * 1b-b-r art pass.
 *
 * WHY NOT A FIXED 0.3 m TILE ANY MORE (1b-b-r art pass, MAJOR). The 1b build fixed the tile at
 * 0.3 m of object space for every receiver at every distance, so one cell was 3.75 cm whatever
 * the lens. At K1's fringe (11 m down the ray, f 55, a 7.7:1 squeeze, all measured) that is
 * about 8 CSS px across and 1 deep: horizontal streaks, with the fringe's horizontal
 * autocorrelation 0.42 at lag 3 against −0.11 on lit ground (edge-aligned, 1440 d2). At K0's
 * printer shadow the mip averaged it to a flat L* 65 plateau. With the octave pair (and
 * `WORLEY_ANISOTROPY`) K1's fringe reads −0.09 at lag 3 and K0's plateau is speckle.
 *
 * WHAT IT DOES NOT CHANGE: the fringe's WIDTH. The lit side of a cast shadow is lifted over the
 * whole 1.0 m band by §1.7's formula — its mean over the spray is (1 − 0.9 · 0.306 · edge)², the
 * Worley mean being 0.694 — and the scale of the spray does not move its mean. Measured on the
 * 17-column profile aligned on the edge, K1's tail is 31 CSS px before and after, K0's 6.5.
 *
 * IT STILL DOES NOT CRAWL. Inside an octave the tile is a constant of OBJECT space (DESIGN
 * §1.7), exactly as before; only the crossfade weight moves with depth, and over `mat`'s
 * one-centimetre dolly (accept 4b) that is a change in t of 0.01 / (depth · ln 2) — at the
 * lab's 25 m, 0.0006. Each tile level carries its own fixed offset, so the coarser octave of
 * one level is the finer octave of the next, sample for sample, and an octave crossing is
 * seamless.
 */
export const STIPPLE_CELL_CSS = 1.75;

/**
 * Stipple: the Worley tile's mean, `worleyStats(worleyData()).mean` — what the octave crossfade
 * blends around so the mix keeps one octave's σ (two independent octaves mixed at t have
 * σ · sqrt((1 − t)² + t²)). The tile is sha-pinned in `grain.test.ts`, and the same test
 * holds this number to it.
 */
export const STIPPLE_SPRAY_MEAN = 0.6943;

/**
 * Shadow: the RECEIVER'S SLOPE OFFSET, in shadow-map texels. Every shadow lookup this material
 * makes is taken at `vWorld + N · (normalBias + SHADOW_SLOPE_TEXELS · texel · sin θ)`, θ the
 * angle between the receiver's normal and the sun, `texel` the shadow map's texel in metres
 * (read off the shadow matrix, so it follows every world's fit).
 *
 * WHY. DESIGN §1.6's bias pair (−0.0004, normalBias 0.02) is a constant, and self-shadowing is
 * not: a surface that casts AND receives compares its own depth against itself, and across the
 * PCF footprint (radius 1 + the bilinear half texel, ≈ 1.5 texels) a face lit at elevation e
 * changes light depth by 1.5 · texel · cot e. kitC's K0 fit is 6.34 cm texels at e 10°
 * (measured: 129.9 m box over 2048, sun elevation 10.000°), so the tape's own top face needs
 * ≈ 0.54 m of slack and §1.6's pair gives 0.084 + 0.0035. The result was shadow acne on the
 * hero tape — rows of 1-px ink dashes that beat into a ladder of arcs one PCF period apart —
 * and the stipple, which differences shadow taps, read every dash as a shadow edge and
 * sprayed it. Proved by elimination on the K0 frame: arcs with grain at 0, arcs with the
 * stipple off, NO arcs with the shadow lookup off.
 *
 * A normal offset of δ clears a lateral reach Δ when δ ≥ Δ · sin θ (the offset point sits δ
 * above the plane, δ / sin e along the ray; the plane rises Δ · cot e across the reach), so
 * 1.5 texels of reach needs 1.5 · texel · sin θ, and the shipped 1.5 is that and no more. Its
 * cost is the usual one: a shadow cast onto a receiver starts δ · cot e short of the contact
 * line, which on a 10 m printer's 57 m shadow at e 10° is the last 0.53 m of the tip.
 *
 * PER OBJECT, NOT PER MATERIAL (1b-b-r art pass, MAJOR). Acne is SELF-shadowing: only a
 * surface whose own depth is in the shadow map can compare against itself. So the offset is
 * `uSlopeTexels`, which `createInkPaperMaterial` sets per draw from the object's own
 * `castShadow`: 1.5 on everything that casts, 0 on receivers that do not (the lab's ground,
 * kitC's ground and old roads are built with castShadow false). Applied everywhere, the offset
 * pulled receivers' shadow edges back: at kitC K0 (1440 d2), forcing 1.5 on every draw against
 * this per-object build changes 2 277 device px by more than 8 L*, lighter by 11–13 L* along
 * the big shadow's near boundary and at the tape's foot. Forcing 0 on every draw brings the
 * acne back (8 142 px over 8 L*, all on the tape), so casters keep it.
 *
 * WHAT IT DOES NOT FIX: THE LAB CUBE'S BACK-FACE SEAM. The cube stands on 4 device px of lit
 * ground at its back face (x 1600, 1440 d2, rows 1487–1490: face L* 22, seam 63 / 65 / 61 / 66,
 * shadow 29). The art pass laid it on this offset; it is not this offset. On the lab frame the
 * per-object build and slope 0 on every draw are identical pixel for pixel, slope 1.5 and 12
 * on every draw leave the seam rows at 63 / 65 / 61 / 66, and so does normalBias 0. Setting
 * §1.6's `shadow.bias` to 0 alone closes it (30 / 31 / 32 / 31): the lab's −0.0004 over its
 * 0.5–220 m shadow depth range is 8.78 cm along the light ray, against a 0.80 cm texel, and
 * ground that close behind the cube's own surface compares as lit. §1.6's bias is DESIGN's
 * number, not this file's, so the seam is reported, not tuned away here.
 */
export const SHADOW_SLOPE_TEXELS = 1.5;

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
 *   printer Y 0.6555, dL* per dY 51.20, uGrain .36 →  σ_L* =  4.03 · A  (§1.8 target 1)
 *
 * A = 0.60 puts the two GATED targets inside their bands simultaneously — tape 3.69 and
 * skin 7.16 — which no single amplitude does for all three, because §1.8's 4 / 7 / 1 are not
 * proportional to its own 0.5 / 1.0 / 0.25 intensities (proportionality would read 4 / 8 / 2).
 * `printerFace` IS NOT THIS ROW. The line above is the printer's LIT face; §1.8's patch and
 * the lab's anchor both sit on the printer's BACK face, which the shade law takes to
 * Y ≈ 0.0173 and dL* per dY · Y to 10.0 rather than 33.6 — a third of the lit figure — so the
 * same intensity realises about a third of the σ there. That is why the row read 0.5711 at
 * uGrain .25 and why raising it lands §1.8's ≈ 1 (.44 on the 1b tile, measured 1.0047; .36 on
 * the rebuilt one, measured 0.989) while the lit face stays well inside "the massing reads
 * clean". The 1.7 this comment used to predict
 * was the lit-face figure measured against a back-face target; it was never a deviation, it
 * was two different surfaces. See GRAIN.clean.
 *
 * The figure above is the ANALYTIC amplitude before mip filtering, which cuts the realised σ.
 * The shipped value is MEASURED on the lab (accept 4c), see the note under it.
 */
export const GRAIN_AMP = 0.765;
/*
 * GRAIN_AMP IS MEASURED, NOT DERIVED (re-measured by mat2, 2026-12-03, on the rebuilt Worley
 * tile with the footprint model below). The analytic 0.60 above assumes an unfiltered texture
 * and the 1b value-noise tile; the rebuilt tile's 1-px blob loses more of its σ to the mip
 * chain, MSAA and the footprint, so the amplitude that lands §1.8's targets is larger. At 0.765,
 * with GRAIN.clean 0.36, the lab's patches (tapeFace / printerFace / callerFigure σ_L*) read:
 *   1440 × 900  DPR 1.8   3.537 / 0.989 / 7.690
 *   1920 × 1080 DPR 1.42  3.523 / 1.026 / 7.651
 *   1440 × 900  DPR 1     3.174 / 1.008 / 7.590
 *   1920 × 1080 DPR 1     3.250 / 1.014 / 7.745
 * every one inside accept (4c)'s 3–5 / 0.8–1.2 / 6–8. callerFigure is the binding row: 0.80
 * took it past 8 at 1920 DPR 1.
 */

/**
 * Grain: DESIGN §5.7's world scale, verbatim — `s = 2^floor(log2(viewDepth)) × 0.012 m`, the
 * tile edge of the finer of the two octaves; the coarser is 2s.
 *
 * It replaces the 1b file's GRAIN_TILE0_M 0.1 m at GRAIN_D0_M 1.5 m, which is
 * s = 0.0667·depth at the start of an octave against §5.7's 0.012·depth — a tile 5.5× too
 * large, and with the 1b tile's 8-texel dominant lattice it drew 4 CSS px blobs at K0.
 */
export const GRAIN_S0_M = 0.012;

/**
 * Grain: the lens §5.7's depth rule is written for, in CSS px per radian — K0's f 75 on
 * `cam`'s 35 mm gauge at the 1440 CSS px reference artboard: 75 / 35 × 1440 = 3085.714.
 *
 * WHY THE SHADER NEEDS IT. §1.7's goal is "blobs stay 1–1.5 CSS px", and a rule written in
 * view depth alone holds that for ONE lens on ONE artboard: `setFocalLength` fixes the
 * horizontal field, so the same world blob is 1.33× larger in CSS px at 1920 than at 1440,
 * 3.7× smaller at 390, and K2's f 38 draws it at half K0's size. The vertex stage therefore
 * hands the fragment the depth AT WHICH THE REFERENCE LENS WOULD DRAW THIS FRAGMENT AT THE
 * SIZE THIS LENS DRAWS IT — `viewDepth × GRAIN_F_REF_CSS / focalCss` — and §5.7's rule runs on
 * that. At K0 on 1440 the factor is exactly 1 and the rule is §5.7's to the digit; everywhere
 * else it is §5.7's rule plus one per-frame constant inside the log2, which is still "picked
 * by o = log2(viewDepth)" and is what keeps the blob in §1.7's band.
 */
export const GRAIN_F_REF_CSS = (75 / 35) * 1440;

/**
 * Grain: the grazing fade, as the projected squeeze (1 / |N·V|) at which the grain starts and
 * finishes fading out, and the squeeze past which the footprint model stops giving variance
 * back (GRAIN_COMP_SQUEEZE_MAX).
 *
 * 6 → 14 (mat2 polish, 2026-12-03), NOT the 10 → 24 this block first shipped with. At 10 → 24
 * the K2 near ground (device rect [300,820,700,1020] at 1440 d2, squeeze ≈ 10–20) sat INSIDE
 * the fade, still at most of its amplitude, and kept the corduroy: its oriented autocorrelation
 * at 0° read 0.67 / 0.05 / −0.31 / −0.36 at lags 1–4, the same ~4 CSS px period as the build
 * the fade was meant to fix, at 0.66× the σ (the 1b-b-r verifier's must-fix; the art pass saw
 * it at 1:1). The fade now STARTS where the footprint model stops restoring variance (6, below),
 * so the two never overlap, and it is gone by 14, before whole tile periods average into column
 * means. The lab's tapeFace (accept 4c's flat paper) sits at 4.8:1 and is untouched.
 *
 * ITS COST, MEASURED: K1's desk top is horizontal paper seen at 7.9–8.3:1 (the view ray's
 * slope at CSS (600–700, 674–688), 1440 × 900), where 6 → 14 keeps 0.53–0.63 of the grain and
 * 10 → 24 kept all of it. The desk-top rect reads σ 2.90, blob 2.05 CSS px at 1440 d2, against
 * 3.41 / 1.43 for this same tree with 10 → 24 restored — below the 3.2–4.8 band `mat`'s K1
 * accept holds it to. The fade's range came from the art pass and is left as given; the miss is
 * reported, not tuned away.
 *
 * WHY THE FADE AT ALL, AND WHY THE MODEL STOPS AT 6. Past a few cells of squeeze a pixel's footprint
 * spans whole TILE PERIODS along depth, and what survives that average is not random: it is the
 * tile's column means, the same in every tile, which draw as fine lines converging on the
 * vanishing point. The 1b build drew the K0 road as 15-px horizontal streaks (aniso 4 blurring
 * across); with aniso 16 and the footprint model giving variance back up to a 16:1 squeeze,
 * the rebuilt tile drew K2's road as radial corduroy instead — measured isotropic by its
 * autocorrelation (1.26 × 0.81 CSS px) but plain to the eye in the still. Real paper's tooth
 * is invisible edge-on, so the honest fix is to let it go: the model restores σ only up to a
 * 6:1 squeeze (the lab's tapeFace, the accept's flat paper, is 4.8:1 and keeps all of it), and
 * the grain fades over 6:1 → 14:1.
 */
export const GRAIN_GRAZE_START = 6;
export const GRAIN_GRAZE_END = 14;
export const GRAIN_COMP_SQUEEZE_MAX = 6;

/**
 * Grain: the FOOTPRINT MODEL — what keeps §1.8's "σ ≈ 4 on paper" true of paper seen at 12°,
 * at DPR 1, at 1920, and mid-octave, not only of the one surface GRAIN_AMP was measured on.
 *
 * A pixel integrates the grain over its own footprint, and each octave arrives already
 * averaged. Noise of correlation length ℓ averaged over a length L keeps about ℓ / (ℓ + L) of
 * its variance per axis; the footprint is 1 device px across and `squeeze` = 1 / |N·V| deep,
 * and an octave whose blob is b CSS px has ℓ = ρ · b · DPR device px, so it keeps
 *
 *     r = 1 / ((1 + κ)(1 + κ · squeeze)),   κ = 1 / (ρ · b · DPR)
 *
 * The finer octave's blob is GRAIN_BLOB0_CSS · 2^−t and the coarser one's twice that (§5.7's
 * s and 2s at fract(log2 depth) = t). The shader divides the blend by its own realised σ and
 * multiplies by the reference case's: a facing surface, at the start of an octave, at the
 * stage's DPR 1.8 on 1440 × 900 (GRAIN_R_REF), which is where GRAIN_AMP is measured.
 *
 * GRAIN_BLOB0_CSS IS DERIVED: the tile's autocorrelation FWHM (8.49 texels of 256, measured
 * off grainData() with the high-pass) times §5.7's tile at the reference lens, 0.012 m ×
 * GRAIN_F_REF_CSS = 37.03 CSS px: 1.228 CSS px.
 *
 * GRAIN_RHO IS FITTED, on the lab's callerFigure, a facing card at view depth 49.99 m (t 0.091
 * on 1440, 0.676 on 1920). With a single-octave model and no ρ, σ read 2.65 on tapeFace
 * against 8.37 on the card (a ratio of 3.16 where intensities and luminances predict ~1.9),
 * and the card read 7.45 at DPR 1 against 7.52 at DPR 1.8 only after a boost of 1.375 — so
 * the true DPR 1 : 1.8 retention is 0.7207. Solving (1 + κ/1.8) / (1 + κ) = 0.7207 for the
 * card's octave gives ρ = 0.5126. CHECK, not fit: the same ρ predicts the card at 1920 × 1080
 * (DPR 1.426, t 0.676) keeps 0.970 of its 1440 σ; measured 0.966.
 */
export const GRAIN_BLOB0_CSS = 1.228;
export const GRAIN_RHO = 0.5126;
export const GRAIN_REF_DPR = 1.8;
/** The reference case's retained variance: facing, t = 0, DPR 1.8. */
export const GRAIN_R_REF = 1 / (1 + 1 / (GRAIN_RHO * GRAIN_BLOB0_CSS * GRAIN_REF_DPR)) ** 2;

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
// The grain's octave depth: view depth rescaled to the reference lens (GRAIN_F_REF_CSS), so
// §5.7's depth rule draws the same CSS-px blob on every lens and artboard.
uniform float uCssHeight;
varying float vGrainDepth;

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
  // CSS px per unit of tan(angle) for this lens: P[1][1] is cot(vFov / 2), and half the CSS
  // height spans that. Linear in view depth, so the interpolated varying is exact per pixel.
  // An orthographic camera, or a world that never called setLineResolution (uCssHeight 0),
  // falls back to the raw view depth, i.e. §5.7's rule unscaled.
  float focalCss = projectionMatrix[1][1] * 0.5 * uCssHeight;
  vGrainDepth = (isOrthographic || uCssHeight < 2.0)
    ? -mvPosition.z
    : -mvPosition.z * ${GRAIN_F_REF_CSS.toFixed(4)} / focalCss;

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
uniform float uSlopeTexels;      // per DRAW: SHADOW_SLOPE_TEXELS on casters, 0 on the rest
uniform float uGlow;             // tape.glow
uniform vec3  uGlowColor;        // linear #FDFBF4
uniform float uUnlit;            // horizon, sky-facing flats
uniform float uDither;           // 1 opaque; 0.35 post-exit candles

// --- shared across every InkPaper material (one object each, see inkUniforms) ---
uniform vec3  uSunDir;           // WORLD space, pointing TOWARD the sun
uniform vec2  uResolution;       // device px (CSS size x DPR)
uniform sampler2D uGrainTex;
uniform float uCssHeight;        // CSS px (grainFrame); uResolution.y / uCssHeight is the DPR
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
varying float vGrainDepth;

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
// Triplanar weights, |N|^4 normalised: the fourth power is sharp enough that a face within
// 20 deg of an axis takes 94 % of its value from one plane, so a box face shows one clean tile
// rather than three crossfaded ones, and a sphere still has no visible plane seam. Shared by
// the grain and the stipple spray. Returned so the grain can normalise the blend's sigma:
// three independent planes mixed with weights w have sigma |w| times one plane's, so a
// 45-degree facet would otherwise carry 0.71 of the grain a flat face carries.
// ---------------------------------------------------------------------------
vec3 triWeights(vec3 n) {
  vec3 w = abs(n);
  w = w * w * w * w;
  return w / max(w.x + w.y + w.z, 1e-5);
}

// ---------------------------------------------------------------------------
// The stipple spray: the Worley tile at two LENS-AWARE octaves (STIPPLE_CELL_CSS), in OBJECT
// space. px / py are dFdx / dFdy of p, taken by the caller in uniform control flow: the
// fetch runs inside the stipple's early-out, where implicit derivatives are undefined, and
// explicit ones also let the coordinate be wrapped by fract() with no mip seam at the wrap.
// ---------------------------------------------------------------------------
float sprayTri(vec3 q, vec3 qx, vec3 qy, vec3 w, vec2 off) {
  float s = 0.0;
  if (w.x > 0.002) s += textureGrad(uWorleyTex, fract(q.zy + off), qx.zy, qy.zy).r * w.x;
  if (w.y > 0.002) s += textureGrad(uWorleyTex, fract(q.xz + off), qx.xz, qy.xz).r * w.y;
  if (w.z > 0.002) s += textureGrad(uWorleyTex, fract(q.xy + off), qx.xy, qy.xy).r * w.z;
  return s;
}

float sprayAt(vec3 p, vec3 n, vec3 px, vec3 py) {
  vec3 w = triWeights(n);
  float o = log2(max(vGrainDepth, 0.05));
  float lo = floor(o);
  float t = o - lo;
  float tile = ${(WORLEY_CELLS * STIPPLE_CELL_CSS / GRAIN_F_REF_CSS).toFixed(7)} * exp2(lo);
  // One fixed offset per tile LEVEL (not per role), so level lo + 1 is drawn identically as
  // this octave's coarse layer and the next octave's fine one: no seam at an octave crossing.
  vec2 off0 = fract(lo * vec2(0.6180340, 0.4142136));
  vec2 off1 = fract((lo + 1.0) * vec2(0.6180340, 0.4142136));
  float a = sprayTri(p / tile, px / tile, py / tile, w, off0) - ${STIPPLE_SPRAY_MEAN.toFixed(4)};
  float b = sprayTri(p / (2.0 * tile), px / (2.0 * tile), py / (2.0 * tile), w, off1) - ${STIPPLE_SPRAY_MEAN.toFixed(4)};
  // Mixed about the tile's mean and renormalised, so the crossfade keeps one octave's sigma.
  float m = ((1.0 - t) * a + t * b) * inversesqrt((1.0 - t) * (1.0 - t) + t * t);
  return clamp(${STIPPLE_SPRAY_MEAN.toFixed(4)} + m, 0.0, 1.0);
}

// ---------------------------------------------------------------------------
// THE TILE NEVER REPEATS IN PLACE: hex-tiled, randomly offset, variance-preserving blend.
//
// WHY. §5.7's tile is 37 CSS px across at the reference lens, so on a receding plane it repeats
// every 37 / squeeze CSS px ALONG DEPTH — 4.7 px on M0's road tape (squeeze 6.3), 4.5 px on
// K2's near ground (8.3). Every few pixel rows re-read the same tile row, and the repeats line
// up along lines of constant world x, which project as fine striations converging below the
// frame: the "radial corduroy" of the 1b-b-r verifier and art pass. A grazing fade can only hide
// it where the squeeze is large; M0's tape is at 6–8 and kept every stripe. Measured with
// worldx.js (pixels binned by the world x of their ground point, std of the bin means over a
// shuffled control): 3.03 on M0's tape and 2.82 on K2's ground as built, 2.97 / 1.99 with the
// fade alone, 0.87 / 0.68 with this.
//
// WHAT IS LEFT. The striation along world-x lines is gone by that instrument; the grain's own
// horizontal signature is not. On K2's near ground (device rect [300,820,700,1020], 1440 d2)
// the oriented autocorrelation at 0° reads 0.53 / 0.04 / −0.21 / −0.21 at lags 1–4 against
// 0.67 / 0.05 / −0.31 / −0.36 as built, at σ 0.465 against 1.61 — and that residue is all
// grain (σ 0 with uGrainK 0 on the same frame). It is weaker, not gone.
//
// HOW. The plane is cut into hexagonal patches (a triangle grid, three patches per vertex
// neighbourhood, ~0.29 tile = 10.7 CSS px across at the reference lens). Each patch reads the
// tile at its own hashed offset, and every pixel blends its three nearest patches by barycentric
// weight, divided by sqrt(Σw²) — the blend of independent zero-mean fields that keeps σ exactly
// (and the autocorrelation, so §1.7's blob size) whatever the weights. That is the triangle-grid
// form of Heitz & Neyret's "tiling and blending" (HPG 2018), written here from its description.
// A hard per-tile offset was tried first: it removed the stripes but drew a faint seam every
// 37 px on the hero tape at 3×. The offsets hash the patch's integer vertex, so the grain is
// still WORLD-STUCK (§1.7); textureGrad takes the continuous coordinate's derivatives, so the
// hardware's mip and anisotropic footprint never see an offset jump.
// ---------------------------------------------------------------------------
vec2 patchJitter(vec2 v, uint salt) {
  // Integer hash of the patch vertex. ±2000 m at the 1.2 cm finest tile is |v| < 7e5; the 2^22
  // bias keeps every index positive before the unsigned arithmetic.
  uvec2 c = uvec2(ivec2(v) + ivec2(4194304));
  uint h = (c.x * 1597334677u) ^ (c.y * 3812015801u) ^ (salt * 2654435769u);
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return vec2(float(h & 0xffffu), float(h >> 16u)) * (1.0 / 65536.0);
}

float grainPlane(vec2 q, vec2 gx, vec2 gy, uint salt) {
  vec2 st = q * 3.4641016;                                  // 2·sqrt(3)
  vec2 sk = vec2(st.x - 0.57735027 * st.y, 1.15470054 * st.y);
  vec2 base = floor(sk);
  vec2 f = sk - base;
  float tz = 1.0 - f.x - f.y;
  vec3 w;
  vec2 v1; vec2 v2; vec2 v3;
  if (tz > 0.0) { w = vec3(tz, f.y, f.x);              v1 = base;              v2 = base + vec2(0.0, 1.0); v3 = base + vec2(1.0, 0.0); }
  else          { w = vec3(-tz, 1.0 - f.y, 1.0 - f.x); v1 = base + vec2(1.0); v2 = base + vec2(1.0, 0.0); v3 = base + vec2(0.0, 1.0); }
  // Sharpen so most of a patch is one read, but keep a blend wider than a blob at every edge.
  w = w * w;
  float g1 = textureGrad(uGrainTex, q + patchJitter(v1, salt), gx, gy).r - 0.5;
  float g2 = textureGrad(uGrainTex, q + patchJitter(v2, salt), gx, gy).r - 0.5;
  float g3 = textureGrad(uGrainTex, q + patchJitter(v3, salt), gx, gy).r - 0.5;
  return (w.x * g1 + w.y * g2 + w.z * g3) * inversesqrt(max(dot(w, w), 1e-6));
}

// One grain octave: the triplanar blend of (g - 0.5), signed, NOT normalised. The derivatives
// are taken HERE, in uniform control flow, because the plane reads below are skipped per pixel
// where their triplanar weight is negligible (a flat face reads one plane, not three).
float grainOctave(vec3 p, vec3 w, float tile, uint salt) {
  vec3 q = p / tile;
  vec3 qx = dFdx(q);
  vec3 qy = dFdy(q);
  float g = 0.0;
  if (w.x > 0.002) g += grainPlane(q.zy, qx.zy, qy.zy, salt) * w.x;
  if (w.y > 0.002) g += grainPlane(q.xz, qx.xz, qy.xz, salt + 1u) * w.y;
  if (w.z > 0.002) g += grainPlane(q.xy, qx.xy, qy.xy, salt + 2u) * w.z;
  return g;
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

// The receiver's offset (SHADOW_SLOPE_TEXELS): §1.6's normalBias plus uSlopeTexels texels
// times sin of the angle to the sun — 1.5 on a surface that casts, 0 on one that does not.
// The texel is one map texel in metres along the shadow camera's x, read off the matrix's
// first row, so it follows whatever box the world fitted.
vec3 shadowOffset(vec3 n, vec3 l) {
  DirectionalLightShadow s = directionalLightShadows[0];
  mat4 m = directionalShadowMatrix[0];
  float texelM = 1.0 / (s.shadowMapSize.x * max(length(vec3(m[0][0], m[1][0], m[2][0])), 1e-6));
  float c = clamp(dot(n, l), 0.0, 1.0);
  return n * (s.shadowNormalBias + uSlopeTexels * texelM * sqrt(1.0 - c * c));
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
  // NOT getShadowMask(): that reads the vertex-stage coord, which carries only §1.6's
  // normalBias and acnes on every surface that shadows itself (see SHADOW_SLOPE_TEXELS).
  // Same getShadow(), same PCF, same receiveShadow gate — taken at the offset point.
  vec3 sOff = shadowOffset(N, L);
  shadow = mix(1.0, receiveShadow ? shadowAtWorld(vWorld + sOff, 1.0) : 1.0, uShadowOn);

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
    // The spray's derivatives, HERE: this branch is uniform (two uniforms), the early-out
    // below is not.
    vec3 sprayDx = dFdx(vObject);
    vec3 sprayDy = dFdy(vObject);
    vec3 t = normalize(abs(N.y) > 0.9 ? cross(N, vec3(1.0, 0.0, 0.0)) : cross(N, vec3(0.0, 1.0, 0.0)));
    vec3 b = normalize(cross(N, t));
    float r = ${STIPPLE_BAND_M.toFixed(4)};
    // THE CENTRE IS ITS OWN TAP, not the shadow mask above. That mask comes from the
    // VERTEX-stage shadow coordinate, which carries normalBias 0.02 along the vertex normal;
    // these four come from vWorld with no bias at all. Differencing the two measures the bias
    // as well as the edge, and on a plane seen at a grazing angle it never quite cancels: the
    // lab's probe found the stipple firing on 3.9 % of the frame, at a mean of 31 m from any
    // shadow edge. One more tap, and d is exactly zero wherever the five agree.
    float c0 = shadowAtWorld(vWorld + sOff, 1.0);
    float d =
      abs(shadowAtWorld(vWorld + sOff + t * r, c0) - c0) +
      abs(shadowAtWorld(vWorld + sOff - t * r, c0) - c0) +
      abs(shadowAtWorld(vWorld + sOff + b * r, c0) - c0) +
      abs(shadowAtWorld(vWorld + sOff - b * r, c0) - c0);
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
      // plane so the spray is isotropic on a rotated receiver as well as on the flat road; the
      // tile is the lens-aware octave pair of STIPPLE_CELL_CSS.
      float spray = sprayAt(vObject, normalize(vNObject), sprayDx, sprayDy);

      // §1.7's edge, ONE-SIDED (mat2, 2026-12-03). §1.7 writes
      //   s' = pow(mix(1.0, s * (0.1 + 0.9 * spray), edge), 2.0)
      // and leaves edge to us. The formula is continuous with the early-out on BOTH sides
      // only if edge is 1 throughout the shadow's side of the band and falls to 0 across
      // the lit side: inside the shadow s = 0, so s' = (1 - edge)^2, which must be 0 = s at
      // the band's inner limit. The 1b build fed it edgeBand itself — 1 on the boundary, a
      // flat 0.5 for the next metre on EITHER side, then 0 — so every cast shadow carried a
      // metre-wide strip lifted to (1 - 0.5)^2 = 25 % lit just inside its edge, ending in a
      // hard step back to full ink at 1 m. At K0 that strip is foreshortened to a 1–2 px
      // bright stair-stepped line along the printer's shadow; a doll's shadow, which is all
      // band, never reached ink at all.
      //
      // THE LIT SIDE'S DISTANCE, from a ring. Eight taps on a circle of radius r: a straight
      // edge at distance x from a lit pixel puts acos(x / r) / pi of the ring in shadow, so
      // x / r = cos(pi * frac) and the lit-side weight is 1 - x / r — exactly 1 on the
      // boundary, where frac is 1/2 and the shadow side's 1 begins, and 0 at r. The ring is
      // turned by the spray (object space, so it does not crawl) to dither the ring's eight
      // steps into the speckle instead of drawing them as contour lines. The weight is then
      // re-zeroed at one tap of eight, so a pixel only the diagonals can see — which the
      // four-tap early-out above skips — gets 0 here as well: no seam at the band's edge.
      float ang = spray * 6.2831853;
      vec3 u = t * cos(ang) + b * sin(ang);
      vec3 v = b * cos(ang) - t * sin(ang);
      vec3 p = (u + v) * 0.70710678;
      vec3 q = (u - v) * 0.70710678;
      float ring =
        abs(shadowAtWorld(vWorld + sOff + u * r, c0) - c0) + abs(shadowAtWorld(vWorld + sOff - u * r, c0) - c0) +
        abs(shadowAtWorld(vWorld + sOff + v * r, c0) - c0) + abs(shadowAtWorld(vWorld + sOff - v * r, c0) - c0) +
        abs(shadowAtWorld(vWorld + sOff + p * r, c0) - c0) + abs(shadowAtWorld(vWorld + sOff - p * r, c0) - c0) +
        abs(shadowAtWorld(vWorld + sOff + q * r, c0) - c0) + abs(shadowAtWorld(vWorld + sOff - q * r, c0) - c0);
      float frac = min(ring * 0.125, 0.5);
      const float ONE_TAP = 0.07612047;                 // 1 - cos(pi / 8)
      float litSide = clamp((1.0 - cos(PI * frac) - ONE_TAP) / (1.0 - ONE_TAP), 0.0, 1.0);
      float edge = mix(1.0, litSide, c0);              // the shadow's side takes the whole band

      shadow = pow(mix(1.0, shadow * (0.1 + 0.9 * spray), edge), 2.0);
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
  // world space picked by log2(viewDepth) and crossfaded by fract(o); DESIGN §5.7's scale,
  // s = 2^floor(log2 depth) x 0.012 m. vGrainDepth is that depth on the reference lens (see
  // GRAIN_F_REF_CSS), so the blob is the same CSS-px size on every key and artboard.
  if (uGrainK > 0.001) {
    float o = log2(max(vGrainDepth, 0.05));
    float lo = floor(o);
    float t = o - lo;
    float s0 = ${GRAIN_S0_M.toFixed(4)} * exp2(lo);
    vec3 w = triWeights(N);
    // Salts follow the octave's own level (lo, lo + 1), so a world point keeps its patch
    // offsets when the camera crosses an octave and the coarser octave becomes the finer one.
    uint lvl = uint(int(lo) + 64);
    float n0 = grainOctave(vWorld, w, s0, lvl * 3u);
    float n1 = grainOctave(vWorld, w, s0 * 2.0, (lvl + 1u) * 3u);
    // SIGMA-PRESERVING BLENDS, PER OCTAVE, AFTER THE FOOTPRINT (GRAIN_RHO). Each octave reaches
    // the screen already averaged by the pixel's footprint, and by how much depends on that
    // octave's own blob: r0 / r1 below are the variance each keeps. Dividing the mixed signal
    // by its own realised sigma — sqrt((1-t)^2 r0 + t^2 r1), with |w| for the three planes —
    // and multiplying by the reference case's makes sigma a property of uGrainK alone: the
    // same at DPR 1 and 2, at 1440 and 1920, at the start of an octave and its middle, and on
    // paper seen face-on or at 12 degrees.
    float ndv = abs(dot(N, normalize(cameraPosition - vWorld)));
    float dpr = uCssHeight > 1.0 ? uResolution.y / uCssHeight : ${GRAIN_REF_DPR.toFixed(4)};
    float squeeze = min(1.0 / max(ndv, 1e-3), ${GRAIN_COMP_SQUEEZE_MAX.toFixed(1)});
    float k0 = 1.0 / (${(GRAIN_RHO * GRAIN_BLOB0_CSS).toFixed(6)} * exp2(-t) * dpr);
    float k1 = 0.5 * k0;
    float r0 = 1.0 / ((1.0 + k0) * (1.0 + k0 * squeeze));
    float r1 = 1.0 / ((1.0 + k1) * (1.0 + k1 * squeeze));
    float realised = length(w) * sqrt((1.0 - t) * (1.0 - t) * r0 + t * t * r1);
    float g = ((1.0 - t) * n0 + t * n1) * ${Math.sqrt(GRAIN_R_REF).toFixed(6)} / max(realised, 1e-4);
    // The grazing fade (GRAIN_GRAZE_START/END): past a 6:1 squeeze the grain can only be
    // drawn as streaks and converging column means, so it is faded rather than drawn wrong.
    float graze = smoothstep(${(1 / GRAIN_GRAZE_END).toFixed(6)}, ${(1 / GRAIN_GRAZE_START).toFixed(6)}, ndv);
    color *= max(1.0 + ${GRAIN_AMP.toFixed(4)} * uGrainK * graze * (2.0 * g), 0.0);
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
