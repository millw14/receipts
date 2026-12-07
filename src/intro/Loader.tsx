'use client';
/**
 * src/intro/Loader.tsx — the loader: a receipt printing what is loading. Owner `domA`. §4.1.
 *
 * Window `closed`. A violet-night slot bar sits at 40 % of the height with a 10-tooth lip and an
 * LED; a paper-hi tape feeds down out of it, one line per settled load-registry promise:
 *
 *   RECEIPTS
 *   ------------------------
 *   PAPER .............. OK
 *   ...
 *   MARK ........... {142.31}
 *   ------------------------
 *   SLOT {312,447,901}
 *
 * Each line stays ≥ 0.25 s; the tape feeds 0.18 s per line on `feed(3)`. The two live values are
 * `DotoNum`s (Martian below 18 px, so no Doto point). MARK prints `markOf(feed)` (ERRATA 2026-12-03
 * 19:10): a live figure, the last live one in --r-ink-2 with `copy.stale`, or DotoNum's absent
 * dashes — never §4.1's `{142.31}`, which is the payload's fallback constant and not a price.
 * While waiting, the print head scans in 0.5 s on `pen` and the LED steps every 0.6 s — two CSS
 * clocks, unlocked from each other.
 *
 * EXIT (T0 = all lines printed AND `registry.all()` AND the caller's `gate`, the first
 * `stage:render`), times from `LOADER_EXIT`:
 *   0.00  the tape tears at the lip (rot 4°, 0.12 s) and falls 110vh at 11° on `toss` (0.7 s)
 *   0.20  the slot widens to the window's width on `ink` (0.5 s) — the window becomes `slot`
 *   0.55  the window opens to `hero` (1.6 s `ink`); `onOpen(p)` slaves the camera to it
 *   0.70  cue `title`   0.90 cue `nav`   1.70 cue `annotation`   2.40 cue `unlock`
 *
 * `hold` prints every line at once and never exits (`?loaderhold=1`, a deterministic still with
 * the polyrhythm running). `short` is the re-entry form: PAPER, INK, CLOCK at 0.2 s each, then
 * cue `done` and the caller blinks to its target instead of opening to the hero.
 *
 * ENDED BY THE READER (r19, intro19). "Skip intro → Open the app" (§9.4: its target is `#open-app`,
 * the nav card's primary button) used to focus a button the loader still hid, so a press during
 * the print did nothing. Now the caller brings the nav card in at the press, lands focus on its
 * button (IntroDoc `landOnOpenApp`) and sets `end`: the pointer's link lifts away at once, and the
 * exit no longer waits for the print or the registry's slow lines, only for the stage's first
 * frame (`gate`), so the window never opens on an empty hole. It then runs at `EXIT_FAST` of its
 * length; a press during the exit plays what is left of it at that speed. A hand-off started from
 * the nav before the exit (`html[data-r-ho]`) keeps the window shut: the exit never opens it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { gsap } from 'gsap';
import { DotoNum } from '@/design/DotoNum';
import { PaperLink } from '@/design/PaperLink';
import { Burn } from '@/design/Burn';
import { DUR } from '@/design/tokens';
import type { LoadLine, LoadRegistry } from '@/stage/types';
import { easeOf } from './eases';
import { isExampleSlot } from './fx/exampleSlot';
import type { PaperWindowEngine } from './paperWindow';
import type { WindowState } from '@/stage/types';
import { CLOSED_Y } from './paperWindow';
/** Handoff.tsx's `HANDOFF_ATTR`, read, not imported (Handoff pulls in the app's skeletons). */
const HANDOFF_ATTR = 'data-r-ho';
import { markOf, useIntroFeed } from './useIntroData';
import './intro.css';

/** §4.1's exit table, seconds after T0. */
export const LOADER_EXIT = {
  tear: 0,
  widen: 0.2,
  open: 0.55,
  title: 0.7,
  nav: 0.9,
  annotation: 1.7,
  unlock: 2.4,
} as const;
/** An exit the reader asked for runs at this share of its length (2.4 s → 0.96 s to `unlock`). */
export const EXIT_FAST = 0.4;
/** §4.1: each line stays at least this long; the short form prints at 0.2 s per line. */
export const LINE_MIN_S = 0.25;
export const SHORT_LINE_S = 0.2;
export const FULL_LINES: readonly LoadLine[] = ['PAPER', 'INK', 'PRINTER', 'PEOPLE', 'CLOCK', 'MARK'];
export const SHORT_LINES: readonly LoadLine[] = ['PAPER', 'INK', 'CLOCK'];

