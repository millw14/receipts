/**
 * src/intro/director.ts — the Director. Owner `road`, Wave 0.
 *
 * DESIGN §3.6. The ladder drives the DOM as well as the world — beat cards, the marginalia
 * arrow, the composer, the copy ticket, the scorer slip, the HUD tapes, the mobile bands —
 * and none of it may re-render React at 60 Hz or own a second rAF. The Director is the single
 * subscriber that stands between the two: it rides `core`'s bus at `BUS_PRIORITY.director`
 * (1), publishes ONE `FrameState`, scrubs the tracked timelines, resolves the projected
 * anchors and fires the frame callbacks.
 *
 * WHAT IT NEVER DOES
 *   - own a rAF: `src/stage/loop.ts` is the one loop in the application;
 *   - play or seek a timeline: tracked timelines are PAUSED and driven by `tl.progress(q)`;
 *   - drive React state anywhere but `onChapter`.
 *
 * ONE FRAME OBJECT, PUBLISHED IN PLACE. `state` returns the same object every read, mutated
 * once per tick, so `d.state === d.state` holds across a frame boundary and a frame costs no
 * allocation. The acceptance check `[getDirector() === d, a === d.state]` reads `[true, true]`
 * for both halves of that: `getDirector` is idempotent and there is one frame.
 *
 * THE INSETS ARE A PASS-THROUGH, NOT A SECOND IMPLEMENTATION. `FrameState.insets` and
 * `.hole` are whatever the configured `PaperWindowApi` reports, read once per tick. The
 * arithmetic of DESIGN §3.1's hole table and §4.0's cell rule belongs to `domA`'s
 * `PaperWindow`; a copy of it here would be a second source that drifts. With no window
 * configured the Director publishes zeros, and the dev view at `/dev/_views/road` carries a
 * reference `PaperWindowApi` so the pass-through can be checked to the pixel before
 * `PaperWindow` exists.
 *
 * A REACT SETTER INSIDE `onFrame` THROWS IN DEVELOPMENT (BUILD-PLAN §5, DESIGN §3.6). This is
 * the failure that kills a stage of this shape: a `setState` in the frame loop commits on
 * every frame, the ≤ 1-commit-per-chapter-boundary budget is gone, and nothing reports it —
 * `__rcpt.commits()` measures the damage but only after the fact. See `installFrameGuard`
 * below for the mechanism and its exact limits.
 */
import * as React from 'react';
import { BUS_PRIORITY } from '@/stage/types';
import type {
  AnchorPoint, Bus, ChapterId, Director, FrameState, Insets, PaperWindowApi, Unsub,
} from '@/stage/types';
import { peekStage } from '@/stage/Stage';

/** DESIGN §3.6: an anchor callback fires only when x or y moved by MORE than this. */
export const ANCHOR_EPS_PX = 0.5;

const ZERO_INSETS: Insets = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

const IDLE_POINTER: FrameState['pointer'] = Object.freeze({
  x: 0, y: 0, nx: 0, ny: 0, coarse: false, overHole: false,
});

const DEV = process.env.NODE_ENV !== 'production';

