// Tiny in-process caches. Kept on globalThis so `next dev` HMR doesn't drop them.

type Entry<T> = { value?: T; at: number; inflight?: Promise<T> };

const g = globalThis as unknown as {
  __rcptTtl?: Map<string, Entry<unknown>>;
  __rcptLru?: Map<string, LruCache<unknown>>;
};
const ttlStore = (g.__rcptTtl ??= new Map());

/**
 * Return the cached value for `key` if younger than `ttlMs`, otherwise run `fn`.
 * Concurrent callers share one in-flight promise. Errors are not cached; a stale
 * value is served (once) if the refresh fails.
 */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const e = ttlStore.get(key) as Entry<T> | undefined;
  if (e && e.value !== undefined && now - e.at < ttlMs) return e.value;
  if (e?.inflight) return e.inflight;
  const p = fn()
    .then((value) => {
      ttlStore.set(key, { value, at: Date.now() });
      return value;
    })
    .catch((err) => {
      const prev = ttlStore.get(key) as Entry<T> | undefined;
      if (prev?.value !== undefined) {
        ttlStore.set(key, { value: prev.value, at: prev.at });
        return prev.value;
      }
      ttlStore.delete(key);
      throw err;
    });
  ttlStore.set(key, { ...(e ?? { at: 0 }), inflight: p });
  return p;
}

export function invalidate(prefix: string) {
  for (const k of ttlStore.keys()) if (k.startsWith(prefix)) ttlStore.delete(k);
}

/** Bounded map with least-recently-used eviction (for immutable data like final candles). */
export class LruCache<T> {
  private map = new Map<string, T>();
  constructor(private max: number) {}
  get(k: string): T | undefined {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: T) {
    if (this.map.has(k)) this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size() {
    return this.map.size;
  }
}

export function lru<T>(name: string, max: number): LruCache<T> {
  const store = (g.__rcptLru ??= new Map());
  let c = store.get(name) as LruCache<T> | undefined;
  if (!c) {
    c = new LruCache<T>(max);
    store.set(name, c as LruCache<unknown>);
  }
  return c;
}

/** Run `fn` over items with at most `n` in flight. */
export async function mapLimit<I, O>(items: I[], n: number, fn: (item: I, i: number) => Promise<O>): Promise<O[]> {
  const out: O[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