export type LoaderCue = 'title' | 'nav' | 'annotation' | 'unlock' | 'done';

export interface LoaderCopy {
  header: string;
  lines: Record<LoadLine, string>;
  ok: string;
  fallback: string;
  slot: string;
  skip: string;
  /** The loader region's accessible name. */
  status: string;
  markAbsent: string;
  slotAbsent: string;
  /** The tag after a held (cache) mark: `STALE` (ERRATA 19:10). */
  stale: string;
  /**
   * The tag after a pinned slot (ERRATA 2026-12-06 01:55): `EXAMPLE`. The slot the feed stands in
   * with (`INTRO_SHOT.slot`, under `?autoplay=1` with /api/intro unreachable, or `?shot`) is the
   * example call's, never a Solana read, so it prints dimmed and says so. Optional: absent, `EXAMPLE`.
   */
  example?: string;
}

export interface LoaderProps {
  registry: LoadRegistry;
  copy: LoaderCopy;
  hold?: boolean;
  short?: boolean;
  /** Resolves on the first `stage:render`; the exit waits for it (§4.1 gates). */
  gate?: Promise<unknown>;
  /** The window the exit widens and opens. */
  paper?: PaperWindowEngine | null;
  onCue?: (cue: LoaderCue) => void;
  /** The window's open progress 0..1 — the camera dolly and light sweep are slaved to it. */
  onOpen?: (p: number) => void;
  /** The skip link. Default: focus `#open-app`. */
  onSkip?: () => void;
  /** The reader skipped (either skip link): end the loader at once. See ENDED BY THE READER. */
  end?: boolean;
  /**
   * The state the window opens to: the ladder's H window (`hero` on the desktop artboard,
   * `mobileHero` below 1240 px). Opening to `hero` on a phone and letting the ladder correct it
   * on the first frame shifted the hole by a quarter of the viewport at `loader:gone` (PERF18-F1).
   */
  hero?: WindowState;
}

type Row =
  | { k: 'head' }
  | { k: 'rule'; id: string }
  | { k: 'line'; line: LoadLine; ok: boolean; label: string }
  | { k: 'foot' };

const keyOf = (r: Row) => (r.k === 'line' ? r.line : r.k === 'rule' ? r.id : r.k);

