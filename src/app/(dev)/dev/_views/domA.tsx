'use client';
/**
 * src/app/(dev)/dev/_views/domA.tsx — `domA`'s harness, mounted by `/dev/window`. Owner `domA`.
 *
 * The one file `domA` adds to the dev harness (BUILD-PLAN §3). `/dev/window` parses `?state` and
 * `?section` into `window.__rcptWindow`; this view reads the same query itself, so it also works
 * at `/dev/_views/domA`.
 *
 *   ?state=<WindowState>     a static window (default `hero`)
 *   ?section=loader          the whole entry: loader → exit → hero, nav drop, annotation
 *            &loaderhold=1   …frozen with every line printed (§4.1's still)
 *   ?section=data            the HUD's data states side by side
 *   ?section=index           the nav card with the chapter index open
 *   ?ladder=1                scroll-driven: the real ladder drives the window, HUD and hero
 *   ?v=<V>                   pin the ladder at V without scrolling (e.g. v=8.4 → T 25.2, LOCKED)
 *   ?data=live|cache|cache0|fallback|loading|error|shot   force the feed
 *   ?panel=1                 controls: blink, cut, replay
 *
 * NO WEBGL. The world behind the hole is a flat two-ink stand-in, drawn in artboard u, whose
 * printer slot is the `printerSlot` anchor the hero arrow lands on — so the arrow, the hole and
 * the HUD are checked against a world in the right place without paying for a stage.
 *
 * Every DESIGN §4 string below is read from `COPY` (src/intro/copy.ts), except the ones marked PROPOSED,
 * which DESIGN does not write and the copy ledger should absorb or replace.
 *
 * `window.__rcptDomA` is the measurement handle the acceptance commands evaluate.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createBus } from '@/stage/bus';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { startLoop, stopLoop } from '@/stage/loop';
import { ARTBOARD_BREAKPOINT } from '@/stage/quality';
import { createLadder } from '@/stage/timeline/ladder';
import type { AnchorPoint, Insets, LoadLine, Mode, WindowState } from '@/stage/types';
import { BUS_PRIORITY, INTRO_FALLBACK, INTRO_SHOT } from '@/stage/types';
import { COPY } from '@/intro/copy';
import { configureDirector, disposeDirector, getDirector } from '@/intro/director';
import { HudTape, type HudTapeCopy } from '@/intro/HudTape';
import { Hero, type HeroCopy } from '@/intro/Hero';
import { FULL_LINES, Loader, type LoaderCopy, type LoaderCue } from '@/intro/Loader';
import { NavCard, type NavCardCopy, type NavChapter, type NavJump } from '@/intro/NavCard';
// BUILD-PLAN names both `PaperWindow.tsx` (this component) and `paperWindow.ts` (its engine). On a
// case-insensitive disk tsc resolves an extensionless `@/intro/PaperWindow` to `.ts` first and lands
// on the engine (TS1149), so the component is named with its extension. Turbopack resolves it
// exactly; tsc still types it; only TS5097 (no `allowImportingTsExtensions`) is expected here.
// @ts-expect-error -- TS5097: explicit `.tsx`, see above. REQUESTS: allowImportingTsExtensions.
import { PaperWindow } from '@/intro/PaperWindow.tsx';
import {
  CLOSED_HALF_U, CLOSED_Y, HOLE_SHUT_PX, type PaperWindowEngine, driveWindow, holeHeight,
} from '@/intro/paperWindow';
import {
  INITIAL_FEED, type IntroFeed, getIntroFeed, pinIntroFeed, subscribeIntro,
} from '@/intro/useIntroData';
import { useSearch } from '../../_lib/useLocation';

// ---------------------------------------------------------------------------
// Copy: read from `COPY` (src/intro/copy.ts, DESIGN §4 verbatim) — the one source
// ---------------------------------------------------------------------------
//
// Every DESIGN §4 string comes from `COPY`; the few labels the components need in a smaller
// grain than §4 prints them (the loader's `PAPER` / `OK`, the crosshair's `T` / `P`) are cut
// out of the §4 string that carries them, so an edit to copy.ts reaches this view. The rest
// are NOT in DESIGN §4 and so cannot live in copy.ts: the PROPOSED accessible names and chip
// states, `FALLBACK` (types.ts's term) and `Solana slot unavailable` (§7.13's example). They
// stay literal here, marked, until DESIGN rules on them.

const words = (s: string) => s.split(' ');
/** `T {hh:mm:ss} · P {price}` → the crosshair's two keys, `T` and `P`. */
const CROSSHAIR = words(COPY.hud.crosshair);

