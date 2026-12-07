'use client';
/**
 * src/intro/IntroExperience.tsx — the intro, composed. Owner `road`.
 *
 * Composes the DOM owners' components exactly as their harnesses do (domA: window, loader, nav,
 * HUD, hero; domB: the five beat cards and the aerial caption; domC: the proof card, the
 * manifesto, the plies and the footer) over the WebGL stage, and drives them from ONE path:
 * scroll → Lenis → the root ScrollTrigger → `ladder.at(V)` → `world.setTime(T)` + the Director.
 *
 * Sequencing (§4.1, §4.16):
 *   cold     the full loader; its exit opens the window, dollies the camera in, and at T0 + 2.4
 *            unlocks Lenis and hands the window to the ladder.
 *   re-entry (`location.hash` or `sessionStorage[RETURN_KEY]`) the 0.6 s short loader, then a
 *            shutter blink straight to the target. No mid-ladder scrub.
 *   ?shot=1  no loader on a cold entry (rule 7); the short loader still runs for a re-entry.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { LEDGER_LEAN_PATH } from '@/design/tokens';
import { EXAMPLE_SOURCE, isExampleData } from '@/stage/kit/example';
import { createLadder } from '@/stage/timeline/ladder';
import type { ChapterId, IntroData, LeaderRow, Mode, WindowState } from '@/stage/types';
import { BUS_PRIORITY, INTRO_SHOT } from '@/stage/types';
import { COMPOSER, SPIKE, fill, plainText, type BeatCopy } from '@/intro/copy';
import { COPIED_MARK, MobileAerialBand, MobileBand, MobileComposer, MobileTicket, readMobileBandInset, readOpenBandHeight, type BeatCardProps } from '@/intro/MobileBand';
import { disposeDirector, getDirector } from '@/intro/director';
import { AerialCaption } from '@/intro/AerialCaption';
import { BeatCard } from '@/intro/BeatCard';
import { ComposerCard, COMPOSER_TIMING } from '@/intro/ComposerCard';
import { CopyTicket } from '@/intro/CopyTicket';
import { CutSlit } from '@/intro/CutSlit';
import { Hero } from '@/intro/Hero';
import { HudTape } from '@/intro/HudTape';
import { IntroFooter } from '@/intro/IntroFooter';
import { Loader, type LoaderCue } from '@/intro/Loader';
import { ManifestoTape } from '@/intro/ManifestoTape';
import {
  AERIAL_WINDOW, B1_WINDOW, B2_ARRIVE_V, B2_WINDOW, B3_ARRIVE_V, B3_WINDOW, B4_RESULT_DESKTOP, B4_RESULT_MOBILE_V, B4_WINDOW, B5_WINDOW,
  spikeBandOpen, spikeBandYield,
} from '@/intro/bandSchedule';
import { NavCard, type NavJump } from '@/intro/NavCard';
// BUILD-PLAN names both `PaperWindow.tsx` (the component) and `paperWindow.ts` (its engine). On a
// case-insensitive disk tsc resolves the extensionless name to the engine, so the component is
// imported with its extension, as domA does. REQUESTS: allowImportingTsExtensions.
// @ts-expect-error -- TS5097: explicit `.tsx`, see above.
import { PaperWindow } from '@/intro/PaperWindow.tsx';
import type { PaperWindowEngine } from '@/intro/paperWindow';
import { Plies } from '@/intro/Plies';
import { ScorerSlip } from '@/intro/ScorerSlip';
import { SpikeCard } from '@/intro/SpikeCard';
import { INITIAL_FEED, getIntroFeed, startIntroFeed, subscribeIntro } from '@/intro/useIntroData';
import { HO_BAND_FEED, Handoff, delegateHandoff } from '@/intro/Handoff';
import { useLadder, type LadderControls, type LadderWiring } from '@/intro/useLadder';
import {
  BEATS, EXAMPLE_TAG, FEEDING, FOOTER_COPY, HERO, HUD, LOADER, MANIFESTO_LINES, NAV_CHAPTERS, NAV_COPY, PLIES_COPY, SPIKE_COPY,
  beatProps, composerExampleLine, exampleData, exampleStory, exampleValues, noteOf, scorerExampleCaption,
} from '@/intro/fx/introCopy';
import { CH_VAR, RVH_VAR, anchorPx, entryPx, loaderHoldsDoc } from '@/intro/fx/scroll';
import { setCommitSink } from '@/intro/fx/commitSink';
import { firstPoll, type IntroEntry } from '@/intro/fx/introBoot';
import { DOC_CSS, DocSection, SkipLink, landOnOpenApp } from '@/intro/fx/IntroDoc';
import type { Booted } from '@/intro/fx/stageBoot';

type StageMod = typeof import('@/intro/fx/stageBoot');

export type { IntroEntry };

export interface IntroExperienceProps {
  /** Null during SSR and the first client render; set by IntroRoot's first effect. */
  start: IntroEntry | null;
  /** The existing `ProofExplorer`, rendered server-side with its theorem sources. */
  proofExplorer?: ReactNode;
}

