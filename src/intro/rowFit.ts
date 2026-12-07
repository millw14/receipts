'use client';

import { useEffect, type RefObject } from 'react';

/**
 * A receipt block whose longest row would run past its measure sets in the house mono's condensed
 * cut instead (Martian Mono's wdth axis, loaded in layout.tsx): every row of the block, so the rows
 * stay one face. H18-01's `BUILDER FEE · 5 BPS → REGISTERED CALLER` is the row that needs it: the
 * desktop card clipped it at 1240 – 1280 (`…REGISTERED CAL`), the 1440 card holds it whole.
 */
export const ROW_FIT_ATTR = 'data-cond';
/**
 * Where a block may grow (the stills document, unlike a scrubbed card or the capped band), a row
 * that still overflows condensed wraps its value onto a line of its own, set to the right.
 */
export const ROW_WRAP_ATTR = 'data-wrap';

const over = (box: HTMLElement, rowSel: string) =>
  Array.from(box.querySelectorAll<HTMLElement>(rowSel)).some((r) => r.scrollWidth > r.clientWidth + 0.5);

/** Sets `data-cond` on `box` when one of its `rowSel` rows overflows, then (`wrap`) `data-wrap` if one still does. */
export function fitRows(box: HTMLElement, rowSel: string, wrap = false): 'fit' | 'cond' | 'wrap' {
  box.removeAttribute(ROW_FIT_ATTR);
  box.removeAttribute(ROW_WRAP_ATTR);
  if (!over(box, rowSel)) return 'fit';
  box.setAttribute(ROW_FIT_ATTR, '');
  if (!wrap || !over(box, rowSel)) return 'cond';
  box.setAttribute(ROW_WRAP_ATTR, '');
  return 'wrap';
}

/** `fitRows` on mount, on every resize of the block, and once the fonts have loaded. */
export function useRowFit<E extends HTMLElement>(ref: RefObject<E | null>, rowSel: string, wrap = false): void {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const run = () => { fitRows(box, rowSel, wrap); };
    run();
    // Only a change of measure refits: a wrap grows the block's height, and that is not one.
    let w = box.clientWidth;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (box.clientWidth === w) return;
      w = box.clientWidth;
      run();
    });
    ro?.observe(box);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) run(); });
    return () => {
      live = false;
      ro?.disconnect();
    };
  }, [ref, rowSel, wrap]);
}
