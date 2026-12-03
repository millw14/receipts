'use client';
/**
 * src/app/(dev)/dev/window/page.tsx — the PaperWindow harness. Owner `core` (scaffold).
 *
 * `domA`'s acceptance drives `/dev/window?state=hero` and `?section=spike`, so both are parsed
 * here and published on `window.__rcptWindow` for `_views/domA.tsx` to read — the same
 * page-specific-handle rule as `/dev/figure` (BUILD-PLAN §2 item 5).
 *
 * The ten states are the frozen contract's `WindowState`, so an unknown `?state=` falls back
 * to `hero` rather than reaching `PaperWindow.set()` with something it has no transition for.
 */
import { useEffect } from 'react';
import type { WindowState } from '@/stage/types';
import { useSearch } from '../../_lib/useLocation';
import ViewSlot from '../_views/ViewSlot';

const STATES: readonly string[] = [
  'closed', 'slot', 'hero', 'nav', 'textL', 'textR', 'full', 'covered', 'mobile', 'mobileHero',
];

export interface WindowHandle { state: WindowState; section: string | null }

declare global {
  var __rcptWindow: WindowHandle | undefined;
}

export default function DevWindowPage() {
  const p = new URLSearchParams(useSearch());
  const raw = p.get('state');
  const state = (STATES.includes(raw ?? '') ? raw : 'hero') as WindowState;
  const section = p.get('section');

  useEffect(() => {
    window.__rcptWindow = { state, section };
    return () => { delete window.__rcptWindow; };
  }, [state, section]);

  return (
    <>
      <ViewSlot owner="domA" />
      <div
        style={{
          position: 'fixed', right: 8, bottom: 8, zIndex: 60, padding: '4px 7px',
          background: 'rgba(236,234,228,.86)', border: '1px solid #16112B',
        }}
      >
        {`state ${state}${section ? `  section ${section}` : ''}`}
      </div>
    </>
  );
}
