'use client';
/**
 * src/intro/IntroFooter.tsx — the end of the roll. Owner `domC`. DESIGN §4.14.
 *
 * The last run of a thermal roll: a `--r-paper` field with the dot grid, one Doto line, one
 * button, the pink end-of-roll warning stripe that real rolls print over their last metres
 * (two bands, 28u and 14u, each with a 1u ink hairline on its upper edge), four lines of
 * small print, and the tear. Nothing is below the tear — the document ends there.
 *
 * IN FLOW, NOT IN V. Like the plies it is a normal-flow sibling after the spacer column and
 * owns exactly ONE ScrollTrigger, `id: 'footer'` (§4.13's documented exception), which
 * scrubs the board up from rot −10°, y 100 % on `ink`. The trigger is killed on unmount so
 * `__rcptLeak().triggers` returns to its baseline.
 *
 * The y rhythm of §4.14's table is the authored 1920 column; the block is laid out in flow
 * with those GAPS, so where a `max()` floor is taller than its u slot the block grows rather
 * than overlapping (§4.14 "Layout note").
 *
 * COPY. Every string is a prop (`intro/copy.ts` is `domB`'s file). The title's trailing "."
 * is rendered as a `.r-dp` span (§7.13) — Doto never draws a period.
 */
import { gsap } from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useEffect, useRef, type ReactNode } from 'react';
import { assertDotoText } from '@/design/DotoNum';
import { PaperButton } from '@/design/PaperButton';
import { prefersReducedMotion } from '@/stage/quality';
import { easeOf } from './eases';

export interface IntroFooterCopy {
  /** "Make the call." */
  title: string;
  /** "Open the app". */
  cta: string;
  /** Four lines, in order. */
  smallPrint: readonly [string, string, string, string];
}

export interface IntroFooterProps {
  copy: IntroFooterCopy;
  /** §4.15's hand-off. With no handler the CTA is a plain link to `href`. */
  onOpenApp?: () => void;
  /** Where "Open the app" goes without JS or without a handler. Default `/app`. */
  href?: string;
}

/** The trigger id §4.13 names; `__rcptLeak()` counts it. */
export const FOOTER_TRIGGER_ID = 'footer';

export function IntroFooter({ copy, onOpenApp, href = '/app' }: IntroFooterProps) {
  const rootRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const board = root?.querySelector<HTMLElement>('.r-foot-board');
    if (!root || !board) return undefined;
    gsap.registerPlugin(ScrollTrigger);

    // §4.14: under reduced motion the board is set to rest with no transform, and no trigger.
    if (prefersReducedMotion()) {
      gsap.set(board, { clearProps: 'transform' });
      return undefined;
    }

    const tween = gsap.fromTo(board, { yPercent: 100, rotation: -10 }, {
      yPercent: 0,
      rotation: 0,
      ease: easeOf('ink'),
      immediateRender: true,
      scrollTrigger: {
        id: FOOTER_TRIGGER_ID,
        trigger: root,
        start: 'top 90%',
        // §4.14's 'top 40%', clamped to the document: the footer IS the end of the page, and
        // where it is shorter than 60 % of the viewport (520 px of a 900 px window) its top
        // can never scroll up to 40 %, so an unclamped end leaves the board short of rest.
        end: 'clamp(top 40%)',
        scrub: true,
      },
    });
    // The trigger measured the document once. If the footer's own height changes after that (a
    // font swap re-wraps the small print), its clamped end moves with the document's end, so
    // re-measure, debounced. Content above the footer is the plies' to report.
    let timer: number | null = null;
    let measured = root.getBoundingClientRect().height;
    const ro = new ResizeObserver(() => {
      const h = root.getBoundingClientRect().height;
      if (Math.abs(h - measured) < 0.5) return;
      measured = h;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => { timer = null; ScrollTrigger.refresh(); }, 100);
    });
    ro.observe(root);
    return () => {
      ro.disconnect();
      if (timer !== null) window.clearTimeout(timer);
      tween.scrollTrigger?.kill();
      tween.kill();
      gsap.set(board, { clearProps: 'transform' });
    };
  }, []);

  // The small print's knock-out bands, snapped to the dot grid (reduced motion included).
  useEffect(() => {
    const root = rootRef.current;
    const board = root?.querySelector<HTMLElement>('.r-foot-board');
    if (!root || !board) return undefined;
    const lines = Array.from(root.querySelectorAll<HTMLElement>('.r-foot-print p'));
    const run = () => snapKnockouts(board, lines);
    run();
    let cancelled = false;
    void document.fonts?.ready.then(() => { if (!cancelled) run(); });
    const ro = new ResizeObserver(run);
    for (const l of lines) ro.observe(l);
    return () => { cancelled = true; ro.disconnect(); };
  }, []);

  const stop = copy.title.endsWith('.');
  const words = stop ? copy.title.slice(0, -1) : copy.title;
  assertDotoText(words, 'IntroFooter title');

  return (
    <footer className="r-foot" ref={rootRef} data-trigger-id={FOOTER_TRIGGER_ID}>
      <style href="rcpt-domc-footer" precedence="rcpt-intro">{CSS}</style>
      <div className="r-foot-board">
        <div className="r-foot-col">
          <h2 className="r-foot-title" aria-label={copy.title}>
            <span aria-hidden="true">
              {words}
              {stop ? <span className="r-dp" /> : null}
            </span>
          </h2>
          <div className="r-foot-cta">
            <PaperButton
              variant="primary"
              label={copy.cta}
              href={href}
              onClick={onOpenApp ? (e) => { e.preventDefault(); onOpenApp(); } : undefined}
              className="r-foot-open"
            />
          </div>
        </div>
        <div className="r-foot-stripes" aria-hidden="true">
          <div className="r-foot-stripe r-foot-stripe-1" />
          <div className="r-foot-stripe r-foot-stripe-2" />
        </div>
        <div className="r-foot-print">
          {copy.smallPrint.map((line) => <p key={line}>{keepHyphens(bindSeparators(line))}</p>)}
        </div>
        <div className="r-foot-tear" aria-hidden="true" />
      </div>
    </footer>
  );
}

