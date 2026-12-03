'use client';
/**
 * src/intro/useDirector.ts — the four hooks every DOM owner binds through. Owner `road`.
 *
 * DESIGN §3.6. `domA`, `domB`, `domC` and `mobile` reach the ladder only through these:
 *
 *   useIntroTrack  build a paused timeline once, register it against a chapter, kill it on unmount
 *   useAnchor      attach a projected world anchor to a DOM node, written imperatively
 *   useChapter     re-render ONLY when the chapter changes
 *   useFrame       a per-frame imperative callback that never re-renders
 *
 * There is nothing else to export. A fifth hook that handed out `FrameState` as React state
 * would re-render at 60 Hz, which is the thing §3.6 exists to prevent.
 *
 * TWO SIGNATURES DIFFER FROM DESIGN §3.6 BY ONE WORD, and they have to. §3.6 writes the
 * return type as `React.RefObject<E>`; under React 19's types `RefObject<T>` is `{ current: T }`
 * and is invariant, so a `RefObject<E>` cannot be passed to `ref=`, which wants
 * `RefObject<E | null>`. `useRef<E>(null)` produces exactly `RefObject<E | null>` and that is
 * what is returned. Logged in ERRATA.
 *
 * `useChapter` is a `useSyncExternalStore`, not a `useState` plus a subscribe. The subscribe
 * form has to reconcile the current chapter from inside an effect, which is a synchronous
 * setState in an effect — `react-hooks/set-state-in-effect`, an error in this tree, and a
 * cascading render even where it is allowed. The store form reads the Director's live chapter
 * as its snapshot and React bails out of the re-render when the string is unchanged.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import { getDirector, peekDirector } from './director';
import type { AnchorPoint, ChapterId, FrameState } from '@/stage/types';

// ---------------------------------------------------------------------------
// Dependency identity, without a spread in a dependency array
// ---------------------------------------------------------------------------

const objectIds = new WeakMap<object, number>();
let objectSeq = 0;

/** A stable token for one dependency: by value for primitives, by identity for everything else. */
function depToken(d: unknown): string {
  if (d === null) return 'null';
  const t = typeof d;
  if (t === 'object' || t === 'function') {
    const o = d as object;
    let n = objectIds.get(o);
    if (n === undefined) {
      objectSeq += 1;
      n = objectSeq;
      objectIds.set(o, n);
    }
    return `@${n}`;
  }
  return `${t}:${String(d)}`;
}

/**
 * Fold a caller's `deps` into one string so the effect below can depend on it.
 *
 * Spreading `deps` into a dependency array is what this replaces: a spread element makes the
 * array's length vary between renders, which React forbids, and the hooks lint cannot check
 * it. The token is `Object.is`-equivalent — identity for objects and functions, value for
 * primitives — so it changes exactly when a real dependency array would have.
 */
function depsKey(deps: readonly unknown[] | undefined): string {
  if (deps === undefined) return '';
  let out = '';
  for (let i = 0; i < deps.length; i += 1) out += `\u0001${depToken(deps[i])}`;
  return out;
}

// ---------------------------------------------------------------------------
// useIntroTrack
// ---------------------------------------------------------------------------

/**
 * Build the timeline once, register it against `ch`, kill it on unmount. Returns the ref to
 * attach to the element the timeline animates.
 *
 * The timeline must be built `{ paused: true, immediateRender: false }` with no `.play()`,
 * `.restart()` or `ScrollTrigger` (DESIGN §3.6 rule 1). `Director.track` throws in development
 * if it is not paused or if it carries a ScrollTrigger, so the mistake surfaces at the call
 * site rather than as a card that drifts out of sync two chapters later.
 */
export function useIntroTrack<E extends HTMLElement = HTMLDivElement>(
  ch: ChapterId,
  build: (el: E) => gsap.core.Timeline,
  o?: { range?: [number, number]; deps?: unknown[] },
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  const buildRef = useRef(build);
  const r0 = o?.range?.[0];
  const r1 = o?.range?.[1];
  const key = depsKey(o?.deps);

  useEffect(() => { buildRef.current = build; }, [build]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const tl = buildRef.current(el);
    const range: [number, number] | undefined = r0 === undefined || r1 === undefined ? undefined : [r0, r1];
    const un = getDirector().track(ch, tl, range ? { range } : undefined);
    return () => {
      un();
      tl.kill();
    };
  }, [ch, r0, r1, key]);

  return ref;
}

// ---------------------------------------------------------------------------
// useAnchor
// ---------------------------------------------------------------------------

/**
 * Attach a world anchor to a DOM node. `apply` writes transforms or attributes directly; it
 * never sets state, and a setter called from it throws in development (the Director resolves
 * anchors inside the frame phase).
 *
 * `name` is one of RoadWorld's seven aliases — `printerSlot`, `pad`, `audHead`, `callerHead`,
 * `c31top`, `phone`, `spikeTop` — or a full `${prop}.${anchor}` key. The callback fires only
 * when the point moved more than 0.5 px or its visibility changed, so a still frame does no
 * DOM work at all.
 */
export function useAnchor<E extends Element = SVGElement>(
  name: string,
  apply: (el: E, p: AnchorPoint) => void,
): RefObject<E | null> {
  const ref = useRef<E | null>(null);
  const applyRef = useRef(apply);

  useEffect(() => { applyRef.current = apply; }, [apply]);

  useEffect(() => getDirector().anchor(name, (p) => {
    const el = ref.current;
    if (el) applyRef.current(el, p);
  }), [name]);

  return ref;
}

// ---------------------------------------------------------------------------
// useChapter
// ---------------------------------------------------------------------------

/** `onChapter` is the only Director call allowed to drive React state (DESIGN §3.6 rule 2). */
function subscribeChapter(onStoreChange: () => void): () => void {
  return getDirector().onChapter(() => { onStoreChange(); });
}

/**
 * Read without creating the singleton: a snapshot is taken during render, and `getDirector()`
 * installs the dev frame guard and attaches to the bus, neither of which belongs in a render.
 */
function chapterSnapshot(): ChapterId {
  return peekDirector()?.state.chapter ?? 'H';
}

/** The server render has no Director and no scroll; the ladder starts at chapter `H`. */
function chapterServerSnapshot(): ChapterId {
  return 'H';
}

/**
 * The live chapter. Re-renders only when it changes — at most once per chapter boundary, which
 * is the whole commit budget of DESIGN §3.6 (≤ 14 for a full 15-chapter desktop pass).
 */
export function useChapter(): ChapterId {
  return useSyncExternalStore(subscribeChapter, chapterSnapshot, chapterServerSnapshot);
}

// ---------------------------------------------------------------------------
// useFrame
// ---------------------------------------------------------------------------

/**
 * A per-frame imperative callback at bus priority 1. Never re-renders.
 *
 * `fn` is read through a ref, so passing an inline closure does not re-subscribe every render;
 * only `priority` re-registers. Imperative DOM writes only — `HudTape`'s crosshair, a
 * transform, an attribute. A React setter called in here throws in development.
 */
export function useFrame(fn: (s: FrameState) => void, priority = 0): void {
  const fnRef = useRef(fn);

  useEffect(() => { fnRef.current = fn; }, [fn]);

  useEffect(() => getDirector().onFrame((s) => { fnRef.current(s); }, priority), [priority]);
}