const HERO: HeroCopy = COPY.hero;

const NAV_COPY: NavCardCopy = {
  brand: COPY.nav.brand,
  brandLabel: `${COPY.nav.brand}, back to the top`, // PROPOSED (not in DESIGN §4)
  navLabel: 'Intro', // PROPOSED (not in DESIGN §4)
  how: COPY.nav.links[0],
  proofs: COPY.nav.links[1],
  leaderboard: COPY.nav.links[2],
  faq: COPY.nav.links[3],
  openApp: COPY.nav.cta,
  indexLabel: 'Chapters', // PROPOSED (not in DESIGN §4)
  menu: 'Menu', // PROPOSED (not in DESIGN §4)
  menuClose: 'Close menu', // PROPOSED (not in DESIGN §4)
};

const CHAPTERS: readonly NavChapter[] = COPY.nav.index.map(({ label, V }) => ({ label, v: V }));

const SLOT_ABSENT = 'Solana slot unavailable'; // DESIGN §7.13's own example, not §4
const MARK_ABSENT = `${COPY.hud.market} mark unavailable`; // PROPOSED (not in DESIGN §4)
const FALLBACK = 'FALLBACK'; // types.ts: "makes the LIVE chip read FALLBACK"; not in DESIGN §4
const STALE = 'STALE'; // ERRATA 2026-12-03 19:10: "the last LIVE mark with a STALE tag"

const HUD: HudTapeCopy = {
  slot: COPY.hud.slot,
  mark: COPY.hud.market,
  slotRegion: COPY.hud.slotRegion,
  markRegion: COPY.hud.markRegion,
  slotAbsent: SLOT_ABSENT,
  markAbsent: MARK_ABSENT,
  chip: {
    live: COPY.hud.live,
    loading: 'SYNC', // PROPOSED (not in DESIGN §4)
    cache: STALE,
    fallback: FALLBACK,
    error: 'OFFLINE', // PROPOSED (not in DESIGN §4)
  },
  locked: COPY.hud.locked,
  time: CROSSHAIR[0],
  price: CROSSHAIR[3],
};

/** §4.1's six rows in print order (`FULL_LINES`); each row's label is its first word, `OK` its last. */
const LOADER: LoaderCopy = {
  header: COPY.loader.header,
  lines: Object.fromEntries(
    FULL_LINES.map((k, i) => [k, words(COPY.loader.lines[i])[0]]),
  ) as Record<LoadLine, string>,
  ok: words(COPY.loader.lines[0]).at(-1) ?? '',
  fallback: FALLBACK,
  slot: words(COPY.loader.slot)[0],
  skip: COPY.loader.skip,
  status: 'Printing the receipt', // PROPOSED (not in DESIGN §4)
  markAbsent: MARK_ABSENT,
  slotAbsent: SLOT_ABSENT,
  stale: STALE,
};

// ---------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------

const STATES: readonly WindowState[] = [
  'closed', 'slot', 'hero', 'nav', 'textL', 'textR', 'full', 'covered', 'mobile', 'mobileHero',
];

interface Query {
  state: WindowState;
  section: string | null;
  hold: boolean;
  ladder: boolean;
  v: number | null;
  data: string | null;
  panel: boolean;
}

function readQuery(search: string): Query {
  const q = new URLSearchParams(search);
  const handle = typeof window !== 'undefined' ? window.__rcptWindow : undefined;
  const raw = q.get('state') ?? handle?.state ?? 'hero';
  const v = q.get('v');
  return {
    state: (STATES as readonly string[]).includes(raw) ? (raw as WindowState) : 'hero',
    section: q.get('section') ?? handle?.section ?? null,
    hold: q.get('loaderhold') === '1',
    ladder: q.get('ladder') === '1',
    v: v !== null && Number.isFinite(Number(v)) ? Number(v) : null,
    data: q.get('data'),
    panel: q.get('panel') === '1',
  };
}

