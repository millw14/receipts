'use client';
/**
 * src/intro/fx/IntroDoc.tsx — the intro as a DOCUMENT. Owner `road`. DESIGN §9.4, §9.2.
 *
 * The cards of the WebGL path are scrubbed by the Director and spend most of the page hidden, so
 * on their own they leave the story out of the accessibility tree except while a chapter is live.
 * This module is the copy as a document, server-rendered in reading order, in two forms:
 *
 *   `DocSection` (the WebGL path) — §9.4: each beat's copy is a `<section aria-labelledby=
 *       "beat-{n}-title">` INSIDE its hold chapter's spacer, so the intro has real landmarks in
 *       story order. Visually hidden; a CTA shows itself as a paper chip while it has keyboard
 *       focus. The scrubbed cards it stands for are `aria-hidden` and out of the tab order, so
 *       nothing is announced or tabbed twice.
 *   `StillLayer` (the reduced / low-end path, §9.2) — the same sections made visible: the hero
 *       over K0, the five beats, the aerial caption and the proof card, each in its window panel
 *       over its still. One layer per reduced chapter, swapped at the still's dark instant with a
 *       0.15 s opacity cross-fade: no transforms, nothing scroll-linked.
 *
 * `SkipLink` is the first tab stop of both: "Skip intro → Open the app" → `#open-app` (§9.4).
 *
 * Every string comes from copy.ts. Nothing here runs per frame, except a focused link's seat on
 * its card's button (desktop, `seatOnCard`) for as long as it holds keyboard focus.
 */
import { useEffect, useRef, type CSSProperties, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { PaperButton } from '@/design/PaperButton';
import { LEDGER_LEAN_PATH } from '@/design/tokens';
import type { ChapterId } from '@/stage/types';
import { AERIAL, B1, B2, B3, B4, B5, HERO, LOADER, SPIKE, fill, inlineRuns, plainText, type BeatCopy } from '@/intro/copy';
import { ExampleTag } from '@/intro/ExampleTag';
import { EXAMPLE_TAG, lineValue, quotesExample, type BeatValues } from '@/intro/fx/introCopy';
import { EXAMPLE_SOURCE } from '@/stage/kit/example';
import { SHORT_LANDSCAPE_MQ, TOUCH_MQ } from '@/intro/gate';
import { useRowFit } from '@/intro/rowFit';

// ---------------------------------------------------------------------------
// shared
// ---------------------------------------------------------------------------

/** The beat each hold chapter carries (desktop ids; the reduced ladder reuses them). */
export const DOC_BEATS: Readonly<Partial<Record<ChapterId, BeatCopy>>> = { '1b': B1, '2b': B2, '3b': B3, '4b': B4, '5b': B5 };
/** The panel each reduced chapter's card prints on (its window state's paper side). */
const SIDE: Readonly<Partial<Record<ChapterId, 'L' | 'R'>>> = { '1b': 'R', '2b': 'L', '3b': 'R', '4b': 'L', '5b': 'L', '7b': 'L' };

interface Cta { label: string; href: string; handoff: boolean; external: boolean }

function ctaOf(b: BeatCopy, featuredId: string | null): Cta {
  if (b.cta.handoff) return { label: b.cta.label, href: '/app', handoff: true, external: false };
  if (b.cta.fallback && !featuredId) return { label: b.cta.fallback.label, href: b.cta.fallback.href, handoff: b.cta.fallback.href === '/app', external: false };
  return { label: b.cta.label, href: fill(b.cta.href ?? '/app', { featuredId: featuredId ?? '' }), handoff: false, external: false };
}

function Runs({ s }: { s: string }) {
  return (
    <>
      {inlineRuns(s).map((r, i) => (r.t === 'strong' ? <strong key={i}>{r.s}</strong>
        : r.t === 'em' ? <em key={i}>{r.s}</em>
          : r.t === 'code' ? <code key={i}>{r.s}</code>
            : <span key={i}>{r.s}</span>))}
    </>
  );
}

/** The skip link's target (§9.4, §4.16): the nav card's primary button. */
export const OPEN_APP_SEL = '#open-app a, #open-app button';

/**
 * Whether the reader can see `el` (a focus target): rendered visible, not inert, with a box that
 * is at least partly on screen. The nav card hides its button (`visibility: hidden`, the card
 * translated above the viewport) until the loader cues it in; focus on it then went nowhere.
 */
export function shownForFocus(el: HTMLElement): boolean {
  if (el.closest('[inert]')) return false;
  if (getComputedStyle(el).visibility !== 'visible') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

/** How long a skip waits for its target to show (the stage's first frame on a slow phone). */
export const LAND_WAIT_MS = 20000;

/**
 * On `<html>` for the instant `landOnOpenApp` moves focus. Handoff's intent prefetch lets that
 * focus pass (the reader did not move it): the button's press prefetches `/app`, so a reader who
 * lands and reads on gets no "preloaded but not used" warnings for /app's CSS and font.
 */
export const LANDING_ATTR = 'data-r-landing';

/**
 * r19 (intro19): land keyboard focus on `#open-app` once the reader can see it — at once when the
 * nav card is up (after the loader, mid-story), else on the first frame the loader's ending brings
 * it in. The ring is drawn even after a pointer press (`focusVisible`), so the reader sees where
 * the skip landed. A reader who moves focus elsewhere while waiting keeps it. Returns a cancel.
 */
export function landOnOpenApp(): () => void {
  const from = document.activeElement;
  const t0 = performance.now();
  let raf = 0;
  const land = (): boolean => {
    const btn = document.querySelector<HTMLElement>(OPEN_APP_SEL);
    if (!btn || !shownForFocus(btn)) return false;
    const html = document.documentElement;
    html.setAttribute(LANDING_ATTR, '');
    try {
      btn.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    } finally {
      html.removeAttribute(LANDING_ATTR);
    }
    return true;
  };
  const tick = () => {
    raf = 0;
    const a = document.activeElement;
    if (a && a !== from && a !== document.body) return;
    if (land() || performance.now() - t0 > LAND_WAIT_MS) return;
    raf = requestAnimationFrame(tick);
  };
  if (!land()) raf = requestAnimationFrame(tick);
  return () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
}

function focusOpenApp(e: MouseEvent<HTMLAnchorElement>): void {
  const target = document.querySelector<HTMLElement>(OPEN_APP_SEL);
  if (!target) return; // no script yet: the browser follows the hash
  e.preventDefault();
  target.focus();
}

/**
 * §9.4: the first tab stop. Visually hidden until focused. Its target is `#open-app`; on the live
 * intro the press goes to `onSkip` (IntroExperience), which ends the loader at once and lands focus
 * on the nav card's button once it shows (`landOnOpenApp`). Without it (the stills document, whose
 * nav is always in) the press focuses the button directly.
 */
export function SkipLink({ onSkip }: { onSkip?: () => void } = {}) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!onSkip) { focusOpenApp(e); return; }
    e.preventDefault();
    onSkip();
  };
  return (
    <a className="r-skip" href="#open-app" onClick={onClick}>
      {LOADER.skip}
    </a>
  );
}