const featuredOf = () => getIntroFeed().data.featuredId ?? null;
const featuredServer = () => INITIAL_FEED.data.featuredId ?? null;
const top5KeyOf = () => JSON.stringify(getIntroFeed().data.top5 ?? []);
const top5Server = () => JSON.stringify(INITIAL_FEED.data.top5 ?? []);

/** The bands' tooth (MobileBand's Serration path) as a mask tile: 8 × 5, the tip at y 0.5. */
const FLOW_TEETH = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M0 4.5L4 .5L8 4.5V5H0Z'/%3E%3C/svg%3E")`;

const ROOT_CSS = `
html.lenis, html.lenis body { height: auto; }
html.lenis.lenis-smooth { scroll-behavior: auto !important; }
/* ERRATA 2026-12-04 04:40 (b): while the loader is up Lenis is stopped, which swallows the wheel
   and touch but not the keyboard (Space, PageDown, the arrows scroll the document natively, under
   the loader). clip, not hidden: it makes no scroll container, so position: fixed and sticky
   are untouched, and script can still scroll (the entry jump, the shutter blink). */
html.lenis.lenis-stopped { overflow: clip; }
.r-intro-stage { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.r-intro-stage > canvas { pointer-events: auto; }
.r-intro-ladder { position: relative; pointer-events: none; }
.r-intro-ladder > .r-ch { height: calc(var(${CH_VAR}) * var(${RVH_VAR}, 100vh)); }
/* The flow is the page under the receipt (ERRATA 19:19): an opaque --r-paper-lo sheet from the
   first ply's top edge to the end, so the frozen stage never shows between plies as they feed. */
.r-intro-flow { position: relative; z-index: 16; background: var(--r-paper-lo); }
/* On a phone the flow's leading edge rises over the spike's band, which holds under it (ERRATA
   2026-12-05 09:15); flat, it read as an empty grey box eating the band's CTA. It carries the bands'
   own edge (§9.1: serrated, 8 px period, 4 px depth, a 1 px --r-hair riding the teeth), so it reads
   as the next sheet feeding up over the paper. The teeth stand above the box (no layout moves): the
   hair layer 1 px higher, the paper over it, both under the flow's content. */
@media (max-width: 1239.98px) {
  .r-intro-flow::before, .r-intro-flow::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: 5px;
    z-index: -1;
    pointer-events: none;
    -webkit-mask: ${FLOW_TEETH} 50% 0 / 8px 5px repeat-x;
    mask: ${FLOW_TEETH} 50% 0 / 8px 5px repeat-x;
  }
  .r-intro-flow::before { bottom: 100%; background: var(--r-hair); }
  .r-intro-flow::after { bottom: calc(100% - 1px); background: var(--r-paper-lo); }
}
/* §3.5: through a feed cut the HUD tapes ride the top edge down to the slot line and stay there,
   on the shut paper, instead of fading with the hole. */
html[data-r-cut] .r-intro .r-hud { opacity: 1; }
/* The nav card's gutter (art pass 2026-12-04 22:20): every full-viewport DOM layer that prints on
   the paper is cut at the card's bottom + 4 px (--r-gutter-y, intro.css), so a card feeding or
   tearing past the top slides under the nav card and never prints in the paper above or beside
   it. Fixed descendants (the scorer's caption) are clipped with their layer. */
.r-intro :is(.r-bc, .r-spike, .r-mf, .r-hero-over, .r-rd-layer) { clip-path: inset(var(--r-gutter-y) 0 0 0); }
/* §4.15: the hand-off's close swallows the paper's cards into the slot with the window: each
   full-viewport card layer is clipped to the window's four edges as they converge (and never
   above the gutter line). */
html[data-r-ho] .r-intro :is(.r-bc, .r-spike, .r-mf) { clip-path: inset(max(var(--r-win-t), var(--r-gutter-y)) var(--r-win-r) var(--r-win-b) var(--r-win-l)); }
/* The hero's three roots and the aerial caption go with it (they hide themselves outside their
   chapters; this is the hand-off pressed while one is live). */
html[data-r-ho] .r-intro :is(.r-hero, .r-hero-over, .r-hero-strap, .r-ac-dock) { opacity: 0 !important; transition: opacity .3s linear; }
/* ERRATA 2026-12-04 14:55, the mobile bands (DESIGN §9.1). One layer above the HUD tapes and the
   cards (14, 11) and under the flow (16), so the plies feed in OVER a band that is still leaving
   and never under it; the nav card (20) and its fed-down menu stay above. A band is the mobile
   artboard's only: the desktop never mounts one, and a window widened past 1240 hides it. */
.r-intro .mb { z-index: calc(var(--r-z-hud, 14) + 1); }
@media (min-width: 1240px) { .r-intro .mb { display: none; } }
/* §4.15 on a phone: the band feeds down with the window as it closes, on the same 0.45 s toss. */
html[data-r-ho] .r-intro .mb { transform: translate3d(0, calc(100% + 2px), 0) !important; transition: ${HO_BAND_FEED} !important; }
`;

