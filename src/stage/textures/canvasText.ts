/**
 * src/stage/textures/canvasText.ts — the canvas-text font seam. Owner `mat`.
 *
 * DESIGN §5.10, which is the whole spec for this file. Two failure modes it exists to close,
 * both of which shipped silently in v1.0:
 *
 *  1. `next/font` HASHES family names (`__Doto_a1b2c3`), so `ctx.font = '700 64px Doto'`
 *     renders a FALLBACK and nobody notices until a still. Every family here is read from the
 *     CSS custom property that `next/font`'s `variable:` option declares on `<html>` —
 *     `--r-ff-doto`, `--r-ff-mono`, `--r-ff-news`, `--r-ff-hand`, `--r-ff-stencil`, declared
 *     in `src/app/layout.tsx` (owner `found`).
 *  2. Nothing awaited a font load before drawing. `ensureCanvasFonts()` awaits §5.10's EIGHT
 *     (family, weight, size, style) tuples and then `document.fonts.ready`; the loader's
 *     PAPER line awaits it, so no decal — tape decals, the legal pad, the print blocks, the
 *     spike slips — can draw before the faces resolve.
 *
 * THE STYLE SLOT COMES FIRST. `ctx.font` parses the CSS `font` shorthand, whose grammar puts
 * style before weight: `italic 400 48px <family>`. A string with the weight first and
 * `italic` after it is rejected WHOLESALE and leaves `ctx.font` at its previous value, with
 * no error — which is how an italic decal silently drew upright in v1.0. That is why
 * `canvasFont('news', 400, 48, 'italic')` returns a string that STARTS with `italic `, and
 * why `mat`'s §5 accept (6) checks exactly that.
 *
 * Newsreader is the only canvas family with an italic and two decals need it: the manifesto's
 * closing line and the legal pad's quoted thesis (§1.4, §2.6). Faking it with `ctx.transform`
 * skews the upright face and thickens the stems.
 *
 * Ink printed onto paper props is `--r-print-ink` `#201C2C` (DESIGN §5.1, §5.10), never
 * `--r-ink`; numbers drawn into canvases go through `dsys`'s `splitDotoNum` (§7.13), never
 * through a raw Doto string. Neither is this file's job to enforce, but `PRINT_INK` is here so
 * no kit owner has to re-type the hex.
 */

/** Read a CSS custom property off `<html>`, where `next/font` declares the family stacks. */
const FAM = (v: string): string => {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
};

/**
 * DESIGN §5.10's five canvas families, each resolved from its `next/font` variable at call
 * time rather than captured at module load: the root layout's class is applied on `<html>`,
 * and a module evaluated during hydration can run before that class lands.
 */
export const FONTS = {
  doto: () => FAM('--r-ff-doto'),
  mono: () => FAM('--r-ff-mono'),
  news: () => FAM('--r-ff-news'),
  hand: () => FAM('--r-ff-hand'),
  stencil: () => FAM('--r-ff-stencil'),
} as const;

export type CanvasFamily = keyof typeof FONTS;
export type CanvasStyle = 'normal' | 'italic';

/** DESIGN §5.1 / §5.10: ink printed ONTO a paper prop, never `--r-ink`. */
export const PRINT_INK = '#201C2C';

/**
 * A `ctx.font` string in CSS `font`-shorthand order: style, then weight, then size, then the
 * resolved family.
 *
 * `canvasFont('doto', 850, 24)`            → `'850 24px __Doto_…, Doto, …'`
 * `canvasFont('news', 400, 48, 'italic')`  → `'italic 400 48px __Newsreader_…, …'`
 *
 * The family falls back to the key name when the variable is empty (SSR, or a harness with no
 * root layout). That keeps the string parseable instead of producing `'850 24px '`, which
 * `ctx.font` rejects wholesale — the same silent-no-op trap as the style slot.
 */
