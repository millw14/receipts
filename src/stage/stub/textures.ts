/**
 * src/stage/stub/textures.ts — a stand-in for `mat`'s `src/stage/textures/canvasText.ts`.
 * Owner `core`.
 *
 * This one is NOT a placeholder: DESIGN §5.10 specifies `canvasFont` completely, and
 * `debug.ts` has to expose it as `__rcpt.canvasFont` in Wave 0, before `mat` exists. The
 * integrator repoints debug.ts's one import at `../textures/canvasText` when `mat` lands and
 * deletes this file — see REQUESTS.
 *
 * The thing this file exists to get right is the ORDER. `ctx.font` takes the CSS `font`
 * shorthand, where the style slot comes FIRST: `'italic 400 48px Newsreader'`. A string with
 * the weight first and `italic` after it is rejected wholesale and leaves `ctx.font` at its
 * previous value — which is how an italic decal silently drew upright in v1.0.
 */

const FAM = (v: string): string => {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
};

/**
 * `next/font` hashes family names (`__Doto_a1b2c3`), so a literal `'700 64px Doto'` renders a
 * fallback. Every canvas family is read from the CSS variable `next/font`'s `variable:`
 * option sets.
 */
export const FONTS = {
  doto: () => FAM('--r-ff-doto'),
  mono: () => FAM('--r-ff-mono'),
  news: () => FAM('--r-ff-news'),
  hand: () => FAM('--r-ff-hand'),
  stencil: () => FAM('--r-ff-stencil'),
} as const;

export type CanvasFamily = keyof typeof FONTS;

/** DESIGN §5.10: style first, then weight, then size, then the resolved family. */
export function canvasFont(
  f: CanvasFamily,
  wght: number,
  px: number,
  style: 'normal' | 'italic' = 'normal',
): string {
  const fam = FONTS[f]() || f;
  const head = style === 'italic' ? 'italic ' : '';
  return `${head}${wght} ${px}px ${fam}`;
}

/** DESIGN §5.10's eight tuples. The loader's PAPER line awaits `ensureCanvasFonts()`. */
export const CANVAS_FONT_TUPLES: ReadonlyArray<[CanvasFamily, number, number, 'normal' | 'italic']> = [
  ['doto', 850, 24, 'normal'],
  ['doto', 760, 64, 'normal'],
  ['mono', 500, 32, 'normal'],
  ['mono', 600, 48, 'normal'],
  ['news', 400, 48, 'normal'],
  ['news', 400, 48, 'italic'],      // the only italic in the world, and two decals need it
  ['hand', 400, 64, 'normal'],
  ['stencil', 800, 64, 'normal'],
];

export async function ensureCanvasFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    CANVAS_FONT_TUPLES.map(([f, w, px, style]) => document.fonts.load(canvasFont(f, w, px, style))),
  );
  await document.fonts.ready;
}
