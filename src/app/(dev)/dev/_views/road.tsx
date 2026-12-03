'use client';
/**
 * src/app/(dev)/dev/_views/road.tsx — `road`'s Wave 0 harness, at `/dev/_views/road`.
 *
 * THE ONE FILE `road` ADDS TO THE DEV HARNESS (BUILD-PLAN §3: "each W1 owner adds **only**
 * `src/app/(dev)/dev/_views/<owner>.tsx`"). `_views` is a private folder, so adding it cannot
 * change anyone else's URL, and `core`'s `/dev/[...view]` serves the path.
 *
 * WHY A SECOND HARNESS WHEN `/dev/stage?dom=director` EXISTS. `core`'s stage page wires
 * `getDirector` from `@/stage/stub` — the stub Director, which is the right thing for `core` to
 * have shipped in Wave 0 and the wrong thing to run my acceptance against. The integrator
 * repoints that import when this module lands (BUILD-PLAN §1 rule 11: "the integrator deletes
 * a stub from `src/stage/stub/**` in the same merge that lands its real module"), and there is
 * a REQUESTS line for it. Until then this page is where the REAL Director runs. It also
 * exposes `getDirector` as a global, which `/dev/stage` does not and which the third
 * acceptance check evaluates as a bare call.
 *
 * NO WEBGL. The Director does not need a stage: it needs a bus, a ladder and a window. So this
 * page builds `createBus()` + `startLoop()` + `createLadder(mode)` and nothing else, which
 * makes it the only place the Director's own behaviour can be measured without a world's
 * frame cost in the way.
 *
 * EVERY READOUT BELOW IS WRITTEN IMPERATIVELY, and that is the point. The commit budget this
 * page exists to measure is DESIGN §3.6's: 0 commits while scrolling 3 V inside one chapter,
 * ≤ 1 per chapter boundary. A `useState` in the per-frame path would commit on every frame and
 * the harness would fail its own acceptance. The single React state path is `useChapter()`,
 * which is exactly the one §3.6 rule 2 allows.
 *
 * Query: `?win=hero|nav|textL|textR|slot|full` picks the window state, `?mobile=1` the mobile
 * ladder, and `?dev`, `?shot` or `?stats` installs `__rcpt` (quality.ts).
 */
