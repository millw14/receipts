'use client';
/**
 * src/intro/IntroRoot.tsx — the intro's client root. Owner `road`.
 *
 * The visit's once-only decisions — `history.scrollRestoration = 'manual'` (§4.16 rule 1),
 * `--r-vh`, the entry (a known `location.hash`, else `sessionStorage[RETURN_KEY]`, read once
 * and deleted), the gate (WebGL, or the stills of §9.2 under reduced motion / the low-end gate),
 * the load registry — are opened once on the client by `fx/introBoot.ts` and read here through
 * `useSyncExternalStore`, so the server render and the hydrating render both see `null`. One
 * React Profiler wraps the whole intro; its commits feed `__rcpt.commits()`.
 *
 * ONE VISIT, ONE TREE. Next keeps `/` alive in an `Activity` while `/app` is shown, so a client
 * navigation back (Back, or the app's logo) reveals the old tree with its old state. The visit
 * store is closed when the tree is hidden; on reveal the store hands out a new visit and the
 * tree is keyed on it, so the return is a fresh intro that re-enters through `RETURN_KEY`.
 */
import { Profiler, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createBus } from '@/stage/bus';
import { startLoop, stopLoop } from '@/stage/loop';
import { createLadder } from '@/stage/timeline/ladder';
import { BUS_PRIORITY, type ChapterId, type KeyId, type WindowState } from '@/stage/types';
import { configureDirector, disposeDirector, getDirector } from '@/intro/director';
import { Handoff, delegateHandoff } from '@/intro/Handoff';
import { HudTape } from '@/intro/HudTape';
import { IntroFooter } from '@/intro/IntroFooter';
import { MANIFESTO_REDUCED_P, ManifestoTape } from '@/intro/ManifestoTape';
import { NavCard, type NavJump } from '@/intro/NavCard';
// @ts-expect-error -- TS5097: explicit `.tsx` (see IntroExperience.tsx).
import { PaperWindow } from '@/intro/PaperWindow.tsx';
import type { PaperWindowEngine } from '@/intro/paperWindow';
import { Plies } from '@/intro/Plies';
import { StillsFallback } from '@/intro/StillsFallback';
import { useIntroFeed } from '@/intro/useIntroData';
import { IntroExperience } from '@/intro/IntroExperience';
import { FOOTER_COPY, HUD, MANIFESTO_LINES, NAV_CHAPTERS, NAV_COPY, PLIES_COPY, exampleValues } from '@/intro/fx/introCopy';
import { noteIntroCommit } from '@/intro/fx/commitSink';
import { holdIntroBoot, readIntroBoot, readIntroBootServer, renewIntroBoot, subscribeIntroBoot, type IntroBoot } from '@/intro/fx/introBoot';
import { SHORT_LANDSCAPE_MQ, useTouchDevice } from '@/intro/gate';
import { readFlags } from '@/stage/quality';
import { HERO } from '@/intro/copy';
import type { Entry } from '@/intro/fx/scroll';
import { DOC_CSS, SkipLink, StillLayer } from '@/intro/fx/IntroDoc';
import { FLOW_ANCHORS, keepVPx, reducedPx } from '@/intro/fx/scroll';
import { startStillsAutoplay, useAutoplayVisit } from '@/intro/autoplay';

/** The mobile artboard (§9.1, §9.6): below 1240 CSS px. */
const NARROW_MQ = '(max-width: 1239.98px)';
const narrowNow = () => typeof window !== 'undefined' && window.matchMedia(NARROW_MQ).matches;
/**
 * The reduced ladder names DESKTOP window states. Below 1240 px the paper is the mobile artboard's
 * (§9.1): `mobileHero` for the hero and `mobile` (64 px top, 1-cell sides) for every other chapter,
 * so the HUD tapes hang under the 48 px nav as on the WebGL phone path, not half under it (a
 * desktop `textR` hole put them at 32.8 px on a 390 px phone, measured on 11 of 12 frames).
 */
const stateFor = (s: WindowState): WindowState => (narrowNow() ? (s === 'hero' ? 'mobileHero' : 'mobile') : s);

