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
import { storyFrom } from '@/stage/story';
import { createLadder } from '@/stage/timeline/ladder';
import type { ChapterId, IntroData, LeaderRow, Mode } from '@/stage/types';
import { INTRO_SHOT } from '@/stage/types';
import { COMPOSER, fill } from '@/intro/copy';
import { disposeDirector, getDirector } from '@/intro/director';
import { AerialCaption } from '@/intro/AerialCaption';
import { BeatCard } from '@/intro/BeatCard';
import { ComposerCard, COMPOSER_TIMING } from '@/intro/ComposerCard';
import { CopyTicket } from '@/intro/CopyTicket';
import { Hero } from '@/intro/Hero';
import { HudTape } from '@/intro/HudTape';
import { IntroFooter } from '@/intro/IntroFooter';
import { Loader, type LoaderCue } from '@/intro/Loader';
import { ManifestoTape } from '@/intro/ManifestoTape';
import { NavCard, type NavJump } from '@/intro/NavCard';
// BUILD-PLAN names both `PaperWindow.tsx` (the component) and `paperWindow.ts` (its engine). On a
// case-insensitive disk tsc resolves the extensionless name to the engine, so the component is
// imported with its extension, as domA does. REQUESTS: allowImportingTsExtensions.
// @ts-expect-error -- TS5097: explicit `.tsx`, see above.
import { PaperWindow } from '@/intro/PaperWindow.tsx';
import type { PaperWindowEngine } from '@/intro/paperWindow';
import { Plies } from '@/intro/Plies';
import { ScorerSlip, scorerCaption } from '@/intro/ScorerSlip';
import { SpikeCard } from '@/intro/SpikeCard';
import { INITIAL_FEED, getIntroFeed, startIntroFeed, subscribeIntro } from '@/intro/useIntroData';
import { Handoff, delegateHandoff } from '@/intro/Handoff';
import { useLadder, type LadderControls, type LadderWiring } from '@/intro/useLadder';
import { useFrame } from '@/intro/useDirector';
import {
  BEATS, FOOTER_COPY, HERO, HUD, LOADER, MANIFESTO_LINES, NAV_CHAPTERS, NAV_COPY, PLIES_COPY, SPIKE_COPY,
  beatProps, beatValues,
} from '@/intro/fx/introCopy';
import { CH_VAR, RVH_VAR, anchorPx, entryPx } from '@/intro/fx/scroll';
import { setCommitSink } from '@/intro/fx/commitSink';
import { firstPoll, type IntroEntry } from '@/intro/fx/introBoot';
import { DOC_CSS, DocSection, SkipLink } from '@/intro/fx/IntroDoc';
import type { Booted } from '@/intro/fx/stageBoot';

type StageMod = typeof import('@/intro/fx/stageBoot');

export type { IntroEntry };

export interface IntroExperienceProps {
  /** Null during SSR and the first client render; set by IntroRoot's first effect. */
  start: IntroEntry | null;
  /** The existing `ProofExplorer`, rendered server-side with its theorem sources. */
  proofExplorer?: ReactNode;
}

const STORY_DAY = (d: IntroData) => {
  const t = Date.parse(d.at);
  // An absent clock (INTRO_FALLBACK's epoch) takes the fixed shot clock: deterministic on the
  // server render, and a story day is all it sets.
  return Number.isFinite(t) && t > 0 ? t : Date.parse(INTRO_SHOT.at);
};

const featuredOf = () => getIntroFeed().data.featuredId ?? null;
const featuredServer = () => INITIAL_FEED.data.featuredId ?? null;
const top5KeyOf = () => JSON.stringify(getIntroFeed().data.top5 ?? []);
const top5Server = () => JSON.stringify(INITIAL_FEED.data.top5 ?? []);

