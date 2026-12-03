/**
 * ui/ringMask.ts — the §6 hand ring as a CSS mask, built from dsys's one path.
 * Owner `app1`.
 *
 * `.label-idx::before` (globals.css) stretches the `ring` glyph round any
 * index — `{N}`, `01`, `{∞}` — and the nav's active link draws the same ring
 * as inline SVG. Both read `GLYPH_PATHS.ring` from `src/design/glyphs/paths.ts`
 * (owner `dsys`) instead of a hand-copied string, so a fix to the ring there
 * reaches both places. CSS cannot import TypeScript, so the mask travels as a
 * custom property set on the app wrapper (`(app)/layout.tsx`) and on the dev
 * gallery.
 *
 * The viewBox crops the 24-unit glyph box to the ellipse plus its stroke, and
 * `non-scaling-stroke` keeps the pen at 1.4 px whatever the aspect ratio, so a
 * ring round `{?}` and a ring round `Leaderboard` are drawn with one pen.
 */
import type { CSSProperties } from "react";
import { GLYPH_PATHS } from "@/design/glyphs/paths";

/** The ring's box inside the 24-unit glyph square: rx 8.5, ry 7.4 about 12, plus the stroke. */
export const RING_VIEWBOX = "2.4 3.6 19.2 16.8";

const svg =
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${RING_VIEWBOX}' preserveAspectRatio='none'>` +
  `<path d='${GLYPH_PATHS.ring}' fill='none' stroke='#000' stroke-width='1.4' stroke-linecap='round' ` +
  `vector-effect='non-scaling-stroke'/></svg>`;

export const RING_MASK = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** Spread onto a wrapper's `style` to give everything inside it the ring. */
export const RING_MASK_VARS = { "--r-ring-mask": RING_MASK } as CSSProperties;