/**
 * A specimen of a live Phoenix read for the forced feeds below: neither INTRO_SHOT's mark (the
 * example call's entry, src/stage/exampleCall.ts) nor INTRO_FALLBACK's constant, so the dev harness
 * never prints the example's price under LIVE (ERRATA 2026-12-05 15:40: pinned data is never
 * relabelled LIVE). The same specimen domA.test.ts uses for "a real read".
 */
const DEV_LIVE_MARK = 68.71;

/**
 * The forced feeds. A forced `live` feed's mark is DEV_LIVE_MARK standing in for a live read;
 * `cache` holds that same figure as the page's last live mark (STALE), and `cache0` is a cache
 * answer on a page that never saw a live one (a dash). Every other phase carries no live mark.
 */
function forcedFeed(kind: string | null): IntroFeed | null {
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  const held = DEV_LIVE_MARK;
  switch (kind) {
    case 'live': return { data: { ...INTRO_SHOT, solMark: held, source: 'live' }, phase: 'live', okAt: now, failures: 0, polls: 1, liveMark: held };
    case 'cache': return { data: { ...INTRO_SHOT, solMark: held, source: 'cache' }, phase: 'cache', okAt: now, failures: 1, polls: 2, liveMark: held };
    case 'cache0': return { data: { ...INTRO_SHOT, source: 'cache' }, phase: 'cache', okAt: now, failures: 0, polls: 1, liveMark: null };
    case 'fallback': return { data: INTRO_FALLBACK, phase: 'fallback', okAt: now, failures: 2, polls: 3, liveMark: null };
    case 'loading': return INITIAL_FEED;
    case 'error': return { data: INTRO_FALLBACK, phase: 'error', okAt: null, failures: 2, polls: 2, liveMark: null };
    case 'shot': return { data: INTRO_SHOT, phase: 'fallback', okAt: null, failures: 0, polls: 0, liveMark: null };
    default: return null;
  }
}

// ---------------------------------------------------------------------------
// The world stand-in, in artboard u (1u = 100vw / 1920; the SVG slices to width)
// ---------------------------------------------------------------------------

/** The printer slot in u; with the §4.3 offset (+64u, +18u) the arrow lands on (1032u, 442u). */
const SLOT_U = { x: 968, y: 424 } as const;

