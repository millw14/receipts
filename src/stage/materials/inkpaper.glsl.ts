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
 *   - `USE_INSTANCING_COLOR` is three's too (ERRATA 2026-12-04 04:37): the renderer defines it
 *     for an `InstancedMesh` whose `instanceColor` is set, and declares `attribute vec3
 *     instanceColor` in the vertex prefix. This shader then takes each instance's LIT colour as
 *     `uLit × instanceColor` (three's own multiply convention: make the material with lit
 *     `#ffffff` and the instance colour IS the paper). The shade law runs on that per-instance
 *     lit, so shade, back, shadow, stipple and grain all follow with no further wiring.
 *   - `INSTANCE_INK` is ours, set by `InkPaperParams.instanced`: the geometry then carries
 *     `instanceInk`, a vec4 per instance — rgb an EXPLICIT shade in linear RGB (read only when
 *     the material itself has a `shade`), a an ordered-dither level (1 opaque). It is what lets
 *     kitB's 40 candles (two inks with authored shades, eight of them 0.35-dithered) be ONE
 *     draw. `setInstanceInk()` in InkPaperMaterial.ts writes both attributes.
 *
 * SHADE IS AN ABSOLUTE WORLD INK. DESIGN §1.7, verbatim, and the whole reason this file
 * exists: a multiplicative tint cannot make a dark value out of a light one, which is what
 * produced the washed-out mid-lavender frame §1.8 measures at ink 0.6 % / mid 39.6 %. There
 * is no `shadeTint` field and no `SHADE_TINT` constant anywhere in this module.
 */