// ---------------------------------------------------------------------------
// the WebGL path: one hidden section per hold chapter
// ---------------------------------------------------------------------------

export interface DocSectionProps {
  chapter: ChapterId;
  values: BeatValues;
  featuredId: string | null;
  /** A CTA in this section took keyboard focus: show the reader the chapter it belongs to. */
  onFocusChapter?: (ch: ChapterId) => void;
}

/**
 * The card's own CTA a section's link stands in for (desktop): the beat card's button, or the proof
 * card's. Null for a chapter with no card CTA.
 */
export function seatOf(chapter: ChapterId): string | null {
  const b = DOC_BEATS[chapter];
  if (b) return `[data-r-vis] .r-bc[data-beat="${b.n}"] .r-bc-cta .btn`;
  if (chapter === '7b') return '[data-r-vis] .r-spike .r-spike-cta';
  return null;
}
/** The seat is the desktop's only: below 1240 the pill clears the band (ERRATA 2026-12-05 01:10). */
export const SEAT_MQ = '(min-width: 1240px)';
/** How long a focused link waits, unseen, for its card's button to come on screen (the chapter's blink). */
export const SEAT_WAIT_MS = 900;

/**
 * r17 a11y polish: on the desktop a section's focused link sits ON its card's own button, with
 * that button's box, and shows only the focus ring (DESIGN §9.4: 2 px ink at 2 px), so Tab lands
 * on the card the reader sees, not on a second "Write a call" chip at the window's bottom-left. It
 * follows the button each frame while it has focus (the card rides its chapter), waits unseen
 * through the jump that brings the chapter on screen, and falls back to the chip if the button
 * never shows. Runs only while a link has focus; nothing here runs per frame otherwise.
 */
