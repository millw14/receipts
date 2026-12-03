/**
 * src/stage/stub/director.ts — a stub `getDirector`. Owner `core`; the real one is `road`'s
 * `src/intro/director.ts`.
 *
 * The Director is the only thing in the application allowed to write the DOM per frame, so a
 * stub that silently dropped callbacks would make every DOM owner's work look broken. This
 * one therefore WIRES REAL: it subscribes to the bus at DESIGN §3.6's priorities, keeps the
 * `FrameState`, and calls back exactly as the contract specifies, including the edge-trigger
 * rules and the > 0.5 px anchor gate. What it does not do is own a ladder or a stage — it
 * reads whatever `progress` and `raf` the bus carries, and `anchor()` resolves through the
 * stage only if one is mounted.
 *
 * `getDirector()` is idempotent and StrictMode-safe: the same instance comes back, and
 * `Unsub` is the only way to detach.
 */
import { BUS_PRIORITY } from '../types';
import type {
  AnchorPoint, Bus, ChapterId, Director, FrameState, Insets, Unsub,
} from '../types';
import { peekStage } from '../Stage';

const ZERO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

function emptyRect(): DOMRect {
  if (typeof DOMRect === 'function') return new DOMRect(0, 0, 0, 0);
  // vitest runs `environment: 'node'`, where DOMRect does not exist.
  return {
    x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

interface Tracked { ch: ChapterId; progress(q: number): void; range: [number, number]; inside: boolean }
interface Toggled { ch: ChapterId; on(s: FrameState): void; off(s: FrameState): void; inside: boolean }
interface Anchored { name: string; fn(p: AnchorPoint): void; last: AnchorPoint | null }

class StubDirector implements Director {
  private frame: {
    V: number; T: number; chapter: ChapterId; p: number;
    mode: FrameState['mode']; dt: number; norm: number;
    insets: Insets; hole: DOMRect; pointer: FrameState['pointer'];
  } = {
      V: 0, T: 0, chapter: 'H', p: 0, mode: 'desktop', dt: 0, norm: 1,
      insets: ZERO_INSETS, hole: emptyRect(),
      pointer: { x: 0, y: 0, nx: 0, ny: 0, coarse: false, overHole: false },
    };

  private tracked: Tracked[] = [];
  private toggled: Toggled[] = [];
  private frames: Array<{ fn(s: FrameState): void; priority: number }> = [];
  private anchored: Anchored[] = [];
  private chapterFns: Array<(ch: ChapterId, prev: ChapterId | null) => void> = [];
  private prevChapter: ChapterId | null = null;
  private detach: Unsub[] = [];

  get state(): FrameState { return this.frame as FrameState; }

  /** Attach to a bus. Called by `getDirector` the first time a stage exists. */
  attach(bus: Bus): void {
    if (this.detach.length > 0) return;
    this.detach.push(bus.on('progress', (s) => {
      this.frame.V = s.V; this.frame.T = s.T; this.frame.p = s.p; this.frame.mode = s.mode;
      this.frame.chapter = s.chapter;
    }, BUS_PRIORITY.ladder));
    this.detach.push(bus.on('pointer', (p) => { this.frame.pointer = p; }, BUS_PRIORITY.ladder));
    this.detach.push(bus.on('raf', ({ dt, norm }) => {
      this.frame.dt = dt; this.frame.norm = norm;
      this.tick();
    }, BUS_PRIORITY.director));
  }

  private tick(): void {
    const s = this.state;

    if (this.frame.chapter !== this.prevChapter) {
      const prev = this.prevChapter;
      this.prevChapter = this.frame.chapter;
      for (const t of this.tracked) {
        if (t.inside && t.ch !== this.frame.chapter) { t.inside = false; t.progress(1); }
      }
      for (const t of this.toggled) {
        if (t.inside && t.ch !== this.frame.chapter) { t.inside = false; t.off(s); }
      }
      for (const fn of this.chapterFns) fn(this.frame.chapter, prev);
    }

    for (const t of this.tracked) {
      if (t.ch !== this.frame.chapter) continue;
      if (!t.inside) { t.inside = true; t.progress(0); }
      const [a, b] = t.range;
      const span = b - a;
      const q = span <= 0 ? 0 : Math.min(Math.max((this.frame.p - a) / span, 0), 1);
      t.progress(q);
    }
    for (const t of this.toggled) {
      if (t.ch === this.frame.chapter && !t.inside) { t.inside = true; t.on(s); }
    }

    for (const f of this.frames) f.fn(s);

    if (this.anchored.length > 0) {
      const stage = peekStage();
      for (const a of this.anchored) {
        const p = stage?.project(a.name) ?? null;
        if (!p) continue;
        const was = a.last;
        if (!was || was.visible !== p.visible || Math.abs(was.x - p.x) > 0.5 || Math.abs(was.y - p.y) > 0.5) {
          a.last = p;
          a.fn(p);
        }
      }
    }
  }

  track(ch: ChapterId, tl: gsap.core.Timeline, o?: { range?: [number, number] }): Unsub {
    const t: Tracked = {
      ch,
      progress: (q) => { tl.progress(q); },
      range: o?.range ?? [0, 1],
      inside: false,
    };
    this.tracked.push(t);
    return () => { this.tracked = this.tracked.filter((x) => x !== t); };
  }

  toggle(ch: ChapterId, on: (s: FrameState) => void, off: (s: FrameState) => void): Unsub {
    const t: Toggled = { ch, on, off, inside: false };
    this.toggled.push(t);
    return () => { this.toggled = this.toggled.filter((x) => x !== t); };
  }

  onFrame(fn: (s: FrameState) => void, priority = 0): Unsub {
    const f = { fn, priority };
    this.frames.push(f);
    this.frames.sort((a, b) => a.priority - b.priority);
    return () => { this.frames = this.frames.filter((x) => x !== f); };
  }

  anchor(name: string, fn: (p: AnchorPoint) => void): Unsub {
    const a: Anchored = { name, fn, last: null };
    this.anchored.push(a);
    return () => { this.anchored = this.anchored.filter((x) => x !== a); };
  }

  onChapter(fn: (ch: ChapterId, prev: ChapterId | null) => void): Unsub {
    this.chapterFns.push(fn);
    return () => { this.chapterFns = this.chapterFns.filter((x) => x !== fn); };
  }

  dispose(): void {
    for (const d of this.detach) d();
    this.detach = [];
    this.tracked = []; this.toggled = []; this.frames = []; this.anchored = [];
    this.chapterFns = []; this.prevChapter = null;
  }
}

let instance: StubDirector | null = null;

/** Idempotent. Attaches to the mounted stage's bus the first time one exists. */
export function getDirector(): Director {
  instance ??= new StubDirector();
  const stage = peekStage();
  if (stage) instance.attach(stage.bus);
  return instance;
}

/** Tears the singleton down, for the leak check and for tests. */
export function disposeDirector(): void {
  instance?.dispose();
  instance = null;
}
