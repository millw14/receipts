'use client';
/**
 * src/app/(dev)/dev/_views/domB.tsx — domB's harness: the beat cards OVER the live stage.
 * Owner `domB`. Served at `/dev/_views/domB`.
 *
 * WHY THIS EXISTS. BUILD-PLAN row domB's accept command names `/dev/stage?dom=beat3`, but
 * that page mounts no DOM for any `dom=` value except `director`, wraps nothing in a React
 * Profiler (so `__rcpt.commits()` reads 0 whatever happens), and passes `director: null` to
 * `installDebug` unless `dom=director` — so `__rcpt.probe().chapter` reads `'H'` at every
 * scroll position. This view is that page's boot sequence plus the three things the accept
 * needs: the cards mounted over the canvas, the intro Director driven by the stage's own bus,
 * and a Profiler on `noteCommit`. The `[to-core]` REQUESTS line asks for the same on
 * `/dev/stage`.
 *
 * WIRING, in BUS_PRIORITY order:
 *   0  ladder   V = scrollY / innerHeight → `ladder.at(V)` → `stage.setT`, `world.setTime`,
 *               `progress`; and the window's insets for that V → `stage.setHole`
 *   1  Director reads this view's `LadderWindow`, scrubs tracked timelines, resolves anchors
 * The window is a reference: the ladder's own `chapter.window` spans, interpolated on their
 * named eases, in §3.1's hole cells (`HOLE_CELLS`). domA's PaperWindow replaces it in the
 * real page; the cards read only `FrameState.insets` / `.hole`, so they cannot tell.
 *
 * QUERY. `dom=all|beat1..beat5|aerial` (default all) · `T=` seconds, scrolled to on boot ·
 * `hud=1` a V/T/chapter readout · `mobile=1` the mobile ladder · `shot=1` pinned data.
 */
import { Profiler, useEffect, useMemo, useRef } from 'react';
import type { gsap } from 'gsap';
import { installDebug, noteCommit, uninstallDebug } from '@/stage/debug';
import { ARTBOARD_BREAKPOINT, readFlags } from '@/stage/quality';
import { disposeStage, getStage } from '@/stage/Stage';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { createLoadRegistry } from '@/stage/loadRegistry';
import { createLadder } from '@/stage/timeline/ladder';
import { BUS_PRIORITY, INTRO_SHOT } from '@/stage/types';
import type {
  CameraRig, Insets, Ladder, Mode, PaperWindowApi, WindowState, World,
} from '@/stage/types';
import { configureDirector, disposeDirector, getDirector } from '@/intro/director';
import { sampleEase } from '@/intro/eases';
import { useFrame } from '@/intro/useDirector';
import { AerialCaption } from '@/intro/AerialCaption';
import { BeatCard, type BeatCardProps } from '@/intro/BeatCard';
import { ComposerCard, COMPOSER_TIMING } from '@/intro/ComposerCard';
import { CopyTicket } from '@/intro/CopyTicket';
import { ScorerSlip } from '@/intro/ScorerSlip';
import { B1, B2, B3, B4, B5, COMPOSER, fill, type BeatCopy } from '@/intro/copy';
import {
  EXAMPLE_TAG, composerExampleLine, exampleValues, lineValue, noteOf, quotesExample, scorerExampleCaption,
} from '@/intro/fx/introCopy';
import { B4_RESULT_DESKTOP } from '@/intro/bandSchedule';
import { EXAMPLE_SOURCE, LIVE_SOURCE, exampleStory } from '@/stage/kit/example';
import { useSearch } from '../../_lib/useLocation';

/** §3.1's hole cells for one window state, in px. Mobile states use the mobile cell. */
function insetsOf(s: WindowState, cell: number): Insets {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mc = (16 * W) / 390;
  switch (s) {
    case 'mobile': return { top: 64, right: mc, bottom: Math.round(H * 0.38), left: mc };
    case 'mobileHero': return { top: H * 0.42, right: mc, bottom: mc, left: mc };
    case 'closed':
    case 'covered': return { top: H / 2, right: W / 2, bottom: H / 2, left: W / 2 };
    default: {
      const c = HOLE_CELLS[s];
      return {
        top: c.top === null ? H / 2 : c.top * cell,
        right: c.right * cell,
        bottom: c.bottom === null ? H / 2 : c.bottom * cell,
        left: c.left * cell,
      };
    }
  }
}

