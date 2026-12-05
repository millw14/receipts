/**
 * src/intro/stillsBand.ts — the stills path's mobile window follows its card. Owner introP.
 *
 * ERRATA 2026-12-05 09:15 ("Reduced motion on phones"): below 1240 px the stills path (§9.2,
 * IntroRoot) has no MobileBand, so the `mobile` hole's foot sat at its 40 % default while the
 * chapter's card (`.r-rd-card`, `.r-rd-aerial`: 16 px off the foot, as tall as its copy) stood
 * wherever its height put it. At 390 × 844 that left a band of bare paper between the still and
 * the card on 1b (58 px), 2b (19 px) and 6h (217 px), and 111 of 189 reduced samples showed one.
 * The ruling allows either the picture under the cards or the window following the band "as in
 * full motion"; this is the second, by eye: run to the foot under the card, the picture would show
 * through the card's toothed bottom edge and the 16 px of paper under it would turn to picture.
 * So the hole's foot is the live card's top, as full motion's is the open band's top
 * (`readMobileBandInset`): the still always reaches the card, never past it.
 *
 * A yielded layer (7b's, while the manifesto tape hangs: IntroRoot sets the band inset 0) and the
 * hero (its own `mobileHero` state) take no part. The engine reads it as `WindowMetrics.rest`,
 * under the band and over the default, so nothing changes on the WebGL path or on the desktop.
 */
import type { PaperWindowEngine } from './paperWindow';

/** The mobile artboard (§9.1, §9.6), as IntroRoot names it. */
export const STILLS_NARROW_MQ = '(max-width: 1239.98px)';

/** The live chapter's card on the stills path; a yielded layer is not one. */
export const STILLS_CARD_SEL = '.r-rd-layer[data-live]:not([data-yield]) :is(.r-rd-card, .r-rd-aerial)';

/** The bottom inset that puts the hole's foot on the live card's top, or null with no card. */
export function stillsRestInset(scope: ParentNode, h: number): number | null {
  const el = scope.querySelector<HTMLElement>(STILLS_CARD_SEL);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!(r.height > 0)) return null;
  return Math.max(0, Math.min(h, h - r.top));
}

/**
 * Keep `engine`'s rest inset on the live card inside `scope` (the stills path's root): on a swap
 * (`data-live`, which IntroRoot toggles right after `engine.set`, in the same task, so the edge
 * lands before the frame paints), a yield (`data-yield`), a card's reflow and a resize.
 */
export function followStillCards(engine: PaperWindowEngine, scope: HTMLElement): () => void {
  const mq = window.matchMedia(STILLS_NARROW_MQ);
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => sync());
  const watched = new WeakSet<Element>();
  function sync(): void {
    if (ro) {
      scope.querySelectorAll(':is(.r-rd-card, .r-rd-aerial)').forEach((el) => {
        if (watched.has(el)) return;
        watched.add(el);
        ro.observe(el);
      });
    }
    const h = engine.metrics().h || document.documentElement.clientHeight || window.innerHeight;
    engine.setRestBand(mq.matches ? stillsRestInset(scope, h) : null);
  }
  const mo = new MutationObserver(sync);
  mo.observe(scope, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-live', 'data-yield'] });
  window.addEventListener('resize', sync, { passive: true });
  mq.addEventListener('change', sync);
  sync();
  return () => {
    mo.disconnect();
    ro?.disconnect();
    window.removeEventListener('resize', sync);
    mq.removeEventListener('change', sync);
    engine.setRestBand(null);
  };
}