function seatOnCard(link: HTMLElement, sel: string): () => void {
  const wide = window.matchMedia(SEAT_MQ);
  const t0 = performance.now();
  let raf = 0;
  let key = '';
  const set = (state: 'on' | 'wait' | null, r?: DOMRect) => {
    const next = state === 'on' && r ? `${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}` : state ?? '';
    if (next === key) return;
    key = next;
    if (state === 'on' && r) {
      link.style.setProperty('--seat-x', `${r.left.toFixed(1)}px`);
      link.style.setProperty('--seat-y', `${r.top.toFixed(1)}px`);
      link.style.setProperty('--seat-w', `${r.width.toFixed(1)}px`);
      link.style.setProperty('--seat-h', `${r.height.toFixed(1)}px`);
    }
    if (state) link.dataset.seat = state; else delete link.dataset.seat;
  };
  const tick = () => {
    raf = window.requestAnimationFrame(tick);
    if (!wide.matches) { set(null); return; }
    const btn = document.querySelector<HTMLElement>(sel);
    const r = btn?.getBoundingClientRect();
    const shown = !!btn && !!r && r.width > 1 && r.height > 1 && r.top >= 0 && r.left >= 0
      && r.bottom <= window.innerHeight && r.right <= window.innerWidth && getComputedStyle(btn).visibility === 'visible';
    if (shown) set('on', r);
    else set(performance.now() - t0 < SEAT_WAIT_MS ? 'wait' : null);
  };
  tick();
  return () => {
    window.cancelAnimationFrame(raf);
    set(null);
    for (const k of ['--seat-x', '--seat-y', '--seat-w', '--seat-h']) link.style.removeProperty(k);
  };
}

