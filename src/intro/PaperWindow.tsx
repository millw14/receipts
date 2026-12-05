'use client';
/**
 * src/intro/PaperWindow.tsx — the four paper panels around the world. Owner `domA`. DESIGN §4.0.
 *
 * Markup only. Every edge comes from `paperWindow.ts`, which writes `--r-win-*` on <html>; this
 * component renders the sheets that read them and hands the caller the engine on mount.
 *
 *   .r-pw                 the parent; its 1u ink drop-shadow is the hole's hairline
 *     .r-pw-veil          reduced motion's shutter (opacity only)
 *     .r-pw-panel × 4     `clip-path: inset()` sheets: paper + dot grid, both feeding (P1)
 *       .r-pw-strip × 2   band 1 of each side: the punched tractor strip
 *     .r-pw-teeth         the tear teeth on the top edge
 *   .r-pw-hole            invisible; the hole's rect, for measurement
 *
 * The tractor strips are repeated inside each panel rather than drawn once on top: a strip drawn
 * over the panels would also draw over the hole in `full`, where there is no side paper at all.
 * Inside the panels they are clipped exactly as the paper is.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { WindowState } from '@/stage/types';
import { PaperWindowEngine } from './paperWindow';
import { followStillCards } from './stillsBand';
import './intro.css';

export interface PaperWindowProps {
  /** The state painted on mount. The loader starts `closed`; a re-entry or harness may not. */
  initial?: WindowState;
  /** Receives the engine once it has measured and written its first edges. */
  onReady?: (api: PaperWindowEngine) => void;
  /** Force reduced motion on or off; defaults to the media query. */
  reduced?: boolean;
}

const EDGES = ['t', 'r', 'b', 'l'] as const;

// `useLayoutEffect` warns during a server render; the edges must be written before first paint.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function PaperWindow({ initial = 'closed', onReady, reduced }: PaperWindowProps) {
  const root = useRef<HTMLDivElement | null>(null);
  const veil = useRef<HTMLDivElement | null>(null);
  // One engine per mount, created lazily so a server render never touches `window`.
  const [engine] = useState(() => new PaperWindowEngine({ initial, reduced }));
  const ready = useRef(onReady);

  useEffect(() => { ready.current = onReady; }, [onReady]);

  useIsoLayoutEffect(() => {
    engine.attach(root.current, veil.current);
    // The stills path (§9.2) has no MobileBand: there the mobile hole's foot follows the live
    // card instead (stillsBand.ts, ERRATA 2026-12-05 09:15).
    const stills = root.current?.closest<HTMLElement>('[data-r-stills-path]') ?? null;
    const unfollow = stills ? followStillCards(engine, stills) : null;
    ready.current?.(engine);
    return () => {
      unfollow?.();
      engine.detach();
    };
  }, [engine]);

  return (
    <>
      <div ref={root} className="r-pw" aria-hidden="true" data-r-pw="">
        <div ref={veil} className="r-pw-veil" />
        {EDGES.map((e) => (
          <div key={e} className="r-pw-panel" data-edge={e}>
            <i className="r-pw-strip" data-side="l" />
            <i className="r-pw-strip" data-side="r" />
          </div>
        ))}
        <div className="r-pw-teeth" />
      </div>
      <div className="r-pw-hole" aria-hidden="true" />
    </>
  );
}

export default PaperWindow;