/** A reference PaperWindow driven by the ladder's own window spans (§3.1 / §3.5). */
class LadderWindow implements PaperWindowApi {
  private probe: HTMLDivElement | null = null;

  private cell = 0;

  private forWidth = -1;

  private cur: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  private V = Number.NaN;

  constructor(private readonly ladder: Ladder, private readonly host: HTMLElement) {}

  attach(): void {
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;top:0;left:0;height:0;visibility:hidden;pointer-events:none;width:var(--r-hole-cell)';
    this.host.appendChild(el);
    this.probe = el;
  }

  detach(): void { this.probe?.remove(); this.probe = null; }

  private holeCell(): number {
    const w = window.innerWidth;
    if (w !== this.forWidth && this.probe) {
      this.cell = this.probe.getBoundingClientRect().width || w / 120;
      this.forWidth = w;
    }
    return this.cell || w / 120;
  }

  /** Resolve the insets at V. Called by the ladder subscriber, once per V change. */
  at(V: number): Insets {
    this.V = V;
    const ch = this.ladder.chapters.find((c) => V >= c.v0 && V < c.v1) ?? this.ladder.chapters[this.ladder.chapters.length - 1];
    const spans = ch.window;
    const cell = this.holeCell();
    let span = spans[0];
    let t = 0;
    if (V < spans[0].v0) { span = spans[0]; t = 0; } else {
      for (const s of spans) {
        if (V >= s.v0) { span = s; t = s.v1 > s.v0 ? Math.min(1, (V - s.v0) / (s.v1 - s.v0)) : 1; }
      }
    }
    const k = sampleEase(span.ease, t);
    const a = insetsOf(span.from, cell);
    const b = insetsOf(span.to, cell);
    this.cur = {
      top: a.top + (b.top - a.top) * k,
      right: a.right + (b.right - a.right) * k,
      bottom: a.bottom + (b.bottom - a.bottom) * k,
      left: a.left + (b.left - a.left) * k,
    };
    return this.cur;
  }

  insets(): Insets {
    if (Number.isNaN(this.V)) this.at(window.scrollY / Math.max(window.innerHeight, 1));
    return this.cur;
  }

  hole(): DOMRect {
    const i = this.insets();
    return new DOMRect(i.left, i.top, Math.max(0, window.innerWidth - i.left - i.right), Math.max(0, window.innerHeight - i.top - i.bottom));
  }

  set(): void { throw new Error('[dev/domB] reference window: insets()/hole() only.'); }

  tweenTo(): gsap.core.Timeline { throw new Error('[dev/domB] reference window: insets()/hole() only.'); }

  scrub(): void { throw new Error('[dev/domB] reference window: insets()/hole() only.'); }

  cut(): gsap.core.Timeline { throw new Error('[dev/domB] reference window: insets()/hole() only.'); }

  blink(): gsap.core.Timeline { throw new Error('[dev/domB] reference window: insets()/hole() only.'); }

  onChange(): () => void { return () => {}; }
}

/** `src=live`: print the cards on the page's live-values branch (B3's SOURCE reads `PHOENIX MARK`); default the example's. */
interface Q { dom: string; T: number | null; hud: boolean; mobile: boolean; src: string }
function readQuery(search: string): Q {
  const q = new URLSearchParams(search);
  const t = q.get('T');
  return {
    dom: q.get('dom') ?? 'all',
    T: t === null || t === '' || Number.isNaN(Number(t)) ? null : Number(t),
    hud: q.get('hud') === '1',
    mobile: q.get('mobile') === '1',
    src: q.get('src') === 'live' ? LIVE_SOURCE : EXAMPLE_SOURCE,
  };
}

/** V at a world time T, on the ladder's own piecewise-linear T(V). */
function vOfT(ladder: Ladder, T: number): number {
  for (const c of ladder.chapters) {
    if (T >= c.t0 && T <= c.t1) return c.v0 + ((T - c.t0) / Math.max(c.t1 - c.t0, 1e-9)) * (c.v1 - c.v0);
  }
  return T < ladder.chapters[0].t0 ? 0 : ladder.totalV;
}