/** The section for `chapter`'s spacer, or null when that chapter carries no copy of its own. */
export function DocSection({ chapter, values, featuredId, onFocusChapter }: DocSectionProps) {
  const seated = useRef<(() => void) | null>(null);
  useEffect(() => () => { seated.current?.(); seated.current = null; }, []);
  const seatSel = seatOf(chapter);
  const onFocus = (e: FocusEvent<HTMLElement>) => {
    if (!(e.target instanceof HTMLAnchorElement)) return;
    onFocusChapter?.(chapter);
    seated.current?.();
    seated.current = seatSel ? seatOnCard(e.target, seatSel) : null;
  };
  const onBlur = () => { seated.current?.(); seated.current = null; };
  const b = DOC_BEATS[chapter];
  if (b) {
    const cta = ctaOf(b, featuredId);
    return (
      <section className="r-doc" aria-labelledby={`beat-${b.n}-title`} onFocus={onFocus} onBlur={onBlur}>
        <p className="r-doc-sr">{b.eyebrow}</p>
        <h2 id={`beat-${b.n}-title`} className="r-doc-sr">{b.title.join(' ')}</h2>
        <p className="r-doc-sr">{b.body}</p>
        {quotesExample(b, values.src === EXAMPLE_SOURCE) ? <p className="r-doc-sr">{EXAMPLE_TAG}</p> : null}
        <ul className="r-doc-sr">
          {b.lines.map((l) => <li key={l.label}>{`${l.label}: ${lineValue(l.value, values)}`}</li>)}
        </ul>
        <p className="r-doc-cta" data-rcpt-handoff={cta.handoff ? '' : undefined}>
          <Link href={cta.href} prefetch={false}>{cta.label}</Link>
        </p>
      </section>
    );
  }
  if (chapter === '6h') {
    return (
      <section className="r-doc" aria-labelledby="aerial-title">
        <h2 id="aerial-title" className="r-doc-sr">{AERIAL.line1}</h2>
        <p className="r-doc-sr">{AERIAL.line2}</p>
        <p className="r-doc-sr">{AERIAL.line3}</p>
      </section>
    );
  }
  if (chapter === '7b') {
    return (
      <section className="r-doc" aria-labelledby="proof-title" onFocus={onFocus} onBlur={onBlur}>
        <p className="r-doc-sr">{SPIKE_EYEBROW}</p>
        <h2 id="proof-title" className="r-doc-sr">{SPIKE.title.join(' ')}</h2>
        <p className="r-doc-sr"><Runs s={SPIKE.body} /></p>
        <ul className="r-doc-sr">
          {SPIKE.lines.map((l) => <li key={l.label}>{`${l.label}: ${l.value}`}</li>)}
        </ul>
        <p className="r-doc-cta">
          <a href={LEDGER_LEAN_PATH} target="_blank" rel="noreferrer">{SPIKE.cta}</a>
        </p>
      </section>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// the stills path: the same document, visible, one layer per reduced chapter
// ---------------------------------------------------------------------------

/**
 * The hand's turn mark beside the short-landscape hint: a phone stood upright and the curl that
 * turns it, two strokes in §6's hand (round caps, a visible overshoot), drawn in the Caller's ink.
 */
const TURN_MARK = [
  'M8.3 5.4C8.1 9.8 8.3 14.3 8.1 18.7C10.4 18.8 12.6 18.6 14.9 18.8C15 14.3 14.8 9.9 15 5.3C12.8 5.2 10.5 5.4 8.1 5.5',
  'M17.4 5.9C20.6 8.1 21.6 12.3 19.8 15.9',
  'M17.3 13.9C18.2 14.6 19 15.3 19.9 16C20.4 15 21 14 21.5 13',
] as const;

function StillHero({ turn }: { turn?: string }) {
  const sub = /^(.+?[.!?])\s+(.+)$/.exec(HERO.subline);
  const cue = HERO.cue.replace(/\s*↓\s*$/, '');
  return (
    <section className="r-rd-hero" aria-labelledby="hero-title">
      <div className="r-hero" data-in="1" data-scrolled="1">
        <div className="r-hero-ride">
          <div className="r-hero-block">
            <h1 className="r-hero-h1" id="hero-title">
              <span className="r-hero-title r-rd-title" aria-hidden="true">{HERO.title}</span>
              <span className="r-sr">{`${HERO.title} ${HERO.line2}`}</span>
            </h1>
            <p className="r-hero-l2" aria-hidden="true"><span className="r-hero-l2-main">{HERO.line2}</span></p>
          </div>
          <div className="r-hero-side">
            <div>
              <p className="r-hero-sub">
                {sub ? (<><span className="r-hero-sub-l">{sub[1]}</span>{' '}<span className="r-hero-sub-l">{sub[2]}</span></>) : HERO.subline}
              </p>
              {/* ERRATA 2026-12-05 10:40: a phone held sideways is served the stills; the Caller
                  notes in the margin, in his ink, that the story is whole the other way up. */}
              {turn ? (
                <p className="r-rd-turn" data-r-turn="">
                  <svg className="r-rd-turn-ico" viewBox="0 0 24 24" aria-hidden="true">
                    {TURN_MARK.map((d) => <path key={d} d={d} />)}
                  </svg>
                  <span>{turn}</span>
                </p>
              ) : null}
              <p className="r-hero-cue"><span>{cue}</span></p>
            </div>
          </div>
        </div>
      </div>
      <p className="r-hero-strap" data-in="1"><span>{HERO.strap}</span></p>
    </section>
  );
}

/**
 * The proof card's eyebrow as the beats' are printed here: the circled numeral, then the phrase.
 * SPIKE's copy carries only the phrase (SpikeCard and the band draw the ⑥ as a glyph), so the K7
 * still printed "don't trust. verify." with no numeral beside ① to ⑤ (a18-k7-stills-numeral).
 */
const SPIKE_EYEBROW = `⑥ ${SPIKE.eyebrow}`;

function StillCard({ side, eyebrow, title, titleId, body, lines, cta, example }: {
  side: 'L' | 'R'; eyebrow: string; title: readonly string[]; titleId: string; body: string;
  lines: ReadonlyArray<{ label: string; value: string }>; cta: Cta;
  /** ERRATA 04:30: `EXAMPLE · {date}` when the rows quote the example call. */
  example?: string;
}) {
  const n = Math.max(...title.map((t) => t.length));
  const linesRef = useRef<HTMLUListElement>(null);
  useRowFit(linesRef, '.r-rd-row', true);
  return (
    <section className="r-rd-card" data-side={side} aria-labelledby={titleId}>
      <div className="r-rd-slot" aria-hidden="true" />
      <div className="r-rd-paper">
        <p className="r-rd-eyebrow">{eyebrow}</p>
        <h2 id={titleId} className="r-rd-h2" style={{ '--n': n } as CSSProperties}>
          {title.map((t, i) => <span key={i} className="r-rd-tl"><Stop s={t} /></span>)}
        </h2>
        <p className="r-rd-body"><Runs s={body} /></p>
        {example ? <p className="r-rd-ex"><ExampleTag tag={example} /></p> : null}
        <ul ref={linesRef} className="r-rd-lines" data-example={example ? '' : undefined}>
          {lines.map((l) => (
            <li key={l.label} className="r-rd-row">
              <span>{l.label}</span><span className="r-rd-lead" aria-hidden="true" /><StillValue v={l.value} />
            </li>
          ))}
        </ul>
        <div className="r-rd-cta" data-rcpt-handoff={cta.handoff ? '' : undefined}>
          <PaperButton label={cta.label} variant="secondary" href={cta.href} external={cta.external} />
        </div>
      </div>
    </section>
  );
}

/** A Doto line's closing period as the §7.13 `.r-dp` square: Doto's own '.' is a plus-shaped dot cluster. */
/**
 * A row's value as the motion card prints it. The slot's groups are split by U+2009 THIN SPACE,
 * as DotoNum prints a grouped number below 32 px on the scrubbed cards, the bands and the HUD
 * (ERRATA 2026-12-03 19:11), so the reduced stills read '312 447 901' like every other surface
 * (introO r6; they read '312,447,901'). A screen reader still gets the comma form, as DotoNum's.
 */
export function StillValue({ v }: { v: string }) {
  if (!/\d,\d{3}/.test(v)) return <span>{v}</span>;
  return (
    <span>
      <span aria-hidden="true">{v.replace(/(\d),(?=\d{3}(?!\d))/g, '$1\u2009')}</span>
      <span className="r-sr">{v}</span>
    </span>
  );
}

function Stop({ s }: { s: string }) {
  return s.endsWith('.') ? <>{s.slice(0, -1)}<span className="r-dp" aria-hidden="true" /></> : <>{s}</>;
}

function StillAerial() {
  return (
    <section className="r-rd-aerial" aria-labelledby="aerial-title">
      <h2 id="aerial-title" className="r-rd-ac1"><Stop s={AERIAL.line1} /></h2>
      <p className="r-rd-ac2">
        {AERIAL.outcomes.map((o, i) => (
          <span key={o.label}>
            {i > 0 ? ' · ' : null}
            <i className="r-rd-sw" data-tone={o.tone} aria-hidden="true" />
            {o.label}
          </span>
        ))}
      </p>
      <p className="r-rd-ac3">{AERIAL.line3}</p>
    </section>
  );
}

export interface StillLayerProps {
  chapter: ChapterId;
  values: BeatValues;
  featuredId: string | null;
  /** The chapter on screen: its layer is the visible one. */
  live: ChapterId;
  /** A control in a hidden layer took focus (keyboard): scroll the reader to its chapter. */
  onFocusChapter: (ch: ChapterId) => void;
  /** The hero's short-landscape hint (ERRATA 2026-12-05 10:40), when the gate sent a phone held sideways here. */
  turn?: string;
}

/** The spacer content for one reduced chapter: its layer, or null for a chapter with no copy. */
export function StillLayer({ chapter, values, featuredId, live, onFocusChapter, turn }: StillLayerProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const b = DOC_BEATS[chapter];
  let inner: ReactNode = null;
  if (chapter === 'H') inner = <StillHero turn={turn} />;
  else if (b) {
    inner = (
      <StillCard
        side={SIDE[chapter] ?? 'L'} eyebrow={b.eyebrow} title={b.title} titleId={`beat-${b.n}-title`} body={b.body}
        lines={b.lines.map((l) => ({ label: l.label, value: lineValue(l.value, values) }))} cta={ctaOf(b, featuredId)}
        example={quotesExample(b, values.src === EXAMPLE_SOURCE) ? EXAMPLE_TAG : undefined}
      />
    );
  } else if (chapter === '6h') inner = <StillAerial />;
  else if (chapter === '7b') {
    inner = (
      <StillCard
        side="L" eyebrow={SPIKE_EYEBROW} title={SPIKE.title} titleId="proof-title" body={SPIKE.body}
        lines={SPIKE.lines} cta={{ label: SPIKE.cta, href: LEDGER_LEAN_PATH, handoff: false, external: true }}
      />
    );
  }
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onIn = () => { if (el.dataset.live === undefined) onFocusChapter(chapter); };
    el.addEventListener('focusin', onIn);
    return () => el.removeEventListener('focusin', onIn);
  }, [chapter, onFocusChapter]);
  if (!inner) return null;
  return (
    <div ref={ref} className="r-rd-layer" data-ch={chapter} data-live={live === chapter ? '' : undefined}>
      {inner}
    </div>
  );
}

/** For tests and the dev harness: the plain text the stills document prints, in order. */
export function stillsDocText(values: BeatValues): string[] {
  const out: string[] = [HERO.title, HERO.line2, HERO.subline];
  for (const b of [B1, B2, B3, B4, B5]) {
    out.push(b.eyebrow, b.title.join(' '), b.body, ...(quotesExample(b, values.src === EXAMPLE_SOURCE) ? [EXAMPLE_TAG] : []), ...b.lines.map((l) => `${l.label} ${lineValue(l.value, values)}`));
  }
  out.push(AERIAL.line1, AERIAL.line3, SPIKE.title.join(' '), plainText(SPIKE.body));
  return out;
}

// ---------------------------------------------------------------------------
// CSS (one block for both forms)
// ---------------------------------------------------------------------------

/**
 * The document's hidden copy is clipped to nothing (clip-path inset 50 %, 1 px tall) but its text
 * still LAYS OUT: a 1 px-wide nowrap box at margin −1 px put its glyph boxes at x −1 and far past
 * the right edge on a phone. It hangs from its section's top-left at the section's width and
 * wraps, so every glyph box of a hidden line sits inside the screen (ERRATA 2026-12-04 19:45,
 * mobile bands: no DOM text glyph outside the viewport at 360).
 */
export const DOC_CSS = `
.r-skip{position:fixed;left:16px;top:12px;z-index:90;padding:10px 14px;background:var(--r-paper-hi);color:var(--r-ink);
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:13px;letter-spacing:.06em;text-transform:uppercase;
  border:1px solid var(--r-ink);box-shadow:3px 3px 0 rgb(34 29 43 / .12);text-decoration:none;
  transform:translateY(calc(-100% - 24px))}
.r-skip:focus,.r-skip:focus-visible{transform:none;outline:2px solid var(--r-ink);outline-offset:2px}
.r-doc{position:relative;height:0;overflow:visible}
.r-doc-sr,.r-doc-cta a{position:absolute;left:0;top:0;width:100%;height:1px;margin:0;padding:0;overflow:hidden;clip-path:inset(50%);white-space:normal;border:0}
.r-doc-cta{margin:0}
.r-doc-cta a:focus-visible{position:fixed;left:24px;top:auto;bottom:24px;width:auto;height:auto;white-space:nowrap;margin:0;clip-path:none;overflow:visible;z-index:40;
  padding:12px 16px;background:var(--r-paper-hi);color:var(--r-ink);border:1px solid var(--r-ink);box-shadow:3px 3px 0 rgb(34 29 43 / .12);
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:13px;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;
  outline:2px solid var(--r-ink);outline-offset:2px;pointer-events:auto}
/* Below 1240 the open band is the hole's bottom inset (--r-win-b) and prints the same CTA at its
   own bottom-left: the focused pill rides 12 px above the band's edge instead of over its button.
   ERRATA 2026-12-05 01:10: above the HIGHER of the hole's bottom and the open band's full height
   (--r-band-b, IntroExperience's mobile frame), so through the dive (1a), where a band feeds up
   while the hole's edge has not followed it yet, the ring never lands on the band's type. */
@media (max-width:1239.98px){.r-doc-cta a:focus-visible{bottom:calc(max(var(--r-win-b, 0px), var(--r-band-b, 0px)) + 12px)}}
/* r17: on the desktop the focused link sits on its card's own button (seatOnCard) and shows only
   the ring; unseen while it waits for the chapter's jump to bring the card on screen. */
@media (min-width:1240px){
  .r-doc-cta a:focus-visible[data-seat="on"]{left:var(--seat-x);top:var(--seat-y);bottom:auto;width:var(--seat-w);height:var(--seat-h);
    padding:0;background:transparent;color:transparent;border-color:transparent;box-shadow:none;overflow:hidden}
  .r-doc-cta a:focus-visible[data-seat="wait"]{opacity:0}
}

/* ---- the stills path (§9.2) ---- */
.r-rd-layer{position:fixed;inset:0;z-index:12;pointer-events:none;opacity:0;transition:opacity .15s linear}
.r-rd-layer[data-live]{opacity:1}
.r-rd-layer[data-live] :is(a,button){pointer-events:auto}
/* ERRATA 14:55: below 1240 px the 7b panel yields to the manifesto tape (IntroRoot's stills path). */
@media (max-width:1239.98px){.r-rd-layer[data-live][data-yield]{opacity:0;visibility:hidden;transition:opacity .15s linear,visibility 0s linear .15s}
  .r-rd-layer[data-yield] :is(a,button){pointer-events:none}}
.r-rd-hero .r-hero{z-index:auto}
.r-rd-title{font-variation-settings:"ROND" 40;font-weight:850}
.r-rd-card{--pu:min(var(--r-u), calc(40 * var(--r-hole-cell) / 640));position:absolute;top:calc(7 * var(--r-hole-cell));
  width:calc(560 * var(--pu));color:var(--r-ink)}
.r-rd-card[data-side="L"]{left:calc(40 * var(--pu))}
.r-rd-card[data-side="R"]{right:calc(40 * var(--pu))}
.r-rd-slot{position:absolute;top:0;left:calc(-12 * var(--pu));right:calc(-12 * var(--pu));height:calc(10 * var(--r-u));background:var(--r-violet-deep)}
.r-rd-paper{position:relative;margin-top:calc(10 * var(--r-u) - 1px);padding:calc(28 * var(--r-u)) calc(24 * var(--pu)) calc(40 * var(--r-u));
  background:var(--r-paper-hi);filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10));--tooth:calc(8 * var(--r-u));
  -webkit-mask:linear-gradient(#000,#000) top/100% calc(100% - var(--tooth) / 2 + 1px) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--tooth) calc(var(--tooth) / 2) repeat-x;
  mask:linear-gradient(#000,#000) top/100% calc(100% - var(--tooth) / 2 + 1px) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--tooth) calc(var(--tooth) / 2) repeat-x}
.r-rd-eyebrow{margin:0;font-family:var(--r-ff-hand),cursive;font-size:var(--r-fs-eyebrow);line-height:1.05;color:var(--r-violet);rotate:-2deg;transform-origin:0 60%}
.r-rd-h2{margin:calc(16 * var(--r-u)) 0 0;font-family:var(--r-ff-doto),ui-monospace,monospace;font-weight:820;font-variation-settings:"ROND" 0;
  --fit:calc(512 * var(--pu) / (0.62 * var(--n)));font-size:max(min(var(--r-fs-beat-title),var(--fit)),40px);line-height:.96;letter-spacing:-.01em}
.r-rd-tl{display:block;white-space:nowrap}
.r-rd-body{margin:calc(24 * var(--r-u)) 0 0;font-family:var(--r-ff-news),Georgia,serif;font-size:min(var(--r-fs-body),max(calc(24 * var(--pu)),16px));
  line-height:1.3;color:var(--r-ink-2);text-wrap:pretty}
.r-rd-body code{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:.82em}
.r-rd-lines{margin:calc(20 * var(--r-u)) 0 0;padding:0;list-style:none;font-family:var(--r-ff-mono),ui-monospace,monospace;
  font-size:var(--r-fs-receipt);line-height:1.71;letter-spacing:.04em;font-variant-numeric:tabular-nums}
.r-rd-row{display:flex;align-items:baseline;gap:.6em;white-space:nowrap}
.r-rd-lines[data-cond]{font-variation-settings:"wdth" 81.25}
.r-rd-lines[data-wrap] .r-rd-row{flex-wrap:wrap}
.r-rd-lines[data-wrap] .r-rd-row > :last-child{margin-left:auto}
/* StillValue's comma form for a screen reader: pinned to the paper's corner, so its 1 px nowrap box
   does not hang its glyphs past the row's end (and the viewport's, on a phone). */
.r-rd-row .r-sr{left:0;top:0}
/* ERRATA 04:30: the rows of a card that quotes the example call are captioned EXAMPLE + its date. */
.r-rd-ex{margin:calc(20 * var(--r-u)) 0 0;line-height:1}
.r-rd-ex + .r-rd-lines{margin-top:calc(4 * var(--r-u))}
.r-rd-lead{flex:1;align-self:stretch;min-width:1em;opacity:.75;
  background:radial-gradient(circle,var(--r-ink-3) calc(0.75 * var(--r-u) + .35px),transparent calc(0.75 * var(--r-u) + .6px)) 0 calc(100% - .45em)/calc(4 * var(--r-u) + 1px) 3px repeat-x}
.r-rd-cta{margin-top:calc(28 * var(--r-u));--r-k:max(var(--r-u), calc(40px / 48))}
.r-rd-cta .btn{white-space:nowrap}
.r-rd-aerial{position:absolute;left:calc(var(--r-win-l) + 48 * var(--r-u));bottom:calc(var(--r-win-b) + 48 * var(--r-u));
  width:calc(420 * var(--r-u));min-width:300px;padding:calc(20 * var(--r-u)) calc(24 * var(--r-u));background:var(--r-paper-hi);
  border:1px solid var(--r-hair);box-shadow:4px 4px 0 rgb(34 29 43 / .10);color:var(--r-ink)}
.r-rd-ac1{margin:0;font-family:var(--r-ff-doto),ui-monospace,monospace;font-weight:820;font-size:var(--r-fs-caption);line-height:1.2}
.r-rd-ac2,.r-rd-ac3{margin:calc(12 * var(--r-u)) 0 0;font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.04em;line-height:1.5}
.r-rd-ac3{color:var(--r-ink-3)}
.r-rd-sw{display:inline-block;width:calc(10 * var(--r-u));min-width:8px;aspect-ratio:1;margin-right:.4em;vertical-align:-.05em}
.r-rd-sw[data-tone="long"]{background:var(--r-stamp-long,#0E6B45)}
.r-rd-sw[data-tone="short"]{background:var(--r-stamp-short,#B5301C)}
.r-rd-sw[data-tone="void"]{background:var(--r-stamp-void,#2B2633)}
.r-rd-sw[data-tone="violet"]{background:var(--r-stamp-violet,#443493)}
@media (max-width: 1239.98px){
  .r-rd-card{--pu:var(--r-um);left:16px !important;right:16px !important;width:auto;top:auto;bottom:16px}
  .r-rd-h2{font-size:var(--r-fs-beat-title)}
  .r-rd-aerial{left:16px;right:16px;width:auto;bottom:16px}
}
/* ---- a phone held sideways (ERRATA 2026-12-05 10:40, gate.ts SHORT_LANDSCAPE_MQ) ----------
   The hero's paper band is the top 52 % (paperWindow MOBILE_HERO_TOP_SHORT): the headline and
   line 2 on the left, the subline beside them, and on the band's last line the Caller's margin
   note (the hint, his hand and ink, the eyebrows' voice) with the cue at the right, the window's
   caption. The cards are MobileBand's landscape sheet: the eyebrow and title on the left, the
   receipt lines and the CTA on the right. The body leaves the sheet but not the page: it is
   clipped to nothing the way .sr-only is, so a screen reader still reads it (this path has no
   other copy of it; display:none would take it out of the accessibility tree). */
.r-rd-turn{display:flex;align-items:center;gap:.3em;margin:0;font-family:var(--r-ff-hand),cursive;font-size:var(--r-fs-eyebrow);
  line-height:1;color:var(--r-violet);white-space:nowrap;rotate:-2deg;transform-origin:0 60%}
.r-rd-turn-ico{flex:none;width:1.1em;height:1.1em;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
@media ${SHORT_LANDSCAPE_MQ}{
  .r-rd-hero .r-hero{--r-fs-hero-title:clamp(40px,12vh,52px);--r-fs-hero-italic:clamp(20px,6vh,26px);--r-fs-subline:15px}
  .r-rd-hero .r-hero-ride{left:24px;right:24px;height:calc(52% - 48px);padding:14px 0 12px;display:grid;
    grid-template-columns:auto minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"b s" "t c";column-gap:clamp(24px,5vw,48px);row-gap:6px}
  .r-rd-hero .r-hero-side,.r-rd-hero .r-hero-side > div{display:contents}
  .r-rd-hero .r-hero-block{grid-area:b}
  .r-rd-hero .r-hero-l2{margin-top:.25em}
  .r-rd-hero .r-hero-sub{grid-area:s;align-self:start;max-width:30em;padding-top:.35em;line-height:1.3}
  /* No track of its own: the note runs on under the subline's column, which the cue keeps clear. */
  .r-rd-turn{grid-area:t;align-self:end;width:0;overflow:visible}
  .r-rd-hero .r-hero-cue{grid-area:c;justify-self:end;align-self:end;margin:0;padding:0}
  .r-rd-card{bottom:12px}
  .r-rd-slot{height:8px}
  .r-rd-paper{margin-top:7px;padding:12px 20px 16px;display:grid;grid-template-columns:auto minmax(0,1fr);
    grid-template-areas:"eb ln" "ti ln" "ti ct";grid-template-rows:auto auto 1fr;column-gap:clamp(24px,5vw,48px);align-items:start}
  .r-rd-eyebrow{grid-area:eb}
  .r-rd-h2{grid-area:ti;margin-top:8px}
  .r-rd-body{position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
  .r-rd-lines{grid-area:ln;margin-top:0}
  .r-rd-paper:has(.r-rd-ex){grid-template-areas:"eb ex" "ti ln" "ti ct"}
  .r-rd-ex{grid-area:ex;margin-top:0;align-self:end}
  .r-rd-ex + .r-rd-lines{margin-top:4px}
  .r-rd-cta{grid-area:ct;margin-top:10px}
  .r-rd-aerial{bottom:12px}
  /* Past the ladder the plies, the FAQ and the footer are documents on the mobile artboard in
     --r-um, which a 375 px height bounds to 0.44 px: a 159 px column centred in 667. Sideways
     they are set at the 390 artboard's own scale, its 358 px column. */
  [data-r-stills-path] :is(.r-plies,.r-faq,.r-foot){--r-um:1px}
}
/* A short desktop window (ERRATA 2026-12-06 01:55) is served these stills without the hint (a
   mouse, no phone to turn), so the band's last line holds only the cue, and the headline row sat on
   top with the hint's ~90 px of bare paper under it at 1200 x 480 (introR checker r1). Without
   touch the headline row is centred in the band above the cue; on touch it stays at the top, the
   hint's line under it, as the phone was art-passed. Read from the media, never from the hint's
   render, which a phone only gets after hydration: no frame of it moves the headline. */
@media ${SHORT_LANDSCAPE_MQ}{
  .r-rd-hero .r-hero-ride{grid-template-rows:minmax(0,1fr) auto minmax(0,1fr) auto;grid-template-areas:". ." "b s" ". ." "t c"}
}
@media ${SHORT_LANDSCAPE_MQ} and ${TOUCH_MQ}{
  .r-rd-hero .r-hero-ride{grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"b s" "t c"}
}
`;
