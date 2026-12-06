/**
 * src/intro/fx/introBoot.test.ts — the visit store's read-once rules. Owner `road`.
 *
 * `useSyncExternalStore` requires a stable snapshot, the return flag is read once and deleted,
 * and a StrictMode cleanup → re-run must not reopen the visit (it would lose the flag), while a
 * real unmount must close it so the next visit reads afresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURN_KEY } from '@/design/tokens';

vi.mock('@/intro/useIntroData', () => ({
  getIntroFeed: () => ({ phase: 'live', data: {} }),
  getIntroFeedRaw: () => ({ phase: 'live', data: {} }),
  subscribeIntro: () => () => {},
}));
vi.mock('@/intro/gate', () => ({ readGate: () => ({ path: 'webgl', mode: null, reason: null }) }));
vi.mock('@/stage/quality', () => ({
  detectMode: () => 'desktop',
  prefersReducedMotion: () => false,
  readFlags: (s: string) => ({ shot: s.includes('shot=1') }),
}));

class MemStore {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? (this.m.get(k) as string) : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
}

let store: MemStore;
let disposed = 0;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  store = new MemStore();
  disposed = 0;
  const props = new Map<string, string>();
  vi.stubGlobal('history', { scrollRestoration: 'auto' });
  vi.stubGlobal('document', {
    documentElement: { style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) } },
  });
  vi.stubGlobal('window', {
    location: { search: '?shot=1', hash: '' },
    sessionStorage: store,
    innerWidth: 1440,
    innerHeight: 900,
    scrollTo: () => {},
    addEventListener: () => {},
    removeEventListener: () => { disposed += 1; },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the visit store', () => {
  it('returns the same snapshot on every read, and reads the return flag once', async () => {
    store.setItem(RETURN_KEY, '9.2');
    const b = await import('./introBoot');
    const a = b.readIntroBoot();
    expect(b.readIntroBoot()).toBe(a);
    expect(a.start.entry.kind).toBe('return');
    expect(store.getItem(RETURN_KEY)).toBeNull();
    expect(history.scrollRestoration).toBe('manual');
    expect(b.readIntroBootServer()).toBeNull();
  });

  it('survives a StrictMode cleanup → re-run, and closes on a real unmount', async () => {
    store.setItem(RETURN_KEY, '9.2');
    const b = await import('./introBoot');
    const first = b.readIntroBoot();
    // StrictMode: release, then re-hold in the same commit.
    const release1 = b.holdIntroBoot();
    release1();
    const release2 = b.holdIntroBoot();
    vi.runAllTimers();
    expect(b.readIntroBoot()).toBe(first);
    expect(first.start.entry.kind).toBe('return');
    expect(history.scrollRestoration).toBe('manual');
    // A real unmount: nothing re-holds it.
    release2();
    vi.runAllTimers();
    expect(history.scrollRestoration).toBe('auto');
    expect(disposed).toBeGreaterThan(0);
    const next = b.readIntroBoot();
    expect(next).not.toBe(first);
    // The flag was consumed by the first visit, so the next one is cold.
    expect(next.start.entry.kind).toBe('cold');
  });

  it('a deferred resolves exactly the promise it carries', async () => {
    const b = await import('./introBoot');
    const d = b.deferred();
    let done = false;
    void d.p.then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    d.resolve();
    await d.p;
    expect(done).toBe(true);
  });
});
