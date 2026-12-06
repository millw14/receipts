"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

// Tiny stale-while-revalidate store: module-level cache, request dedupe,
// optional polling that pauses while the tab is hidden.

/**
 * `at` is the last attempt; `okAt` the last attempt that SUCCEEDED. A failed refresh keeps the old
 * `data` (stale-while-revalidate) and sets `error`, so a screen can tell "live" from "the last
 * answer, which may be old" instead of printing a frozen value under a live chip (app10, HON-05).
 */
type Entry = { data?: unknown; error?: Error; at: number; okAt?: number; inflight?: Promise<unknown> };
const cache = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();

function emit(key: string) {
  listeners.get(key)?.forEach((fn) => fn());
}

function subscribeKey(key: string, fn: () => void) {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(fn);
  return () => {
    set!.delete(fn);
  };
}

function load<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const e = cache.get(key);
  if (e?.inflight) return e.inflight as Promise<T>;
  const p = fetcher()
    .then((data) => {
      const at = Date.now();
      cache.set(key, { data, at, okAt: at });
      emit(key);
      return data;
    })
    .catch((error: Error) => {
      const prev = cache.get(key);
      cache.set(key, { data: prev?.data, okAt: prev?.okAt, error, at: Date.now() });
      emit(key);
      throw error;
    });
  cache.set(key, { ...(e ?? { at: 0 }), inflight: p });
  return p;
}

/** Seed or replace a cached value (e.g. after a successful write). */
export function primeApi<T>(key: string, data: T) {
  const at = Date.now();
  cache.set(key, { data, at, okAt: at });
  emit(key);
}

/**
 * A 4xx answer will not change by asking again, so it is not polled (app10, perf-04: /u/<not an
 * address> asked for its 400 every 30 s). 408 and 429 are about timing, not the request, and are.
 */
export function isClientError(e: unknown): boolean {
  const st = (e as { status?: unknown } | null | undefined)?.status;
  return typeof st === "number" && st >= 400 && st < 500 && st !== 408 && st !== 429;
}

/**
 * Whether a polled value can still be shown as LIVE: the last refresh succeeded and is no older
 * than two poll periods (one missed poll is tolerated, a second is not). DESIGN §5.8 rule 2: a
 * stale mark is never shown as live.
 */
export function isFresh(r: { data?: unknown; error?: unknown; okAt?: number }, now: number, refreshMs: number): boolean {
  if (r.data === undefined || r.error) return false;
  return r.okAt != null && now - r.okAt <= 2 * refreshMs + 1_000;
}

const noop = () => () => {};

export function useApi<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  opts: {
    refreshMs?: number;
    maxAgeMs?: number;
    /**
     * The server's own answer for `key`, read while it rendered the page (app10, perf-01): the
     * first paint, the server's HTML and the hydration all show it, and the client does not ask
     * again until `maxAgeMs` after it lands. Used only while the cache has nothing for `key`.
     */
    initial?: T;
  } = {},
) {
  const { refreshMs, maxAgeMs = 5_000, initial } = opts;
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // One stable entry per (key, initial): the snapshot must not change identity between reads.
  const seed = useMemo<{ key: string; entry: Entry } | null>(
    () => (key && initial !== undefined ? { key, entry: { data: initial, at: 0 } } : null),
    [key, initial],
  );
  const subscribe = useCallback((fn: () => void) => (key ? subscribeKey(key, fn) : noop()), [key]);
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? (cache.get(key) ?? (seed?.key === key ? seed.entry : undefined)) : undefined),
    () => (key && seed?.key === key ? seed.entry : undefined),
  );

  useEffect(() => {
    if (!key) return;
    let e = cache.get(key);
    if (!e && seed?.key === key) {
      // the server's answer becomes the cache's, timed by this clock (the server's may differ)
      const at = Date.now();
      e = { data: seed.entry.data, at, okAt: at };
      cache.set(key, e);
      emit(key);
    }
    if (!e || (!e.inflight && Date.now() - e.at > maxAgeMs)) load(key, () => fetcherRef.current()).catch(() => {});
    if (!refreshMs) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (isClientError(cache.get(key)?.error)) return;
      load(key, () => fetcherRef.current()).catch(() => {});
    }, refreshMs);
    return () => clearInterval(timer);
  }, [key, refreshMs, maxAgeMs, seed]);

  const refresh = useCallback(() => {
    if (key) return load(key, () => fetcherRef.current()).catch(() => undefined);
  }, [key]);

  return {
    data: entry?.data as T | undefined,
    error: entry?.error,
    /** When the shown `data` was last fetched successfully (undefined before the first success). */
    okAt: entry?.okAt,
    loading: !!key && entry?.data === undefined && !entry?.error,
    refresh,
  };
}

/** Ticks every `ms` — for countdowns and "3m ago" labels. Null until mounted. */
export function useNow(ms = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, ms);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [ms]);
  return now;
}