import { Profiler, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { createBus } from '@/stage/bus';
import { installDebug, noteCommit, uninstallDebug } from '@/stage/debug';
import { startLoop, stopLoop } from '@/stage/loop';
import { ARTBOARD_BREAKPOINT } from '@/stage/quality';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { createLadder } from '@/stage/timeline/ladder';
import type {
  AnchorPoint, Director, HoleName, Insets, Mode, PaperWindowApi, WindowState,
} from '@/stage/types';
import { BUS_PRIORITY } from '@/stage/types';
import {
  configureDirector, disposeDirector, frameGuardState, getDirector, inFramePhase,
} from '@/intro/director';
import { feedEase, sampleEase } from '@/intro/eases';
import { useAnchor, useChapter, useFrame, useIntroTrack } from '@/intro/useDirector';
import { useSearch } from '../../_lib/useLocation';

// ---------------------------------------------------------------------------
// A reference PaperWindowApi, for checking the Director's pass-through
// ---------------------------------------------------------------------------

/**
 * The window states DESIGN §3.1's table gives in cells or in a stated fraction of the height.
 *
 * `mobile` and `mobileHero` are deliberately absent. Their non-cell edges — "48 (nav) + 16 px"
 * and "42 % of the viewport height" — live only in `HOLE_CELLS`' prose `note`, and the mobile
 * bottom inset is the live `MobileBand` height, which does not exist yet. Inventing them here
 * would create a second source for numbers `domA` owns, so this harness throws instead and a
 * REQUESTS line asks `core` to export them as constants.
 */
const SUPPORTED: readonly HoleName[] = ['hero', 'nav', 'textL', 'textR', 'slot', 'full'];

/**
 * `PaperWindowApi` enough to feed the Director, measuring the cell THROUGH CSS rather than
 * from a number of its own.
 *
 * `getComputedStyle(html).getPropertyValue('--r-hole-cell')` returns the literal token stream
 * `calc(100vw / 120)` for an unregistered custom property, not a length — so the cell is read
 * by giving a hidden probe `width: var(--r-hole-cell)` and measuring it. That resolves the
 * token, the `@media (min-width: 1920px)` switch to `100vw / 150` and sub-pixel widths exactly
 * as the browser will resolve them for `domA`'s `clip-path: inset()`. Nothing in this file
 * repeats 120, 150 or 16.
 */
class RefPaperWindow implements PaperWindowApi {
  private probe: HTMLDivElement | null = null;

  private cell = 0;

  private forWidth = -1;

  constructor(private state: WindowState) {}

  attach(): void {
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('data-rcpt-cell-probe', '');
    el.style.cssText = 'position:absolute;top:0;left:0;height:0;visibility:hidden;pointer-events:none;width:var(--r-hole-cell)';
    document.body.appendChild(el);
    this.probe = el;
    this.forWidth = -1;
  }

  detach(): void {
    this.probe?.remove();
    this.probe = null;
  }

  private holeCell(): number {
    const w = window.innerWidth;
    if (w !== this.forWidth && this.probe) {
      this.cell = this.probe.getBoundingClientRect().width;
      this.forWidth = w;
    }
    return this.cell;
  }

  insets(): Insets {
    const name = SUPPORTED.find((n) => (n as string) === this.state);
    if (!name) {
      throw new Error(
        `[dev/road] window state '${this.state}' is not resolvable here. This harness covers `
        + `${SUPPORTED.join(', ')} — the states DESIGN §3.1 tables in cells or as a stated `
        + 'fraction of the height. `mobile`, `mobileHero`, `closed` and `covered` are '
        + "domA's PaperWindow to resolve; see REQUESTS.",
      );
    }
    const c = HOLE_CELLS[name];
    const cell = this.holeCell();
    const h = window.innerHeight;
    // §3.1: `slot` is the shut window — "both horizontal edges converge on the hole's
    // vertical centre line", i.e. 50 % of the height, which is the table's own 450 at 900.
    const half = h / 2;
    return {
      top: c.top === null ? half : c.top * cell,
      right: c.right * cell,
      bottom: c.bottom === null ? half : c.bottom * cell,
      left: c.left * cell,
    };
  }

  hole(): DOMRect {
    const i = this.insets();
    return new DOMRect(
      i.left,
      i.top,
      Math.max(0, window.innerWidth - i.left - i.right),
      Math.max(0, window.innerHeight - i.top - i.bottom),
    );
  }

  set(): void { throw new Error('[dev/road] PaperWindow.set is domA\'s; this is a reference insets()/hole() only.'); }

  tweenTo(): gsap.core.Timeline { throw new Error('[dev/road] PaperWindow.tweenTo is domA\'s.'); }

  scrub(): void { throw new Error('[dev/road] PaperWindow.scrub is domA\'s.'); }

  cut(): gsap.core.Timeline { throw new Error('[dev/road] PaperWindow.cut is domA\'s.'); }

  blink(): gsap.core.Timeline { throw new Error('[dev/road] PaperWindow.blink is domA\'s.'); }

  onChange(): () => void { return () => {}; }
}

/**
 * A stand-in for `Stage.project`, so the 0.5 px anchor gate is measurable with no world.
 * It moves `spikeTop` smoothly with V inside the live hole and returns null for every other
 * name, which also exercises the "anchor stopped resolving" path.
 */
function syntheticProject(dir: Director) {
  return (name: string): AnchorPoint | null => {
    if (name !== 'spikeTop') return null;
    const h = dir.state.hole;
    if (h.width < 2 || h.height < 2) return { x: h.x, y: h.y, visible: false };
    const V = dir.state.V;
    return {
      x: h.x + h.width * (0.5 + 0.3 * Math.sin(V)),
      y: h.y + h.height * (0.5 + 0.3 * Math.cos(V)),
      visible: true,
    };
  };
}

function readQuery(search: string): { win: WindowState; mobile: boolean } {
  const q = new URLSearchParams(search);
  return {
    win: (q.get('win') as WindowState | null) ?? 'textL',
    mobile: q.get('mobile') === '1',
  };
}

const panel = (s: React.CSSProperties): React.CSSProperties => ({
  position: 'fixed', background: '#ECEAE4', border: '0 solid', outline: '1px solid #16112B',
  pointerEvents: 'none', zIndex: 2, ...s,
});

// ---------------------------------------------------------------------------

export default function RoadView() {
  const search = useSearch();
  const readout = useRef<HTMLPreElement | null>(null);
  const paper = useRef<HTMLDivElement | null>(null);
  const bandRef = useRef<HTMLSpanElement | null>(null);
  const runway = useRef<HTMLDivElement | null>(null);

  // Declared FIRST so its cleanup runs before the hooks' on unmount, and its setup runs
  // before theirs on mount: the Director must exist and be wired before useIntroTrack,
  // useAnchor and useFrame subscribe to it.
  useEffect(() => {
    const { win, mobile } = readQuery(search);
    const mode: Mode = mobile || window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop';
    const ladder = createLadder(mode);
    const bus = createBus();
    const refWindow = new RefPaperWindow(win);
    refWindow.attach();

    const dir = getDirector();
    configureDirector({ bus, window: refWindow, project: syntheticProject(dir) });

    if (runway.current) runway.current.style.height = `${ladder.totalV * 100}vh`;

    // DESIGN §3.6's ladder priority (0): V from the window scroll, then `progress` on the bus,
    // synchronously, so the Director's priority-1 tick sees a current frame. It returns EARLY
    // when V has not moved — core's harness lesson: a subscriber that works unconditionally
    // every frame defeats the very gate it is there to measure.
    let lastV = Number.NaN;
    const offLadder = bus.on('raf', () => {
      const V = window.scrollY / Math.max(window.innerHeight, 1);
      if (V === lastV) return;
      lastV = V;
      bus.emit('progress', ladder.at(V));
    }, BUS_PRIORITY.ladder);

    const onPointer = (e: PointerEvent) => {
      const h = dir.state.hole;
      bus.emit('pointer', {
        x: e.clientX,
        y: e.clientY,
        nx: (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1,
        ny: (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1,
        coarse: window.matchMedia('(pointer: coarse)').matches,
        overHole: e.clientX >= h.x && e.clientX <= h.x + h.width
          && e.clientY >= h.y && e.clientY <= h.y + h.height,
      });
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    startLoop(bus);
    installDebug({ ladder, director: dir }, search);

    // A page-specific handle, like /dev/glyphs' __rcptGlyphs: the whole (dev) group 404s in
    // production, so it needs no query flag. `getDirector` is also published as a BARE global
    // because BUILD-PLAN §5's third acceptance check calls it as one.
    const w = window as unknown as Record<string, unknown>;
    w.getDirector = getDirector;
    w.__rcptRoad = {
      getDirector,
      configureDirector,
      frameGuardState,
      inFramePhase,
      ladder,
      window: refWindow,
      insets: () => refWindow.insets(),
      hole: () => refWindow.hole(),
      /** Expected insets for the live viewport, recomputed from CSS — the pixel comparison. */
      expected: () => refWindow.insets(),
      sampleEase,
      feedEase,
      /**
       * Call a real `useState` setter from inside `onFrame`. It MUST throw in development.
       *
       * The result says which of the three things happened, because two of them look the same
       * from the outside: a setter that threw the Director's own guard error (pass), a setter
       * that did not throw (fail), and no setter published at all (an inconclusive run that an
       * earlier version of this probe would have scored as a pass, since the TypeError from
       * calling `undefined` is also a throw).
       */
      probeSetterInFrame: () => {
        const setter = w.__rcptRoadSetter;
        if (typeof setter !== 'function') {
          return Promise.resolve({ verdict: 'inconclusive', why: 'no setter published' });
        }
        let result: { verdict: string; why: string } | null = null;
        const un = getDirector().onFrame(() => {
          if (result) return;
          try {
            (setter as (v: number) => void)(Math.random());
            result = { verdict: 'FAIL', why: 'the setter did not throw' };
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            result = {
              verdict: msg.startsWith('[Director]') ? 'threw' : 'FAIL',
              why: msg.slice(0, 90),
            };
          }
        });
        return new Promise<{ verdict: string; why: string }>((resolve) => {
          window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
            un();
            resolve(result ?? { verdict: 'inconclusive', why: 'onFrame never ran' });
          }));
        });
      },
    };

    return () => {
      window.removeEventListener('pointermove', onPointer);
      offLadder();
      stopLoop();
      uninstallDebug();
      disposeDirector();
      refWindow.detach();
      delete w.getDirector;
      delete w.__rcptRoad;
      delete w.__rcptRoadSetter;
    };
  }, [search]);

  // The one React state path in the whole page (DESIGN §3.6 rule 2).
  const chapter = useChapter();

  /**
   * A real `useState` setter, published for `probeSetterInFrame` and used for nothing else.
   *
   * `[setProbe]`, not `[]`: a `useState` setter is normally stable, so this runs once — but the
   * guard hands back a WRAPPER around it, and if the dispatcher that created this hook was not
   * yet patched on the first render the wrapper arrives on a later one with a new identity.
   * Depending on the setter re-publishes exactly then, and never otherwise.
   */
  const [, setProbe] = useState(0);
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__rcptRoadSetter = setProbe;
  }, [setProbe]);

  /**
   * Everything else is imperative. One `onFrame` writes the readout, the four paper panels and
   * the chapter band, so the page shows live state at 60 Hz for 0 commits.
   */
  useFrame((s) => {
    const el = readout.current;
    if (el) {
      const i = s.insets;
      el.textContent = [
        `V ${s.V.toFixed(4)}   T ${s.T.toFixed(3)}   p ${s.p.toFixed(4)}`,
        `chapter ${s.chapter}   mode ${s.mode}   dt ${s.dt.toFixed(5)}   norm ${s.norm.toFixed(3)}`,
        `insets  top ${i.top.toFixed(2)}  right ${i.right.toFixed(2)}  bottom ${i.bottom.toFixed(2)}  left ${i.left.toFixed(2)}`,
        `hole    x ${s.hole.x.toFixed(2)}  y ${s.hole.y.toFixed(2)}  w ${s.hole.width.toFixed(2)}  h ${s.hole.height.toFixed(2)}`,
        `pointer ${s.pointer.x.toFixed(0)},${s.pointer.y.toFixed(0)}  overHole ${s.pointer.overHole}  coarse ${s.pointer.coarse}`,
        `react-setter guard: ${frameGuardState()}   inFramePhase ${inFramePhase()}`,
      ].join('\n');
    }
    const p = paper.current;
    if (p) {
      const i = s.insets;
      p.style.setProperty('--t', `${i.top}px`);
      p.style.setProperty('--r', `${i.right}px`);
      p.style.setProperty('--b', `${i.bottom}px`);
      p.style.setProperty('--l', `${i.left}px`);
    }
  });

  /**
   * A tracked timeline: paused, built once, scrubbed by `tl.progress(q)` across chapter `1b`
   * (V 3.0–4.2, so scroll stop 2700 px at a 900 px viewport sits inside it). It also proves
   * `feedEase` registers: the card advances in eight treads, as printing does.
   */
  const card = useIntroTrack<HTMLDivElement>('1b', (el) => gsap.timeline({ paused: true, defaults: { immediateRender: false } })
    .fromTo(el, { yPercent: -100, rotate: 0 }, { yPercent: 0, rotate: 2, duration: 1, ease: feedEase(8) }), {
    range: [0, 1],
  });

  /** An anchor: written as a transform, never as state, and only past the 0.5 px gate. */
  const pip = useAnchor<HTMLDivElement>('spikeTop', (el, a) => {
    el.style.transform = `translate3d(${a.x}px, ${a.y}px, 0)`;
    el.style.opacity = a.visible ? '1' : '0';
  });

  /** Edge-triggered: on() once on enter, off() once on leave. Mobile bands use this. */
  useEffect(() => getDirector().toggle(
    '2b',
    () => { if (bandRef.current) bandRef.current.textContent = 'toggle 2b: ON'; },
    () => { if (bandRef.current) bandRef.current.textContent = 'toggle 2b: off'; },
  ), []);

  return (
    <Profiler id="road-w0" onRender={noteCommit}>
      {/* Four paper panels from the live insets, so the hole is visible in a PNG. */}
      <div ref={paper} aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 1, pointerEvents: 'none' }}>
        <div style={panel({ top: 0, left: 0, right: 0, height: 'var(--t, 0px)' })} />
        <div style={panel({ bottom: 0, left: 0, right: 0, height: 'var(--b, 0px)' })} />
        <div style={panel({ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', left: 0, width: 'var(--l, 0px)' })} />
        <div style={panel({ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', right: 0, width: 'var(--r, 0px)' })} />
      </div>

      <div
        ref={pip}
        aria-hidden
        data-rcpt-anchor="spikeTop"
        style={{
          position: 'fixed', top: 0, left: 0, zIndex: 4, width: 9, height: 9,
          margin: '-5px 0 0 -5px', background: '#443493', borderRadius: 9, pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 5, padding: 10, display: 'grid', gap: 8 }}>
        <h1 style={{ font: '700 14px/1.2 inherit', margin: 0 }}>
          {`road — Wave 0 Director · chapter ${chapter}`}
        </h1>
        <pre
          ref={readout}
          data-rcpt-readout=""
          style={{
            margin: 0, padding: '6px 8px', background: 'rgba(236,234,228,.92)',
            border: '1px solid #16112B', whiteSpace: 'pre', font: 'inherit',
          }}
        />
        <span ref={bandRef} data-rcpt-toggle="" style={{ justifySelf: 'start', padding: '2px 6px', border: '1px solid #16112B' }}>
          toggle 2b: off
        </span>
      </div>

      <div style={{ position: 'fixed', top: '42%', left: '50%', zIndex: 3, width: 160, overflow: 'visible' }}>
        <div
          ref={card}
          data-rcpt-tracked=""
          style={{ padding: '8px 10px', background: '#ECEAE4', border: '1px solid #16112B' }}
        >
          tracked 1b · feed(8)
        </div>
      </div>

      {/* The scroll runway: one viewport per V, so `--scroll` has somewhere to go. */}
      <div ref={runway} style={{ height: '1700vh', pointerEvents: 'none' }} />
    </Profiler>
  );
}
