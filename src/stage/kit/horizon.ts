/**
 * src/stage/kit/horizon.ts — THE "CITY". Owner `kitC`. DESIGN §1.5, §1.7, §1.8.
 *
 * ```
 * Sky dome   r 1900, mat's createSkyDome (the compressed 0-1.5/10/40 ramp + the sun disc)
 * Ridges     TWO RING SEGMENTS, never planes: front R 700 (`ridgeFront` #C8C1D8, h 18-46 m),
 *            back R 900 (`ridgeBack` #AFA7C6, h 30-70 m). Profile = a 120-point daily close
 *            series, min-max normalised: `IntroData.ridge` when it is non-empty (the P1
 *            easter egg), RIDGE_SEED here when it is not (P0). PIECEWISE-LINEAR through the
 *            120 closes — the series drawn as a LINE chart — and NOTHING ELSE: scissor-cut
 *            card with the chart's own angular segments, no deckle (ERRATA 2026-12-03 21:27,
 *            which drops 18:18's torn deckle). Each ring runs down past the plain to
 *            y -RIDGE_SKIRT, so no strip of dome shows between the ground's far edge and the
 *            ridge's foot (see THE WHITE STRIP below)
 * Ridge haze RE-TUNED (ERRATA 18:18, ridge rings only): mix(col, sky.haze, 0.10 x (1 -
 *            exp(-(R - 60) / 1700))), R in METRES and by RING RADIUS — one constant per
 *            ridge, not per pixel. §1.8's ridge rows are graded AS DRAWN; see below
 * Silos      5 thermal rolls, r 15 x 25, at 380-620 m from a FIXED TABLE (one in the K0
 *            frame), sunk 3 m, two-tone (body `stub`, cap paper-violet), each cap wound with
 *            an 8-turn hazed spiral around a core tube
 * Spindles   3 at 250-500 m: 60 m SPIKES (base disc, pin, 3 m taper) in hazed world ink,
 *            4 impaled slips each, stacked by §1.3's spike law at x4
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
 * sky 1 + ridgeFront 1 + ridgeBack 1 + silo bodies 1 + silo caps 1 + silo spirals 1 +
 * spindles 1 + spindle slips 1 + clouds 1 = 9. The silos' two tones are one InstancedMesh
 * with two material groups, which three draws as two calls. The sun disc is NOT a ninth: `mat`'s dome shader draws the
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
 * THE SLOPE FLOOR — what replaces the deckle (ERRATA 2026-12-03 21:27).
 *
 * 21:27 drops 18:18's torn deckle: a <= 0.4 m tear at 700–900 m is ~2 CSS px, pinking shears at
 * dpr 2 and twinkle at dpr 1 under the hero dolly (kitC2's art director: 92 edge-row moves and
 * 15 sign reversals across 240 columns). The ridges are now scissor-cut card, and the top edge is
 * the line chart and nothing else. 21:27 keeps the 8 CSS px flat-run rule and moves it onto the
 * chart's OWN segments, excluding real flat closes (two equal consecutive closes).
 *
 * A clean straight segment still rasterises in steps. Graded by the 50 %-coverage edge, a
 * segment of screen slope s holds one row for 1 / s device px, so at dpr 1 (the binding case:
 * at dpr 2 a run is half as many CSS px) a non-flat segment passes only if s >= 1/8. At an
 * EXTREMUM the two segments share their top (or bottom) row and the run is up to
 * 1 / s_left + 1 / s_right. The 1b-b random walk (±3.1 % a day) put 13 of the 14 front segments
 * in K0's frame under 1/8 (runs of 10–33 px) and one at 0.002 — a 450 px "flat" — once the deckle
 * stopped hiding them (kitC3/seg-1440.txt). So the P0 series is drawn to a floor instead:
 *
 * At K0 a close-to-close segment's screen slope is ~1.05 x |du| on the front ring and ~1.17 x
 * |du| on the back (du the move as a fraction of the series' range; the ratio holds at every
 * artboard, and the 16:9 lens scales rise and run alike). The P0 series is built from LEGS, and
 * its numbers are fractions of the range:
 *   - every move is >= RIDGE_STEP.min (0.15): a run of <= 1 / (1.05 x 0.15) = 6.3 px anywhere a
 *     segment continues the same way;
 *   - a STEEP leg is one move of 0.45–0.68 (a pump or a crash day), a SLOW leg is 2–4 moves whose
 *     two END moves are >= RIDGE_STEP.slowEnd (0.22), and two slow legs never meet, so every
 *     extremum has a steep side: 1 / 0.45 + 1 / 0.22 = 6.8, a run of <= 6.5 px at the apex.
 * horizon.test.ts grades the floor through the K0 camera at all four artboards x dolly 1 / 0.97
 * (and the 16:9 lens at k 1.095 and 1.155): worst 6.64 px, against 1365 px for the 1b-b walk.
 * As rendered and graded with the 50 %-coverage edge (kitC3/v3.js), the longest K0 run is 6 CSS px
 * at dpr 1 and 4.2 at dpr 2 at every artboard. Under the hero dolly (x1.00 -> x0.97) the sub-pixel
 * edge moves monotonically in every column except the few the dolly carries a peak or a valley
 * across, or where the hero roll's outline meets the crest (kitC3/dolly3.js; the deckle build
 * reversed in 103 front and 49 back columns of 1440 x 900).
 *
 * `IntroData.ridge` (the P1 easter egg) is drawn as it arrives: real daily closes are not built
 * to this floor, and nothing here rewrites them.
 */