import { WORLEY_CELLS } from '../textures/worley';
import { CUT_FAR } from './cutEdges';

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
 * `back`'s BLEND (ERRATA 2026-12-05 05:15, "+Z panel pop at 3a"): `back = 1 − smoothstep(LO, HI,
 * N·L)`, in place of §1.7's binary `1 − step(0, N·L)`, and the backlit glow's gate follows it
 * (see the glow composite). The sun's azimuth crosses the ±Z plane at T 21.25, and with the
 * binary step every +Z face changed in one frame there: on df2167e at 1440 dpr 2 the tape's
 * RECEIPTS / TRADE CALL panel dropped 56.58 L* (glow → shade) between V 7.08 and 7.10, the gate
 * legs 6.46, the printer face 6.38, the board 6.39 at 7.12 → 7.14; at 390 dpr 2 the panel 56.88
 * at V 6.30 → 6.35 (mat7 p1 z/base-*.json, per-point median |ΔL*| between consecutive frames,
 * faces sampled in page with occluders hidden: t/zface.js, mat7v/walkc.mjs, t/zwin.mjs).
 *
 * [−0.01, 0.10], NOT THE RULED ±0.06: THE BLEND STARTS ON 3a's MOVE. ERRATA 2026-12-04 22:20
 * 'Colour pop' rules the sun's crossing "never across a held frame", and 05:15's 'Sun across K2's
 * held frames' keeps "the +Z crossing inside the 3a move" (T 21.15 – 23.40 desktop, 21.11 – 23.45
 * mobile). A +Z face's N·L is −0.0112 at T 21.15 and −0.0158 at 21.11 on this clock, so any band
 * that opens below about −0.011 dims the panel while the camera stands: the ruled ±0.06 opens at
 * T 20.76 and mat7's first cut, ±0.10, at T 20.46, which took the panel 91.7 → 74.1 L* across the
 * still hold-in (V 6.92 – 7.04 at 1440 dpr 1, camera pose identical; the verifier's REGRESSION). At
 * −0.01 every held frame keeps back exactly 1 (errata0515.test.ts walks light.ts to prove it), and
 * the blend runs T 21.16 – 21.90, all of it on the move, ending before the terminator (0.105, the
 * +Z walk from T 22.0). Measured, per-point median |ΔL*| per frame:
 *   1440 dpr 2, held V 6.90 – 7.04   every +Z face 0.00 (base 0.00)
 *   1440 dpr 2, V 7.0 – 7.2          panel 7.74, board 1.11, gate 1.00, printer 0.90
 *   390 dpr 2, held V 6.15 – 6.25    every +Z face 0.00
 *   390 dpr 2, V 6.2 – 6.5           panel 16.81, board 2.90, gate 1.97, printer 1.97
 *
 * THE PANEL'S 4 L* PER FRAME IS NOT MET, AND NO BAND OR CLOCK INSIDE THE RULED CHOREOGRAPHY CAN
 * MEET IT: the panel spends ~57 L* (glow 98 → shade 41) and must do it between the first moving
 * frame (T 21.15; 21.11 on mobile) and the start of the +Z walk 05:15 accepted (T 22.0): 14.2
 * frames of 0.06 T at 1440, 6.5 steps of 0.1375 T at 390. At ≤ 4 L* a frame it needs 14.25 with a
 * perfectly even walk, 21.4 with a smoothstep's 1.5× peak. The ±0.10 cut met 1440 (3.71 at dpr 1)
 * only by spending 17.6 of the 57 L* on held frames, and r0 measured it failing 390 (8.10). Logged for the
 * orchestrator: a ruling on which of the two to keep, or a later +Z walk.
 *
 * LO IS THE CLOCK'S: the ruled −0.06 clamped up to the +Z N·L on the last held frame (T 21.15).
 * cam7's 05:15 clock (6d0e775, plane.T 21.36) holds the sun further back there, N·L −0.0414 at
 * T 21.15, so once it merges LO can open to −0.04 with every held frame still exactly 1 (mat7
 * polish r2, cam7's keys / light / rig dropped into this tree for the measurement only; panel
 * per-frame median step): 1440 dpr 1, V 6.90 – 7.34   −0.01: 8.69   −0.04: 6.47   held 0.00 / 0.00
 *                       390 dpr 2, V 6.00 – 6.65   −0.01: 18.80  −0.04: 14.29  held 0.00 / 0.00
 * On THIS clock −0.04 would dim the held hold-in (errata0515.test.ts fails it), so it stays −0.01
 * here; the change is the integrator's, with the clock (scr/out/mat7p2/requests/lo-after-cam7.patch).
 */
export const BACK_BLEND_LO = -0.04;
export const BACK_BLEND_HI = 0.10;

/**
 * `back`'s FLATNESS GATE: the band above applies where fwidth(N·L) per device px is under LO, the
 * binary step where it is over HI. The ruling's smoothstep applied per fragment also blends IN
 * SPACE, so every curved sheet that turns through N·L = 0 (the tape's curl, the printer's slot)
 * lost its cut edge for a band-wide soft airbrush (±0.10 at the time): base vs ungated at 1440 dpr 1, 0.541 %
 * of the frame at K1 3240 (max 59.9 L*), 0.445 % at 4500, 0.275 % at 5760. A flat face has one
 * N·L (fwidth 0 to float rounding), so the gate keeps the blend in time only; with it the same
 * stops read 0.004 % (a DOM caret) / 0.000 % / 0.057 % (1 px seams, ≤ 2.8 L*). The thresholds
 * are a choice: a face whose N·L moves under 0.05 across 1000 px is flat to the eye.
 */
export const BACK_FLAT_LO = 5e-5;
export const BACK_FLAT_HI = 2e-4;

/**
 * `back`'s LEVEL GATE: the band above applies to faces that STAND (|N.y| under LO) and fades out
 * to the binary step on faces within ~18° of level (|N.y| over HI). The +Z crossing the ruling
 * is about is an AZIMUTH crossing, and the faces it walks — the panel, the gate legs, the board,
 * the printer face — stand upright (N.y ≈ 0). A near-level face sits at a small N.L for minutes
 * because the sun is LOW, not because it is crossing: K0's low dawn sun (elevation 8.2°) puts
 * the printer roof's top facets at N.L ∈ (0, 0.10) (θ 2.6–8.5° off level, N.y > 0.989), inside
 * the band, so they took a partial `back` on the hero's held frames and lost their faint rim
 * light: 529 px at stop 0 and 506 at 540 (1440 dpr 1), up to 4.43 / 4.58 L* darker than
 * df2167e (mat7 verifier r1 NIT; mat7p2 ab/). The flatness gate cannot see them: the roof is
 * FACETED, each facet one normal, so fwidth(N.L) reads exactly 0 there (a debug render at K0
 * wrote −log2(fwidth) ≥ 32 on every roof facet), the same as the panel's. With this gate they
 * are base's, bit for bit; every face with |N.y| ≤ LO is unchanged.
 */
export const BACK_LEVEL_LO = 0.8;
export const BACK_LEVEL_HI = 0.95;

/**
 * The backlit glow's HUE PATH between shade and glow (verifier note, mat7 polish r1): in OKLab, the
 * lightness walks by `back` and the chroma plane by `back ^ GLOW_HUE_POW`. The panel's shade is the
 * world violet (OKLCh C 0.074, h 289 at L* 41 on the TRADE CALL panel at 1440) and the glow a warm
 * cream (C 0.007, h ~95): nearly complementary, so a straight mix — linear light or OKLab alike —
 * crosses a neutral grey (C 0.022 at L* 64 measured on the panel at V 7.20). Squaring the chroma's
 * weight keeps 3/4 of the violet at the walk's middle and hands over to the cream in its bright
 * last quarter. Ends exact: back 0 and 1 never take the branch.
 */
export const GLOW_HUE_POW = 2.0;

/**
 * Cast shadows are CUT-PAPER HARD (ERRATA 2026-12-03 21:24 (a)): the PCF result s becomes
 * `smoothstep(SHADOW_HARD_LO, SHADOW_HARD_HI, s)` before anything else reads it. The PCF is
 * SHADOW_PCF_TAPS taps of a hardware 2×2 compare, so s ramps over about two texels; the
 * smoothstep keeps the middle 30 % of that ramp, under one texel, which is the cut edge of the
 * style tile — and it is the ONLY place a shadow may be partial. The fringe outside it is
 * binary ink dots (STIPPLE_FRINGE_CSS), never a grey multiply.
 */
export const SHADOW_HARD_LO = 0.35;
export const SHADOW_HARD_HI = 0.65;

/**
 * Shadow: the PCF's taps (ERRATA 2026-12-04 18:10 item 2) — a FIXED 3 × 3 at one-texel spacing,
 * weights [1, 2, 1] ⊗ [1, 2, 1] / 16, each tap a hardware 2 × 2 compare, in place of r187's five
 * Vogel taps turned per pixel by interleaved gradient noise. The noise is right for a soft
 * shadow and wrong for a hardened one: SHADOW_HARD_LO/HI snap its per-pixel dither to ink or
 * paper, which drew the sprayed, lumpy edges at M1/M5 and on the crane. A deterministic tent
 * makes s a smooth function of position, so the hardened 0.5 contour is a smooth curve through
 * the texel staircase. A 4 cm desk leg on the Mobile tier's 1024 map (2.56 cm texel at M1) covers
 * 63 % of the kernel at its centre line (s ≈ 0.37), so its shadow survives the hardening; the
 * cost is 9 fetches per lookup instead of 5.
 *
 * A WIDER KERNEL DOES NOT STRAIGHTEN M1 (mat5 polish r2). The 2048 map's notches on the trestle
 * shadows at M1 are the texel staircase of a diagonal edge, several texels long per step; a tent
 * wide enough to average a step out also rounds the corners and erodes the chair legs' 2 cm
 * shadows below the hardening. Measured as ink-mask XOR against the 8192 control (see
 * TIER_SHADOW_RES): this 3 × 3 tent 4.8 %, a 5 × 5 tent [1, 2, 3, 2, 1]² / 81 5.7 % (rounder
 * blobs, thin bars fading). Only texel density moves it (4096: 2.2 %).
 */
export const SHADOW_PCF_TAPS = 9;

/**
 * Stipple: the fringe's CAP in metres (ERRATA 21:24 (c), "capped at 1.0 m in world"). It was
 * DESIGN §1.7's whole band — "Inside the 1.0 m band at a cast shadow's edge" — and a metre of
 * band is 205 CSS px of K1's ground at 11 m (27 px after its 7.7:1 squeeze): mat2 measured the
 * grey tail it drew at 31 CSS px there. The band is now STIPPLE_FRINGE_CSS on screen and this
 * is only its ceiling, which binds past ≈ 386 m of reference depth.
 */
export const STIPPLE_BAND_M = 1.0;

/**
 * Stipple: the fringe's width, in CSS px, DEPTH-SCALED (ERRATA 21:24 (c), "about 8 CSS px
 * wide, depth-scaled"): the ring and the edge taps reach
 *
 *     r = min(STIPPLE_BAND_M, STIPPLE_FRINGE_CSS × depth' / GRAIN_F_REF_CSS)   metres
 *
 * along the receiver, depth' being the grain's lens-aware depth (vGrainDepth), so r is 8 CSS px
 * of a surface that faces the lens at this depth on this lens and artboard. A receiver seen
 * edge-on foreshortens it like any other length on it: on K1's ground (7.7:1) an edge that runs
 * across the view keeps about one CSS px of fringe, one that runs into depth keeps all eight.
 */
export const STIPPLE_FRINGE_CSS = 8;

/**
 * Stipple: the spray's 0.5 % quantile, measured off `worleyData()` (0.349) and pinned to it by
 * grain.test.ts. The fringe weight w (1 on the shadow's boundary, 0 at r) is mapped into the
 * spray's own range, `mix(STIPPLE_SPRAY_LO, 1, w)`, before the binary test `spray < weight`
 * (ERRATA 21:24 (b)), so ink coverage runs from all of it at the boundary to none at r. On the
 * raw weight the tile's lowest 0.5 % is 0.349, so no dot could appear past 0.65 r and the
 * "8 px" fringe would draw 5.
 */
export const STIPPLE_SPRAY_LO = 0.349;

/**
 * Stipple: how fast the dots thin out away from the cut — the fringe weight is raised to this
 * power before it is mapped into the spray's range (ERRATA 2026-12-04 01:18 (a), mat4).
 *
 * WHY. With a LINEAR weight the fringe carries about half ink half way out: at K6 and on the
 * crane, where the ground faces the lens and the fringe is its full 8 CSS px, mat2's fringe.mjs
 * profile read a mean L* of 52–55 over the first 3 CSS px past the edge against the ground's 74
 * and the ink's 30 — no cut edge at all, a soft band as wide as the candle shadow it borders.
 * That is the "violet paint smear" of the road art pass: the accept's tail (≤ 8 CSS px) passed
 * at 5.5–6.5 while the picture failed. Cubed, the coverage stays near full in the first pixel
 * (so the cut reads as a torn, inked lip) and is down to a few stray dots from the middle of the
 * fringe out; the fringe's reach, STIPPLE_FRINGE_CSS, is unchanged, so 21:24 (c) still holds.
 * 1 restores the linear spray.
 */
export const STIPPLE_FALLOFF = 3;

/**
 * Stipple: the GRAZING FADE of the spray, as the squeeze 1 / |N·V| over which it fades toward
 * 1 — toward no dots, the plain cut edge (ERRATA 21:24 (d), licensed). Object-space dots on a
 * receiver seen at 10:1 and more are 1.75 CSS px wide and a sixth of a pixel tall: they can only
 * draw as streaks, and a cut edge is the honest answer there.
 */
export const STIPPLE_GRAZE_START = 10;
export const STIPPLE_GRAZE_END = 24;

/**
 * Stipple: the OVERHEAD FADE (ERRATA 2026-12-04 18:10, "the crane and aerial shadows read as
 * flat ink-paper shade with a clean edge, no sprayed lines"), in degrees of CAMERA pitch below
 * the horizon. The ink-dot fringe is an eye-level device: under a raking eye the dots stand for
 * the torn lip of a cut shadow. Seen from above, a shadow is a cut-paper shape lying on paper,
 * and the same dots — a full 8 CSS px around a 40 px Auditor on the crane, around the printer at
 * K6 — read as spray paint. The fringe weight is scaled by 1 − smoothstep(START, END) of the
 * camera's pitch, so the dots thin out (still binary, never a grey multiply) and are gone past
 * END; there the block is skipped and the hardened PCF edge is the whole edge.
 *
 * Measured (camera pitch on /?shot=1 at 1440 × 900): every stop from 0 to 11300 reads +5.3° …
 * −11.5° (K4 −7.8°), K7 −18.7° (kept, 3.3° of margin), the crane −43.6° at 12060 (gone), K6 /
 * the aerial −85.9° (gone). The fade runs over the crane's rise, about scroll 11650–11950, where
 * the camera is moving. Speck count (ink pixels with < 12 of 24 ink neighbours) on the aerial's
 * printer shadow 486 → 9, on the crane's Auditor shadow 72 → 30 (thin limbs).
 */
export const STIPPLE_OVERHEAD_START = 22;
export const STIPPLE_OVERHEAD_END = 36;

/**
 * Stipple: the FACING FADE (ERRATA 2026-12-05 10:40, "K5 printer finish": "the printer body's
 * terminator does not stair-step" at dpr 2), as |N·V| of a STANDING receiver. It is the overhead
 * fade's reason applied to the face itself: a shadow on a face the lens sees square-on is a
 * cut-paper shape lying on paper, exactly as the ground is from the crane, and the dots read as
 * noise. The DOTS' weight is scaled by 1 − smoothstep(START, END, |N·V|) (still binary, thinning
 * out, gone past END), and in their place the cut keeps the inked lip they gave it, drawn as the
 * hardened shadow DILATED by LIP × the ring's radius (THE LIP, in the shader): a straight cut
 * stays straight and keeps its ramp. Level receivers (|N.y| over STIPPLE_FACE_LEVEL_LO … HI) are
 * left to the overhead fade, so the ground is unchanged in every frame.
 *
 * WHAT ART7 SAW. The "front terminator" at K5 (1440 × 900, V 11.8) is no N·L terminator: the front
 * face is flat (one N·L across it); the violet strip is the TAPE's cast shadow (it goes with
 * castShadow off on tape.mesh and stays with it off on the body), and the stippled edge is this
 * fringe. Its lip was per-pixel noise, not dots: the ring is turned by spray × 2π, and the ring's
 * eight taps repeat every 45°, so one Worley cell turns it through about four periods and every
 * device pixel re-draws which taps fall in shadow. A slower turn (π/4, π/8) gives the lip back its
 * cell-scale shape but shows the spray tile's period (~30 device px) as evenly spaced teeth along a
 * straight edge (scr/out/mat8, t/edge.mjs): the same stair-step, regular.
 *
 * Measured at 1440 × 900, dpr 2, V 11.8, on the K5 edge (device px x 2260–2340, rows 300–640
 * and 900–1040): row-to-row step of the ink edge 1.65 → 0.33 px, detached specks 33.0 → 0.2 per
 * 100 rows, fringe width p95 7 → 2 px (stipple-off control: 0.24, 0.2, 2). Over the 20 desktop
 * stops and 4 mobile stops at dpr 2 only four frames move: K5 10620 (0.082 % of pixels), K3 7740
 * (0.022 %: the board bracket's shadow foot and the side strip's cut), K2 5760 (15 px, the stamp
 * neck), K3 6660 (35 px, the far trestle); every other stop is 0.000 %, mobile included (the
 * Mobile tier has no stipple).
 */
export const STIPPLE_FACE_START = 0.88;
export const STIPPLE_FACE_END = 0.94;
export const STIPPLE_FACE_LEVEL_LO = 0.8;
export const STIPPLE_FACE_LEVEL_HI = 0.95;
export const STIPPLE_FACE_LIP = 0.15;

/**
 * Shadow: the DEPTH BIAS, in shadow-map TEXELS along the light (ERRATA 21:24 (e)), replacing
 * DESIGN §1.6's −0.0004 for every lookup this material makes. A bias in depth-range units is
 * a length that grows with the shadow camera's near–far span: the lab's 0.5–220 m made it
 * 8.78 cm along the ray against a 0.80 cm texel, and that is the light seam mat2 measured where
 * the bench cube meets its own shadow (4 device px; only bias 0 closed it). One texel along the
 * light is the scale at which depth-map quantisation and the bilinear compare actually err, so
 * the seam it can open is a texel, not a tenth of a metre. Self-shadow acne is the slope
 * offset's job (SHADOW_SLOPE_TEXELS), not this one's.
 */
export const SHADOW_BIAS_TEXELS = 1.0;

/**
 * Stipple: the edge measure's gain.
 *
 * DERIVATION. `edge` is built from four extra shadow taps at the fringe radius r
 * (STIPPLE_FRINGE_CSS, capped at STIPPLE_BAND_M) in the receiver's tangent plane, and is the
 * mean absolute disagreement between those taps and the fragment's own shadow value. A
 * fragment sitting ON a straight shadow edge has two of four taps on the far side, so the raw
 * measure is 0.5; one just inside r has one of four, so 0.25; one further than r from any edge
 * has none, so 0. A gain of 2.0 maps "on the edge" to 1.0 and saturates nothing else. Since
 * ERRATA 21:24 it is only the early-out gate: how much ink a fringe pixel takes is the ring's
 * distance estimate (w, in the shader), not this.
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
 * WHAT IT DOES NOT CHANGE: the fringe's WIDTH, which is STIPPLE_FRINGE_CSS's. Under §1.7's old
 * multiply the lit side was lifted over the whole 1.0 m band whatever the spray's scale (K1's
 * tail 31 CSS px, K0's 6.5); with ERRATA 21:24's cut edge and binary dots, fringe.mjs reads
 * K1's tail at 0.5 CSS px (x 300, rows 1000–1250, 1440 d2; mat2's 18 on the same column) and
 * K0's at 0.5 (x 2100; 6.5 before).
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
 * WHAT IT DOES NOT FIX: THE LAB CUBE'S BACK-FACE SEAM — that was §1.6's depth bias, and
 * SHADOW_BIAS_TEXELS closes it. The cube stood on 4 device px of lit ground at its back face
 * (x 1600, 1440 d2, rows 1487–1490: face L* 22, seam 63 / 65 / 61 / 66, shadow 29), and no
 * slope (0, 1.5, 12) or normalBias moved it; §1.6's −0.0004 over the lab's 0.5–220 m depth range
 * is 8.78 cm along the light against a 0.80 cm texel. With one texel of bias the same rows read
 * 30 / 31 / 32 / 31, and seam.mjs over x 1150–2100 reads median 0, max 1 device px (median 4,
 * max 6 before); kitb K3's leg and board post read max 0 and 1 (7 and 5 before). Under the
 * texel bias, forcing slope 0 on every draw leaves K0's tape at 0.00 % of pixels > 2 L* darker
 * than the no-shadow control (acnev tapeA / tapeB; tapeB read 2.84 % on the pre-21:24 build),
 * so this offset is no longer what keeps the tape clean. It stays as shipped: not ruled.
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
 * SHADE FIBRE (ERRATA 2026-12-04 18:10, "04:41 fibre half"): on world props in shade the paper's
 * fine structure — band-pass 3–12 device px at dpr 2 — reads 60–140 % of the DOM card's paper at
 * the same scale and tone, while lit faces keep §1.7's ±20 % and printerFace (a SHADE patch, see
 * GRAIN_AMP's note) keeps 0.8–1.2 — and ERRATA 2026-12-03 20:34 still holds every blob to
 * 1–1.5 CSS px. THE THREE DO NOT MEET (mat5 polish, sent for a ruling); the history below is
 * mat5's, and THE RULING at the end of this note (22:20, option (b)) is what ships.
 *
 * THE METRIC. mat5v's annulus (an ideal 2D band-pass, periods 3–12 device px, 64 px Hann tiles,
 * median of the clean tiles; validated on synthetic sinusoids) on 1440 × 900 dpr 2. The DOM
 * reference is §5.7's grain under #r-grain on /leaderboard at the props' tones: 0.353 at L* 23.4,
 * 0.359 at 29.2, 0.345 at 30.4. (The first mat5 pass read a difference of Gaussians that passed
 * 82 % of a 2 px period and 43 % of a 10 px one; its 1.5-octave COARSER shade grain only moved
 * energy to where that filter was blind, and drew 2.8 CSS px blobs, against 20:34.)
 *
 * WHY THEY DO NOT MEET. printerFace is the TOTAL σ_L* of the same kind of surface the band
 * measures. A 1–1.5 CSS px blob puts 75–80 % of its σ inside periods of 1.5–6 CSS px (lab
 * printerFace: band 0.788 of total 0.983 at the old grain), so a band ≤ 140 % of 0.353 = 0.494
 * caps printerFace near 0.62, and printerFace ≥ 0.8 floors the band near 160 %. The DOM paper
 * itself carries only 0.35 of its 0.53 in-tile σ in the band: the rest is its 12–48 CSS px
 * cloud, which 20:34 calls mottling on a world surface.
 *
 * THE LEVERS (each measured, 1440 × 900 dpr 2, band as % of the DOM at that tone; printerFace at
 * 1440 d2 / 1920 d1.42 / 1440 d1 / 1920 d1; blob = the K0 printer face's ACF half-width in
 * device px at dpr 2, i.e. CSS px of blob — 20:34 allows 1–1.5):
 *   old grain (shift 0, gain 1)          K0 210, 2a 214, 3a board 241, 3a post 248 · PF 0.983 · blob 1.67
 *   mat5 pass 1 (+1.5 coarser, 1.1)      K0 152, 2a 148, 3a board 169, 3a post 204 · PF 0.928 · blob 2.76
 *   +0.5 coarser at 0.75                 K0 158, 2a 151, 3a board 179, 3a post 178 · PF 0.723 · blob 1.76
 *   −0.25 finer at 0.85                  K0 173, 2a 180, 3a board 196, 3a post 203 · PF 0.854 / 0.866 / 0.802 / 0.852 · blob 1.46
 *   −0.5 finer at 0.82, every DPR        K0 156, 2a 160, 3a board 176, 3a post 184 · PF 0.829 / 0.825 / 0.736 / 0.806 · blob 1.15
 *   SHIPPED: −0.5 finer from DPR 1.6 (none at ≤ 1.2), at 0.84
 *                                        K0 159, 2a 163, 3a board 180, 3a post 188 · PF 0.848 / 0.855 / 0.841 / 0.848 · blob 1.15
 *   (σ_band 0.562 / 0.576 / 0.647 / 0.675 against the DOM's 0.353 / 0.353 / 0.359 / 0.359; the
 *   3a post on 32 px tiles beside its score line, the DOM on the same; the lab's printerFace
 *   rect reads 0.638 of a 0.684 total.)
 * A finer blob sends σ past the band's 3 px end, which is the one direction that lowers the
 * band at a fixed printerFace, and 20:34's 1 CSS px floor stops it at −0.5. On a DPR 1 display a
 * 1.16 CSS px blob is 1.16 device px, under the pixel's own footprint, where the footprint model
 * (GRAIN_RHO) over-promises and printerFace fell to 0.736; there the shift is not taken
 * (SHADE_GRAIN_DPR_LO/HI), the blob stays the old grain's and the gain alone applies.
 *
 * WHY THE GROUND AND GRAZING FACES ARE DIFFERENT. On a grazing face the sheet grain draws
 * streaks, and the ground's cast shadows are the crane's and the aerial's "flat ink-paper
 * shade". There the shift is not taken and the grain is kept at SHADE_GRAIN_GAIN_FLAT.
 *
 * Lit faces keep shadeK 0 and are bit for bit the old grain: tapeFace 3.499 and callerFigure
 * 7.606 at 1440 d2 in every row above.
 *
 * THE RULING (ERRATA 2026-12-04 22:20, "Fibre in shade", option (b); mat6). printerFace's floor
 * drops to 0.6; on the four shade patches (K0 printer, 2a, 3a board, 3a post) the band reads
 * ≤ 140 % of the DOM paper at the same tone by BOTH of mat5's metrics (A: the annulus above; B:
 * mat5v r2's difference of Gaussians with half-power at 3 / 12 px); 20:34's blob and cloud
 * limits stand. Two changes, the octave shift and the DPR gate untouched:
 *
 *   1. SHADE_GRAIN_GAIN 0.84 → 0.62, the gain mat5 named for option (b).
 *   2. THE DOM's TONE LAW (SHADE_GRAIN_TONE_L). The world grain is multiplicative, so its σ_L* in
 *      shade grows as L* + 16 (Y times the slope of L* in Y is (L* + 16) / 3); §5.7's DOM grain
 *      is a signed alpha layer whose σ is flat in tone (A 0.349 at L* 23.4, 0.364 at 29.1, 0.342
 *      at 30.4, 0.342 at 47.2). That is why, at one gain, the 3a board and post (L* 29) read 1.15–1.18× the K0
 *      printer (L* 22.2) against the DOM — exactly (29 + 16) / (22.2 + 16). A facing shade face
 *      lighter than SHADE_GRAIN_TONE_L now scales its gain by (L_ref + 16) / (L* + 16), L* being
 *      its own colour before the grain, so its fibre is flat in tone the way the page's is. It
 *      only ever LOWERS the gain (min 1): a darker face keeps the multiplicative fibre, which is
 *      already finer than the DOM's there, so no near-black surface gains mottle.
 *      L_ref 22 is the K0 printer face (the first frame judges see, measured L* 22.2): the four
 *      ruled faces and the lab's printerFace move together through the gain, and only the
 *      lighter shade (3a, the desk, cards, the tape on its facing faces) loses its tone excess.
 *
 * MEASURED (mat6, /?shot=1 1440 × 900 dpr 2 on base c293fb9's camera; DOM on /leaderboard under
 * #r-grain, A 0.349 / 0.364 and B 0.261 / 0.263 at L* 23.4 / 29.1, A 0.354 / B 0.263 at 29.1 on
 * the post's 32 px tiles; 0.000 with #r-grain hidden), A then B as % of the DOM at the tone:
 *   shipped 18:10 point (0.84, no tone law)   K0 161 / 157 · 2a 166 / 164 · 3a board 177 / 183 · 3a post 188 / 185
 *   tone law alone (0.84, L_ref 22.2)         K0 161 / 157 · 2a 166 / 164 · 3a board 152 / 157 · 3a post 161 / 159
 *   SHIPPED (0.62, L_ref 22)                  K0 119 / 116 · 2a 123 / 121 · 3a board 114 / 117 · 3a post 120 / 119
 *   printerFace (1440 d2 / 1920 d1.42 / 1440 d1 / 1920 d1) 0.848 / 0.855 / 0.841 / 0.848 → 0.627 / 0.632 / 0.620 / 0.625;
 *   tapeFace 3.499 / 3.492 / 3.197 / 3.167 and callerFigure 7.606 / 7.49 / 7.421 / 7.507 unchanged.
 *   Blob (ACF half-width, device px at dpr 2): K0 printer 1.15 → 1.13, 3a board 1.16 → 1.12.
 *   The printer face over V 0–3.6 (every L* 19–25.5 tile at scroll 0 … 3240) reads A 0.413–0.475,
 *   118–136 % (B 135 % at its worst, 1710): the gain is the most the hero printer allows under 140 %
 *   with printerFace still ≥ 0.62 at every artboard.
 * Rects: K0 printer [1030,1100,1170,1460] @0; 2a = the printer's shaded front panel
 * [952,770,1110,1080] @5000 (under cam5's 2a the printer's side is lit); 3a board
 * [1240,380,1780,560] @6660; 3a post = its front face between outline and score line, de-skewed
 * (x 654.2 − 0.0185·(y − 730), 32 px wide, y 730–1330) @6660. B on the post is the same DoG with
 * reflect padding inside the strip: dog.mjs on a 32 px face reads its outline and score line
 * (1.49 with the grain, and a raw rect reads 0.14–0.16 with every uGrainK forced to 0, where
 * the strip reads 0.000).
 */
export const SHADE_GRAIN_OCTAVES = -0.5;
export const SHADE_GRAIN_GAIN = 0.62;
export const SHADE_GRAIN_GAIN_FLAT = 0.3;
export const SHADE_GRAIN_DPR_LO = 1.2;
export const SHADE_GRAIN_DPR_HI = 1.6;
/** The DOM's tone law's reference L* (see THE RULING above): shade faces lighter than this lose their tone excess. */
export const SHADE_GRAIN_TONE_L = 22;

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
 * 6 → 14 (mat2 polish), KEPT at the 1b-d integration: ERRATA 2026-12-03 21:25 is HELD for a
 * re-ruling. mat3 shipped 5.8 → 6 ("the striation wins"); its verifier found that pair cuts a
 * hard grain horizon across every grazing surface (K1, K2, M0, the lab) and still leaves K2's
 * real near ground at −0.20, so the integrator restored 6 → 14. mat3's findings stand below.
 * History: 10 → 24 first, then 6 → 14 because K2's near ground kept the corduroy inside the
 * fade. The ruling
 * asked for one pair that clears K2's near ground and M0's road of periodic striation (oriented
 * ACF |r| ≤ 0.15 at lags 2–4) AND keeps K1's desk top at σ 3.2–4.8. No pair does, for two
 * measured reasons (1440 × 900 d2 unless named; ACF orient2.mjs, σ grainscope `measure`):
 *
 *   - THE DESK CANNOT REACH 3.2 AT ALL. With the fade off (40 → 60) the desk top (device rect
 *     [1160,1120,1380,1140], squeeze 7.95–8.25 — cam2 moved it) reads σ 2.20, and 1.26 at
 *     6 → 14. A fade only takes grain away.
 *   - THE ACF IS AMPLITUDE-FREE, so a fade cannot shrink the lobe, only blank a region. Grain at
 *     any amplitude on a surface squeezed 3:1 or more reads a 0° lobe of −0.17 to −0.36 at lags
 *     3–4: K2's rect [300,820,700,1020] (squeeze 9.4–23) −0.36 unfaded and −0.20 at 6 → 14
 *     (σ 0.20); M0's road (390 × 844 d2, the tape band at squeeze 6.03–7.92, [233,1333,547,1416])
 *     −0.26 unfaded; and the lab's own flat paper, accept (1)'s tapeFace (4.89–5.76), −0.28.
 *     Facing paper reads ≤ 0.16 at lags 2–4 in all twelve directions (K2's sheet,
 *     [1290,880,1550,1010]), so the lobe belongs to the squeeze, not to the fade.
 *
 * mat3's 5.8 → 6 won the metric the only way it can be won: both named regions drew NO grain,
 * σ 0.000 (their ACF is 0 / 0 — undefined, not "≤ 0.15"). That fade ends at 6, below M0's road
 * band (6.03), and starts at 5.8, above the tapeFace's 5.76, so accept (1)'s σY stays 3.4988
 * (4.8 → 6 took it to 2.27). With 0.27 of squeeze between those bounds the fade is a STEP:
 * grain runs at full σ out to 5.8 and stops by 6, and the line is visible — K2's ground goes
 * from σ 2.4 to 0 over device rows 1235 → 1205 (15 CSS px), M0's tape over CSS y 715 → 707.
 * That seam is why 21:25 is held: the lobe comes from the grain under squeeze, so the fix
 * belongs in the grain model (GRAIN_COMP_SQUEEZE_MAX or the tile), not in these two constants.
 *
 * WHY THE FADE AT ALL, AND WHY THE MODEL STOPS AT 6. Past a few cells of squeeze a pixel's footprint
 * spans whole TILE PERIODS along depth, and what survives that average is not random: it is the
 * tile's column means, the same in every tile, which draw as fine lines converging on the
 * vanishing point. The 1b build drew the K0 road as 15-px horizontal streaks (aniso 4 blurring
 * across); with aniso 16 and the footprint model giving variance back up to a 16:1 squeeze,
 * the rebuilt tile drew K2's road as radial corduroy instead — measured isotropic by its
 * autocorrelation (1.26 × 0.81 CSS px) but plain to the eye in the still. Real paper's tooth
 * is invisible edge-on, so the honest fix is to let it go: the model restores σ only up to a
 * 6:1 squeeze (the lab's tapeFace, the accept's flat paper, spans 4.89–5.76:1 and keeps all of
 * it), and the grain fades over 6:1 → 14:1.
 */
export const GRAIN_GRAZE_START = 6;
export const GRAIN_GRAZE_END = 14;
export const GRAIN_COMP_SQUEEZE_MAX = 6;

/**
 * Grain: the SHEET GRAIN — what a grazing surface draws where the world grain has faded
 * (ERRATA 2026-12-04 01:12, "the flat tape keeps its paper grain"; mat4), as a gain on the
 * world grain's own sigma. 0 = off (the 1b-d build: a grazing surface is flat colour).
 *
 * THE PROBLEM IT ANSWERS. GRAIN_GRAZE's note above ends "the fix belongs in the grain model":
 * a world-stuck ISOTROPIC tile cannot be isotropic on screen past a few cells of squeeze, so the
 * fade takes it away, and at K0 EVERYTHING flat is past it — the lens is 2.7 m up with the
 * frame's bottom edge 4.8° under the horizon, so the nearest ground pixel is already squeezed
 * 11.9:1. The whole road tape and the ground drew as flat cream and flat grey.
 *
 * WHAT IT IS: THE SAME TILE, STUCK TO THE SURFACE, STRETCHED ALONG THE LINE OF SIGHT. A pixel's
 * footprint on a surface seen at a squeeze S is 1 wide and S long, the long way lying along the
 * view ray's own trace on the surface. So the tile is read in the surface's plane (the
 * triplanar plane its normal picks), turned to that direction and made 2^k times longer along
 * it, k = log2 S: the lens squeezes it back and the blob is round on screen. Direction and
 * stretch are QUANTISED — stretch to whole octaves (two crossfaded by fract, like depth), the
 * direction to buckets GRAIN_SHEET_BUCKET / 2^k radians wide (two crossfaded), so the widest
 * mis-aim shears a blob by under half its own width — and every bucket is a fixed function of
 * the world point: its angle, its stretch and its offset are constants. Only the crossfade
 * WEIGHTS read the camera. The pattern therefore travels with the tape under any camera move
 * (§1.7's "world-space"), and what a move changes is which buckets a point is fading between:
 * a slow dissolve, never a slide. Eight taps (2 depth octaves x 2 stretches x 2 directions), each
 * HEX RE-TILED like the world grain (three fetches; see sheetTap for the lattice a plain repeat
 * drew at K4, K7 and K0), less the taps GRAIN_SHEET_SKIP leaves out.
 *
 * WHAT IT REPLACES. mat4's first build read the tile on the sphere of directions around the
 * lens. That is isotropic too, but it is anchored to the LENS: a camera translation slid every
 * grazing surface under its grain by its whole image motion (the verifier's K1 -> K2 pair: the
 * print moves 40 device px over 8 px of scroll and the grain stayed put). Unruled against §1.7,
 * so it is gone.
 *
 * It is mixed in by sqrt(1 - graze^2), the complement of the world grain's fade for two
 * independent fields, so sigma is the material's uGrainK at every tilt and a FACING surface
 * (squeeze under 6, graze exactly 1) does not read it at all: its pixels are the 1b-d build's,
 * bit for bit.
 *
 * 1.27 IS MEASURED, like GRAIN_AMP, against ERRATA 21:25's row for paper (sigma_L* 4 ± 20 %,
 * 3.2–4.8) on the two flat reads at 1440 d2: K0's lying tape, /?shot=1 device rect
 * [300,1690,1000,1740], and K1's desk top, world=road rect [650,1145,820,1185]. At 1 the
 * eight-way blend read 3.03 and 2.75 (the footprint model treats a stretched tap as a facing
 * one, and the mip chain takes a little more from a tile read off-axis); at 1.18, 3.46 and
 * 3.10 — the tape level with the lab tapeFace's 3.50, the desk top still under the row,
 * because it sits in the crossfade (squeeze 6–14) where the world grain has already lost
 * sigma to the squeeze before its fade is done. 1.27 brought that dip inside the row: 3.67 and
 * 3.29, with K0's heroHole census at 21.1 / 15.9 / 63.1.
 *
 * 1.45 SINCE THE HEX RE-TILING (mat4 polish 3). Blending three hex taps per bucket costs the
 * stretched taps more sigma off-axis than on: at 1.27 the lying tape held 3.67 but the desk top
 * fell to 3.12 on the rect above, and to 2 of its 7 clean 80 x 24 cells inside the row (median
 * 3.08; world=road scroll 3240, cells in [600,1120,1500,1240] with no ink and L* range < 34).
 * Measured at 1.40: desk 3.38, cells 7 of 7 at 3.28–3.53, tape 3.97. At 1.45: desk cells 7 of 7
 * at 3.37–3.63 (median 3.39), tape 4.09, K4's ground 3.90 with its row-mean sd 0.23 and no long
 * lag over 0.017, census on /?shot=1 21.05 / 15.71 / 63.23 at 1440 and 20.76 / 15.89 / 63.36 at
 * 1920. A facing surface (the lab's tapeFace, M0's near road) does not read it, so those hold.
 */
export const GRAIN_SHEET = 1.45;

/**
 * Sheet grain: the direction bucket's width at stretch 1, in radians — a bucket at stretch 2^k
 * is this / 2^k wide. A tile mis-aimed by d at squeeze S is sheared by S·sin d blobs; with two
 * buckets crossfaded the worst case is half a bucket, so 1.0 keeps every blob's shear under
 * 0.5 of its width. Smaller is rounder and dissolves faster under a camera move.
 */
export const GRAIN_SHEET_BUCKET = 1.0;

/**
 * Sheet grain: a tap whose weight in the eight-way blend is under this is not read. The blend is
 * 2 depth octaves x 2 stretches x 2 direction buckets and each tap is hex re-tiled (three
 * fetches), so the full blend is 24 fetches on every grazing pixel; the weights are products of
 * three crossfades, and about a third of the taps sit under 0.03 at any one pixel. A tap that
 * drops out takes at most 3 % of one sigma with it (0.1 L* on paper), inside the grain itself.
 */
export const GRAIN_SHEET_SKIP = 0.03;

/**
 * Sheet grain: the FAR FADE, as the squeeze over which it fades to none. Paper tooth belongs to
 * paper you could touch: on the ground toward the horizon it read as television static (mat4's
 * verifier, M4 / M0 / K4 / K7), a band of speckle exactly where the dome and the far ground are
 * meant to melt. K0's nearest tape is at 11.9:1 and keeps all of it; the horizon band keeps none.
 */
export const GRAIN_FAR_START = 20;
export const GRAIN_FAR_END = 56;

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
 * Per-instance dither (INSTANCE_INK): the DPR at or under which the Bayer cell is 2 x 2 device
 * px. kitB3 measured it on the candle ghosts and patches the uniform-dither line to the same
 * rule from its own file (candles.ts, DITHER_COARSE_DPR 1.25); the per-instance path carries
 * the rule itself so the one-draw candles need no onBeforeCompile.
 */
export const INSTANCE_DITHER_COARSE_DPR = 1.25;

/**
 * CUT EDGES (ERRATA 2026-12-04 04:41, "world props get the cards' ... cut edges"): where a sheet
 * of the world is cut, its own lit paper shows. cutEdges.ts finds the cut edges on every
 * geometry an InkPaper material draws and hands the fragment its distance to them (`cutEdge`);
 * here a face the law has put in SHADE takes CUT_LIFT of the way back to its lit paper inside a
 * hairline along each cut edge, and a slab's thin side takes it all over. A LIT face is already
 * paper and does not change, so every §1.8 lit swatch is untouched; the shade law's five lines
 * are not edited — the hairline is mixed in after them, like the glow.
 *
 * WIDTH: CUT_EDGE_CSS of a CSS px past the prop outline's half width (WIDTH.prop 1.1 device px
 * in EdgeLines.ts, so 0.55 of it lies on the face): the same 1 CSS px the DOM cards' cut edges
 * draw (paper.css, `--r-hair`), in device px so it holds at every DPR and distance, and never
 * more than CUT_CAP of a small face's short extent, so a candle seen from the crane stays a
 * candle and does not turn into its own rim.
 */
export const CUT_EDGE_CSS = 1.0;
export const CUT_LINE_HALF_PX = 0.55;
export const CUT_LIFT = 0.6;
export const CUT_CAP = 0.2;
/**
 * ...and none at all on a face under CUT_FACE_LO hairline widths across on screen, fading in to
 * CUT_FACE_HI: at a few px wide the hairlines are most of the face, and a shaded trestle leg at
 * M1 read as a pale one (viewed, mat4 polish 4: still pale-rimmed at 4 -> 8, a stick at 6 -> 12).
 */
export const CUT_FACE_LO = 6;
export const CUT_FACE_HI = 12;
/**
 * ...and a LONG NARROW face needs far more (ERRATA 2026-12-04 18:10, mat4 small items (6)): a
 * trestle leg at K1 (world=road 3240, 1440 dpr 2) is two faces 18 and 28 device px across, 7 and 11
 * hairline widths, so 6 -> 12 rimmed both sides of both faces and the leg read outline, rim, shade,
 * rim, crease, rim, shade, rim, outline. On a face whose on-screen length is CUT_NARROW_LO -> HI
 * times its width the size window moves to CUT_FACE_NARROW_LO -> HI: 14 -> 22 hairlines, 36 -> 56
 * device px at dpr 2, so a leg or a stretcher reads outline, shade, crease, shade, outline, while a
 * gate post at 2a (70 device px across) keeps its die-cut rim. The on-screen aspect is read off the
 * face's own two pairs of cut planes (cutEdges.ts puts an opposite pair in slots x, y first and the
 * second pair in z, w: a pair's distances sum to its separation, and each slot's gradient is its
 * scale on screen).
 */
export const CUT_FACE_NARROW_LO = 14;
export const CUT_FACE_NARROW_HI = 22;
export const CUT_NARROW_LO = 3;
export const CUT_NARROW_HI = 5;
/**
 * ...and only on a THIN MEMBER (mat5 polish, the verifier's over-reach finding): the face's
 * narrow pair is at most CUT_NARROW_M apart in the WORLD, fading out by CUT_NARROW_M_HI — the
 * 0.06 m of mat4's thin-side rule (CUT_THIN_M, ERRATA 2026-12-04 18:10). On screen alone the
 * window could not tell a K1 desk leg (0.04 m square, faces 7 and 11 hairlines) from the 3a
 * gate's 0.70 m legs seen from afar (front 15.7, side 9.4 hairlines at 1440 dpr 2): 14 -> 22 by
 * aspect alone took the gate's rims from 67.8 / 68.2 L* to 28.4 / 29.8. The desk's legs and
 * stretchers are 0.04; the next widest long member, the board's posts, is 0.30.
 */
export const CUT_NARROW_M = 0.06;
export const CUT_NARROW_M_HI = 0.09;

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

// PER-INSTANCE INK (ERRATA 2026-12-04 04:37). three declares attribute vec3 instanceColor
// in the prefix when the InstancedMesh has one; instanceInk is ours (INSTANCE_INK).
// IN THE FRAGMENT STAGE THE DEFINE IS USE_COLOR: three writes USE_INSTANCING_COLOR into the
// vertex prefix only, and USE_COLOR into the fragment prefix for vertexColors OR an instance
// colour. Both stages therefore key on "any colour attribute", and a geometry colour
// (material.vertexColors, attribute vec3 color) multiplies in the same way.
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
  varying vec3 vInstLit;
#endif
#ifdef INSTANCE_INK
  attribute vec4 instanceInk;
  varying vec4 vInstInk;
#endif
// CUT EDGES (CUT_LIFT, cutEdges.ts): normalised distances to up to four cut planes of this
// vertex's face. A geometry the material has not annotated reads the material's default,
// CUT_FAR in every slot (defaultAttributeValues), i.e. no cut edge anywhere.
attribute vec4 cutEdge;
varying vec4 vCut;

void main() {
  vCut = cutEdge;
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

  #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
    vInstLit = vec3(1.0);
    #ifdef USE_COLOR
      vInstLit *= color.rgb;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vInstLit *= instanceColor;
    #endif
  #endif
  #ifdef INSTANCE_INK
    vInstInk = instanceInk;
  #endif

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

#ifdef GROUND
  // The ground variant (GroundMaterial.ts): DESIGN §1.3's dot grid and the fade to groundFar.
  uniform vec3  uGridTint;       // linear
  uniform float uGridPitch;      // metres
  uniform float uGridR;          // metres
  uniform vec3  uGroundFar;      // linear
  uniform vec2  uGroundFade;     // start, end: metres ALONG THE GROUND from the point under the lens
  uniform vec2  uGroundClip;     // start, end: metres of eye distance, the far-plane guard
#endif

varying vec3 vNView;
varying vec3 vNWorld;
varying vec3 vWorld;
varying float vViewDepth;
varying vec3 vObject;    // stipple: DESIGN §1.7's object-space Worley
varying vec3 vNObject;
varying float vGrainDepth;

#ifdef USE_COLOR
  varying vec3 vInstLit;   // linear; multiplies uLit per instance (USE_COLOR: see the vertex stage)
#endif
#ifdef INSTANCE_INK
  varying vec4 vInstInk;   // rgb: explicit shade (linear), a: dither level (1 opaque)
#endif
varying vec4 vCut;         // cut edges: normalised distances to four cut planes (cutEdges.ts)
uniform float uCutEdge;    // shared (cutFrame): 1 draws the cut edges, 0 is the build before them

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
// grain (σ 0 with uGrainK 0 on the same frame). It is weaker, not gone. (mat3 measured the same
// 0° lobe, −0.17 to −0.28 at lags 3–4, in every squeezed surface that still has grain, the
// lab's flat tapeFace included; see GRAIN_GRAZE_START/END for why 21:25 is held.)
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
float grainOctaveD(vec3 q, vec3 qx, vec3 qy, vec3 w, uint salt) {
  float g = 0.0;
  if (w.x > 0.002) g += grainPlane(q.zy, qx.zy, qy.zy, salt) * w.x;
  if (w.y > 0.002) g += grainPlane(q.xz, qx.xz, qy.xz, salt + 1u) * w.y;
  if (w.z > 0.002) g += grainPlane(q.xy, qx.xy, qy.xy, salt + 2u) * w.z;
  return g;
}
float grainOctave(vec3 p, vec3 w, float tile, uint salt) {
  vec3 q = p / tile;
  return grainOctaveD(q, dFdx(q), dFdy(q), w, salt);
}

// ---------------------------------------------------------------------------
// THE SHEET GRAIN'S TAPS (GRAIN_SHEET). p is the fragment's position in its triplanar plane and
// px / py its screen derivatives, taken by the caller in uniform control flow. One tap reads the
// tile turned to the axis ang and made 1 / invStretch times longer along it; a level blends the
// two direction buckets nearest th, sigma-preserving. Everything but the weight w is a constant
// of the world point, so the pattern is stuck to the surface.
// ---------------------------------------------------------------------------
//
// A TAP IS HEX RE-TILED IN ITS OWN STRETCHED COORDINATES (grainPlane, as the world grain is). A
// plain repeat was tried first, on the argument that a stretched tile repeats every 37 CSS px on
// screen and not every 37 / S. It does — and one bare period on screen is a lattice: each tile row
// lies along one screen row wherever the lens looks down the bucket's axis, so K4, K7 and K0 drew
// a weave with horizontal hairlines (mat4's verifier: autocorrelation 0.12–0.20 at the tile's lag,
// row means +/-1.7 L* across 800 px). The patches hash the integer vertex of q, and q is a
// constant of the world point per bucket, so the re-tiled tap is still stuck to the surface.
// ---------------------------------------------------------------------------
float sheetTap(vec2 p, vec2 px, vec2 py, float ang, float invTile, float invStretch, uint salt) {
  vec2 along = vec2(cos(ang), sin(ang));
  vec2 across = vec2(-along.y, along.x);
  vec2 q  = vec2(dot(p, across),  dot(p, along)  * invStretch) * invTile;
  vec2 qx = vec2(dot(px, across), dot(px, along) * invStretch) * invTile;
  vec2 qy = vec2(dot(py, across), dot(py, along) * invStretch) * invTile;
  return grainPlane(q, qx, qy, salt);
}

float sheetLevel(vec2 p, vec2 px, vec2 py, float th, float k, float invTile, float salt, float wt) {
  float n = ceil(PI * exp2(k) / ${GRAIN_SHEET_BUCKET.toFixed(4)});
  float x = th * n / PI - 0.5;
  float j0 = floor(x);
  float w = x - j0;
  float ja = mod(j0 + n, n);                 // th is an AXIS in [0, pi): bucket -1 is bucket n - 1
  float jb = mod(j0 + 1.0, n);
  // One salt per (depth level, stretch level, bucket): 4096 buckets is a stretch of 2^10, past
  // the far fade. The 2^12 bias keeps the level index positive before the unsigned arithmetic.
  uint base = uint(int(salt) + 4096) * 4096u;
  // A tap that would reach the blend at under GRAIN_SHEET_SKIP of it is not read (wt is this
  // level's own weight in the four-level blend): three fetches saved, a third of the time.
  float a = 0.0;
  float b = 0.0;
  if (wt * (1.0 - w) >= ${GRAIN_SHEET_SKIP.toFixed(4)}) a = sheetTap(p, px, py, (ja + 0.5) * PI / n, invTile, exp2(-k), base + uint(ja));
  if (wt * w >= ${GRAIN_SHEET_SKIP.toFixed(4)})         b = sheetTap(p, px, py, (jb + 0.5) * PI / n, invTile, exp2(-k), base + uint(jb));
  return ((1.0 - w) * a + w * b) * inversesqrt((1.0 - w) * (1.0 - w) + w * w);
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
//
// THE BIAS IS OURS, IN TEXELS (SHADOW_BIAS_TEXELS, ERRATA 21:24 (e)): gShadowBias is set once
// per fragment by shadowBiasDepth() and replaces the light's own shadow.bias in every lookup.
//
// AND THE RESULT IS HARD (SHADOW_HARD_LO/HI, ERRATA 21:24 (a)): every tap — the centre, the
// edge taps and the ring — is the smoothstepped PCF value, so the stipple measures distance to
// the same cut edge the frame draws. An off-map tap returns the fallback as given (the caller
// passes the centre's hardened value).
float gShadowBias = 0.0;

float shadowBiasDepth() {
  DirectionalLightShadow s = directionalLightShadows[0];
  mat4 m = directionalShadowMatrix[0];
  // One texel in metres along the shadow camera's x, and the matrix's depth row: metres to
  // [0, 1] depth, i.e. 1 / (far - near) for the orthographic sun camera.
  float texelM = 1.0 / (s.shadowMapSize.x * max(length(vec3(m[0][0], m[1][0], m[2][0])), 1e-6));
  float depthPerM = length(vec3(m[0][2], m[1][2], m[2][2]));
  return -${SHADOW_BIAS_TEXELS.toFixed(4)} * texelM * depthPerM;
}

// THE FILTER IS DETERMINISTIC (SHADOW_PCF_TAPS, ERRATA 2026-12-04 18:10 item 2). r187's
// getShadow() turns its five Vogel taps by interleaved gradient noise PER PIXEL, so the raw value
// along an edge carries a pixel-scale dither; the hardening below then snaps that dither to ink
// or paper and the cut edge comes out as a sprayed, lumpy line (M1/M5 on the Mobile tier's 1024
// map, the Auditor's shadow on the crane). Here the taps are a fixed 3 × 3 tent at one texel,
// each a hardware 2 × 2 compare: the raw value is a smooth function of position, so the 0.5
// contour the hardening keeps is a smooth curve through the texel staircase, not the staircase.
#if defined( SHADOWMAP_TYPE_PCF )
float shadowPcf(vec3 q, vec2 mapSize, float intensity) {
  vec2 tx = 1.0 / mapSize;
  float acc = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      float w = float((2 - abs(i)) * (2 - abs(j)));
      acc += w * texture(directionalShadowMap[0], vec3(q.xy + vec2(float(i), float(j)) * tx, q.z));
    }
  }
  return mix(1.0, acc * 0.0625, intensity);
}
#endif

float shadowAtWorld(vec3 wp, float fallback) {
  DirectionalLightShadow s = directionalLightShadows[0];
  vec4 c = directionalShadowMatrix[0] * vec4(wp, 1.0);
  vec3 q = c.xyz / c.w;
  bool inside = q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0 && q.z <= 1.0;
  if (!inside) return fallback;
#if defined( SHADOWMAP_TYPE_PCF )
#ifdef USE_REVERSED_DEPTH_BUFFER
  q.z -= gShadowBias;
#else
  q.z += gShadowBias;
#endif
  float raw = shadowPcf(q, s.shadowMapSize, s.shadowIntensity);
#else
  float raw = getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, gShadowBias, s.shadowRadius, c);
#endif
  return smoothstep(${SHADOW_HARD_LO.toFixed(4)}, ${SHADOW_HARD_HI.toFixed(4)}, raw);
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

// OKLab (Ottosson 2020) from and to LINEAR sRGB: the glow's hue path (GLOW_HUE_*). Only the
// backlit glow's partial frames call these, inside a branch no other fragment takes.
vec3 linToOklab(vec3 c) {
  vec3 lms = vec3(
    dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
    dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
    dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)));
  lms = pow(max(lms, vec3(0.0)), vec3(1.0 / 3.0));
  return vec3(
    dot(lms, vec3(0.2104542553, 0.7936177850, -0.0040720468)),
    dot(lms, vec3(1.9779984951, -2.4285922050, 0.4505937099)),
    dot(lms, vec3(0.0259040371, 0.7827717662, -0.8086757660)));
}
vec3 oklabToLin(vec3 lab) {
  vec3 lms = vec3(
    lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z,
    lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z,
    lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z);
  lms = lms * lms * lms;
  return vec3(
    dot(lms, vec3(4.0767416621, -3.3077115913, 0.2309699292)),
    dot(lms, vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
    dot(lms, vec3(-0.0041960863, -0.7034186147, 1.7076147010)));
}

void main() {
  // --- ordered dither, DESIGN §1.7's dither (1 opaque, 0.35 post-exit candles). A discard
  // rather than a blend, so the material stays OPAQUE and does not become a second program.
  if (uDither < 0.999) {
    if (bayer4(gl_FragCoord.xy) > uDither) discard;
  }
#ifdef INSTANCE_INK
  // The same ordered dither PER INSTANCE (instanceInk.a), so an opaque candle and a 0.35 ghost
  // share one draw. The cell is 2 x 2 device px at DPR <= ${INSTANCE_DITHER_COARSE_DPR.toFixed(2)} (kitB3's finding, measured on
  // the candles: a 1 px lattice at DPR 1 reads as grey cross-hatch and loses the ink's hue).
  if (vInstInk.a < 0.999) {
    float dprD = uCssHeight > 1.0 ? uResolution.y / uCssHeight : 2.0;
    float cellD = dprD <= ${INSTANCE_DITHER_COARSE_DPR.toFixed(2)} ? 2.0 : 1.0;
    if (bayer4(floor(gl_FragCoord.xy / cellD)) > vInstInk.a) discard;
  }
#endif

  vec3 N = normalize(vNWorld);
  vec3 L = normalize(uSunDir);

  vec3 lit_lin = uLit;
#ifdef USE_COLOR
  // Per-instance paper. Everything below — decal, outcome ink, the shade law — reads lit_lin.
  lit_lin *= vInstLit;
#endif
#ifdef GROUND
  {
    // The dot grid darkens lit BEFORE the law runs, so a dot is shaded as ground: it takes the
    // terminator and every cast shadow like the paper around it.
    vec2 gq = vWorld.xz / uGridPitch;
    vec2 gf = (fract(gq + 0.5) - 0.5) * uGridPitch;
    float gd = length(gf);
    float gw = max(fwidth(gd), 1e-5);
    float gdot = 1.0 - smoothstep(uGridR - gw, uGridR + gw, gd);
    // A dot narrower than about one pixel would shimmer: fade it out instead.
    gdot *= clamp(uGridR / gw - 0.75, 0.0, 1.0);
    lit_lin = mix(lit_lin, uGridTint, gdot);
  }
#endif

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
  // Same getShadow(), same PCF, same receiveShadow gate — taken at the offset point, with the
  // texel bias (SHADOW_BIAS_TEXELS) and hardened (SHADOW_HARD_LO/HI): shadowAtWorld().
  gShadowBias = shadowBiasDepth();
  vec3 sOff = shadowOffset(N, L);
  vec3 sp = vWorld + sOff;
  float c0 = shadowAtWorld(sp, 1.0);
  shadow = mix(1.0, receiveShadow ? c0 : 1.0, uShadowOn);

  // THE OVERHEAD FADE (STIPPLE_OVERHEAD_START/END): viewMatrix[1][2] is the camera's own z axis
  // in world y, i.e. the sine of its pitch below the horizon. A uniform, so the branch below
  // stays in uniform control flow for its derivatives.
  float overheadK = smoothstep(${Math.sin((STIPPLE_OVERHEAD_START * Math.PI) / 180).toFixed(6)}, ${Math.sin((STIPPLE_OVERHEAD_END * Math.PI) / 180).toFixed(6)}, viewMatrix[1][2]);
  if (uStipple * uStippleOn > 0.5 && overheadK < 0.999) {
    // CUT EDGE + INK-DOT FRINGE (ERRATA 2026-12-03 21:24). §1.7's
    //   s' = pow(mix(1.0, s * (0.1 + 0.9 * spray), edge), 2.0)
    // only ever multiplied toward grey: whatever the spray's scale, its mean lifted the lit
    // side of every edge by (1 − 0.9 · 0.306 · edge)² over the whole band — mat2's 31 CSS px
    // grey smear at K1 and 6.5 px at K0. Now a fragment in the fringe is INK or PAPER: ink where
    // the spray falls under the fringe weight, the hardened shadow value otherwise. The only
    // partial values left are the cut edge's own sub-texel ramp and the dots' anti-aliased rims.
    //
    // The spray's derivatives, HERE: this branch is uniform (two uniforms), the early-out
    // below is not.
    vec3 sprayDx = dFdx(vObject);
    vec3 sprayDy = dFdy(vObject);

    // THE FRINGE IS SIZED ON SCREEN (STIPPLE_FRINGE_CSS): 8 CSS px of a lens-facing surface at
    // this depth, capped at STIPPLE_BAND_M. vGrainDepth / GRAIN_F_REF_CSS is metres per CSS px.
    float r = min(${STIPPLE_BAND_M.toFixed(4)}, ${STIPPLE_FRINGE_CSS.toFixed(4)} * vGrainDepth / ${GRAIN_F_REF_CSS.toFixed(4)});

    // Four taps at r in the RECEIVER'S OWN tangent plane. edge is the mean absolute
    // disagreement with our own (hardened) value: 0.5 on a straight edge, 0 past r.
    //
    // THE RECEIVER'S PLANE, NOT THE LIGHT'S. A length in the light's tangent plane is a length
    // in the shadow map, which on a receiver tilted away from the light is 1/sin(angle) of
    // receiver (2.70× on the road at §1.6's 21.7°), and a face lit near the terminator reads its
    // own depth change as an edge. Taps that travel along the receiver move the sample's depth
    // exactly as they move the stored depth, so the two track and a lit face stays quiet.
    //
    // THE CENTRE IS ITS OWN TAP (c0 above, same offset point), so d is exactly zero wherever the
    // five agree and the band never measures the bias.
    vec3 t = normalize(abs(N.y) > 0.9 ? cross(N, vec3(1.0, 0.0, 0.0)) : cross(N, vec3(0.0, 1.0, 0.0)));
    vec3 b = normalize(cross(N, t));
    float d =
      abs(shadowAtWorld(sp + t * r, c0) - c0) +
      abs(shadowAtWorld(sp - t * r, c0) - c0) +
      abs(shadowAtWorld(sp + b * r, c0) - c0) +
      abs(shadowAtWorld(sp - b * r, c0) - c0);
    float edgeBand = clamp(0.25 * d * ${STIPPLE_EDGE_GAIN.toFixed(4)}, 0.0, 1.0);

    // DESIGN §1.7's early-out, BEFORE the Worley fetch, at §1.7's own 0.001 (and §10 item 10's):
    // it skips about 94 % of pixels. The dots live on the LIT side only — the shadow's side is
    // solid ink already — so a fragment the hardened map puts fully in shadow skips it too.
    //
    // (History: this threshold shipped as >= 0.02 in 1b with a wrong quarter-byte argument and
    // was RESTORED to 0.001 by the orchestrator, ERRATA 2026-12-03. It stays §1.7's number.)
    //
    // THE FACING FADE (STIPPLE_FACE_*): on a STANDING receiver seen square-on the spray's dots
    // fade out and only the cut's lip is left (THE LIP, below).
    float ndvS = abs(dot(N, normalize(cameraPosition - vWorld)));
    float facingK = smoothstep(${STIPPLE_FACE_START.toFixed(4)}, ${STIPPLE_FACE_END.toFixed(4)}, ndvS)
                  * (1.0 - smoothstep(${STIPPLE_FACE_LEVEL_LO.toFixed(4)}, ${STIPPLE_FACE_LEVEL_HI.toFixed(4)}, abs(N.y)));
    if (edgeBand >= 0.001 && receiveShadow && uShadowOn > 0.5 && c0 > 0.0005) {
      // OBJECT space, per DESIGN §1.7, with the object-space normal picking the triplanar plane;
      // the tile is the lens-aware octave pair of STIPPLE_CELL_CSS.
      float spray = sprayAt(vObject, normalize(vNObject), sprayDx, sprayDy);

      // THE LIT SIDE'S DISTANCE, from a ring. Eight taps on a circle of radius r: a straight
      // edge at distance x from a lit pixel puts acos(x / r) / pi of the ring in shadow, so
      // x / r = cos(pi * frac) and the fringe weight is 1 - x / r — exactly 1 on the boundary
      // and 0 at r. The ring is turned by the spray (object space, so it does not crawl) to
      // dither its eight steps into the speckle instead of drawing them as contour lines, and
      // re-zeroed at one tap of eight, so a pixel only the diagonals can see — which the four-tap
      // early-out skips — gets 0 here as well: no seam at the fringe's outer limit.
      float ang = spray * 6.2831853;
      vec3 u = t * cos(ang) + b * sin(ang);
      vec3 v = b * cos(ang) - t * sin(ang);
      vec3 p = (u + v) * 0.70710678;
      vec3 q = (u - v) * 0.70710678;
      float ring =
        abs(shadowAtWorld(sp + u * r, c0) - c0) + abs(shadowAtWorld(sp - u * r, c0) - c0) +
        abs(shadowAtWorld(sp + v * r, c0) - c0) + abs(shadowAtWorld(sp - v * r, c0) - c0) +
        abs(shadowAtWorld(sp + p * r, c0) - c0) + abs(shadowAtWorld(sp - p * r, c0) - c0) +
        abs(shadowAtWorld(sp + q * r, c0) - c0) + abs(shadowAtWorld(sp - q * r, c0) - c0);
      float frac = min(ring * 0.125, 0.5);
      const float ONE_TAP = 0.07612047;                 // 1 - cos(pi / 8)
      float w = clamp((1.0 - cos(PI * frac) - ONE_TAP) / (1.0 - ONE_TAP), 0.0, 1.0) * (1.0 - overheadK);

      // THE GRAZING FADE (STIPPLE_GRAZE_START/END): toward spray 1, i.e. toward no dots.
      float gz = smoothstep(${(1 / STIPPLE_GRAZE_END).toFixed(6)}, ${(1 / STIPPLE_GRAZE_START).toFixed(6)}, ndvS);
      float sprayG = 1.0 - gz * (1.0 - spray);

      // BINARY: ink where the spray is under the weight (ERRATA 21:24 (b)), the weight mapped
      // into the spray's range (STIPPLE_SPRAY_LO) so coverage spans the whole fringe. The rim
      // is anti-aliased over one pixel of the spray's own gradient — a Worley F1 changes by
      // WORLEY_CELLS / sqrt(2) per tile — so a dot is a dot at dpr 1 and 2, not a jagged
      // ordered pattern; that rim is the only grey the fringe draws. The gradient is taken on
      // the footprint's MINOR axis: along the major one the anisotropic fetch has already
      // averaged the field, so the major axis would overstate it and grey a squeezed dot.
      float o = log2(max(vGrainDepth, 0.05));
      float tl = floor(o);
      float tt = o - tl;
      float fp = min(length(sprayDx), length(sprayDy)) / (${(WORLEY_CELLS * STIPPLE_CELL_CSS / GRAIN_F_REF_CSS).toFixed(7)} * exp2(tl));
      float slope = fp * ${(WORLEY_CELLS / Math.SQRT2).toFixed(6)} * ((1.0 - tt) + 0.5 * tt)
        * inversesqrt((1.0 - tt) * (1.0 - tt) + tt * tt);
      float aa = clamp(0.5 * slope * gz, 0.002, 0.5);
      // The dots take the weight through the facing fade (STIPPLE_FACE_*), as through the
      // overhead fade: still binary, thinning out, gone at END.
      w *= 1.0 - facingK;
      float theta = mix(${STIPPLE_SPRAY_LO.toFixed(4)}, 1.0, pow(w, ${STIPPLE_FALLOFF.toFixed(1)}));
      float ink = (1.0 - smoothstep(theta - aa, theta + aa, sprayG)) * step(0.0001, w);

      shadow = c0 * (1.0 - ink);

      // THE LIP (STIPPLE_FACE_LIP): where the dots fade, the cut keeps the inked lip they gave it,
      // drawn instead as the hardened shadow DILATED by STIPPLE_FACE_LIP × r (four taps in the
      // receiver's plane, the same lookups as the ring's). It follows the cut's own shape and
      // keeps its ramp, so a straight cut stays straight, and a lit sliver thinner than the lip
      // (K2's stamp neck under its cap) stays ink as the dots left it.
      if (facingK > 0.0001) {
        float rl = r * ${STIPPLE_FACE_LIP.toFixed(4)};
        float lip = min(min(shadowAtWorld(sp + t * rl, c0), shadowAtWorld(sp - t * rl, c0)),
                        min(shadowAtWorld(sp + b * rl, c0), shadowAtWorld(sp - b * rl, c0)));
        shadow = min(shadow, lip);
      }
    }
  }
#endif

  // --- CUT EDGES (CUT_LIFT, ERRATA 2026-12-04 04:41) --------------------------------------
  // Each slot is a normalised distance to one cut plane, linear over the face, so its screen
  // gradient turns it into DEVICE px whatever the mesh's scale or instance matrix. A negative
  // slot is the far side of a reflex edge's plane, not a cut: it is read as far. A slab's thin
  // side carries 0 in every slot and is cut all over. Taken here, in uniform control flow.
  float cutK = 0.0;
  {
    vec4 cv = mix(vCut, vec4(${CUT_FAR.toFixed(1)}), vec4(lessThan(vCut, vec4(-0.02))));
    vec4 cgx = dFdx(cv);
    vec4 cgy = dFdy(cv);
    // Device px per unit of each slot: a slot is normalised by the face's short extent, so this
    // is that extent ON SCREEN (a slot with no plane, or a thin side's zeros, has no gradient and
    // reads as huge).
    vec4 cinv = inversesqrt(max(cgx * cgx + cgy * cgy, vec4(1e-12)));
    vec4 cpx = max(cv, 0.0) * cinv;
    float ePx = min(min(cpx.x, cpx.y), min(cpx.z, cpx.w));
    float eN = min(min(cv.x, cv.y), min(cv.z, cv.w));
    float faceInv = min(min(cinv.x, cinv.y), min(cinv.z, cinv.w));
    float dprC = uCssHeight > 1.0 ? uResolution.y / uCssHeight : ${GRAIN_REF_DPR.toFixed(4)};
    float wPx = ${CUT_LINE_HALF_PX.toFixed(4)} + ${CUT_EDGE_CSS.toFixed(4)} * dprC;
    float band = 1.0 - smoothstep(wPx - 0.5, wPx + 0.5, ePx);
    float cap = 1.0 - smoothstep(${(0.75 * CUT_CAP).toFixed(4)}, ${CUT_CAP.toFixed(4)}, eN);
    // The face's on-screen ASPECT, from its two pairs of cut planes (CUT_FACE_NARROW_LO/HI): a pair
    // is two slots whose screen gradients point opposite ways, and its distances sum to the pair's
    // separation, which the slot's own scale turns into device px. A face without two such pairs
    // (a thin side's zeros, a triangle, a lone plane) reads aspect 1.
    vec2 gx0 = vec2(cgx.x, cgy.x); vec2 gx1 = vec2(cgx.y, cgy.y);
    vec2 gz0 = vec2(cgx.z, cgy.z); vec2 gz1 = vec2(cgx.w, cgy.w);
    float lA = length(gx0) * length(gx1);
    float lB = length(gz0) * length(gz1);
    bool pairA = lA > 1e-12 && dot(gx0, gx1) < -0.9 * lA && cv.x + cv.y < 512.0;
    bool pairB = lB > 1e-12 && dot(gz0, gz1) < -0.9 * lB && cv.z + cv.w < 512.0;
    float sepA = (cv.x + cv.y) * cinv.x;
    float sepB = (cv.z + cv.w) * cinv.z;
    float aspect = (pairA && pairB) ? max(sepA, sepB) / max(min(sepA, sepB), 1e-3) : 1.0;
    // ...and its WORLD width (CUT_NARROW_M): the same pairs' separations in metres. A slot is
    // linear over the face, so its world gradient follows from its screen gradient and the
    // face's own screen-to-world Jacobian (G = J^T J): |grad_w s|^2 = g^T G^-1 g. A pair's
    // distances sum to its separation in slot units, and 1 / |grad_w s| is a slot unit in metres.
    vec3 pdx = dFdx(vWorld);
    vec3 pdy = dFdy(vWorld);
    float j00 = dot(pdx, pdx);
    float j01 = dot(pdx, pdy);
    float j11 = dot(pdy, pdy);
    float jdet = max(j00 * j11 - j01 * j01, 1e-30);
    float wgA = (j11 * cgx.x * cgx.x - 2.0 * j01 * cgx.x * cgy.x + j00 * cgy.x * cgy.x) / jdet;
    float wgB = (j11 * cgx.z * cgx.z - 2.0 * j01 * cgx.z * cgy.z + j00 * cgy.z * cgy.z) / jdet;
    float widthM = (pairA && pairB)
      ? min((cv.x + cv.y) * inversesqrt(max(wgA, 1e-20)), (cv.z + cv.w) * inversesqrt(max(wgB, 1e-20)))
      : 1e3;
    float narrowK = smoothstep(${CUT_NARROW_LO.toFixed(1)}, ${CUT_NARROW_HI.toFixed(1)}, aspect)
      * (1.0 - smoothstep(${CUT_NARROW_M.toFixed(4)}, ${CUT_NARROW_M_HI.toFixed(4)}, widthM));
    // A face only a few hairlines across keeps its shade (CUT_FACE_LO/HI): a trestle leg at M1; a
    // long narrow one needs more (CUT_FACE_NARROW_LO/HI): the same leg at K1.
    float smallLo = mix(${CUT_FACE_LO.toFixed(1)}, ${CUT_FACE_NARROW_LO.toFixed(1)}, narrowK);
    float smallHi = mix(${CUT_FACE_HI.toFixed(1)}, ${CUT_FACE_NARROW_HI.toFixed(1)}, narrowK);
    float small = smoothstep(smallLo, smallHi, faceInv / wPx);
    cutK = ${CUT_LIFT.toFixed(4)} * band * cap * small * uCutEdge * (1.0 - uUnlit);
  }

  // --- Receipts shade law. Shade is an absolute world ink, not a tint of lit. ------------
  const vec3 INK =vec3(${WORLD_INK_LINEAR[0]}, ${WORLD_INK_LINEAR[1]}, ${WORLD_INK_LINEAR[2]});   // #3E2F8F, linear

  float ndl   = dot(N, L);
  float f     = smoothstep(uTerminator, uTerminator + uTerminatorWidth, max(ndl, 0.0)) * shadow;
  // 1 on faces turned from the sun. BLENDED IN TIME, NOT IN SPACE (BACK_BLEND_*, BACK_FLAT_*): a
  // flat face, whose N.L is one number across it, takes the smoothstep, so the sun crossing its
  // plane walks it; a face that curves through N.L = 0 keeps the binary step, its cut edge.
  // A near-level face (BACK_LEVEL_*) keeps the step too: its small N.L is the low sun's, not a crossing.
  float flatK = (1.0 - smoothstep(${BACK_FLAT_LO.toExponential(2)}, ${BACK_FLAT_HI.toExponential(2)}, fwidth(ndl)))
              * (1.0 - smoothstep(${BACK_LEVEL_LO.toFixed(4)}, ${BACK_LEVEL_HI.toFixed(4)}, abs(N.y)));
  float back  = mix(1.0 - step(0.0, ndl), 1.0 - smoothstep(${BACK_BLEND_LO.toFixed(4)}, ${BACK_BLEND_HI.toFixed(4)}, ndl), flatK);

  vec3 lawShade  = mix(lit_lin * ${SHADE_LIT_FLOOR.toFixed(4)}, INK, uBite) * (1.0 - ${BACKFACE_DROP.toFixed(4)} * back);
  vec3 explicitShade = uShade;
#ifdef INSTANCE_INK
  explicitShade = vInstInk.rgb;                                     // authored per instance
#endif
  vec3 shade_lin = mix(lawShade, explicitShade, uHasShade);         // an explicit shade bypasses the law
  vec3 color     = mix(shade_lin, lit_lin, f);
  // --------------------------------------------------------------------------------------

  // The cut edge: where the law has put the face in shade, its paper shows along the cut. A
  // lit face (f = 1) is already that paper and does not move.
  color = mix(color, lit_lin, cutK * (1.0 - f));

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
  // exactly 0.0, uGlow * glowBack * (1.0 - 0.0) is the same float as uGlow * glowBack (a
  // multiply by exactly 1.0 is exact in IEEE-754), and mix(x, y, 1.0) is y exactly, so
  // every §1.8 glow swatch is bit-identical to the previous build. Only texels the decal
  // actually inks can change, and they change from the glow to the ink.
  //
  // THE PARTIAL FRAMES ARE LIGHTNESS-EVEN AND LEAN VIOLET (BACK_BLEND_*, GLOW_HUE_POW, ERRATA
  // 2026-12-05 05:15): between the two ends of back's smoothstep the paper walks from its shade to
  // the glow in OKLab, lightness by back — so its L* walks by back itself, within 0.1 L* (a plain
  // linear-light mix spends most of the glow's ~57 L* in the frames nearest the shade, where L* is
  // steepest in Y) — and the chroma plane by back^GLOW_HUE_POW, so the sheet keeps the shade's
  // violet as it darkens instead of crossing a neutral grey between the cream and the ink (two
  // near-complementary hues mixed straight pass through grey: mat7 r0's verifier, 'the paper went
  // grey'). At back 0 and 1 the branch is skipped and the weight is exactly back, so every backlit
  // frame (K0's hero header: back exactly 1) and every sun-side face is the binary gate's, bit for
  // bit. glowBack is then the glow's share of the face's luminance, which the shade fibre reads.
  float glowBack = back;
  if (uGlow > 0.0 && back > 0.0 && back < 1.0) {
    vec3 labFace = linToOklab(color);
    vec3 labGlow = linToOklab(uGlowColor);
    vec3 glowTo = max(oklabToLin(vec3(
      mix(labFace.x, labGlow.x, back),
      mix(labFace.yz, labGlow.yz, pow(back, ${GLOW_HUE_POW.toFixed(4)})))), vec3(0.0));
    float yFace = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float yGlow = dot(uGlowColor, vec3(0.2126, 0.7152, 0.0722));
    float yTo   = dot(glowTo, vec3(0.2126, 0.7152, 0.0722));
    glowBack = abs(yGlow - yFace) > 1e-5 ? clamp((yTo - yFace) / (yGlow - yFace), 0.0, 1.0) : back;
    color = mix(color, glowTo, uGlow * (1.0 - inkCov));
  } else {
    color = mix(color, uGlowColor, uGlow * glowBack * (1.0 - inkCov));
  }

  // Horizon objects and sky-facing flats: flat two-tone, no law at all.
  color = mix(color, lit_lin, uUnlit);

  // --- Grain. DESIGN §1.7: mono, mean 0.5, overlay in LINEAR space, two triplanar octaves in
  // world space picked by log2(viewDepth) and crossfaded by fract(o); DESIGN §5.7's scale,
  // s = 2^floor(log2 depth) x 0.012 m. vGrainDepth is that depth on the reference lens (see
  // GRAIN_F_REF_CSS), so the blob is the same CSS-px size on every key and artboard.
  if (uGrainK > 0.001) {
    // The sheet grain's derivatives, taken here in uniform control flow.
    vec3 sheetDx = dFdx(vWorld);
    vec3 sheetDy = dFdy(vWorld);
    float ndv = abs(dot(N, normalize(cameraPosition - vWorld)));
    // The grazing fade (GRAIN_GRAZE_START/END): past a 6:1 squeeze the grain can only be
    // drawn as streaks and converging column means, so it is faded rather than drawn wrong.
    float graze = smoothstep(${(1 / GRAIN_GRAZE_END).toFixed(6)}, ${(1 / GRAIN_GRAZE_START).toFixed(6)}, ndv);

    float dpr = uCssHeight > 1.0 ? uResolution.y / uCssHeight : ${GRAIN_REF_DPR.toFixed(4)};

    // SHADE FIBRE (SHADE_GRAIN_*, ERRATA 2026-12-04 18:10 and 22:20). shadeK is 1 where the law has put
    // the paper in shade; paper that reads as paper — lit, unlit flats, the backlit glow, the
    // cut edge's lifted paper — keeps shadeK 0 and is the old grain bit for bit. A prop face
    // that FACES the lens reads its shade grain SHADE_GRAIN_OCTAVES FINER (a negative shift) at
    // SHADE_GRAIN_GAIN, on a display dense enough to draw it (SHADE_GRAIN_DPR_LO/HI); a grazing
    // face and the ground keep the fine grain at SHADE_GRAIN_GAIN_FLAT.
    float shadeK = 1.0 - clamp(max(max(f, uUnlit), max(uGlow * glowBack * (1.0 - inkCov), cutK)), 0.0, 1.0);
#ifdef GROUND
    float faceK = 0.0;
#else
    float faceK = graze;
#endif
    float dprK = smoothstep(${SHADE_GRAIN_DPR_LO.toFixed(4)}, ${SHADE_GRAIN_DPR_HI.toFixed(4)}, dpr);
    float shadeShift = ${SHADE_GRAIN_OCTAVES.toFixed(4)} * shadeK * faceK * dprK;
    // THE DOM's TONE LAW (SHADE_GRAIN_TONE_L, ERRATA 2026-12-04 22:20): the facing shade gain is
    // scaled by (L_ref + 16) / (L* + 16) of this fragment's own colour before the grain, so a
    // shade face lighter than L_ref reads the page's tone-flat fibre; never above 1.
    float toneY = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float toneL = toneY > 0.008856 ? 116.0 * pow(toneY, 1.0 / 3.0) - 16.0 : 903.2963 * toneY;
    float toneK = min(1.0, ${(SHADE_GRAIN_TONE_L + 16).toFixed(4)} / (max(toneL, 0.0) + 16.0));
    float shadeGain = mix(1.0, mix(${SHADE_GRAIN_GAIN_FLAT.toFixed(4)}, ${SHADE_GRAIN_GAIN.toFixed(4)} * toneK, faceK), shadeK);
    float o = log2(max(vGrainDepth, 0.05)) + shadeShift;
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
    float squeeze = min(1.0 / max(ndv, 1e-3), ${GRAIN_COMP_SQUEEZE_MAX.toFixed(1)});
    // The blob is 2^shadeShift the size on screen in shade, and the footprint model has to know.
    float k0 = 1.0 / (${(GRAIN_RHO * GRAIN_BLOB0_CSS).toFixed(6)} * exp2(shadeShift - t) * dpr);
    float k1 = 0.5 * k0;
    float r0 = 1.0 / ((1.0 + k0) * (1.0 + k0 * squeeze));
    float r1 = 1.0 / ((1.0 + k1) * (1.0 + k1 * squeeze));
    float realised = length(w) * sqrt((1.0 - t) * (1.0 - t) * r0 + t * t * r1);
    float g = ((1.0 - t) * n0 + t * n1) * ${Math.sqrt(GRAIN_R_REF).toFixed(6)} / max(realised, 1e-4);

    // THE SHEET GRAIN (GRAIN_SHEET): what a grazing surface draws INSTEAD of the faded world
    // grain — the same tile, stuck to the surface, stretched 2^k along the view ray's trace so
    // the squeeze makes it round again. The two are independent fields, so sqrt(1 - graze^2)
    // keeps sigma: a facing surface (graze 1) is the world grain alone, bit for bit, and a
    // surface past the fade is the sheet grain alone at the same sigma — until the far fade
    // (GRAIN_FAR_START/END) lets it go toward the horizon.
    float farK = smoothstep(${(1 / GRAIN_FAR_END).toFixed(6)}, ${(1 / GRAIN_FAR_START).toFixed(6)}, ndv);
    float sheetK = ${GRAIN_SHEET.toFixed(4)} * sqrt(max(1.0 - graze * graze, 0.0)) * farK;
    float gAmp = graze;
    if (sheetK > 0.001) {
      // The fragment in its triplanar plane, and the view ray's trace on the surface there.
      vec3 vw = vWorld - cameraPosition;
      vec3 vt = vw - dot(vw, N) * N;
      vec3 an = abs(N);
      vec2 sp; vec2 sx; vec2 sy; vec2 sv;
      if (an.y >= an.x && an.y >= an.z) { sp = vWorld.xz; sx = sheetDx.xz; sy = sheetDy.xz; sv = vt.xz; }
      else if (an.x >= an.z)            { sp = vWorld.zy; sx = sheetDx.zy; sy = sheetDy.zy; sv = vt.zy; }
      else                              { sp = vWorld.xy; sx = sheetDx.xy; sy = sheetDy.xy; sv = vt.xy; }
      float th = atan(sv.y, sv.x);
      if (th < 0.0) th += PI;
      // The stretch octave: level kk is 2^kk long and still squeezed e0 = 2^tk (1..2) on screen,
      // level kk + 1 is squeezed e1 = e0 / 2 (0.5..1), i.e. a little tall.
      float kap = log2(1.0 / max(ndv, 1e-3));
      float kk = floor(kap);
      float tk = kap - kk;
      float e0 = exp2(tk);
      float e1 = 0.5 * e0;
      float inv0 = 1.0 / s0;
      float inv1 = 0.5 * inv0;
      // Salts follow the depth level (lo, lo + 1) and the stretch level, like the world grain's.
      float a00 = (1.0 - t) * (1.0 - tk);
      float a01 = (1.0 - t) * tk;
      float a10 = t * (1.0 - tk);
      float a11 = t * tk;
      float m00 = sheetLevel(sp, sx, sy, th, kk,       inv0, lo * 7.0 + kk,               a00);
      float m01 = sheetLevel(sp, sx, sy, th, kk + 1.0, inv0, lo * 7.0 + kk + 1.0,         a01);
      float m10 = sheetLevel(sp, sx, sy, th, kk,       inv1, (lo + 1.0) * 7.0 + kk,       a10);
      float m11 = sheetLevel(sp, sx, sy, th, kk + 1.0, inv1, (lo + 1.0) * 7.0 + kk + 1.0, a11);
      // The footprint model again, with each level's own residual squeeze.
      float q00 = 1.0 / ((1.0 + k0) * (1.0 + k0 * e0));
      float q01 = 1.0 / ((1.0 + k0) * (1.0 + k0 * e1));
      float q10 = 1.0 / ((1.0 + k1) * (1.0 + k1 * e0));
      float q11 = 1.0 / ((1.0 + k1) * (1.0 + k1 * e1));
      float realisedS = sqrt(a00 * a00 * q00 + a01 * a01 * q01 + a10 * a10 * q10 + a11 * a11 * q11);
      float gs = (a00 * m00 + a01 * m01 + a10 * m10 + a11 * m11) * ${Math.sqrt(GRAIN_R_REF).toFixed(6)} / max(realisedS, 1e-4);
      g = graze * g + sheetK * gs;
      gAmp = 1.0;
    }
    // Where the sheet grain is not read this is the 1b-d expression, term for term.
    color *= max(1.0 + ${GRAIN_AMP.toFixed(4)} * uGrainK * shadeGain * gAmp * (2.0 * g), 0.0);
  }

#ifdef GROUND
  {
    // THE FADE RUNS ALONG THE GROUND, from the point under the lens (GROUND_FADE in
    // GroundMaterial.ts), with the eye-distance guard that keeps the far plane from cutting an
    // unfaded ground.
    float along = length(vWorld.xz - cameraPosition.xz);
    float eye = length(vWorld - cameraPosition);
    float gfade = max(smoothstep(uGroundFade.x, uGroundFade.y, along), smoothstep(uGroundClip.x, uGroundClip.y, eye));
    color = mix(color, uGroundFar, gfade);
  }
#endif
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