/**
 * One band's props: the desktop card's own (`beatProps`), with the Auditor's note as the plain
 * text `Hand` prints (copy.ts marks emphasis with `*`). ERRATA 2026-12-04 14:55. The band has no
 * SOURCE row: its EXAMPLE caption carries the state, so a captioned band reads the note's example
 * wording (`noteOf`, ERRATA 2026-12-05 09:15).
 */
function bandProps(
  b: BeatCopy, side: 'L' | 'R', chIn: ChapterId, chHold: ChapterId, v: ReturnType<typeof exampleValues>,
  featuredId: string | null, example?: string, children?: ReactNode,
): BeatCardProps {
  const p = beatProps(b, side, chIn, chHold, v, featuredId);
  const caption = p.example ?? example;
  const note = noteOf(b, caption !== undefined || v.src === EXAMPLE_SOURCE);
  return {
    ...p,
    marginalia: { text: plainText(note.text), anchor: note.anchor },
    example: caption,
    children,
  };
}

/** The proof card (§4.11) as the spike's band: the same copy SpikeCard prints on the desktop. */
const SPIKE_BAND: BeatCardProps = {
  n: 6,
  side: 'L',
  chapterIn: '7c',
  chapterHold: '7b',
  eyebrow: SPIKE.eyebrow,
  title: [SPIKE.title[0], SPIKE.title[1]],
  body: plainText(SPIKE.body),
  lines: [
    { label: SPIKE.lines[0].label, value: SPIKE.lines[0].value },
    { label: SPIKE.lines[1].label, value: SPIKE.lines[1].value },
  ],
  cta: { label: SPIKE.cta, href: LEDGER_LEAN_PATH },
  marginalia: { text: SPIKE.marginalia, anchor: 'spikeTop' },
};