export const RIDGE_STEP = {
  min: 0.15,
  slowEnd: 0.22,
  slow: [0.15, 0.26] as const,
  steep: [0.45, 0.68] as const,
} as const;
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
 *
 * Both shifts were re-picked for ERRATA 2026-12-03 21:27's series. The 1b-b pair (front 34,
 * back 54) put the back ring above the front crest across the whole K0 frame: the front ridge
 * met the sky in 0 columns, so §1.8's "ridgeFront vs the sky directly above it" row had no
 * pixels. Every (front, back) pair, 14 280 of them, was projected through K0 at 1280 × 800,
 * 1366 × 768, 1440 × 900 and 1920 × 1080, at dolly 1 and 0.97, with the 16:9 hero lens at
 * k 1.095 and at ERRATA 21:16's 1.155 (kitC3/zz-shift). (54, 99) keeps the front crest above
 * the back ring in >= 336 columns of every one of those frames, in two separate stretches, and
 * never lets the two crests run within 3 px of each other for more than 9 px (a tangent pair
 * reads as one ridge). Of the eleven pairs that cleared 300 columns, 12 px and 2–4 stretches,
 * four were rendered at 1440 × 900 and graded as drawn; (54, 99) shows the most ridge (the 4a
 * diff 18.49 % of the hero hole, against 14.52 / 15.68 / 14.64 %) and holds the K0 census at
 * ink 20.73 / mid 18.34 / paper 60.93 %, sky over ridgeFront dL* 6.43, sky / ridgeBack 1.569.
 */
export const RIDGE_BACK_SHIFT = 99;
/**
 * The front ring reads the series rotated by this many closes too; see RIDGE_BACK_SHIFT for
 * the search. The 1b-b reason for a front shift at all, a close-to-close run within ±1.5° of
 * level long enough to read as a ruled line (141 CSS px at shift 0 on the 1b-b walk), cannot
 * recur on the 21:27 series at any shift: every segment's screen slope is >= 0.15 (8.5°).
 */
export const RIDGE_FRONT_SHIFT = 54;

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
/**
 * Every silo is SUNK 3 m (art direction, 1b-b-r): the ground plane ends 300 m out and the
 * silos stand at 410–600 m, so a roll resting at y 0 floated on a 3.5–7 CSS px sliver of ridge
 * skirt at K0. From K0's eye (y 2.7) the ground's far edge sits at −0.39° and a 3 m-sunk base
 * at 524 m at −0.62°, so the land line covers the foot at every key eye.
 */
