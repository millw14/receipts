/**
 * src/intro/fx/introBoot.ts — the intro's once-per-visit client state. Owner `road`.
 *
 * Everything the intro decides once, on the client, before its first real render (§4.16):
 * `history.scrollRestoration = 'manual'`, `--r-vh`, the entry (a known `location.hash`, else
 * `sessionStorage[RETURN_KEY]`, read ONCE and deleted), the gate verdict, the load registry and
 * the stage gate the loader waits on.
 *
 * WHY A MODULE STORE, READ THROUGH `useSyncExternalStore`. The server render has none of this,
 * so the first client render must match it (null), and the value arrives on the render after
 * hydration. `setState` in an effect body is a lint error here (`react-hooks/set-state-in-
 * effect`, as `(dev)/_lib/useLocation.ts` records), and building the registry or the deferred
 * in a `useMemo` reads the clock and reassigns a local during render (`purity`,
 * `immutability`). The visit's state is therefore opened once, outside React, and cached:
 * `getSnapshot` returns the same object on every call, which `useSyncExternalStore` requires.
 *
 * WHY THE CLOSE IS DEFERRED. The entry is read-once (the return flag is deleted on read), so a
 * StrictMode remount must NOT reopen it. A real unmount (the hand-off to `/app`, a client nav)
 * closes it on the next task; a StrictMode cleanup is followed by a re-run in the same commit,
 * which re-holds it first. `Stage.release()` uses the same zero-delay rule for the same reason.
 */
import { createLoadRegistry, LOADER_MIN_MS, type StageLoadRegistry } from '@/stage/loadRegistry';
import { detectMode, prefersReducedMotion, readFlags } from '@/stage/quality';
import type { Mode } from '@/stage/types';
import { readGate, type GateVerdict } from '@/intro/gate';
import { getIntroFeed, getIntroFeedRaw, subscribeIntro } from '@/intro/useIntroData';
import { installRvh, readEntry, takeReturnV, type Entry, type Rvh } from '@/intro/fx/scroll';

export interface Deferred {
  readonly p: Promise<void>;
  resolve(): void;
}

export interface IntroEntry {
  entry: Entry;
  shot: boolean;
  mode: Mode;
  reduced: boolean;
  search: string;
  rvh: Rvh;
  /** The loader's registry: the full form's 1.4 s floor, or the re-entry form's 0.6 s. */
  registry: StageLoadRegistry;
  /** Resolved once the stage has booted (or failed to): the loader's exit waits on it. */
  stageGate: Deferred;
}

export interface IntroBoot {
  /**
   * 1 for the page's first visit, +1 for every visit opened after a real close. IntroRoot keys
   * the experience on it: a client navigation back to `/` (Back, or the app's logo link) finds
   * the old tree kept alive by Next's `Activity`, with its state — a pressed hand-off among it.
   * A new visit must be a new tree, so a stale hand-off can never re-fire and a return re-enters
   * through the short loader like any other (§4.16 rule 2).
   */
  id: number;
  start: IntroEntry;
  gate: GateVerdict;
}

/** §4.16: the re-entry loader is 0.6 s; the registry's floor is the full loader's 1.4 s. */
export const SHORT_LOADER_MS = 600;

export function deferred(): Deferred {
  let done: () => void = () => {};
  const p = new Promise<void>((r) => { done = r; });
  return { p, resolve: () => done() };
}

/** Resolves when the intro feed's first poll settles (or after 4.5 s). */
export function firstPoll(): Promise<void> {
  return new Promise<void>((resolve) => {
    const settled = () => getIntroFeed().phase !== 'loading';
    if (settled()) { resolve(); return; }
    const timer = window.setTimeout(() => { un(); resolve(); }, 4500);
    const un = subscribeIntro(() => { if (settled()) { window.clearTimeout(timer); un(); resolve(); } });
  });
}

function rejectOnError(p: Promise<void>): Promise<void> {
  // The poll's own word, not the feed a reader sees: under `?autoplay=1` the pinned values stand in
  // for an unreachable /api/intro (useIntroData `standInFeed`, phase 'fallback'), and the loader's
  // CLOCK line must still read FALLBACK then, never OK (ERRATA 2026-12-05 15:40 "Autoplay data").
  // A first poll still unanswered at `firstPoll`'s 4.5 s ceiling reached no clock either.
  return p.then(() => {
    const phase = getIntroFeedRaw().phase;
    if (phase === 'error' || phase === 'loading') throw new Error('offline');
  });
}