function World() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1920 1200"
      preserveAspectRatio="xMidYMin slice"
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', zIndex: 0, display: 'block' }}
    >
      <defs>
        <linearGradient id="dA-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F1EEF3" />
          <stop offset="0.62" stopColor="#E2DCEA" />
          <stop offset="1" stopColor="#D6CEE2" />
        </linearGradient>
        <linearGradient id="dA-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D3CCD9" />
          <stop offset="1" stopColor="#C7BFCC" />
        </linearGradient>
        <linearGradient id="dA-tape" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FDFBF4" />
          <stop offset="1" stopColor="#F1EDE4" />
        </linearGradient>
      </defs>
      <rect width="1920" height="1200" fill="url(#dA-sky)" />
      {/* Far ridges: two bands of the world ink, hazed. */}
      <path d="M0 842 L120 818 L260 830 L420 790 L560 812 L700 776 L880 806 L1040 772 L1220 800 L1380 768 L1560 798 L1720 778 L1920 806 V900 H0Z" fill="#CBC3DA" />
      <path d="M0 872 L180 852 L340 866 L520 840 L700 858 L900 836 L1100 862 L1300 842 L1500 866 L1700 848 L1920 862 V900 H0Z" fill="#BFB5D2" />
      <rect y="886" width="1920" height="314" fill="url(#dA-ground)" />
      <line x1="0" y1="886" x2="1920" y2="886" stroke="#3E2F8F" strokeOpacity="0.35" strokeWidth="1.5" />
      {/* The road, converging on the horizon. */}
      <path d="M940 886 L700 1200 H1500 L1010 886Z" fill="#E4DFE6" />
      <path d="M975 886 L1095 1200" stroke="#3E2F8F" strokeOpacity="0.25" strokeWidth="2" strokeDasharray="18 22" />
      {/* The printer's long shadow toward +X. */}
      <path d="M1266 1000 L1920 1080 V1200 L1200 1110 Z" fill="#3E2F8F" fillOpacity="0.16" />
      {/* The printer: camera-facing faces in the frame's deepest ink. */}
      <path d="M640 470 L700 430 L1300 430 L1300 1004 L640 1004 Z" fill="#342A71" />
      <path d="M1300 430 L1360 470 L1360 1040 L1300 1004 Z" fill="#2A215C" />
      <path d="M640 1004 L1300 1004 L1360 1040 L700 1040 Z" fill="#241C52" />
      <rect x="1214" y="720" width="34" height="34" rx="17" fill="#F0F24A" />
      <rect x="1206" y="790" width="50" height="50" rx="25" fill="none" stroke="#B9B2D6" strokeWidth="3" />
      {/* The slot and the hanging tape face; its top-right corner is (1032u, 442u). */}
      <rect x="760" y="436" width="280" height="12" fill="#171038" />
      <path d="M772 442 H1032 V990 L1018 1002 L1004 990 L990 1002 L976 990 L962 1002 L948 990 L934 1002 L920 990 L906 1002 L892 990 L878 1002 L864 990 L850 1002 L836 990 L822 1002 L808 990 L794 1002 L780 990 L772 996 Z" fill="url(#dA-tape)" stroke="#16112B" strokeWidth="1.4" />
      <text x="902" y="540" textAnchor="middle" fontFamily="var(--r-ff-doto), monospace" fontWeight="760" fontSize="44" fill="#221D2B" letterSpacing="4">RECEIPTS</text>
      <path d="M800 578 H1004" stroke="#221D2B" strokeWidth="2" strokeDasharray="6 6" />
      <text x="902" y="628" textAnchor="middle" fontFamily="var(--r-ff-mono), monospace" fontSize="22" fill="#221D2B" letterSpacing="6">TRADE CALL</text>
      <text x="902" y="668" textAnchor="middle" fontFamily="var(--r-ff-mono), monospace" fontSize="14" fill="#4A4453" letterSpacing="4">PHOENIX · SOLANA</text>
      <path d="M800 700 H1004" stroke="#221D2B" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="4 6" />
      {/* Two small figures for scale. */}
      <g fill="#241C52">
        <rect x="1104" y="930" width="10" height="70" />
        <circle cx="1109" cy="922" r="8" />
        <rect x="520" y="960" width="44" height="6" />
        <rect x="528" y="966" width="4" height="34" />
        <rect x="552" y="966" width="4" height="34" />
        <circle cx="540" cy="944" r="7" />
        <rect x="535" y="950" width="10" height="12" />
      </g>
    </svg>
  );
}

function project(name: string): AnchorPoint | null {
  if (name !== 'printerSlot') return null;
  // The stand-in is `xMidYMin slice` over a 1920 × 1200 box: scale to cover, centre on x.
  const k = Math.max(window.innerWidth / 1920, window.innerHeight / 1200);
  const ox = (window.innerWidth - 1920 * k) / 2;
  return { x: ox + SLOT_U.x * k, y: SLOT_U.y * k, visible: true };
}

// ---------------------------------------------------------------------------
// Measurement
// ---------------------------------------------------------------------------

/**
 * DESIGN §3.1's hole table in cells, TYPED BY HAND from the document (top, right, bottom, left):
 * hero 26 / nav 7 / sides 2 + 2 / bottom 2 / text 40. It is deliberately NOT `HOLE_CELLS`, the
 * engine's own table: an expected side that imports the implementation's numbers cannot catch a
 * wrong number in them (the verifier set keys.ts hero.top to 20 and this read 0).
 */
