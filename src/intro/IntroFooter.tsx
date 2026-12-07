'use client';
/**
 * src/intro/IntroFooter.tsx — the end of the roll. Owner `domC`. DESIGN §4.14.
 *
 * The last run of a thermal roll: a `--r-paper` field with the dot grid, one Doto line, one
 * button, four lines of small print, and the end of the roll itself.
 *
 * END OF ROLL (ERRATA 2026-12-04 03:52, amended by 04:40 (d)). ERRATA 19:19 removed §4.14's two
 * `--r-endroll` warning stripes: two saturated salmon bars were the loudest colour on the page,
 * outside the palette of paper, violet ink, and green/red for outcome only. 03:52 restored the
 * warning in a pale tint of the ballpoint violet, and 04:40 (d) fixed its form: ONE band, the
 * paper's last 54u, tinted, printed `END OF ROLL` along its length under a perforation line —
 * and under its torn edge, the cardboard core the paper was wound on. The teeth are cut from
 * the band, so the roll ends in the tint; the core is the last thing in the document.
 *
 * `--r-endroll` is declared in `src/design/tokens.css` (and mapped in `app/globals.css`) as that
 * tint — 15 % `--r-violet` mixed into `--r-paper` in oklab — so the band reads the root token
 * and carries no local override (ERRATA 14:55 item 7).
 *
 * THE COLUMN. §4.14's stripes stood between the button and the small print (68u + 28u + 20u +
 * 14u + 34u = 164u). The band now closes the roll instead, so the small print moves up to 92u
 * under the button and the board keeps §4.14's 630u: 312u of title and button, 92u, the print,
 * free paper, then the 54u band.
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
  /** The band's printed line, `END OF ROLL` (ERRATA 04:40 (d)). Default: that. */
  endOfRoll?: string;
}

/** The label a caller that passes none gets. */
export const END_OF_ROLL_DEFAULT = 'END OF ROLL';
/** How many times the band prints its line along its length (fewer show on a phone, by CSS). */
export const END_REPEATS = 5;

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

  const end = copy.endOfRoll ?? END_OF_ROLL_DEFAULT;

  return (
    <footer className="r-foot" ref={rootRef} data-trigger-id={FOOTER_TRIGGER_ID}>
      <style href="rcpt-domc-footer" precedence="rcpt-intro">{CSS}</style>
      {/* The core the roll was wound on: under the paper's last edge, before the board in the
          tree so the board lands on top of it. */}
      <div className="r-foot-core" aria-hidden="true" />
      <div className="r-foot-board">
        <div className="r-foot-col r-gcut">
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
        <div className="r-foot-print r-gcut">
          {copy.smallPrint.map((line) => <p key={line}>{printLine(line)}</p>)}
        </div>
        <div className="r-foot-end" aria-hidden="true" data-label={end}>
          <i className="r-foot-end-perf" />
          <div className="r-foot-end-run">
            {Array.from({ length: END_REPEATS }, (_, i) => <span key={i} className="r-foot-end-k">{end}</span>)}
          </div>
        </div>
      </div>
    </footer>
  );
}

/**
 * A small-print line, clause by clause (introF r18 polish). Each " · " separator is bound to the
 * clause before it with a no-break space, so a wrapped line ends on "·" and never opens with one;
 * and each clause, with its "·", is one `inline-block` (`.r-foot-cl`), so a line of clauses wraps
 * only BETWEEN them: 'Lean 4 ledger not deployed here' is never split into '…not deployed' /
 * 'here ·' (measured at 1440, 1920 and 390). A clause wider than the line (the hackathon's name on
 * a phone) still wraps inside its own block, on a line of its own. The text content is unchanged:
 * the spaces between clauses stay real spaces. A line with no separator prints as before.
 */