export const SILO_SINK = 3;
/**
 * THE FIXED PLACEMENT TABLE (art direction 1b-b-r, replacing the seeded scatter that put two
 * rolls into the K0 frame as one blob beside the Caller). Each row is (x, z) in metres; |z| is
 * §1.5's 380–620 m. Chosen by `scratchpad/kitC2p/silo-search2.mjs`, which projects every roll
 * through K0 (×1.00 and ×0.97 dolly), K2, K3, K5, K7 at 1440 × 900, 1920 × 1080, 1366 × 768 and
 * 1280 × 800 and through M0 at 375–430 px wide, and rejects any layout where:
 *   - more than ONE roll is in the K0 frame, or that one is within 4 cells + 40 px of a frame
 *     edge or within 40 px of the printer's silhouette;
 *   - a roll is cut by any frame edge (24 px margin) — this is also the M0 rule;
 *   - a roll is partly behind the printer at K2, K3 or K5 (it must clear the printer's
 *     silhouette by >= 40 CSS px or sit wholly behind it);
 *   - two rolls overlap or touch (< 20 px) in any frame.
 * Row 0 is the HERO roll: the one roll in the K0 frame, 4.0° right of K0's look line
 * (CSS x 1146–1338 at 1440 × 900), 15.1° clear of the Caller at −11.1° and 198 px clear of the
 * printer. It sits wholly behind the printer at K2. Rows 1–4 are out of the K0 frame and
 * dress K2, K3, K5 and K7.
 */
export const SILO_TABLE: ReadonlyArray<readonly [number, number]> = [
  [46.7, -420.0],
  [-499.6, -601.3],
  [137.1, -522.9],
  [-271.6, -416.8],
  [235.8, -410.9],
];
/**
 * The roll's two tones (§1.5's "flat two-tone shading", art direction 1b-b-r). The BODY is
 * `stub` #E6E1EC, the paper of every die-cut card in the world; the CAP faces +Z, away from
 * K0's low az −13° sun (ERRATA 21:26) exactly as the printer's front does, so it takes a paper-family violet
 * on the world ink's hue axis (CIELAB L* 78.0, C* 14, h 304°). §1.5's haze at the hero roll's
 * 422.6 m (0.375 toward `sky.hor`) draws them at L* 91.5 and 84.4: both in the paper family,
 * and the cap 4.8 L* off ridgeFront as drawn (79.6).
 */
export const SILO_BODY = '#E6E1EC';
export const SILO_CAP = '#C6BDD6';
/** The roll's core tube, in the body tone, inside the spiral: what makes it a roll of paper. */
export const SILO_CORE_R = 2.6;
/** The wound paper: an Archimedean spiral from r 13.6 in to r 3.0 over this many turns. */
export const SILO_SPIRAL = { rOut: 13.6, rIn: 3.0, turns: 8 } as const;
/** DESIGN §1.5: 3 spindles at 250–500 m, 60 m pins, 4 impaled slips each. */
export const SPINDLE = { count: 3, h: 60, r: 0.45, near: 250, far: 500, slips: 4 } as const;
/**
 * The spindles' (x, z), unchanged from the 1b-b seeded draw (written out so the silo table
 * no longer shifts them through the shared generator). At K3 and K5 rows 0 and 2 stand left of
 * the printer; at K2 row 1 stands right of it; none is in the K0, K7 or M0 frame.
 */
export const SPINDLE_TABLE: ReadonlyArray<readonly [number, number]> = [
  [-175.76, -250],
  [261.68, -375],
  [-292.9, -500],
];
/**
 * Each spindle is a SPIKE, the hero spike (§1.3, z 92) at ×4: a base disc r 4.8 × 1.2 (the
 * hero's r 1.2 × 0.3), the pin, and a 3 m taper to a point. Slips stack by §1.3's spike law,
 * scaled: yaw 18°·j ± 7° (seeded), pitch about X −8° − 2°·j, so they show their faces from eye
 * height instead of reading edge-on as crossbars.
 */
export const SPINDLE_BASE = { r: 4.8, h: 1.2 } as const;
export const SPINDLE_TIP = 3;
/** The spike's tone before haze: the world ink #3E2F8F, the shade side of `printer`. */
export const SPINDLE_INK = '#3E2F8F';
/**
 * The slips' tone before haze: paper in shade on the ink's hue axis (L* 71, C* 16, h 304°),
 * which §1.5's haze at 375 m draws at L* ~80 — the paper line — so a slip reads as paper
 * against the pin (L* 63) and as a cut shape against the sky (L* 86–90).
 */
