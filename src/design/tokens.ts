/**
 * Receipts design tokens, TypeScript half (DESIGN v1.1 §5.5, §5.8, §4.15, §8.1).
 *
 * A plain TS module. It must NOT import gsap: `src/design/**` is React + CSS
 * (+ motion) with no gsap, three or lenis, enforced by `no-restricted-imports`
 * in eslint.config.mjs. This file therefore exports bezier **arrays**, and
 * `src/intro/eases.ts` (owner `road`) is the only file that registers a
 * CustomEase from them.
 *
 * The CSS half is `src/design/tokens.css`. Where a value appears in both, the
 * numbers are the same four digits; nothing re-derives them.
 */

/**
 * The seven authored beziers of §5.5, as [x1, y1, x2, y2] control points.
 *
 * `smooth` (3t^2 - 2t^3, every human joint) and `feed(n)` (ink quantised to n
 * steps, printing) are not beziers and have no entry here; they are built in
 * `src/intro/eases.ts`.
 *
 * `rail` and `railLong` are not interchangeable. `rail` is for props, DOM and
 * prop-scale motion; its measured peak derivative is 2.50x. EVERY camera
 * key-to-key move uses `railLong`, whose measured peak is 1.550x — the number
 * the §3.0 ladder is solved against (§5.5, §3.0).
 */
export const EASE = {
  /** Default reveals, window states, the shutter's open phase. 0.7s. */
  ink: [0.12, 0.55, 0.25, 1],
  /** Write-ons, hovers, toggles, links, the loading print head. 0.45s. */
  pen: [0.45, 0, 0.2, 1],
  /** Stamps, presses, plumb drop, plus a 60ms squash. 0.18s. */
  slam: [0.6, 0, 0.95, 0.45],
  /** Exits only, and the shutter's close phase. 0.6s. */
  toss: [0.7, 0, 0.84, 0.3],
  /** Props, DOM and prop-scale motion only. No camera move uses it. */
  rail: [0.6, 0, 0.4, 1],
  /** Every camera key-to-key move, at any length. Peak derivative 1.550x. */
  railLong: [0.355, 0, 0.645, 1],
  /** The light drift, peaking at 73.4% of the segment inside the B3 hold. */
  drift: [0.17, 0, 0.95, 1],
} as const;

export type EaseName = keyof typeof EASE;

/** Durations in seconds (§5.5). `shutter` is 0.175s close + 0.175s open. */
export const DUR = {
  xs: 0.12,
  s: 0.25,
  m: 0.45,
  l: 0.7,
  xl: 1.2,
  shutter: 0.35,
  loaderOpen: 1.6,
} as const;

/** Stagger steps in seconds, except `candle`, which is in path-seconds (§5.5). */
export const STAGGER = {
  glyphBurn: 0.05,
  typedGlyph: 0.03,
  word: 0.06,
  line: 0.12,
  cardDeal: 0.05,
  row: 0.04,
  /**
   * Path-seconds, not wall-clock: the candle pops are scrubbed (§4.8). The ONE source of the
   * candle and time-tick stagger — `kit/candles.ts`, `timeline/chapters.ts` and
   * `_worlds/kitA.ts` import it.
   *
   * 0.0854, NOT §4.8's 0.094 (ERRATA 2026-12-03 18:22). Each pop runs 0.25 path-s from
   * T 28.4 + i × stagger. At 0.094 candle 31 started at T 31.314, 14 ms AFTER the target
   * ribbon's snap at T 31.3 that it is supposed to cause. At 0.0854 candle 31 pops
   * T 31.0474 → 31.2974 and finishes 2.6 ms before the snap, and candle 39 finishes at
   * T 31.9806, inside B4's hold (T 28.2 – 32.4). The snap is the fixed point because the
   * result print (T 31.5) and the hold are timed off it.
   */
  candle: 0.0854,
} as const;

/**
 * The receipt-header strip's geometry, in CSS px (§4.15, §8.1).
 *
 * ONE constant, imported by BOTH `src/components/chrome/Nav.tsx` (the real app
 * header) and `src/intro/Handoff.tsx` (the hand-off's skeleton header), so the
 * skeleton lands on the real nav's pixels by construction rather than by eye.
 * `brandSize` is also what `--r-fs-brand` resolves to — 20px flat at every
 * width and on both artboards — so the cross-fade cannot resize the wordmark.
 */
export const NAV = {
  h: 64,
  hCompact: 48,
  padX: 24,
  padXMobile: 16,
  logoGlyph: 22,
  /** Doto px, at the §5.9 floor. */
  brandSize: 20,
  logoW: 132,
  hudGap: 24,
  hudSlotW: 128,
  hudMarkW: 112,
  ctaW: 148,
  ctaH: 40,
  serration: { period: 8, depth: 4 },
  maxW: 1440,
} as const;

/** `sessionStorage` flag: /app skips its own entry feed and deals the receipts in (§4.15). */
export const HANDOFF_KEY = "rcpt:handoff";

/** `sessionStorage` flag: the intro's V to return to on a back navigation (§4.16). */
export const RETURN_KEY = "rcpt:return";

/**
 * The project's own public repository URL, declared here so that the proof
 * CTA's href is a build-time constant and never an env var.
 */
export const REPO_URL = "https://github.com/millw14/receipts";

/**
 * The one source of the proof CTA's href (§4.11). A full https URL, not a
 * repo-relative path, because the link opens in a new tab from both the intro
 * and the app. It is a build-time constant, never an env var, so the intro's
 * static render carries it and a missing variable can never ship a dead CTA.
 *
 * The path is `programs/receipts-ledger/Receipts/Ledger.lean`, not the
 * `ledger/Ledger.lean` v1.0 wrote: this repository has no top-level `ledger/`
 * directory and `git ls-files '*.lean'` tracks the program under `programs/`.
 * The old path 404d, which is the exact failure this constant exists to
 * prevent. DESIGN §4.15 and §8.1 were corrected to match (ERRATA 2026-12-03),
 * so this file and the spec now agree and this is no longer a deviation.
 */
export const LEDGER_LEAN_PATH = `${REPO_URL}/blob/main/programs/receipts-ledger/Receipts/Ledger.lean`;
