/**
 * ui/handoffSlots.ts — where /app's tape hangs its slot bar, per breakpoint (ERRATA 2026-12-05 01:10,
 * "hand-off slot tops"). Owner `app8`.
 *
 * The intro's hand-off sheet (src/intro/Handoff.tsx) prints /app's first frame — the nav strip, the
 * slot bar, three skeleton receipts — and the slot bar must land at the y /app's tape leaves it, or
 * the swap jumps. Until now the sheet carried seven numbers measured off /app by hand; they drift
 * the day /app's head or its wrap changes. This module is the one source: /app's own layout numbers,
 * summed per wrap state. The sheet imports `HANDOFF_SLOT_TOPS` (or the CSS `slotTopCss` writes from
 * it) instead of its own table, and `handoffSlots.test.ts` pins every number here to the CSS /app is
 * built from, and the whole table to the slot tops measured on /app's loading frame.
 *
 * /app's column, top to bottom, at scroll 0 (all of it in flow):
 *
 *   nav strip      NAV.h 64 at >= 1240, NAV.hCompact 48 below            chrome.css .r-nav
 *   page top pad   48 at >= 768 (md:pt-12), 40 below (pt-10)             (app)/app/page.tsx
 *   head row       the Doto title, 56 px (44 below 768) at LH 0.98, per line,
 *                  + 10 px row padding; + 8 px gap + the 14.3 px label
 *                  ("UPDATES LIVE", 11 px × 1.3) when that wraps under it   ui.css .r-shead-*, feed.css
 *   head rule      6                                                     ui.css .r-shead-rule
 *   controls       18 above; rows of 28 (chips, the Receipts | Ledger
 *                  ticket) 12 apart; below 768 the ballpoint aside takes
 *                  a row of its own, 26 tall                              feed.css .feed-controls
 *   slot gap       22, then the 6 px slot bar                             feed.css .feed-state/.feed-slot
 *
 * Which of those wrap at a width is set by the type, so the ranges are the ones /app shows (each
 * edge found at a 1 px step): the controls fit one row from 817 px, the title and its label fit one
 * row from 409 px, the label stays beside the title from 544 px, and so on (the table below).
 */
import { NAV } from "@/design/tokens";

/** /app's tape-head numbers, each from the CSS named beside it (handoffSlots.test.ts reads those files). */
export const TAPE_HEAD = {
  /** The strip turns compact (NAV.hCompact) below this width (chrome.css). */
  navCompactBelow: 1240,
  /** Tailwind `md`: the page pad and the head's type step down below it. */
  md: 768,
  padTop: 48,
  padTopSm: 40,
  titlePx: 56,
  titlePxSm: 44,
  titleLh: 0.98,
  headPad: 10,
  /** `.r-shead-row`'s row-gap when the label wraps under the title (< 768). */
  headWrapGap: 8,
  /** The `.label` line under the title: 11 px × 1.3. */
  headLabelH: 14.3,
  headRule: 6,
  controlsTop: 18,
  controlRowH: 28,
  controlGap: 12,
  /** The ballpoint aside's own row below 768 (Nanum Pen at 22 px on a 26 px line box). */
  asideH: 26,
  slotGap: 22,
} as const;

/** One wrap state of /app's tape head and the widths it holds at. */
export interface TapeHeadState {
  /** Inclusive width range, px. `maxW` is Infinity for the widest state. */
  minW: number;
  maxW: number;
  /** Rows of controls (chips, ticket): 1 or 2. */
  controlRows: 1 | 2;
  /** The title's lines. */
  titleLines: 1 | 2;
  /** "UPDATES LIVE" wrapped under the title. */
  labelWraps: boolean;
}

/**
 * The states, widest first, each edge measured on /app at a 1 px step.
 *
 * The heights above are /app's CSS and the test reads them from it; the EDGES (817, 569, 544, 409)
 * are where real type wraps, which no file states: the filter chips' and the view ticket's labels
 * in the mono, the ballpoint aside in the hand face, the title in Doto. handoffSlots.test.ts pins
 * every input those edges depend on (the labels, the aside, the title, the fonts, sizes, tracking,
 * paddings and gaps), so a change to any of them fails there. Then RE-MEASURE: serve /app (next
 * dev), hold /api/calls so the loading frame stays up, and read `.feed .r-load-slot`'s top at
 * every edge and one px either side (app8's probe: scr/out/app8/t/slots.mjs, WIDTHS=… to choose);
 * move the edges here and the MEASURED rows in the test to match, then update the pins.
 */
export const TAPE_HEAD_STATES: readonly TapeHeadState[] = [
  { minW: 1240, maxW: Infinity, controlRows: 1, titleLines: 1, labelWraps: false },
  { minW: 817, maxW: 1239, controlRows: 1, titleLines: 1, labelWraps: false },
  { minW: 768, maxW: 816, controlRows: 2, titleLines: 1, labelWraps: false },
  { minW: 569, maxW: 767, controlRows: 1, titleLines: 1, labelWraps: false },
  { minW: 544, maxW: 568, controlRows: 2, titleLines: 1, labelWraps: false },
  { minW: 409, maxW: 543, controlRows: 2, titleLines: 1, labelWraps: true },
  { minW: 0, maxW: 408, controlRows: 2, titleLines: 2, labelWraps: true },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The slot bar's top, px from the viewport top at scroll 0, for one state: /app's column summed. */
export function slotTopOf(s: TapeHeadState): number {
  const H = TAPE_HEAD;
  const wide = s.minW >= H.md;
  const nav = s.minW >= H.navCompactBelow ? NAV.h : NAV.hCompact;
  const pad = wide ? H.padTop : H.padTopSm;
  const title = (wide ? H.titlePx : H.titlePxSm) * H.titleLh * s.titleLines;
  const head = title + H.headPad + (s.labelWraps ? H.headWrapGap + H.headLabelH : 0) + H.headRule;
  const rows = s.controlRows * H.controlRowH + (s.controlRows - 1) * H.controlGap;
  const controls = H.controlsTop + rows + (wide ? 0 : H.controlGap + H.asideH);
  return round2(nav + pad + head + controls + H.slotGap);
}

/** Where /app's tape-head slot bar sits, per breakpoint: the shape of Handoff.tsx's measured table. */
export interface SlotTop {
  minW: number;
  maxW: number;
  top: number;
}

export const HANDOFF_SLOT_TOPS: readonly SlotTop[] = TAPE_HEAD_STATES.map((s) => ({ minW: s.minW, maxW: s.maxW, top: slotTopOf(s) }));

/** The slot top at a viewport width. */
export function slotTopAt(width: number): number {
  const w = Math.floor(width);
  return (HANDOFF_SLOT_TOPS.find((s) => w >= s.minW && w <= s.maxW) ?? HANDOFF_SLOT_TOPS[HANDOFF_SLOT_TOPS.length - 1]).top;
}

/**
 * The table as CSS for an element that must sit where the slot does: `top` for the widest state,
 * then one `max-width` rule per narrower state, widest first — the same cascade as the seven lines
 * Handoff.tsx carried. `@media (max-width: 1239.98px)` covers widths up to 1239 inclusive.
 */
export function slotTopCss(selector: string): string {
  const [first, ...rest] = HANDOFF_SLOT_TOPS;
  return [
    `${selector}{top:${first.top}px}`,
    ...rest.map((s) => `@media (max-width:${s.maxW}.98px){${selector}{top:${s.top}px}}`),
  ].join("\n");
}