export const SPINDLE_SLIP = '#B3A9C6';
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
/**
 * The three clouds' placements at T 0, (x0, y, z, w), in metres. Written out, not spread by a
 * formula: the 1b-b spread (x0 −520 + 330i, y 120/160/200, z −760 − 240i) put the two K0
 * clouds 31 px apart in height at 1920 × 1080 (two stripes at one altitude), cut cloud 1 at
 * M0's left edge, and stood cloud 0 behind K2's spindle tops. These rows were chosen by
 * projecting every (x0 step 20, y step 20, z step 100, w step 10) through the real keys:
 *   - K0 at 1280 × 800, 1366 × 768, 1440 × 900, 1920 × 1080, dolly 1 and 0.97, T 0 and 2.4:
 *     clouds 1 and 2 wholly in frame (16 px clear of every edge, clear of the printer), cloud
 *     0 wholly out; 1 and 2 differ by >= 120 CSS px in height (cloud 2 high right, cloud 1 low
 *     left) and the short one is <= 0.48 of the long one's length, at every artboard;
 *   - M0 at 390 × 844, T 0: cloud 2 wholly in (>= 24 px clear), clouds 0 and 1 wholly out;
 *   - K2, K3, K5 and K7 across their holds (T, pan, tilt and dolly of each hold's ends), at
 *     the same four artboards: no cloud within 16 px of a spindle's top half (y 30–63, the
 *     top slips and the tip);
 *   - cloud 1's lower edge at >= 6.3° elevation from K0's eye, where the sky as drawn is
 *     L* >= 88 and the shade's dL* >= 5 holds with margin; every cloud >= 5° off the sun;
 *   - <= 0.45 CSS px per 0.25 path-s of drift at K0 1440 × 900 (the 0.48 px motion bound).
 * All within DESIGN §1.5's 60–90 m length and y 120–200 m, and none reaches the wrap seam
 * before T 1233 (cloud 2's `cloudWrapT`).
 */
export const CLOUD_TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
  [-620, 120, -1500, 90],
  [-360, 200, -1500, 60],
  [60, 200, -1100, 90],
];
/**
 * Each cloud's curl (CLOUD_CURL), authored with its placement: the two K0 clouds curl their
 * OUTER ends (cloud 1 its left, cloud 2 its right) by different amounts, so the pair reads as
 * two torn slips and not one shape stamped twice. A seeded draw put every curl on the right.
 */
export const CLOUD_CURLS: ReadonlyArray<{ end: -1 | 1; deg: number }> = [
  { end: 1, deg: 12 },
  { end: -1, deg: 14 },
  { end: 1, deg: 9 },
];
/**
 * One torn end of every cloud CURLS, as a receipt's free end does: the last `span` of the
 * strip's length bends up along a circular arc whose tangent turns `deg` degrees by the tip
 * (art direction POLISH "cloud curl", 8–15° over the last 15 %). Which end, and how far, are
 * authored per shipped cloud (CLOUD_CURLS); any other outline takes them from a seeded stream
 * of its own, so the outline before the bend is unchanged either way.
 * It is a bend IN the strip's plane (a silhouette), not a 3D roll or twist, because the
 * brief's "sliver of the lit face" cannot be drawn at K0 by any 8–15° turn: K0's sun (az −13°
 * since ERRATA 21:26, el 10°) is behind the clouds (front face · sun = −0.960), and a face must
 * turn >= asin(0.960) = 73.7° from the strip's front before it is lit (at the 1b-b az −18° it
 * was 69.5°, which a sphere sweep of normals at 0.25° × 0.5° confirmed for clouds 1 and 2). A 3D curl of 8–15° would draw in the
 * same explicit shade as the rest of the strip, i.e. change nothing; the in-plane bend at least
 * gives the torn end the lift of a curling receipt.
 */
export const CLOUD_CURL = { deg: [8, 15] as const, span: 0.15 } as const;

/**
 * Bend the outline's `end` (−1 left, +1 right) up through `deg` over the last `span × w`:
 * every point past the pivot is mapped onto a circular arc of curvature deg/(span·w) whose
 * centre stands above the pivot, keeping its distance along the strip and its offset from the
 * centre line. Points before the pivot are untouched, so the bend is C1 at the pivot.
 */
export function curlOutline(pts: Array<[number, number]>, w: number, end: -1 | 1, deg: number): Array<[number, number]> {
  const L = CLOUD_CURL.span * w;
  const theta = (deg * Math.PI) / 180;
  const R = L / theta;
  const xp = end * (w / 2 - L);
  return pts.map(([x, y]) => {
    const d = end * (x - xp);
    if (d <= 0) return [x, y];
    const a = d / R;
    return [xp + end * (R - y) * Math.sin(a), R - (R - y) * Math.cos(a)];
  });
}