export function IntroExperience({ start, proofExplorer }: IntroExperienceProps) {
  // The feed, narrowed to the two fields this tree prints. A poll that changes neither (the
  // slot, every 5 s) must not re-render the whole intro: React bails out on an equal snapshot.
  useEffect(() => startIntroFeed(), []);
  const featuredId = useSyncExternalStore(subscribeIntro, featuredOf, featuredServer);
  const top5Key = useSyncExternalStore(subscribeIntro, top5KeyOf, top5Server);
  const mode: Mode = start?.mode ?? 'desktop';
  const ladder = useMemo(() => createLadder(mode), [mode]);
  // The window H opens to on this artboard: `hero`, or `mobileHero` below 1240 px (PERF18-F1).
  const heroWin: WindowState = ladder.chapters[0]?.window[0]?.to ?? 'hero';
  const shot = start?.shot ?? false;
  const entry = start?.entry ?? null;
  const skipLoader = shot && entry?.kind === 'cold';
  const short = entry !== null && entry.kind !== 'cold';

  const [engine, setEngine] = useState<PaperWindowEngine | null>(null);
  const [booted, setBooted] = useState<Booted | null>(null);
  // A shot with no loader plays both at once; otherwise the loader's cues do.
  const [heroCue, setHeroPlay] = useState(false);
  const [navCue, setNavIn] = useState(false);
  const heroPlay = heroCue || skipLoader;
  const navIn = navCue || skipLoader;
  const [handoffFrom, setHandoffFrom] = useState<HTMLElement | null>(null);
  const [storySrc, setStorySrc] = useState<IntroData>(INITIAL_FEED.data);
  // The data the world was booted with (ERRATA 2026-12-04 18:15): the example call's, so the cards
  // name the EXAMPLE as their price's source while it runs (`exampleValues`, `lineValue`).
  const [stageData, setStageData] = useState<IntroData>(() => exampleData(INITIAL_FEED.data));
  // ERRATA 2026-12-04 04:40 (b), the keyboard half: the loader lets go of the document on the cue
  // that unlocks the scroll (`unlock`, or `done` for the short loader). See `docHeld` below.
  const [released, setReleased] = useState(false);
  // r19 (intro19): "Skip intro → Open the app" was pressed — either link, at any phase. Its target
  // is the nav card's button (§9.4), so the card comes in now, whatever the loader is doing, and
  // focus lands on the button on its first visible frame; the loader ends at once (Loader `end`:
  // it exits on the stage's first frame, fast). One Enter or click on the button is the hand-off.
  const [ended, setEnded] = useState(false);
  const landing = useRef<(() => void) | null>(null);
  const onSkip = useCallback(() => {
    setEnded(true);
    setNavIn(true);
    landing.current?.();
    landing.current = landOnOpenApp();
  }, []);
  useEffect(() => () => { landing.current?.(); landing.current = null; }, []);

  const stageHost = useRef<HTMLDivElement | null>(null);
  // Elements the ladder is wired over, held as state (callback refs) so the wiring is derived
  // in render without reading a ref there.
  const [ladderEl, setLadderEl] = useState<HTMLDivElement | null>(null);
  const [flowEl, setFlowEl] = useState<HTMLDivElement | null>(null);
  const controls = useRef<LadderControls | null>(null);
  const stageMod = useRef<StageMod | null>(null);
  const pending = useRef<Array<(c: LadderControls) => void>>([]);
  const tornDown = useRef(false);

  const registry = start?.registry ?? null;

  // ---- boot the stage ------------------------------------------------------------------------
  useEffect(() => {
    if (!start || !registry || !stageHost.current) return undefined;
    let cancelled = false;
    const host = stageHost.current;
    // The stage's chunk downloads while the first poll is in flight, not after it (PERF18-F5).
    // A failed import rejects on the await below, inside the try; the catch here only keeps an
    // early rejection from reporting as unhandled before that await is reached.
    const modP = import('@/intro/fx/stageBoot');
    modP.catch(() => undefined);
    void (async () => {
      try {
        const data = shot ? INTRO_SHOT : (await firstPoll(), getIntroFeed().data);
        if (cancelled) return;
        setStorySrc(data);
        const worldData = exampleData(data);
        setStageData(worldData);
        const mod = await modP;
        // A hand-off pressed before the stage booted (the nav card is in from a skip) has torn
        // the intro down already: build nothing that no teardown would reach.
        if (cancelled || tornDown.current) return;
        stageMod.current = mod;
        setCommitSink(mod.noteCommit);
        // ERRATA 2026-12-04 04:30: the story the world prints is the EXAMPLE call — its own entry,
        // its own day, its real candles (exampleCall.ts, ERRATA 2026-12-06 01:55) — so the tape's
        // TARGET / ENTRY / RESULT lines (ERRATA 01:11) are the numbers the cards quote. Only the
        // slot, the featured call, the top five and the ridge are today's.
        const b = await mod.bootStage({
          host, registry, story: exampleStory(), data: worldData, mode, shot,
          dolly: !skipLoader && !short, isCancelled: () => cancelled || tornDown.current,
        });
        if (tornDown.current) { mod.disposeStage(); return; }
        if (b && !cancelled) setBooted(b);
      } catch (e) {
        console.error('[intro] stage boot failed', e);
      } finally {
        start.stageGate.resolve();
      }
    })();
    return () => { cancelled = true; };
  }, [start, registry, shot, mode, skipLoader, short]);

  // ---- the ladder ------------------------------------------------------------------------------
  const wiring = useMemo<LadderWiring | null>(() => {
    if (!start || !booted || !engine || !ladderEl) return null;
    return {
      root: ladderEl, flow: flowEl, ladder, engine,
      stage: booted.stage, world: booted.world, rvh: start.rvh, shot, live: skipLoader,
    };
  }, [start, booted, engine, ladder, shot, skipLoader, ladderEl, flowEl]);

  const onControls = useCallback((c: LadderControls | null) => {
    controls.current = c;
    if (!c) return;
    const q = pending.current.splice(0);
    for (const fn of q) fn(c);
    // The plies measured their triggers before `--r-vh` and the ladder existed.
    ScrollTrigger.refresh();
  }, []);
  useLadder(wiring, onControls);

  const withControls = useCallback((fn: (c: LadderControls) => void) => {
    if (controls.current) fn(controls.current);
    else pending.current.push(fn);
  }, []);

  // ---- debug + leak globals -------------------------------------------------------------------
  useEffect(() => {
    if (!booted || !start) return undefined;
    const mod = stageMod.current;
    if (!mod) return undefined;
    mod.installDebug({
      ladder, director: getDirector(), rig: booted.world.rig, scrollV: () => controls.current?.V() ?? 0,
    }, start.search);
    // The parked-pointer idle accept (BUILD-PLAN §5 road): parallax off, so no pointer can ask
    // for a frame and only the loop's forced frames draw.
    if ((window as unknown as { __parkPointer?: unknown }).__parkPointer) booted.world.setParallax(false);
    return () => {
      mod.uninstallDebug();
      // The leak check must still be callable after the intro is gone (§4.15's teardown accept).
      if (mod) (window as unknown as { __rcptLeak?: () => unknown }).__rcptLeak = mod.readLeak;
    };
  }, [booted, start, ladder]);

  // ---- the mobile hole's bottom edge ------------------------------------------------------------
  // DESIGN §9.1's window table: the bottom inset is "the live MobileBand height, read from the
  // element each frame", transforms included, so the hole follows a band as it feeds up or down
  // (and opens to the viewport's foot where no band is up: the crane and the aerial). Read before
  // the Director publishes the frame, so the cards and the anchors see this frame's hole.
  useEffect(() => {
    if (!booted || !engine || mode !== 'mobile') return undefined;
    // ERRATA 2026-12-05 01:10: the focused IntroDoc CTA pill clears the band it would print over.
    // `--r-band-b` is the larger of the band's live edge and the open band's full height, so the
    // pill is above the paper before the paper feeds up to it (IntroDoc's DOC_CSS reads it). It is
    // written on its one reader's host, each section's `.r-doc-cta` (r17): on <html> every change
    // restyled the whole document, as the window's edges did (ERRATA 2026-12-06 17:26).
    let hosts: HTMLElement[] = [];
    const docCtas = (): HTMLElement[] => {
      if (!hosts.length || !hosts.every((h) => h.isConnected)) {
        hosts = Array.from(document.querySelectorAll<HTMLElement>('[data-r-ladder] .r-doc-cta'));
      }
      return hosts;
    };
    let bandB = -1;
    const off = booted.stage.bus.on('raf', () => {
      const inset = readMobileBandInset();
      engine.setBandHeight(inset);
      const b = Math.round(Math.max(inset, readOpenBandHeight()));
      if (b !== bandB) {
        bandB = b;
        for (const h of docCtas()) h.style.setProperty('--r-band-b', `${b}px`);
      }
    }, BUS_PRIORITY.ladder + 0.5);
    return () => {
      off();
      engine.setBandHeight(null);
      for (const h of hosts) h.style.removeProperty('--r-band-b');
    };
  }, [booted, engine, mode]);

  // ---- the spike's band never under the manifesto -----------------------------------------------
  // ERRATA 2026-12-04 14:55: at 7b the manifesto and the spike's copy never overlap. The band yields
  // at 7b p 0.10 and feeds down in 0.4 s, but the tape prints on the SCROLL: at 1 V/s its rows reach
  // the band's edge (512 px at 390 × 844 by V 14.80, 391 px at 360 × 640 by V 14.77, measured)
  // before a time-based feed is out of the way. So once the Director has seeked the tape this frame,
  // a band still on screen is pushed down to stay PUSH_GAP under the printed paper's bottom edge, as
  // the paper feeding out of the slot pushes the receipt below it, and the hole follows the band.
  useEffect(() => {
    if (!booted || !engine || mode !== 'mobile') return undefined;
    const PUSH_GAP = 8;
    let pushed = 0;
    const set = (band: HTMLElement, px: number) => {
      if (px === pushed) return;
      pushed = px;
      band.style.translate = px > 0 ? `0 ${px.toFixed(1)}px` : '';
      engine.setBandHeight(readMobileBandInset());
    };
    const off = booted.stage.bus.on('raf', () => {
      const band = document.querySelector<HTMLElement>('[data-r-mobile-band][data-beat="6"]');
      if (!band) return;
      const tape = document.querySelector<HTMLElement>('.r-mf-tape');
      const drop = document.querySelector<HTMLElement>('.r-mf-drop');
      // A torn tape keeps pushing only while the band is still feeding out (a fast scroll tears
      // before the 0.4 s yield ends: 2 V/s, measured): the falling paper carries the band off with
      // it. Once the band feeds back in (SPIKE_RETURN_P, ERRATA 2026-12-05 09:15) the fall has left
      // the frame and lets it go: its return is its one move in 7b, never a push.
      const torn = tape?.style.getPropertyValue('--torn').trim() === '1';
      if (!tape || !drop || getDirector().state.chapter !== '7b' || drop.style.visibility === 'hidden'
        || (torn && band.getAttribute('data-open') !== '0') || getComputedStyle(band).visibility === 'hidden') {
        set(band, 0);
        return;
      }
      const r = band.getBoundingClientRect();
      const paper = tape.getBoundingClientRect().bottom;
      const want = Math.min(Math.max(0, paper + PUSH_GAP - (r.top - pushed)), r.height + 2);
      set(band, Math.round(want * 10) / 10);
    }, BUS_PRIORITY.director + 0.5);
    return () => {
      off();
      const band = document.querySelector<HTMLElement>('[data-r-mobile-band][data-beat="6"]');
      if (band) band.style.translate = '';
    };
  }, [booted, engine, mode]);

  // ---- shot mode with no loader: the window starts on the ladder -----------------------------
  useEffect(() => {
    if (!skipLoader || !engine) return;
    engine.set(heroWin);
  }, [skipLoader, engine, heroWin]);

  // ---- loader cues -----------------------------------------------------------------------------
  const jumpToEntry = useCallback(() => {
    if (!start) return;
    withControls((c) => {
      const px = entryPx(start.entry, ladder, start.rvh.px());
      if (px === null) { c.unlock(); return; }
      c.unlock();
      c.jump(px);
    });
  }, [start, ladder, withControls]);

  const onCue = useCallback((cue: LoaderCue) => {
    if (cue === 'title') setHeroPlay(true);
    if (cue === 'nav') setNavIn(true);
    if (cue === 'unlock') {
      withControls((c) => c.unlock());
      setReleased(true);
    }
    if (cue === 'done' && short) {
      setHeroPlay(true);
      setNavIn(true);
      jumpToEntry();
      setReleased(true);
    }
  }, [short, withControls, jumpToEntry]);

  const onOpen = useCallback((p: number) => { booted?.world.setIntroDolly(p); }, [booted]);

  // ---- nav jumps (every one a shutter blink) ---------------------------------------------------
  const onJump = useCallback((to: NavJump) => {
    if (!start) return;
    withControls((c) => {
      const px = to.kind === 'v' ? Math.round(to.v * start.rvh.px()) : anchorPx(to.hash, ladder, start.rvh.px());
      if (px !== null) c.jump(px);
    });
  }, [start, ladder, withControls]);

  // ---- teardown --------------------------------------------------------------------------------
  // `teardownStage` is the unmount path (the plies and the footer kill their own triggers as
  // they unmount). The hand-off adds the rest at the shut window: every trigger, body overflow.
  const teardownStage = useCallback(() => {
    if (tornDown.current) return;
    tornDown.current = true;
    controls.current?.teardown();
    controls.current = null;
    const mod = stageMod.current;
    mod?.uninstallDebug();
    disposeDirector();
    mod?.disposeStage();
    setCommitSink(null);
    if (mod) (window as unknown as { __rcptLeak?: () => unknown }).__rcptLeak = mod.readLeak;
  }, []);
  const teardownForHandoff = useCallback(() => {
    teardownStage();
    // kill(false): a killed trigger otherwise REVERTS its animation, which put every ply's form
    // back at y 100 % under its clip while its stub tab stayed (ERRATA 2026-12-04 22:20, the
    // FAQ tab over the shut window). Nothing here pins, so there is nothing else to revert.
    for (const t of ScrollTrigger.getAll()) t.kill(false);
    document.body.style.overflow = '';
  }, [teardownStage]);
  useEffect(() => {
    tornDown.current = false;
    return () => { teardownStage(); };
  }, [teardownStage]);

  // ---- the hand-off ----------------------------------------------------------------------------
  const startHandoff = useCallback((el: HTMLElement | null) => {
    setHandoffFrom((cur) => cur ?? el ?? document.body);
  }, []);
  useEffect(() => delegateHandoff((el) => startHandoff(el)), [startHandoff]);
  const openFromNav = useCallback(() => {
    startHandoff(document.querySelector<HTMLElement>('#open-app a, #open-app button'));
  }, [startHandoff]);
  const openFromFooter = useCallback(() => {
    startHandoff(document.querySelector<HTMLElement>('.r-foot a[href="/app"], .r-foot button'));
  }, [startHandoff]);

  // `__clickOpenApp` (the teardown accept): press Open App as soon as the intro is live.
  useEffect(() => {
    if (!booted || !engine) return;
    if (!(window as unknown as { __clickOpenApp?: unknown }).__clickOpenApp) return;
    withControls(() => {
      const el = document.querySelector<HTMLElement>('#open-app a, #open-app button');
      if (el) el.click(); else openFromNav();
    });
  }, [booted, engine, withControls, openFromNav]);

  // ---- data the cards print --------------------------------------------------------------------
  // The EXAMPLE call's own numbers (ERRATA 2026-12-04 04:30), never a figure computed against the
  // live mark, and its own slot while the world runs on the example (ERRATA 2026-12-06 01:55: only
  // the HUD reads the live slot); `slot` is printed only by cards on live values.
  const slot = storySrc.slot;
  const onExample = isExampleData(stageData);
  const v = useMemo(() => exampleValues(slot, onExample), [slot, onExample]);
  const composerExample = useMemo(() => ({ tag: EXAMPLE_TAG, line: composerExampleLine(v) }), [v]);
  const top5 = useMemo(() => JSON.parse(top5Key) as LeaderRow[], [top5Key]);

  // ---- the document layer (§9.4) ---------------------------------------------------------------
  // The scrubbed cards are `aria-hidden`: the SR sections in the spacer column carry their copy
  // and their CTAs, so the cards' own controls leave the tab order (a mouse still presses them).
  const visRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    visRef.current?.querySelectorAll<HTMLElement>('a, button').forEach((el) => { el.tabIndex = -1; });
  }, [featuredId]);
  // A section's CTA took keyboard focus: bring its chapter on screen behind a shutter blink.
  // Past the ladder's end the Director still reads its last chapter (7b at p 1), so "already there"
  // is the chapter AND a scroll inside its span: Shift+Tab out of the plies put the 7b stop's
  // "Read Ledger.lean" pill over the leaderboard ply (390 × 844, V 16.33) with no jump back. It
  // now jumps to the chapter's middle, where a forward Tab lands it (V 15.05).
  const onFocusChapter = useCallback((ch: ChapterId) => {
    if (!start) return;
    window.requestAnimationFrame(() => {
      const span = ladder.chapters.find((c) => c.id === ch);
      const V = window.scrollY / start.rvh.px();
      if (getDirector().state.chapter === ch && (!span || V <= span.v1 + 0.005)) return;
      withControls((c) => c.jump(Math.round(ladder.vOf(ch, 0.5) * start.rvh.px())));
    });
  }, [start, ladder, withControls]);

  // ---- the document under the loader (ERRATA 2026-12-04 04:40 (b)) ------------------------------
  // While the loader is up Lenis is stopped and `overflow: clip` holds the scroll keys, but Tab is
  // not a scroll key: focus walked into the sections of the spacer column and the plies, and the
  // browser scrolled each one into view under the loader (9 090 px after six Tabs, measured). So
  // the two document layers are `inert` for exactly as long as the loader holds the page; the skip
  // link and the nav card stay in the tab order (the loader's own skip is the pointer's: out of the
  // tab order since introF r18 polish, the SkipLink is the keyboard's). The server render and the
  // first client render carry no `inert` (`start` is null), so a reader with no script keeps the
  // whole document.
  const docHeld = loaderHoldsDoc({ started: start !== null && registry !== null, skipLoader, released });

  const { B1, B2, B3, B4, B5 } = BEATS;

  return (
    <div className="r-intro" data-r-intro="">
      <SkipLink onSkip={onSkip} />
      <style href="rcpt-intro-root" precedence="rcpt-intro">{ROOT_CSS}</style>
      <style href="rcpt-intro-doc" precedence="rcpt-intro">{DOC_CSS}</style>
      <div ref={stageHost} className="r-intro-stage" aria-hidden="true" />

      {start && registry && !skipLoader ? (
        <Loader
          registry={registry}
          copy={LOADER}
          short={short}
          gate={start.stageGate.p}
          paper={engine}
          hero={heroWin}
          onCue={onCue}
          onOpen={onOpen}
          onSkip={onSkip}
          end={ended}
        />
      ) : null}

      <PaperWindow initial="closed" onReady={setEngine} />
      <HudTape side="L" copy={HUD} />
      <HudTape side="R" copy={HUD} />
      <NavCard copy={NAV_COPY} chapters={NAV_CHAPTERS} onJump={onJump} onOpenApp={openFromNav} entered={navIn} />

      {/* §9.4, r17 a11y: the story is the page's one <main> — the hero's heading and copy, the
          cards and the spacer column's sections, in reading order. The nav card (banner), the HUD
          tapes (complementary), the plies (their own labelled sections) and the footer
          (contentinfo) stay top-level landmarks beside it. A plain block with no box of its own:
          every layer in it is fixed or in the spacer's flow, and keeps its z-index order. */}
      <main className="r-intro-main">
        <Hero copy={HERO} play={heroPlay} />
        <CutSlit label={FEEDING} />

        {/* The scrubbed cards. Their copy is read from the sections in the spacer column below. */}
        <div ref={visRef} data-r-vis="" aria-hidden="true">
          <BeatCard {...beatProps(B1, 'R', '1a', '1b', v, featuredId)}>
            <ComposerCard text={fill(COMPOSER.field, { tp: v.tp, sl: v.sl })} {...COMPOSER_TIMING} anchor="pad" example={composerExample} />
          </BeatCard>
          <BeatCard {...beatProps(B2, 'L', '2a', '2b', v, featuredId)} />
          <BeatCard {...beatProps(B3, 'R', '3a', '3b', v, featuredId)} />
          <BeatCard {...beatProps(B4, 'L', '4c', '4b', v, featuredId)} result={B4_RESULT_DESKTOP}>
            <ScorerSlip t31={v.t31} h31={v.h31} tp={v.tp} printP={0.79} stampP={0.86} caption={scorerExampleCaption(v)} />
          </BeatCard>
          <BeatCard {...beatProps(B5, 'L', '5c', '5b', v, featuredId)}>
            <CopyTicket presets={[10, 25, 50, 100]} lev={3} tp={v.tp} sl={v.sl} typeP={[0.05, 0.45]} copyP={0.5} tearP={0.9} example={EXAMPLE_TAG} />
          </BeatCard>
          <AerialCaption />
          <SpikeCard featuredId={featuredId} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} />
          {/* ERRATA 2026-12-04 14:55: below 1240 px the beat cards and the proof card do not lay
              out (no 40-cell panel beside a phone's hole); their copy prints in the bands instead,
              each open from its beat's approach through its hold. The crane carries no band (it has
              no copy on desktop either; the hole opens to the foot). The aerial's caption prints in
              its own band over 6h (ERRATA 2026-12-04 19:45, Mobile bands), and the AerialCaption
              card stays a desktop card. */}
          {mode === 'mobile' ? (
            <>
              <MobileBand
                trigger={['1a', '1b', '2a']}
                openAt={B1_WINDOW}
                beat={bandProps(B1, 'R', '1a', '1b', v, featuredId, EXAMPLE_TAG, <MobileComposer text={fill(COMPOSER.field, { tp: v.tp, sl: v.sl })} typeIn="1b" />)}
              />
              <MobileBand trigger={['2a', '2b', '3a']} openAt={B2_WINDOW} arriveAt={B2_ARRIVE_V} beat={bandProps(B2, 'L', '2a', '2b', v, featuredId)} />
              <MobileBand trigger={['3a', '3b', '4c']} openAt={B3_WINDOW} arriveAt={B3_ARRIVE_V} beat={bandProps(B3, 'R', '3a', '3b', v, featuredId)} />
              <MobileBand trigger={['4c', '4b', '5c']} openAt={B4_WINDOW} resultAt={B4_RESULT_MOBILE_V} beat={bandProps(B4, 'L', '4c', '4b', v, featuredId)} />
              {/* The band's ticket prints the order's amounts, leverage and fee, none of the example's
                  numbers, so it carries no EXAMPLE caption (ERRATA 04:30 tags what quotes the call). */}
              <MobileBand trigger={['5c', '5b']} openAt={B5_WINDOW} mark={COPIED_MARK} beat={bandProps(B5, 'L', '5c', '5b', v, featuredId, undefined, <MobileTicket />)} />
              <MobileAerialBand trigger={['6h', '7c']} openAt={AERIAL_WINDOW} />
              <MobileBand trigger={['7c', '7b']} openAt={spikeBandOpen} yieldAt={spikeBandYield} freezeFrom="7b" beat={SPIKE_BAND} />
            </>
          ) : null}
        </div>
        <ManifestoTape lines={MANIFESTO_LINES} />

        {/* §9.4: the spacer column carries the story as a document, each beat's section in its
            hold chapter, in reading order. */}
        <div ref={setLadderEl} className="r-intro-ladder" data-r-ladder="" inert={docHeld}>
          {ladder.chapters.map((c) => (
            <div key={c.id} className="r-ch" data-ch={c.id} style={{ [CH_VAR]: +(c.v1 - c.v0).toFixed(4) } as CSSProperties}>
              <DocSection chapter={c.id} values={v} featuredId={featuredId} onFocusChapter={onFocusChapter} />
            </div>
          ))}
          {/* The last viewport: at V 17 the ladder's bottom meets the viewport's bottom. */}
          <div className="r-ch" data-ch="tail" style={{ [CH_VAR]: 1 } as CSSProperties} />
        </div>
      </main>

      <div ref={setFlowEl} className="r-intro-flow" data-r-flow="" inert={docHeld}>
        <Plies leaderboard={top5} copy={PLIES_COPY} proofExplorer={proofExplorer} />
        <IntroFooter copy={FOOTER_COPY} onOpenApp={openFromFooter} href="/app" />
      </div>

      <Handoff
        from={handoffFrom}
        engine={engine}
        reduced={start?.reduced ?? false}
        readV={() => controls.current?.V() ?? 0}
        onTeardown={teardownForHandoff}
      />
    </div>
  );
}