// The example call, as the page prints it (ERRATA 2026-12-06 01:55; src/stage/exampleCall.ts): its
// real candles (`exampleStory`, the world's story) and the values every card reads
// (`exampleValues`, the slot being the EXAMPLE-tagged stand-in), as IntroExperience builds them on
// the example's data. `?src=live` takes the page's other branch, `exampleValues(slot, false)`, the
// one IntroExperience takes when the world does not run on the example. Nothing here writes one of
// the example's numbers.
const STORY = exampleStory();
const VALUES = exampleValues(INTRO_SHOT.slot);
const LIVE_VALUES = exampleValues(INTRO_SHOT.slot, false);

/**
 * One BeatCard's props, field for field introCopy's `beatProps` (IntroExperience's cards): the
 * lines through `lineValue`, the Auditor's note through `noteOf` and the EXAMPLE tag row on every
 * card that quotes the example (`quotesExample`), on the data this view boots (INTRO_SHOT).
 */
function props(b: BeatCopy, side: 'L' | 'R', chapterIn: BeatCardProps['chapterIn'], chapterHold: BeatCardProps['chapterHold'], src: string = EXAMPLE_SOURCE): Omit<BeatCardProps, 'children'> {
  const v = src === EXAMPLE_SOURCE ? VALUES : LIVE_VALUES;
  return {
    n: b.n,
    side,
    chapterIn,
    chapterHold,
    eyebrow: b.eyebrow,
    title: b.title.length === 2 ? [b.title[0], b.title[1]] : [b.title[0]],
    body: b.body,
    lines: [
      { label: b.lines[0].label, value: lineValue(b.lines[0].value, v) },
      { label: b.lines[1].label, value: lineValue(b.lines[1].value, v) },
    ],
    cta: { ...b.cta, featuredId: b.cta.fallback ? INTRO_SHOT.featuredId : undefined },
    // ERRATA 2026-12-05 09:15: B3's note reads its example wording while SOURCE reads EXAMPLE MARK.
    marginalia: noteOf(b, src === EXAMPLE_SOURCE),
    example: quotesExample(b, src === EXAMPLE_SOURCE) ? EXAMPLE_TAG : undefined,
  };
}

const PANEL_CSS = `
.r-dbh-host{position:fixed;inset:0;z-index:0}
.r-dbh-paper{position:fixed;inset:0;z-index:1;pointer-events:none}
.r-dbh-paper>i{position:fixed;background:var(--r-paper);
  background-image:radial-gradient(rgb(34 29 43 / .07) .6px, transparent 1px);background-size:calc(var(--r-hole-cell) / 2) calc(var(--r-hole-cell) / 2)}
.r-dbh-edge{position:fixed;z-index:1;pointer-events:none;box-shadow:0 0 0 1px rgb(34 29 43 / .55), inset 2px 2px 0 rgb(34 29 43 / .08)}
.r-dbh-hud{position:fixed;right:8px;bottom:4px;z-index:20;margin:0;font:11px/1.3 var(--r-ff-mono),monospace;color:var(--r-ink-2);white-space:pre;pointer-events:none}
`;

