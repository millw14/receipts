'use client';
/**
 * /dev/_views/mobile — owner `mobile`'s harness. Dev-only (the (dev) layout 404s it in
 * production unless NEXT_PUBLIC_DEV_PAGES=1).
 *
 * WHY A VIEW AND NOT `/dev/stage?dom=`. `dev/stage/page.tsx` reads `dom` in exactly one
 * place — `director: q.dom === 'director' ? getDirector() : null` — and renders no slot for
 * any other value, so a band harness cannot attach there (filed REQUESTS [to-core]). This
 * view builds the same thing `/dev/stage?world=road&mobile=1` builds — `getStage`, the stub
 * road world, `createLadder('mobile')`, `world.setTime(T)` + `bus 'progress'` per frame —
 * and adds what the mobile row needs on top of it:
 *
 *   • the five MobileBands, toggled by the Director on chapter enter;
 *   • a REFERENCE mobile window (domA's PaperWindow replaces it): top 64 px (42 % in the
 *     hero), sides one mobile cell (16u_m), bottom = `readMobileBandInset()` each frame;
 *   • a LABELLED STAND-IN for the nav strip and its "Open the app" pill (domA's NavCard
 *     has not landed), so the matrix can check that no band ever covers it;
 *   • the camera renders the FULL viewport and the hole is a window cut in the paper over
 *     it — the model `cam` solved the M-keys with (tools/lib/rcpt-solve.mjs: aspect w/h,
 *     no view offset, anchors divided by the hole rect). `stop()` reports anchors as
 *     fractions of the LIVE hole, whose bottom is the live band.
 *
 * PATHS. `gate.ts` decides: WebGL (mobile or desktop artboard) or the stills
 * (`?reduced=1`, the OS setting, `?gate=low`, no WebGL2, deviceMemory ≤ 2). `?slow=<ms>`
 * burns that many ms per frame so the runtime frame gate can be watched firing.
 *
 * MEASUREMENT HOOKS (`?shot=1` / `?dev`): `__rcpt` (core's), plus `__rcptMobile.stop()`,
 * `.log` (every band open/close and every threshold-sentinel crossing, with V and chapter),
 * `.gate`, `.machine` (the pure frame-gate machine, for a fixture run).
 */
