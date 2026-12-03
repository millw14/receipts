'use client';
/**
 * src/intro/MobileBand.tsx — the beat band of the mobile artboard. Owner `mobile`.
 * DESIGN §9.1 "Beat bands", §4.5–4.9 (copy), §5.9 (mobile type roles), §3.6 (Director).
 *
 * WHAT IT IS. A full-width `--r-paper-hi` band pinned flush to the bottom of the viewport,
 * with a 1 px `--r-hair` top edge serrated at an 8 px period and 4 px depth. It carries one
 * beat: eyebrow, a two-line Doto title, at most two body lines, ONE receipt line (or, in
 * B1 and B5, the composer field / copy ticket that stands in for it) and one CTA, with the
 * marginalia reduced to one line of Nanum Pen in `--r-graphite`. Height ≤ 40 % of the
 * viewport.
 *
 * HOW IT FIRES. `Director.toggle(trigger, on, off)` — on chapter ENTER, never on a scroll
 * threshold (§9.1: a "band top crosses 100 %" threshold cannot fire on a pinned element).
 * `on` and `off` flip ONE attribute, `data-open`, on the band's own element; every
 * movement is a CSS transition keyed off it, time-based, 1.4 s, and `off` runs the same
 * transitions back. Nothing here sets React state: a band costs 0 React commits to open or
 * close, which is what keeps §3.6's budget (≤ 14 per mobile pass, ≤ 8 reduced).
 *
 * THE HOLE. The live band height IS the mobile hole's bottom inset (§9.1's table, "read
 * from the element each frame"). `readMobileBandInset()` is that read: the PaperWindow
 * (domA) calls it from its `insets()`; see REQUESTS [to-domA].
 *
 * REDUCED MOTION (§9.2 "Content"). The headline appears already burnt with a 0.2 s fade,
 * the stamp lands without slam or travel, typed text is complete at once. Keyed off
 * `data-motion="reduced"`, set once from `useReducedMotion()` (OS setting or `?reduced=1`),
 * and off the media feature directly, so it holds even before hydration.
 */
import { useEffect, useId, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Burn } from '@/design/Burn';
import { Hand } from '@/design/Hand';
import { PaperButton } from '@/design/PaperButton';
import { StampMark } from '@/design/StampMark';
import { Glyph } from '@/design/glyphs/Glyph';
import type { GlyphName } from '@/design/glyphs/Glyph';
import { HANDOFF_KEY } from '@/design/tokens';
import type { ChapterId } from '@/stage/types';
import { getDirector } from './director';
import { useReducedMotion } from './gate';

// ---------------------------------------------------------------------------
// the contract (BUILD-PLAN §4)
// ---------------------------------------------------------------------------

/*
 * `BeatCardProps` is domB's (BUILD-PLAN §4) and has not landed in a module this file can
 * import, so it is MIRRORED here field for field and structurally identical: a domB value
 * passes straight in. REQUESTS [to-domB] asks for it to be exported so this mirror can be
 * deleted. `bodyShort` is the one addition, optional, and filed in the same line: §9.1
 * allows two body lines and four of the five §4 bodies run to four or five at 390 px.
 */
export type ReceiptLine = { label: string; value: string };

export interface BeatCardProps {
  n: 1 | 2 | 3 | 4 | 5 | 6;
  side: 'L' | 'R';
  chapterIn: ChapterId;
  chapterHold: ChapterId;
  eyebrow: string;
  title: [string, string?];
  body: string;
  lines: [ReceiptLine, ReceiptLine];
  cta: {
    label: string;
    href?: string;
    handoff?: boolean;
    featuredId?: string | null;
    fallback?: { label: string; href?: string; handoff?: boolean };
  };
  marginalia?: { text: string; anchor: string };
  children?: ReactNode;
  /** Mobile only: the band's two-line body. Absent → the body's lead sentence(s). */
  bodyShort?: string;
}

export interface MobileBandProps {
  beat: BeatCardProps;
  /** The chapter whose ENTER opens the band; leaving it closes the band. */
  trigger: ChapterId;
}

