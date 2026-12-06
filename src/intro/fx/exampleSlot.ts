/**
 * src/intro/fx/exampleSlot.ts — the example call's own slot. Owner `road`.
 *
 * SLOTS ON ONE FRAME (ERRATA 2026-12-06 01:55). The example's slot — the gate counter, the 2b card's
 * SLOT row, the loader's SLOT line when it prints a pinned value — is the example's and carries the
 * EXAMPLE tag; only the HUD reads the live slot. It is `INTRO_SHOT.slot`: the slot `?shot` pins, and
 * the one `?autoplay=1` stands in with while /api/intro has never answered (useIntroData
 * `standInFeed`). A module of its own so the loader (which `introCopy` imports) and the HUD tape can
 * ask the question without an import cycle; `introCopy` re-exports it beside `EXAMPLE_CALL`.
 */
import { INTRO_SHOT } from '@/stage/types';

/** The example's slot: the pinned dataset's, which the gate counter and the 2b card print. */
export const EXAMPLE_SLOT: number = INTRO_SHOT.slot;

/** True when `slot` is the example's own (a pinned stand-in or `?shot`), never a live chain read. */
export const isExampleSlot = (slot: number | null | undefined): boolean => slot != null && slot === EXAMPLE_SLOT;