import { Profiler, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { PaperButton } from '@/design/PaperButton';
import { configureDirector, disposeDirector, getDirector } from '@/intro/director';
import {
  createFrameGateMachine, readGate, watchFrameGate, type GateVerdict,
} from '@/intro/gate';
import {
  MobileBand, MobileComposer, MobileTicket, readMobileBandInset, type BeatCardProps,
} from '@/intro/MobileBand';
import { StillsFallback } from '@/intro/StillsFallback';
import { useFrame } from '@/intro/useDirector';
import { createBus } from '@/stage/bus';
import { installDebug, noteCommit, uninstallDebug } from '@/stage/debug';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { startLoop, stopLoop } from '@/stage/loop';
import { ARTBOARD_BREAKPOINT } from '@/stage/quality';
import { disposeStage, getStage } from '@/stage/Stage';
import { storyFrom } from '@/stage/story';
import { createStubRoadWorld } from '@/stage/stub';
import { auditLadder, createLadder, keyAt } from '@/stage/timeline/ladder';
import { BUS_PRIORITY, INTRO_SHOT } from '@/stage/types';
import type {
  ChapterId, Insets, KeyId, Ladder, Mode, PaperWindowApi, WindowState,
} from '@/stage/types';
import { useSearch } from '../../_lib/useLocation';

// ---------------------------------------------------------------------------
// fixture copy — DESIGN §4.5–4.9 verbatim, values from the pinned INTRO_SHOT story
// ---------------------------------------------------------------------------

const STORY = storyFrom(INTRO_SHOT.solMark, Date.parse(INTRO_SHOT.at));
const SLOT = INTRO_SHOT.slot.toLocaleString('en-US');
const p2 = (x: number) => x.toFixed(2);
const COMPOSER_TEXT = `LONG SOL · TP ${p2(STORY.tp)} · SL ${p2(STORY.sl)} · 24H`;

const BEATS: BeatCardProps[] = [
  {
    n: 1, side: 'R', chapterIn: '1a', chapterHold: '1b',
    eyebrow: '① say it once',
    title: ['Call it.'],
    body: 'Pick any Phoenix perp: long or short, a target, a stop, a horizon and one line of thesis. Then sign one Solana transaction. That’s the whole ritual.',
    lines: [{ label: 'MEMO', value: 'RCPT1 · SOL · LONG' }, { label: 'COST', value: 'ONE SIGNATURE' }],
    cta: { label: 'Write a call', href: '/new' },
    marginalia: { text: 'anyone can say that.', anchor: 'pad' },
    children: <MobileComposer text={COMPOSER_TEXT} />,
  },
  {
    n: 2, side: 'L', chapterIn: '2a', chapterHold: '2b',
    eyebrow: '② no take-backs',
    title: ['Stamped on', 'Solana.'],
    body: 'Your call lands in a block, with a slot and a timestamp from Solana’s own clock. Nobody can backdate it, edit it or quietly delete it. Not us, not you.',
    lines: [{ label: 'SLOT', value: SLOT }, { label: 'CLOCK', value: 'SOLANA SYSVAR' }],
    cta: { label: 'See a live receipt', featuredId: INTRO_SHOT.featuredId, fallback: { label: 'Open the app', href: '/app' } },
    marginalia: { text: '…that’s Solana’s clock. not theirs.', anchor: 'audHead' },
  },
  {
    n: 3, side: 'R', chapterIn: '3a', chapterHold: '3b',
    eyebrow: '③ no cherry-picked fills',
    title: ['Priced at', 'the mark.'],
    body: 'Your entry is Phoenix’s mark price at the first moment after your slot. Not your fill, and not the wick you wish you’d caught. Confirm late and you get that minute’s close.',
    lines: [{ label: 'ENTRY', value: p2(STORY.entry) }, { label: 'SOURCE', value: 'PHOENIX MARK' }],
    cta: { label: 'Open the app', href: '/app', handoff: true },
    marginalia: { text: 'says who? — oh. Phoenix.', anchor: 'audHead' },
  },
  {
    n: 4, side: 'L', chapterIn: '4c', chapterHold: '4b',
    eyebrow: '④ the market grades it',
    title: ['Scored by', 'candles.'],
    body: 'Phoenix’s one-minute candles settle every call. The first touch of target or stop decides it, and a candle that hits both counts as the stop. Returns are unlevered, so anyone can rerun the score.',
    lines: [{ label: 'BAR', value: `${STORY.t31} · HIGH ${p2(STORY.h31)}` }, { label: 'RESULT', value: 'TARGET HIT +8.00%' }],
    cta: { label: 'See the leaderboard', href: '/leaderboard' },
    marginalia: { text: 'fine. it hit.', anchor: 'c31top' },
  },
  {
    n: 5, side: 'L', chapterIn: '5c', chapterHold: '5b',
    eyebrow: '⑤ copy that',
    title: ['Copy in', 'one tap.'],
    body: 'Copy any call on Phoenix perps: an isolated-margin market order with the caller’s target and stop attached. Callers registered as Phoenix Flight builders earn a builder fee, 5 bps by default, on every copy.',
    lines: [{ label: 'ORDER', value: 'ISOLATED · TP/SL ATTACHED' }, { label: 'BUILDER FEE', value: '5 BPS → CALLER' }],
    cta: { label: 'Open the app', href: '/app', handoff: true },
    marginalia: { text: '…copying it.', anchor: 'phone' },
    // The band keeps the body's SECOND sentence, verbatim: B5 is the business model, and
    // the lead clause the default cut keeps ("Copy any call on Phoenix perps.") only
    // repeats the title. 97 characters: two lines at 375–430.
    bodyShort: 'Callers registered as Phoenix Flight builders earn a builder fee, 5 bps by default, on every copy.',
    children: <MobileTicket />,
  },
];

// ---------------------------------------------------------------------------
// the reference mobile window (DESIGN §9.1's table). domA's PaperWindow replaces it.
// ---------------------------------------------------------------------------

const MOBILE_TOP_PX = 48 + 16;
const HERO_TOP = 0.42;

class MobileWindow implements PaperWindowApi {
  private probeEl: HTMLDivElement | null = null;

  private cell = 0;

  private forWidth = -1;

  from: WindowState = 'mobileHero';

  to: WindowState = 'mobileHero';

  q = 0;

  constructor(private readonly jump: boolean) {}

  attach(): void {
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;top:0;left:0;height:0;visibility:hidden;pointer-events:none;width:calc(16 * var(--r-um))';
    document.body.appendChild(el);
    this.probeEl = el;
    this.forWidth = -1;
  }

  detach(): void { this.probeEl?.remove(); this.probeEl = null; }

  /** Read the authored window span at V (the ladder's own `window` rows). */
  follow(ladder: Ladder, V: number): void {
    const s = ladder.at(V);
    const ch = ladder.chapters.find((c) => c.id === s.chapter);
    const span = ch?.window.find((w) => V >= w.v0 && V <= w.v1) ?? ch?.window[ch.window.length - 1];
    if (!span) return;
    // The reduced ladder authors DESKTOP states; on the mobile artboard they are the mobile
    // hole, and its hero is `mobileHero` (§9.1).
    const m = (w: WindowState): WindowState => (w === 'hero' || w === 'mobileHero' ? 'mobileHero' : 'mobile');
    this.from = m(span.from);
    this.to = m(span.to);
    const len = span.v1 - span.v0;
    const q = len <= 0 ? 1 : Math.min(Math.max((V - span.v0) / len, 0), 1);
    this.q = this.jump ? (q < 0.5 ? 0 : 1) : q;
  }

  private sideCell(): number {
    const w = window.innerWidth;
    if (w !== this.forWidth && this.probeEl) {
      this.cell = this.probeEl.getBoundingClientRect().width;
      this.forWidth = w;
    }
    return this.cell;
  }

  private topOf(s: WindowState): number {
    return s === 'mobileHero' ? HERO_TOP * window.innerHeight : MOBILE_TOP_PX;
  }

  /** §3.1: `mobileHero`'s bottom is one mobile cell; `mobile`'s is the live band. */
  private bottomOf(s: WindowState, cell: number, band: number): number {
    return s === 'mobileHero' ? Math.max(cell, band) : band;
  }

  insets(): Insets {
    const cell = this.sideCell();
    const band = readMobileBandInset();
    const lerp = (a: number, b: number) => a + (b - a) * this.q;
    return {
      top: lerp(this.topOf(this.from), this.topOf(this.to)),
      right: cell,
      bottom: lerp(this.bottomOf(this.from, cell, band), this.bottomOf(this.to, cell, band)),
      left: cell,
    };
  }

  hole(): DOMRect {
    const i = this.insets();
    return new DOMRect(
      i.left, i.top,
      Math.max(0, window.innerWidth - i.left - i.right),
      Math.max(0, window.innerHeight - i.top - i.bottom),
    );
  }

  set(): void { throw new Error('[dev/mobile] PaperWindow.set is domA\'s.'); }

  tweenTo(): gsap.core.Timeline { throw new Error('[dev/mobile] PaperWindow.tweenTo is domA\'s.'); }

  scrub(): void { throw new Error('[dev/mobile] PaperWindow.scrub is domA\'s.'); }

  cut(): gsap.core.Timeline { throw new Error('[dev/mobile] PaperWindow.cut is domA\'s.'); }

  blink(): gsap.core.Timeline { throw new Error('[dev/mobile] PaperWindow.blink is domA\'s.'); }

  onChange(): () => void { return () => {}; }
}

// ---------------------------------------------------------------------------
// measurement
// ---------------------------------------------------------------------------

interface LogRow { t: number; ev: string; V: number; chapter: string; scrollY: number }

interface MobileHooks {
  log: LogRow[];
  gate: GateVerdict;
  path: string;
  machine: typeof createFrameGateMachine;
  frameGate?: { stepDowns: number; low: boolean };
  stop?: () => unknown;
  /** core's `auditLadder` (what `rig.audit()` delegates to), with its per-chapter peaks. */
  audit?: () => unknown;
}

declare global {
  var __rcptMobile: MobileHooks | undefined;
}

function hooks(): MobileHooks {
  window.__rcptMobile ??= {
    log: [], gate: { path: 'webgl', mode: null, reason: null }, path: 'webgl',
    machine: createFrameGateMachine,
  };
  return window.__rcptMobile;
}

function note(ev: string): void {
  const h = hooks();
  const s = getDirector().state;
  h.log.push({ t: Math.round(performance.now()), ev, V: +s.V.toFixed(4), chapter: s.chapter, scrollY: Math.round(window.scrollY) });
}

/** Record every band open/close (the `data-open` flip) — the toggle's observable effect. */
function useBandLog(): void {
  useEffect(() => {
    const mo = new MutationObserver((rs) => {
      for (const r of rs) {
        const el = r.target as HTMLElement;
        if (r.attributeName === 'data-open') note(`band${el.dataset.beat}:${el.dataset.open === '1' ? 'on' : 'off'}`);
      }
    });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-open'] });
    return () => mo.disconnect();
  }, []);
}

function pillState(): { visible: boolean; covered: boolean; rect: number[] } {
  const pill = document.querySelector<HTMLElement>('[data-r-pill]');
  if (!pill) return { visible: false, covered: true, rect: [] };
  const r = pill.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const hit = document.elementFromPoint(cx, cy);
  const visible = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight
    && getComputedStyle(pill).visibility !== 'hidden';
  return { visible, covered: !(hit && pill.contains(hit)), rect: [r.left, r.top, r.width, r.height].map((x) => +x.toFixed(1)) };
}

function bandState() {
  const h = window.innerHeight;
  const open = Array.from(document.querySelectorAll<HTMLElement>('[data-r-mobile-band][data-open="1"]'))
    .map((el) => Number(el.dataset.beat));
  const px = readMobileBandInset();
  return { open, px: +px.toFixed(1), pct: +((100 * px) / h).toFixed(2) };
}

// ---------------------------------------------------------------------------
// shared chrome: nav stand-in, reference window panels, the bands
// ---------------------------------------------------------------------------

function NavStandIn() {
  return (
    <header
      data-stand-in="nav strip — domA's NavCard replaces it"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, height: 48, zIndex: 50,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 calc(16 * var(--r-um))', background: 'var(--r-paper-hi)',
        borderBottom: '1px solid var(--r-hair)',
      }}
    >
      <span style={{ font: '850 20px/1 var(--r-ff-doto), monospace', fontVariationSettings: '"ROND" 40', color: 'var(--r-ink)' }}>
        Receipts
      </span>
      <span data-r-pill="" style={{ display: 'inline-flex' }}>
        <PaperButton label="Open the app" scale="app" href="/app" />
      </span>
    </header>
  );
}