export function Loader({
  registry, copy, hold = false, short = false, gate, paper, onCue, onOpen, onSkip, hero = 'hero', end = false,
}: LoaderProps) {
  const feed = useIntroFeed();
  const expected = short ? SHORT_LINES : FULL_LINES;
  const perLine = short ? SHORT_LINE_S : LINE_MIN_S;

  const [rows, setRows] = useState<Row[]>(() => (hold
    ? [
      { k: 'head' },
      { k: 'rule', id: 'r1' },
      ...expected.map((line) => ({ k: 'line' as const, line, ok: true, label: 'OK' })),
      { k: 'rule', id: 'r2' },
      { k: 'foot' },
    ]
    : []));
  const [phase, setPhase] = useState<'print' | 'exit' | 'gone'>('print');
  // The SLOT row (the last) has stayed its line time on the tape: see the print queue.
  const [footHeld, setFootHeld] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const tapeRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const lipRef = useRef<SVGSVGElement | null>(null);
  const cues = useRef({ onCue, onOpen, hero });
  useEffect(() => { cues.current = { onCue, onOpen, hero }; }, [onCue, onOpen, hero]);
  // Read by the print queue and the exit, which are not re-run for it.
  const ended = useRef(end);
  useEffect(() => { ended.current = end; }, [end]);

  // ---- the print queue --------------------------------------------------
  useEffect(() => {
    if (hold) return undefined;
    const queue: Row[] = [{ k: 'head' }, { k: 'rule', id: 'r1' }];
    const seen = new Set<LoadLine>();
    let busy = false;
    let printedLines = 0;
    let closed = false;
    let timer = 0;

    const pump = () => {
      // Ended by the reader: the tape stops where it is at the press (r19); the exit tears it there.
      if (busy || closed || ended.current) return;
      const next = queue.shift();
      if (!next) return;
      busy = true;
      // Idempotent: a re-run of this effect (StrictMode, a new registry) replays from the head,
      // and a row already on the tape is never printed twice.
      setRows((r) => (r.some((x) => keyOf(x) === keyOf(next)) ? r : [...r, next]));
      if (next.k === 'line') printedLines += 1;
      if (next.k === 'line' && printedLines === expected.length) {
        queue.push({ k: 'rule', id: 'r2' }, { k: 'foot' });
      }
      timer = window.setTimeout(() => {
        busy = false;
        // SLOT stays its line's time on the tape too (§4.1, ≥ 0.25 s) before the exit may tear it:
        // the tear came on the frame the row was added, so the tape fell with SLOT still printing
        // and on a fast boot left before it showed (intro19 r19).
        if (next.k === 'foot') setFootHeld(true);
        pump();
      }, perLine * 1000);
    };

    const un = registry.onSettle((line, ok, label) => {
      if (!expected.includes(line) || seen.has(line)) return;
      seen.add(line);
      queue.push({ k: 'line', line, ok, label });
      pump();
    });
    pump();
    return () => {
      closed = true;
      un();
      window.clearTimeout(timer);
    };
  }, [registry, hold, expected, perLine]);

  // The tape is exactly as long as what is printed on it; the height eases on feed(3).
  useLayoutEffect(() => {
    const paperEl = paperRef.current;
    const rowsEl = rowsRef.current;
    if (!paperEl || !rowsEl) return;
    paperEl.style.setProperty('--r-tape-h', `${rows.length === 0 ? 0 : rowsEl.scrollHeight}px`);
  }, [rows]);

  // Every row printed, the last (SLOT) held its line time before a tear (the re-entry form does not
  // tear: it lifts in 0.2 s, as before). `hold` prints all at once and never exits.
  const printed = (short || footHeld) && rows.some((r) => r.k === 'foot');

  // ---- the exit -----------------------------------------------------------
  // Started once; `phase` is NOT a dependency, because the exit sets it and a re-run would kill
  // the timeline it just built.
  const exitStarted = useRef(false);
  // The running exit, kept across this effect's re-runs: `end` is a dependency (a skip starts the
  // exit early), and a re-run must never kill the timeline the last run built. Killed on unmount.
  const exitTl = useRef<gsap.core.Timeline | null>(null);
  useEffect(() => () => { exitTl.current?.kill(); exitTl.current = null; }, []);
  useEffect(() => {
    if (hold || !(printed || end) || exitStarted.current) return undefined;
    let live = true;
    // A skip no longer waits for the print or the registry's slow lines (ENDED BY THE READER),
    // only for the stage's first frame, so the window opens on the scene.
    void Promise.all([end ? null : registry.all(), gate ?? null]).then(() => {
      if (!live || exitStarted.current) return;
      exitStarted.current = true;
      if (short) {
        // Re-entry: no open. The caller blinks to its target; the loader lifts in 0.2 s.
        const t = gsap.timeline({ onComplete: () => { setPhase('gone'); cues.current.onCue?.('done'); } });
        if (rootRef.current) t.to(rootRef.current, { opacity: 0, duration: 0.2, ease: 'none' });
        exitTl.current = t;
        setPhase('exit');
        return;
      }
      setPhase('exit');
      exitTl.current = buildExit(ended.current);
    });

    const buildExit = (fast: boolean) => {
      const reduced = paper?.reduced ?? false;
      const t = gsap.timeline({ onComplete: () => { setPhase('gone'); } });
      const tape = tapeRef.current;
      const bar = barRef.current;
      const lip = lipRef.current;
      const E = LOADER_EXIT;
      // A skipped loader plays the same exit at EXIT_FAST of its length, the nav card in at once.
      const k = fast ? EXIT_FAST : 1;

      if (tape) {
        if (reduced) {
          t.to(tape, { opacity: 0, duration: 0.15, ease: 'none' }, E.tear);
        } else {
          t.to(tape, { rotate: 4, duration: 0.12 * k, ease: easeOf('pen') }, E.tear)
            .to(tape, { y: () => window.innerHeight * 1.1, rotate: 11, duration: 0.7 * k, ease: easeOf('toss') }, E.tear + 0.12 * k);
        }
      }

      t.call(() => {
        if (!paper || document.documentElement.hasAttribute(HANDOFF_ATTR)) return;
        const m = paper.metrics();
        const slot = paper.insetsOf('slot');
        const y = m.h * CLOSED_Y;
        paper.tweenInsets(() => ({ top: y, right: slot.right, bottom: m.h - y, left: slot.left }), 'slot', {
          dur: reduced ? 0 : 0.5 * k,
          ease: 'ink',
        });
      }, undefined, E.widen * k);
      if (bar && !reduced) {
        t.to(bar, {
          scaleX: () => {
            const m = paper?.metrics();
            const w = bar.getBoundingClientRect().width;
            if (!m || w <= 0) return 1;
            const s = paper!.insetsOf('slot');
            return (m.w - s.left - s.right) / w;
          },
          duration: 0.5 * k,
          ease: easeOf('ink'),
        }, E.widen * k);
      }
      if (lip) t.to(lip, { opacity: 0, duration: 0.2 * k, ease: 'none' }, E.widen * k);

      t.call(() => {
        // A hand-off is closing the window (pressed from the nav a skip brought in): leave it shut.
        if (document.documentElement.hasAttribute(HANDOFF_ATTR)) return;
        // Read at the call: a skip during the exit's first 0.55 s opens fast too.
        const open = DUR.loaderOpen * (ended.current ? EXIT_FAST : 1);
        paper?.tweenTo(cues.current.hero, { dur: open, ease: 'ink', onProgress: (p) => cues.current.onOpen?.(p) });
      }, undefined, E.open * k);
      if (bar) t.to(bar, { opacity: 0, duration: 0.3 * k, ease: 'none' }, E.open * k);

      t.call(() => cues.current.onCue?.('title'), undefined, E.title * k);
      t.call(() => cueNav(rootRef.current, cues.current.onCue), undefined, fast ? 0 : E.nav);
      t.call(() => cues.current.onCue?.('annotation'), undefined, E.annotation * k);
      t.call(() => cues.current.onCue?.('unlock'), undefined, E.unlock * k);
      return t;
    };

    return () => { live = false; };
  }, [hold, printed, end, registry, gate, short, paper]);

  // A skip while the exit is already running: what is left of it plays at the fast speed, and the
  // nav card (the skip's target) comes in now rather than at 0.9 s.
  useEffect(() => {
    if (!end || hold || short) return;
    const t = exitTl.current;
    if (!t || t.progress() >= 1) return;
    cueNav(rootRef.current, cues.current.onCue);
    t.timeScale(1 / EXIT_FAST);
  }, [end, hold, short]);

  // The skip link is first in the tab order; its target is the nav card's primary button.
  const skip = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (onSkip) {
      onSkip();
      return;
    }
    const target = document.getElementById('open-app');
    const focusable = target?.querySelector<HTMLElement>('a,button') ?? target;
    focusable?.focus();
  };

  // A line's verdict. CLOCK of a held still reads the live feed rather than a canned OK: a still
  // taken while /api/intro is down must say FALLBACK, and one taken before the first poll prints
  // dashes. `null` is "not settled yet". MARK's verdict is the mark itself: only a live figure is
  // set in the live ink.
  const feedOk = feed.phase === 'live' || feed.phase === 'cache';
  const mark = markOf(feed);
  // A LATE CLOCK (introR checker r1). The CLOCK line gives its verdict once, when its promise
  // settles: unanswered by the registry's timeout (2.0 s, 4.5 s under `?autoplay=1`) it prints
  // FALLBACK. An answer landing after that and before the tape leaves printed "CLOCK FALLBACK" over
  // a live "MARK 59.25", one receipt claiming both. So, as MARK already does, the line follows the
  // poll until the loader leaves: once the poll has been answered (`okAt`, the same word
  // introBoot's `rejectOnError` takes as OK: any answer, never `?autoplay=1`'s stand-in, which has
  // none) the line reads OK. Kept once seen, so the tape never flips back while it falls. It latches
  // through 'exit' too (integrator, r12 recheck): MARK and SLOT keep following the feed while the
  // tape falls, so CLOCK must as well.
  const [clockLate, setClockLate] = useState(false);
  if (!clockLate && phase !== 'gone' && feed.okAt !== null) setClockLate(true);
  const verdict = (r: Extract<Row, { k: 'line' }>): boolean | null => {
    if (r.line === 'MARK') return feed.phase === 'loading' ? null : mark.state === 'live';
    if (r.line !== 'CLOCK') return r.ok;
    if (!hold) return r.ok || clockLate;
    return feed.phase === 'loading' ? null : feedOk;
  };

  const value = (r: Extract<Row, { k: 'line' }>, ok: boolean | null) => {
    // MARK prints only what a live answer carried (ERRATA 19:10): the live figure, the last live
    // one tagged STALE, or the dash. The payload's 142.31 is never a figure here.
    if (r.line === 'MARK') {
      if (mark.value === null) {
        return <DotoNum value={null} frac={2} absentWhole={3} size={12} tone="ink" label={copy.markAbsent} />;
      }
      return (
        <>
          <DotoNum value={mark.value} frac={2} absentWhole={3} size={12} tone="ink" />
          {mark.state === 'stale' ? <span className="r-loader-stale">{copy.stale}</span> : null}
        </>
      );
    }
    if (ok === null) return <DotoNum value={null} absentWhole={2} size={12} tone="ink" label={copy.status} />;
    return ok ? copy.ok : copy.fallback;
  };

  const last = rows.length - 1;
  const slot = feed.data.slot > 0 ? feed.data.slot : null;
  // The pinned stand-in is the example's slot (introCopy `EXAMPLE_CALL.slot`), not a chain read.
  const pinned = isExampleSlot(slot);

  return (
    <div
      ref={rootRef}
      className="r-loader"
      data-phase={phase}
      data-hold={hold ? '1' : undefined}
      data-ended={end && !hold ? '1' : undefined}
    >
      {/* The pointer's way out, printed beside the slot. Keyboard and screen-reader users have the
          page's SkipLink (§9.4: the first tab stop, the same label and target, drawn over the
          loader when focused), so this one is out of the tab order and the accessibility tree,
          and outside the status region below: the live region carries the tape, not a link, and
          no reader meets "Skip intro" twice (A18 a11y, introFc r18). */}
      <div className="r-loader-skip" aria-hidden="true" ref={pointerOnly}>
        <PaperLink href="#open-app" onClick={skip}>{copy.skip}</PaperLink>
      </div>
      <div className="r-loader-machine" role="status" aria-label={copy.status} aria-busy={phase === 'print'}>
        <div ref={barRef} className="r-loader-bar" aria-hidden="true">
          <span className="r-loader-slit"><i className="r-loader-head" /></span>
          <i className="r-loader-led" />
        </div>
        <svg ref={lipRef} className="r-loader-lip" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
          <path d={LIP_PATH} fill="currentColor" />
        </svg>
        <div ref={tapeRef} className="r-loader-tape">
          <div ref={paperRef} className="r-loader-paper">
            <div ref={rowsRef} className="r-loader-rows">
              {rows.map((r, i) => {
                const printing = !hold && i === last ? '1' : undefined;
                if (r.k === 'head') {
                  return (
                    <div key="head" className="r-loader-row r-loader-head-row" data-printing={printing}>
                      {/* Read as one word, not glyph by glyph (A18-01): the burn's spans are inline-blocks. */}
                      <span aria-hidden="true"><Burn className="r-loader-title" size={20} burn={!hold}>{copy.header}</Burn></span>
                      <span className="r-sr">{copy.header}</span>
                    </div>
                  );
                }
                if (r.k === 'rule') return <div key={keyOf(r)} className="r-loader-rule" aria-hidden="true" />;
                if (r.k === 'foot') {
                  return (
                    <div key="foot" className="r-loader-row r-loader-foot" data-printing={printing} data-pinned={pinned ? '' : undefined}>
                      <span className="r-loader-k">{copy.slot}</span>
                      <span className="r-loader-v">
                        <DotoNum value={slot} group absentWhole={9} size={12} tone={pinned ? 'ink-3' : 'ink'} label={slot === null ? copy.slotAbsent : undefined} />
                      </span>
                      {pinned ? <span className="r-loader-ex">{copy.example ?? 'EXAMPLE'}</span> : null}
                    </div>
                  );
                }
                const ok = verdict(r);
                return (
                  <div key={keyOf(r)} className="r-loader-row" data-line={r.line} data-printing={printing}>
                    <span className="r-loader-k">{copy.lines[r.line]}</span>
                    <span className="r-loader-lead" aria-hidden="true" />
                    <span className="r-loader-v" data-ok={ok === null ? undefined : ok ? '1' : '0'}>{value(r, ok)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The nav card's cue. From it the card's own CTA is the way in, so the pointer's skip link, which
 * fades with the falling tape, stops taking presses only now (`data-nav`): at the tear it went dead
 * with nothing else to press for 0.9 s (intro19 r19).
 */
function cueNav(root: HTMLElement | null, onCue: ((cue: LoaderCue) => void) | undefined): void {
  root?.setAttribute('data-nav', '');
  onCue?.('nav');
}

/** The loader's skip link is the pointer's only: out of the tab order (PaperLink takes no tabIndex). */
function pointerOnly(el: HTMLDivElement | null): void {
  el?.querySelector('a')?.setAttribute('tabindex', '-1');
}

/** Ten teeth across the lip, in a 100 × 6 box stretched to the tape slot. */
const LIP_PATH = (() => {
  let d = 'M0 0H100V1';
  for (let i = 10; i > 0; i -= 1) {
    const x0 = i * 10;
    d += `L${x0 - 5} 6L${x0 - 10} 1`;
  }
  return `${d}Z`;
})();

export default Loader;