/** Which end of a cloud curls and by how much: its own stream, so the tear is unchanged. */
export function cloudCurl(seed: number): { end: -1 | 1; deg: number } {
  const rnd = lcg(seed ^ 0xc0e1);
  const end: -1 | 1 = rnd() < 0.5 ? -1 : 1;
  return { end, deg: CLOUD_CURL.deg[0] + (CLOUD_CURL.deg[1] - CLOUD_CURL.deg[0]) * rnd() };
}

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
 * 120 synthetic daily closes, NOT a recorded price history, from one fixed seed, so the P0 ridge
 * is identical in every still and in every owner's gate. The live SOL-PERP series is the P1
 * easter egg and arrives as `IntroData.ridge` (§5.8), which `createHorizon` prefers whenever it
 * is non-empty.
 *
 * Drawn to RIDGE_STEP's slope floor (see there): alternating up and down LEGS, each either STEEP
 * (one move of 0.45–0.68 of the range: a pump or a crash day) or SLOW (2–4 moves, the two end
 * moves >= 0.22 and the inner ones 0.15–0.26), with no two slow legs adjacent, so every turn of
 * the chart has a steep side. Each leg's far end is drawn first, inside the band and leaving the
 * next leg its minimum room (a peak at >= 0.48, a trough at <= 0.52), then the moves are dealt
 * from it; a slow leg longer than the room allows becomes a steep one. The unit series is then
 * written as closes on a 128–196 scale, and `normaliseRidge` gives back exactly the unit series
 * (both ends are reached), so the floor survives the min-max.
 */
