/**
 * src/intro/fx/scroll.ts — the scroll geometry of the intro. Owner `road`.
 *
 *   - `--r-vh`: a px string on `<html>`, rewritten on ANY width change and on a height change of
 *     ≥ 120 px only, so a mobile URL bar showing or hiding never re-lays the 17-V ladder out.
 *     `visualViewport` resizes are ignored (pinch zoom is not a layout change). A rewrite tells
 *     its subscribers the old and the new value, so the scroll owner can put the reader back on
 *     the V they were reading (ERRATA 2026-12-04 04:40 (a), `keepVPx`).
 *   - The anchor map of DESIGN §4.16: `#top`, `#how`, `#proof` through `ladder.vOf`; `#leaderboard`,
 *     `#faq`, `#open-app` through the element's rect, because past V 17 is measured flow.
 *   - The re-entry read: `sessionStorage[RETURN_KEY]` is read once and deleted on read.
 */
import { RETURN_KEY } from '@/design/tokens';
import type { ChapterId, Ladder } from '@/stage/types';

export const RVH_VAR = '--r-vh';
export const CH_VAR = '--r-ch';
/** DESIGN §4.16 / BUILD-PLAN §5: a height change smaller than this is the URL bar, not a resize. */
export const RVH_MIN_DH = 120;

export interface Size { w: number; h: number }

/** True when the stored `--r-vh` must be rewritten for a new window size. Pure. */
export function rvhShouldUpdate(prev: Size | null, next: Size): boolean {
  if (!prev) return true;
  if (next.w !== prev.w) return true;
  return Math.abs(next.h - prev.h) >= RVH_MIN_DH;
}

export interface Rvh {
  /** The px value `--r-vh` currently holds. */
  px(): number;
  /**
   * Called after `--r-vh` is REWRITTEN to a different height (never on the first write), with the
   * new and the previous px. Runs inside the resize event, before any debounced re-measure.
   */
  onChange(fn: (next: number, prev: number) => void): () => void;
  dispose(): void;
}