const panel = (s: CSSProperties): CSSProperties => ({
  position: 'fixed', background: 'var(--r-paper)', pointerEvents: 'none', zIndex: 30, ...s,
});

/** The four paper panels around the hole, from the Director's live insets. */
function WindowPanels() {
  const host = useRef<HTMLDivElement | null>(null);
  useFrame((s) => {
    const el = host.current;
    if (!el) return;
    const i = s.insets;
    el.style.setProperty('--t', `${i.top}px`);
    el.style.setProperty('--r', `${i.right}px`);
    el.style.setProperty('--b', `${i.bottom}px`);
    el.style.setProperty('--l', `${i.left}px`);
  });
  return (
    <div ref={host} aria-hidden data-stand-in="reference window — domA's PaperWindow replaces it">
      <div style={panel({ top: 0, left: 0, right: 0, height: 'var(--t, 0px)', borderBottom: '1px solid var(--r-ink)' })} />
      <div style={panel({ bottom: 0, left: 0, right: 0, height: 'var(--b, 0px)' })} />
      <div style={panel({ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', left: 0, width: 'var(--l, 0px)', borderRight: '1px solid var(--r-ink)' })} />
      <div style={panel({ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', right: 0, width: 'var(--r, 0px)', borderLeft: '1px solid var(--r-ink)' })} />
    </div>
  );
}

function Bands() {
  return (
    <>
      {BEATS.map((b) => <MobileBand key={b.n} beat={b} trigger={b.chapterHold} />)}
    </>
  );
}

/** A pixel-threshold sentinel: what a scroll-threshold band WOULD fire on. Logged, not wired. */
function ThresholdSentinel({ px }: { px: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((es) => {
      for (const e of es) note(`threshold@${px}:${e.isIntersecting ? 'in' : 'out'}`);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [px]);
  return <div ref={ref} aria-hidden style={{ position: 'absolute', top: px, left: 0, width: 1, height: 1 }} />;
}

// ---------------------------------------------------------------------------
// the WebGL path
// ---------------------------------------------------------------------------

function WebglPath({ mode, slowMs, onLow }: { mode: Mode; slowMs: number; onLow: () => void }) {
  const host = useRef<HTMLDivElement | null>(null);
  const totalV = useMemo(() => createLadder(mode).totalV, [mode]);
  const search = useSearch();

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    const stage = getStage({ mode, tier: mode === 'mobile' ? 'mobile' : undefined, shot: true });
    const ladder = createLadder(mode);
    const world = createStubRoadWorld({ tier: stage.tier, mobile: mode === 'mobile' });
    const win = mode === 'mobile' ? new MobileWindow(false) : null;
    win?.attach();

    configureDirector({ bus: stage.bus, window: win, project: (n) => stage.project(n) });
    const dir = getDirector();

    let cancelled = false;
    let lastKey = '';
    const offFrame = stage.bus.on('raf', () => {
      const V = window.scrollY / Math.max(window.innerHeight, 1);
      const s = ladder.at(V);
      win?.follow(ladder, V);
      const hole = win ? win.hole() : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
      const key = `${V}|${hole.x}|${hole.y}|${hole.width}|${hole.height}`;
      if (key === lastKey) return;
      lastKey = key;
      stage.setT(s.T);
      world.setTime(s.T);
      stage.setHole({ x: hole.x, y: hole.y, w: hole.width, h: hole.height });
      stage.bus.emit('progress', s);
      stage.requestFrame();
    }, BUS_PRIORITY.ladder);

    // `?slow=<ms>`: burn time every frame, so the runtime gate has something to catch.
    const offSlow = slowMs > 0 ? stage.bus.on('raf', () => {
      const until = performance.now() + slowMs;
      while (performance.now() < until) { /* spin */ }
    }, 2) : () => {};

    const fg = { stepDowns: 0, low: false };
    const offGate = watchFrameGate({
      bus: stage.bus,
      stepDown: () => { fg.stepDowns += 1; note('gate:step-down'); },
      onLow: () => { fg.low = true; note('gate:low'); onLow(); },
    });
    hooks().frameGate = fg;

    void (async () => {
      await world.build({
        registry: createLoadRegistry(),
        story: STORY,
        data: INTRO_SHOT,
        tier: stage.tier,
        mode,
        seed: 1,
      });
      if (cancelled) return;
      stage.addWorld(world);
      stage.setActive(world.id);
      stage.mount(el);
      await stage.compileAll();
      if (cancelled) return;
      installDebug({ ladder, rig: world.rig, director: dir }, search);
      hooks().audit = () => {
        const a = auditLadder(ladder);
        return {
          maxDoublingsPerV: a.maxDoublingsPerV,
          maxDegPerV: a.maxDegPerV,
          excludedWindows: a.excludedWindows,
          moves: a.perChapter
            .filter((c) => !c.excluded && c.doublingsPerV > 0)
            .map((c) => [c.id, +c.doublingsPerV.toFixed(3), +c.degPerV.toFixed(2)]),
        };
      };
      {
        hooks().stop = () => {
          const s = dir.state;
          const hole = s.hole;
          const anchors: Record<string, [number, number, boolean] | null> = {};
          for (const name of world.anchors.keys()) {
            const p = stage.project(name);
            anchors[name] = p && hole.width > 0 && hole.height > 0
              ? [+((p.x - hole.x) / hole.width).toFixed(3), +((p.y - hole.y) / hole.height).toFixed(3), p.visible]
              : null;
          }
          return {
            V: +s.V.toFixed(4),
            chapter: s.chapter,
            key: keyAt(ladder, s.V) as KeyId,
            hole: [hole.x, hole.y, hole.width, hole.height].map((x) => +x.toFixed(1)),
            band: bandState(),
            pill: pillState(),
            canvases: document.querySelectorAll('canvas').length,
            anchors,
          };
        };
      }
      stage.requestFrame();
    })();

    return () => {
      cancelled = true;
      offFrame();
      offSlow();
      offGate();
      uninstallDebug();
      disposeDirector();
      win?.detach();
      stage.unmount();
      disposeStage();
    };
  }, [mode, slowMs, onLow, search]);

  return (
    <>
      <div ref={host} data-rcpt-host="" />
      {mode === 'mobile' ? <WindowPanels /> : null}
      {/* totalV of ladder + ONE viewport, so the last scroll position is V = totalV exactly
          (a runway of totalV × 100vh tops out at V = totalV − 1). The extra viewport stands
          in for the proof card, plies and footer that follow the ladder on the real page. */}
      <div style={{ position: 'relative', height: `${(totalV + 1) * 100}vh`, pointerEvents: 'none' }}>
        <ThresholdSentinel px={4000} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// the stills path (reduced motion, low-end gate)
// ---------------------------------------------------------------------------

const REDUCED = createLadder('reduced');
const STILL_KEYS: KeyId[] = REDUCED.chapters.map((c) => (c.to ?? c.from ?? 'K0') as KeyId);

function StillsPath({ gate, artboard }: { gate: GateVerdict; artboard: 'desktop' | 'mobile' }) {
  const search = useSearch();
  // The window follows the chapter whose still is ON SCREEN, not the scroll: StillsFallback
  // reports the swap at the blink's paper point, so window and still change in one cut.
  const shownCh = useRef<ChapterId>(REDUCED.chapters[0]?.id ?? 'H');
  const onSwap = useCallback((ch: ChapterId) => { shownCh.current = ch; }, []);
  useEffect(() => {
    const bus = createBus();
    const win = artboard === 'mobile' ? new MobileWindow(true) : null;
    win?.attach();
    configureDirector({ bus, window: win, project: () => null });
    const dir = getDirector();
    const off = bus.on('raf', () => {
      const V = window.scrollY / Math.max(window.innerHeight, 1);
      // Each reduced chapter holds ONE window state (ladder.ts REDUCED rows), so its midpoint
      // stands for all of it.
      const shown = REDUCED.chapters.find((c) => c.id === shownCh.current);
      win?.follow(REDUCED, shown ? (shown.v0 + shown.v1) / 2 : V);
      bus.emit('progress', REDUCED.at(V));
    }, BUS_PRIORITY.ladder);
    startLoop(bus);
    installDebug({ ladder: REDUCED, director: dir }, search);
    {
      hooks().stop = () => {
        const s = dir.state;
        const layer = document.querySelector<HTMLElement>('[data-r-stills]');
        return {
          V: +s.V.toFixed(4),
          chapter: s.chapter,
          still: layer?.dataset.still ?? null,
          img: layer?.querySelector('img')?.currentSrc.replace(window.location.origin, '') ?? null,
          band: bandState(),
          pill: pillState(),
          canvases: document.querySelectorAll('canvas').length,
          docV: +(document.documentElement.scrollHeight / window.innerHeight).toFixed(3),
        };
      };
    }
    return () => {
      off();
      stopLoop();
      uninstallDebug();
      disposeDirector();
      win?.detach();
    };
  }, [artboard, search]);

  return (
    <>
      <StillsFallback mode={gate.mode ?? 'reduced'} keys={STILL_KEYS} onSwap={onSwap} />
      {artboard === 'mobile' ? <WindowPanels /> : null}
      <div data-r-ladder-runway="" style={{ position: 'relative', height: `${(REDUCED.totalV + 1) * 100}vh`, pointerEvents: 'none' }} />
    </>
  );
}

// ---------------------------------------------------------------------------
// the view
// ---------------------------------------------------------------------------

function readQuery(search: string) {
  const q = new URLSearchParams(search);
  return {
    slowMs: Math.max(0, Number(q.get('slow') ?? 0) || 0),
    forceMobile: q.get('mobile') === '1',
  };
}

export default function MobileView() {
  const search = useSearch();
  const q = useMemo(() => readQuery(search), [search]);
  // ViewSlot imports this module from an effect, so it only ever renders on the client:
  // the gate and the artboard are read once, at first render, with no SSR pass to match.
  const [gate, setGate] = useState<GateVerdict>(() => readGate(window.location.search));
  const [artboard] = useState<'desktop' | 'mobile'>(() => (
    q.forceMobile || window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop'
  ));

  useBandLog();

  useEffect(() => {
    const h = hooks();
    h.gate = gate;
    h.path = gate.path;
  }, [gate]);

  const onLow = useMemo(() => () => {
    setGate({ path: 'stills', mode: 'low', reason: 'frame-median' });
  }, []);

  const mode: Mode = artboard === 'mobile' ? 'mobile' : 'desktop';

  return (
    <Profiler id="mobile" onRender={noteCommit}>
      <div data-r-path={gate.path} data-r-reason={gate.reason ?? ''} style={{ background: 'var(--r-paper)' }}>
        {gate.path === 'webgl'
          ? <WebglPath mode={mode} slowMs={q.slowMs} onLow={onLow} />
          : <StillsPath gate={gate} artboard={artboard} />}
        {/* Keyed by path: a path switch disposes the Director, so the bands re-register. */}
        {artboard === 'mobile' ? <Bands key={gate.path} /> : null}
        {artboard === 'mobile' ? <NavStandIn /> : null}
      </div>
    </Profiler>
  );
}