export interface IntroRootProps {
  /** The existing `ProofExplorer`, rendered by the server page with its theorem sources. */
  proofExplorer?: ReactNode;
}

export function IntroRoot({ proofExplorer }: IntroRootProps) {
  const boot = useSyncExternalStore(subscribeIntroBoot, readIntroBoot, readIntroBootServer);
  useEffect(() => holdIntroBoot(), []);
  // `?autoplay=1` (§4.16, ERRATA 2026-12-05 15:40 "Autoplay data"): the live feed as on `/`, the
  // pinned values standing in per field only while /api/intro is unreachable; the visit's entry armed.
  useAutoplayVisit(boot?.start.entry.kind);
  // The first visit keeps the key the server rendered under, so hydration reuses its DOM.
  const visit = boot && boot.id > 1 ? `v${boot.id}` : 'v1';
  useTurnGate(boot);

  if (boot?.gate.path === 'stills') {
    return <IntroStills key={visit} boot={boot} proofExplorer={proofExplorer} />;
  }
  return (
    <Profiler key={visit} id="intro" onRender={noteIntroCommit}>
      <IntroExperience start={boot?.start ?? null} proofExplorer={proofExplorer} />
    </Profiler>
  );
}

/**
 * THE TURN (ERRATA 2026-12-05 10:40, "Short landscape viewports"). A phone turned across the
 * short-landscape gate changes path — WebGL ⇄ stills — so the visit is renewed: the old tree
 * unmounts whole (the stage releases its context), the next visit reads its gate afresh from the
 * new viewport and enters like a return at the reader's chapter. A stills path taken for another
 * reason (reduced motion, the low-end gate) is not the turn's to change and stays.
 */
function useTurnGate(boot: IntroBoot | null): void {
  useEffect(() => {
    if (!boot || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(SHORT_LANDSCAPE_MQ);
    const turned = boot.gate.reason === 'short-landscape';
    // The ply the reader is in, read a frame after each scroll. The turn's own resize reflows the
    // page and scrolls it (clamped to the new layout) a frame or more before the media query
    // reports, so a read on a frame whose viewport differs from the last one is skipped: the
    // anchor the turn reads is the one from the reader's last frame at the old size.
    let anchor: string | null = null;
    let size = '';
    let raf = 0;
    const track = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const now = `${window.innerWidth}x${window.innerHeight}`;
        if (size && now !== size) { size = now; return; }
        size = now;
        anchor = flowAnchorNow();
      });
    };
    const onChange = () => {
      const short = mq.matches;
      if (short === turned) return;
      if (short && boot.gate.path === 'stills') return;
      renewIntroBoot(turnEntry(short ? 'stills' : 'webgl', anchor));
    };
    // The artboard crossing (WK18-04). The WebGL path builds its ladder, its world and its cards
    // or bands for ONE artboard at boot (quality.ts detectMode: < 1240 px is mobile), so an iPad
    // turned between 1024 and 1366 px, or a desktop window dragged across 1240 px, was left with
    // a desktop ladder under the mobile bands, or the reverse. It renews the visit as the turn
    // does, once the size has held for 300 ms (a drag across the line and back renews nothing).
    // `?mobile=1` pins the artboard; a crossing into short landscape is the turn's, above.
    const narrow = window.matchMedia(NARROW_MQ);
    const pinned = readFlags(boot.start.search).mobile;
    let settle = 0;
    const onCross = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        if (artboardStale(boot, narrow.matches, mq.matches, pinned)) renewIntroBoot(turnEntry('webgl', anchor));
      }, CROSS_SETTLE_MS);
    };
    // A turn between the visit's open and this effect is caught here, not lost.
    onChange();
    mq.addEventListener('change', onChange);
    narrow.addEventListener('change', onCross);
    window.addEventListener('scroll', track, { passive: true });
    return () => {
      mq.removeEventListener('change', onChange);
      narrow.removeEventListener('change', onCross);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', track);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [boot]);
}

/** How long a size across 1240 px must hold before the visit is renewed on the other artboard. */
export const CROSS_SETTLE_MS = 300;