/**
 * Each " · " separator is bound to the item before it with a no-break space, so a wrapped line
 * ends on "·" and never opens with one.
 */
function bindSeparators(line: string): string {
  return line.replace(/ · /g, '\u00a0· ');
}

/**
 * A knock-out band's edge that runs through a dot of the 16u grid leaves half a dot behind.
 * Each band (a `::before` under its line) is grown, edge by edge, just past any dot it would
 * cut: dots sit at multiples of 16u from the board's padding edge with radius 1u (soft to
 * 1.2u), so an edge within 1.5u of a dot row or column moves out to clear that dot whole.
 * Positions are offsets (transform-free), so the board's entry tween does not disturb them.
 */
function snapKnockouts(board: HTMLElement, lines: HTMLElement[]): void {
  const pitch = parseFloat(getComputedStyle(board).backgroundSize);
  if (!Number.isFinite(pitch) || pitch <= 0) return;
  const reach = (1.5 / 16) * pitch;
  /** How far an edge at `x` must move AWAY from the band (dir −1 up/left, +1 down/right). */
  const grow = (x: number, dir: -1 | 1): number => {
    const k = Math.round(x / pitch) * pitch;
    if (Math.abs(x - k) >= reach) return 0;
    return dir < 0 ? Math.max(0, x - (k - reach)) : Math.max(0, k + reach - x);
  };
  for (const el of lines) {
    let top = 0;
    let left = 0;
    let n: HTMLElement | null = el;
    while (n && n !== board) { top += n.offsetTop; left += n.offsetLeft; n = n.offsetParent as HTMLElement | null; }
    const bottom = top + el.offsetHeight;
    const right = left + el.offsetWidth;
    el.style.setProperty('--kt', `${grow(top, -1).toFixed(2)}px`);
    el.style.setProperty('--kb', `${grow(bottom, 1).toFixed(2)}px`);
    el.style.setProperty('--kl', `${grow(left, -1).toFixed(2)}px`);
    el.style.setProperty('--kr', `${grow(right, 1).toFixed(2)}px`);
  }
}

/**
 * A line may wrap at any space, never inside a hyphenated word: `lean-svm` broken across two
 * lines reads as two words. The text content is unchanged — each hyphenated word is wrapped
 * in a `nowrap` span, and the spaces between words stay real spaces.
 */
function keepHyphens(line: string): ReactNode[] {
  return line.split(/(\s+)/).map((w, i) => (/\S-\S/.test(w) ? <span key={i} className="r-foot-nb">{w}</span> : w));
}

// ---------------------------------------------------------------------------
// CSS — the §4.14 column, in u, with its gaps as the contract.
// ---------------------------------------------------------------------------

