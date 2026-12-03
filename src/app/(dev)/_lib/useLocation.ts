'use client';
/**
 * src/app/(dev)/_lib/useLocation.ts — reading the URL in a dev page. Owner `core` (scaffold).
 *
 * `useSyncExternalStore`, not `useState` + `useEffect`. Three reasons, all of them things the
 * gates caught:
 *
 *   1. `setState` inside an effect body is a LINT ERROR here (`react-hooks/set-state-in-effect`),
 *      and the rule is right: it causes a cascading second render on every page load.
 *   2. Reading `window.location` during render breaks the prerender, because `window` does not
 *      exist there. `getServerSnapshot` returns the empty string instead, so the shell renders.
 *   3. The server `searchParams` prop is not an option: under Cache Components, touching it
 *      outside a `<Suspense>` boundary surfaces the blocking-prerender-runtime insight, and a
 *      dev harness has no static shell worth splitting.
 *
 * `popstate` keeps the value live when a parameter is edited by hand in the address bar.
 */
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener('hashchange', onChange);
  };
}

/** `window.location.search`, or `''` during the prerender. */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => '');
}

/** `window.location.pathname`, or `''` during the prerender. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => '');
}
