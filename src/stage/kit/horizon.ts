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
 * K4 spur    ERRATA 2026-12-05 05:15 / 10:40: a third, nearer ring segment, R 400 over θ 55–92°,
 *            h −4.5–6.5 m, the same series as a line chart in `ridgeBack` hazed at its radius, its
 *            foot a skirt of flat stepped paper tones down to `groundFar`. Seen only while K4 is the
 *            key; drawn IN the back ring's draw (vertex colours), so the background pass stays at
 *            9. See SPUR
 * K4 hill    ERRATA 2026-12-05 10:40: a hatched paper foothill on the plain under the spur, in the
 *            MAIN scene (the plain draws over the background pass), carried by the old roads'
 *            root. See FOOTHILL
 * Silos      3 thermal rolls, r 15 x 25, at 380-800 m from the origin from a FIXED TABLE (one in
 *            the K0 frame, yawed 25° so its side reads), sunk 3 m, two-tone (body `stub`, cap
 *            paper-violet), each cap wound with an 8-turn hazed spiral around a core tube; rim,
 *            core mouth and the sheet's free end ruled in the same line draw (ERRATA 12-04
 *            04:41). ERRATA 2026-12-04 22:20 cut §1.5's five to three and re-read its band
 * Spindles   3 at 250-500 m: 34 m SPIKES (base disc, pin, 3 m taper) in hazed world ink, 9
 *            impaled slips each piled 2 m apart by §1.3's spike law, rimmed and scored in the
 *            pin's ink (ERRATA 12-04 01:18 e: was a 60 m mast with 4 slips 12.5 m apart)
 * Clouds     3 torn-receipt clouds 60-90 x 6 x 0.5 m, `cloud` #F2EFF6 / explicit shade
 *            #D2C9E3 (ERRATA 18:20: a paper-family violet on the world ink's hue axis, was
 *            #848286), each a slit-edged strip with TORN ends, a lit cut edge and two folds
 *            (ERRATA 12-04 04:41), y 120-200, drifting +X at 0.6 m per path-s through a
 *            mod() wrap over 1600 m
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
 * spindles 1 + spindle slips 1 + clouds 1 = 9 (the K4 spur rides in ridgeBack's one draw, by
 * vertex colour; see SPUR). The silos' two tones are one InstancedMesh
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
 * THE SLOPE FLOOR — what replaces the deckle (ERRATA 2026-12-03 21:27, kept by 2026-12-04 01:14).
 *
 * 21:27 drops 18:18's torn deckle: a <= 0.4 m tear at 700–900 m is ~2 CSS px, pinking shears at
 * dpr 2 and twinkle at dpr 1 under the hero dolly (kitC2's art director: 92 edge-row moves and
 * 15 sign reversals across 240 columns). The ridges are scissor-cut card, and the top edge is
 * the line chart and nothing else (01:15: the drop stands). 21:27 keeps the 8 CSS px flat-run
 * rule and moves it onto the chart's OWN segments, excluding real flat closes (two equal
 * consecutive closes).
 *
 * A clean straight segment still rasterises in steps. Graded by the 50 %-coverage edge, a
 * segment of screen slope s holds one row for 1 / s device px, so at dpr 1 (the binding case:
 * at dpr 2 a run is half as many CSS px) a non-flat segment passes only if s >= 1/8. At an
 * EXTREMUM the two segments share their top (or bottom) row and the run is up to
 * 1 / s_left + 1 / s_right. The 1b-b random walk (±3.1 % a day) put 13 of the 14 front segments
 * in K0's frame under 1/8 (runs of 10–33 px) and one at 0.002 — a 450 px "flat" — once the deckle
 * stopped hiding them (kitC3/seg-1440.txt). So the P0 series is drawn to a floor instead.
 *
 * At K0 a close-to-close segment's screen slope is ~1.05 x |du| on the front ring and ~1.17 x
 * |du| on the back (du the move as a fraction of the series' range; the ratio holds at every
 * artboard, and the 16:9 lens scales rise and run alike). The floor is two numbers, both
 * fractions of the range, and it binds every move of the series, the wrap from close 119 back to
 * close 0 included (both rings draw it):
 *   - `min`: no move is under 0.15, so a segment that continues the same way holds a row for
 *     <= 1 / (1.05 x 0.15) = 6.3 px;
 *   - `apex`: at every turn 1 / |in| + 1 / |out| <= 1 / 0.45 + 1 / 0.22 = 6.77, a run of
 *     <= 6.5 px at the apex. 21:27's series met it with one steep move (>= 0.45) beside one slow
 *     one (>= 0.22) at every turn, which is what made it a saw; 01:14's series meets the same
 *     bound with any pair that satisfies it (0.30 beside 0.30 does).
 * horizon.test.ts grades the floor on the table and through the K0 camera at all four artboards
 * x dolly 1 / 0.97 (and the 16:9 lens at k 1.095 and 1.155).
 *
 * WHAT THE FLOOR DOES NOT BUY (the kitC3 verifier's correction). The 4x MSAA resolve moves a
 * column's sub-pixel edge in quarters, and kitC3 counted a sub-pixel reversal only past 0.26 of
 * a pixel, which cannot see one sample stepping back. Graded at 0.10 on the two rings alone
 * (main scene and every other horizon prop hidden, so nothing but sky lies in the rows read)
 * over the hero dolly's 31 steps from 1.000 to 0.970, the 01:14 series is NOT monotone in every
 * column: 3–6 columns of the front ring and 0–2 of the back turn round at dpr 1 (1280, 1366,
 * 1440 and 1920 wide), 9 and 3 at 1440 x 900 dpr 2, each ONCE, each at a close — the apex of a
 * crest or valley passing through its column. No column reverses twice (the kitC3 series had one
 * sample toggling up to 8 times in a column, 145 reversals in 35 columns at 1366), and the
 * 50 %-coverage row itself reverses in at most 4 columns of 2 592. That residue is the geometry
 * of an apex under a dolly, not the deckle's twinkle; it is not zero.
 *
 * `IntroData.ridge` (the P1 easter egg) is drawn as it arrives: real daily closes are not built
 * to this floor, and nothing here rewrites them.
 */
export const RIDGE_STEP = {
  /** No close-to-close move is smaller than this fraction of the series' range. */
  min: 0.15,
  /** At every turn, 1 / |move in| + 1 / |move out| is at most this (1 / 0.45 + 1 / 0.22 = 6.77). */
  apex: 1 / 0.45 + 1 / 0.22,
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
 * Both shifts were re-picked for ERRATA 2026-12-04 01:14's series (21:27's pair, front 54 and
 * back 99, leaves the new front crest above the back ring in only 145 columns of its worst K0
 * frame, in one stretch). Every (front, back) pair, 14 280 of them, was projected through K0 at
 * 1280 × 800, 1366 × 768, 1440 × 900 and 1920 × 1080, at dolly 1 and 0.97, with the 16:9 hero
 * lens at k 1.095 and at ERRATA 21:16's 1.155 and without the lens (20 frames). (29, 78) keeps
 * the front crest above the back ring in >= 594 columns of every one of those frames, in three
 * separate stretches, never lets the two crests run within 3 px of each other for more than
 * 12 px (a tangent pair reads as one ridge), and reads the two rings 49 closes apart, so no
 * frame shows the same stretch of the chart twice. Of the pairs that cleared 550 columns and
 * 12 px with the rings >= 30 closes apart, three were rendered at 1440 × 900 and viewed:
 * (35, 118), (60, 15) and (29, 78); the last shows a rise, a pullback and a higher high on the
 * back ring beside the printer, which is the chart reading 01:14 asks for.
 */
export const RIDGE_BACK_SHIFT = 78;
/**
 * The front ring reads the series rotated by this many closes too; see RIDGE_BACK_SHIFT for
 * the search. The 1b-b reason for a front shift at all, a close-to-close run within ±1.5° of
 * level long enough to read as a ruled line (141 CSS px at shift 0 on the 1b-b walk), cannot
 * recur on a series drawn to the slope floor at any shift: every segment's screen slope is
 * >= 0.15 (8.5°).
 */
export const RIDGE_FRONT_SHIFT = 29;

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

/**
 * DESIGN §1.5's silos, r 15 × 25, as amended by ERRATA 2026-12-04 22:20 twice: THREE rolls, not
 * five ("roll rows 2 and 4, which appear in no frame ... are deleted: three rolls dress the
 * intro"), and the band is 380–800 m read ONE way for every row, the horizontal distance from the
 * origin ("amends §1.5's 380–620 m, written for |z|").
 */
export const SILO = { count: 3, r: 15, len: 25, near: 380, far: 800 } as const;
/**
 * Every silo is SUNK 3 m (art direction, 1b-b-r): the ground plane ends 300 m out and the
 * silos stand at 410–600 m, so a roll resting at y 0 floated on a 3.5–7 CSS px sliver of ridge
 * skirt at K0. From K0's eye (y 2.7) the ground's far edge sits at −0.39° and a 3 m-sunk base
 * at 524 m at −0.62°, so the land line covers the foot at every key eye.
 */
export const SILO_SINK = 3;
/**
 * THE FIXED PLACEMENT TABLE (art direction 1b-b-r, replacing the seeded scatter that put two
 * rolls into the K0 frame as one blob beside the Caller). Each row is (x, z) in metres, and every
 * row stands 380–800 m from the origin (THE DISTANCE READING, at the end of these notes). Chosen
 * by `scratchpad/kitC2p/silo-search2.mjs`, which projects every roll
 * through K0 (×1.00 and ×0.97 dolly), K2, K3, K5, K7 at 1440 × 900, 1920 × 1080, 1366 × 768 and
 * 1280 × 800 and through M0 at 375–430 px wide, and rejects any layout where:
 *   - more than ONE roll is in the K0 frame, or that one is within 4 cells + 40 px of a frame
 *     edge or within 40 px of the printer's silhouette;
 *   - a roll is cut by any frame edge (24 px margin) — this is also the M0 rule;
 *   - a roll is partly behind the printer at K2, K3 or K5 (it must clear the printer's
 *     silhouette by >= 40 CSS px or sit wholly behind it);
 *   - two rolls overlap or touch (< 20 px) in any frame.
 * Row 0 is the HERO roll: the one roll in the K0 frame, right of K0's look line (CSS x 1119–1287
 * at 1440 × 900 since kitA6), clear of the Caller at −11.1° and 172 px clear of the printer. It
 * sits wholly behind the printer at M0 and at cam4's K2. Rows 1 and 2 are out of the K0 frame.
 * The table had five rows until kitA6; the two it lost are in the last notes.
 *
 * ROW 0 YAWS 25° (kitA6, ERRATA 2026-12-04 22:20: "the hero paper roll yaws 20–30° so its side
 * reads at V 0"). Square to +Z the K0 eye saw the cap 3.6° off its normal, a flat disc of spiral
 * that read as a target. Turned +25° about +Y (SILO_YAW_DEG) the cap faces 28.6° off the eye and
 * the roll's −X flank shows beside it, with the sheet's free end (SILO_SHEET_DEG 152°, on that
 * flank) ruled back along it. +25° and not −25°: −25° shows the +X flank, where no sheet end is
 * ruled, and turns the cap only 21.4° off the eye. The turn widens the roll on screen by 30 CSS px
 * (1440 × 900: x 1132–1300 at the old (55.1, −617.5)) and its right rim then peeked 0.55 CSS px
 * past the printer at M0, so the row moved 3 m WEST, to (52.1, −617.5): 619.7 m out, the M0 inset
 * back to 3.7 CSS px (3.8 square), K0 x 1119–1287, 153 px from the frame's right edge. 3 m and not
 * more because cam4's K2 hides this roll behind the printer's left edge: at 3 m the key pose keeps
 * it 10.9 px inside that edge at 1280 and 1366, 12.3 at 1440, 15.4 at 1920 (4 m left 8.8). Numbers
 * from the camera-free projection `horizon.test.ts` runs (both rims, 64 points each).
 *
 * ROW 0 WAS MOVED BACK in the kitC4 polish, from (46.7, −420.0) to (52.2, −498.5): ×1.15 along
 * the ray from K0's eye (10.10, 2.70, 103.26), so it stands on the same screen column at K0. At
 * 420 m its top edge lay ALONG the front ridge's crest for 90 px at 1440 × 900 — 0.7 px under
 * the ridge line at x 1200, 6 px at the apex (x 1242, ridge y 523, roll y 529) and 6 px at
 * x 1290 — so the roll and the hill read as one outline. At 498.5 m its top is at y 549: 26 px
 * under the apex, and the roll stands in front of the hill's face. It is in and out of the same
 * frames as before at every dumped camera of both key sets.
 *
 * ROW 0 WAS MOVED AGAIN in kitC4 polish 2, from (52.2, −498.5) to (55.1, −617.5): 620.0 m out at
 * 5.10° right of −Z. At 498.5 m M0 (390 × 844, T 0–2.4) showed 10 CSS px of the roll's spiral past
 * the printer's right edge (407 px of it rendered, the printer's corner at x 302.6, the roll's right
 * edge at 313.1). M0's eye is 10.1 m left of K0's, so no row on K0's ray can hide behind the
 * printer at M0; this one sits 6 CSS px inside the printer's right edge at every M0 frame of 375,
 * 390 and 430 px wide under both key sets (0 visible px), and at K0 it moves 24 px left and 21 px
 * down (1440 × 900: x 1148–1286, 200 px clear of the printer). Graded on the real silhouettes
 * (`scr/out/kitC4/p2/tools/rollm.mjs`: main-pass masks at every hold of the keys at 80d6cdb and of
 * cam4's at 4c0c145): cam4's K2 hides it wholly behind the printer. The 80d6cdb K2 frame cannot
 * do both: its printer stands 35 px inside the hole's left edge, and any row hidden at M0 shows a
 * slice in that gap there (22 px wide at 1440, where the 498.5 m row showed 4 px).
 *
 * ROW 2 (row 3 until kitA6) WAS MOVED in the kitC4 polish, from (−271.6, −416.8) to (−407.1,
 * −254.4): 480 m out at 302° (−58° from −Z). Where it stood, spindle 0 stood in front of it at K3
 * and K5 (the roll at CSS x 449–575 and the spindle at 448–523 at K3, 1440 × 900) and cam4's K5
 * cut it at the hole's left edge at all four artboards (roll x 375–539, edge at 480).
 * `scr/out/kitC4/p1/tools/search.mjs` projected every (r 380–620 step 10, azimuth step 1°) through
 * the 129 hold cameras of BOTH key sets (the keys at 80d6cdb and cam4's at b8b0cf0: four desktop
 * artboards each, and the mobile ladder) under the rules above. No position is whole and clear at
 * K5 in either key set — the Caller, the desk and the Auditor fill K5's horizon — so the roll now
 * stands where cam4's K3 sees it whole through the gate (x 498–627 at 1440) and mobile M3 sees it
 * whole, and is out of every other hold frame.
 *
 * TWO ROWS WERE DELETED in kitA6 (ERRATA 2026-12-04 22:20: "roll rows 2 and 4, which appear in no
 * frame (192 desktop, 22 mobile, 512 dense), are deleted: three rolls dress the intro"). They stood
 * at (558, −160) and (439, −31), 74° and 86° right of −Z, where the kit5 polish had parked them:
 * no position right of −Z kept them out of K2's window, off spindle 1 / 2's bearing in 2a and whole
 * in some hold (`scr/out/kit5/p4/tools/rolls.mjs`), so they were in no stop's frame at all — 0 of
 * 192 desktop stop frames, 22 mobile and 512 dense ones (kit5's open NIT). Invisible geometry is
 * cut, not kept: the instanced draw stays ONE pair of calls (bodies + caps) and one line draw, and
 * the table is three rows. The camera-free tests that held those two rows clear of the K2 window
 * and the 2a bearings went with them.
 *
 * THE DISTANCE READING (ERRATA 2026-12-04 22:20: "one reading for all five rows, horizontal
 * distance from the origin, band 380–800 m", which amends §1.5's 380–620 m, written for |z|).
 * Until kitA6 this table read rows 0 and 1 by |z| and the rest by the distance from the origin,
 * under which row 1 stood 781.8 m out, past §1.5's 620 m. One reading now holds every row:
 * row 0 619.7 m, row 1 781.8 m, row 2 480.1 m, all inside 380–800, so no row had to move for it.
 */
export const SILO_TABLE: ReadonlyArray<readonly [number, number]> = [
  [52.1, -617.5],
  [-499.6, -601.3],
  [-407.1, -254.4],
];
/**
 * Each row's turn about +Y, degrees, applied about the roll's own centre (instance matrix AND
 * `siloLinePoints`). Row 0, the hero roll, turns +25° so its −X flank reads at K0 (see the table's
 * notes); the other two keep their caps square to +Z, as they were graded.
 */
export const SILO_YAW_DEG: readonly number[] = [25, 0, 0];
/**
 * The roll's two tones (§1.5's "flat two-tone shading", art direction 1b-b-r). The BODY is
 * `stub` #E6E1EC, the paper of every die-cut card in the world; the CAP faces +Z, away from
 * K0's low az −15.4° sun (ERRATA 01:13) exactly as the printer's front does, so it takes a paper-family violet
 * on the world ink's hue axis (CIELAB L* 78.0, C* 14, h 304°). §1.5's haze at the hero roll's
 * 422.6 m (0.375 toward `sky.hor`) draws them at L* 91.5 and 84.4: both in the paper family,
 * and the cap 4.8 L* off ridgeFront as drawn (79.6).
 */
export const SILO_BODY = '#E6E1EC';
/**
 * The distance the rolls' haze is taken at, metres: the hero roll's 422.6 m as first placed. The
 * rolls' tones as drawn (body L* 91.5, cap 84.4, line 63.3) were solved and graded at this haze,
 * so it stays where it was when the hero roll moved back to 501 m (kitC4 polish) and to 620 m
 * (polish 2) and to 619.7 m (kitA6): moving a roll does not repaint the others.
 */
export const SILO_HAZE_M = Math.hypot(46.7, 420.0);
export const SILO_CAP = '#C6BDD6';
/** The roll's core tube, in the body tone, inside the spiral: what makes it a roll of paper. */
export const SILO_CORE_R = 2.6;
/** The wound paper: an Archimedean spiral from r 13.6 in to r 3.0 over this many turns. */
export const SILO_SPIRAL = { rOut: 13.6, rIn: 3.0, turns: 8 } as const;
/**
 * DESIGN §1.5's 3 spindles at 250–500 m, SHORTENED and given a receipt spike's pile (ERRATA
 * 2026-12-04 01:18 (e): "spindles reading as masts from 30 m or more: shorten, or give them a
 * receipt-spike head"). The 1b-b spindle was a 60 m pin with 4 slips 12.5 m apart, each pitched
 * to show its face: a mast with four yards. The first kitC4 spindle was 34 m with nine FLAT
 * slips 2 m apart; a flat slip 0.15 m thick seen from 2° below is a line, so it still read as a
 * mast with yards. It is now 24 m to the point — under the ruling's 30 — with nine FOLDED slips
 * 1.25 m apart on its lower two thirds and a bare pin above them, which is the hero spike's own
 * silhouette (§1.3: 25 slips on the lower 70 % of a 15 m pin).
 */
export const SPINDLE = { count: 3, h: 24, r: 0.45, near: 250, far: 500, slips: 9 } as const;
/**
 * The spindles' (x, z). Row 1 is the 1b-b seeded draw's and stands right of the printer at K2.
 * ROWS 0 AND 2 WERE MOVED in the kitC4 polish. Where they stood — (−175.76, −250) and (−292.9,
 * −500) — row 0 stood in front of silo 3 at K3 and K5 and row 2's pin rose from behind the
 * Auditor's hat at K5. `scr/out/kitC4/p1/tools/search.mjs` projected every (r 250–500 step 10,
 * azimuth step 1°) through the 129 hold cameras of both key sets (see SILO_TABLE) and kept only
 * positions that are, at every hold: wholly inside the hole (16 px) or wholly out of it; >= 24 px
 * clear of every roll, figure and the desk; clear of the printer's silhouette or wholly behind
 * it; clear of the clouds; and out of the K0, K7 and M0 frames. No position is whole and clear
 * at K5, or at K3 under the 80d6cdb keys. So:
 *   - row 0 (400 m at 288°) stands where cam4's K3 sees it whole through the gate, left of the
 *     stamp (CSS x 125–204 at 1440 × 900), 294 px left of silo 3, and where mobile M3 sees it;
 *   - row 2 (430 m at 44°) is in NO hold frame of either key set: it passes behind the printer
 *     on the travels, 9° right of row 1.
 * None is in the K0, K7 or M0 frame.
 */
export const SPINDLE_TABLE: ReadonlyArray<readonly [number, number]> = [
  [-380.4, -123.6],
  [261.68, -375],
  [298.7, -309.3],
];
/** Each spindle turned about its pin, degrees, so the three piles are not one die stamped thrice. */
export const SPINDLE_YAW: readonly number[] = [0, 137, 251];
/**
 * Each spindle is a SPIKE: a base disc r 4.8 × 1.2 (the hero's r 1.2 × 0.3 at ×4), the pin, and
 * a 2.5 m taper to a point.
 */
export const SPINDLE_BASE = { r: 4.8, h: 1.2 } as const;
export const SPINDLE_TIP = 2.5;
/**
 * The pile. A slip is a card 7.5 m deep and 0.15 m thick, pushed down over the pin and FOLDED
 * over it: a flat middle panel `mid` long with the pin through its centre and, either side, a
 * wing `wing` long hanging `fold` degrees below it. A wing's end hangs 2.28 m under the middle,
 * so from eye height a slip shows 2.3 m of paper where a flat one showed its 0.15 m edge, and
 * with the slips 1.25 m apart every wing hangs past the slip below it: the nine read as one
 * pile of paper. The first at y 4.6, by §1.3's spike law: yaw 18°·j ± 7° (seeded), pitch about X
 * −6° − 1°·j. The farthest corner is 8.54 m from the pin, inside the 1b-b slip's 8.6 m.
 */
export const SPINDLE_PILE = { mid: 6, wing: 5.2, fold: 26, d: 7.5, t: 0.15, y0: 4.6, pitch: 1.25, yawStep: 18, yawJitter: 7, tilt0: -6, tiltStep: -1 } as const;
/**
 * ERRATA 2026-12-04 04:41's cut edges and score lines on the slips: every panel of every slip is
 * rimmed along its cut edges by a strip this wide in the PIN's ink and scored along both folds,
 * the strips standing `proud` of both faces. They are boxes merged into the pin's own geometry,
 * so the rims cost no draw: the pin, its base and 90 strips are one instance.
 */
export const SPINDLE_RIM = { w: 0.24, score: 0.16, proud: 0.03 } as const;

/**
 * A folded slip's three panels in the slip's own frame (pin through the origin, +Y up, the
 * slip's length along X): each `len` long, centred at (x, y), turned `rollDeg` about Z, and
 * `outer` says which of its ends is a cut edge (0 for the middle panel, whose ends are folds).
 * Pure.
 */
export function spindleSlipPanels(pile: { mid: number; wing: number; fold: number } = SPINDLE_PILE): Array<{ len: number; x: number; y: number; rollDeg: number; outer: -1 | 0 | 1 }> {
  const f = (pile.fold * Math.PI) / 180;
  const wing = (side: -1 | 1) => ({
    len: pile.wing,
    x: side * (pile.mid / 2 + (pile.wing / 2) * Math.cos(f)),
    y: -(pile.wing / 2) * Math.sin(f),
    rollDeg: -side * pile.fold,
    outer: side,
  });
  return [{ len: pile.mid, x: 0, y: 0, rollDeg: 0, outer: 0 }, wing(1), wing(-1)];
}
/** How far a slip's farthest corner stands from the pin, and how far its wing ends hang, metres. Pure. */
export function spindleSlipExtent(pile: { mid: number; wing: number; fold: number; d: number } = SPINDLE_PILE): { reach: number; drop: number } {
  const f = (pile.fold * Math.PI) / 180;
  return { reach: Math.hypot(pile.mid / 2 + pile.wing * Math.cos(f), pile.d / 2), drop: pile.wing * Math.sin(f) };
}

/** One spindle's nine slips in its own frame: height on the pin, yaw about it, tilt about X. Pure. */
export function spindleSlipPoses(): Array<{ y: number; yawDeg: number; tiltDeg: number }> {
  const srnd = lcg(0x53504b45);                   // §1.3's spike seed
  const out: Array<{ y: number; yawDeg: number; tiltDeg: number }> = [];
  for (let j = 0; j < SPINDLE.slips; j += 1) {
    out.push({
      y: SPINDLE_PILE.y0 + j * SPINDLE_PILE.pitch,
      yawDeg: SPINDLE_PILE.yawStep * j + (srnd() - 0.5) * 2 * SPINDLE_PILE.yawJitter,
      tiltDeg: SPINDLE_PILE.tilt0 + SPINDLE_PILE.tiltStep * j,
    });
  }
  return out;
}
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
 *     0 wholly out; 1 and 2 differ by >= 113 CSS px in height (cloud 2 high right, cloud 1 low,
 *     left of it) and the short one is <= 0.49 of the long one's length, at every artboard;
 *   - M0 at 390 × 844, T 0: cloud 2 wholly in (>= 24 px clear), cloud 0 wholly out, cloud 1
 *     wholly behind the printer;
 *   - K2, K3, K5 and K7 across their holds (T, pan, tilt and dolly of each hold's ends), at
 *     the same four artboards: no cloud within 16 px of a spindle's top half (y 30–63, the
 *     top slips and the tip);
 *   - cloud 1's lower edge at >= 6.3° elevation from K0's eye, where the sky as drawn is
 *     L* >= 88 and the shade's dL* >= 5 holds with margin; every cloud >= 5° off the sun
 *     (ERRATA 01:13: az −15.4°, el 8.2°);
 *   - <= 0.45 CSS px per 0.25 path-s of drift at K0 1440 × 900 (the 0.48 px motion bound).
 * All within DESIGN §1.5's 60–90 m length and y 120–200 m, and none reaches the wrap seam
 * before T 1425 (cloud 2's `cloudWrapT`).
 *
 * ROW 1 WAS MOVED in the kitC4 polish, from x0 −360 to x0 −110. At −360 its nearest point stood
 * 1.85° from the 01:13 sun's centre, 41 CSS px off the disc at 1440: a line under the sun. It was
 * also cut by the hero-state hole's top edge at 1440 × 900 and 1280 × 800 (cloud y 297–315, edge
 * at 312) and by K5's right hole edge at the same two artboards. `scr/out/kitC4/p1/tools/
 * cloud4.mjs` projected every (x0 step 10, y step 10, z step 50, w 60 / 70) through every camera
 * dumped from the page — the hold ends of every chapter, both key sets (80d6cdb's and cam4's
 * b8b0cf0), four desktop artboards and the mobile ladder — and x0 −110 is the row with the
 * fewest edge flags among those in the K0 nav-state hole at all four artboards and out of the
 * hero-state hole at all four: two, both at M2 under the 80d6cdb mobile keys, where it stands
 * whole but 14 px under the hole's top edge (the search asks 16). It is cut by no hole edge
 * anywhere and stands 10.0° from the sun at its nearest point; x0 −250 is the nearest row that
 * is 5° off it, and the rows between are cut at cam4's K5 (x0 −250 … −180) or flagged at M7.
 *
 * ROW 0 WAS MOVED in kitC4 polish 2, from (−620, 120, −1500, 90) to (−780, 180, −1150, 70). Where it
 * stood the K3 hold showed a stub of it beside the gate's right leg (1440 × 900: 242 of its 544 px
 * visible at x 766–853, y 556–565, the rest behind the leg and the printer, at all four artboards
 * and under cam4's 4c0c145 keys too), and cam4's K5 cut it at the hole's left edge (x 442–557,
 * edge at 480). `scr/out/kitC4/p2/tools/cl0m.mjs` grades a row on the REAL silhouettes: at every
 * hold of both key sets (four desktop artboards, the 390 px mobile ladder) it renders the frame
 * with and without the main pass and takes the difference as the occluder mask. A cloud passes a
 * hold if it is unseen (<= 3 px) or whole: inside the hole by 16 px (24 mobile), no pixel hidden
 * and none within 8 px of a silhouette, 16 px clear of the rolls, spindle tops and other clouds;
 * K0 and M0 must not see it. This row is whole at K3 (x 433–506, y 460–471 at 1440, under the board,
 * left of the plumb line) and the 80d6cdb K5 (25 px inside the hole), unseen everywhere else, and 11 px from the nearest hole-edge
 * cut across every dumped hold (`edge2.mjs`; 375, 390 and 430 px mobile included). The window is
 * narrow: 10 m further left the 80d6cdb K5 cuts it, 20 m right M7's left edge does; nearer in z
 * than −1150 it meets the K5 edge, farther it meets M7. The drift band keeps x0 >= −800.
 *
 * ROW 2 WAS MOVED in the integration round (kit5, ERRATA 2026-12-04 18:10 "clear of the window's
 * left edge"), from (60, 200, −1100, 90) to (−55, 200, −1075, 70). Under cam4's K2 the old row was
 * cut by the hole's left edge at every K2 hold of all four artboards: at 1440 × 900 its box ran
 * x 434–556 at V 5.9 and 464–585 at V 6.9 against the edge at 480 (46 and 16 px of it outside the
 * window; 1366 × 768 put its left end ON the edge at V 6.9). The new row stands wholly LEFT of the
 * window, under the paper, at every K2 hold: 94 / 64 px clear of the edge at 1440 (V 5.9 / 6.9),
 * 98 / 61 at 1920, 70 / 43 at 1366, 83 / 57 at 1280 (`scr/out/kit5/p3/tools/k2gap.mjs` on the
 * main-pass masks of the integrated tree; `horizon.test.ts` holds >= 40 px on the box model with
 * K2's ±1° pan). Graded by `row2.mjs` (cl0m.mjs's rules) at every dumped hold of the four desktop
 * artboards and the 390 px mobile ladder: unseen or whole everywhere (the old row: 12 K2 cuts and
 * an M2 touch). K0 keeps its pair: clouds 1 and 2 >= 120 px apart in height, lengths 0.63, cloud 2
 * still right of cloud 1; M0 wholly in; 10.5° off the sun; 0.389 px of drift per 0.25 path-s at K0
 * (the old row 0.388). The window is narrow: right of x0 −20 the K2 edge cuts it or comes within
 * 5 px; at x0 −70 M2's left edge touches it (26 px) and at −90 cuts it, and M7's right edge too;
 * at z −900 the K1 hole's top edge cuts it at all four artboards.
 */
export const CLOUD_TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
  [-780, 180, -1150, 70],
  [-110, 200, -1500, 60],
  [-55, 200, -1075, 70],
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
 * brief's "sliver of the lit face" cannot be drawn at K0 by any 8–15° turn: K0's sun (az −15.4°,
 * el 8.2° since ERRATA 01:13) is behind the clouds (front face · sun = −0.954), and a face must
 * turn >= asin(0.954) = 72.6° from the strip's front before it is lit (73.7° at 21:26's az −13° /
 * el 10°, 69.5° at the 1b-b az −18°, which a sphere sweep of normals at 0.25° × 0.5° confirmed
 * for clouds 1 and 2). A 3D curl of 8–15° would draw in the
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
 * 120 synthetic daily closes, NOT a recorded price history, drawn once from a seeded walk and
 * frozen here, so the P0 ridge is identical in every still and in every owner's gate. The live
 * SOL-PERP series is the P1 easter egg and arrives as `IntroData.ridge` (§5.8), which
 * `createHorizon` prefers whenever it is non-empty.
 *
 * RE-SEEDED TO READ AS PRICES (ERRATA 2026-12-04 01:14). The 21:27 series alternated one steep
 * move with one slow leg all the way round: 69 legs, 40 of them a single move, leg sizes within
 * sd 0.10 of each other, five alike in a row, and a lag-1 autocorrelation of the daily moves of
 * −0.52. At K3 and K7 that is a saw blade. This one is a regime walk (a run of legs with the
 * trend, a run against it, a run of chop) under the same slope floor, searched over 200 000 seeds
 * for the series that is all of these at once, and every number below is asserted in
 * horizon.test.ts on the table as shipped:
 *   - the slope floor: every move >= RIDGE_STEP.min and every turn within RIDGE_STEP.apex, the
 *     WRAP move (close 119 back to close 0, which both rings draw) included: 0.153 and 6.63;
 *   - 58 legs of 1, 2, 3 and 4 moves (20 / 19 / 15 / 4), 0.29 to 0.94 of the range, sd 0.21;
 *   - sub-half-range swings: 20 legs are under half the range, 16 are over three quarters;
 *   - no run of more than 2 near-identical legs (same move count, size within 0.07), counted
 *     against the leg before and against the last leg the same way;
 *   - trending stretches: two rising and two falling, each three highs and three lows in step;
 *   - lag-1 autocorrelation of the 119 daily moves −0.148 (ruled band −0.25 .. +0.35).
 * The floor is why it cannot sit nearer zero: a move is never under 0.15 of the range, so a quiet
 * day does not exist, and every single-move swing costs the autocorrelation two reversals.
 *
 * Written as closes on a 128–196 scale, to the cent. `normaliseRidge` gives back the unit series
 * (both ends are reached: 128.00 and 196.00).
 */
export const RIDGE_SEED: readonly number[] = [
  158.77, 133.61, 151.22, 161.87, 172.29, 192.09, 169.29, 146.31, 164.82, 175.27,
  195.10, 173.70, 163.07, 149.74, 131.25, 157.61, 179.26, 155.83, 144.74, 128.00,
  154.78, 133.74, 154.58, 176.33, 192.88, 165.95, 155.09, 133.36, 156.57, 168.91,
  186.92, 160.98, 140.17, 160.80, 186.88, 169.20, 152.20, 179.92, 163.50, 150.86,
  131.38, 155.87, 134.43, 158.72, 185.07, 158.93, 138.08, 158.25, 168.66, 192.38,
  169.70, 189.90, 165.01, 154.60, 133.07, 153.81, 172.67, 149.37, 128.41, 148.55,
  158.96, 178.70, 157.34, 146.87, 128.74, 154.90, 169.11, 189.47, 168.82, 158.24,
  147.76, 128.14, 149.83, 130.00, 156.31, 167.75, 188.79, 168.79, 191.88, 172.68,
  149.09, 129.73, 155.96, 130.04, 147.01, 168.59, 187.65, 161.87, 136.21, 156.80,
  172.56, 193.74, 173.62, 153.60, 175.33, 196.00, 170.40, 191.33, 166.27, 145.61,
  166.31, 187.20, 167.06, 156.65, 146.19, 128.45, 154.81, 178.97, 156.40, 135.76,
  162.27, 138.49, 156.83, 182.64, 161.18, 188.51, 171.68, 147.78, 168.47, 191.17,
];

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

// ---------------------------------------------------------------------------
// The K4 spur (ERRATA 2026-12-05 05:15, "K4 upper third, closes 22:20 camera (4)").
// ---------------------------------------------------------------------------

/**
 * THE K4 SPUR. ERRATA 2026-12-05 05:15: "kitA raises a ridge silhouette in K4's azimuth to hole
 * fy <= .30 at 1440, 1920 and 1366, with a ~40 px haze skirt in groundFar so no hard horizontal
 * step reads; the ridge breaks no other key". ERRATA 2026-12-05 10:40: "the haze skirt becomes 2 – 3
 * stepped flat paper tones from the groundFar family (no gradient fog)", and the 12 px clearance
 * to the HUD tapes "is binding at every pointer position".
 *
 * WHAT K4 SAW. K4 stands at (−180.6, 37.2, 22.5) and looks along +X (headings 72–88° across the
 * textL hole), pitched −7.8°, so its horizon is ABOVE the hole (fy −.14 at 1440, −.17 at 16:9) and
 * so is every crest of the two rings (18–70 m at 860–880 m from that eye). What filled the hole's
 * upper fifth was the R 700 ring's BODY under its crest (rays 1.8–4.4° down meet it at y +10 …
 * −31), flat `ridgeFront` as drawn, L* 79.7; and where the 600 m ground ends (x 300, 480–505 m
 * from the eye, hole fy .18–.21) the plain's `groundFar` (L* 80.3) met that lavender in one row:
 * the art pass's hard step at y ≈ 245 (1440).
 *
 * WHAT STANDS THERE NOW. A third, nearer ring segment in the same language as the two rings — a
 * scissor-cut card, unlit, no outline, its top edge the ridge series drawn as a LINE chart through
 * its closes — at R 400 about the origin, over θ 55–92° (`closeTheta`'s parametrisation: θ 90° is
 * +X), so it stands just past the ground's far edge in K4's azimuth (545–582 m from the eye, the
 * edge at 480–505 m) and nowhere else: projected through every T of both ladders at 1440, 1920,
 * 1366, 390, 360, 768 and 1024 it is on screen only while K4 is the key — desktop V 9.20–10.98,
 * the 4c cut's landing through the 4b hold into 5c's slot, and never on the mobile ladder
 * (horizon.spur.test.ts and $SCR/out/kitA7/lab/spurwalk.mjs). Its closes keep the rings' spacing class (1.76° here, 2.19°
 * there; 12–13 closes across K4's hole, 12.1 across K0's) and read LEFT → RIGHT in K4's frame,
 * where screen-left is the larger θ.
 *
 * ITS HEIGHT is bound from both sides. The crest has to clear the HUD TAPES that hang in the hole's
 * top (`SLOT` left, the LIVE tape right — its chip never locks since ERRATA 2026-12-06 21:36; their
 * bottom edge at hole.y + 35 CSS px at 1280–1440 and + 46 at 1920, measured from the DOM at
 * ?shot=1), not just the serrated edge above them: the first cut's h 1–12 m put the stretch's last
 * close (its rally, at the hole's right edge) 1.1 px under the right tape's chip at 1366 and 5.2 px
 * under it at 1920 (kitA7v, measured when that chip still read LOCKED), and kitA7's h −2 … 9 m
 * cleared the strip by >= 18.2 px at rest but only 0.9 px at the corner of §3.3's pointer
 * parallax (1366). ERRATA 2026-12-05 10:40 makes the 12 px binding "at every pointer position", so
 * the band stands 2.5 m lower again, h −4.5 … 6.5 m: through the shipped rig over the whole 4b
 * hold (V 9.4–10.8) the crest clears that strip by 32.3 CSS px at 1366, 45.6 at 1280, 49.3 at 1920
 * and 59.7 at 1440, and at the four corners of K4's parallax (yaw ± 0.014, pitch ± 0.008 about the
 * look point) it stays >= 15.2 px under a tape's columns (1366; 1920 25.1, 1280 28.8, 1440 41.3),
 * where 2 m of drop gave 12.3 (horizon.spur.test.ts; the live page's 5 × 5 pointer grid is
 * $SCR/out/kitA8/t/par2.mjs). The drop is bound from below by the ground's far edge: the deepest
 * closes (−4.4 m) still stand >= 0.68 m over the ray that clears it at every artboard and pointer
 * position, so no close sinks behind the plain. And the line chart has to keep §1.5's slope floor
 * in THIS frame (RIDGE_STEP: no run on one pixel row past 8 CSS px at dpr 1): the band stays 11 m
 * on 12.3 m chords, where 12 m on 13.6 m chords gave 8.2, so the band could drop but not shrink.
 *
 * ITS COLOUR is §1.5's back-ridge token, `ridgeBack` #AFA7C6, hazed by the rings' own law at its
 * radius (`ridgeHaze(400)`, 0.018 toward `sky.haze`): darker than the `ridgeFront` body it stands
 * in front of, which is how a nearer ridge reads (aerial perspective), and the same violet-grey
 * the back ring draws at K0, so no new colour enters the world.
 *
 * THE SKIRT IS STEPPED PAPER (ERRATA 2026-12-05 10:40, "2 – 3 stepped flat paper tones from the
 * groundFar family (no gradient fog)"). The card is printed in FOUR flat inks, foot to crest:
 * `groundFar` itself, two tones on the straight line from `groundFar` to the ridge colour
 * (`SPUR_STEPS.tones`, 0.36 and 0.70 of the way), and the ridge colour. Each boundary is its own
 * line chart of the series (another shift, a 1.2–2.6 m band), so the steps read as cut paper
 * laid over paper, not as a ramp quantised into stripes, and the valleys of the crest take the
 * lighter tones, which is what haze does to the low ground of a ridge. Every vertex of a band
 * carries the band's colour (each boundary is written twice), so nothing is interpolated.
 *
 * THE FOOT STAYS SEAMLESS. The lowest band IS `groundFar`, the plain's own colour where it ends,
 * and its top rides `SPUR_STEPS.gap` (0.9–2.3 m) over `spurGroundLine(θ)` — the highest point
 * where a ray from K4's eye over the ground's far edge meets the card, over the key's nine
 * parallax extremes — so the ray that clears the plain lands on the colour it left, and the
 * first step is a broken paper edge 5.8 – 19 CSS px over the plain (median 9 – 13 across the four
 * artboards), never a straight line along it. The three steps are ΔE76 4.6, 4.8 and 4.7 (L* 80.3
 * → 77.0 → 73.6 → 70.4): each a visible edge of paper, none the hard lavender step the art pass
 * saw, and each step band a median 8 – 12.5 CSS px tall in K4's hole (horizon.spur.test.ts).
 *
 * IT COSTS NO DRAW. §9.3's background pass is at its cap of 9, so the spur rides in the BACK
 * ring's mesh: one geometry, one material with `vertexColors` on, the ring's own vertices at
 * colour (1, 1, 1) — `lit × 1` is the ring's colour exactly — and the spur's at its colour ÷ the
 * ring's `uLit`, channel by channel, in linear RGB (`spurGeometry`, `mergeRingAndSpur`).
 */
export const SPUR = {
  /** Ring radius about the origin, metres: past the ground's far edge (x 300) across K4's azimuth. */
  R: 400,
  /** The arc, degrees in `closeTheta`'s parametrisation. K4's hole spans θ 60.9–83.9° at R 400. */
  th0: 55,
  th1: 92,
  /** Closes on the arc (1.76° apart). */
  n: 22,
  /** The crest band, metres above the plain (ERRATA 2026-12-05 10:40: 5.5 m under the first cut's 1–12, see ITS HEIGHT). */
  lo: -4.5,
  hi: 6.5,
  /**
   * The series offset: the spur's close at θ `th1` (K4's far left, out of the hole) reads series
   * close `shift`, and the closes read on to the right. 50 puts closes 55–67 in the K4 hole: a high,
   * a double bottom, and a rally to the stretch's highest close at the right edge — the shape of
   * the chart that rallies to its target below it — and not a stretch either ring shows at K0
   * (front 82–95, back 11–24).
   */
  shift: 50,
} as const;

/**
 * K4's eye as the skirt's foot is fitted to it: `KEYS.K4` (pos, look) and §3.3's pointer parallax
 * at K4 (`PARALLAX_YAW` / `PARALLAX_PITCH` × `PARALLAX_SCALE.K4` 0.4), a pivot orbit about the look
 * point. Pinned to keys.ts and rig.ts by horizon.spur.test.ts.
 */
export const SPUR_EYE = {
  pos: [-180.579, 37.2135, 22.4827],
  look: [0, 12.848, 42.3719],
  yaw: 0.014,
  pitch: 0.008,
} as const;
/** RoadWorld's ground: GROUND_SIZE 600 about the origin, so its far edges stand at ± 300. */
export const SPUR_GROUND_HALF = 300;
/** How near K4's eye a camera must stand for the back ring to draw the spur: the foothill's gate. */
export const SPUR_GATE = 30;

/** Whether the back ring draws the spur for a camera at `eye` (world): K4's alone (scene10). */
export function spurDrawsFor(eye: THREE.Vector3): boolean {
  const [x, y, z] = SPUR_EYE.pos;
  return (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2 <= SPUR_GATE ** 2;
}

/** K4's eye at rest and at the eight extremes of its parallax (yaw, pitch each −, 0, +). */
export function spurEyes(): THREE.Vector3[] {
  const look = new THREE.Vector3(...SPUR_EYE.look);
  const up = new THREE.Vector3(0, 1, 0);
  const out: THREE.Vector3[] = [];
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      const off = new THREE.Vector3(...SPUR_EYE.pos).sub(look);
      off.applyAxisAngle(up, a * SPUR_EYE.yaw);
      const side = new THREE.Vector3().crossVectors(off, up).normalize();
      off.applyAxisAngle(side, b * SPUR_EYE.pitch);
      out.push(off.add(look));
    }
  }
  return out;
}

/**
 * The highest world height at which a ray from K4's eye that just clears the ground's far edge
 * meets the spur's circle at θ, over `spurEyes()`: everything on the card under it is hidden by
 * the plain from every K4 eye; the card just over it is what sits on the plain's edge.
 */
export function spurGroundLine(theta: number, eyes: readonly THREE.Vector3[] = spurEyes()): number {
  const px = SPUR.R * Math.sin(theta);
  const pz = SPUR.R * Math.cos(theta);
  const G = SPUR_GROUND_HALF;
  let best = -Infinity;
  for (const e of eyes) {
    const dx = px - e.x; const dz = pz - e.z;
    // The fraction of the way from the eye (over the plain) to the card where the ray leaves the square.
    let s = Infinity;
    if (dx > 0) s = Math.min(s, (G - e.x) / dx); else if (dx < 0) s = Math.min(s, (-G - e.x) / dx);
    if (dz > 0) s = Math.min(s, (G - e.z) / dz); else if (dz < 0) s = Math.min(s, (-G - e.z) / dz);
    if (!(s > 0 && s < 1)) continue;
    best = Math.max(best, e.y * (1 - 1 / s));
  }
  return best;
}

/**
 * The stepped skirt (ERRATA 2026-12-05 10:40). `tones`: the two middle inks, as fractions of the
 * way from `groundFar` to `spurColor()` (linear RGB). `gap`: the `groundFar` band's height over
 * `spurGroundLine`; `t1`, `t2`: the two tones' band heights — each a line chart of the series at
 * its own `shift` on [lo, hi] metres, stacked on the line under it and clamped under the crest.
 */
export const SPUR_STEPS = {
  tones: [0.36, 0.7],
  gap: { lo: 0.9, hi: 2.3, shift: 7 },
  t1: { lo: 1.2, hi: 2.4, shift: 35 },
  t2: { lo: 1.2, hi: 2.6, shift: 88 },
} as const;

/** The spur's own colour, linear: `ridgeBack`'s token hazed by the rings' law at `SPUR.R`. */
export function spurColor(): THREE.Color {
  return new THREE.Color(RIDGE.back.lit).lerp(new THREE.Color(RIDGE_HAZE_TARGET), ridgeHaze(SPUR.R));
}

/** The card's four flat inks, foot to crest, linear: groundFar, the two steps, the ridge colour. */
export function spurTones(): THREE.Color[] {
  const gf = new THREE.Color(SKY.groundFar);
  return [gf.clone(), ...SPUR_STEPS.tones.map((t) => gf.clone().lerp(spurColor(), t)), spurColor()];
}

/** The spur's closes: θ ascending (radians) and the crest height at each, metres. */
export function spurEdge(unit: readonly number[]): { theta: number[]; y: number[] } {
  const theta: number[] = [];
  const y: number[] = [];
  const n = SPUR.n;
  for (let j = 0; j < n; j += 1) {
    theta.push((((SPUR.th0 + (j * (SPUR.th1 - SPUR.th0)) / (n - 1)) * Math.PI) / 180));
    // θ ascends to the LEFT of K4's frame, so close j reads series close shift + (n − 1 − j).
    const u = unit[(SPUR.shift + (n - 1 - j)) % unit.length];
    y.push(SPUR.lo + (SPUR.hi - SPUR.lo) * u);
  }
  return { theta, y };
}

export interface SpurBands {
  theta: number[];
  crest: number[];
  /** tops[k][j]: the top of band k (0 groundFar, 1 and 2 the steps) at close j; band 3's top is the crest. */
  tops: [number[], number[], number[]];
}

/** The four bands at every close: each boundary stacked on the one under it, clamped under the crest. */
export function spurBands(unit: readonly number[]): SpurBands {
  const { theta, y: crest } = spurEdge(unit);
  const n = SPUR.n;
  const eyes = spurEyes();
  const at = (b: { lo: number; hi: number; shift: number }, j: number) =>
    b.lo + (b.hi - b.lo) * unit[(b.shift + (n - 1 - j)) % unit.length];
  const tops: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j < n; j += 1) {
    const f = spurGroundLine(theta[j], eyes) + at(SPUR_STEPS.gap, j);
    const b1 = f + at(SPUR_STEPS.t1, j);
    const b2 = b1 + at(SPUR_STEPS.t2, j);
    tops[0].push(Math.min(f, crest[j]));
    tops[1].push(Math.min(b1, crest[j]));
    tops[2].push(Math.min(b2, crest[j]));
  }
  return { theta, crest, tops };
}

/** Which band (0–3) the card is printed in at height `y` on the chord from close j to j + 1, at `s` ∈ [0, 1]. */
export function spurBandAt(b: SpurBands, j: number, s: number, y: number): number {
  for (let k = 0; k < 3; k += 1) {
    const top = b.tops[k][j] + s * (b.tops[k][j + 1] - b.tops[k][j]);
    if (y < top) return k;
  }
  return 3;
}

/**
 * The spur as one indexed geometry — per close, four bands of two vertices (bottom, top) in the
 * band's own flat colour, two triangles per band between neighbouring closes, wound like
 * `ridgeRing` (face normal toward the axis) — with a `color` attribute: each band's tone divided
 * by `base`, the material's `uLit`, so that `uLit × color` is the tone exactly.
 */
export function spurGeometry(unit: readonly number[], base: THREE.Color): THREE.BufferGeometry {
  const b = spurBands(unit);
  const tones = spurTones();
  const m = b.theta.length;
  const per = 8;
  const pos = new Float32Array(m * per * 3);
  const nor = new Float32Array(m * per * 3);
  const col = new Float32Array(m * per * 3);
  for (let j = 0; j < m; j += 1) {
    const s = Math.sin(b.theta[j]);
    const c = Math.cos(b.theta[j]);
    const ys = [-RIDGE_SKIRT, b.tops[0][j], b.tops[1][j], b.tops[2][j], b.crest[j]];
    for (let k = 0; k < 4; k += 1) {
      const tint = tones[k];
      for (let e = 0; e < 2; e += 1) {
        const v = (j * per + 2 * k + e) * 3;
        pos.set([SPUR.R * s, ys[k + e], SPUR.R * c], v);
        nor.set([-s, 0, -c], v);
        col.set([tint.r / base.r, tint.g / base.g, tint.b / base.b], v);
      }
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < m - 1; j += 1) {
    for (let k = 0; k < 4; k += 1) {
      const a = j * per + 2 * k; const bb = a + 1;          // this close: bottom, top
      const c = a + per; const d = c + 1;                   // next close: bottom, top
      idx.push(a, bb, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/**
 * The BACK ring and the spur as ONE geometry for ONE draw (§9.3's background cap): the ring's
 * vertices take colour (1, 1, 1), so `uLit × color` draws them exactly as before.
 */
export function mergeRingAndSpur(ring: THREE.BufferGeometry, spur: THREE.BufferGeometry): THREE.BufferGeometry {
  const rp = ring.getAttribute('position') as THREE.BufferAttribute;
  const rn = ring.getAttribute('normal') as THREE.BufferAttribute;
  const sp = spur.getAttribute('position') as THREE.BufferAttribute;
  const sn = spur.getAttribute('normal') as THREE.BufferAttribute;
  const sc = spur.getAttribute('color') as THREE.BufferAttribute;
  const nr = rp.count;
  const n = nr + sp.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3).fill(1);
  pos.set(rp.array as Float32Array, 0);
  pos.set(sp.array as Float32Array, nr * 3);
  nor.set(rn.array as Float32Array, 0);
  nor.set(sn.array as Float32Array, nr * 3);
  col.set(sc.array as Float32Array, nr * 3);
  const idx = [...(ring.getIndex()?.array ?? []), ...Array.from(spur.getIndex()?.array ?? [], (i) => i + nr)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------
// The K4 foothill (ERRATA 2026-12-05 10:40, "K4 middle band").
// ---------------------------------------------------------------------------

/**
 * THE K4 FOOTHILL. ERRATA 2026-12-05 10:40: "a lower hatched paper foothill fills the pale band
 * between the skirt and the chart's top rail at 1440, 1920 and 1366; the crest rule above still
 * holds".
 *
 * WHAT THE BAND WAS. From K4's eye the plain between the chart's target ribbon (y 14.2 at x ± 4.4,
 * ~7.1° down) and the ground's far edge (x 300, ~4.4° down) lies past the ground's fade (250 m along
 * the ground from the point under the lens, GroundMaterial.ts), so it is drawn as flat `groundFar`:
 * 2.7° of the hole, ~160 CSS px at 1440, with nothing in it. It is the MAIN scene's ground —
 * RoadWorld draws the background scene (sky, rings, spur) and then the main scene over it with a
 * cleared depth buffer — so nothing in the background pass can stand in it.
 *
 * WHAT STANDS THERE NOW. A long, low hill on the plain whose front slope IS that band. Its closes
 * are rays from the point on the plain under K4's eye, `step` 0.25° apart; on each the front foot
 * stands on the plain line x = `footX` and the crest on the line x = `crestX`, the back foot `back`
 * metres beyond it, steeper than any K4 ray so it never shows.
 *
 * - THE FOOT IS UNDER THE RAIL. The plane through K4's eye and the far target ribbon (x 4.4, y 14.2)
 *   meets the plain on the straight line x 118.5, so a foot on a line of constant x lies at one
 *   offset under the ribbon across the whole hole; `footX` 114.5 is 4 m nearer, 5 – 7 CSS px under
 *   it at rest, and the pointer's pitch moves the foot ± 9.5 – 13.4 px against the rail (the rail is
 *   by the look point, the foot 300 m out), so at every parallax corner at most 5.9 px of plain
 *   shows between them (1920; 4.2 – 4.7 at 1280 / 1366 / 1440; the rule is <= 8,
 *   horizon.foothill.test.ts). At rest none shows. Under the rail the chart stands in front of it.
 * - THE CREST HUGS THE SKIRT, UNDER THE SPUR. Its heights are `crest`, control points drawn
 *   through by a monotone cubic (`pchip`): no overshoot, flat at every hump and dip, so the crest
 *   is a run of ROUNDED humps of unequal width, not a second line chart under the spur's. The humps
 *   ride at or just over the skirt's first step (`spurBands` tops[0]), and they stop >= 20 CSS px
 *   under the spur's crest, parked, at every parallax extreme and through the 4b hold — the hill is
 *   the LOWER one. Where the spur's crest falls to its own first step (its two valleys in K4's
 *   hole, θ ~67° and ~78°, and a third just past the hole's left edge that the parallax brings in)
 *   both cannot hold, and ERRATA 2026-12-05 22:45 ("K4 foothill pockets") rules a 6 px MARGIN under
 *   the spur's notches: there the crest is fitted to stand >= 6 CSS px under the spur's crest at
 *   every column, camera and artboard (`min(the humps, the 6 px height − 0.15 m)` on the 0.25°
 *   grid, then reduced to these points within 3 cm; scene9 `lab/fit6.mts`), where r10's 20 px left a
 *   pocket of far plain 23 – 33 CSS px deep under each notch. So the strip of flat `groundFar`
 *   between the skirt and the hill is <= 6 CSS px over 94.5 / 90.8 / 95.6 / 95.3 % of the hole at
 *   rest (1440 / 1920 / 1366 / 1280; r10 61 – 66 %; >= 60 % at the parallax corners), the rest in
 *   pockets of at most 9 – 13 px (NOTCHES and POCKETS in horizon.foothill.test.ts).
 * - `crestX` 250 (430 m from the lens) puts the crest near the spur's distance (~570 m), so the
 *   pointer's parallax moves the two silhouettes against each other by <= 3 px.
 *
 * PAPER AND INK (the skirt's family, not white). The front slope is `groundFar` laid halfway to the
 * spur's colour (`spurColor`, L* 75.4): darker than the plain it rises from (80.3), lighter than the
 * spur's crest (70.4), between the skirt's two steps — the same air-and-distance order the skirt
 * prints, nearer ground in front, the ridge behind. The back slope a shade under it. The ink is the
 * world's one violet ink, `#3E2F8F`, at low strength in the hill's paper: hachures at 0.28 and a
 * crest line (the slope's top `inkRun` metres, ~2 CSS px) at 0.5. Unlit flat colour, like the
 * horizon's cards; no outline object. One mesh, one material (`vertexColors`: the paper is `uLit`,
 * every other vertex its colour ÷ the paper), ONE draw, at K4 only (K4'S ALONE).
 *
 * THE HACHURES. A map's hill-shading in the world's pen: short ticks down the fall line in ROWS
 * (contours: row k's heads stand at one fraction of the fall line, `rows.step` apart, jittered),
 * tapering to `rows.tail` and leaning WITH THE SLOPE — the pen's slight "/" (`slant`) plus a lean
 * that follows the crest (`fan`): "/" up each hump's left flank, "\" down its right, so the ticks
 * fan over the humps and converge into the dips — an engraver's hachure, not rain. Ticks stand
 * ~`pitch` metres apart on the first row and wider on each row down (`rows.spread`); a close takes
 * more rows the higher its crest stands (`rows.base` + steepness × `rows.count`, ragged, at least
 * `rows.min`), spread from under the crest to the foot (`hachureRows`), so EVERY close is hatched
 * down to the foot (r8 verifier: the dips stopped 61 – 137 px over the rail, flat slope paper up
 * to ~150 × 110 px at 1440); the middle rows keep fewer ticks in the dips (`rows.keep`), so the
 * ink gathers under the humps (1.8× the ticks per degree of the deepest dip, 4× in the middle
 * rows) and thins out in the valleys, as a steeper slope takes more ink; the lengths run
 * 0.55 – 1× `rows.len` (the foot row's 0.85 – 1×, to the foot). Seeded: the same hill on every load.
 *
 * WHO CARRIES IT. Of this lane's props only the old roads' root is in the main scene (horizon's
 * root is the background scene), so `createOldRoads` adds `createFoothill`'s mesh to its root.
 *
 * K4'S ALONE. The spur is placed so that it is on screen only at K4; the hill cannot be — it stands
 * 300 – 440 m out on the plain, and through the ladders it would be on screen at the mobile 4 hold
 * (M4) at 360 × 640 and along the M6 aerial on the landscape tablets, where cam8's edge-strip rule
 * reads (horizon.foothill.test.ts). So it draws only for a camera within `gate` 30 m of K4's eye
 * (`foothillDrawsFor`): every K4 frame, its parallax and its hold drift (< 10 m), and no other key's,
 * so every other stop is the frame it was, draw count included.
 */
export const FOOTHILL = {
  /** The closes' origin: the point on the plain under K4's eye (`SPUR_EYE.pos`). */
  cx: SPUR_EYE.pos[0],
  cz: SPUR_EYE.pos[2],
  /** The front foot's plain line x = footX; the crest's x = crestX; the back foot `back` beyond. */
  footX: 114.5,
  crestX: 250,
  back: 6,
  /** The closes: azimuths in degrees from +X toward +Z (K4's hole spans ~2° – 18°), `step` apart. */
  az0: -4,
  az1: 24,
  step: 0.25,
  /** Degrees at each end over which the crest falls to the feet. */
  taper: 3,
  /** The crest's control points, [azimuth°, metres], drawn through by `pchip`. */
  crest: [
    [-4, 4.6], [-1, 4.4], [1.75, 4.6], [3.5, 5.75], [4.5, 5.26], [4.75, 5.1], [5.5, 4.86], [5.75, 4.8],
    [6, 4.58], [6.25, 4.57], [6.5, 4.82], [7, 4.96], [7.25, 5.03], [7.5, 5.03], [8, 5.17], [9.5, 5.6],
    [9.75, 5.59], [11.25, 4.8], [11.75, 4.65], [12, 4.58], [12.25, 4.67], [12.5, 4.56], [12.75, 4.45],
    [13, 4.16], [13.25, 3.64], [13.5, 3.36], [13.75, 3.79], [14, 4.41], [14.5, 4.72], [15.5, 5.22],
    [17.25, 6], [18.25, 5.38], [21, 5], [24, 4.8],
  ] as ReadonlyArray<readonly [number, number]>,
  /**
   * The front slope runs on under the plain for `sink` metres toward K4, so its line meets the
   * plain exactly at `footX` whatever the crest's height (no seam, no foot that wanders with the
   * dips); the back foot stands `backY` under the plain.
   */
  sink: 8,
  backY: -0.3,
  /** The crest's ink line: the front slope's top `inkRun` metres along the fall line. */
  inkRun: 2,
  /** Hachures: ticks ~`pitch` metres apart along the first row (jittered 0.85 – 1.15×), × (1 + spread × k) on row k. */
  pitch: 0.8,
  /**
   * The lean: degrees of azimuth a tick would drift over the whole fall line. `slant` (× 0.6 – 1.4,
   * screen-left: "/") is the pen's hand; `fan` more per metre-per-degree the crest climbs toward
   * screen-right at the tick's close (`fanMax` at most either way), so the ticks fan with the slope:
   * "/" up a hump's left flank, "\" down its right flank, converging into each dip.
   */
  slant: 0.3,
  fan: 0.45,
  fanMax: 1.0,
  /** Ticks stand this far off the slope, along its normal, metres. */
  lift: 0.12,
  /**
   * The rows (THE HACHURES): `count` rows `step` apart down the fall line (fractions, crest 0 → foot
   * 1); ticks `len` long (× 0.55 – 1; the foot row's × `footLen` – 1, so it runs down to the foot),
   * heads jittered ± `jitter` / 2; `w` the head width, metres, on the first row → the last, each
   * tick tapering to `tail` of it; a close takes `steep × count + base` rows (± `ragged` / 2, at
   * least `min`), SPREAD down the whole fall line: always the first (under the crest's ink) and the
   * last (at the foot), the rest evenly between (`hachureRows`); the two end rows keep `keep[k]` of
   * their ticks (the foot row all of them: it is what reads the slope down to the rail), a middle
   * row `keep[k] × (0.55 + 0.45 × steep)`, so a dip is hatched sparsely, never left bare.
   */
  rows: {
    count: 6, step: 0.16, len: 0.13, jitter: 0.02, w: [0.24, 0.14], tail: 0.45, base: 0.9, ragged: 1.2, spread: 0.3,
    keep: [0.97, 0.94, 0.9, 0.85, 0.8, 1], min: 3, footLen: 0.85,
  },
  seed: 0x4b344849,
  /** It draws only for a camera within this many metres of K4's eye (K4'S ALONE). */
  gate: 30,
} as const;

/** The world's one violet ink (= `SPINDLE_INK`, the pen the whole intro draws in). */
const FOOTHILL_INK = '#3E2F8F';

/** The foothill's four colours, linear: front paper, back paper, hachure ink, crest ink. */
export function foothillColors(): { paper: THREE.Color; shade: THREE.Color; hatch: THREE.Color; ink: THREE.Color } {
  const paper = new THREE.Color(SKY.groundFar).lerp(spurColor(), 0.5);
  const pen = new THREE.Color(FOOTHILL_INK);
  return {
    paper,
    shade: paper.clone().lerp(pen, 0.1),
    hatch: paper.clone().lerp(pen, 0.28),
    ink: paper.clone().lerp(pen, 0.5),
  };
}

/**
 * Monotone cubic (Fritsch–Carlson) through `pts` [x, y], x ascending: C1, never overshoots a
 * neighbour's value, flat at every local extreme. Clamped to the end values outside.
 */
export function pchip(pts: ReadonlyArray<readonly [number, number]>, x: number): number {
  const n = pts.length;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  const h = (i: number) => pts[i + 1][0] - pts[i][0];
  const d = (i: number) => (pts[i + 1][1] - pts[i][1]) / h(i);
  const slope = (i: number): number => {
    if (i === 0) return d(0);
    if (i === n - 1) return d(n - 2);
    const a = d(i - 1); const b = d(i);
    if (a * b <= 0) return 0;
    const w1 = 2 * h(i) + h(i - 1); const w2 = h(i) + 2 * h(i - 1);
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  let i = 0;
  while (x > pts[i + 1][0]) i += 1;
  const t = (x - pts[i][0]) / h(i);
  const t2 = t * t; const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h(i) * slope(i)
    + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h(i) * slope(i + 1);
}

/** The foothill's crest: azimuth (radians, ascending toward +Z) and height at each close, ends tapered to the feet. */
export function foothillCrest(): { az: number[]; y: number[] } {
  const H = FOOTHILL;
  const az: number[] = [];
  const y: number[] = [];
  const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
  const n = Math.round((H.az1 - H.az0) / H.step) + 1;
  for (let j = 0; j < n; j += 1) {
    const deg = H.az0 + j * H.step;
    const e = smooth((deg - H.az0) / H.taper) * smooth((H.az1 - deg) / H.taper);
    az.push((deg * Math.PI) / 180);
    y.push(pchip(H.crest, deg) * e);
  }
  return { az, y };
}

/**
 * The rows (0 … `count` − 1, crest → foot) a close that takes `n` of them hatches: spread down the
 * whole fall line, round(i × (count − 1) / (n − 1)) for i = 0 … n − 1, so the first and the last
 * are always among them and a dip (few rows) thins its middle rather than stopping short of the foot.
 */
export function hachureRows(n: number, count: number = FOOTHILL.rows.count): number[] {
  const k = Math.max(1, Math.min(count, Math.round(n)));
  if (k === 1) return [0];
  const out: number[] = [];
  for (let i = 0; i < k; i += 1) out.push(Math.round((i * (count - 1)) / (k - 1)));
  return out;
}

/** The point at plain coordinate `x` on the close (ray from the centre) at azimuth `a`, at height `y`. */
export function foothillPoint(x: number, a: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, y, FOOTHILL.cz + (x - FOOTHILL.cx) * Math.tan(a));
}

/**
 * The foothill as one indexed geometry with a `color` attribute (each vertex's colour ÷ `base`,
 * the material's `uLit`): per close a front foot F, the crest-ink line's foot I, the crest C and a
 * back foot B; the front slope (paper), the crest line (ink) and the back slope (shade) between
 * closes, front faces toward K4 and up; then the hachure strokes on the front slope, each a
 * 4-segment tapered strip whose vertices sit on the slope, lifted along its normal.
 * `userData.strokes` is the tick count.
 */
export function foothillGeometry(base: THREE.Color): THREE.BufferGeometry {
  const H = FOOTHILL;
  const { az, y: crest } = foothillCrest();
  const { paper, shade, hatch, ink } = foothillColors();
  const pos: number[] = []; const nor: number[] = []; const col: number[] = []; const idx: number[] = [];
  const push = (p: THREE.Vector3, nn: THREE.Vector3, c: THREE.Color): number => {
    pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); col.push(c.r / base.r, c.g / base.g, c.b / base.b);
    return pos.length / 3 - 1;
  };
  const m = az.length;
  const run = H.crestX - H.footX;
  const xI = H.crestX - H.inkRun;
  // The slopes' outward normals at close j (front: toward −x and up; back: toward +x and up).
  const frontN = (j: number) => new THREE.Vector3(-crest[j], run, 0).normalize();
  const backN = (j: number) => new THREE.Vector3(crest[j] - H.backY, H.back, 0).normalize();
  const F: THREE.Vector3[] = []; const I: THREE.Vector3[] = []; const C: THREE.Vector3[] = []; const B: THREE.Vector3[] = [];
  for (let j = 0; j < m; j += 1) {
    // The slope's line is y = crest × (x − footX) / run: under the plain short of footX, 0 at it.
    F.push(foothillPoint(H.footX - H.sink, az[j], -(crest[j] * H.sink) / run));
    I.push(foothillPoint(xI, az[j], (crest[j] * (xI - H.footX)) / run));
    C.push(foothillPoint(H.crestX, az[j], crest[j]));
    B.push(foothillPoint(H.crestX + H.back, az[j], H.backY));
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, n0: THREE.Vector3, n1: THREE.Vector3, tint: THREE.Color) => {
    // a, b: this close's lower, upper; c, d: the next close's lower, upper (the next close is at +z).
    const ia = push(a, n0, tint); const ib = push(b, n0, tint); const ic = push(c, n1, tint); const id = push(d, n1, tint);
    idx.push(ia, id, ib, ia, ic, id);
  };
  for (let j = 0; j < m - 1; j += 1) {
    const n0 = frontN(j); const n1 = frontN(j + 1);
    quad(F[j], I[j], F[j + 1], I[j + 1], n0, n1, paper);
    quad(I[j], C[j], I[j + 1], C[j + 1], n0, n1, ink);
    // The back slope runs crest → back foot outward, so its "lower" edge in the winding is the crest.
    quad(C[j], B[j], C[j + 1], B[j + 1], backN(j), backN(j + 1), shade);
  }

  // The crest's height at azimuth `a` as the mesh draws it (linear along each chord), and the front
  // slope's height at plain coordinate x on azimuth a: the line from the foot to that crest.
  const crestAt = (a: number): number | null => {
    if (a < az[0] || a > az[m - 1]) return null;
    const f = ((a - az[0]) / (az[m - 1] - az[0])) * (m - 1);
    const j = Math.min(m - 2, Math.floor(f));
    return crest[j] + (f - j) * (crest[j + 1] - crest[j]);
  };
  const slopeAt = (x: number, a: number): number => ((crestAt(a) ?? 0) * (x - H.footX)) / run;
  /** Horizontal distance from the centre of the point at plain coordinate x on azimuth a. */
  const reach = (x: number, a: number) => (x - H.cx) / Math.cos(a);
  const hTop = Math.max(...H.crest.map((p) => p[1]));
  const steep = (h: number) => clamp01((h - 1) / (hTop - 1));
  const lerp = (r: readonly number[], t: number) => r[0] + (r[1] - r[0]) * t;
  const rnd = lcg(H.seed);
  const SEG = 4;
  const R = H.rows;
  const tMin = (H.inkRun + 0.6) / run;            // the first row hangs under the crest's ink line
  const v = new THREE.Vector3(); const nn = new THREE.Vector3();
  let strokes = 0;
  /** One tapered tick down close `a0` from t `ta` to `tb`, `w` wide at its head, leaning `lean` rad over the whole fall line. */
  const tick = (a0: number, ta: number, tb: number, w: number, lean: number) => {
    const ring: number[] = [];
    for (let q = 0; q <= SEG; q += 1) {
      const tq = ta + ((tb - ta) * q) / SEG;
      const x = H.crestX - tq * run;
      const a = a0 - lean * (tq - ta);
      nn.set(-(crestAt(a) ?? 0), run, 0).normalize();
      const dA = (w * (1 - (1 - R.tail) * (q / SEG))) / 2 / reach(x, a);
      for (const side of [-1, 1]) {
        const aa = a + side * dA;
        foothillPoint(x, aa, slopeAt(x, aa), v).addScaledVector(nn, H.lift);
        ring.push(push(v, nn, hatch));
      }
    }
    // ring[2q], ring[2q + 1]: the tick's −z, +z edge at step q, head (q 0) to tail. Wound to face −x and up.
    for (let q = 0; q < SEG; q += 1) {
      const tl = ring[2 * q]; const tr = ring[2 * q + 1]; const bl = ring[2 * q + 2]; const br = ring[2 * q + 3];
      idx.push(tl, bl, br, tl, br, tr);
    }
    strokes += 1;
  };
  // The crest's climb toward +az (screen-right in K4), metres per degree, over one close either side.
  const stepA = (H.step * Math.PI) / 180;
  const climb = (a: number): number => {
    const lo = crestAt(Math.max(az[0], a - stepA)) ?? 0; const hi = crestAt(Math.min(az[m - 1], a + stepA)) ?? 0;
    return (hi - lo) / (2 * H.step);
  };
  // THE ROWS. Row k hangs at t = tMin + k × step (a contour of the slope: every point of it the same
  // share of the way down, so a row follows the crest's shape and flattens toward the foot). Along a
  // row the ticks stand ~`pitch` metres apart (jittered); a close takes as many rows as its crest is
  // high (`steep`, with a seeded ragged edge, at least `min`) spread down the whole fall line
  // (`hachureRows`), so a hump is hatched densely and a dip sparsely, both from the crest to the
  // foot; each row keeps a falling share of its ticks (`keep`), heavier at the crest, the middle
  // rows fewer in the dips. Each tick leans with the slope (`slant` + `fan` × the crest's climb).
  for (let k = 0; k < R.count; k += 1) {
    const head = tMin + k * R.step;
    const w = lerp(R.w, k / Math.max(1, R.count - 1));
    const pitch = H.pitch * (1 + R.spread * k);
    const end = k === 0 || k === R.count - 1;
    for (let a = az[0] + pitch / reach(H.crestX, az[0]); a < az[m - 1]; a += (pitch / reach(H.crestX, a)) * (0.85 + 0.3 * rnd())) {
      const r0 = rnd(); const r1 = rnd(); const r2 = rnd(); const r3 = rnd();
      const hc = crestAt(a);
      if (hc === null || hc < 1) continue;
      const s = steep(hc);
      const n = Math.max(R.min, Math.ceil(s * R.count + R.base + (r0 - 0.5) * R.ragged));
      if (!hachureRows(n, R.count).includes(k)) continue;
      if (r1 > R.keep[k] * (end ? 1 : 0.55 + 0.45 * s)) continue;
      const ta = head + (r2 - 0.5) * R.jitter;
      const lo = k === R.count - 1 ? R.footLen : 0.55;
      const tb = Math.min(0.985, ta + R.len * (lo + (1 - lo) * r3));
      const fan = Math.max(-H.fanMax, Math.min(H.fanMax, H.fan * climb(a)));
      tick(a, ta, tb, w, ((H.slant * (0.6 + 0.8 * rnd()) + fan) * Math.PI) / 180);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.userData.strokes = strokes;
  g.computeBoundingSphere();
  return g;
}

/**
 * Whether the foothill draws for a camera at `eye` (world): only within `FOOTHILL.gate` of K4's eye.
 * See K4'S ALONE in FOOTHILL's doc.
 */
export function foothillDrawsFor(eye: THREE.Vector3): boolean {
  const [x, y, z] = SPUR_EYE.pos;
  return (eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2 <= FOOTHILL.gate ** 2;
}

/** The foothill's mesh: one geometry, one unlit vertex-coloured paper material, no outline, no shadow. */
export function createFoothill(m: Mats): { mesh: THREE.Mesh; dispose(): void } {
  const { paper } = foothillColors();
  const geo = foothillGeometry(paper);
  // `lit` is this hill's own paper, a key no other prop asks `m.make` for, so `vertexColors`
  // reaches this material only.
  const mat = m.make({ lit: paper, unlit: true, bite: BITE.ground, grain: HORIZON_GRAIN, stipple: false, receiveShadow: false });
  mat.vertexColors = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'oldRoads.foothill';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.noOutline = true;   // the crest line is drawn in the mesh
  // K4's alone: for any other camera the draw range is set past the index's end, which three's
  // `renderBufferDirect` returns on before it draws or counts a call (a count of 0 would still
  // issue one); for K4's it is the whole index.
  const full = geo.index ? geo.index.count : 0;
  const eye = new THREE.Vector3();
  mesh.onBeforeRender = (_r, _s, camera) => {
    if (foothillDrawsFor(eye.setFromMatrixPosition(camera.matrixWorld))) geo.setDrawRange(0, Infinity);
    else geo.setDrawRange(full + 1, 0);
  };
  return { mesh, dispose: () => geo.dispose() };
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
  return cloudStrip(w, seed, curl).outline;
}

/**
 * `cloudOutline` with its two SLITS told apart: `top` and `bottom` are index ranges [from, to]
 * into `outline` (top runs left → right, bottom right → left), which is what the cut-edge and
 * fold bands of `cloudGeometry` are laid along.
 */
export function cloudStrip(
  w: number, seed: number, curl: { end: -1 | 1; deg: number } = cloudCurl(seed),
): { outline: Array<[number, number]>; top: [number, number]; bottom: [number, number] } {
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
  const bot0 = out.length;
  const nBot = Math.max(8, Math.round((R.xBot - L.xBot) / 2));
  for (let k = 0; k <= nBot; k += 1) {
    const x = lerp(R.xBot, L.xBot, k / nBot);
    out.push([x, yc(x) - hh(x)]);
  }
  // Left tear: generated top → bottom like the right one, then walked bottom → top.
  out.push(...tearPts(L.xTop, L.xBot, -1).reverse());
  return { outline: curlOutline(out, w, curl.end, curl.deg), top: [0, nTop], bottom: [bot0, bot0 + nBot] };
}

/**
 * ERRATA 2026-12-04 04:41's cut edge and score lines on the clouds, in metres. The cloud's
 * material has two tones and no third (`cloud` lit, CLOUD_SHADE in shade), picked by N·L, so
 * a line is a thin band laid `proud` of the strip's front face whose NORMAL picks its tone:
 * +Y is lit at every sun the piece has (sin(ELEV_0 8.2°) = 0.143, over the law's 0.125), −Y
 * is in shade at every one. The top slit carries a lit band and the bottom slit a shade band
 * — the light catching one cut edge, the other turned from it — and each fold is a lit band
 * beside a shade band, so one of every pair shows whichever tone the face itself is drawn in
 * (shade at K0, where the sun is behind the clouds; lit from the drift's end).
 */
export const CLOUD_EDGE = { band: 0.8, fold: 0.6, proud: 0.12 } as const;
/** Where each cloud is folded, as fractions of its length from its centre: clear of the curl's last 15 %. */
export const CLOUD_FOLDS: readonly number[] = [-0.19, 0.13];

/**
 * The bands of one cloud as flat triangle lists: positions (x, y, z) and one normal per vertex.
 * Every triangle winds counter-clockwise seen from +Z, where every key eye stands. Pure.
 */
export function cloudBands(
  strip: { outline: Array<[number, number]>; top: [number, number]; bottom: [number, number] }, w: number,
): { pos: number[]; nor: number[] } {
  const pos: number[] = [];
  const nor: number[] = [];
  const z = CLOUD.d / 2 + CLOUD_EDGE.proud;
  /** A quad (a, b, c, d) given counter-clockwise from +Z, all four vertices on one normal. */
  const quad = (q: Array<[number, number]>, ny: number, dz = 0) => {
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1], z + dz); nor.push(0, ny, 0); }
  };
  const o = strip.outline;
  const b = CLOUD_EDGE.band;
  // The top slit, left → right: the lit cut edge, hanging `band` below it.
  for (let k = strip.top[0]; k < strip.top[1]; k += 1) {
    const p0 = o[k]; const p1 = o[k + 1];
    quad([[p0[0], p0[1]], [p0[0], p0[1] - b], [p1[0], p1[1] - b], [p1[0], p1[1]]], 1);
  }
  // The bottom slit, right → left: the shade edge, standing `band` above it.
  for (let k = strip.bottom[0]; k < strip.bottom[1]; k += 1) {
    const q0 = o[k]; const q1 = o[k + 1];
    quad([[q1[0], q1[1] + b], [q1[0], q1[1]], [q0[0], q0[1]], [q0[0], q0[1] + b]], -1);
  }
  // The folds: the strip's top and bottom at x, read off the two slits.
  const at = (range: [number, number], x: number): number => {
    for (let k = range[0]; k < range[1]; k += 1) {
      const a = o[k]; const c = o[k + 1];
      if ((a[0] - x) * (c[0] - x) <= 0 && a[0] !== c[0]) return a[1] + ((c[1] - a[1]) * (x - a[0])) / (c[0] - a[0]);
    }
    return Number.NaN;
  };
  const f = CLOUD_EDGE.fold;
  for (const u of CLOUD_FOLDS) {
    const x = u * w;
    const yT = at(strip.top, x); const yB = at(strip.bottom, x);
    if (!Number.isFinite(yT) || !Number.isFinite(yB)) continue;
    quad([[x - f, yT], [x - f, yB], [x, yB], [x, yT]], 1, 0.02);
    quad([[x, yT], [x, yB], [x + f, yB], [x + f, yT]], -1, 0.02);
  }
  return { pos, nor };
}

/**
 * The three clouds as ONE draw: each cloud's outline extruded `CLOUD.d`, with its cut-edge and
 * fold bands (`cloudBands`), concatenated into a single non-indexed geometry. Positions are
 * rewritten per `setTime` (3 × ~1 000 vertices),
 * which keeps three DIFFERENT outlines on one draw call — an InstancedMesh would force one
 * shared outline scaled in x, which is exactly what flattened the 1b-b tear into bars.
 */
function cloudGeometry(rows: Array<{ w: number; seed: number; curl: { end: -1 | 1; deg: number } }>): {
  geo: THREE.BufferGeometry; local: Float32Array; ranges: Array<[number, number]>;
} {
  const parts = rows.map((r) => {
    const s = new THREE.Shape();
    const strip = cloudStrip(r.w, r.seed, r.curl);
    const pts = strip.outline;
    s.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k += 1) s.lineTo(pts[k][0], pts[k][1]);
    s.closePath();
    const ex = new THREE.ExtrudeGeometry(s, { depth: CLOUD.d, bevelEnabled: false, curveSegments: 1, steps: 1 });
    ex.translate(0, 0, -CLOUD.d / 2);
    const body = ex.index ? ex.toNonIndexed() : ex;
    if (body !== ex) ex.dispose();
    // The strip, then its cut-edge and fold bands (CLOUD_EDGE), in the same vertex range.
    const bands = cloudBands(strip, r.w);
    const bp = body.getAttribute('position'); const bn = body.getAttribute('normal');
    const n = bp.count + bands.pos.length / 3;
    const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3);
    pos.set(bp.array as Float32Array, 0); nor.set(bn.array as Float32Array, 0);
    pos.set(bands.pos, bp.count * 3); nor.set(bands.nor, bp.count * 3);
    body.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return g;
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
 * The silos' line work, as ONE merged `LineSegments2`: an Archimedean spiral of
 * SILO_SPIRAL.turns on each +Z cap, from r 13.6 in to r 3.0, just outside the core tube; and,
 * since ERRATA 2026-12-04 04:41 ("score lines and edges on flat props"), the roll's CUT EDGES —
 * the cap's rim and the core tube's mouth — and the SHEET'S FREE END: the spiral's outer end
 * runs out to the rim at SILO_SHEET_DEG and the end of the sheet is ruled from there back along
 * the body, which is what a roll of paper lying on its side shows. One draw for all three.
 *
 * The line is the outline ink HAZED like every other horizon surface (art direction 1b-b-r):
 * `mix(outline, sky.hor, hazeAt(d))` at the hero roll's 422.6 m — L* 63.3 as drawn. The 1b-b
 * spiral was unhazed outline ink, L* 45 as drawn: the darkest mark in the whole background
 * pass, on an object half a kilometre away.
 */
export function siloSpiralColor(): THREE.Color {
  return new THREE.Color(OUTLINE_HEX).lerp(new THREE.Color(SKY.hor), hazeAt(SILO_HAZE_M));
}

/**
 * Where each roll's sheet ends, degrees about its axis from +X toward +Y. Authored, not
 * seeded: the end is put on the flank the keys see (every key eye stands at |x| < 180, so a
 * roll at x > 0 shows its −X flank and a roll at x < 0 its +X flank), above the land line and
 * below the roll's own horizon, at a different height on each roll.
 */
export const SILO_SHEET_DEG: readonly number[] = [152, 24, 33];

/**
 * A roll's place: its centre, and its turn about +Y in degrees (SILO_YAW_DEG; 0 when absent).
 */
export interface SiloPlace { x: number; y: number; z: number; yawDeg?: number }

/** The rolls' places, as the prop builds them: SILO_TABLE's (x, z), sunk SILO_SINK, turned SILO_YAW_DEG. Pure. */
export function siloPlaces(): SiloPlace[] {
  return SILO_TABLE.map(([x, z], i) => ({ x, y: SILO.r - SILO_SINK, z, yawDeg: SILO_YAW_DEG[i] ?? 0 }));
}

/** A roll's instance matrix: turned about +Y by its yaw, about its own centre, then placed. */
export function siloMatrix(p: SiloPlace, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.makeRotationY(((p.yawDeg ?? 0) * Math.PI) / 180).setPosition(p.x, p.y, p.z);
}

/**
 * The silos' line segments as a flat (x, y, z) pair list: spirals, rims, core mouths, sheet ends.
 * Each roll's lines are built in its own frame (axis +Z, cap at +len/2) and turned by its yaw
 * about its centre, exactly as `siloMatrix` turns the mesh, so a yawed cap keeps its spiral. Pure.
 */
export function siloLinePoints(places: ReadonlyArray<SiloPlace>): number[] {
  const { rOut, rIn, turns } = SILO_SPIRAL;
  // 72 steps a turn: the hero roll's cap is ~167 CSS px across at 1440, so a step is < 3 px.
  const steps = turns * 72;
  const pts: number[] = [];
  places.forEach((p, n) => {
    const t = ((p.yawDeg ?? 0) * Math.PI) / 180;
    const ct = Math.cos(t); const st = Math.sin(t);
    // Local (lx, ly, lz) about the centre → world: makeRotationY's x' = x·cos + z·sin, z' = −x·sin + z·cos.
    const put = (lx: number, ly: number, lz: number) => { pts.push(p.x + lx * ct + lz * st, p.y + ly, p.z - lx * st + lz * ct); };
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => { put(ax, ay, az); put(bx, by, bz); };
    const zc = SILO.len / 2 + 0.06;
    const a0 = (SILO_SHEET_DEG[n % SILO_SHEET_DEG.length] * Math.PI) / 180;
    const circle = (r: number, segs: number) => {
      for (let i = 0; i < segs; i += 1) {
        const a = (i / segs) * Math.PI * 2; const b = ((i + 1) / segs) * Math.PI * 2;
        seg(Math.cos(a) * r, Math.sin(a) * r, zc, Math.cos(b) * r, Math.sin(b) * r, zc);
      }
    };
    // The spiral, wound inward from the sheet's end.
    let px = 0; let py = 0;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = a0 + u * turns * Math.PI * 2;
      const r = rOut - (rOut - rIn) * u;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i > 0) seg(px, py, zc, x, y, zc);
      px = x; py = y;
    }
    // The cut edges: the cap's rim (a hair inside the body, so it is never clipped by it) and the core's mouth.
    circle(SILO.r - 0.08, 128);
    circle(SILO_CORE_R, 48);
    // The sheet's free end: out from the spiral to the rim, then back along the body.
    const cx = Math.cos(a0); const cy = Math.sin(a0);
    const rb = SILO.r + 0.06;
    seg(cx * rOut, cy * rOut, zc, cx * rb, cy * rb, zc);
    seg(cx * rb, cy * rb, zc, cx * rb, cy * rb, -SILO.len / 2);
  });
  return pts;
}

function siloSpirals(places: ReadonlyArray<SiloPlace>): THREE.Object3D {
  const geo = new LineSegmentsGeometry();
  geo.setPositions(siloLinePoints(places));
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

/** A slip's pose on its pin as a matrix: up the pin, yawed about it, tilted about its own X. */
function slipPose(p: { y: number; yawDeg: number; tiltDeg: number }, out = new THREE.Matrix4()): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (p.yawDeg * Math.PI) / 180)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (p.tiltDeg * Math.PI) / 180));
  return out.compose(new THREE.Vector3(0, p.y, 0), q, new THREE.Vector3(1, 1, 1));
}