/**
 * Whether the visit was built for the other artboard (WK18-04). Only the WebGL path has one (the
 * stills are one layout at every width); `?mobile=1` pins it; a short landscape viewport is the
 * turn's (useTurnGate's first listener renews it onto the stills). Pure.
 */
export function artboardStale(
  boot: Pick<IntroBoot, 'gate' | 'start'>, narrow: boolean, short: boolean, pinned: boolean,
): boolean {
  if (boot.gate.path !== 'webgl' || pinned || short) return false;
  const built = boot.start.mode;
  if (built !== 'desktop' && built !== 'mobile') return false;
  return narrow !== (built === 'mobile');
}

/** The plies a turn can come back to: FLOW_ANCHORS's own hashes (#open-app is the nav's door, not a place in the flow). */
const PLY_ANCHORS = ['#leaderboard', '#faq'] as const;

/**
 * Past the ladder, the ply anchor the reader is reading: the last one whose top is above the
 * viewport's middle. Null on the ladder, or above the first of them.
 */
function flowAnchorNow(): string | null {
  const s = getDirector().state;
  if (!(s.chapter === '7b' && s.p >= 1)) return null;
  let at: string | null = null;
  let best = -Infinity;
  for (const hash of PLY_ANCHORS) {
    const sel = FLOW_ANCHORS[hash];
    const el = sel ? document.querySelector(sel) : null;
    if (!el) continue;
    const top = el.getBoundingClientRect().top;
    if (top <= window.innerHeight / 2 && top > best) { best = top; at = hash; }
  }
  return at;
}

/**
 * Where the reader is, for the path they are turning into. The Director runs on either path; its
 * chapter ids are the full ladder's (the reduced ladder's eight are a subsequence). The stills read
 * a DESKTOP V and land on that chapter's reduced hold (`reducedVOf`); WebGL reads its own ladder's
 * V, the artboard the new viewport is on. Past the ladder (the plies, the footer) the reader comes
 * back at the flow anchor they were reading (`anchor`, a hash entry both paths resolve against
 * their own layout), else at the flow's top. At the hero it is V 0: a return, so the short
 * loader, never the full one again.
 */
function turnEntry(to: 'stills' | 'webgl', anchor: string | null): Entry {
  const s = getDirector().state;
  const ladder = createLadder(to === 'stills' || !narrowNow() ? 'desktop' : 'mobile');
  const ch = s.chapter;
  if (!ch || ch === 'H') return { kind: 'return', v: 0 };
  const last = s.chapter === '7b' && s.p >= 1;
  if (last && anchor) return { kind: 'hash', hash: anchor };
  const v = last ? ladder.totalV : ladder.vOf(ch, Math.min(Math.max(s.p, 0.02), 0.98));
  return { kind: 'return', v: Math.round(v * 1000) / 1000 };
}

/**
 * §9.2's stills path: no WebGL, no Lenis, a plain native scroll over the reduced ladder (4.6 V).
 * One still per chapter under the paper window; the story's copy (`StillLayer`) in that window's
 * panel; the nav, the HUD, the manifesto, the plies and the footer are the WebGL path's own
 * components. Every chapter change is ONE cut — the still's 0.15 s blink — and the window state
 * and the visible card change at its dark instant, imperatively: 0 React commits per chapter.
 */