const CSS = String.raw`
.r-foot {
  --f-u: var(--r-u);
  --r-content-w: calc(1280 * var(--f-u));
  position: relative;
  /* The board rises out of the fold below the previous ply: clip what is still under it,
     but never the tear, which hangs below the field. */
  overflow: clip;
  overflow-clip-margin: calc(12 * var(--f-u));
  color: var(--r-ink);
  /* A hairline under the teeth, and a hard --r-sh-2-weight drop under that, so the torn edge
     reads as an edge of paper even where the page beneath is paper too. */
  filter: drop-shadow(0 max(calc(1 * var(--f-u)), 1px) 0 var(--r-hair-2)) drop-shadow(0 calc(3 * var(--f-u)) 0 rgb(34 29 43 / .08));
}
@media (max-width: 1239.98px) {
  .r-foot { --f-u: var(--r-um); --r-content-w: calc(358 * var(--r-um)); }
}

.r-foot-board {
  position: relative;
  min-height: max(calc(630 * var(--f-u)), 520px);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding-bottom: calc(10 * var(--f-u));     /* the tear's own band */
  transform-origin: 0% 0%;
  will-change: transform;
  /* §4.0's paper: --r-paper with the 16u dot grid, dot r 1u. */
  background-color: var(--r-paper);
  background-image: radial-gradient(circle, var(--r-dot) calc(1 * var(--f-u)), transparent calc(1.2 * var(--f-u)));
  background-size: calc(16 * var(--f-u)) calc(16 * var(--f-u));
  background-position: calc(8 * var(--f-u)) calc(8 * var(--f-u));
  /* The tear's zigzag is cut from the board itself: the field ends in FILLED teeth, 10u deep
     at a 16u pitch (§4.14). The board is whole, and the GAPS between the teeth are subtracted
     from it (one layer meeting the field only at points, so no seam line where two layers'
     edges would anti-alias on the same row). The gap is everything outside a wedge from the
     tile's bottom centre whose half-angle, atan(8/10) = 38.66°, reaches the tile's top corners:
     a 90° wedge in a 16u x 10u tile reaches its sides 8u up and leaves 8u teeth. */
  -webkit-mask:
    linear-gradient(#000 0 0),
    conic-gradient(from -38.66deg at 50% 100%, #0000 77.32deg, #000 0) bottom / calc(16 * var(--f-u)) calc(10 * var(--f-u)) repeat-x;
  -webkit-mask-composite: source-out;
  mask:
    linear-gradient(#000 0 0),
    conic-gradient(from -38.66deg at 50% 100%, #0000 77.32deg, #000 0) bottom / calc(16 * var(--f-u)) calc(10 * var(--f-u)) repeat-x;
  mask-composite: subtract;
}
@media (max-width: 1239.98px) {
  .r-foot-board { min-height: max(calc(560 * var(--r-um)), 470px); }
}

.r-foot-col {
  width: min(var(--r-content-w), 100% - 32 * var(--f-u));
  margin: 0 auto;
  padding-top: calc(96 * var(--f-u));
  text-align: center;
}

/* §4.14 / §5.9: Doto through the fit rule, n 14, LH 0.92. */
.r-foot-title {
  --n: 14;
  --r-title-fit: calc(var(--r-content-w) / (0.62 * var(--n)));
  margin: 0;
  font-family: var(--r-ff-doto), ui-monospace, monospace;
  font-variation-settings: "ROND" 0;
  font-weight: 760;
  font-size: max(min(var(--r-fs-footer-title), var(--r-title-fit)), 44px);
  line-height: 0.92;
  letter-spacing: 0;
  color: var(--r-ink);
  text-wrap: balance;
}
@media (max-width: 1239.98px) {
  /* §4.14 mobile: the role's own 52px floor binds at every mobile width. */
  .r-foot-title { font-size: var(--r-fs-footer-title); font-weight: 820; }  /* §5.3: 820 below 64 px */
}
.r-foot-title .r-dp { color: var(--r-ink); }

.r-foot-cta {
  display: flex;
  justify-content: center;
  /* §4.14: the CTA band starts at 264u; the title's line box is 120u x 0.92 from 96u. */
  margin-top: calc(58 * var(--f-u));
}
/* §4.14: 48u with a 40 px floor. */
.r-foot-open { --r-k: max(var(--f-u), 40px / 48); }

/* The end-of-roll stripes: 28u, a 20u gap of paper, 14u. 1u ink hairline on each upper edge. */
.r-foot-stripes { margin-top: calc(68 * var(--f-u)); }
.r-foot-stripe {
  width: 100%;
  background: var(--r-endroll);
  box-shadow: inset 0 max(calc(1 * var(--f-u)), 1px) 0 var(--r-ink);
}
.r-foot-stripe-1 { height: calc(28 * var(--f-u)); }
.r-foot-stripe-2 { height: calc(14 * var(--f-u)); margin-top: calc(20 * var(--f-u)); }

.r-foot-print {
  width: min(var(--r-content-w), 100% - 32 * var(--f-u));
  margin: calc(34 * var(--f-u)) auto 0;
  display: grid;
  row-gap: calc(15 * var(--f-u));
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-label);
  line-height: 1.45;
  letter-spacing: 0.02em;
  color: var(--r-ink-3);
  text-align: center;
  text-wrap: balance;
}
/* Small print at 11 px sits on a 12 px dot grid, so a grid row can fall on a baseline and read
   as punctuation ("RETURN·POLICY"). Each line is knocked out of the grid: a band of the same
   --r-paper under it, so nothing shows but the missing dots. The band's edges are grown past
   any dot they would cut (snapKnockouts), so no half dot is left at its rim. */
.r-foot-print p {
  position: relative;
  isolation: isolate;
  margin: 0 auto;
  width: fit-content;            /* not display: table — it swallows the space after a span */
  padding: 0 0.7em;
}
.r-foot-print p::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: calc(-1 * var(--kt, 0px)) calc(-1 * var(--kr, 0px)) calc(-1 * var(--kb, 0px)) calc(-1 * var(--kl, 0px));
  background: var(--r-paper);
}
.r-foot-nb { white-space: nowrap; }
.r-foot-print p:first-child { letter-spacing: 0.08em; color: var(--r-ink-2); }

/* The tear band. The teeth are cut by the board's own mask; the footer's drop-shadow is
   what draws their hairline, so the tear reads even where the page below is paper too. */
.r-foot-tear {
  margin-top: auto;
  height: calc(24 * var(--f-u));
  flex: 0 0 auto;
}
`;