export default function DomBView() {
  const search = useSearch();
  const q = useMemo(() => readQuery(search), [search]);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const flags = readFlags(search);
    const mode: Mode = q.mobile || window.innerWidth < ARTBOARD_BREAKPOINT ? 'mobile' : 'desktop';
    const ladder = createLadder(mode);
    const stage = getStage({ mode, tier: flags.tier ?? undefined, shot: flags.shot });
    const win = new LadderWindow(ladder, host);
    win.attach();
    if (runwayRef.current) runwayRef.current.style.height = `${(ladder.totalV + 1) * 100}vh`;

    configureDirector({ bus: stage.bus, window: win, project: (n) => stage.project(n) });

    let cancelled = false;
    let world: (World & { rig?: CameraRig }) | null = null;
    let lastV = Number.NaN;
    const offLadder = stage.bus.on('raf', () => {
      const V = window.scrollY / Math.max(window.innerHeight, 1);
      if (V === lastV) return;
      lastV = V;
      const s = ladder.at(V);
      win.at(V);
      const hr = win.hole();
      stage.setHole({ x: hr.x, y: hr.y, w: hr.width, h: hr.height });
      if (world) { stage.setT(s.T); world.setTime(s.T); }
      stage.bus.emit('progress', s);
      stage.requestFrame();
    }, BUS_PRIORITY.ladder);

    void (async () => {
      const mod = (await import('../_worlds/road')) as { default: (o: { tier: typeof stage.tier; mobile: boolean }) => World };
      const w = mod.default({ tier: stage.tier, mobile: mode === 'mobile' }) as World & { rig?: CameraRig };
      await w.build({
        registry: createLoadRegistry(),
        story: STORY,
        data: INTRO_SHOT,
        tier: stage.tier,
        mode,
        seed: 1,
      });
      if (cancelled) return;
      world = w;
      stage.addWorld(w);
      stage.setActive(w.id);
      stage.mount(host);
      await stage.compileAll();
      if (cancelled) return;
      installDebug({ ladder, rig: w.rig ?? null, director: getDirector() }, search);
      if (q.T !== null) window.scrollTo(0, vOfT(ladder, q.T) * window.innerHeight);
      lastV = Number.NaN;
      stage.requestFrame();
      await stage.firstRender;
      if (cancelled) return;
      host.dataset.ready = '1';
    })();

    return () => {
      cancelled = true;
      offLadder();
      uninstallDebug();
      disposeDirector();
      disposeStage();
      win.detach();
    };
  }, [search, q]);

  useFrame((s) => {
    const p = paperRef.current;
    if (p) {
      const i = s.insets;
      p.style.setProperty('--t', `${i.top.toFixed(2)}px`);
      p.style.setProperty('--r', `${i.right.toFixed(2)}px`);
      p.style.setProperty('--b', `${i.bottom.toFixed(2)}px`);
      p.style.setProperty('--l', `${i.left.toFixed(2)}px`);
    }
    const h = hudRef.current;
    if (h) h.textContent = `V ${s.V.toFixed(3)}  T ${s.T.toFixed(2)}  ${s.chapter} p ${s.p.toFixed(3)}`;
  });

  const show = (k: string) => q.dom === 'all' || q.dom === k;
  const v = q.src === EXAMPLE_SOURCE ? VALUES : LIVE_VALUES;

  return (
    <Profiler id="domB" onRender={noteCommit}>
      <style href="rcpt-domb-harness" precedence="medium">{PANEL_CSS}</style>
      <div ref={hostRef} className="r-dbh-host" data-rcpt-domb-host="" />
      <div ref={paperRef} className="r-dbh-paper" aria-hidden="true">
        <i style={{ top: 0, left: 0, right: 0, height: 'var(--t, 0px)' }} />
        <i style={{ bottom: 0, left: 0, right: 0, height: 'var(--b, 0px)' }} />
        <i style={{ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', left: 0, width: 'var(--l, 0px)' }} />
        <i style={{ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', right: 0, width: 'var(--r, 0px)' }} />
        <span className="r-dbh-edge" style={{ top: 'var(--t, 0px)', bottom: 'var(--b, 0px)', left: 'var(--l, 0px)', right: 'var(--r, 0px)' }} />
      </div>
      <div ref={runwayRef} aria-hidden="true" style={{ height: '1800vh' }} />

      {show('beat1') ? (
        <BeatCard {...props(B1, 'R', '1a', '1b', q.src)}>
          <ComposerCard text={fill(COMPOSER.field, { tp: v.tp, sl: v.sl })} {...COMPOSER_TIMING} anchor="pad" example={{ tag: EXAMPLE_TAG, line: composerExampleLine(v) }} />
        </BeatCard>
      ) : null}
      {show('beat2') ? <BeatCard {...props(B2, 'L', '2a', '2b', q.src)} /> : null}
      {show('beat3') ? <BeatCard {...props(B3, 'R', '3a', '3b', q.src)} /> : null}
      {show('beat4') ? (
        <BeatCard {...props(B4, 'L', '4c', '4b', q.src)} result={B4_RESULT_DESKTOP}>
          <ScorerSlip t31={v.t31} h31={v.h31} tp={v.tp} printP={0.79} stampP={0.86} caption={scorerExampleCaption(v)} />
        </BeatCard>
      ) : null}
      {show('beat5') ? (
        <BeatCard {...props(B5, 'L', '5c', '5b', q.src)}>
          <CopyTicket presets={[10, 25, 50, 100]} lev={3} tp={v.tp} sl={v.sl} typeP={[0.05, 0.45]} copyP={0.5} tearP={0.9} example={EXAMPLE_TAG} />
        </BeatCard>
      ) : null}
      {show('aerial') ? <AerialCaption /> : null}
      {q.hud ? <pre ref={hudRef} className="r-dbh-hud" /> : null}
    </Profiler>
  );
}