/** vitest runs `environment: 'node'`, where `DOMRect` does not exist. */
function emptyRect(): DOMRect {
  if (typeof DOMRect === 'function') return new DOMRect(0, 0, 0, 0);
  return {
    x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

// ---------------------------------------------------------------------------
// The frame phase, and the React-setter guard
// ---------------------------------------------------------------------------

/**
 * Depth of the per-frame imperative phase: `onFrame` callbacks, tracked-timeline scrubs and
 * anchor callbacks. `onChapter` and `toggle` are OUTSIDE it — both are edge-triggered at a
 * chapter boundary, which is exactly the cadence §3.6's commit budget already allows.
 */
let frameDepth = 0;

export function inFramePhase(): boolean {
  return frameDepth > 0;
}

/** Throw if we are inside the frame phase. Exported for `useDirector.ts`'s hooks. */
export function assertNotInFrame(what: string): void {
  if (frameDepth === 0) return;
  throw new Error(
    `[Director] ${what} during the frame phase. DESIGN §3.6: onFrame, a tracked timeline and `
    + 'an anchor callback write the DOM imperatively; React state changes only inside '
    + 'onChapter / useChapter. A setState here commits on every frame and blows the budget of '
    + '<= 1 commit per chapter boundary (<= 14 for a full 15-chapter pass) silently — '
    + '__rcpt.commits() would only show it afterwards.',
  );
}

const REACT_INTERNALS_KEY = '__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE';
const PATCHED = Symbol.for('rcpt.director.dispatcherPatched');

type GuardState = 'on' | 'off' | 'unsupported';
let guardState: GuardState = 'off';
let restoreH: (() => void) | null = null;

/** Stable wrapper per setter, so `[state, setState]` keeps its identity across renders. */
const guardedSetters = new WeakMap<object, (...a: never[]) => unknown>();

function guardSetter(set: (...a: never[]) => unknown): (...a: never[]) => unknown {
  const found = guardedSetters.get(set);
  if (found) return found;
  const wrapped = (...a: never[]): unknown => {
    assertNotInFrame('a React state setter was called');
    return set(...a);
  };
  guardedSetters.set(set, wrapped);
  return wrapped;
}

/**
 * Wrap `useState` / `useReducer` ON the dispatcher object React just installed, in place.
 *
 * In place, and that is the whole trick. React compares the current dispatcher by identity
 * (`ReactSharedInternals.H === ContextOnlyDispatcher` is how it catches a hook called outside
 * render), so handing back a Proxy or a copy would break React's own guards. Mutating the two
 * hook slots on the object React already owns leaves every identity intact.
 */
function patchDispatcherInPlace<T>(d: T): T {
  if (d === null || typeof d !== 'object') return d;
  const obj = d as unknown as Record<string | symbol, unknown>;
  if (obj[PATCHED] === true) return d;
  try {
    Object.defineProperty(obj, PATCHED, { value: true, enumerable: false, configurable: true });
    for (const hook of ['useState', 'useReducer'] as const) {
      const orig = obj[hook];
      if (typeof orig !== 'function') continue;
      const fn = orig as (...a: unknown[]) => unknown;
      obj[hook] = function patched(this: unknown, ...args: unknown[]): unknown {
        const r = fn.apply(this, args);
        if (Array.isArray(r) && r.length === 2 && typeof r[1] === 'function') {
          return [r[0], guardSetter(r[1] as (...a: never[]) => unknown)];
        }
        return r;
      };
    }
  } catch {
    // A frozen dispatcher in some future React: leave it alone and fall back to the hooks'
    // own guards in useDirector.ts rather than taking the page down.
  }
  return d;
}

/**
 * Install the guard, in development only.
 *
 * MECHANISM. A `useState` setter is a function React hands to userland; there is no call-site
 * hook to intercept once it exists. So the setter is wrapped where it is CREATED: React keeps
 * the live hooks dispatcher on one mutable field (`H`) of its client internals, and this
 * replaces that field with a get/set pair so every dispatcher React installs gets its
 * `useState` and `useReducer` patched in place first. Verified against react 19.3.0, where `H`
 * is a writable, configurable, enumerable own property.
 *
 * LIMITS, stated plainly:
 *   - development only, and only in a browser;
 *   - `useState` and `useReducer` only. `useSyncExternalStore`'s store write, a Zustand-style
 *     setter or a `ref.current` write is not a React setter and is not caught;
 *   - it unwires itself if React's internals do not have the expected shape, and
 *     `frameGuardState()` then reads `'unsupported'` instead of pretending;
 *   - uninstall restores the plain field but leaves the dispatchers wrapped. The wrappers are
 *     inert outside the frame phase, which is where they are already not consulted.
 *
 * WHEN. At the bottom of this module, not inside `getDirector()`, and that ordering is not
 * cosmetic: a `useState` runs during the first RENDER, long before any effect calls
 * `getDirector()`, so a guard installed from the Director's constructor would hand out an
 * UNWRAPPED setter for every hook created on that first pass — and a guard that misses the
 * setters a component made on mount is worse than none, because the probe reports a pass.
 * Installing at import time costs nothing: the wrappers are inert while `frameDepth` is 0,
 * which is everywhere outside the Director's own tick.
 *
 * BLAST RADIUS. This module is importable only from `src/intro/**` and `src/app/(dev)/**`;
 * the app routes cannot reach it at all (BUILD-PLAN §1 rule 12's `no-restricted-imports`
 * forbids `@/intro` from `src/components`, `src/app/(app)` and `src/design`), so importing it
 * is exactly as narrow as constructing a Director would have been.
 */
function installFrameGuard(): void {
  if (!DEV || typeof window === 'undefined') return;
  if (guardState !== 'off') return;

  const internals = (React as unknown as Record<string, unknown>)[REACT_INTERNALS_KEY];
  if (internals === null || typeof internals !== 'object' || !('H' in internals)) {
    guardState = 'unsupported';
    return;
  }
  const desc = Object.getOwnPropertyDescriptor(internals, 'H');
  if (!desc || desc.get || desc.set || desc.configurable !== true) {
    guardState = 'unsupported';
    return;
  }

  const host = internals as Record<string, unknown>;
  let current = host.H;
  try {
    Object.defineProperty(host, 'H', {
      configurable: true,
      enumerable: true,
      get() { return current; },
      set(v: unknown) { current = patchDispatcherInPlace(v); },
    });
  } catch {
    guardState = 'unsupported';
    return;
  }
  patchDispatcherInPlace(current);

  restoreH = () => {
    try {
      Object.defineProperty(host, 'H', {
        value: current, writable: true, enumerable: true, configurable: true,
      });
    } catch { /* leave the accessor in place; it is harmless */ }
  };
  guardState = 'on';
}

/**
 * Restore React's plain `H` field. The dispatcher objects stay wrapped — they are React's
 * shared singletons and there is no safe moment to unwrap them — but the wrappers only consult
 * `frameDepth`, which is 0 once there is no Director ticking, so they are inert.
 */
function uninstallFrameGuard(): void {
  restoreH?.();
  restoreH = null;
  guardState = 'off';
}

/** `'on'` once installed, `'off'` in production or before the first Director, `'unsupported'`
 *  when React's internals did not have the shape the guard needs. */
export function frameGuardState(): GuardState {
  return guardState;
}

// ---------------------------------------------------------------------------
// Subscriber records
// ---------------------------------------------------------------------------

interface Tracked {
  ch: ChapterId;
  tl: gsap.core.Timeline;
  range: [number, number];
  inside: boolean;
  lastQ: number;
  dead: boolean;
}

interface Toggled {
  ch: ChapterId;
  on(s: FrameState): void;
  off(s: FrameState): void;
  inside: boolean;
  dead: boolean;
}

interface Framed {
  fn(s: FrameState): void;
  priority: number;
  seq: number;
  dead: boolean;
}

interface AnchorSub { fn(p: AnchorPoint): void; dead: boolean }

interface AnchorGroup { subs: AnchorSub[]; last: AnchorPoint | null; dead: number }

interface Chaptered { fn(ch: ChapterId, prev: ChapterId | null): void; dead: boolean }

type MutableFrame = { -readonly [K in keyof FrameState]: FrameState[K] };

/** What the Director needs from the rest of the intro. Every field is optional. */
export interface DirectorWiring {
  /** `core`'s frame bus. Defaults to the mounted stage's. */
  bus?: Bus | null;
  /** `domA`'s PaperWindow. Its `insets()` and `hole()` ARE `FrameState.insets` and `.hole`. */
  window?: PaperWindowApi | null;
  /** Resolves an anchor alias to viewport px. Defaults to the mounted stage's `project`. */
  project?: ((name: string) => AnchorPoint | null) | null;
}

// ---------------------------------------------------------------------------
// The Director
// ---------------------------------------------------------------------------

class IntroDirector implements Director {
  private readonly frame: MutableFrame = {
    V: 0,
    T: 0,
    chapter: 'H',
    p: 0,
    mode: 'desktop',
    dt: 0,
    norm: 1,
    insets: ZERO_INSETS,
    hole: emptyRect(),
    pointer: IDLE_POINTER,
  };

  private tracked: Tracked[] = [];
  private toggled: Toggled[] = [];
  private framed: Framed[] = [];
  private chaptered: Chaptered[] = [];
  private readonly anchors = new Map<string, AnchorGroup>();

  private prevChapter: ChapterId | null = null;
  private prevV = 0;
  private seq = 0;

  private wiring: DirectorWiring = {};
  private bus: Bus | null = null;
  private detach: Unsub[] = [];

  /** `state === state`: one object, mutated in place, for the life of the Director. */
  get state(): FrameState {
    return this.frame as FrameState;
  }

  configure(w: DirectorWiring): void {
    const nextBus = w.bus;
    this.wiring = { ...this.wiring, ...w };
    if (nextBus !== undefined && nextBus !== this.bus) {
      this.detachBus();
      if (nextBus) this.attach(nextBus);
    }
  }

  /** Subscribe at DESIGN §3.6's priorities. Idempotent per bus. */
  attach(bus: Bus): void {
    if (this.bus === bus) return;
    this.detachBus();
    this.bus = bus;

    // `progress` is absorbed at the LADDER priority, not the Director's: the ladder emits it
    // synchronously inside its own priority-0 `raf` handler, and every other `progress`
    // consumer must see a Director whose state is already current.
    this.detach.push(bus.on('progress', (s) => {
      this.frame.V = s.V;
      this.frame.T = s.T;
      this.frame.p = s.p;
      this.frame.mode = s.mode;
      this.frame.chapter = s.chapter;
    }, BUS_PRIORITY.ladder));

    this.detach.push(bus.on('pointer', (p) => { this.frame.pointer = p; }, BUS_PRIORITY.ladder));

    this.detach.push(bus.on('raf', ({ dt, norm }) => {
      this.frame.dt = dt;
      this.frame.norm = norm;
      this.tick();
    }, BUS_PRIORITY.director));
  }

  private detachBus(): void {
    for (const d of this.detach) d();
    this.detach = [];
    this.bus = null;
  }

  // ---- the tick ----------------------------------------------------------

  private tick(): void {
    this.readWindow();

    const s = this.state;
    const ch = this.frame.chapter;
    const forward = this.frame.V >= this.prevV;
    this.prevV = this.frame.V;

    if (ch !== this.prevChapter) this.changeChapter(ch, s, forward);
    // Outside the frame phase: `toggle` is edge-triggered at the same cadence as a chapter
    // boundary, so its `on` may touch React state.
    this.enterToggles(ch, s);

    frameDepth += 1;
    try {
      this.scrub(ch);
      this.fireFrames(s);
      this.resolveAnchors();
    } finally {
      frameDepth -= 1;
    }

    this.compact();
  }

  /**
   * One read of the window per frame, shared by every subscriber. The objects are reused
   * while the numbers are unchanged, so a consumer may memo on identity and a still frame
   * allocates nothing.
   */
  private readWindow(): void {
    const api = this.wiring.window;
    if (!api) return;

    const i = api.insets();
    const cur = this.frame.insets;
    if (i.top !== cur.top || i.right !== cur.right || i.bottom !== cur.bottom || i.left !== cur.left) {
      this.frame.insets = i;
    }

    const h = api.hole();
    const ch = this.frame.hole;
    if (h.x !== ch.x || h.y !== ch.y || h.width !== ch.width || h.height !== ch.height) {
      this.frame.hole = h;
    }
  }

  /** Leave the old chapter, announce the change, enter the new one. */
  private changeChapter(ch: ChapterId, s: FrameState, forward: boolean): void {
    const prev = this.prevChapter;
    this.prevChapter = ch;

    // Leave: each tracked timeline is parked at exactly one end, exactly once.
    for (const t of this.tracked) {
      if (t.dead || !t.inside || t.ch === ch) continue;
      t.inside = false;
      const end = forward ? 1 : 0;
      t.lastQ = end;
      t.tl.progress(end);
    }
    for (const t of this.toggled) {
      if (t.dead || !t.inside || t.ch === ch) continue;
      t.inside = false;
      t.off(s);
    }

    // THE ONLY DIRECTOR CALL ALLOWED TO DRIVE REACT STATE, so it runs outside the frame
    // phase and a setter called from here does not throw.
    const n = this.chaptered.length;
    for (let k = 0; k < n; k += 1) {
      const c = this.chaptered[k];
      if (!c.dead) c.fn(ch, prev);
    }
  }

  /**
   * Enter every toggle whose chapter is live and which is not already in. Runs EVERY frame,
   * not only at a boundary, so a component that mounts mid-chapter fires its `on` on the next
   * tick instead of waiting for the next chapter — a beat card dealt in on `toggle` would
   * otherwise never appear if its chapter was already live when it mounted.
   *
   * The earlier version handled that by resetting `prevChapter` from inside `toggle()`, which
   * forced a full chapter-change pass and fired EVERY `onChapter` callback with `(ch, null)`.
   * That is a React commit outside a chapter boundary — one straight through DESIGN §3.6's
   * budget, caused by a component merely subscribing.
   */
  private enterToggles(ch: ChapterId, s: FrameState): void {
    const n = this.toggled.length;
    for (let k = 0; k < n; k += 1) {
      const t = this.toggled[k];
      if (t.dead || t.ch !== ch || t.inside) continue;
      t.inside = true;
      t.on(s);
    }
  }

  /** Drive every tracked timeline of the live chapter by `tl.progress(q)`. Never `.play()`. */
  private scrub(ch: ChapterId): void {
    const p = this.frame.p;
    const n = this.tracked.length;
    for (let k = 0; k < n; k += 1) {
      const t = this.tracked[k];
      if (t.dead || t.ch !== ch) continue;
      const [a, b] = t.range;
      const span = b - a;
      const q = span <= 0 ? 0 : Math.min(Math.max((p - a) / span, 0), 1);
      if (!t.inside) t.inside = true;
      else if (q === t.lastQ) continue;
      t.lastQ = q;
      t.tl.progress(q);
    }
  }

  private fireFrames(s: FrameState): void {
    const n = this.framed.length;
    for (let k = 0; k < n; k += 1) {
      const f = this.framed[k];
      if (!f.dead) f.fn(s);
    }
  }

  /**
   * One `project()` per distinct anchor NAME per frame, fanned out to that name's subscribers
   * past the 0.5 px gate. Two components on `spikeTop` cost one projection, not two.
   *
   * A name that stops resolving (world not built, prop disposed) reports `visible: false`
   * once, at its last known point, so a leader line hides instead of freezing where it was.
   */
  private resolveAnchors(): void {
    if (this.anchors.size === 0) return;
    const project = this.wiring.project ?? ((name: string) => peekStage()?.project(name) ?? null);

    for (const [name, g] of this.anchors) {
      if (g.subs.length === 0) continue;
      const p = project(name);
      const was = g.last;

      if (!p) {
        if (!was || !was.visible) continue;
        const lost: AnchorPoint = { x: was.x, y: was.y, visible: false };
        g.last = lost;
        this.fanOut(g, lost);
        continue;
      }

      const moved = !was
        || was.visible !== p.visible
        || Math.abs(was.x - p.x) > ANCHOR_EPS_PX
        || Math.abs(was.y - p.y) > ANCHOR_EPS_PX;
      if (!moved) continue;
      g.last = p;
      this.fanOut(g, p);
    }
  }

  private fanOut(g: AnchorGroup, p: AnchorPoint): void {
    const n = g.subs.length;
    for (let k = 0; k < n; k += 1) {
      const sub = g.subs[k];
      if (!sub.dead) sub.fn(p);
    }
  }

  /** Drop unsubscribed records after the tick, so an `Unsub` during dispatch is safe. */
  private compact(): void {
    if (this.tracked.some((t) => t.dead)) this.tracked = this.tracked.filter((t) => !t.dead);
    if (this.toggled.some((t) => t.dead)) this.toggled = this.toggled.filter((t) => !t.dead);
    if (this.framed.some((f) => f.dead)) this.framed = this.framed.filter((f) => !f.dead);
    if (this.chaptered.some((c) => c.dead)) this.chaptered = this.chaptered.filter((c) => !c.dead);
    for (const [name, g] of this.anchors) {
      if (g.dead === 0) continue;
      g.subs = g.subs.filter((s) => !s.dead);
      g.dead = 0;
      if (g.subs.length === 0) this.anchors.delete(name);
    }
  }

  // ---- the public surface -------------------------------------------------

  track(ch: ChapterId, tl: gsap.core.Timeline, o?: { range?: [number, number] }): Unsub {
    if (DEV) {
      // BUILD-PLAN §4, the Director's rule 1. A timeline that plays itself fights the scrub
      // and the result reads as a jittery card rather than as a broken contract.
      if (!tl.paused()) {
        throw new Error(
          `[Director] track('${ch}') was given a timeline that is not paused. DESIGN §3.6 `
          + 'rule 1: build it `{ paused: true, immediateRender: false }` with no .play(), '
          + '.restart() or ScrollTrigger — the Director scrubs it with tl.progress(q).',
        );
      }
      if ((tl as unknown as { scrollTrigger?: unknown }).scrollTrigger) {
        throw new Error(
          `[Director] track('${ch}') was given a timeline carrying a ScrollTrigger. There is `
          + 'ONE ScrollTrigger over the ladder (DESIGN §3.2); the three carbon plies and the '
          + 'footer are the only others and they sit after V 17.0.',
        );
      }
    }
    tl.pause();

    const range = o?.range ?? [0, 1];
    const t: Tracked = { ch, tl, range, inside: false, lastQ: Number.NaN, dead: false };
    this.tracked.push(t);
    return () => { t.dead = true; };
  }

  toggle(ch: ChapterId, on: (s: FrameState) => void, off: (s: FrameState) => void): Unsub {
    // A late subscriber to the LIVE chapter is entered by `enterToggles` on the next tick;
    // nothing needs doing here, and touching `prevChapter` would fire every `onChapter`.
    const t: Toggled = { ch, on, off, inside: false, dead: false };
    this.toggled.push(t);
    return () => { t.dead = true; };
  }

  onFrame(fn: (s: FrameState) => void, priority = 0): Unsub {
    const f: Framed = { fn, priority, seq: this.seq, dead: false };
    this.seq += 1;
    this.framed.push(f);
    this.framed.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    return () => { f.dead = true; };
  }

  anchor(name: string, fn: (p: AnchorPoint) => void): Unsub {
    let g = this.anchors.get(name);
    if (!g) {
      g = { subs: [], last: null, dead: 0 };
      this.anchors.set(name, g);
    }
    const sub: AnchorSub = { fn, dead: false };
    g.subs.push(sub);
    // A subscriber joining a name another component already tracks gets the last known
    // point immediately, so it is not blank until the anchor next moves 0.5 px.
    if (g.last) fn(g.last);
    const group = g;
    return () => { sub.dead = true; group.dead += 1; };
  }

  onChapter(fn: (ch: ChapterId, prev: ChapterId | null) => void): Unsub {
    const c: Chaptered = { fn, dead: false };
    this.chaptered.push(c);
    return () => { c.dead = true; };
  }

  dispose(): void {
    this.detachBus();
    this.tracked = [];
    this.toggled = [];
    this.framed = [];
    this.chaptered = [];
    this.anchors.clear();
    this.prevChapter = null;
    this.prevV = 0;
    this.wiring = {};
  }
}

// ---------------------------------------------------------------------------
// The singleton
// ---------------------------------------------------------------------------

let instance: IntroDirector | null = null;

/**
 * The Director. Idempotent and StrictMode-safe: `getDirector() === getDirector()`, and the
 * published frame survives a double mount, so no subscriber sees a different `state` object
 * than its neighbour.
 *
 * It attaches itself to the mounted stage's bus the first time one exists. The dev view and
 * any harness without a WebGL context call `configureDirector({ bus })` instead.
 */
export function getDirector(): Director {
  if (!instance) {
    instance = new IntroDirector();
    // Normally already installed at import time; this re-installs after a disposeDirector().
    installFrameGuard();
  }
  const stage = peekStage();
  if (stage) instance.attach(stage.bus);
  return instance;
}

/** Wire the bus, the PaperWindow and the anchor projector. Merges over what is already set. */
export function configureDirector(w: DirectorWiring): void {
  if (!instance) getDirector();
  instance?.configure(w);
}

/** The Director if one exists, without creating it. For `installDebug` and leak checks. */
export function peekDirector(): Director | null {
  return instance;
}

/** Tear the singleton down: unsubscribes, drops every callback, uninstalls the guard. */
export function disposeDirector(): void {
  instance?.dispose();
  instance = null;
  frameDepth = 0;
  uninstallFrameGuard();
}

// The guard goes in at import time, before the first render creates a single hook. See
// `installFrameGuard`'s "WHEN". No-op in production and on the server.
installFrameGuard();