const ROOT_CSS = `
html.lenis, html.lenis body { height: auto; }
html.lenis.lenis-smooth { scroll-behavior: auto !important; }
.r-intro-stage { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.r-intro-stage > canvas { pointer-events: auto; }
.r-intro-ladder { position: relative; pointer-events: none; }
.r-intro-ladder > .r-ch { height: calc(var(${CH_VAR}) * var(${RVH_VAR}, 100vh)); }
/* The flow is the page under the receipt (ERRATA 19:19): an opaque --r-paper-lo sheet from the
   first ply's top edge to the end, so the frozen stage never shows between plies as they feed. */
.r-intro-flow { position: relative; z-index: 16; background: var(--r-paper-lo); }
/* §3.5: through a feed cut the HUD tapes ride the top edge down to the slot line and stay there,
   on the shut paper, instead of fading with the hole. */
html[data-r-cut] .r-intro .r-hud { opacity: 1; }
/* §4.15: the hand-off's close swallows the paper's cards into the slot with the window: each
   full-viewport card layer is clipped to the window's four edges as they converge. */
html[data-r-ho] .r-intro :is(.r-bc, .r-spike, .r-mf) { clip-path: inset(var(--r-win-t) var(--r-win-r) var(--r-win-b) var(--r-win-l)); }
html[data-r-ho] .r-intro .r-hold { opacity: 0 !important; transition: opacity .3s linear; }
/* Composition stacking. The cards print on the PAPER margin, so they sit over the window (10)
   and under the hero (12); their harnesses ran over stand-in panels below z 6. intro.css's
   stack lists no card layer: REQUESTS [domB][domC] adopt --r-z-card: 11. */
.r-intro { --r-z-card: 11; }
.r-intro .r-bc { z-index: 11; }
`;

