/**
 * src/stage/kit/example.ts — the world's EXAMPLE mark. Owner `kit5` (board and print blocks).
 *
 * ERRATA 2026-12-04 18:15 (amends 01:11): "while the stage runs on exampleData, the board's second
 * row and the printed tape's matching line say they are the example, e.g. 'EXAMPLE · ENTRY MARK'
 * in place of 'PHOENIX MARK · SLOT <live slot>'; an example price is never paired with a live slot
 * or the word PHOENIX." introfx's checker found the board's 142.31 under the HUD's live 61.20, both
 * attributed to Phoenix, in one frame (beat 3, V 8.2–9.0).
 *
 * The intro builds its world on `exampleData(d)` (src/intro/fx/introCopy.ts): today's slot, top five
 * and ridge, with the mark and the clock replaced by the example call's — which is §9.6's pinned
 * `INTRO_SHOT` mark and clock. So "runs on exampleData" is readable from the data alone, with no
 * new field on the frozen `IntroData`: the mark AND the clock are the pinned example's. A live read
 * cannot carry the pinned clock (it is the server's read time), so a live payload never matches.
 */
import { INTRO_SHOT, type IntroData } from '../types';

/** What the board's second row and the tape's stamp imprint print while the world shows the example. */
export const EXAMPLE_MARK_LINE = 'EXAMPLE · ENTRY MARK';

/** True when `d` is the example call's data (`exampleData`, or the pinned `?shot=1` payload itself). */
export function isExampleData(d: Pick<IntroData, 'solMark' | 'at'>): boolean {
  return d.solMark === INTRO_SHOT.solMark && d.at === INTRO_SHOT.at;
}

/**
 * The source line under a price on the Caller's phone (desk.ts `drawScreen`): `PHOENIX` under a live
 * mark, `EXAMPLE` under the example's (ERRATA 18:15: "an example price is never paired with … the
 * word PHOENIX"; the kit5 verifier found the phone printing 142.31 over PHOENIX). Same length, so the
 * screen's layout does not move.
 */
export const EXAMPLE_SOURCE = 'EXAMPLE';
export const LIVE_SOURCE = 'PHOENIX';

/**
 * The fallback when a caller passes a mark alone (`DeskKit.setStory`'s old three-argument form): the
 * example's mark IS the example. A live read can equal 142.31 only by coincidence, and then the phone
 * says EXAMPLE under a live number, which breaks no rule; the world passes `isExampleData` instead.
 */
export function isExampleMark(mark: number): boolean {
  return mark === INTRO_SHOT.solMark;
}