function printLine(line: string): ReactNode {
  const parts = line.split(' · ');
  if (parts.length < 2) return keepHyphens(line);
  return parts.flatMap((part, i) => {
    const last = i === parts.length - 1;
    const cl = <span key={`c${i}`} className="r-foot-cl">{keepHyphens(last ? part : `${part}\u00a0·`)}</span>;
    return last ? [cl] : [cl, ' '];
  });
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
  /**
   * The SIDES move IN instead (r19, intro19): grown out, a line's band ran 2.6 px past the small
   * print's column at 768 × 1024 (every line is the column's width there), and the column
   * overflowed its own box. Moved in, the band stops short of the dot and leaves it whole; the
   * line's 0.7em side padding is more than the 2 × reach it can take back, so no glyph leaves the
   * paper. Negative: `inset: calc(-1 * var(--kl))` narrows the band.
   */
  const tuck = (x: number, dir: -1 | 1): number => {
    const k = Math.round(x / pitch) * pitch;
    if (Math.abs(x - k) >= reach) return 0;
    return dir < 0 ? -Math.max(0, k + reach - x) : -Math.max(0, x - (k - reach));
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
    el.style.setProperty('--kl', `${tuck(left, -1).toFixed(2)}px`);
    el.style.setProperty('--kr', `${tuck(right, 1).toFixed(2)}px`);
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
  /* The core shows for 40u under the paper's teeth. */
  --f-core-show: max(calc(40 * var(--f-u)), 30px);
  --f-teeth: calc(10 * var(--f-u));
  padding-bottom: var(--f-core-show);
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

.r-foot-print {
  width: min(var(--r-content-w), 100% - 32 * var(--f-u));
  /* 92u under the button. §4.14's 164u here was the two stripes and their gaps; the warning is
     now the band that closes the roll (ERRATA 04:40 (d)), and its 54u plus the paper above it
     come out of that slot, so the board keeps its 630u. */
  margin: calc(92 * var(--f-u)) auto max(calc(40 * var(--f-u)), 28px);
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
/* One " · " clause (printLine): the line breaks between clauses, never inside one that fits. */
.r-foot-cl { display: inline-block; }
/* The small print is set at its 11 px floor, so on a phone it takes the phone's own measure (16 px
   gutters, at most the artboard's 358 px), never less than the artboard's: 358u_m scales with the
   HEIGHT on a short phone (235 px at 375 x 553, 271 px at 360 x 640), and 11 px lines of ~23
   characters split 'Lean 4 ledger not deployed here' and stacked seven lines. Measured with the
   clauses kept whole, the title's rest at the document's end moves DOWN on every short phone
   (360 x 640: 95 -> 111 px; 375 x 553: -44 -> 4; 390 x 664: 132 -> 148; introF r18 polish). */
@media (max-width: 1239.98px) {
  .r-foot-print { width: max(var(--r-content-w), min(100% - 32px, 358px)); }
}
/* Short phones (introO r6): the footer IS the end of the page, so at max scroll its title sits
   (its height from the title to the core) above the viewport's bottom. At 360 × 640 that put
   'Make the' under the nav strip (title top 29 px against the gutter line at 52 px, motion and
   reduced). Below 1240 px and 760 px of height the column closes up — the CTA, the small print
   and its rows — so the title rests whole under the gutter's 40 px fade (glyph top ≥ 92 px). */
@media (max-width: 1239.98px) and (max-height: 760px) {
  .r-foot-cta { margin-top: calc(40 * var(--f-u)); }
  .r-foot-print { margin-top: calc(40 * var(--f-u)); margin-bottom: 28px; row-gap: calc(10 * var(--f-u)); }
}
/* The title takes the phone's measure too (r19, intro19). 358u_m is 235 px at 375 × 553 and
   241 px at 320 × 568: 'Make the call.' at its 52 px floor broke into three lines there, and at
   max scroll the title rested under the nav strip (box top 4.3 px at 375 × 553, −14.7 px at
   320 × 568, measured). In the phone's own measure (16 px gutters, at most 358 px) it is two
   lines, as at 390 × 844, where the column is 358 px either way. */
@media (max-width: 1239.98px) {
  .r-foot-col { width: max(var(--r-content-w), min(100% - 32px, 358px)); }
}
/* Shorter still (≤ 600 px: 375 × 553 is Safari's toolbars on a 375 × 667 phone): the closing-up
   goes one step further, the CTA and the small print 24u under what they follow, the rows 6u
   apart, 16 px of paper over the end band, so the title rests whole under the gutter's fade. */
@media (max-width: 1239.98px) and (max-height: 600px) {
  .r-foot-cta { margin-top: calc(24 * var(--f-u)); }
  .r-foot-print { margin-top: calc(24 * var(--f-u)); margin-bottom: 16px; row-gap: calc(6 * var(--f-u)); }
}
.r-foot-print p:first-child { letter-spacing: 0.08em; color: var(--r-ink-2); }

/* END OF ROLL (ERRATA 03:52 + 04:40 (d)). The paper's last 54u, in the tint: a perforation line
   along its top, the line printed along its length, and its bottom 10u cut into the tear's teeth
   by the board's own mask, so the roll ends in pale violet. At least 40u of free paper is kept
   between the small print and the band. */
.r-foot-end {
  position: relative;
  flex: 0 0 auto;
  margin-top: auto;
  height: max(calc(54 * var(--f-u)), 44px);
  box-sizing: border-box;
  padding-bottom: var(--f-teeth);
  display: flex;
  align-items: center;
  background: var(--r-endroll);
}
/* The perforation: slits 6u long at a 10u pitch, in the ballpoint violet, on the band's top edge. */
.r-foot-end-perf {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(-0.75 * var(--f-u));
  height: max(calc(1.5 * var(--f-u)), 1px);
  background: repeating-linear-gradient(90deg, var(--r-violet) 0 calc(6 * var(--f-u)), transparent calc(6 * var(--f-u)) calc(10 * var(--f-u)));
  opacity: .62;
}
.r-foot-end-run {
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: space-around;
  overflow: hidden;
  padding: 0 calc(48 * var(--f-u));
}
.r-foot-end-k {
  flex: none;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-label);
  line-height: 1;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  white-space: nowrap;
  color: var(--r-violet);
}
@media (max-width: 1239.98px) {
  .r-foot-end-run { padding: 0 calc(16 * var(--f-u)); }
  .r-foot-end-k:nth-child(n + 3) { display: none; }
}

/* The core tube: what the roll was wound on, lying under the paper's last edge. Flat tones of
   the violet family, top to bottom (no ramps: this page prints in flats) — the strip in the
   paper's shadow behind the teeth, the lit shoulder and its one highlight, the body, the turn-under — crossed by the
   spiral seam a wound core has, and closed by an ink line. It is the end of the document. */
.r-foot-core {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--f-core-show) + var(--f-teeth));
  box-sizing: border-box;
  border-bottom: max(calc(2 * var(--f-u)), 1.5px) solid var(--r-outline);
  background:
    repeating-linear-gradient(108deg, transparent 0 calc(148 * var(--f-u)), rgb(23 16 56 / .5) calc(148 * var(--f-u)) calc(150 * var(--f-u))),
    linear-gradient(to bottom,
      var(--r-violet-night) 0 calc(var(--f-teeth) + 3 * var(--f-u)),
      var(--r-violet) 0 calc(var(--f-teeth) + 7 * var(--f-u)),
      color-mix(in oklab, var(--r-violet) 72%, var(--r-paper)) 0 calc(var(--f-teeth) + 9.5 * var(--f-u)),
      var(--r-violet) 0 calc(var(--f-teeth) + 16 * var(--f-u)),
      var(--r-world-ink) 0 calc(var(--f-teeth) + 24 * var(--f-u)),
      var(--r-violet-deep) 0 calc(var(--f-teeth) + 34 * var(--f-u)),
      var(--r-violet-night) 0 100%);
}
`;
