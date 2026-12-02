"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Tiny stale-while-revalidate store: module-level cache, request dedupe,
// optional polling that pauses while the tab is hidden.

type Entry = { data?: unknown; error?: Error; at: number; inflight?: Promise<unknown> };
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
      cache.set(key, { data, at: Date.now() });
      emit(key);
      return data;
    })
    .catch((error: Error) => {
      cache.set(key, { data: cache.get(key)?.data, error, at: Date.now() });
      emit(key);
      throw error;
    });
  cache.set(key, { ...(e ?? { at: 0 }), inflight: p });
  return p;
}

/** Seed or replace a cached value (e.g. after a successful write). */
export function primeApi<T>(key: string, data: T) {
  cache.set(key, { data, at: Date.now() });
  emit(key);
}

const noop = () => () => {};

export function useApi<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  opts: { refreshMs?: number; maxAgeMs?: number } = {},
) {
  const { refreshMs, maxAgeMs = 5_000 } = opts;
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const subscribe = useCallback((fn: () => void) => (key ? subscribeKey(key, fn) : noop()), [key]);
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? cache.get(key) : undefined),
    () => undefined,
  );

  useEffect(() => {
    if (!key) return;
    const e = cache.get(key);
    if (!e || (!e.inflight && Date.now() - e.at > maxAgeMs)) load(key, () => fetcherRef.current()).catch(() => {});
    if (!refreshMs) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      load(key, () => fetcherRef.current()).catch(() => {});
    }, refreshMs);
    return () => clearInterval(timer);
  }, [key, refreshMs, maxAgeMs]);

  const refresh = useCallback(() => {
    if (key) return load(key, () => fetcherRef.current()).catch(() => undefined);
  }, [key]);

  return {
    data: entry?.data as T | undefined,
    error: entry?.error,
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