/** A slip panel's place in its slip as a matrix: turned about Z, then set at (x, y). */
function panelPose(p: { x: number; y: number; rollDeg: number }, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.makeRotationZ((p.rollDeg * Math.PI) / 180).setPosition(p.x, p.y, 0);
}

/** One folded slip (SPINDLE_PILE) as one geometry: its three panels, in the slip's own frame. */
function slipGeometry(): THREE.BufferGeometry {
  const mx = new THREE.Matrix4();
  const panels = spindleSlipPanels().map((p) => {
    const g = new THREE.BoxGeometry(p.len, SPINDLE_PILE.t, SPINDLE_PILE.d);
    g.applyMatrix4(panelPose(p, mx));
    return g;
  });
  const g = mergeGrouped([panels]);
  g.clearGroups();
  return g;
}

/**
 * One receipt spindle as ONE geometry (one material, so the three are one instanced draw):
 * the base disc, the pin, the taper to a point, and every slip's rims and fold lines
 * (SPINDLE_RIM) in the slip's own pose. Origin at the base centre, +Y up.
 */
function spindleGeometry(): THREE.BufferGeometry {
  const base = new THREE.CylinderGeometry(SPINDLE_BASE.r, SPINDLE_BASE.r, SPINDLE_BASE.h, 24, 1, false);
  base.translate(0, SPINDLE_BASE.h / 2, 0);
  const pinH = SPINDLE.h - SPINDLE_TIP - SPINDLE_BASE.h;
  const pin = new THREE.CylinderGeometry(SPINDLE.r, SPINDLE.r, pinH, 8, 1, true);
  pin.translate(0, SPINDLE_BASE.h + pinH / 2, 0);
  const tip = new THREE.ConeGeometry(SPINDLE.r, SPINDLE_TIP, 8, 1, true);
  tip.translate(0, SPINDLE.h - SPINDLE_TIP / 2, 0);

  const { d, t } = SPINDLE_PILE;
  const { w: e, score, proud } = SPINDLE_RIM;
  const th = t + 2 * proud;
  const out = 0.02;                                // the rim stands this far past the slip's cut edge
  const strips: THREE.BufferGeometry[] = [];
  const slip = new THREE.Matrix4();
  const panel = new THREE.Matrix4();
  const panels = spindleSlipPanels();
  for (const p of spindleSlipPoses()) {
    slipPose(p, slip);
    for (const q of panels) {
      panelPose(q, panel).premultiply(slip);
      const add = (sx: number, sz: number, x: number, z: number) => {
        const g = new THREE.BoxGeometry(sx, th, sz);
        g.translate(x, 0, z);
        g.applyMatrix4(panel);
        strips.push(g);
      };
      // The two long cut edges of the panel.
      add(q.len, e, 0, d / 2 - e / 2 + out);
      add(q.len, e, 0, -(d / 2 - e / 2 + out));
      if (q.outer !== 0) add(e, d, q.outer * (q.len / 2 - e / 2 + out), 0);     // a wing's cut end
      else { add(score, d, q.len / 2, 0); add(score, d, -q.len / 2, 0); }       // the two folds
    }
  }
  const g = mergeGrouped([[base, pin, tip, ...strips]]);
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
  /** The K4 spur's closes (ERRATA 2026-12-05 05:15): θ ascending, radians, and crest heights. */
  spur(): { R: number; theta: number[]; y: number[] };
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
  // shift: see RIDGE_BACK_SHIFT for why 29 and 78.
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
    const ring = ridgeRing(RIDGE[id].R, edges[id]);
    // ERRATA 2026-12-05 05:15: the K4 spur rides in the back ring's draw (see SPUR).
    let geo = ring;
    let ringIndex = 0;
    if (id === 'back') {
      const spur = spurGeometry(unit, hazedRidgeColor('back'));
      ringIndex = ring.getIndex()?.count ?? 0;
      geo = mergeRingAndSpur(ring, spur);
      spur.dispose();
      ring.dispose();
    }
    const mat = m.make({
      lit: hazedRidgeColor(id),
      unlit: true,
      bite: BITE.ground,
      grain: HORIZON_GRAIN,
      stipple: false,
      receiveShadow: false,
    });
    // The back ring's paper is its own key in `m.make`'s cache (no other prop asks for this
    // hazed `ridgeBack`), so `vertexColors` reaches this mesh only; its ring vertices carry
    // colour (1, 1, 1) and draw exactly as before.
    if (id === 'back') mat.vertexColors = true;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `horizon.ridge${id === 'front' ? 'Front' : 'Back'}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.userData.noOutline = true;   // §1.5: horizon objects have no outlines
    // Back ridge under the front one, both under everything else on the bg pass.
    mesh.renderOrder = id === 'back' ? -900 : -890;
    if (id === 'back') {
      // K4's alone, as the foothill (scene10): `mergeRingAndSpur` puts the ring's index first, so
      // for any eye outside `spurDrawsFor` the draw range stops at the ring's end and the spur's
      // triangles are not drawn — the same one draw, no new call. M4's re-aim (keys.ts, scene10)
      // looks 8° further across the plain than the old M4, and on the landscape mobile boards
      // (1024 x 768: 72° across) its frame reached the spur's θ 55° end; the spur is fitted to
      // K4's eye only (its skirt to K4's ground line), so it is K4's set piece and nobody else's.
      const all = geo.index ? geo.index.count : 0;
      const eye = new THREE.Vector3();
      mesh.onBeforeRender = (_r, _s, camera) => {
        geo.setDrawRange(0, spurDrawsFor(eye.setFromMatrixPosition(camera.matrixWorld)) ? all : ringIndex);
      };
    }
    root.add(mesh);
    ridgeMeshes.push(mesh);
    disposables.push({ dispose: () => geo.dispose() });
  }

  // --- 3 thermal-roll silos (ERRATA 2026-12-04 22:20) --------------------
  const places = siloPlaces();
  // 64 sides: the hero cap is ~167 CSS px across at 1440, and a 16-gon's facets read on the
  // silhouette as a low-poly blockout. Axis along Z, cap toward +Z: see the header.
  const siloGeo = siloGeometry();
  const siloHaze = hazeAt(SILO_HAZE_M);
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
    places.forEach((p, i) => silos.setMatrixAt(i, siloMatrix(p, mx)));
    silos.instanceMatrix.needsUpdate = true;
  }
  root.add(silos);
  disposables.push({ dispose: () => { siloGeo.dispose(); silos.dispose(); } });

  const spirals = siloSpirals(places);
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
  const spinMatrix = (i: number, out = new THREE.Matrix4()): THREE.Matrix4 =>
    out.makeRotationY((SPINDLE_YAW[i] * Math.PI) / 180).setPosition(spinPlaces[i].x, 0, spinPlaces[i].z);
  {
    const mx = new THREE.Matrix4();
    spinPlaces.forEach((_, i) => pins.setMatrixAt(i, spinMatrix(i, mx)));
    pins.instanceMatrix.needsUpdate = true;
  }
  root.add(pins);
  disposables.push({ dispose: () => { pinGeo.dispose(); pins.dispose(); } });

  // The impaled slips: paper seen from below, hazed and unlit like every other horizon surface.
  // Nine per spindle, one instanced draw for all 27; their rims ride in the pin's geometry.
  const slipGeo = slipGeometry();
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
    const base = new THREE.Matrix4();
    const pose = new THREE.Matrix4();
    const poses = spindleSlipPoses();
    let k = 0;
    spinPlaces.forEach((_, i) => {
      spinMatrix(i, base);
      for (const p of poses) {
        slips.setMatrixAt(k, slipPose(p, pose).premultiply(base));
        k += 1;
      }
    });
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

    spur() {
      return { R: SPUR.R, ...spurEdge(unit) };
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