const SPEC_CELLS: Partial<Record<WindowState, readonly [number, number, number, number]>> = {
  hero: [26, 4, 2, 4],
  nav: [7, 4, 2, 4],
  textL: [7, 4, 2, 40],
  textR: [7, 40, 2, 4],
  full: [0, 0, 0, 0],
};

/**
 * DESIGN §3.1's insets for a state, computed from the viewport and the RULE — 100vw / 120 up to
 * and including 1920 px, 100vw / 150 above it (ERRATA 2026-12-03 18:14: "at 1920 it is 16 px";
 * §9.6's "1920 itself takes the /150 branch" is void) — not from the token. A wrong token shows
 * up as a delta here.
 */
function expectedInsets(s: WindowState, w: number, h: number): Insets | null {
  const cell = w / (w > 1920 ? 150 : 120);
  const u = w / 1920;
  if (s === 'closed') {
    const side = w / 2 - CLOSED_HALF_U * u;
    return { top: h * CLOSED_Y, right: side, bottom: h - h * CLOSED_Y, left: side };
  }
  if (s === 'covered') return { top: h, right: 4 * cell, bottom: 0, left: 4 * cell };
  if (s === 'slot') return { top: h / 2, right: 4 * cell, bottom: h / 2, left: 4 * cell };
  const c = SPEC_CELLS[s];
  if (!c) return null;
  return { top: c[0] * cell, right: c[1] * cell, bottom: c[2] * cell, left: c[3] * cell };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function measure(engine: PaperWindowEngine | null) {
  const w = document.documentElement.clientWidth;
  const h = document.documentElement.clientHeight;
  const el = document.querySelector('.r-pw-hole');
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--r-hole-cell)';
  document.body.appendChild(probe);
  const tokenCell = probe.getBoundingClientRect().width;
  probe.remove();
  const rect = el ? el.getBoundingClientRect() : null;
  const state = engine?.state ?? 'hero';
  const exp = expectedInsets(state, w, h);
  const hole = rect ? { left: r2(rect.left), top: r2(rect.top), right: r2(w - rect.right), bottom: r2(h - rect.bottom), width: r2(rect.width), height: r2(rect.height) } : null;
  const delta = hole && exp ? {
    top: r2(hole.top - exp.top), right: r2(hole.right - exp.right), bottom: r2(hole.bottom - exp.bottom), left: r2(hole.left - exp.left),
  } : null;
  const maxAbs = delta ? Math.max(...Object.values(delta).map(Math.abs)) : null;
  return {
    state,
    vw: w,
    vh: h,
    specCell: r2(w / (w > 1920 ? 150 : 120)),
    tokenCell: r2(tokenCell),
    hole,
    expected: exp ? { top: r2(exp.top), right: r2(exp.right), bottom: r2(exp.bottom), left: r2(exp.left) } : null,
    delta,
    maxAbsDelta: maxAbs,
    within1px: maxAbs === null ? null : maxAbs <= 1,
  };
}

// ---------------------------------------------------------------------------
// The view
// ---------------------------------------------------------------------------

