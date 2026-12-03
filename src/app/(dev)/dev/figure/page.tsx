'use client';
/**
 * src/app/(dev)/dev/figure/page.tsx — the figure harness. Owner `core` (scaffold).
 *
 * `fig`'s acceptance drives `/dev/figure?who=caller&T=…`, so the two parameters are parsed
 * here and handed to `_views/fig.tsx` on `window.__rcptFigure` — the page-specific handle
 * BUILD-PLAN §2 item 5 allows: named by the page that owns it, exposed with no query flag,
 * because the whole `(dev)` group 404s in production.
 *
 * Until `fig` lands, the slot prints what is missing and the handle still carries the parsed
 * query, so `fig` can develop against it from their first commit.
 *
 * `who` and `T` are kept as PRIMITIVES through the effect's dependency list and the handle
 * object is built inside the effect: a fresh object in the deps would re-run it every render.
 */
import { useEffect } from 'react';
import { useSearch } from '../../_lib/useLocation';
import ViewSlot from '../_views/ViewSlot';

export interface FigureHandle { who: 'caller' | 'auditor'; T: number }

declare global {
  var __rcptFigure: FigureHandle | undefined;
}

export default function DevFigurePage() {
  const p = new URLSearchParams(useSearch());
  const who: FigureHandle['who'] = p.get('who') === 'auditor' ? 'auditor' : 'caller';
  const rawT = Number(p.get('T') ?? '0');
  const T = Number.isFinite(rawT) ? rawT : 0;

  useEffect(() => {
    window.__rcptFigure = { who, T };
    return () => { delete window.__rcptFigure; };
  }, [who, T]);

  return (
    <>
      <ViewSlot owner="fig" />
      <div
        style={{
          position: 'fixed', right: 8, bottom: 8, zIndex: 60, padding: '4px 7px',
          background: 'rgba(236,234,228,.86)', border: '1px solid #16112B',
        }}
      >
        {`who ${who}  T ${T.toFixed(2)}`}
      </div>
    </>
  );
}