export function IntroExperience({ start, proofExplorer }: IntroExperienceProps) {
  // The feed, narrowed to the two fields this tree prints. A poll that changes neither (the
  // slot, every 5 s) must not re-render the whole intro: React bails out on an equal snapshot.
  useEffect(() => startIntroFeed(), []);
  const featuredId = useSyncExternalStore(subscribeIntro, featuredOf, featuredServer);
  const top5Key = useSyncExternalStore(subscribeIntro, top5KeyOf, top5Server);
  const mode: Mode = start?.mode ?? 'desktop';
  const ladder = useMemo(() => createLadder(mode), [mode]);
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
    void (async () => {
      try {
        const data = shot ? INTRO_SHOT : (await firstPoll(), getIntroFeed().data);
        if (cancelled) return;
        setStorySrc(data);
        const mod = await import('@/intro/fx/stageBoot');
        if (cancelled) return;
        stageMod.current = mod;
        setCommitSink(mod.noteCommit);
        const story = storyFrom(data.solMark, STORY_DAY(data));
        const b = await mod.bootStage({
          host, registry, story, data, mode, shot, dolly: !skipLoader && !short, isCancelled: () => cancelled,
        });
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

  // ---- shot mode with no loader: the window starts on the ladder -----------------------------
  useEffect(() => {
    if (!skipLoader || !engine) return;
    engine.set('hero');
  }, [skipLoader, engine]);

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
    if (cue === 'unlock') withControls((c) => c.unlock());
    if (cue === 'done' && short) {
      setHeroPlay(true);
      setNavIn(true);
      jumpToEntry();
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
    for (const t of ScrollTrigger.getAll()) t.kill();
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
  const values = useMemo(() => {
    const story = storyFrom(storySrc.solMark, STORY_DAY(storySrc));
    return { story, v: beatValues(story, storySrc.slot, storySrc.solMark) };
  }, [storySrc]);
  const top5 = useMemo(() => JSON.parse(top5Key) as LeaderRow[], [top5Key]);

  // ---- the document layer (§9.4) ---------------------------------------------------------------
  // The scrubbed cards are `aria-hidden`: the SR sections in the spacer column carry their copy
  // and their CTAs, so the cards' own controls leave the tab order (a mouse still presses them).
  const visRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    visRef.current?.querySelectorAll<HTMLElement>('a, button').forEach((el) => { el.tabIndex = -1; });
  }, [featuredId]);
  // A section's CTA took keyboard focus: bring its chapter on screen behind a shutter blink.
  const onFocusChapter = useCallback((ch: ChapterId) => {
    if (!start) return;
    window.requestAnimationFrame(() => {
      if (getDirector().state.chapter === ch) return;
      withControls((c) => c.jump(Math.round(ladder.vOf(ch, 0.5) * start.rvh.px())));
    });
  }, [start, ladder, withControls]);

  const { B1, B2, B3, B4, B5 } = BEATS;
  const v = values.v;

  return (
    <div className="r-intro" data-r-intro="">
      <SkipLink />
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
          onCue={onCue}
          onOpen={onOpen}
        />
      ) : null}

      <PaperWindow initial="closed" onReady={setEngine} />
      <HudTape side="L" copy={HUD} />
      <HudTape side="R" copy={HUD} />
      <ChapterHold live={HERO_LIVE}><Hero copy={HERO} play={heroPlay} /></ChapterHold>
      <NavCard copy={NAV_COPY} chapters={NAV_CHAPTERS} onJump={onJump} onOpenApp={openFromNav} entered={navIn} />

      {/* The scrubbed cards. Their copy is read from the sections in the spacer column below. */}
      <div ref={visRef} data-r-vis="" aria-hidden="true">
        <BeatCard {...beatProps(B1, 'R', '1a', '1b', v, featuredId)}>
          <ComposerCard text={fill(COMPOSER.field, { tp: v.tp, sl: v.sl })} {...COMPOSER_TIMING} anchor="pad" />
        </BeatCard>
        <BeatCard {...beatProps(B2, 'L', '2a', '2b', v, featuredId)} />
        <BeatCard {...beatProps(B3, 'R', '3a', '3b', v, featuredId)} />
        <BeatCard {...beatProps(B4, 'L', '4c', '4b', v, featuredId)}>
          <ScorerSlip t31={v.t31} h31={v.h31} tp={v.tp} printP={0.79} stampP={0.86} caption={scorerCaption(v.mark)} />
        </BeatCard>
        <BeatCard {...beatProps(B5, 'L', '5c', '5b', v, featuredId)}>
          <CopyTicket presets={[10, 25, 50, 100]} lev={3} tp={v.tp} sl={v.sl} typeP={[0.05, 0.45]} copyP={0.5} tearP={0.9} />
        </BeatCard>
        <ChapterHold live={AERIAL_LIVE}><AerialCaption /></ChapterHold>
        <SpikeCard featuredId={featuredId} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} />
      </div>
      <ManifestoTape lines={MANIFESTO_LINES} />

      {/* §9.4: the spacer column carries the story as a document, each beat's section in its
          hold chapter, in reading order. */}
      <div ref={setLadderEl} className="r-intro-ladder" data-r-ladder="">
        {ladder.chapters.map((c) => (
          <div key={c.id} className="r-ch" data-ch={c.id} style={{ [CH_VAR]: +(c.v1 - c.v0).toFixed(4) } as CSSProperties}>
            <DocSection chapter={c.id} values={v} featuredId={featuredId} onFocusChapter={onFocusChapter} />
          </div>
        ))}
        {/* The last viewport: at V 17 the ladder's bottom meets the viewport's bottom. */}
        <div className="r-ch" data-ch="tail" style={{ [CH_VAR]: 1 } as CSSProperties} />
      </div>

      <div ref={setFlowEl} className="r-intro-flow" data-r-flow="">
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

/**
 * Holds a child hidden outside the chapters it belongs to, on the published frame, with no React
 * state. Opacity, not `visibility`: the caption's print track sets `visibility: visible` on its
 * own card, which beats an inherited `hidden`. The wrapper is an empty static block (every child
 * is `position: fixed`), and opacity makes no containing block for fixed children; at 1 it is
 * cleared, so the children's z-order (hero 12 over the window 10) is untouched while live.
 *
 *   - The hero's print is torn off by V 0.44 and rides the top paper; past chapter H a tall top
 *     paper (the `slot` cuts at 4c / 5c / 7c) brought the torn title back into frame.
 *   - The aerial caption's 7c tear ends at rot 4°, y −118 % of its own height, still inside the
 *     hole, so it stood over the spike when the hole reopened at 7b.
 *
 * REQUESTS [domA] [domB]: each component hides itself outside its chapters.
 */
function ChapterHold({ live, children }: { live: readonly ChapterId[]; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useFrame((s) => {
    const el = ref.current;
    if (!el) return;
    const hide = !live.includes(s.chapter);
    if ((el.dataset.held === '1') !== hide) {
      el.dataset.held = hide ? '1' : '0';
      el.style.opacity = hide ? '0' : '';
      el.style.pointerEvents = hide ? 'none' : '';
    }
  });
  return <div ref={ref} className="r-hold" data-held="0">{children}</div>;
}

const HERO_LIVE: readonly ChapterId[] = ['H'];
const AERIAL_LIVE: readonly ChapterId[] = ['6', '6h', '7c'];
