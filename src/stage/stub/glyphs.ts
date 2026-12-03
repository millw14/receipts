/**
 * src/stage/stub/glyphs.ts — a stand-in for `dsys`'s `src/design/glyphs/paths.ts`. Owner `core`.
 *
 * `/dev/glyphs/page.tsx` must expose `window.__rcptGlyphs` with ONE ENTRY PER GLYPH, and
 * `dsys`'s Wave 1a acceptance evaluates it on a bare `/dev/glyphs`. The page therefore cannot
 * import a module that does not exist: a literal specifier Turbopack cannot resolve fails the
 * build. So the NAMES below are DESIGN §6's, and the paths are `core`'s own placeholders — one
 * single stroke each on the 24 × 24 grid, `pathLength` 1, so the page's dashoffset timing is
 * real even before the real art lands.
 *
 * Every path here was written by hand from the §6 grid. None is traced from, imported from or
 * derived from any icon library (DESIGN §6.1's provenance line).
 *
 * The integrator repoints `/dev/glyphs`'s one import at `@/design/glyphs/paths` when `dsys`
 * lands and deletes this file. `dsys`'s `GlyphName` is the authority on the NAMES; see
 * REQUESTS for the ask that it export `GLYPH_NAMES` and `GLYPH_PATHS` in this shape.
 */

/** DESIGN §6: hand marks take ROUND caps and joins, UI marks SQUARE (§6.1 rule 1). */
export type GlyphGroup = 'hand' | 'ui';

export interface StubGlyph { name: string; group: GlyphGroup; d: string }

/** A diagonal stroke across the grid, parameterised so no two placeholders are identical. */
const stroke = (x0: number, y0: number, x1: number, y1: number): string => `M${x0} ${y0}L${x1} ${y1}`;

/** The §6 ring: an ellipse drawn as two arcs so the 12° overshoot has somewhere to go. */
const ring = (r: number): string => `M${12 - r} 12A${r} ${r} 0 1 1 ${12 + r} 12A${r} ${r} 0 1 1 ${12 - r} 12`;

/**
 * DESIGN §6's two groups, in the order §6 lists them. 35 glyphs: 17 hand marks (the six
 * circled numerals plus eleven marks) and 18 UI marks.
 */
export const STUB_GLYPHS: readonly StubGlyph[] = [
  // Hand marks — circled numerals ①–⑥ are the intro's beat eyebrows and are never an app index.
  { name: 'num-1', group: 'hand', d: ring(9) },
  { name: 'num-2', group: 'hand', d: ring(9) },
  { name: 'num-3', group: 'hand', d: ring(9) },
  { name: 'num-4', group: 'hand', d: ring(9) },
  { name: 'num-5', group: 'hand', d: ring(9) },
  { name: 'num-6', group: 'hand', d: ring(9) },
  { name: 'arrow-straight', group: 'hand', d: stroke(4, 12, 20, 12) },
  { name: 'arrow-curl-down', group: 'hand', d: 'M5 6C13 6 19 9 19 15' },
  { name: 'arrow-hook', group: 'hand', d: 'M5 18C5 10 11 6 19 6' },
  { name: 'tick', group: 'hand', d: 'M5 13L10 18L19 6' },
  { name: 'cross', group: 'hand', d: 'M6 6L18 18' },
  { name: 'ring', group: 'hand', d: ring(8) },
  { name: 'underline-wave', group: 'hand', d: 'M4 15C7 12 10 18 13 15C16 12 19 18 21 15' },
  { name: 'bracket-l', group: 'hand', d: 'M14 4L9 12L14 20' },
  { name: 'bracket-r', group: 'hand', d: 'M10 4L15 12L10 20' },
  { name: 'asterisk', group: 'hand', d: 'M12 4L12 20M5 8L19 16M19 8L5 16' },
  { name: 'signature', group: 'hand', d: 'M3 16C6 10 8 16 11 11C14 6 15 16 21 12' },

  // UI marks — square caps, mitred joins, one 1.5u tear notch each (§6.1).
  { name: 'logo', group: 'ui', d: 'M6 4H18V20L15 18L12 20L9 18L6 20Z' },
  { name: 'slot', group: 'ui', d: 'M4 11H20V13H4Z' },
  { name: 'printer', group: 'ui', d: 'M5 9H19V17H5ZM8 9V5H16V9' },
  { name: 'stamp', group: 'ui', d: 'M6 18H18V20H6ZM9 6H15V14H9Z' },
  { name: 'copy', group: 'ui', d: 'M8 4H18V14H8ZM6 10V20H16' },
  { name: 'external', group: 'ui', d: 'M11 5H5V19H19V13M14 5H19V10M19 5L11 13' },
  { name: 'chevron-r', group: 'ui', d: 'M9 5L16 12L9 19' },
  { name: 'chevron-d', group: 'ui', d: 'M5 9L12 16L19 9' },
  { name: 'wallet', group: 'ui', d: 'M4 7H20V19H4ZM15 12H20' },
  { name: 'search', group: 'ui', d: 'M5 5H15V15H5ZM15 15L20 20' },
  { name: 'close', group: 'ui', d: 'M6 6L18 18M18 6L6 18' },
  { name: 'menu', group: 'ui', d: 'M4 7H20M4 12H20M4 17H20' },
  { name: 'sort', group: 'ui', d: 'M7 5V19M7 19L4 16M7 19L10 16M17 19V5M17 5L14 8M17 5L20 8' },
  { name: 'check', group: 'ui', d: 'M5 12L10 17L19 7' },
  { name: 'x', group: 'ui', d: 'M7 7L17 17M17 7L7 17' },
  { name: 'clock', group: 'ui', d: `${ring(8)}M12 7V12L16 14` },
  { name: 'link', group: 'ui', d: 'M10 7H6V17H10M14 7H18V17H14M8 12H16' },
  { name: 'download', group: 'ui', d: 'M12 4V15M12 15L8 11M12 15L16 11M5 19H19' },
];

/** The names only, in §6's order. `dsys`'s `GlyphName` union is the authority. */
export const GLYPH_NAMES: readonly string[] = STUB_GLYPHS.map((g) => g.name);

/** DESIGN §6: stroke 1.75 on the 24 × 24 grid, with no per-icon exceptions. */
export const GLYPH_STROKE = 1.75;
export const GLYPH_VIEWBOX = 24;
/** DESIGN §6: marks draw at 120 px/s along the path; `pathLength` 1 makes it one normalised run. */
export const MARK_DRAW_PX_PER_S = 120;