/** Install `--r-vh` on `<html>` and keep it current under the rule above. */
export function installRvh(onChange?: (px: number) => void): Rvh {
  const root = document.documentElement;
  let held: Size | null = null;
  const subs = new Set<(next: number, prev: number) => void>();
  const write = () => {
    const next = { w: window.innerWidth, h: window.innerHeight };
    if (!rvhShouldUpdate(held, next)) return;
    const prev = held;
    held = next;
    root.style.setProperty(RVH_VAR, `${next.h}px`);
    onChange?.(next.h);
    if (prev && prev.h !== next.h) for (const fn of [...subs]) fn(next.h, prev.h);
  };
  write();
  window.addEventListener('resize', write, { passive: true });
  return {
    px: () => held?.h ?? window.innerHeight,
    onChange(fn) {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
    dispose() {
      window.removeEventListener('resize', write);
      subs.clear();
      root.style.removeProperty(RVH_VAR);
    },
  };
}

/**
 * ERRATA 2026-12-04 04:40 (a): the scroll px that keeps the reader where they were when `--r-vh`
 * goes from `prev` to `next`. Pure.
 *
 * On the ladder (`y ≤ totalV × prev`) the reader's place IS a V, so the same V is `y / prev × next`.
 * Past it the page is measured flow (the plies, the footer), which does not scale with the
 * viewport: the px already scrolled into the flow is kept, so the line at the viewport's bottom
 * edge stays there. The two meet at V = totalV.
 */
export function keepVPx(y: number, prev: number, next: number, totalV: number): number {
  if (!(prev > 0) || !(next > 0) || prev === next || !(y > 0)) return Math.max(0, y);
  const end = totalV * prev;
  return y <= end ? (y / prev) * next : totalV * next + (y - end);
}

/**
 * ERRATA 2026-12-04 04:40 (b), the keyboard half: true while the loader holds the document — the
 * spacer column's sections and the plies are `inert`, so Tab cannot walk focus into them and
 * scroll the page under the loader. Held from the moment the visit has started (never in the
 * server render or the first client render, where `started` is false and the document is whole)
 * until the loader lets go on the cue that unlocks the scroll; never under `?shot` with no
 * loader. Pure.
 */
export function loaderHoldsDoc(s: { started: boolean; skipLoader: boolean; released: boolean }): boolean {
  return s.started && !s.skipLoader && !s.released;
}

// ---------------------------------------------------------------------------
// anchors
// ---------------------------------------------------------------------------

/** DESIGN §4.16: the three anchors that live on the ladder. */
export const LADDER_ANCHORS: Readonly<Record<string, ChapterId>> = { '#top': 'H', '#how': '1a', '#proof': '7b' };
/** DESIGN §4.16: the three that resolve through the element's rect. */
export const FLOW_ANCHORS: Readonly<Record<string, string>> = {
  '#leaderboard': '.r-ply[data-ply="1"]',
  '#faq': '.r-ply[data-ply="3"]',
  '#open-app': '#open-app',
};

/** The V of a ladder anchor, or null for a flow anchor / unknown hash. Pure. */
export function ladderAnchorV(hash: string, ladder: Pick<Ladder, 'vOf'>): number | null {
  const ch = LADDER_ANCHORS[hash];
  if (!ch) return null;
  return ch === 'H' ? 0 : ladder.vOf(ch);
}

export function isKnownAnchor(hash: string): boolean {
  return hash in LADDER_ANCHORS || hash in FLOW_ANCHORS;
}

/** The document scroll position (px) an anchor resolves to, or null when it cannot. */
export function anchorPx(hash: string, ladder: Pick<Ladder, 'vOf'>, rvhPx: number): number | null {
  const v = ladderAnchorV(hash, ladder);
  if (v !== null) return Math.round(v * rvhPx);
  const sel = FLOW_ANCHORS[hash];
  if (!sel || typeof document === 'undefined') return null;
  const el = document.querySelector(sel);
  if (!el) return null;
  return Math.round(el.getBoundingClientRect().top + window.scrollY);
}

// ---------------------------------------------------------------------------
// re-entry
// ---------------------------------------------------------------------------

type Store = Pick<Storage, 'getItem' | 'removeItem'>;

/** `sessionStorage[RETURN_KEY]` as a V, read ONCE and deleted on read (§4.16 rule 3). */
export function takeReturnV(store: Store | null): number | null {
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(RETURN_KEY);
    store.removeItem(RETURN_KEY);
  } catch {
    return null;
  }
  if (raw === null || raw.trim() === '') return null;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

export type Entry =
  | { kind: 'cold' }
  | { kind: 'hash'; hash: string }
  | { kind: 'return'; v: number };

/** What the loader should do on mount (§4.16 rule 2). A hash wins over a stored return. */
export function readEntry(hash: string, returnV: number | null): Entry {
  if (hash && hash !== '#' && isKnownAnchor(hash)) return { kind: 'hash', hash };
  if (returnV !== null) return { kind: 'return', v: returnV };
  return { kind: 'cold' };
}

/** The px an entry jumps to, resolved against the live layout. */
export function entryPx(e: Entry, ladder: Pick<Ladder, 'vOf'>, rvhPx: number): number | null {
  if (e.kind === 'hash') return anchorPx(e.hash, ladder, rvhPx);
  if (e.kind === 'return') return Math.round(e.v * rvhPx);
  return null;
}

// ---------------------------------------------------------------------------
// the reduced ladder (§9.2): eight stills, 4.6 V
// ---------------------------------------------------------------------------

/**
 * The reduced chapter a desktop chapter stands for: an approach or a feed cut is read as the hold
 * it leads into, which is what the reduced ladder keeps (its chapters reuse the hold ids).
 */
export const REDUCED_HOLD: Readonly<Record<ChapterId, ChapterId>> = {
  H: 'H', '1a': '1b', '1b': '1b', '2a': '2b', '2b': '2b', '3a': '3b', '3b': '3b',
  '4c': '4b', '4b': '4b', '5c': '5b', '5b': '5b', '6': '6h', '6h': '6h', '7c': '7b', '7b': '7b',
};
/** A hair inside a reduced chapter, so a jump lands in it and not on the boundary before it. */
export const REDUCED_IN_V = 0.02;

/** The reduced V that a DESKTOP V (a nav index row, a stored `RETURN_KEY`) stands for. Pure. */
export function reducedVOf(vDesktop: number, desktop: Pick<Ladder, 'at' | 'totalV'>, reduced: Pick<Ladder, 'chapters' | 'totalV'>): number {
  if (!(vDesktop > 0)) return 0;
  if (vDesktop >= desktop.totalV) return reduced.totalV;
  const id = REDUCED_HOLD[desktop.at(vDesktop).chapter];
  if (id === 'H') return 0;
  const c = reduced.chapters.find((x) => x.id === id);
  return c ? c.v0 + REDUCED_IN_V : 0;
}

/** §9.2's reduced anchor values: `#top` V 0, `#how` V 0.5, `#proof` V 3.9 (the chapters' starts). */
export function reducedAnchorV(hash: string, reduced: Pick<Ladder, 'chapters'>): number | null {
  if (hash === '#top') return 0;
  const id = hash === '#how' ? '1b' : hash === '#proof' ? '7b' : null;
  const c = id ? reduced.chapters.find((x) => x.id === id) : undefined;
  return c ? c.v0 + REDUCED_IN_V : null;
}

/** The document px a reduced-path entry or jump resolves to; flow anchors through the live rect. */
export function reducedPx(
  to: Entry | { kind: 'v'; v: number },
  desktop: Pick<Ladder, 'at' | 'totalV'>, reduced: Pick<Ladder, 'chapters' | 'totalV'>, rvhPx: number,
): number | null {
  if (to.kind === 'cold') return null;
  if (to.kind === 'v' || to.kind === 'return') return Math.round(reducedVOf(to.v, desktop, reduced) * rvhPx);
  const v = reducedAnchorV(to.hash, reduced);
  if (v !== null) return Math.round(v * rvhPx);
  const sel = FLOW_ANCHORS[to.hash];
  if (!sel || typeof document === 'undefined') return null;
  const el = document.querySelector(sel);
  return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
}