export default function DomAView() {
  const search = useSearch();
  const q = useMemo(() => readQuery(search), [search]);
  const [engine, setEngine] = useState<PaperWindowEngine | null>(null);
  // The loader holds the hero and the nav until its exit cues them (§4.1 T0 + 0.70, + 0.90); the
  // held still is the loader alone, as it stands before the tear.
  const [heroPlay, setHeroPlay] = useState(q.section !== 'loader');
  const [navIn, setNavIn] = useState(q.section !== 'loader');
  const [replay, setReplay] = useState(0);
  const runway = useRef<HTMLDivElement | null>(null);

  // The feed: forced by ?data, else the real /api/intro poll.
  useEffect(() => {
    const f = forcedFeed(q.data);
    if (f) pinIntroFeed(f);
    return () => { if (f) pinIntroFeed(null); };
  }, [q.data]);

  // Bus + loop + Director, wired to THIS window (FrameState.insets and .hole are its).
  useEffect(() => {
    if (!engine) return undefined;
    const mode: Mode = window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop';
    const ladder = createLadder(mode);
    const bus = createBus();
    const dir = getDirector();
    configureDirector({ bus, window: engine, project });
    if (runway.current) runway.current.style.height = q.ladder ? `${ladder.totalV * 100 + 100}vh` : '0';

    let lastV = Number.NaN;
    const offLadder = bus.on('raf', () => {
      const V = q.v ?? (q.ladder ? window.scrollY / Math.max(window.innerHeight, 1) : 0);
      if (V === lastV) return;
      lastV = V;
      const st = ladder.at(V);
      bus.emit('progress', st);
      if (q.ladder || q.v !== null) {
        const ch = ladder.chapters.find((c) => c.id === st.chapter);
        if (ch) driveWindow(engine, ch.window, V);
      }
    }, BUS_PRIORITY.ladder);

    const onPointer = (e: PointerEvent) => {
      const h = dir.state.hole;
      bus.emit('pointer', {
        x: e.clientX,
        y: e.clientY,
        nx: (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1,
        ny: (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1,
        coarse: window.matchMedia('(pointer: coarse)').matches,
        overHole: e.clientX >= h.x && e.clientX <= h.x + h.width && e.clientY >= h.y && e.clientY <= h.y + h.height,
      });
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    startLoop(bus);

    return () => {
      window.removeEventListener('pointermove', onPointer);
      offLadder();
      stopLoop();
      disposeDirector();
    };
  }, [engine, q.ladder, q.v]);

  // The loader's registry: real fonts, timed stand-ins for the stage, the real first poll.
  const registry = useMemo(() => {
    void replay;
    const reg = createLoadRegistry();
    if (typeof window === 'undefined') return reg;
    const wait = (ms: number) => new Promise<void>((r) => { window.setTimeout(r, ms); });
    const firstPoll = new Promise<void>((resolve, reject) => {
      const check = () => {
        const f = getIntroFeed();
        if (f.phase === 'loading') return false;
        if (f.phase === 'error') reject(new Error('offline')); else resolve();
        return true;
      };
      if (check()) return;
      const un = subscribeIntro(() => { if (check()) un(); });
    });
    reg.add('PAPER', Promise.all([document.fonts.ready, wait(280)]));
    reg.add('INK', wait(520));
    reg.add('PRINTER', wait(760));
    reg.add('PEOPLE', wait(980));
    reg.add('CLOCK', firstPoll);
    reg.add('MARK', firstPoll);
    return reg;
  }, [replay]);
  const gate = useMemo(() => { void replay; return new Promise<void>((r) => { setTimeout(r, 200); }); }, [replay]);

  const onCue = useCallback((c: LoaderCue) => {
    if (c === 'title') setHeroPlay(true);
    if (c === 'nav') setNavIn(true);
  }, []);

  const onJump = useCallback((to: NavJump) => {
    if (!engine) return;
    engine.blink(() => {
      if (to.kind === 'v' && q.ladder) window.scrollTo({ top: to.v * window.innerHeight, behavior: 'instant' });
    });
  }, [engine, q.ladder]);

  // The measurement handle.
  useEffect(() => {
    if (!engine) return undefined;
    const w = window as unknown as Record<string, unknown>;
    w.__rcptDomA = {
      engine,
      measure: () => measure(engine),
      set: (s: WindowState) => { engine.set(s); return measure(engine); },
      /** Every state's measured rect against §3.1's, at this viewport. */
      sweep: () => (['hero', 'nav', 'textL', 'textR', 'slot', 'closed', 'full', 'covered'] as WindowState[])
        .map((s) => { engine.set(s); const m = measure(engine); return { s, maxAbsDelta: m.maxAbsDelta, within1px: m.within1px, delta: m.delta }; }),
      hud: () => {
        const h = document.querySelector('.r-hud')?.getBoundingClientRect();
        const n = document.querySelector('.r-navcard')?.getBoundingClientRect();
        return h && n ? { hudTop: r2(h.top), navBottom: r2(n.bottom), clear: n.bottom <= h.top || h.right <= n.left } : null;
      },
      /** §4.16: play a real blink, time it, and read the hole on the frame `onClosed` fires. */
      blinkTest: () => new Promise((resolve) => {
        const H = document.documentElement.clientHeight;
        const frames: { t: number; h: number }[] = [];
        const t0 = performance.now();
        const off = engine.onChange((i) => frames.push({ t: performance.now() - t0, h: holeHeight(i, { h: H }) }));
        let closedAt = -1;
        let holeAtClosed = -1;
        let prevHole = -1;
        const tl = engine.blink(() => {
          closedAt = performance.now() - t0;
          holeAtClosed = engine.hole().height;
          const before = frames.filter((f) => f.t < closedAt && f.h >= HOLE_SHUT_PX);
          prevHole = before.length ? before[before.length - 1].h : -1;
        });
        const declared = tl.duration();
        void tl.then(() => {
          off();
          resolve({
            declaredS: declared,
            wallMs: r2(performance.now() - t0),
            closedAtMs: r2(closedAt),
            holeAtClosedPx: r2(holeAtClosed),
            lastOpenFramePx: r2(prevHole),
            frames: frames.length,
            reduced: engine.reduced,
            endHolePx: r2(engine.hole().height),
          });
        });
      }),
      /** §3.5: scrub a feed cut forward and back in 0.0025 steps; record every onClosed. */
      cutTest: (to: WindowState = 'textL', from: WindowState = 'textR') => {
        const fires: { p: number; holePx: number; prevHolePx: number; dir: number }[] = [];
        let p = 0;
        let prev = engine.hole().height;
        const tl = engine.cut(to, (dir) => fires.push({ p: r2(p), holePx: r2(engine.hole().height), prevHolePx: r2(prev), dir: dir ?? 0 }), from);
        const step = (x: number) => { p = x; tl.progress(x); prev = engine.hole().height; };
        for (let i = 1; i <= 400; i += 1) step(i / 400);
        for (let i = 399; i >= 0; i -= 1) step(i / 400);
        // A one-frame jump across the shut band must still swap the key, once.
        const jump: number[] = [];
        const tl2 = engine.cut(to, (dir) => jump.push(dir ?? 0), from);
        tl2.progress(0.3);
        tl2.progress(0.7);
        // Enter the shut band and back out on the SAME side (the verifier's stale-key case): a
        // consumer that keys from the last `dir` must end on the side the window shows.
        const backout = (path: number[]) => {
          const seen: number[] = [];
          let side: 1 | -1 = path[0] >= 0.5 ? 1 : -1;
          const t = engine.cut(to, (dir) => { seen.push(dir ?? 0); side = dir ?? side; }, from);
          let wrongFrames = 0;
          let frames = 0;
          for (let k = 1; k < path.length; k += 1) {
            const a = path[k - 1];
            const b2 = path[k];
            const n = Math.max(1, Math.round(Math.abs(b2 - a) / 0.0025));
            for (let i = 1; i <= n; i += 1) {
              const x = a + ((b2 - a) * i) / n;
              t.progress(x);
              const h = engine.hole().height;
              const showing: 1 | -1 = engine.state === to ? 1 : -1;
              if (h >= HOLE_SHUT_PX) { frames += 1; if (showing !== side) wrongFrames += 1; }
            }
          }
          t.kill();
          return { path, fires: seen, endSide: side, openFrames: frames, wrongKeyFrames: wrongFrames };
        };
        const res = {
          durationV: tl.duration(),
          fires,
          jumpFires: jump,
          minHolePx: r2(Math.min(...fires.map((f) => f.holePx))),
          backout: [backout([0, 0.5, 0.3]), backout([1, 0.5, 0.8]), backout([0, 0.5, 0.3, 0.5, 1])],
        };
        tl.kill();
        tl2.kill();
        engine.set(q.state);
        return res;
      },
      /** A positive control: a tween that never shuts must never fire. */
      noShutControl: () => {
        let fired = 0;
        const tl = engine.cut('nav', () => { fired += 1; }, 'hero');
        // Scrub only the first 30 % (the hole is still open) and back.
        for (let i = 0; i <= 120; i += 1) tl.progress(i / 400);
        for (let i = 120; i >= 0; i -= 1) tl.progress(i / 400);
        tl.kill();
        engine.set(q.state);
        return { fired, minHolePx: r2(engine.hole().height) };
      },
    };
    return () => { delete w.__rcptDomA; };
  }, [engine, q.state]);

  const showHero = q.section === 'loader' || q.state === 'hero' || q.state === 'mobileHero' || q.ladder;
  const initial: WindowState = q.section === 'loader' ? 'closed' : q.state;

  if (q.section === 'data') return <DataMatrix />;

  return (
    <div data-doma="" style={{ minHeight: '100vh' }}>
      <World />
      {q.section === 'loader' ? (
        <Loader
          key={replay}
          registry={registry}
          copy={LOADER}
          hold={q.hold}
          gate={gate}
          paper={engine}
          onCue={onCue}
        />
      ) : null}
      <PaperWindow key={`pw-${replay}`} initial={initial} onReady={setEngine} />
      <HudTape side="L" copy={HUD} />
      <HudTape side="R" copy={HUD} />
      {showHero ? <Hero key={`hero-${replay}`} copy={HERO} play={heroPlay} /> : null}
      <NavCard
        copy={NAV_COPY}
        chapters={CHAPTERS}
        onJump={onJump}
        onOpenApp={() => engine?.blink(() => {})}
        entered={navIn}
        defaultIndexOpen={q.section === 'index'}
      />
      <div ref={runway} aria-hidden="true" />
      {q.panel ? (
        <div style={{ position: 'fixed', left: 8, bottom: 8, zIndex: 60, display: 'flex', gap: 6, padding: 6, background: 'rgba(236,234,228,.92)', border: '1px solid #16112B' }}>
          <button type="button" onClick={() => engine?.blink(() => {})}>blink</button>
          <button type="button" onClick={() => engine?.tweenTo(engine.state === 'hero' ? 'nav' : 'hero', { dur: 0.8 })}>hero⇄nav</button>
          <button type="button" onClick={() => { setHeroPlay(q.section !== 'loader'); setNavIn(q.section !== 'loader'); setReplay((n) => n + 1); }}>replay</button>
        </div>
      ) : null}
    </div>
  );
}

/** `?section=data`: every feed phase, plus LOCKED, as hung tapes on paper. */
function DataMatrix() {
  const rows: { name: string; feed: IntroFeed; locked?: boolean }[] = [
    { name: 'loading — before the first poll (SSR)', feed: INITIAL_FEED },
    { name: 'live', feed: forcedFeed('live')! },
    { name: 'cache — the last live mark, STALE', feed: forcedFeed('cache')! },
    { name: 'cache — no live mark yet: a dash', feed: forcedFeed('cache0')! },
    { name: 'fallback — no live read / two misses: a dash', feed: forcedFeed('fallback')! },
    { name: 'error — never reached /api/intro', feed: forcedFeed('error')! },
    { name: 'shot — pinned INTRO_SHOT', feed: forcedFeed('shot')! },
    { name: 'locked — T 24.6 → 37.2', feed: forcedFeed('live')!, locked: true },
    { name: 'locked — no live mark (?shot at T 25)', feed: forcedFeed('shot')!, locked: true },
  ];
  return (
    <div style={{ minHeight: '100vh', padding: '40px 48px', background: 'var(--r-paper)', backgroundImage: 'radial-gradient(circle, var(--r-dot) 0.9px, transparent 1.1px)', backgroundSize: '12px 12px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 340px) auto auto', gap: '22px 40px', alignItems: 'center' }}>
        {rows.map((r) => (
          <div key={r.name} style={{ display: 'contents' }}>
            <div style={{ font: '500 12px/1.4 var(--r-ff-mono), monospace', color: 'var(--r-ink-2)', letterSpacing: '.04em' }}>{r.name}</div>
            <HudTape side="L" copy={HUD} feed={r.feed} inline crosshair={false} />
            <HudTape side="R" copy={HUD} feed={r.feed} inline locked={r.locked ?? false} />
          </div>
        ))}
      </div>
    </div>
  );
}
