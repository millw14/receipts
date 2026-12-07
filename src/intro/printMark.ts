/**
 * src/intro/printMark.ts — how a printed mark lands on the intro's paper. Owner `introF` (r18).
 *
 * ERRATA 2026-12-06 21:36 "No stamp slams in the UI": no DOM element lands as a rubber-stamp slam
 * (a rotated, bordered box scaling down onto the frame with a thud). The marks themselves stay —
 * SIGNED on the composer, TARGET HIT on the scorer's slip, COPIED on the ticket, OPENING at the
 * hand-off, the phone band's three — but each one now arrives the way everything else on this
 * paper arrives: the thermal head prints it, a raster row at a time, top to bottom, at its final
 * size and place. No scale, no overshoot, no fade-in: ink is either printed or not.
 *
 * The rows are a clip, `inset(top right bottom left)`, whose bottom edge steps down the mark in
 * `PRINT_ROWS` equal advances of the platen (the same stepped motion as the slips' own feed, but
 * uniform: a print head moves the paper at one speed). The clip is in the mark's own box, so a
 * mark set at an angle prints along its own rows. The insets reach 15 % above and below the box
 * and 8 % past its sides, so the stamp's ink (its double rule and speckle) is never cut once printed.
 *
 * Timing is each mark's old landing window, unchanged (ERRATA 21:36 "timing kept"): the print
 * starts where the slam started and the last row lands where the slam landed, so the autoplay
 * pauses and their notes do not move.
 */
import { gsap } from 'gsap';

/** Raster rows the head prints a mark in. */
export const PRINT_ROWS = 6;
/** Nothing printed yet: a zero-height band at the mark's top edge. */
export const PRINT_SHUT = 'inset(-15% -8% 115% -8%)';
/** Every row printed. */
export const PRINT_OPEN = 'inset(-15% -8% -15% -8%)';
/** GSAP's stepped ease for the rows (the first row lands after one step, the last at the end). */
export const PRINT_EASE = `steps(${PRINT_ROWS})`;
/** The same rows as a CSS timing function, for the phone band's wall-clock transitions. */
export const PRINT_CSS_STEPS = `steps(${PRINT_ROWS}, end)`;

/**
 * Print `el` into `tl` over [at, at + dur] (in the timeline's own units: a hold's p, or seconds).
 * The mark is shown (opacity 1) and shut by its clip, so it is invisible until the first row,
 * and a scrub back before `at` shuts it again (the tween reverts to its from-value).
 */
export function printMarkIn(tl: gsap.core.Timeline, el: Element, at: number, dur: number): void {
  gsap.set(el, { opacity: 1, scale: 1, clipPath: PRINT_SHUT });
  tl.fromTo(el, { clipPath: PRINT_SHUT }, { clipPath: PRINT_OPEN, duration: dur, ease: PRINT_EASE }, at);
}
