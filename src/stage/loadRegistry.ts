/**
 * src/stage/loadRegistry.ts — the loader's six lines. Owner `core`.
 *
 * DESIGN §4.1. Six `LoadLine`s print as their registry promises settle:
 *
 *     PAPER .............. OK      fonts.ready AND ensureCanvasFonts()
 *     INK ................ OK      grain + Worley textures generated
 *     PRINTER ............ OK      kit geometry built + outlines merged
 *     PEOPLE ............. OK      figures built
 *     CLOCK .............. OK      /api/intro slot (fallback after 2.0 s)
 *     MARK ........... {142.31}    /api/intro solMark (fallback 142.31)
 *
 * `all()` is `allSettled` with a **minimum 1.4 s and a maximum 6.0 s**, after which the
 * fallbacks fill in. A rejected or timed-out line still settles — the loader always opens.
 * `onSettle` replays lines that have already settled, so `Loader.tsx` mounting late still
 * prints every line it missed (a registry filled during `compileAll()` is the normal case).
 */
import type { LoadLine, LoadRegistry } from './types';

export const LOAD_LINES: readonly LoadLine[] = ['PAPER', 'INK', 'PRINTER', 'PEOPLE', 'CLOCK', 'MARK'];

/** DESIGN §4.1 gates. */
export const LOADER_MIN_MS = 1400;
export const LOADER_MAX_MS = 6000;
/** DESIGN §4.1: CLOCK and MARK fall back after 2.0 s, matching api/intro's per-source timeout. */
export const LINE_TIMEOUT_MS = 2000;

interface Settled { line: LoadLine; ok: boolean; label: string }

export interface StageLoadRegistry extends LoadRegistry {
  /** Lines that have settled, in settle order. For `Loader.tsx` and the dev panel. */
  settled(): readonly Settled[];
  /** True once `all()` has resolved. */
  done(): boolean;
}

export function createLoadRegistry(now: () => number = () => Date.now()): StageLoadRegistry {
  const t0 = now();
  const pending: Promise<void>[] = [];
  const log: Settled[] = [];
  const listeners = new Set<(line: LoadLine, ok: boolean, label: string) => void>();
  let finished = false;

  function announce(line: LoadLine, ok: boolean, label: string): void {
    log.push({ line, ok, label });
    for (const fn of [...listeners]) fn(line, ok, label);
  }

  function add(
    line: LoadLine,
    p: Promise<unknown>,
    o?: { timeoutMs?: number; label?: (v: unknown) => string },
  ): void {
    const timeoutMs = o?.timeoutMs ?? LINE_TIMEOUT_MS;
    const toLabel = o?.label ?? (() => 'OK');

    const guarded = new Promise<void>((resolve) => {
      let closed = false;
      const finish = (ok: boolean, label: string) => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        announce(line, ok, label);
        resolve();
      };
      const timer = setTimeout(() => finish(false, 'FALLBACK'), timeoutMs);
      p.then(
        (v) => {
          let label = 'OK';
          try {
            label = toLabel(v);
          } catch {
            label = 'OK';
          }
          finish(true, label);
        },
        () => finish(false, 'FALLBACK'),
      );
    });

    pending.push(guarded);
  }

  function onSettle(fn: (line: LoadLine, ok: boolean, label: string) => void): () => void {
    // Replay first, so a late subscriber sees every line.
    for (const s of log) fn(s.line, s.ok, s.label);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }

  async function all(): Promise<void> {
    const elapsed = () => now() - t0;
    const settleAll = Promise.allSettled(pending).then(() => undefined);
    const hardStop = new Promise<void>((r) => setTimeout(r, Math.max(0, LOADER_MAX_MS - elapsed())));
    await Promise.race([settleAll, hardStop]);
    const left = LOADER_MIN_MS - elapsed();
    if (left > 0) await new Promise<void>((r) => setTimeout(r, left));
    finished = true;
  }

  return { add, onSettle, all, settled: () => log, done: () => finished };
}