function IntroStills({ boot, proofExplorer }: { boot: IntroBoot; proofExplorer?: ReactNode }) {
  const start = boot.start;
  const mode = boot.gate.mode ?? 'reduced';
  // ERRATA 2026-12-05 10:40, amended 2026-12-06 01:55: sent here because the phone is held
  // sideways, the hero says so; a short desktop window (a mouse, no phone to turn) is sent here by
  // the same test and gets the same stills without the hint.
  const touch = useTouchDevice();
  const turn = boot.gate.reason === 'short-landscape' && touch ? HERO.turn : undefined;
  const feed = useIntroFeed();
  const reduced = useMemo(() => createLadder('reduced'), []);
  const desktop = useMemo(() => createLadder('desktop'), []);
  const keys = useMemo(() => reduced.chapters.map((c) => (c.to ?? c.from ?? 'K0') as KeyId), [reduced]);
  const winOf = useMemo(() => new Map<ChapterId, WindowState>(reduced.chapters.map((c) => [c.id, c.window[0]?.to ?? 'nav'])), [reduced]);
  const root = useRef<HTMLDivElement | null>(null);
  const [engine, setEngine] = useState<PaperWindowEngine | null>(null);
  const engineRef = useRef<PaperWindowEngine | null>(null);
  useEffect(() => { engineRef.current = engine; }, [engine]);
  const [handoffFrom, setHandoffFrom] = useState<HTMLElement | null>(null);

  // The beat values the cards print: the EXAMPLE call's own numbers (ERRATA 04:30), its slot
  // included (ERRATA 2026-12-06 01:55: only the HUD reads the live slot).
  const values = useMemo(() => exampleValues(0), []);
  const featuredId = feed.data.featuredId ?? null;

  // ---- the Director on the reduced ladder, fed by the native scroll ----------------------------
  useEffect(() => {
    const bus = createBus();
    configureDirector({ bus, window: null, project: () => null });
    const off = bus.on('raf', () => {
      bus.emit('progress', reduced.at(window.scrollY / Math.max(start.rvh.px(), 1)));
    }, BUS_PRIORITY.ladder);
    startLoop(bus);
    // ERRATA 2026-12-04 14:55: below 1240 px the 7b panel yields while the manifesto tape is on
    // screen — a phone cannot hold both (390 × 844: the tape's last rows ran 155 px into it).
    // While it yields, the hole opens to the foot (the band inset 0) so the tape hangs over the
    // spike's still, as on the WebGL phone path where the band has fed away; otherwise the mobile
    // hole keeps its default 40 % foot over the card. ERRATA 19:45: the yield follows the REDUCED
    // tape's own span (print0 → hang1 + 0.02), not the animated tape's screen span, so the panel
    // is back the moment the tape is gone and no frame shows only the still and the slot bar.
    const narrow = window.matchMedia(NARROW_MQ);
    let yielding = false;
    const offYield = getDirector().onFrame((s) => {
      const want = narrow.matches && s.chapter === '7b' && s.p >= MANIFESTO_REDUCED_P[0] && s.p <= MANIFESTO_REDUCED_P[1];
      if (want === yielding) return;
      const el = root.current?.querySelector<HTMLElement>('.r-rd-layer[data-ch="7b"]');
      if (!el) return;
      yielding = want;
      if (want) el.dataset.yield = ''; else delete el.dataset.yield;
      engineRef.current?.setBandHeight(want ? 0 : null);
    });
    // ERRATA 04:40 (a): a height change of ≥ 120 px rewrites `--r-vh`; keep the reader's V.
    const offRvh = start.rvh.onChange((next, prev) => {
      window.scrollTo({ top: keepVPx(window.scrollY, prev, next, reduced.totalV), behavior: 'instant' });
    });
    return () => { off(); offYield(); offRvh(); stopLoop(); disposeDirector(); };
  }, [reduced, start]);

  // ---- the cut: window state and card, at the still's dark instant -----------------------------
  const onSwap = useCallback((ch: ChapterId) => {
    const s = winOf.get(ch);
    if (s) engine?.set(stateFor(s));
    root.current?.querySelectorAll<HTMLElement>('.r-rd-layer').forEach((el) => {
      if (el.dataset.ch === ch) el.dataset.live = ''; else delete el.dataset.live;
    });
  }, [engine, winOf]);
  // The first paint (PaperWindow starts on `hero`) and a window resized across 1240 px take the
  // current chapter's state on the right artboard.
  useEffect(() => {
    if (!engine) return undefined;
    const mq = window.matchMedia(NARROW_MQ);
    const apply = () => {
      const s = winOf.get(getDirector().state.chapter) ?? 'hero';
      engine.set(stateFor(s));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [engine, winOf]);

  // ---- jumps: instant, the still's blink is the cut (§9.2) --------------------------------------
  const go = useCallback((to: Parameters<typeof reducedPx>[0]) => {
    const px = reducedPx(to, desktop, reduced, start.rvh.px());
    if (px !== null) window.scrollTo({ top: Math.max(0, px), behavior: 'instant' });
  }, [desktop, reduced, start]);
  const onJump = useCallback((to: NavJump) => go(to.kind === 'v' ? { kind: 'v', v: to.v } : { kind: 'hash', hash: to.hash }), [go]);
  // A keyboard focus inside a hidden chapter's card: bring that chapter on screen.
  const onFocusChapter = useCallback((ch: ChapterId) => {
    const c = reduced.chapters.find((x) => x.id === ch);
    if (c) window.scrollTo({ top: Math.round((ch === 'H' ? 0 : c.v0 + 0.02) * start.rvh.px()), behavior: 'instant' });
  }, [reduced, start]);

  // ---- the entry: a hash or a return lands on its chapter, not at the top (§4.16 rule 2) --------
  useEffect(() => {
    if (start.entry.kind === 'cold') return undefined;
    const raf = window.requestAnimationFrame(() => go(start.entry));
    return () => window.cancelAnimationFrame(raf);
  }, [start, go]);

  // ---- `?autoplay=1` on the stills path: one jump per stop, the still's blink is the cut --------
  useEffect(() => startStillsAutoplay({ reduced, desktop, rvh: start.rvh }), [reduced, desktop, start]);

  // ---- the hand-off: an instant push, both flags written (§4.15 reduced) ------------------------
  useEffect(() => delegateHandoff((el) => setHandoffFrom((cur) => cur ?? el)), []);
  const openApp = useCallback(() => {
    setHandoffFrom((cur) => cur ?? document.querySelector<HTMLElement>('#open-app a, #open-app button') ?? document.body);
  }, []);
  const readV = useCallback(() => {
    const ch = getDirector().state.chapter;
    return ch && ch !== 'H' ? desktop.vOf(ch) : 0;
  }, [desktop]);

  return (
    <div ref={root} className="r-intro" data-r-intro="" data-r-stills-path="">
      <SkipLink />
      <style href="rcpt-intro-doc" precedence="rcpt-intro">{DOC_CSS}</style>
      <StillsFallback mode={mode} keys={keys} onSwap={onSwap} />
      <PaperWindow initial="hero" onReady={setEngine} />
      <HudTape side="L" copy={HUD} />
      <HudTape side="R" copy={HUD} />
      <NavCard copy={NAV_COPY} chapters={NAV_CHAPTERS} entered onJump={onJump} onOpenApp={openApp} />

      {/* The page's one <main>, as on the WebGL path (IntroExperience): the hero and the story's
          cards in reading order; the nav card, the HUD tapes, the plies and the footer stay
          top-level landmarks beside it. */}
      <main className="r-intro-main">
        <ManifestoTape lines={MANIFESTO_LINES} />

        {/* The reduced ladder as a document: each chapter's card in its own spacer, in story order. */}
        <div className="r-rd-ladder" data-r-ladder="">
          {reduced.chapters.map((c) => (
            <div key={c.id} className="r-ch" data-ch={c.id} style={{ height: `calc(${+(c.v1 - c.v0).toFixed(4)} * var(--r-vh, 100vh))` }}>
              <StillLayer chapter={c.id} values={values} featuredId={featuredId} live="H" onFocusChapter={onFocusChapter} turn={turn} />
            </div>
          ))}
          <div className="r-ch" data-ch="tail" style={{ height: 'var(--r-vh, 100vh)' }} />
        </div>
      </main>

      <div className="r-intro-flow" data-r-flow="" style={{ position: 'relative', zIndex: 16, background: 'var(--r-paper-lo)' }}>
        <Plies leaderboard={feed.data.top5 ?? []} copy={PLIES_COPY} proofExplorer={proofExplorer} />
        <IntroFooter copy={FOOTER_COPY} onOpenApp={openApp} href="/app" />
      </div>

      <Handoff from={handoffFrom} engine={null} reduced readV={readV} onTeardown={noop} />
    </div>
  );
}

const noop = () => {};
