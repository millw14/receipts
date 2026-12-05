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

import { LinearFilter, LinearMipmapLinearFilter, type Texture } from 'three';

/**
 * ERRATA 2026-12-04 22:20 item 5: the anisotropy every canvas decal asks for. three uploads
 * `min(texture.anisotropy, renderer.capabilities.getMaxAnisotropy())` (WebGLTextures'
 * `setTextureParameters`), so asking for 16 IS the renderer's maximum on every GPU whose
 * EXT_texture_filter_anisotropic limit is 16 or less — measured 16 on the shot machine — with
 * no renderer handle, no global and no change to the frozen BuildCtx.
 */
export const DECAL_ANISOTROPY = 16;

/**
 * The one build path for a canvas decal's sampling (item 5): a full mip chain read trilinearly
 * and DECAL_ANISOTROPY. At a grazing angle a texel row of print covers many screen rows; a
 * texture with fewer taps, or with no mips, samples a few of them and drops the rest, which is
 * the black hatching and the moiré of the print on the hanging tape. Returns the texture.
 */
export function filterDecal<T extends Texture>(tex: T): T {
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = DECAL_ANISOTROPY;
  return tex;
}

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
 * ERRATA 2026-12-03 18:24: accept (6)'s font check, made able to fail.
 *
 * `document.fonts.check()` answers "would drawing this string need a font that is still
 * loading?", and for a family `document.fonts` has never heard of the answer is NO — so it
 * returned [true, true] for a verifier who had renamed every canvas family to a ghost while the
 * header drew visibly in a serif. This asks the two questions that can say no:
 *
 *   MEMBERSHIP — the stack's FIRST family (the `next/font` face, not its metric-matched
 *   `_Fallback`) has a FontFace in `document.fonts` of the tuple's style and a weight range
 *   containing the tuple's weight, with status "loaded";
 *   ADVANCE — `measureText` of a fixed sample in the tuple's font differs from the same sample
 *   in the stack's GENERIC family (its last `serif` / `monospace` / `cursive` / …) by at least
 *   FONT_ADVANCE_MIN. Not the `_Fallback` face: next/font size-adjusts that one to match the
 *   real advance, which is its purpose and would make this read as "fallback" when it is not.
 *
 * `ok` is both. The positive control lives with its caller (matlab's `fonts()`): it renames one
 * family's CSS variable to a ghost and shows that family's tuples come back `ok: false`.
 */
export const FONT_ADVANCE_MIN = 0.02;
const FONT_SAMPLE = 'Receipts 0123456789 TRADE CALL — wmMW';
const GENERIC_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'math', 'emoji',
  'fangsong', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded',
]);

export interface CanvasFontVerdict {
  tuple: string;
  family: string;
  generic: string;
  member: boolean;
  status: string;
  advance: number;
  genericAdvance: number;
  deltaPct: number;
  ok: boolean;
}

const unquote = (v: string): string => v.trim().replace(/^['"]|['"]$/g, '');

function weightCovers(w: string, want: number): boolean {
  const num = (t: string) => (t === 'normal' ? 400 : t === 'bold' ? 700 : Number(t));
  const parts = w.trim().split(/\s+/).map(num);
  if (parts.some((v) => !Number.isFinite(v))) return false;
  return parts.length === 1 ? parts[0] === want : want >= parts[0] && want <= parts[1];
}

function styleCovers(st: string, want: CanvasStyle): boolean {
  const s = st.trim().toLowerCase();
  return want === 'italic' ? s.startsWith('italic') || s.startsWith('oblique') : s === 'normal';
}

/** Membership AND advance for each of the eight tuples, in `CANVAS_FONT_TUPLES` order. */
export function canvasFontsVerified(): CanvasFontVerdict[] {
  if (typeof document === 'undefined' || !document.fonts) return [];
  const ctx = document.createElement('canvas').getContext('2d');
  const faces: FontFace[] = [];
  document.fonts.forEach((f) => { faces.push(f); });
  return CANVAS_FONT_TUPLES.map(([f, w, px, style]) => {
    const stack = (FONTS[f]() || f).split(',').map(unquote).filter(Boolean);
    const family = stack[0] ?? f;
    const generic = [...stack].reverse().find((x) => GENERIC_FAMILIES.has(x.toLowerCase())) ?? 'serif';
    const mine = faces.filter((ff) => unquote(ff.family) === family && styleCovers(ff.style, style) && weightCovers(ff.weight, w));
    const loaded = mine.some((ff) => ff.status === 'loaded');
    const status = loaded ? 'loaded' : mine[0]?.status ?? 'absent';
    let advance = NaN;
    let genericAdvance = NaN;
    if (ctx) {
      ctx.font = canvasFont(f, w, px, style);
      advance = ctx.measureText(FONT_SAMPLE).width;
      ctx.font = `${style === 'italic' ? 'italic ' : ''}${w} ${px}px ${generic}`;
      genericAdvance = ctx.measureText(FONT_SAMPLE).width;
    }
    const deltaPct = (Math.abs(advance - genericAdvance) / genericAdvance) * 100;
    return {
      tuple: `${style === 'italic' ? 'italic ' : ''}${w} ${px}px ${f}`,
      family,
      generic,
      member: loaded,
      status,
      advance,
      genericAdvance,
      deltaPct,
      ok: loaded && deltaPct >= FONT_ADVANCE_MIN * 100,
    };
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
