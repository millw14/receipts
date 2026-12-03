/**
 * src/stage/bus.ts — the frame bus. Owner `core`.
 *
 * A typed, priority-ordered publish/subscribe channel. Lower priority runs first, which is
 * what makes DESIGN §3.6's five-row table (`BUS_PRIORITY`) enforceable: Lenis at -1 advances
 * the smoothed scroll before the ladder samples it at 0, so the world is never a frame behind
 * the DOM Lenis has already transformed.
 *
 * Subscribers added at the same priority run in insertion order. `on()` returns its own
 * unsubscribe and is safe to call during an `emit()` of the same event: the listener list is
 * snapshotted per emit, so a handler may add or remove handlers without disturbing the
 * in-flight dispatch.
 */
import type { Bus, BusMap } from './types';

type AnyFn = (p: never) => void;

interface Entry {
  fn: AnyFn;
  priority: number;
  /** Insertion sequence, so equal priorities keep their registration order. */
  seq: number;
  dead: boolean;
}

/** The concrete bus. `Bus` is the frozen contract; `count`/`clear` are core-only extras. */
export interface StageBus extends Bus {
  /** Live listener count for one event, for `debug.ts` leak accounting and tests. */
  count(e: keyof BusMap): number;
  /** Drops every listener. Called on `Stage.dispose()`. */
  clear(): void;
}

export function createBus(): StageBus {
  const lists = new Map<keyof BusMap, Entry[]>();
  let seq = 0;

  function on<E extends keyof BusMap>(e: E, fn: (p: BusMap[E]) => void, priority = 0): () => void {
    const entry: Entry = { fn: fn as unknown as AnyFn, priority, seq: seq++, dead: false };
    const list = lists.get(e);
    if (list) {
      list.push(entry);
      list.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    } else {
      lists.set(e, [entry]);
    }
    return () => {
      if (entry.dead) return;
      entry.dead = true;
      const cur = lists.get(e);
      if (!cur) return;
      const i = cur.indexOf(entry);
      if (i >= 0) cur.splice(i, 1);
      if (cur.length === 0) lists.delete(e);
    };
  }

  function emit<E extends keyof BusMap>(e: E, p: BusMap[E]): void {
    const list = lists.get(e);
    if (!list || list.length === 0) return;
    // Snapshot: a handler is allowed to subscribe or unsubscribe during dispatch.
    const snapshot = list.slice();
    for (const entry of snapshot) {
      if (entry.dead) continue;
      (entry.fn as unknown as (q: BusMap[E]) => void)(p);
    }
  }

  function count(e: keyof BusMap): number {
    return lists.get(e)?.length ?? 0;
  }

  function clear(): void {
    for (const list of lists.values()) for (const entry of list) entry.dead = true;
    lists.clear();
  }

  return { on, emit, count, clear };
}