/** §9.1: the reveal is time-based, 1.4 s. */
export const MOBILE_BAND_REVEAL_S = 1.4;
/** §9.1: the composer and the copy ticket type over 2.0 s. */
export const MOBILE_TYPE_S = 2.0;
/** When the typing starts, inside the reveal: on the receipt slot's own entrance. */
const TYPE_AT_S = 0.75;

// ---------------------------------------------------------------------------
// the hole's bottom inset
// ---------------------------------------------------------------------------

/**
 * The live bottom inset of the mobile hole, in CSS px: how far the highest band's top
 * edge (its serration peaks) sits above the viewport bottom. 0 with every band closed.
 * Transforms included — a band halfway through its 1.4 s reveal reports half its height,
 * so the hole and the camera framing follow the paper as it feeds up.
 */
export function readMobileBandInset(): number {
  if (typeof document === 'undefined') return 0;
  const h = window.innerHeight;
  let top = h;
  const els = document.querySelectorAll<HTMLElement>('[data-r-mobile-band]');
  for (let i = 0; i < els.length; i += 1) {
    const el = els[i];
    // A closed band is either translated below the viewport (full motion), or faded and
    // `visibility: hidden` in place (reduced) — the second still has a rect, so skip it.
    if (el.dataset.open !== '1' && getComputedStyle(el).visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top < top) top = r.top;
  }
  return Math.max(0, h - top);
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const CIRCLED = /^[①-⑳❶-❿]\s*/;

/**
 * The band's body: `bodyShort`, else as many WHOLE lead sentences as fit two lines (≈ 100
 * characters of Newsreader at `--r-fs-body`; the role and the column both scale with u_m,
 * so the count holds at 375, 390 and 430). A first sentence longer than that is cut at its
 * colon — the lead clause, closed with a period — rather than ellipsised mid-phrase by the
 * line clamp, which stays only as the last guard.
 */
export function bandBody(beat: Pick<BeatCardProps, 'body' | 'bodyShort'>, budget = 100): string {
  if (beat.bodyShort) return beat.bodyShort;
  const sentences = beat.body.split(/(?<=[.!?])\s+(?=[A-Z“"'‘])/);
  let out = sentences[0] ?? beat.body;
  if (out.length > budget) {
    const colon = out.lastIndexOf(':', budget);
    if (colon > 0) return `${out.slice(0, colon)}.`;
    return out;
  }
  for (let i = 1; i < sentences.length; i += 1) {
    const next = `${out} ${sentences[i]}`;
    if (next.length > budget) break;
    out = next;
  }
  return out;
}

/** A title line through `Burn`, with a final period composed as `.r-dp` (§7.13, §4.4). */
function TitleLine({ text, delay }: { text: string; delay: number }) {
  const stop = text.endsWith('.');
  const body = stop ? text.slice(0, -1) : text;
  return (
    <span className="mb-tl">
      <Burn size={40} burn={false} delay={delay}>{body}</Burn>
      {stop ? (
        <span
          className="r-dp"
          aria-hidden="true"
          style={{ '--dp-d': `${(delay + [...body].length * 0.05).toFixed(2)}s` } as CSSProperties}
        />
      ) : null}
    </span>
  );
}

function resolveCta(cta: BeatCardProps['cta']): { label: string; href: string; handoff: boolean } {
  if (cta.featuredId === null && cta.fallback) {
    const f = cta.fallback;
    return { label: f.label, href: f.href ?? '/app', handoff: !!f.handoff };
  }
  const href = cta.featuredId ? `/c/${cta.featuredId}` : cta.href ?? '/app';
  return { label: cta.label, href, handoff: !!cta.handoff };
}

function markHandoff(e: MouseEvent<HTMLElement>): void {
  void e;
  try { window.sessionStorage.setItem(HANDOFF_KEY, '1'); } catch { /* private mode: the app just deals normally */ }
}

// ---------------------------------------------------------------------------
// the band
// ---------------------------------------------------------------------------

export function MobileBand({ beat, trigger }: MobileBandProps) {
  const root = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const open = () => {
      el.removeAttribute('inert');
      el.setAttribute('data-open', '1');
    };
    const close = () => {
      el.setAttribute('data-open', '0');
      el.setAttribute('inert', '');
    };
    const off = getDirector().toggle(trigger, open, close);
    return () => { off(); close(); };
  }, [trigger]);

  const eyebrow = beat.eyebrow.replace(CIRCLED, '');
  const [l1, l2] = beat.title;
  const cta = resolveCta(beat.cta);
  const line = beat.lines[1];
  const titleId = `mb-${uid}-t`;

  return (
    <section
      ref={root}
      className="mb"
      data-r-mobile-band=""
      data-beat={beat.n}
      data-trigger={trigger}
      data-open="0"
      data-motion={reduced ? 'reduced' : 'full'}
      aria-labelledby={titleId}
      inert
    >
      <style href="rcpt-mobile-band" precedence="medium">{BAND_CSS}</style>
      <Serration id={`mb-${uid}-s`} />
      <div className="mb-sheet">
        <p className="mb-eyebrow">
          <Glyph name={`num-${beat.n}` as GlyphName} className="mb-num" />
          <span className="mb-eyebrow-t">{eyebrow}</span>
        </p>
        <h2 className="mb-title" id={titleId}>
          <span className="mb-sr">{[l1, l2].filter(Boolean).join(' ')}</span>
          <span aria-hidden="true">
            <TitleLine text={l1} delay={0.35} />
            {l2 ? <TitleLine text={l2} delay={0.45} /> : null}
          </span>
        </h2>
        <p className="mb-body">{bandBody(beat)}</p>
        {beat.children ?? (
          <p className="mb-rcpt">
            <span className="mb-rcpt-l">{line.label}</span>
            <span className="mb-rcpt-lead" aria-hidden="true" />
            <span className="mb-rcpt-v">{line.value}</span>
          </p>
        )}
        <div className="mb-cta">
          <PaperButton
            label={cta.label}
            variant={beat.n === 1 ? 'primary' : 'secondary'}
            href={cta.href}
            onClick={cta.handoff ? markHandoff : undefined}
            className="mb-btn"
          />
          {beat.marginalia ? (
            <Hand voice="caller" reveal={false} durMs={400} className="mb-hand">
              {beat.marginalia.text}
            </Hand>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** The serrated top edge: 8 px period, 4 px depth, a 1 px hair riding the teeth. */
function Serration({ id }: { id: string }) {
  return (
    <svg className="mb-serr" aria-hidden="true" focusable="false" width="100%" height="5">
      <defs>
        <pattern id={id} width="8" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 4.5 L4 0.5 L8 4.5 V5 H0 Z" style={{ fill: 'var(--r-paper-hi)' }} />
          <path d="M0 4.5 L4 0.5 L8 4.5" style={{ fill: 'none', stroke: 'var(--r-hair)', strokeWidth: 1 }} />
        </pattern>
      </defs>
      <rect width="100%" height="5" fill={`url(#${id})`} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// B1's composer and B5's copy ticket, sized for the band (§9.1)
// ---------------------------------------------------------------------------

/**
 * B1's composer field, typed over 2.0 s once the band opens, then `SIGNED`. Pass it as
 * B1's `children`: it takes the receipt line's slot, because the call IS B1's receipt and
 * both cannot fit under 40 % of 812 px. Text e.g. `LONG SOL · TP 153.70 · SL 136.62 · 24H`.
 */
export function MobileComposer({ text }: { text: string }) {
  // The field is two lines at every phone width (37 Martian glyphs at 15u_m need ~370 px
  // and the field has 336): break after the middle separator, never inside a group, so
  // `TP 153.69` and `SL 136.62` are never split.
  const groups = text.split(' · ');
  const cut = Math.ceil(groups.length / 2);
  const lines = [
    `${groups.slice(0, cut).join(' · ')}${groups.length > cut ? ' ·' : ''}`,
    groups.slice(cut).join(' · '),
  ].filter(Boolean);
  const lens = lines.map((l) => [...l].length);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  const step = MOBILE_TYPE_S / Math.max(lens.reduce((a, b) => a + b, 0), 1);
  return (
    <div className="mb-field" role="group" aria-label="Example call">
      <span className="mb-sr">{text}</span>
      <span className="mb-field-t" aria-hidden="true">
        {lines.map((l, li) => (
          <span key={li} className="mb-field-l">
            {[...l].map((g, i) => (
              <span key={i} className="mb-ty" style={{ '--d': `${(TYPE_AT_S + (starts[li] + i) * step).toFixed(3)}s` } as CSSProperties}>
                {g}
              </span>
            ))}
          </span>
        ))}
      </span>
      <span className="mb-stamp" style={{ '--d': `${(TYPE_AT_S + MOBILE_TYPE_S + 0.1).toFixed(2)}s` } as CSSProperties}>
        <StampMark label="SIGNED" size="sm" seed="mobile-b1" />
      </span>
    </div>
  );
}

/**
 * B5's copy ticket: `10 · 25 · 50 · 100 USDC` with 100 taken, and the leverage thumb at 3×
 * on the `1× · 2× · 3× · 5× · 10×` ruler (§4.9, TakePanel's constants), then `COPIED`.
 */
export function MobileTicket({
  presets = [10, 25, 50, 100],
  pick = 100,
  rungs = [1, 2, 3, 5, 10],
  lev = 3,
}: { presets?: readonly number[]; pick?: number; rungs?: readonly number[]; lev?: number }) {
  const step = MOBILE_TYPE_S / (presets.length + 2);
  const at = rungs.indexOf(lev);
  return (
    <div className="mb-ticket" role="group" aria-label={`Copy order: ${pick} USDC at ${lev}×`}>
      <span className="mb-chips" aria-hidden="true">
        {presets.map((p, i) => (
          <span
            key={p}
            className="mb-chip"
            data-pick={p === pick ? '1' : undefined}
            style={{ '--d': `${(TYPE_AT_S + i * step).toFixed(3)}s` } as CSSProperties}
          >
            {p}
          </span>
        ))}
        <span className="mb-chip-u">USDC</span>
      </span>
      <span
        className="mb-lev"
        aria-hidden="true"
        style={{
          '--d': `${(TYPE_AT_S + presets.length * step).toFixed(3)}s`,
          '--at': `${at / Math.max(rungs.length - 1, 1)}`,
        } as CSSProperties}
      >
        <span className="mb-lev-k">LEV</span>
        <span className="mb-lev-rail">
          {rungs.map((r) => <span key={r} className="mb-lev-tick" />)}
          <span className="mb-lev-thumb" />
        </span>
        <span className="mb-lev-v">{`${lev}×`}</span>
      </span>
      <span className="mb-stamp" style={{ '--d': `${(TYPE_AT_S + MOBILE_TYPE_S + 0.1).toFixed(2)}s` } as CSSProperties}>
        <StampMark label="COPIED" size="sm" seed="mobile-b5" />
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// styles — one sheet, hoisted and de-duplicated by React 19 (`href` + `precedence`)
// ---------------------------------------------------------------------------

/*
 * Timeline of the 1.4 s reveal (open). `off` runs every transition back; the closing
 * delays are mirrored (1.4 − delay − duration) so the content leaves first and the paper
 * feeds down last, which is the reveal reversed rather than a second animation.
 *
 *   paper feeds up     0.00 – 0.50   ink
 *   eyebrow            0.25 – 0.55   pen
 *   title burns        0.35 – 1.25   Burn's own 0.4 s per glyph on a 0.05 s stagger
 *   body               0.55 – 0.90   pen
 *   receipt prints     0.75 – 1.15   pen, left to right
 *   CTA                0.90 – 1.20   pen
 *   marginalia         1.00 – 1.40   the Hand wipe
 *   typing (B1, B5)    0.75 – 2.75   2.0 s, then the stamp at 2.85
 */
const BAND_CSS = `
.mb {
  --r-k: var(--r-um);
  --mb-x: calc(16 * var(--r-um));
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  color: var(--r-ink);
  transform: translate3d(0, calc(100% + 2px), 0);
  visibility: hidden;
  transition:
    transform 0.5s var(--r-ease-toss) 0.9s,
    visibility 0s linear 1.4s;
}
.mb[data-open="1"] {
  transform: translate3d(0, 0, 0);
  visibility: visible;
  transition:
    transform 0.5s var(--r-ease-ink) 0s,
    visibility 0s linear 0s;
}
.mb-serr { display: block; flex: none; width: 100%; height: 5px; margin-bottom: -1px; }
.mb-sheet {
  background: var(--r-paper-hi);
  padding: 10px var(--mb-x) max(14px, env(safe-area-inset-bottom));
  padding-left: max(var(--mb-x), env(safe-area-inset-left));
  padding-right: max(var(--mb-x), env(safe-area-inset-right));
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: 0;
}
.mb-sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}

/* eyebrow */
.mb-eyebrow {
  margin: 0 0 6px;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--r-violet);
  min-height: calc(var(--r-fs-eyebrow-num) * 1.0);
}
.mb-num { flex: none; width: var(--r-fs-eyebrow-num); height: var(--r-fs-eyebrow-num); color: var(--r-violet); }
.mb-eyebrow-t {
  font-family: var(--r-ff-hand), cursive;
  font-size: var(--r-fs-eyebrow);
  line-height: 1.05;
  -webkit-text-stroke: 0.012em currentColor;
}

/* title — §5.9's fit rule with the mobile content width (358u_m) and the mobile floor */
.mb-title {
  --r-content-w: calc(358 * var(--r-um));
  --n: 10;
  --r-title-fit: calc(var(--r-content-w) / (0.62 * var(--n)));
  margin: 0;
  font-weight: inherit;
  font-size: max(min(var(--r-fs-beat-title), var(--r-title-fit)), 34px);
  line-height: 0.96;
  color: var(--r-ink);
}
.mb-tl { display: block; white-space: nowrap; }
.mb-tl .r-burn { line-height: inherit; }

/* body — Newsreader, two lines at most */
.mb-body {
  margin: 8px 0 0;
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
  line-height: 1.30;
  color: var(--r-ink-2);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  max-width: 34em;
}

/* the one receipt line — Martian, a dotted leader between label and value */
.mb-rcpt {
  margin: 8px 0 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-size: var(--r-fs-receipt);
  line-height: 1.71;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--r-ink);
  white-space: nowrap;
}
.mb-rcpt-l, .mb-rcpt-v { flex: none; }
.mb-rcpt-lead {
  flex: 1 1 auto;
  min-width: 12px;
  height: 1px;
  align-self: center;
  margin-top: 0.35em;
  background-image: radial-gradient(circle, var(--r-ink-3) 0.6px, transparent 0.9px);
  background-size: 4px 1px;
  background-repeat: repeat-x;
}

/* CTA row: the button, and the one line of marginalia beside it (above it when it
   cannot fit beside — wrap-reverse — never on a second line of its own text) */
.mb-cta {
  margin: 10px 0 0;
  display: flex;
  flex-wrap: wrap-reverse;
  align-items: center;
  column-gap: 14px;
  row-gap: 2px;
}
.mb-btn { flex: none; }
.mb .r-hand.mb-hand {
  color: var(--r-graphite);
  font-size: var(--r-fs-hand);
  line-height: 1.1;
  white-space: nowrap;
  rotate: -2deg;
  max-width: 100%;
}

/* B1 composer field / B5 ticket: the receipt slot's stand-ins */
.mb-field, .mb-ticket {
  position: relative;
  margin: 8px 0 0;
  min-height: calc(var(--r-fs-field) * 1.3 + 14px);
  display: flex;
  align-items: center;
  border: 1px solid var(--r-ink);
  background: var(--r-paper);
  padding: 6px 10px;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  color: var(--r-ink);
}
.mb-field-t {
  font-size: var(--r-fs-field);
  line-height: 1.3;
  white-space: pre;
}
.mb-field-l { display: block; }
.mb-ticket {
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding-top: 8px;
  padding-bottom: 8px;
  font-size: var(--r-fs-label);
}
.mb-chips { display: flex; align-items: center; gap: 4px; }
.mb-chip {
  min-width: 30px;
  padding: 3px 5px;
  text-align: center;
  border: 1px solid var(--r-rule);
  line-height: 1.45;
}
.mb-chip[data-pick="1"] { border-color: var(--r-ink); }
.mb-chip-u { margin-left: 4px; color: var(--r-ink-3); }
.mb-lev { display: flex; align-items: center; gap: 8px; min-height: 22px; }
.mb-lev-k { color: var(--r-ink-3); }
.mb-lev-rail {
  position: relative;
  width: 64px;
  height: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: linear-gradient(var(--r-ink-3), var(--r-ink-3)) center / 100% 1px no-repeat;
}
.mb-lev-tick { width: 1px; height: 7px; background: var(--r-ink-3); }
.mb-lev-thumb {
  position: absolute;
  top: 50%;
  left: 0;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border: 1.5px solid var(--r-ink);
  border-radius: 999px;
  background: var(--r-paper-hi);
}
.mb-lev-v { min-width: 2.2em; }
.mb-stamp {
  position: absolute;
  right: 10px;
  bottom: 6px;
}


/* ---- the reveal: closed state, then the open transitions ------------------------ */
.mb .mb-eyebrow,
.mb .mb-body,
.mb .mb-cta { opacity: 0; }
.mb .mb-body { translate: 0 6px; }
.mb .mb-rcpt { clip-path: inset(0 100% 0 0); }
.mb[data-open="0"] .r-burn-g { font-weight: 120; color: var(--r-preheat); }
.mb .mb-tl .r-dp { transition: background-color 0.4s var(--r-ease-pen) var(--dp-d, 0s); }
.mb[data-open="0"] .mb-tl .r-dp { background-color: var(--r-preheat); }
.mb[data-open="0"] .r-hand.mb-hand .r-hand-wipe { clip-path: inset(0 100% 0 0); }
.mb .mb-ty, .mb .mb-chip, .mb .mb-chip-u { opacity: 0; }
.mb .mb-lev { opacity: 0; }
.mb .mb-lev-thumb { translate: 0 0; }
.mb .mb-chip[data-pick="1"] { background: transparent; color: var(--r-ink); }
.mb .mb-stamp { opacity: 0; scale: 1.35; }

.mb .mb-eyebrow { transition: opacity 0.3s var(--r-ease-pen) 0.85s; }
.mb .mb-body { transition: opacity 0.35s var(--r-ease-pen) 0.5s, translate 0.35s var(--r-ease-pen) 0.5s; }
.mb .mb-rcpt { transition: clip-path 0.4s var(--r-ease-pen) 0.25s; }
.mb .mb-cta { transition: opacity 0.3s var(--r-ease-pen) 0.2s; }
.mb .r-hand.mb-hand .r-hand-wipe { transition: clip-path 0.4s var(--r-ease-pen) 0s; }
.mb .mb-ty, .mb .mb-chip, .mb .mb-chip-u, .mb .mb-lev, .mb .mb-stamp { transition: opacity 0.15s linear 0s, scale 0.15s linear 0s; }
.mb .mb-chip[data-pick="1"] { transition: background-color 0.15s linear 0s, color 0.15s linear 0s; }

.mb[data-open="1"] .mb-eyebrow { opacity: 1; transition-delay: 0.25s; }
.mb[data-open="1"] .mb-body { opacity: 1; translate: 0 0; transition-delay: 0.55s; }
.mb[data-open="1"] .mb-rcpt { clip-path: inset(0 0 0 0); transition-delay: 0.75s; }
.mb[data-open="1"] .mb-cta { opacity: 1; transition-delay: 0.9s; }
.mb[data-open="1"] .r-hand.mb-hand .r-hand-wipe { transition-delay: 1.0s; }
.mb[data-open="1"] .mb-ty,
.mb[data-open="1"] .mb-chip,
.mb[data-open="1"] .mb-chip-u { opacity: 1; transition: opacity 0s linear var(--d, 0s); }
.mb[data-open="1"] .mb-chip-u { transition-delay: calc(0.75s + 4 * 0.333s); }
.mb[data-open="1"] .mb-chip[data-pick="1"] {
  background: var(--r-ink);
  color: var(--r-paper-hi);
  transition: opacity 0s linear var(--d, 0s), background-color 0.12s linear 2.6s, color 0.12s linear 2.6s;
}
.mb[data-open="1"] .mb-lev { opacity: 1; transition: opacity 0.2s linear var(--d, 0s); }
.mb[data-open="1"] .mb-lev-thumb {
  translate: calc(var(--at, 0) * 64px) 0;
  transition: translate 0.6s var(--r-ease-pen) 2.05s;
}
.mb[data-open="1"] .mb-stamp {
  opacity: 1;
  scale: 1;
  transition: opacity 0.06s linear var(--d, 0s), scale 0.18s var(--r-ease-slam) var(--d, 0s);
}

/* ---- reduced motion (§9.2): a 0.2 s fade, everything already in its end state ------ */
.mb[data-motion="reduced"] {
  transform: none;
  opacity: 0;
  transition: opacity 0.2s linear 0s, visibility 0s linear 0.2s;
}
.mb[data-motion="reduced"][data-open="1"] {
  opacity: 1;
  transition: opacity 0.2s linear 0s, visibility 0s linear 0s;
}
.mb[data-motion="reduced"] *,
.mb[data-motion="reduced"] *::before,
.mb[data-motion="reduced"] *::after { transition: none !important; }
.mb[data-motion="reduced"] .mb-eyebrow,
.mb[data-motion="reduced"] .mb-body,
.mb[data-motion="reduced"] .mb-cta,
.mb[data-motion="reduced"] .mb-ty,
.mb[data-motion="reduced"] .mb-chip,
.mb[data-motion="reduced"] .mb-chip-u,
.mb[data-motion="reduced"] .mb-lev,
.mb[data-motion="reduced"] .mb-stamp { opacity: 1; translate: none; scale: 1; }
.mb[data-motion="reduced"] .mb-rcpt,
.mb[data-motion="reduced"] .r-hand.mb-hand .r-hand-wipe { clip-path: none; }
.mb[data-motion="reduced"] .r-burn-g { font-weight: inherit; color: inherit; }
.mb[data-motion="reduced"] .mb-chip[data-pick="1"] { background: var(--r-ink); color: var(--r-paper-hi); }
.mb[data-motion="reduced"] .mb-lev-thumb { translate: calc(var(--at, 0) * 64px) 0; }
@media (prefers-reduced-motion: reduce) {
  .mb { transform: none; opacity: 0; transition: opacity 0.2s linear 0s, visibility 0s linear 0.2s; }
  .mb[data-open="1"] { opacity: 1; transition: opacity 0.2s linear 0s, visibility 0s linear 0s; }
}

/* ---- short viewports: the 40 % cap is a share of the VISIBLE height, and Safari's
   toolbars take 100–180 px of an 844 px phone. Two tiers, each measured:
   ≤ 760 px (toolbars collapsed, ~745): one body line and tighter gaps;
   ≤ 700 px (toolbars showing, ~664): no body — §9.1's "two lines maximum" admits zero,
   and the title, receipt line and CTA still carry the beat. ---------------------------- */
@media (max-height: 760px) {
  .mb-sheet { padding-top: 8px; }
  .mb-body { -webkit-line-clamp: 1; line-clamp: 1; margin-top: 6px; }
  .mb-eyebrow { margin-bottom: 4px; }
  .mb-rcpt, .mb-field, .mb-ticket { margin-top: 6px; }
  .mb-cta { margin-top: 8px; }
}
@media (max-height: 700px) {
  .mb-body { display: none; }
}
`;