/**
 * `?autoplay=1` (the demo recording) waits for the first poll's answer up to `firstPoll`'s own
 * ceiling instead of the registry's 2.0 s line timeout: /api/intro's sources each run under a 2.0 s
 * cap, so a first answer can land at 2.02 s, and the take then printed "CLOCK ........ FALLBACK"
 * over a live MARK (auto2 checker r1, 1 run in 9; re-cut on 2deb0a3, ERRATA 2026-12-06 01:55 (d)).
 * The loader's own 6.0 s ceiling still holds.
 */
export const AUTOPLAY_LINE_MS = 4500;
/**
 * A cold visit's CLOCK and MARK lines wait 2.6 s, not the registry's 2.0 s: the same 2.0 s source
 * cap means a first answer can land just past 2.0 s, and the loader then printed FALLBACK over a
 * live answer that arrived 20 ms later (r17, item 4b). The 0.6 s of slack only costs a visit whose
 * answer is slow; the loader's 6.0 s ceiling still holds. A re-entry keeps the registry's line.
 */
export const COLD_LINE_MS = 2600;

function session(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}

/** The short form runs the registry on a clock 0.8 s ahead, leaving a 0.6 s floor. */
const shortClock = () => Date.now() + (LOADER_MIN_MS - SHORT_LOADER_MS);

let current: IntroBoot | null = null;
let close: (() => void) | null = null;
let holders = 0;
let visits = 0;
/** The entry the next visit opens with, when a renewal hands it one (`renewIntroBoot`). */
let handed: Entry | null = null;
const listeners = new Set<() => void>();

function open(): IntroBoot {
  const prev = history.scrollRestoration;
  history.scrollRestoration = 'manual';
  const rvh = installRvh();
  const search = window.location.search;
  const flags = readFlags(search);
  // A renewal hands its entry over; the stored return is still read once (and deleted) either way.
  const stored = readEntry(window.location.hash, takeReturnV(session()));
  const entry = handed ?? stored;
  handed = null;
  // The loader always opens at the top; a re-entry jumps from there behind a shutter.
  window.scrollTo(0, 0);
  const short = entry.kind !== 'cold';
  const registry = short ? createLoadRegistry(shortClock) : createLoadRegistry();
  const poll = rejectOnError(firstPoll());
  const autoplay = !short && new URLSearchParams(search).get('autoplay') === '1';
  const line = autoplay ? { timeoutMs: AUTOPLAY_LINE_MS } : short ? undefined : { timeoutMs: COLD_LINE_MS };
  registry.add('CLOCK', poll, line);
  registry.add('MARK', poll, line);
  close = () => {
    rvh.dispose();
    history.scrollRestoration = prev;
  };
  visits += 1;
  // The gate first: only the WebGL path reads the stage's mode (IntroExperience). `detectMode`
  // probes WebGL2 through `lowEndGate`, a throwaway context, and a stills path creates none
  // (ERRATA 2026-12-05 10:40: a phone held sideways gets no canvas and no WebGL context).
  const gate = readGate(search);
  return {
    id: visits,
    gate,
    start: {
      entry, shot: flags.shot, mode: gate.path === 'webgl' ? detectMode(search) : 'reduced',
      reduced: prefersReducedMotion(), search, rvh, registry, stageGate: deferred(),
    },
  };
}

/** `getSnapshot`: opens the visit on first read, then returns the same object until closed. */
export function readIntroBoot(): IntroBoot {
  if (!current) current = open();
  return current;
}

/** `getServerSnapshot`: nothing is decided on the server. */
export function readIntroBootServer(): null {
  return null;
}

/**
 * The visit never changes while it is open; a subscriber hears only a renewal (a rotation across
 * the short-landscape gate), after which `readIntroBoot` opens the next visit.
 */
export function subscribeIntroBoot(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/**
 * Close the open visit now and open the next one on the next read, entering at `entry` (ERRATA
 * 2026-12-05 10:40: a phone turned across the short-landscape gate changes path, WebGL ⇄ stills).
 * The next visit reads its gate afresh, so it takes the path the new viewport is owed, and it
 * enters like a return: the short loader, then a jump to the reader's chapter behind a shutter.
 * IntroRoot keys its tree on the visit, so the old path unmounts whole (the stage releases its
 * WebGL context) before the new one mounts. Nothing is written to sessionStorage or the URL.
 */
export function renewIntroBoot(entry: Entry): void {
  if (!current) return;
  close?.();
  close = null;
  current = null;
  handed = entry;
  for (const cb of [...listeners]) cb();
}

/** Hold the visit open for a mounted root; the returned release closes it on the next task. */
export function holdIntroBoot(): () => void {
  holders += 1;
  return () => {
    holders -= 1;
    window.setTimeout(() => {
      if (holders > 0) return;
      close?.();
      close = null;
      current = null;
    }, 0);
  };
}