export function canvasFont(
  f: CanvasFamily,
  wght: number,
  px: number,
  style: CanvasStyle = 'normal',
): string {
  const fam = FONTS[f]() || f;
  return `${style === 'italic' ? 'italic ' : ''}${wght} ${px}px ${fam}`;
}

export type CanvasFontTuple = readonly [CanvasFamily, number, number, CanvasStyle];

/**
 * DESIGN §5.10's eight tuples, verbatim and in its order:
 *
 *   `850 24px doto` · `760 64px doto` · `500 32px mono` · `600 48px mono` ·
 *   `400 48px news` · **`italic 400 48px news`** · `400 64px hand` · `800 64px stencil`
 *
 * Eight, not seven: the italic Newsreader is a separate FACE in the same `next/font`
 * declaration and `document.fonts.load()` of the upright does not fetch it.
 */
export const CANVAS_FONT_TUPLES: readonly CanvasFontTuple[] = [
  ['doto', 850, 24, 'normal'],
  ['doto', 760, 64, 'normal'],
  ['mono', 500, 32, 'normal'],
  ['mono', 600, 48, 'normal'],
  ['news', 400, 48, 'normal'],
  ['news', 400, 48, 'italic'],
  ['hand', 400, 64, 'normal'],
  ['stencil', 800, 64, 'normal'],
];

let pending: Promise<void> | null = null;

/**
 * Await all eight faces, then `document.fonts.ready`.
 *
 * Idempotent and memoised: the loader's PAPER line, a dev harness and a kit owner may all
 * await it, and only the first call issues the eight `document.fonts.load()` requests.
 * `document.fonts.load()` rejects on a family it cannot parse, so each is caught
 * individually — one missing variable must not leave the other seven unloaded and the whole
 * loader line failed.
 */
export function ensureCanvasFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
  pending ??= (async () => {
    await Promise.all(CANVAS_FONT_TUPLES.map(
      ([f, w, px, style]) => document.fonts.load(canvasFont(f, w, px, style)).catch(() => []),
    ));
    await document.fonts.ready;
  })();
  return pending;
}

/** For HMR and for a harness that wants to re-await after the root layout's class lands. */
export function resetCanvasFonts(): void {
  pending = null;
}

/**
 * `document.fonts.check()` for all eight tuples, in `CANVAS_FONT_TUPLES` order.
 *
 * This is the development assertion DESIGN §5.10 asks for — "a development assertion and a
 * vitest both check that `document.fonts.check(canvasFont('doto', 850, 24))` and
 * `document.fonts.check(canvasFont('news', 400, 48, 'italic'))` are both `true` before the
 * first `createPrintBlocks` draw" — in a form a kit owner can call and a shotkit `--eval` can
 * read.
 */
export function canvasFontsReady(): boolean[] {
  if (typeof document === 'undefined' || !document.fonts) return CANVAS_FONT_TUPLES.map(() => false);
  return CANVAS_FONT_TUPLES.map(([f, w, px, style]) => {
    try {
      return document.fonts.check(canvasFont(f, w, px, style));
    } catch {
      return false;
    }
  });
}

/**
 * Throws in development if any decal is about to draw before `ensureCanvasFonts()` resolved.
 *
 * `label` names the caller, so the message points at the draw rather than at this file. A
 * no-op in production: a thrown error in a texture bake is worse than a fallback face in a
 * frame nobody is measuring.
 */
export function assertCanvasFonts(label: string): void {
  if (process.env.NODE_ENV === 'production') return;
  const ready = canvasFontsReady();
  if (ready.every(Boolean)) return;
  const missing = CANVAS_FONT_TUPLES
    .filter((_, i) => !ready[i])
    .map(([f, w, px, style]) => `${style === 'italic' ? 'italic ' : ''}${w} ${px}px ${f}`);
  throw new Error(
    `${label}: canvas fonts not loaded (${missing.join(', ')}). `
    + 'await ensureCanvasFonts() before the first decal draw — DESIGN §5.10.',
  );
}