export const RIDGE_SEED: readonly number[] = (() => {
  const rnd = lcg(HORIZON_SEED);
  const { min, slowEnd, slow, steep } = RIDGE_STEP;
  /** A leg's far end leaves the next leg (the other way) at least this much room. */
  const NEXT = 0.48;
  const lowest = (n: number) => (n === 1 ? steep[0] : 2 * slowEnd + (n - 2) * min);
  const highest = (n: number) => (n === 1 ? steep[1] : n * slow[1]);
  const moves: number[] = [];
  let u = 0.5;
  let dir = rnd() < 0.5 ? 1 : -1;
  let prevSlow = false;
  while (moves.length < RIDGE_SAMPLES - 1) {
    const room = dir > 0 ? 1 - u : u;
    const need = dir > 0 ? NEXT - u : u - (1 - NEXT);
    const fits = (n: number) => Math.max(lowest(n), need) <= Math.min(highest(n), room);
    // A slow leg only after a steep one; 2–4 moves, whichever fit the room.
    let n = 1;
    if (!prevSlow && rnd() < 0.68) {
      const ok = [2, 3, 4].filter(fits);
      if (ok.length > 0) n = ok[Math.floor(rnd() * ok.length)];
    }
    const lo = Math.max(lowest(n), need);
    const hi = Math.min(highest(n), room);
    const size = lo + (hi - lo) * rnd();
    const leg: number[] = [];
    if (n === 1) leg.push(size);
    else {
      for (let k = 0; k < n; k += 1) leg.push(k === 0 || k === n - 1 ? slowEnd : min);
      let rest = size - lowest(n);
      for (let pass = 0; pass < 3 * n && rest > 1e-12; pass += 1) {
        const k = Math.floor(rnd() * n);
        const add = Math.min(rest, slow[1] - leg[k]) * (0.35 + 0.65 * rnd());
        leg[k] += add;
        rest -= add;
      }
      for (let k = 0; k < n && rest > 1e-12; k += 1) {
        const add = Math.min(rest, slow[1] - leg[k]);
        leg[k] += add;
        rest -= add;
      }
    }
    for (const m of leg) {
      if (moves.length >= RIDGE_SAMPLES - 1) break;
      moves.push(dir * m);
      u += dir * m;
    }
    prevSlow = n > 1;
    dir = -dir;
  }
  const unit = [0.5];
  for (const m of moves) unit.push(unit[unit.length - 1] + m);
  const lo = Math.min(...unit);
  const hi = Math.max(...unit);
  return unit.map((v) => 128 + 68 * ((v - lo) / (hi - lo)));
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
  /** Arc angle of every edge vertex, ascending: one vertex per close. */
  theta: number[];
  /** Height of every edge vertex, metres. */
  y: number[];
  /** The straight line through the closes at that vertex — equal to `y`: there is no deckle. */
  line: number[];
  /** Index into theta/y of close i, for i in 0..n-1 (the identity). */
  closeAt: number[];
}

/**
 * ONE ridge's top edge: PIECEWISE-LINEAR through its closes — the series as a LINE chart
 * (ERRATA 2026-12-03 18:18) and nothing else (21:27 drops the deckle). One vertex per close, at
 * the close's own arc angle and height; between two closes the ring is one flat quad, so the
 * edge there is the straight chord joining them, which projects to a straight segment.
 *
 * PURE in (R, heights): R does not move a vertex (the ring places them) and is kept so a caller
 * reads which ring an edge belongs to.
 */
export function ridgeEdge(R: number, heights: readonly number[]): RidgeEdge {
  void R;
  const n = heights.length;
  const theta: number[] = [];
  for (let i = 0; i < n; i += 1) theta.push(closeTheta(i, n));
  return { theta, y: [...heights], line: [...heights], closeAt: theta.map((_, i) => i) };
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
export function cloudOutline(
  w: number, seed: number, curl: { end: -1 | 1; deg: number } = cloudCurl(seed),
): Array<[number, number]> {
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
  return curlOutline(out, w, curl.end, curl.deg);
}

/**
 * The three clouds as ONE draw: each cloud's outline extruded `CLOUD.d`, concatenated into a
 * single non-indexed geometry. Positions are rewritten per `setTime` (3 × ~480 vertices),
 * which keeps three DIFFERENT outlines on one draw call — an InstancedMesh would force one
 * shared outline scaled in x, which is exactly what flattened the 1b-b tear into bars.
 */
function cloudGeometry(rows: Array<{ w: number; seed: number; curl: { end: -1 | 1; deg: number } }>): {
  geo: THREE.BufferGeometry; local: Float32Array; ranges: Array<[number, number]>;
} {
  const parts = rows.map((r) => {
    const s = new THREE.Shape();
    const pts = cloudOutline(r.w, r.seed, r.curl);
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
 * The 5 silos' end-cap spirals, as ONE merged `LineSegments2`: an Archimedean spiral of
 * SILO_SPIRAL.turns on each +Z cap, from r 13.6 in to r 3.0, just outside the core tube. One
 * draw for all five. Each roll starts its wind at its own seeded angle so no two read as
 * stamped from one die.
 *
 * The line is the outline ink HAZED like every other horizon surface (art direction 1b-b-r):
 * `mix(outline, sky.hor, hazeAt(d))` at the hero roll's 422.6 m — L* 63.3 as drawn. The 1b-b
 * spiral was unhazed outline ink, L* 45 as drawn: the darkest mark in the whole background
 * pass, on an object half a kilometre away.
 */
export function siloSpiralColor(): THREE.Color {
  const [x, z] = SILO_TABLE[0];
  return new THREE.Color(OUTLINE_HEX).lerp(new THREE.Color(SKY.hor), hazeAt(Math.hypot(x, z)));
}

function siloSpirals(places: Array<{ x: number; y: number; z: number }>, rnd: () => number): THREE.Object3D {
  const { rOut, rIn, turns } = SILO_SPIRAL;
  // 72 steps a turn: the hero roll's cap is ~190 CSS px across at 1440, so a step is < 3 px.
  const steps = turns * 72;
  const pts: number[] = [];
  for (const p of places) {
    const zc = p.z + SILO.len / 2 + 0.06;
    const a0 = rnd() * Math.PI * 2;
    let px = 0; let py = 0;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = a0 + u * turns * Math.PI * 2;
      const r = rOut - (rOut - rIn) * u;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (i > 0) pts.push(px, py, zc, x, y, zc);
      px = x; py = y;
    }
  }
  const geo = new LineSegmentsGeometry();
  geo.setPositions(pts);
  const mesh = new LineSegments2(geo, outlineMaterial(WIDTH.slip, `#${siloSpiralColor().getHexString()}`));
  mesh.name = 'horizon.siloSpirals';
  mesh.computeLineDistances();
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  return mesh;
}

/**
 * Concatenate indexed geometries into ONE indexed geometry with one draw GROUP per entry of
 * `groups` (each a list of parts sharing a material index). Position and normal only: every
 * horizon surface is unlit, so nothing reads a uv.
 */
function mergeGrouped(groups: THREE.BufferGeometry[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const out = new THREE.BufferGeometry();
  groups.forEach((parts, mi) => {
    const start = idx.length;
    for (const g of parts) {
      const base = pos.length / 3;
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      for (let k = 0; k < p.count; k += 1) {
        pos.push(p.getX(k), p.getY(k), p.getZ(k));
        nor.push(n.getX(k), n.getY(k), n.getZ(k));
      }
      if (g.index) for (let k = 0; k < g.index.count; k += 1) idx.push(base + g.index.getX(k));
      else for (let k = 0; k < p.count; k += 1) idx.push(base + k);
      g.dispose();
    }
    out.addGroup(start, idx.length - start, mi);
  });
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

/**
 * One thermal roll lying on its side, axis along Z, as TWO draw groups: group 0 is the body
 * (the curved side, open-ended) plus the core tube's end disc r 2.6, 3 cm proud of the cap;
 * group 1 is the +Z cap. The −Z cap faces away from every key in the piece and is not built.
 */
function siloGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(SILO.r, SILO.r, SILO.len, 64, 1, true);
  body.rotateX(Math.PI / 2);                       // +Y end → +Z
  const core = new THREE.CircleGeometry(SILO_CORE_R, 48);
  core.translate(0, 0, SILO.len / 2 + 0.03);
  const cap = new THREE.CircleGeometry(SILO.r, 64);
  cap.translate(0, 0, SILO.len / 2);
  return mergeGrouped([[body, core], [cap]]);
}

/**
 * One receipt spindle as ONE geometry (one material, so the three are one instanced draw):
 * the base disc, the pin, and the 3 m taper to a point. Origin at the base centre, +Y up.
 */
function spindleGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(SPINDLE_BASE.r, SPINDLE_BASE.r, SPINDLE_BASE.h, 24, 1, false);
  base.translate(0, SPINDLE_BASE.h / 2, 0);
  const pinH = SPINDLE.h - SPINDLE_TIP - SPINDLE_BASE.h;
  const pin = new THREE.CylinderGeometry(SPINDLE.r, SPINDLE.r, pinH, 8, 1, true);
  pin.translate(0, SPINDLE_BASE.h + pinH / 2, 0);
  const tip = new THREE.ConeGeometry(SPINDLE.r, SPINDLE_TIP, 8, 1, true);
  tip.translate(0, SPINDLE.h - SPINDLE_TIP / 2, 0);
  const g = mergeGrouped([[base, pin, tip]]);
  g.clearGroups();
  return g;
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
  // Both rings take the SAME series on their own height bands, each rotated by its own
  // shift: see RIDGE_BACK_SHIFT for why 54 and 99.
  const frontH = unit.map((_, i) => {
    const u = unit[(i + RIDGE_FRONT_SHIFT) % RIDGE_SAMPLES];
    return RIDGE.front.lo + (RIDGE.front.hi - RIDGE.front.lo) * u;
  });
  const backH = unit.map((_, i) => {
    const u = unit[(i + RIDGE_BACK_SHIFT) % RIDGE_SAMPLES];
    return RIDGE.back.lo + (RIDGE.back.hi - RIDGE.back.lo) * u;
  });
  const edges: Record<RidgeId, RidgeEdge> = {
    front: ridgeEdge(RIDGE.front.R, frontH),
    back: ridgeEdge(RIDGE.back.R, backH),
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
  const siloPlaces = SILO_TABLE.map(([x, z]) => ({ x, y: SILO.r - SILO_SINK, z }));
  // 64 sides: the hero cap is ~190 CSS px across at 1440, and a 16-gon's facets read on the
  // silhouette as a low-poly blockout. Axis along Z, cap toward +Z: see the header.
  const siloGeo = siloGeometry();
  const siloHaze = hazeAt(Math.hypot(SILO_TABLE[0][0], SILO_TABLE[0][1]));
  const siloTone = (hex: string) => ({
    lit: new THREE.Color(hex).lerp(new THREE.Color(SKY.hor), siloHaze),
    unlit: true,
    bite: BITE.structure,
    grain: HORIZON_GRAIN,
    stipple: false,
    receiveShadow: false,
  });
  // Two materials on the two groups: one extra background draw, 9 in all — §9.3's cap.
  const siloMats = [m.make(siloTone(SILO_BODY)), m.make(siloTone(SILO_CAP))];
  const silos = new THREE.InstancedMesh(siloGeo, siloMats, SILO.count);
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

  const spirals = siloSpirals(siloPlaces, rnd);
  root.add(spirals);

  // --- 3 receipt spindles --------------------------------------------------
  const spinPlaces = SPINDLE_TABLE.map(([x, z]) => ({ x, z }));
  const pinGeo = spindleGeometry();
  const spinMean = SPINDLE.near + (SPINDLE.far - SPINDLE.near) / 2;
  const spinHaze = hazeAt(spinMean);
  // The spike is the hero spike's material seen from its shade side — the world ink — hazed by
  // §1.5 at the spindles' mean 375 m: L* 63 as drawn, >= 7.7 L* off every surface behind it
  // (sky 86–90, ridgeFront 79.6, ridgeBack 70.8), so pin, taper and base read as one object.
  // The 1b-b pin was `#D8D3CC` hazed to the sky's own value and vanished, leaving the slips.
  const pinMat = m.make({
    lit: new THREE.Color(SPINDLE_INK).lerp(new THREE.Color(SKY.hor), spinHaze),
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
    spinPlaces.forEach((p, i) => pins.setMatrixAt(i, mx.makeTranslation(p.x, 0, p.z)));
    pins.instanceMatrix.needsUpdate = true;
  }
  root.add(pins);
  disposables.push({ dispose: () => { pinGeo.dispose(); pins.dispose(); } });

  // The impaled slips: paper seen from below, hazed and unlit like every other horizon surface.
  // 4 per spindle, one instanced draw for all twelve. 14 × 10 m, 0.15 m thick.
  const slipGeo = new THREE.BoxGeometry(14, 0.15, 10);
  const slipMat = m.make({
    lit: new THREE.Color(SPINDLE_SLIP).lerp(new THREE.Color(SKY.hor), spinHaze),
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
    const qy = new THREE.Quaternion();
    const qx = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const Y = new THREE.Vector3(0, 1, 0);
    const X = new THREE.Vector3(1, 0, 0);
    const srnd = lcg(0x53504b45);                 // §1.3's spike seed, mulberry → lcg
    let k = 0;
    for (const p of spinPlaces) {
      for (let j = 0; j < SPINDLE.slips; j += 1) {
        // §1.3's stacking law at ×4: the hero's y 0.45 + 0.42·i becomes a 12.5 m pitch here.
        const y = 8 + j * 12.5;
        const yaw = 18 * j + (srnd() - 0.5) * 14;
        const pitch = -8 - 2 * j;
        qy.setFromAxisAngle(Y, (yaw * Math.PI) / 180);
        qx.setFromAxisAngle(X, (pitch * Math.PI) / 180);
        mx.compose(new THREE.Vector3(p.x, y, p.z), qy.clone().multiply(qx), one);
        slips.setMatrixAt(k, mx);
        k += 1;
      }
    }
    slips.instanceMatrix.needsUpdate = true;
  }
  root.add(slips);
  disposables.push({ dispose: () => { slipGeo.dispose(); slips.dispose(); } });

  // --- 3 clouds ------------------------------------------------------------
  interface CloudRow {
    i: number; x0: number; y: number; z: number; w: number; x: number; seed: number;
    curl: { end: -1 | 1; deg: number };
  }
  const cloudRows: CloudRow[] = [];
  CLOUD_TABLE.forEach(([x0, y, z, w], i) => {
    // See CLOUD_TABLE for how each row was chosen; the seeds are the 1b-b ones, by index.
    cloudRows.push({ i, x0, y, z, w, x: 0, seed: HORIZON_SEED ^ (0xc10 + i * 0x101), curl: CLOUD_CURLS[i] });
  });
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
      // 9 draws: sky, two ridges, silo bodies + caps, silo spirals, spindles, slips, clouds.
      return { T: currentT, day, draws: 9, triangles: triangles() };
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
