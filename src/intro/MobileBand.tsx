'use client';
/**
 * src/intro/MobileBand.tsx — the beat band of the mobile artboard. Owner `mobile`.
 * DESIGN §9.1 "Beat bands", §4.4–4.9 (anatomy and copy), §5.9 (mobile type roles), §3.6
 * (Director), §6 (handwriting), §7.12 (stamp), §7.13 (DotoNum).
 *
 * WHAT IT IS. A full-width `--r-paper-hi` band pinned flush to the bottom of the viewport,
 * with a 1 px `--r-hair` top edge serrated at an 8 px period and 4 px depth. It carries one
 * beat: eyebrow, a two-line Doto title, at most two body lines, ONE receipt line (or, in
 * B1 and B5, the composer field / copy ticket that stands in for it) and one CTA, with the
 * marginalia reduced to one line of the Auditor's pencil in `--r-graphite`. Height ≤ 40 %
 * of the viewport — at EVERY mobile-artboard size, not only on a phone held upright (see
 * THE UNIT below).
 *
 * HOW IT FIRES. `Director.toggle(trigger, on, off)` — on chapter ENTER, never on a scroll
 * threshold (§9.1: a "band top crosses 100 %" threshold cannot fire on a pinned element).
 * `on` and `off` flip ONE attribute, `data-open`, on the band's own element; every
 * movement is a CSS transition or animation keyed off it, time-based, and `off` runs the
 * reveal backwards. Nothing here sets React state: a band costs 0 React commits to open or
 * close, which is what keeps §3.6's budget (≤ 14 per mobile pass, ≤ 8 reduced).
 *
 * THE REVEAL IS A PRINTER, NOT A SHEET (1.4 s). The paper feeds up on `feed(8)` — eight
 * advances of the platen, `ink` quantised, the same ease that deals the desktop card out of
 * its slot (§4.4) — and it comes out ALREADY PRINTED: the title is thermal type burning
 * from `--r-preheat` to ink as it emerges, the body and the CTA ride up with the paper. The
 * hand comes after the machine: the Caller's eyebrow is written on once the paper is out,
 * the receipt line types on at §5.5's 0.03 s per glyph, and the Auditor's note writes at
 * §6's 0.06 s per glyph with the pen tip riding the wipe, starting when the reveal ends
 * (as the desktop marginalia writes on after its card, §4.4). Closing reverses it: the
 * note un-writes, the CTA lifts, the receipt and body un-burn, the title un-burns, and the
 * paper feeds down last on the time-reversed `feed(8)`.
 *
 * THE UNIT. The band reads §9.1's `u_m` and type roles from tokens.css and declares neither.
 * `--r-um` is bounded there, once, for the whole mobile artboard (ERRATA 2026-12-03 19:01):
 * `min(100vw / 390, 100lvh / 844)`. Below 1240 px the artboard also covers a desktop window
 * narrowed to 1100 × 720, a phone held sideways (844 × 390) and an iPad upright (820 ×
 * 1180), where an unbounded `100vw / 390` is 2.1–2.8 px and the band would cover 50–125 % of
 * the height; on a phone held upright the two terms agree (390 × 844 is 1.000 both ways,
 * 375 × 812 0.9615 / 0.9621, 430 × 932 1.1026 / 1.1043). The roles are tokens.css's mobile
 * block, which resolves against that same unit, so the band cannot drift from the other
 * mobile components. The one unit the band sets is `--r-k`, the control scale, floored so a
 * 48u button is never under the 44 px touch target. The 40 % cap is held three ways: the
 * bounded unit, the short-height tiers at the bottom of the sheet, and a last guard
 * (`max-height: 40dvh`, overflowing at the TOP so the CTA can never be the thing that is cut).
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
import { useEffect, useId, useRef, type CSSProperties, type MouseEvent } from 'react';
import { Burn } from '@/design/Burn';
import { DotoNum } from '@/design/DotoNum';
import { Hand, HAND_MS_PER_GLYPH } from '@/design/Hand';
import { PaperButton } from '@/design/PaperButton';
import { StampMark, type StampTone } from '@/design/StampMark';
import { Glyph } from '@/design/glyphs/Glyph';
import type { GlyphName } from '@/design/glyphs/Glyph';
import { EASE, HANDOFF_KEY, STAGGER } from '@/design/tokens';
import type { ChapterId } from '@/stage/types';
import type { BeatCardProps } from './BeatCard';
import { COMPOSER_TIMING, composerSchedule } from './ComposerCard';
import { AERIAL, B5, BEATS, COMPOSER, TICKET, firstSentence } from './copy';
import { getDirector } from './director';
import { chapterIndex } from './Marginalia';
import { BAND_FREEZE_FROM, bandFrame } from './bandSchedule';
import { ExampleTag } from './ExampleTag';
import { PRINT_CSS_STEPS } from './printMark';
import { useReducedMotion } from './gate';

// ---------------------------------------------------------------------------
// the contract (BUILD-PLAN §4)
// ---------------------------------------------------------------------------

/*
 * A band takes domB's `BeatCardProps` (BUILD-PLAN §4, exported from BeatCard.tsx) as it is:
 * the same value a desktop BeatCard takes passes straight in, and the band adds no field of
 * its own. Its short body is not a prop; it is read from copy.ts (`bandBody` below).
 */
export type { BeatCardProps };

export interface MobileBandProps {
  beat: BeatCardProps;
  /**
   * The chapter whose ENTER opens the band, or the run of chapters it stays open across (a beat's
   * approach and its hold, ERRATA 2026-12-04 14:55: no chapter of the mobile ladder leaves the
   * lower band bare). Leaving the last of them closes it.
   */
  trigger: ChapterId | readonly ChapterId[];
  /**
   * Optional: inside its chapters, the band is open only while this holds for the chapter and
   * its p. The spike's band yields the hole to the manifesto while the tape prints, hangs and
   * drops, then feeds back in once, frozen, and holds until the plies feed in over it
   * (bandSchedule `spikeBandOpen`, ERRATA 2026-12-05 09:15).
   */
  openAt?: (chapter: ChapterId, p: number) => boolean;
  /**
   * Optional: a close inside its chapters where this holds is a YIELD (the paper feeds down at
   * once, 0.4 s, no hold): the spike's band making way for the manifesto as the tape starts to
   * print. Every other close keeps the reversed reveal's hold.
   */
  yieldAt?: (chapter: ChapterId, p: number) => boolean;
  /**
   * Optional, V on the mobile ladder: until the Director's V reaches it, the receipt line's VALUE,
   * the outcome stamp and the Auditor's note are not printed — the line is its label over an
   * unbroken dotted field. B4's RESULT waits for the mobile snap, T 31.3 (art pass 2026-12-04
   * 22:20: "the result band stays blank until the mobile snap"); it types, then stamps, then the
   * note writes, the moment the picture gets there.
   */
  resultAt?: number;
  /**
   * Optional, V on the mobile ladder: the picture's arrival (its approach chapter's end,
   * bandSchedule `arriveV`). From that V the receipt line reads whole: a band that opens there
   * prints it with the paper, and one still typing when the reader reaches it finishes on that
   * frame (ERRATA 2026-12-05 10:40, "Tablet band type-on").
   */
  arriveAt?: number;
  /**
   * Optional: from this chapter on the band's print is FROZEN in its final state — the paper may
   * still feed (a yield, a close), but no glyph re-burns, re-types or re-writes (art pass
   * 2026-12-04 22:20: "the mobile band freezes once 7b starts").
   */
  freezeFrom?: ChapterId;
  /**
   * Optional: a mark printed on the title's second line, where B4's outcome sits (§4.8). B5's
   * COPIED (`COPIED_MARK`) is seated there, so the ticket's top row is free for the leverage ruler
   * and the fee line has the row under the dashed rule to itself (H18-01's `REGISTERED CALLER`
   * runs 83 px past the ticket's edge at 390 when it shares a row with the ruler, measured).
   */
  mark?: BandMark;
}

/** A mark a band prints beside its title, on its own clock (`at`, s into the reveal). */
export interface BandMark {
  label: string;
  seed: string;
  at: number;
}

/** §9.1: the reveal is time-based, 1.4 s. */
export const MOBILE_BAND_REVEAL_S = 1.4;
/** §9.1: the composer and the copy ticket type over 2.0 s. */
export const MOBILE_TYPE_S = 2.0;
/** When the typing starts, inside the reveal: once the paper is out and the title is burning. */
const TYPE_AT_S = 0.75;
/** The paper's feed: `feed(8)`, eight 70 ms advances. */
const FEED_S = 0.56;
/** The Caller's eyebrow words start once the paper is out (§6's write-on, capped to the reveal). */
const EYEBROW_AT_S = 0.5;
/** The receipt line types on from here, at §5.5's typed-glyph stagger. */
const RCPT_AT_S = 0.6;
/**
 * A band whose picture ARRIVES (`arriveAt`: B2's and B3's boards) types its receipt line inside the
 * arrival, done by RCPT_ARRIVE_END_S. At a steady 0.38 V/s the band opens at 3a p 0.6 (V 6.82 on
 * the mobile ladder) and the board reads the example's entry by V 6.95: from 0.6 s the line typed only its label
 * before the arrival printed it whole (V 7.1, 0.74 s after the open), so the type-on never played
 * at reading pace (introQ checker r1). Done 0.68 s after the open is V 7.08 at that pace;
 * `data-arrived` stays the backstop for a faster reader.
 *
 * And in the band's order (ERRATA 2026-12-06 01:55 (e)): the line and its EXAMPLE caption print
 * AFTER the eyebrow and the title, never under a title still burning. So an arriving band runs its
 * whole reveal on a short clock (`data-arrive`, BAND_CSS): the title burns 0 – 0.36 s (ARRIVE_BURN_S
 * a glyph on ARRIVE_STAGGER_S, the second line ARRIVE_LINE2_S behind), the numeral draws
 * 0.10 – 0.30 s and the Caller's words 0.12 – ≤ 0.36 s, then the line types 0.38 – 0.68 s.
 *
 * THE HAND-OFF (introR checker r1). The arriving band's paper rises over the band it replaces
 * (B1 → B2, B2 → B3, and back), and the outgoing band's eyebrow, at its top, is the last of it the
 * new paper covers (~0.45 s into the feed). Left to its own close (un-writing 0.25 – 0.45 s), it sat
 * over the arriving eyebrow writing just under it: "② no take-backs" over a half-written
 * "③ no cherry-picked fil…", two chapters' eyebrows on one frame. So on a hand-off to an arriving
 * band the outgoing eyebrow un-writes at once, 0 – ARRIVE_OUT_S, and the arriving numeral and words
 * start only once it has; the line's clock, and with it its margin to the arrival, is unchanged.
 */
export const RCPT_ARRIVE_AT_S = 0.38;
export const RCPT_ARRIVE_END_S = 0.68;
export const ARRIVE_BURN_S = 0.18;
export const ARRIVE_STAGGER_S = 0.014;
export const ARRIVE_LINE2_S = 0.04;
/** The most title glyphs a line staggers over (B2's `Stamped on` is 10). */
export const ARRIVE_GLYPHS = 12;
/** The outgoing band's eyebrow un-writes in this, from the hand-off's first frame. */
export const ARRIVE_OUT_S = 0.1;
/** The arriving numeral draws from here, for ARRIVE_NUM_S. */
export const ARRIVE_NUM_AT_S = ARRIVE_OUT_S;
export const ARRIVE_NUM_S = 0.2;
export const ARRIVE_EB_AT_S = 0.12;
export const ARRIVE_EB_MAX_S = 0.24;

/*
 * The Auditor's note writes after the reveal, at §6's 0.06 s per glyph. The desktop
 * marginalia writes on at hold p 0.55–0.80, after its card is in (§4.4), and §6's rate is
 * what makes it read as written rather than as a font snapping in.
 */
const HAND_AT_S = MOBILE_BAND_REVEAL_S;

/**
 * B1's note answers the call, so it waits for it (art pass 2026-12-05 22:45, 3a): "anyone can say
 * that." writes only once the composer has typed this fraction of the call. Held below it (the
 * band's `data-note-hold`); released while the band is up, it writes at once (`data-note-go`).
 */
export const NOTE_AT_TYPED = 0.6;

/**
 * Which of the beat's two receipt lines is the band's ONE line (§9.1). Each beat keeps the
 * line that carries its proof: B2 the slot, B3 the mark, B4 the result. B1 and B5 pass the
 * composer / the ticket as `children`, which take the slot instead.
 */
const RECEIPT_LINE: Record<BeatCardProps['n'], 0 | 1> = { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1, 6: 0 };

/**
 * The outcome stamps (§4.8, §7.12, §8.0) and their tones. A RESULT value that opens with
 * one of these words is stamped beside the title; it is the one place on the mobile story
 * where the green/red rule fires.
 */
// The labels are §4.10's outcome phrases, read from copy.ts (`AERIAL.outcomes`, in its order:
// TARGET HIT, STOPPED OUT, EXPIRED).
const OUTCOME: Array<{ re: RegExp; label: string; tone: StampTone; seed: string; aria: string }> = AERIAL.outcomes
  .slice(0, 3)
  .map((o) => ({
    re: new RegExp(`^${o.label}\\b`),
    label: o.label,
    tone: o.tone,
    // seed → −6.00°, the §4.8 angle (StampMark hashes the seed into −8°…+4°).
    seed: 'mobile-b4-610',
    aria: `Status: ${o.label.toLowerCase()}`,
  }));

// ---------------------------------------------------------------------------
// the hole's bottom inset
// ---------------------------------------------------------------------------

/**
 * The live bottom inset of the mobile hole, in CSS px: how far the highest band's top
 * edge (its serration peaks) sits above the viewport bottom. 0 with every band closed.
 * Transforms included — a band partway through its feed reports what has fed out, so the
 * hole and the camera framing follow the paper as it comes up.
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

/**
 * The height of the band that is OPEN (`data-open="1"`), as it stands once fed all the way out,
 * in CSS px; 0 with every band closed. Unlike `readMobileBandInset()` it does not follow a band
 * up through its feed: it is where the band's top edge WILL be, so a thing that must clear band
 * content (the focused IntroDoc CTA pill, ERRATA 2026-12-05 01:10) sits above the band before
 * the paper reaches it, not on the type riding up with it.
 */
export function readOpenBandHeight(): number {
  if (typeof document === 'undefined') return 0;
  let h = 0;
  const els = document.querySelectorAll<HTMLElement>('[data-r-mobile-band][data-open="1"]');
  for (let i = 0; i < els.length; i += 1) h = Math.max(h, els[i].offsetHeight);
  return h;
}

// ---------------------------------------------------------------------------
// one edge for every band
// ---------------------------------------------------------------------------

/*
 * Every beat lands its serrated edge on the same line: the hole's bottom is the band (§9.1), so a
 * band shorter than the last would move the camera's frame between two beats. The line is the
 * TALLEST band's natural height, measured, not authored: the roles have px floors, so the tallest
 * beat in u_m at 390 × 844 is not the tallest at 360 × 640, and an authored `calc(N * u_m)` left
 * the edges 17 px apart there (measured). Each mounted band is measured with its min-height
 * released, on mount, on resize and once the fonts have loaded; the answer is one custom
 * property, `--mb-fit`, that every band's sheet takes as its min-height (still capped at 40 %).
 *
 * THE BODY PRINTS WHOLE OR NOT AT ALL (ERRATA 2026-12-04 14:55: no body copy is clipped). The body
 * is the desktop body's first sentence, verbatim (ERRATA 2026-12-03 19:03), so it cannot be cut to
 * fit: B5's runs to three lines below 409 px ('…stop / attached.'), and an ellipsis there dropped
 * the clause that says what a copy IS (measured at 390 × 844: 62 px of text in a 42 px box). The
 * measure reads each body's natural line count; a body longer than `--mb-body-max` lines, or one
 * that would lift its band past the 40 % cap, is left out (`data-nobody`), the way the ≤ 700 px tier
 * leaves every body out; a body that keeps a third line also tightens its band's proof block by
 * 10u (`data-body-lines="3"`), which is what holds B5 under the cap at 360–390 px.
 */
const mounted = new Set<HTMLElement>();
let fitRaf = 0;
/** The serration's share of the band's `max-height`: 5 px tall, 1 px tucked under the sheet. */
const SERR_PX = 4;

/** `cap`: the sheet's most height under the band's 40 % guard, read before the measure lifts it. */
function fitBody(el: HTMLElement, sheet: HTMLElement, cap: number): number {
  const body = el.querySelector<HTMLElement>('.mb-body');
  el.removeAttribute('data-nobody');
  el.removeAttribute('data-body-lines');
  if (!body || getComputedStyle(body).display === 'none') return sheet.getBoundingClientRect().height;
  // The natural line count, read with the clamp released (data-measure lifts it).
  const lh = parseFloat(getComputedStyle(body).lineHeight);
  const lines = lh > 0 ? Math.round(body.scrollHeight / lh) : 1;
  const most = parseInt(getComputedStyle(el).getPropertyValue('--mb-body-max'), 10) || 2;
  if (lines > most) {
    el.setAttribute('data-nobody', '');
    return sheet.getBoundingClientRect().height;
  }
  el.setAttribute('data-body-lines', String(lines));
  const h = sheet.getBoundingClientRect().height;
  if (Number.isFinite(cap) && h > cap + 0.5) {
    el.setAttribute('data-nobody', '');
    el.removeAttribute('data-body-lines');
    return sheet.getBoundingClientRect().height;
  }
  return h;
}

/** Each mounted band's natural sheet height; `over` when one is past its 40 % cap even bodiless. */
function measureBands(): { max: number; over: boolean } {
  let max = 0;
  let over = false;
  for (const el of mounted) {
    const sheet = el.querySelector<HTMLElement>('.mb-sheet');
    if (!sheet) continue;
    const cap = parseFloat(getComputedStyle(el).maxHeight) - SERR_PX;
    el.setAttribute('data-measure', '');
    const h = fitBody(el, sheet, cap);
    el.removeAttribute('data-measure');
    max = Math.max(max, h);
    if (Number.isFinite(cap) && h > cap + 0.5) over = true;
  }
  return { max, over };
}

/*
 * TIGHT (WK18-05). On a short phone (375 x 553 in Safari with its toolbars, 360 x 640) a band with
 * its body already left out still ran past the 40 % cap, and the overflow came off its top: the
 * eyebrow was sliced by the serrated edge on every beat. When any band is over, every band drops
 * its eyebrow (`data-tight`; all of them, so the edges stay one line) and is measured again. The
 * numeral and the Caller's phrase are the eyebrow's; the title under it still names the beat.
 */
function fitBands(): void {
  fitRaf = 0;
  for (const el of mounted) el.removeAttribute('data-tight');
  let { max, over } = measureBands();
  if (over) {
    for (const el of mounted) el.setAttribute('data-tight', '');
    ({ max, over } = measureBands());
  }
  const root = document.documentElement.style;
  if (max > 0) root.setProperty('--mb-fit', `${Math.ceil(max)}px`);
  else root.removeProperty('--mb-fit');
}

function scheduleFit(): void {
  if (!fitRaf) fitRaf = window.requestAnimationFrame(fitBands);
}

function watchFit(el: HTMLElement): () => void {
  mounted.add(el);
  scheduleFit();
  if (mounted.size === 1) {
    window.addEventListener('resize', scheduleFit);
    void document.fonts?.ready.then(scheduleFit);
  }
  return () => {
    mounted.delete(el);
    if (mounted.size === 0) window.removeEventListener('resize', scheduleFit);
    scheduleFit();
  };
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const CIRCLED = /^[①-⑳❶-❿]\s*/;

/**
 * The band's body: the beat's `short` in copy.ts, the FIRST SENTENCE of the desktop body,
 * verbatim, derived there and never authored (ERRATA 2026-12-03 19:03: "the band body is the
 * first sentence of the desktop body, verbatim; no new copy"). It is matched on the beat's
 * number AND its body, so a band never prints the short of a body it was not given; a body
 * copy.ts does not carry gets the same derivation through copy.ts's own `firstSentence`.
 * There is no override prop: nothing can put copy on the band that §4 does not print.
 */
export function bandBody(beat: Pick<BeatCardProps, 'n' | 'body'>): string {
  return BEATS.find((b) => b.n === beat.n && b.body === beat.body)?.short ?? firstSentence(beat.body);
}

/** A cubic-bezier's value at `t` (bisection on x). Build-time only. */
function bezierAt(p: readonly number[], t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = p;
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 50; i += 1) {
    s = (lo + hi) / 2;
    const u = 1 - s;
    const x = 3 * u * u * s * x1 + 3 * u * s * s * x2 + s * s * s;
    if (x < t) lo = s;
    else hi = s;
  }
  const u = 1 - s;
  return 3 * u * u * s * y1 + 3 * u * s * s * y2 + s * s * s;
}

/**
 * `feed(n)` as a CSS `linear()` easing: `ink` quantised to n treads with an 8 % riser,
 * the same staircase `src/intro/eases.ts` builds for GSAP (the plateaus sit exactly on
 * `ink`, so the two agree at every tread). `reverse` is the time-reversed curve,
 * 1 − f(1 − t), so `off` runs the reveal backwards instead of a second animation.
 */
export function feedLinear(n: number, reverse = false): string {
  const RISER = 0.08;
  const tread = 1 / n;
  let pts: Array<[number, number]> = [[0, 0]];
  for (let i = 0; i < n; i += 1) {
    const y = bezierAt(EASE.ink, (i + 1) / n);
    pts.push([i * tread + tread * RISER, y], [(i + 1) * tread, y]);
  }
  if (reverse) pts = pts.map(([x, y]) => [1 - x, 1 - y] as [number, number]).reverse();
  return `linear(${pts.map(([x, y]) => `${y.toFixed(4)} ${(x * 100).toFixed(2)}%`).join(', ')})`;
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
          style={{ '--dp-d': `${(delay + [...body].length * STAGGER.glyphBurn).toFixed(2)}s` } as CSSProperties}
        />
      ) : null}
    </span>
  );
}

/**
 * A receipt value: every numeral through `DotoNum` (§7.13 — "the only component that
 * renders a numeral, anywhere"), the words around them as Martian text. At the band's
 * receipt role (`max(13u_m, 12px)`) DotoNum is under §7.13's 18 px Doto floor, so it renders
 * the numeral in Martian Mono 500 tabular — the policy, not a fallback. A signed percentage
 * is an OUTCOME and takes its colour (`--r-long` / `--r-short`, §5.1).
 */
const NUMERAL = /([+−-]?\d[\d,]*(?:\.\d+)?%?)/;
function ReceiptValue({ value, size }: { value: string; size: number }) {
  const parts = value.split(NUMERAL).filter((s) => s !== '');
  return (
    <>
      {parts.map((s, i) => {
        if (!NUMERAL.test(s) || !/^[+−-]?\d/.test(s)) return <span key={i}>{s}</span>;
        const pct = s.endsWith('%');
        const num = pct ? s.slice(0, -1) : s;
        const signed = /^[+−-]/.test(num);
        const neg = /^[−-]/.test(num);
        return (
          <DotoNum
            key={i}
            value={num}
            unit={pct ? '%' : ''}
            sign={signed && !neg ? 'always' : 'auto'}
            tone={pct && signed ? (neg ? 'short' : 'long') : undefined}
            size={size}
            burn={false}
            className="mb-num-v"
          />
        );
      })}
    </>
  );
}

function resolveCta(cta: BeatCardProps['cta']): { label: string; href: string; handoff: boolean; external: boolean } {
  // A beat whose CTA needs the featured call (B2) falls back when there is none: `null` from the
  // feed, or `undefined` before it has answered. Never an unfilled `/c/{featuredId}`.
  if (!cta.featuredId && cta.fallback) {
    const f = cta.fallback;
    const href = f.href ?? '/app';
    return { label: f.label, href, handoff: !!f.handoff || href === '/app', external: false };
  }
  const href = cta.handoff ? '/app' : cta.featuredId ? `/c/${cta.featuredId}` : cta.href ?? '/app';
  return { label: cta.label, href, handoff: !!cta.handoff, external: /^https?:\/\//.test(href) };
}

function markHandoff(e: MouseEvent<HTMLElement>): void {
  void e;
  try { window.sessionStorage.setItem(HANDOFF_KEY, '1'); } catch { /* private mode: the app just deals normally */ }
}

const glyphCount = (s: string) => [...s].length;

/** How far the flow's serrated leading edge stands above its box (its hair's tips at 4.5 px). */
export const FLOW_TEETH_PX = 4;

// ---------------------------------------------------------------------------
// the band
// ---------------------------------------------------------------------------

/**
 * Open and close a band from the Director's frames: `data-open` on chapter enter (and, with
 * `openAt`, inside it), `inert` while closed. `fit`: the band joins the shared serrated edge
 * (`--mb-fit`, fitBands above).
 *
 * Also `inert` while the flow (the plies and the footer, the opaque layer above the bands) is on
 * screen: it rises from the viewport's foot, so it covers a band's CTA first. The spike band now
 * holds open to the ladder's end and past it under the flow (ERRATA 2026-12-05 09:15), and its
 * "Read Ledger.lean" took a Tab stop at the footer (390 × 844, V 20.389) with its ring hidden.
 */
function useBandToggle(
  root: { readonly current: HTMLElement | null },
  key: string,
  openAt: MobileBandProps['openAt'],
  yieldAt: MobileBandProps['yieldAt'],
  fit: boolean,
  resultAt?: number,
  freezeFrom?: ChapterId,
  arriveAt?: number,
): void {
  const when = useRef(openAt);
  const yields = useRef(yieldAt);
  useEffect(() => { when.current = openAt; yields.current = yieldAt; });

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const chapters = new Set(key.split(','));
    const frozenAt = freezeFrom ? chapterIndex(freezeFrom) : Infinity;
    const snapAt = chapterIndex(BAND_FREEZE_FROM);
    let isOpen = false;
    let covered = false;
    let pend: boolean | null = null;
    let frozen = false;
    let snapped = false;
    let wasLate = false;
    let arrived = false;
    // `openAt` is read through the ref each frame (a new closure per render must not re-run this).
    const cfg = { chapters, get openAt() { return when.current; } };
    const settleInert = () => el.toggleAttribute('inert', !isOpen || covered);
    // `covered` turns on once the flow's top passes the CTA's bottom, not the viewport's foot: the
    // flow rises over the band's foot first, and "Read Ledger.lean" stayed in view but inert for the
    // ~60 px of scroll between the two (introPc, 390 × 844 V 15.650–15.72). The root's foot is
    // pulled up by the CTA's inset from the band's bottom edge (the band sits on the viewport's
    // foot; the inset is translation-free, so a band feeding or pushed measures the same), and
    // re-read when the band's box changes (a resize, the fonts).
    // The flow's teeth (its serrated leading edge, IntroExperience's ROOT_CSS) stand FLOW_TEETH_PX
    // above its box, so the paper reaches the CTA that much before the box does.
    const flow = document.querySelector('[data-r-flow]');
    const btn = el.querySelector('.mb-btn');
    let io: IntersectionObserver | null = null;
    let inset = -1;
    const watchFlow = () => {
      if (!flow || typeof IntersectionObserver === 'undefined') return;
      const b = btn ? Math.max(0, Math.round(el.getBoundingClientRect().bottom - btn.getBoundingClientRect().bottom) - FLOW_TEETH_PX) : 0;
      if (b === inset) return;
      inset = b;
      io?.disconnect();
      io = new IntersectionObserver((es) => {
        const e = es[es.length - 1];
        if (!e || e.isIntersecting === covered) return;
        covered = e.isIntersecting;
        settleInert();
      }, { rootMargin: `0px 0px ${-b}px 0px` });
      io.observe(flow);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(watchFlow) : null;
    ro?.observe(el);
    watchFlow();
    const open = () => {
      isOpen = true;
      settleInert();
      el.removeAttribute('data-yield');
      el.setAttribute('data-open', '1');
    };
    // `yieldTo`: the band closes inside its own chapters where `yieldAt` holds (the spike's band
    // making way for the manifesto): the paper feeds down at once instead of holding.
    const close = (yieldTo = false) => {
      isOpen = false;
      if (yieldTo) el.setAttribute('data-yield', '1'); else el.removeAttribute('data-yield');
      el.setAttribute('data-open', '0');
      settleInert();
      el.removeAttribute('data-resolved');
    };
    // One edge per change of the wanted state, read from the frame the Director publishes: the
    // band is keyed to the ladder's chapter (and, for the spike, its p), never to a pixel
    // threshold, and a run of chapters is ONE open (no close/open flicker at the inner boundary).
    // Nothing here sets React state, so a band still costs 0 commits.
    const off = getDirector().onFrame((s) => {
      // The print freezes BEFORE the paper moves this frame, so a yield on the freeze's first
      // frame already carries the final print down.
      const fz = chapterIndex(s.chapter) >= frozenAt;
      if (fz !== frozen) { frozen = fz; el.toggleAttribute('data-frozen', fz); }
      // From 7b on nothing in a band moves (BAND_FREEZE_FROM): a band closing there (a jump from
      // 5b, a flick past 7c) or still feeding down when the reader arrives is shut on this frame,
      // and so is one closing on the frame a jump carries the reader back out of 7b (`bandFrame`).
      const late = chapterIndex(s.chapter) >= snapAt;
      const inside = chapters.has(s.chapter);
      const step = bandFrame(cfg, { open: isOpen, late: wasLate }, s.chapter, s.p, late);
      wasLate = late;
      if (step.snap !== snapped) { snapped = step.snap; el.toggleAttribute('data-snap', step.snap); }
      if (resultAt !== undefined) {
        const pd = s.V < resultAt;
        if (pd !== pend) {
          // Resolved while the band is up: the value types now, not on the reveal's clock.
          if (!pd && pend !== null && isOpen) el.setAttribute('data-resolved', '');
          if (pd) el.removeAttribute('data-resolved');
          pend = pd;
          el.toggleAttribute('data-pend', pd);
        }
      }
      // The picture has arrived: the receipt line reads whole from this frame. Written before
      // `data-open` so a band opening on this frame takes both in one style change, and its line
      // never starts the type-on (BAND_CSS `data-arrived`).
      if (arriveAt !== undefined) {
        const a = s.V >= arriveAt;
        if (a !== arrived) { arrived = a; el.toggleAttribute('data-arrived', a); }
      }
      const want = step.open;
      if (want === isOpen) return;
      if (want) open(); else close(inside && !!yields.current?.(s.chapter, s.p));
    });
    const unfit = fit ? watchFit(el) : () => {};
    return () => { off(); unfit(); ro?.disconnect(); io?.disconnect(); close(); };
  }, [root, key, fit, resultAt, freezeFrom, arriveAt]);
}

export function MobileBand({ beat, trigger, openAt, yieldAt, resultAt, freezeFrom, arriveAt, mark }: MobileBandProps) {
  const root = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const key = typeof trigger === 'string' ? trigger : trigger.join(',');
  useBandToggle(root, key, openAt, yieldAt, true, resultAt, freezeFrom, arriveAt);

  const eyebrow = beat.eyebrow.replace(CIRCLED, '');
  const [l1, l2] = beat.title;
  const cta = resolveCta(beat.cta);
  // ERRATA 2026-12-04 04:30: a band that quotes the example call says so, with its date, as a
  // caption under the proof it quotes (the receipt line, the composer, the ticket).
  const example = beat.example ? <ExampleTag tag={beat.example} className="mb-ex" /> : null;
  const line = beat.lines[RECEIPT_LINE[beat.n]];
  const outcome = beat.children ? null : OUTCOME.find((o) => o.re.test(line.value)) ?? null;
  const titleId = `mb-${uid}-t`;
  const ebGlyphs = glyphCount(eyebrow);
  const rcptGlyphs = glyphCount(line.label) + glyphCount(line.value) + 6;
  const handText = beat.marginalia?.text ?? '';
  const handMs = glyphCount(handText) * HAND_MS_PER_GLYPH;
  const valGlyphs = glyphCount(line.value) + 1;

  const vars = {
    // §6's 0.06 s per glyph, capped so the Caller's eyebrow is written inside the 1.4 s reveal.
    '--mb-eb-dur': `${Math.min(ebGlyphs * 0.06, arriveAt !== undefined ? ARRIVE_EB_MAX_S : MOBILE_BAND_REVEAL_S - EYEBROW_AT_S - 0.05).toFixed(2)}s`,
    '--mb-rcpt-n': `${rcptGlyphs}`,
    '--mb-rcpt-at': `${(arriveAt !== undefined ? RCPT_ARRIVE_AT_S : RCPT_AT_S).toFixed(2)}s`,
    '--mb-rcpt-dur': `${Math.min(
      rcptGlyphs * STAGGER.typedGlyph,
      arriveAt !== undefined ? RCPT_ARRIVE_END_S - RCPT_ARRIVE_AT_S : MOBILE_BAND_REVEAL_S - RCPT_AT_S,
    ).toFixed(2)}s`,
    '--mb-hand-ms': `${(handMs / 1000).toFixed(2)}s`,
    // The value's own type-on once a held result is released (`resultAt`): §5.5's 0.03 s a glyph.
    '--mb-val-n': `${valGlyphs}`,
    '--mb-val-dur': `${Math.min(valGlyphs * STAGGER.typedGlyph, 0.6).toFixed(2)}s`,
  } as CSSProperties;

  return (
    <section
      ref={root}
      className="mb"
      data-r-mobile-band=""
      data-beat={beat.n}
      data-trigger={key}
      data-open="0"
      data-motion={reduced ? 'reduced' : 'full'}
      data-arrive={arriveAt !== undefined ? '' : undefined}
      aria-labelledby={titleId}
      style={vars}
      inert
    >
      <style href="rcpt-mobile-band" precedence="medium">{BAND_CSS}</style>
      <Serration id={`mb-${uid}-s`} />
      <div className="mb-sheet">
        <div className="mb-col">
          <p className="mb-eyebrow">
            <Glyph name={`num-${beat.n}` as GlyphName} className="mb-num" />
            <span className="mb-eyebrow-t">{eyebrow}</span>
          </p>
          <h2 className="mb-title" id={titleId} data-stamped={outcome || mark ? '1' : undefined}>
            <span className="mb-sr">{[l1, l2].filter(Boolean).join(' ')}</span>
            <span aria-hidden="true">
              <TitleLine text={l1} delay={0.1} />
              {l2 ? <TitleLine text={l2} delay={0.2} /> : null}
            </span>
            {outcome ? (
              <span
                className="mb-stamp mb-outcome"
                role="img"
                aria-label={outcome.aria}
                style={{ '--d': `${MOBILE_BAND_REVEAL_S.toFixed(2)}s` } as CSSProperties}
              >
                <StampMark label={outcome.label} tone={outcome.tone} size="sm" seed={outcome.seed} />
              </span>
            ) : mark ? (
              <span className="mb-stamp mb-outcome" aria-hidden="true" style={{ '--d': `${mark.at.toFixed(2)}s` } as CSSProperties}>
                <StampMark label={mark.label} size="sm" seed={mark.seed} />
              </span>
            ) : null}
          </h2>
          <p className="mb-body">{bandBody(beat)}</p>
          {beat.children ?? (
            <p className="mb-rcpt" data-held={resultAt !== undefined ? '' : undefined}>
              <span className="mb-rcpt-l">{line.label}</span>
              <span className="mb-rcpt-lead" aria-hidden="true" />
              <span className="mb-rcpt-v"><ReceiptValue value={line.value} size={13} /></span>
            </p>
          )}
          {example}
          <div className="mb-cta">
            {/* A hand-off CTA is caught by the page's capture-phase delegate (`delegateHandoff`), so
                it runs §4.15's hand-off instead of a bare navigation; the flag is still written. */}
            <span className="mb-btn-w" data-rcpt-handoff={cta.handoff ? '' : undefined}>
              <PaperButton
                label={cta.label}
                variant={beat.n === 1 ? 'primary' : 'secondary'}
                href={cta.href}
                external={cta.external}
                onClick={cta.handoff ? markHandoff : undefined}
                className="mb-btn"
              />
            </span>
            {beat.marginalia ? (
              <Hand voice="auditor" reveal={false} durMs={handMs} className="mb-hand">
                {handText}
              </Hand>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

/** §4.10's swatch inks, the four stamp tones in AERIAL.outcomes' order. */
const AERIAL_TONE: Record<string, string> = {
  long: 'var(--r-stamp-long)',
  short: 'var(--r-stamp-short)',
  void: 'var(--r-stamp-void)',
  violet: 'var(--r-stamp-violet)',
};

/**
 * THE AERIAL'S BAND (ERRATA 2026-12-04 19:45, "Mobile bands": every chapter that has copy on
 * desktop shows it in the MobileBand; 6h's copy is §4.10's caption). The same paper, serrated
 * edge, printer reveal and Director toggle as a beat's band, carrying the caption's three lines
 * as the desktop card prints them: line 1 in Doto at the caption role (§9.1's `--r-fs-caption`,
 * burning in like a band title, wrapped and balanced where a phone is too narrow for it), the
 * four outcomes after their stamp-ink swatches, and the illustrative note in `--r-ink-3`. No
 * eyebrow, no CTA and no note: the caption has none on desktop, and nothing may be invented
 * outside §4 (ERRATA 2026-12-03 19:03). It takes its own natural height, not the beats' shared
 * edge (`--mb-fit`): the crane before it has no band, so no edge is shared, and the aerial is the
 * shot that most needs the hole — every px of band is road the camera cannot show.
 */
export function MobileAerialBand({ trigger, openAt, roadsCut = false }: {
  trigger: ChapterId | readonly ChapterId[];
  /** As MobileBand's: inside its chapters, open only while this holds. */
  openAt?: MobileBandProps['openAt'];
  roadsCut?: boolean;
}) {
  const root = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, '');
  const key = typeof trigger === 'string' ? trigger : trigger.join(',');
  useBandToggle(root, key, openAt, undefined, false);
  const line1 = roadsCut ? AERIAL.line1Cut : AERIAL.line1;
  const body = line1.endsWith('.') ? line1.slice(0, -1) : line1;
  const titleId = `mb-${uid}-t`;
  return (
    <section
      ref={root}
      className="mb mb-aerial"
      data-r-mobile-band=""
      data-beat="aerial"
      data-trigger={key}
      data-open="0"
      data-motion={reduced ? 'reduced' : 'full'}
      aria-labelledby={titleId}
      inert
    >
      <style href="rcpt-mobile-band" precedence="medium">{BAND_CSS}</style>
      <Serration id={`mb-${uid}-s`} />
      <div className="mb-sheet">
        <div className="mb-col">
          <h2 className="mb-title mb-ac1" id={titleId}>
            <span className="mb-sr">{line1}</span>
            <span className="mb-tl" aria-hidden="true">
              <Burn size={20} burn={false} delay={0.1}>{body}</Burn>
              {body !== line1 ? (
                <span
                  className="r-dp"
                  style={{ '--dp-d': `${(0.1 + [...body].length * STAGGER.glyphBurn).toFixed(2)}s` } as CSSProperties}
                />
              ) : null}
            </span>
          </h2>
          <p className="mb-ac2">
            {AERIAL.outcomes.map((o) => (
              <span key={o.label} className="mb-ac-o">
                <span className="mb-ac-sw" aria-hidden="true" style={{ '--mb-sw': AERIAL_TONE[o.tone] } as CSSProperties} />
                {o.label}
              </span>
            ))}
          </p>
          <p className="mb-ac3">{AERIAL.line3}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * The serrated top edge: 8 px period, 4 px depth, a 1 px hair riding the teeth. The tile
 * is anchored at the band's centre (`x="50%"`), so the teeth meet the two side edges
 * symmetrically at any width instead of ending on a stub at the right.
 */
function Serration({ id }: { id: string }) {
  return (
    <svg className="mb-serr" aria-hidden="true" focusable="false" width="100%" height="5">
      <defs>
        <pattern id={id} x="50%" width="8" height="5" patternUnits="userSpaceOnUse">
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
 * B1's composer field (§4.5's field, in the band): a `--r-paper-lo` well with a 1.5u
 * `--r-ink` border and a 2u radius, a 2u `--r-violet` caret, the call typed over 2.0 s once
 * the band opens, then `SIGNED` (§4.5: Stencil, `--r-stamp-violet`, rot −8°). Pass it as
 * B1's `children`: it takes the receipt line's slot, because the call IS B1's receipt and
 * both cannot fit under 40 % of 812 px. Text: `LONG SOL · TP {tp} · SL {sl} · 24H`, filled with the
 * example call's levels (fx/introCopy `exampleValues`; the numbers live in src/stage/exampleCall.ts).
 */
export function MobileComposer({ text, typeIn = '1b' }: {
  text: string;
  /**
   * The chapter the call types over, glyph by glyph on its p, with SIGNED at its signP — desktop's
   * `COMPOSER_TIMING` on the same hold (art pass 2026-12-04 22:20: "composer typing within 1b and
   * SIGNED held to 1b's end"). Before it the field is empty with a blinking caret; after it, typed
   * and signed. Reduced motion prints it complete, as before.
   */
  typeIn?: ChapterId;
}) {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  // The field is two lines at every phone width (the example's call types 35 Martian glyphs,
  // 21 + 14; at 15u_m that needs ~350 px and the field has 336): break after the middle
  // separator, never inside a group, so `TP {tp}` and `SL {sl}` are never split. B1's note
  // (NOTE_AT_TYPED 0.6 of 35 = 21 glyphs) writes as the first line completes.
  const groups = text.split(' · ');
  const cut = Math.ceil(groups.length / 2);
  const lines = [
    `${groups.slice(0, cut).join(' · ')}${groups.length > cut ? ' ·' : ''}`,
    groups.slice(cut).join(' · '),
  ].filter(Boolean);
  const lens = lines.map((l) => [...l].length);
  const total = lens.reduce((a, b) => a + b, 0);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  const step = MOBILE_TYPE_S / Math.max(total, 1);

  // The scrub: one Director frame → how many glyphs are down and whether it is signed. Attribute
  // writes only when either changes, so a frame inside a glyph costs nothing (and no React state).
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || reduced) return undefined;
    const glyphs = Array.from(field.querySelectorAll<HTMLElement>('.mb-ty'));
    const n = glyphs.length;
    const sched = composerSchedule(COMPOSER_TIMING, n);
    const at = chapterIndex(typeIn);
    let shown = -1;
    let signed: boolean | null = null;
    // B1's note waits for the call (NOTE_AT_TYPED): held on the band while less is typed; a release
    // while the band is up writes it now, and that shortcut ends with the band's close.
    const band = field.closest<HTMLElement>('.mb');
    let hold: boolean | null = null;
    let go = false;
    field.setAttribute('data-scrub', '');
    const off = getDirector().onFrame((st) => {
      const d = chapterIndex(st.chapter) - at;
      const p = d < 0 ? -1 : d > 0 ? 2 : st.p;
      let k = 0;
      while (k < n && sched.glyphAt[k] <= p) k += 1;
      if (band) {
        const up = band.getAttribute('data-open') === '1';
        const h = k < n * NOTE_AT_TYPED;
        if (h !== hold) {
          const g = !h && hold !== null && up;
          if (g !== go) { go = g; band.toggleAttribute('data-note-go', g); }
          hold = h;
          band.toggleAttribute('data-note-hold', h);
        } else if (go && !up) { go = false; band.removeAttribute('data-note-go'); }
      }
      const sg = p >= sched.sign;
      if (k !== shown) {
        const lo = Math.max(0, Math.min(k, shown) - 1);
        const hi = Math.max(k, shown);
        for (let i = lo; i < hi && i < n; i += 1) {
          glyphs[i].toggleAttribute('data-on', i < k);
          glyphs[i].toggleAttribute('data-caret', i === k - 1);
        }
        shown = k;
        field.setAttribute('data-n', String(k));
        field.toggleAttribute('data-done', k >= n);
      }
      if (sg !== signed) { signed = sg; field.toggleAttribute('data-signed', sg); }
    });
    return () => {
      off();
      field.removeAttribute('data-scrub');
      band?.removeAttribute('data-note-hold');
      band?.removeAttribute('data-note-go');
      for (const g of glyphs) { g.removeAttribute('data-on'); g.removeAttribute('data-caret'); }
    };
  }, [reduced, typeIn, text]);

  return (
    <div
      ref={fieldRef}
      className="mb-field"
      role="group"
      aria-label="Example call"
      style={{ '--mb-step': `${step.toFixed(4)}s`, '--mb-type-at': `${TYPE_AT_S}s` } as CSSProperties}
    >
      <span className="mb-sr">{text}</span>
      <span className="mb-field-t" aria-hidden="true">
        {lines.map((l, li) => (
          <span key={li} className="mb-field-l">
            {[...l].map((g, i) => {
              const k = starts[li] + i;
              const cls = k === 0 ? 'mb-ty mb-ty-first' : k === total - 1 ? 'mb-ty mb-ty-last' : 'mb-ty';
              return (
                <span key={i} className={cls} style={{ '--d': `${(TYPE_AT_S + k * step).toFixed(3)}s` } as CSSProperties}>
                  {g}
                </span>
              );
            })}
          </span>
        ))}
      </span>
      <span className="mb-stamp mb-signed" style={{ '--d': `${(TYPE_AT_S + MOBILE_TYPE_S + 0.1).toFixed(2)}s` } as CSSProperties}>
        <StampMark label={COMPOSER.stamp} size="sm" />
      </span>
    </div>
  );
}

/** §4.9's leverage ruler, `1× · 2× · 3× · 5× · 10×`, as numbers (copy.ts `TICKET.ticks`). */
const TICKET_RUNGS: readonly number[] = TICKET.ticks.map((t) => Number.parseFloat(t));
/** B5's fee line, `BUILDER FEE` + `5 BPS → REGISTERED CALLER`: the label, its number, and the value after it. */
const FEE = {
  label: B5.lines[1].label,
  bps: Number.parseFloat(B5.lines[1].value),
  unit: B5.lines[1].value.replace(/^[\d.]+\s+/, ''),
};

/**
 * B5's COPIED (§4.9: Stencil, `--r-stamp-violet`; seed → −7.00°, the §4.9 angle), printed once the
 * ticket has typed. Seated on the title's second line, as B4's outcome is (MobileBand `mark`).
 */
export const COPIED_MARK: BandMark = { label: TICKET.stamp, seed: 'mobile-b5-5376', at: TYPE_AT_S + MOBILE_TYPE_S + 0.1 };

/**
 * B5's copy ticket (§4.9's anatomy, in the band): a carbon sheet with a perforated top edge
 * and a `--r-canary` under-ply peeking 6u at the bottom-right; `10 · 25 · 50 · 100 USDC`
 * with 100 taken by a hand tick and, on the same row, the leverage thumb sliding to 3× on the
 * `1× · 2× · 3× · 5× · 10×` ruler (TakePanel's constants); the `BUILDER FEE · 5 BPS → REGISTERED CALLER`
 * summary row alone under a dashed rule. Its `COPIED` prints beside the title (`COPIED_MARK`).
 */
export function MobileTicket({
  presets = TICKET.presets,
  pick = 100,
  rungs = TICKET_RUNGS,
  lev = TICKET.lev,
  feeBps = FEE.bps,
}: {
  presets?: readonly number[];
  pick?: number;
  rungs?: readonly number[];
  lev?: number;
  feeBps?: number;
}) {
  const at = rungs.indexOf(lev);
  return (
    <div
      className="mb-ticket"
      role="group"
      aria-label={`Copy order: ${pick} USDC at ${lev}×. Builder fee ${feeBps} bps to the caller, when registered as a Phoenix Flight builder.`}
    >
      <span className="perf mb-perf" aria-hidden="true" />
      {/* The reader's two choices on one row: the amount, then the leverage ruler. */}
      <span className="mb-pick" aria-hidden="true">
        <span className="mb-chips">
          {presets.map((p) => (
            <span key={p} className="mb-chip" data-pick={p === pick ? '1' : undefined}>
              <DotoNum value={p} size={11} burn={false} />
              {p === pick ? <Glyph name="tick" className="mb-tick" /> : null}
            </span>
          ))}
          <span className="mb-chip-u">{TICKET.unit}</span>
        </span>
        <span className="mb-lev" style={{ '--at': `${at / Math.max(rungs.length - 1, 1)}` } as CSSProperties}>
          <span className="mb-lev-k">LEV</span>
          <span className="mb-lev-rail">
            {rungs.map((r) => <span key={r} className="mb-lev-tick" />)}
            <span className="mb-lev-thumb" />
          </span>
          <span className="mb-lev-v"><DotoNum value={lev} unit="×" size={11} burn={false} /></span>
        </span>
      </span>
      {/* The summary row under §4.9's dashed rule: the fee, on a row of its own. */}
      <span className="mb-sum" aria-hidden="true">
        <span className="mb-fee">
          <span className="mb-fee-k">{FEE.label}</span>
          <span className="mb-fee-v"><DotoNum value={feeBps} size={11} burn={false} /> {FEE.unit}</span>
        </span>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// styles — one sheet, hoisted and de-duplicated by React 19 (`href` + `precedence`)
// ---------------------------------------------------------------------------

/**
 * The band's marks (SIGNED, COPIED, B4's outcome) print, not slam (ERRATA 2026-12-06 21:36): the
 * clip opens top to bottom in six raster rows over the slam's old 0.18 s, as the desktop cards'
 * marks do (printMark.ts). The wrapper is square and its StampMark is rotated inside it (measured
 * at 390 x 844: the rotated mark runs 19 % of the wrapper's height past its top and bottom, 2 %
 * past its sides), so the clip reaches 25 % above and below it and 10 % past its sides. Kept that
 * tight, the first row of ink lands one step in (30 ms), where the slam's first faint frame was.
 */
const MB_PRINT_SHUT = 'inset(-25% -10% 125% -10%)';
const MB_PRINT_OPEN = 'inset(-25% -10% -25% -10%)';
const FEED_IN = feedLinear(8);
const FEED_OUT = feedLinear(8, true);
/**
 * Without linear() (Safari before 17.2) a transition naming one is dropped whole, and the band
 * jumped in and out with no feed (WK18-09). Each band transition is written twice: first on the
 * `ink` curve the steps are sampled from (and its time-reverse for `off`), then on the steps; a
 * browser that cannot parse the second keeps the first.
 */
const FEED_IN_FB = 'cubic-bezier(0.12, 0.55, 0.25, 1)';
const FEED_OUT_FB = 'cubic-bezier(0.75, 0, 0.88, 0.45)';
/** Close: the content leaves first (0 – 0.5 s), then the paper feeds down. */
const CLOSE_FEED_AT_S = 0.5;
const CLOSE_FEED_S = 0.5;
/** A yield (closing inside its own chapters): the paper feeds down at once, in 0.4 s. */
export const MOBILE_BAND_YIELD_S = 0.4;
const YIELD_S = MOBILE_BAND_YIELD_S;

/*
 * Timeline, open (data-open 0 → 1):
 *
 *   paper feeds up        0.00 – 0.56   feed(8), already printed: body + CTA ride up
 *   title burns           0.10 – 0.95   Burn's 0.4 s per glyph on a 0.05 s stagger
 *   eyebrow numeral       0.45 – 0.80   drawn on (dashoffset), pen
 *   eyebrow words         0.50 – ≤1.35  the Caller's wipe, 0.06 s/glyph, capped to the reveal
 *   receipt line          0.60 – ≤1.40  typed on, 0.03 s/glyph, stepped
 *   B4 outcome stamp      1.40          printed, 6 rows (§4.8: after the result has printed)
 *   Auditor's note        1.40 – …      0.06 s/glyph with the pen tip (§6)
 *   typing (B1, B5)       0.75 – 2.75   2.0 s, then the stamp at 2.85
 *
 * Close (1 → 0): note un-writes 0–0.2, stamps lift 0–0.15, CTA 0.1–0.3, receipt and
 * body un-burn 0.15–0.4, title un-burns 0.2–0.5, eyebrow 0.25–0.45, paper feeds down
 * 0.5–1.0 on the time-reversed feed(8); hidden at 1.0.
 *
 * Yield (1 → 0 inside the band's own chapters, `data-yield`): the same un-burns, but the paper
 * feeds down from 0 to 0.4 at once; hidden at 0.4.
 */
const BAND_CSS = `
.mb {
  /* --r-um and the §9.1 roles are tokens.css's (see THE UNIT in the header). The control
     scale is the band's: a 48u button never under the 44 px touch target. */
  --r-k: max(var(--r-um), calc(44px / 48));
  /* §5.4's space scale in u_m. */
  --s1: calc(4 * var(--r-um));
  --s2: calc(8 * var(--r-um));
  --s3: calc(12 * var(--r-um));
  --s4: calc(16 * var(--r-um));
  --s5: calc(24 * var(--r-um));
  /* Every beat lands its serrated edge on the same line: --mb-fit, the tallest band measured
     (fitBands above). This is the line before the first measurement: B3 at 390 × 844 with its
     EXAMPLE caption and its two-line note row, 326.8 px of sheet. */
  --mb-minh: calc(327 * var(--r-um));
  /* The most lines a body prints (fitBody above): §9.1's two, and the third B5's verbatim first
     sentence needs below 409 px. A longer body, or one that would break the 40 % cap, is left out. */
  --mb-body-max: 3;
  /* The Auditor's note writes once the reveal is out; a held result (data-resolved) moves it up. */
  --mb-hand-at: ${HAND_AT_S}s;

  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  /* The 40 % guard, of the HELD height (r19, intro19): iOS's toolbar collapsing grows 40dvh by
     ~33 px mid-read (664 → 746), and the band grew into it, moving its edge and the hole's foot
     with it. \`--r-vh\` holds through any height change under RVH_MIN_DH (scroll.ts), so the guard
     is a share of the layout the page was read in; never more than 40 % of what is visible. At
     390 × 844 \`--r-vh\` is 844 px: 40dvh, to the pixel. */
  --mb-cap: min(40dvh, calc(0.4 * var(--r-vh, 100vh)));
  max-height: var(--mb-cap);
  color: var(--r-ink);
  transform: translate3d(0, calc(100% + 2px), 0);
  visibility: hidden;
  transition:
    transform ${CLOSE_FEED_S}s ${FEED_OUT_FB} ${CLOSE_FEED_AT_S}s,
    visibility 0s linear ${CLOSE_FEED_AT_S + CLOSE_FEED_S}s;
  transition:
    transform ${CLOSE_FEED_S}s ${FEED_OUT} ${CLOSE_FEED_AT_S}s,
    visibility 0s linear ${CLOSE_FEED_AT_S + CLOSE_FEED_S}s;
}
.mb[data-open="1"] {
  transform: translate3d(0, 0, 0);
  visibility: visible;
  transition:
    transform ${FEED_S}s ${FEED_IN_FB} 0s,
    visibility 0s linear 0s;
  transition:
    transform ${FEED_S}s ${FEED_IN} 0s,
    visibility 0s linear 0s;
}
/* Yielding inside its own chapters (the spike's band, as the manifesto starts to print): the paper
   feeds down at once, its ink un-burning on the way, with no hold first. */
.mb[data-motion="full"][data-open="0"][data-yield="1"] {
  transition:
    transform ${YIELD_S}s ${FEED_OUT_FB} 0s,
    visibility 0s linear ${YIELD_S}s;
  transition:
    transform ${YIELD_S}s ${FEED_OUT} 0s,
    visibility 0s linear ${YIELD_S}s;
}
/* From 7b on (BAND_FREEZE_FROM) a closed band is shut on the frame, its ink with it: nothing in a
   band slides or un-burns over the manifesto (art pass 2026-12-04 22:20). */
.mb[data-snap][data-open="0"],
.mb[data-snap][data-open="0"] *,
.mb[data-snap][data-open="0"] *::before,
.mb[data-snap][data-open="0"] *::after { transition: none !important; animation: none !important; }
/* fitBands(): the sheet's natural height, read with the shared min-height AND the 40 % guard
   released (under the guard a band that overflows measures exactly the cap) */
.mb[data-measure] { max-height: none !important; }
.mb[data-measure] .mb-sheet { min-height: 0 !important; }
.mb-serr { display: block; flex: none; width: 100%; height: 5px; margin-bottom: -1px; }
.mb-sheet {
  flex: 0 1 auto;
  min-height: min(var(--mb-fit, var(--mb-minh)), calc(var(--mb-cap, 40dvh) - 4px));
  display: flex;
  flex-direction: column;
  /* The last guard: if the content ever exceeds the cap, it overflows at the TOP, so the
     CTA is never what is cut. */
  justify-content: flex-end;
  overflow: clip;
  background: var(--r-paper-hi);
  padding: var(--s2) var(--s4) max(var(--s3), env(safe-area-inset-bottom));
  padding-left: max(var(--s4), env(safe-area-inset-left));
  padding-right: max(var(--s4), env(safe-area-inset-right));
}
.mb-col {
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;
  width: min(100%, max(calc(358 * var(--r-um)), 560px));
  margin-inline: auto;
}
/* Read aloud, never seen: clipped to nothing, but laid out from the band's top-left at its width
   and wrapped, so no glyph box of the hidden title runs off the screen's right edge (a 1 px nowrap
   box put "…62 ·" at x 357–402 on a 360 phone; ERRATA 2026-12-04 19:45). */
.mb-sr {
  position: absolute; left: 0; top: 0; width: 100%; height: 1px; margin: 0; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: normal;
}

/* eyebrow — the circled numeral (a hand MARK) and the Caller's ballpoint phrase (§4.4) */
.mb-eyebrow {
  margin: 0 0 var(--s1);
  display: flex;
  align-items: center;
  gap: var(--s2);
  color: var(--r-violet);
  min-height: var(--r-fs-eyebrow-num);
}
.mb-num { flex: none; width: var(--r-fs-eyebrow-num); height: var(--r-fs-eyebrow-num); color: var(--r-violet); }
.mb-num path { stroke-dasharray: 1; }
.mb-eyebrow-t {
  display: inline-block;
  font-family: var(--r-ff-hand), cursive;
  font-size: var(--r-fs-eyebrow);
  line-height: 1.05;
  rotate: -3deg; /* the Caller's angle, paper.css .r-hand[data-voice="caller"] */
  -webkit-text-stroke: 0.012em currentColor;
}

/* title — §5.9's fit rule with the mobile content width (358u_m) and the mobile floor */
.mb-title {
  --r-content-w: calc(358 * var(--r-um));
  --n: 10;
  --r-title-fit: calc(var(--r-content-w) / (0.62 * var(--n)));
  position: relative;
  margin: 0;
  font-weight: inherit;
  font-size: max(min(var(--r-fs-beat-title), var(--r-title-fit)), 34px);
  line-height: 0.96;
  color: var(--r-ink);
}
.mb-tl { display: block; white-space: nowrap; }
.mb-tl .r-burn { line-height: inherit; }
/* B4's outcome stamp, seated right of the title's second line (§4.8); B5's COPIED sits there too. */
.mb-outcome {
  position: absolute;
  right: 0;
  bottom: 0.08em;
  line-height: 1;
}

/* body — Newsreader, the first sentence whole (fitBody): never clamped mid-sentence. The clamp is
   only the guard for a frame before the first measure. Set 'pretty' (ERRATA 2026-12-04 19:45): a
   last line is never one word ('…stop / attached.' at 360–393 px on B5). */
.mb-body {
  margin: var(--s2) 0 0;
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
  line-height: 1.30;
  text-wrap: pretty;
  color: var(--r-ink-2);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  max-width: 34em;
}
.mb[data-nobody] .mb-body { display: none; }
.mb[data-tight] .mb-eyebrow { display: none; }
/* B5's COPIED is set at −7° on the title's second line, so its lower-left corner hangs below the
   line. With no body between the title and the ticket it overprinted the ticket's perforated top
   edge by ~2 px (375 × 553, tight: introFc r18). Wherever B5 prints no body, the mark sits 4 px
   higher; the band's height is unchanged. */
.mb[data-beat="5"][data-nobody] .mb-outcome,
.mb[data-beat="5"][data-tight] .mb-outcome { bottom: calc(0.08em + 4px); }
/* A body on its third line buys it back from the proof block under it: the ticket's top margin,
   padding and row gap give up 10u in all, so B5 stays under the 40 % cap at 360–390 px. */
.mb[data-body-lines="3"] .mb-ticket {
  margin-top: var(--s1);
  padding-block: calc(6 * var(--r-um));
  gap: calc(6 * var(--r-um));
}

/* the one receipt line — Martian, a dotted leader between label and value (§4.4) */
.mb-rcpt {
  margin: var(--s2) 0 0;
  display: flex;
  align-items: baseline;
  gap: var(--s2);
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
  min-width: var(--s3);
  height: 2px;
  align-self: center;
  margin-top: 0.35em;
  /* r-lead: 1.5u dots at a 4u pitch, --r-rule (§4.4) */
  background-image: radial-gradient(circle, var(--r-ink-3) 0.75px, transparent 1.05px);
  background-size: max(calc(4 * var(--r-um)), 4px) 2px;
  background-repeat: repeat-x;
}
.mb .mb-num-v, .mb .mb-ticket .r-num { font-size: inherit; letter-spacing: inherit; }

/* CTA row: the button, and the Auditor's one line right-aligned on the same margin on every
   beat — beside the button when it fits, above it when it cannot (wrap-reverse) */
.mb-cta {
  margin-top: auto;
  padding-top: var(--s2);
  display: flex;
  flex-wrap: wrap-reverse;
  align-items: center;
  column-gap: var(--s3);
  row-gap: var(--s3);
}
.mb-btn-w, .mb-btn { flex: none; }
.mb-btn-w { display: inline-flex; }
/* ERRATA 04:30: the example caption under the proof it qualifies — set like the label it is. */
.mb .mb-ex { align-self: flex-start; margin-top: var(--s1); }
.mb .r-hand.mb-hand {
  /* §9.1: never below max(27u_m, 26px) on a phone, so the Auditor's 0.92× is not applied
     here; his other three differences (graphite, +2°, no stroke) are the voice. */
  font-size: var(--r-fs-hand);
  line-height: 1.1;
  white-space: nowrap;
  margin-left: auto;
  max-width: 100%;
}

/* B1 composer field — §4.5's well */
.mb-field {
  position: relative;
  margin: var(--s2) 0 0;
  display: flex;
  align-items: center;
  min-height: calc(var(--r-fs-field) * 1.3 * 2 + 2 * var(--s2));
  padding: var(--s2) var(--s3);
  background: var(--r-paper-lo);
  border: calc(1.5 * var(--r-um)) solid var(--r-ink);
  border-radius: calc(2 * var(--r-um));
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  color: var(--r-ink);
}
.mb-field-t {
  font-size: var(--r-fs-field);
  line-height: 1.3;
  white-space: pre;
}
.mb-field-l { display: block; }
.mb-ty { position: relative; }
/* The caret: a 2u --r-violet bar (§4.5) after the glyph just typed; blinking at 1.0 s wall
   clock before the first glyph and after the last (§5.5 allows the caret). */
.mb-ty::after, .mb-ty-first::before {
  content: '';
  position: absolute;
  top: 0.12em;
  bottom: 0.08em;
  width: calc(2 * var(--r-um));
  background: var(--r-violet);
  opacity: 0;
  pointer-events: none;
}
.mb-ty::after { right: calc(-1.5 * var(--r-um)); }
.mb-ty-first::before { left: calc(-1.5 * var(--r-um)); }

/* B5 copy ticket — §4.9's carbon sheet */
.mb-ticket {
  position: relative;
  margin: var(--s2) calc(6 * var(--r-um)) var(--s1) 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--s2);
  padding: var(--s2) var(--s3);
  background: color-mix(in srgb, var(--r-ply-white) 90%, var(--r-carbon) 10%);
  border: 1px solid var(--r-hair-2);
  border-top: 0;
  /* the canary under-ply, peeking 6u at the bottom-right */
  box-shadow:
    calc(6 * var(--r-um)) calc(6 * var(--r-um)) 0 -1px var(--r-canary),
    calc(6 * var(--r-um)) calc(6 * var(--r-um)) 0 0 var(--r-hair-2);
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-size: var(--r-fs-label);
  line-height: 1.45;
  color: var(--r-ink);
}
.mb-perf { position: absolute; left: 0; right: 0; top: calc(-2px); }
.mb-chips { display: flex; align-items: center; gap: var(--s1); }
.mb-chip {
  position: relative;
  min-width: calc(34 * var(--r-um));
  padding: calc(3 * var(--r-um)) var(--s1);
  text-align: center;
  border: 1px solid var(--r-rule);
  background: var(--r-paper-hi);
}
.mb-chip[data-pick="1"] { border: calc(1.5 * var(--r-um)) solid var(--r-ink); }
.mb-tick {
  position: absolute;
  right: calc(-0.4 * max(calc(22 * var(--r-um)), 18px));
  top: calc(-0.5 * max(calc(22 * var(--r-um)), 18px));
  width: max(calc(22 * var(--r-um)), 18px);
  height: max(calc(22 * var(--r-um)), 18px);
  color: var(--r-violet);
}
.mb-tick path { stroke-dasharray: 1; stroke-width: 2.2; }
.mb-chip-u { margin-left: var(--s1); color: var(--r-ink-3); }
/* The choices row: the amount chips, then the leverage ruler at the row's far end. */
.mb-pick {
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s3);
}
.mb-sum {
  align-self: stretch;
  display: flex;
  align-items: center;
  gap: var(--s3);
  padding-top: var(--s1);
  /* §4.9: the summary row sits under a dashed --r-rule */
  background: repeating-linear-gradient(to right, var(--r-rule) 0 3px, transparent 3px 6px) top / 100% 1px no-repeat;
}
.mb-lev { --mb-rail: calc(52 * var(--r-um)); display: flex; align-items: center; gap: calc(6 * var(--r-um)); min-height: calc(18 * var(--r-um)); white-space: nowrap; }
.mb-lev-k { color: var(--r-ink-3); }
.mb-lev-rail {
  position: relative;
  width: var(--mb-rail);
  height: calc(10 * var(--r-um));
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: linear-gradient(var(--r-ink-3), var(--r-ink-3)) center / 100% 1px no-repeat;
}
.mb-lev-tick { width: 1px; height: max(calc(7 * var(--r-um)), 6px); background: var(--r-ink-3); }
.mb-lev-thumb {
  position: absolute;
  top: 50%;
  left: 0;
  --mb-th: max(calc(12 * var(--r-um)), 10px);
  width: var(--mb-th);
  height: var(--mb-th);
  margin: calc(-0.5 * var(--mb-th)) 0 0 calc(-0.5 * var(--mb-th));
  border: 1.5px solid var(--r-ink);
  border-radius: 999px;
  background: var(--r-paper-hi);
}
.mb-lev-v { min-width: 1.6em; }
.mb-fee { display: flex; gap: calc(6 * var(--r-um)); white-space: nowrap; }
.mb-fee-k { color: var(--r-ink-3); }
.mb-fee-v { color: var(--r-ink); }
/* Below 350 px the fee line meets the 11 px floor (291 px of text in a 276 px row at 320, measured):
   it sets in the house mono's condensed cut (Martian Mono's wdth axis, layout.tsx) rather than wrap
   — a second line would lift B5's band past its cap, and the cut is the same face, narrower. */
@media (max-width: 349.98px) {
  .mb-fee { font-variation-settings: "wdth" 87.5; }
}
.mb-stamp { position: absolute; line-height: 1; }
.mb-signed { right: var(--s3); top: 50%; translate: 0 -50%; }

/* ---- the aerial's band (MobileAerialBand): §4.10's caption on the band's paper --------- */
.mb-aerial .mb-sheet { min-height: 0; }
.mb-title.mb-ac1 {
  font-size: var(--r-fs-caption);
  line-height: 1.2;
  text-wrap: balance;
}
.mb-aerial .mb-tl { white-space: normal; }
.mb-ac2, .mb-ac3 {
  margin: 0;
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-size: var(--r-fs-label);
  line-height: 1.5;
}
.mb-ac2 {
  margin-top: var(--s3);
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--s3);
  row-gap: 2px;
  letter-spacing: 0.05em;
  color: var(--r-ink);
}
.mb-ac-o { display: inline-flex; align-items: center; gap: calc(6 * var(--r-um)); white-space: nowrap; }
.mb-ac-sw {
  flex: none;
  width: max(calc(10 * var(--r-um)), 8px);
  height: max(calc(10 * var(--r-um)), 8px);
  background: var(--mb-sw);
  border-radius: 1px;
  rotate: -4deg;
}
/* pretty, as the desktop card sets it: no one-word last line */
.mb-ac3 { margin-top: var(--s2); letter-spacing: 0.03em; color: var(--r-ink-3); text-wrap: pretty; }
/* The two label lines type on after the title, the receipt line's stepped wipe (§5.5). */
.mb-aerial .mb-ac2, .mb-aerial .mb-ac3 { clip-path: inset(-20% 100% -20% 0); transition: clip-path 0.2s var(--r-ease-pen) 0.15s; }
.mb-aerial[data-open="1"] .mb-ac2 { clip-path: inset(-20% -2px -20% 0); transition: clip-path 0.36s steps(24, end) ${RCPT_AT_S}s; }
.mb-aerial[data-open="1"] .mb-ac3 { clip-path: inset(-20% -2px -20% 0); transition: clip-path 0.36s steps(24, end) ${(RCPT_AT_S + 0.3).toFixed(2)}s; }
.mb-aerial[data-motion="reduced"] .mb-ac2, .mb-aerial[data-motion="reduced"] .mb-ac3 { clip-path: none; }
@media (orientation: landscape) and (max-height: 500px) {
  .mb-aerial .mb-col { display: flex; }
}

/* ---- the reveal: closed state, with the CLOSING transitions ------------------------- */
.mb[data-open="0"] .r-burn-g { font-weight: 120; color: var(--r-preheat); }
.mb[data-open="0"] .mb-tl .r-burn-g { transition-duration: 0.3s; transition-delay: 0.2s !important; }
.mb .mb-tl .r-dp { transition: background-color 0.4s var(--r-ease-pen) var(--dp-d, 0s); }
.mb[data-open="0"] .mb-tl .r-dp { background-color: var(--r-preheat); transition-delay: 0.2s; }

.mb .mb-num path { stroke-dashoffset: 1.06; transition: stroke-dashoffset 0.2s var(--r-ease-pen) 0.25s; }
.mb .mb-eyebrow-t { clip-path: inset(-0.2em 100% -0.3em -0.1em); transition: clip-path 0.2s var(--r-ease-pen) 0.25s; }
.mb .mb-body { color: var(--r-preheat); transition: color 0.25s var(--r-ease-pen) 0.15s; }
.mb .mb-rcpt { clip-path: inset(-2px 100% -2px 0); transition: clip-path 0.25s var(--r-ease-pen) 0.15s; }
.mb .mb-cta { opacity: 0; transition: opacity 0.2s var(--r-ease-pen) 0.1s; }
.mb .mb-ex { opacity: 0; transition: opacity 0.2s var(--r-ease-pen) 0.15s; }
.mb[data-open="0"] .r-hand.mb-hand .r-hand-wipe { clip-path: inset(-0.3em 100% -0.3em -0.3em); transition: clip-path 0.2s var(--r-ease-pen) 0s; }
.mb[data-open="0"] .r-hand.mb-hand .r-hand-tip { left: 0; transition: none; }
.mb .mb-stamp { opacity: 0; clip-path: ${MB_PRINT_SHUT}; transition: opacity 0.15s linear 0s, clip-path 0s linear 0.15s; }
.mb .mb-ty { opacity: 0; transition: opacity 0.15s linear 0.1s; }
.mb .mb-chip[data-pick="1"] .mb-tick path { stroke-dashoffset: 1.06; transition: stroke-dashoffset 0.15s linear 0s; }
.mb .mb-lev-thumb { translate: 0 0; transition: translate 0.2s var(--r-ease-pen) 0s; }

/* ---- open ---------------------------------------------------------------------------- */
.mb[data-open="1"] .mb-num path { stroke-dashoffset: 0; transition: stroke-dashoffset 0.35s var(--r-ease-pen) 0.45s; }
.mb[data-open="1"] .mb-eyebrow-t {
  clip-path: inset(-0.2em -0.2em -0.3em -0.1em);
  transition: clip-path var(--mb-eb-dur) var(--r-ease-pen) ${EYEBROW_AT_S}s;
}
/* body and CTA are printed on the paper and ride up with it */
.mb[data-open="1"] .mb-body { color: var(--r-ink-2); transition: color 0s linear 0s; }
.mb[data-open="1"] .mb-cta { opacity: 1; transition: opacity 0s linear 0s; }
/* the caption prints with the receipt line it qualifies */
.mb[data-open="1"] .mb-ex { opacity: 1; transition: opacity 0.2s linear var(--mb-rcpt-at, ${RCPT_AT_S}s); }
.mb[data-open="1"] .mb-rcpt {
  clip-path: inset(-2px 0 -2px 0);
  transition: clip-path var(--mb-rcpt-dur) steps(var(--mb-rcpt-n), end) var(--mb-rcpt-at, ${RCPT_AT_S}s);
}
/* The picture has arrived (MobileBand arriveAt): the line is printed with the paper, its caption
   with it, and a type-on still running is finished on this frame (dropping the transition ends it
   at its end value). ERRATA 2026-12-05 10:40. */
.mb[data-open="1"][data-arrived] .mb-rcpt,
.mb[data-open="1"][data-arrived] .mb-ex { transition: none; }
/* An arriving band (MobileBand arriveAt: B2, B3) runs its reveal on a short clock, in the band's
   order (ERRATA 2026-12-06 01:55 (e)): title 0 – 0.36 s, numeral 0.04 – 0.24, the Caller's words
   0.08 – ≤ 0.34, and only then the receipt line and its caption (--mb-rcpt-at 0.38 – 0.68). The
   burn's own per-glyph delays are inline (Burn), so the short stagger is set per glyph here. */
.mb[data-motion="full"][data-arrive][data-open="1"] .mb-tl .r-burn-g { transition-duration: ${ARRIVE_BURN_S}s; }
${Array.from({ length: ARRIVE_GLYPHS }, (_, i) => `.mb[data-motion="full"][data-arrive][data-open="1"] .mb-tl .r-burn-g:nth-child(${i + 1}) { transition-delay: ${(i * ARRIVE_STAGGER_S).toFixed(3)}s !important; }
.mb[data-motion="full"][data-arrive][data-open="1"] .mb-tl + .mb-tl .r-burn-g:nth-child(${i + 1}) { transition-delay: ${(ARRIVE_LINE2_S + i * ARRIVE_STAGGER_S).toFixed(3)}s !important; }`).join('\n')}
.mb[data-motion="full"][data-arrive][data-open="1"] .mb-tl .r-dp { transition: background-color ${ARRIVE_BURN_S}s var(--r-ease-pen) ${ARRIVE_BURN_S}s; }
.mb[data-motion="full"][data-arrive][data-open="1"] .mb-num path { transition: stroke-dashoffset ${ARRIVE_NUM_S}s var(--r-ease-pen) ${ARRIVE_NUM_AT_S}s; }
.mb[data-motion="full"][data-arrive][data-open="1"] .mb-eyebrow-t { transition: clip-path var(--mb-eb-dur) var(--r-ease-pen) ${ARRIVE_EB_AT_S}s; }
/* The hand-off to an arriving band (ARRIVE_OUT_S above): the band it replaces, before or after it on
   the ladder, un-writes its eyebrow at once, so one chapter's eyebrow is on the frame at a time. */
.mb[data-motion="full"][data-open="0"]:has(~ .mb[data-arrive][data-open="1"]) .mb-eyebrow-t,
.mb[data-arrive][data-open="1"] ~ .mb[data-motion="full"][data-open="0"] .mb-eyebrow-t { transition: clip-path ${ARRIVE_OUT_S}s var(--r-ease-pen) 0s; }
.mb[data-motion="full"][data-open="0"]:has(~ .mb[data-arrive][data-open="1"]) .mb-num path,
.mb[data-arrive][data-open="1"] ~ .mb[data-motion="full"][data-open="0"] .mb-num path { transition: stroke-dashoffset ${ARRIVE_OUT_S}s var(--r-ease-pen) 0s; }
/* ...and on the arrival frame the eyebrow and title are finished with the line, so a fast reader
   never sees the line printed under a title still burning. */
.mb[data-motion="full"][data-arrive][data-open="1"][data-arrived] .mb-tl .r-burn-g,
.mb[data-motion="full"][data-arrive][data-open="1"][data-arrived] .mb-tl .r-dp,
.mb[data-motion="full"][data-arrive][data-open="1"][data-arrived] .mb-num path,
.mb[data-motion="full"][data-arrive][data-open="1"][data-arrived] .mb-eyebrow-t { transition: none !important; }
.mb[data-open="1"] .r-hand.mb-hand .r-hand-wipe {
  clip-path: inset(-0.3em -0.3em -0.3em -0.3em);
  transition: clip-path var(--r-hand-dur) var(--r-ease-pen) var(--mb-hand-at);
}
.mb[data-open="1"] .r-hand.mb-hand .r-hand-tip {
  left: 100%;
  transition: left var(--r-hand-dur) var(--r-ease-pen) var(--mb-hand-at);
  animation:
    mb-on var(--r-hand-dur) linear var(--mb-hand-at) 1,
    mb-fade 0.2s linear calc(var(--mb-hand-at) + var(--mb-hand-ms, 0s)) 1;
}
.mb[data-open="1"] .mb-stamp {
  opacity: 1;
  clip-path: ${MB_PRINT_OPEN};
  transition: opacity 0s linear var(--d, 0s), clip-path 0.18s ${PRINT_CSS_STEPS} var(--d, 0s);
}
.mb[data-open="1"] .mb-ty { opacity: 1; transition: opacity 0s linear var(--d, 0s); }
.mb[data-open="1"] .mb-ty::after { animation: mb-on var(--mb-step) linear var(--d) 1; }
.mb[data-open="1"] .mb-ty-first::before { animation: mb-blink var(--mb-type-at) steps(1, end) 0s 1; }
.mb[data-open="1"] .mb-ty-last::after {
  animation:
    mb-on var(--mb-step) linear var(--d) 1,
    mb-blink 1s steps(1, end) calc(var(--d) + var(--mb-step)) infinite;
}
/* B5: the reader's choices land on the printed ticket — 100 ticked, the thumb to 3× */
.mb[data-open="1"] .mb-chip[data-pick="1"] .mb-tick path {
  stroke-dashoffset: 0;
  transition: stroke-dashoffset 0.35s var(--r-ease-pen) ${(TYPE_AT_S + 0.3).toFixed(2)}s;
}
.mb[data-open="1"] .mb-lev-thumb {
  translate: calc(var(--at, 0) * var(--mb-rail)) 0;
  transition: translate 0.6s var(--r-ease-pen) ${(TYPE_AT_S + 0.9).toFixed(2)}s;
}
@keyframes mb-on { from { opacity: 1; } to { opacity: 1; } }
@keyframes mb-fade { from { opacity: 1; } to { opacity: 0; } }
@keyframes mb-blink { 0% { opacity: 1; } 50% { opacity: 0; } }

/* ---- B1's composer, scrubbed over 1b (MobileComposer, art pass 2026-12-04 22:20) ------
   The glyphs and SIGNED follow the Director's p, as the desktop card's do, not the reveal's clock:
   empty with a blinking caret before 1b, typed glyph by glyph inside it, signed at signP. */
.mb[data-motion="full"] .mb-field[data-scrub] .mb-ty { opacity: 0; transition: opacity 0.15s linear 0.1s; }
.mb[data-motion="full"][data-open="1"] .mb-field[data-scrub] .mb-ty[data-on] { opacity: 1; transition: none; }
.mb[data-motion="full"] .mb-field[data-scrub] .mb-ty::after,
.mb[data-motion="full"] .mb-field[data-scrub] .mb-ty-first::before { animation: none; opacity: 0; }
.mb[data-motion="full"][data-open="1"] .mb-field[data-scrub]:not([data-signed]) .mb-ty[data-caret]::after { opacity: 1; }
.mb[data-motion="full"][data-open="1"] .mb-field[data-scrub][data-n="0"] .mb-ty-first::before { animation: mb-blink 1s steps(1, end) infinite; }
.mb[data-motion="full"][data-open="1"] .mb-field[data-scrub][data-done]:not([data-signed]) .mb-ty-last::after { animation: mb-blink 1s steps(1, end) infinite; }
.mb[data-motion="full"] .mb-field[data-scrub] .mb-signed { opacity: 0; clip-path: ${MB_PRINT_SHUT}; transition: opacity 0.15s linear 0s, clip-path 0s linear 0.15s; }
.mb[data-motion="full"][data-open="1"] .mb-field[data-scrub][data-signed] .mb-signed {
  opacity: 1;
  clip-path: ${MB_PRINT_OPEN};
  transition: opacity 0s linear 0s, clip-path 0.18s ${PRINT_CSS_STEPS} 0s;
}

/* ---- a held result (MobileBand resultAt; B4 until the mobile snap, T 31.3) ---------------
   One dot run under the leader AND the value: the label's and the value's own paper knock it out
   (each reaching back over the row's gap), so while the value is held the line reads as its label
   over an unbroken dotted field, and as the value types its paper takes the dots glyph by glyph.
   The run sits where the leader's own dots sit (the leader's centre line + 0.175em). */
.mb-rcpt[data-held] {
  background-image: radial-gradient(circle, var(--r-ink-3) 0.75px, transparent 1.05px);
  background-size: max(calc(4 * var(--r-um)), 4px) 2px;
  background-repeat: repeat-x;
  background-position: 0 calc(50% + 0.175em);
}
.mb-rcpt[data-held] .mb-rcpt-lead { background: none; }
.mb-rcpt[data-held] .mb-rcpt-l { position: relative; background: var(--r-paper-hi); padding-right: var(--s2); margin-right: calc(-1 * var(--s2)); }
.mb-rcpt[data-held] .mb-rcpt-v {
  position: relative;
  background: var(--r-paper-hi);
  padding-left: var(--s2);
  margin-left: calc(-1 * var(--s2));
  clip-path: inset(-2px -2px -2px 0);
  transition: clip-path var(--mb-val-dur) steps(var(--mb-val-n), end) 0s;
}
.mb[data-pend] .mb-rcpt[data-held] .mb-rcpt-v { clip-path: inset(-2px 100% -2px 0); transition: clip-path 0.2s var(--r-ease-pen) 0s; }
.mb[data-open="1"][data-pend] .mb-outcome { opacity: 0; clip-path: ${MB_PRINT_SHUT}; transition: opacity 0.15s linear 0s, clip-path 0s linear 0.15s; }
.mb[data-open="1"][data-pend] .r-hand.mb-hand .r-hand-wipe { clip-path: inset(-0.3em 100% -0.3em -0.3em); transition: clip-path 0.2s var(--r-ease-pen) 0s; }
.mb[data-open="1"][data-pend] .r-hand.mb-hand .r-hand-tip { left: 0; opacity: 0; animation: none; transition: none; }
/* Released while the band is up: the value types now, the outcome prints after it, the note after that. */
.mb[data-resolved] { --mb-hand-at: 0.75s; }
/* B1's note waits for the call (MobileComposer, NOTE_AT_TYPED): unwritten while less than 0.6 of
   it is typed; released while the band is up, it writes at once. */
.mb[data-open="1"][data-note-hold] .r-hand.mb-hand .r-hand-wipe { clip-path: inset(-0.3em 100% -0.3em -0.3em); transition: clip-path 0.2s var(--r-ease-pen) 0s; }
.mb[data-open="1"][data-note-hold] .r-hand.mb-hand .r-hand-tip { left: 0; opacity: 0; animation: none; transition: none; }
.mb[data-note-go] { --mb-hand-at: 0.1s; }
.mb[data-open="1"][data-resolved] .mb-outcome { transition: opacity 0s linear 0.5s, clip-path 0.18s ${PRINT_CSS_STEPS} 0.5s; }

/* ---- frozen (MobileBand freezeFrom; the spike's band from 7b on) ---------------------------
   The print holds its final state: the paper still feeds (the yield to the manifesto), but no
   glyph re-burns, re-types or re-writes on the way down or back up. */
.mb[data-motion="full"][data-frozen] *,
.mb[data-motion="full"][data-frozen] *::before,
.mb[data-motion="full"][data-frozen] *::after { transition: none !important; animation: none !important; }
.mb[data-frozen] .mb-cta,
.mb[data-frozen] .mb-ex,
.mb[data-frozen] .mb-ty,
.mb[data-frozen] .mb-stamp { opacity: 1 !important; clip-path: none !important; }
.mb[data-frozen] .mb-body { color: var(--r-ink-2) !important; }
.mb[data-frozen] .mb-rcpt,
.mb[data-frozen] .mb-rcpt-v,
.mb[data-frozen] .mb-eyebrow-t,
.mb[data-frozen] .r-hand.mb-hand .r-hand-wipe { clip-path: none !important; }
.mb[data-frozen] .r-hand.mb-hand .r-hand-tip { opacity: 0 !important; }
.mb[data-frozen] .mb-num path { stroke-dashoffset: 0 !important; }
.mb[data-frozen] .r-burn-g { font-weight: inherit !important; color: inherit !important; }
.mb[data-frozen] .mb-tl .r-dp { background-color: currentColor !important; }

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
.mb[data-motion="reduced"] *::after { transition: none !important; animation: none !important; }
.mb[data-motion="reduced"] .mb-cta,
.mb[data-motion="reduced"] .mb-ex,
.mb[data-motion="reduced"] .mb-ty,
.mb[data-motion="reduced"] .mb-stamp { opacity: 1; clip-path: none; }
.mb[data-motion="reduced"] .mb-body { color: var(--r-ink-2); }
.mb[data-motion="reduced"] .mb-rcpt,
.mb[data-motion="reduced"] .mb-eyebrow-t,
.mb[data-motion="reduced"] .r-hand.mb-hand .r-hand-wipe { clip-path: none; }
.mb[data-motion="reduced"] .r-hand.mb-hand .r-hand-tip { opacity: 0; }
.mb[data-motion="reduced"] .mb-num path,
.mb[data-motion="reduced"] .mb-tick path { stroke-dashoffset: 0; }
.mb[data-motion="reduced"] .r-burn-g { font-weight: inherit; color: inherit; }
.mb[data-motion="reduced"] .mb-tl .r-dp { background-color: currentColor; }
.mb[data-motion="reduced"] .mb-lev-thumb { translate: calc(var(--at, 0) * var(--mb-rail)) 0; }
@media (prefers-reduced-motion: reduce) {
  .mb { transform: none; opacity: 0; transition: opacity 0.2s linear 0s, visibility 0s linear 0.2s; }
  .mb[data-open="1"] { opacity: 1; transition: opacity 0.2s linear 0s, visibility 0s linear 0s; }
}

/* ---- short viewports: the 40 % cap is a share of the VISIBLE height, and Safari's
   toolbars take 100–180 px of an 844 px phone. Two tiers, each measured:
   ≤ 760 px (toolbars collapsed, ~745): tighter gaps, and a body prints only where it fits
   whole under the cap (fitBody: at 390 × 750 B2, B4 and the spike's do; the rest go blank
   rather than end on an ellipsis);
   ≤ 700 px (toolbars showing, ~664): no body — §9.1's "two lines maximum" admits zero,
   and the title, receipt line and CTA still carry the beat. ---------------------------- */
@media (max-height: 760px) {
  .mb { --mb-minh: calc(303 * var(--r-um)); }
  .mb-sheet { padding-top: var(--s2); }
  .mb-eyebrow { margin-bottom: var(--s1); }
}
@media (max-height: 700px) {
  .mb { --mb-minh: calc(294 * var(--r-um)); }
  .mb-body { display: none; }
  .mb[data-beat="5"] .mb-outcome { bottom: calc(0.08em + 4px); }
}
/* ≤ 340 px wide and still over the cap with every eyebrow and body gone (TIGHT; 320 × 568): B5's
   natural sheet was 235 px against its 223.2 px, so its title rode up flush into the serrated edge.
   There the band titles step down from §9.1's 34 px floor to 28 px, all of them, so the beats keep
   one size: the size at which B5 sits in its sheet like every other band (--mb-fit 219 px, the
   title 5.4 px under the edge as on B1–B4; at 30 px B5 was still 1.7 px over its sheet, at 32 px
   5.5 px; introF r18). */
@media (max-width: 340px) {
  .mb[data-tight] .mb-title:not(.mb-ac1) { font-size: 28px; }
  /* There the column is 299 px, and two of the Auditor's lines at their 26 px floor ran off the
     paper: '…not theirs.' to 331 px and '…on a live call.' to 337 px of a 320 px screen (r19,
     intro19, measured). The pencil writes closer on every beat, so the five notes keep one hand:
     each fits its column on one line, at the floor. */
  .mb .r-hand.mb-hand { letter-spacing: -0.02em; word-spacing: -0.08em; }
}

/* ---- a phone held sideways (≤ 500 px tall): 40 % is ~156 px. The eyebrow, the body and
   the note go; the title and the CTA share one row, the receipt line (or the composer /
   ticket, flattened to one line) runs under them. ------------------------------------- */
@media (orientation: landscape) and (max-height: 500px) {
  .mb { --mb-minh: 0px; }
  /* u_m is ~0.46 px here, so the gaps take px floors: the scale's 8 / 12 / 24. */
  .mb-sheet { padding-top: 8px; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  .mb-col {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "ti ct" "rc ex";
    column-gap: 24px;
    row-gap: 4px;
    align-items: center;
    width: min(100%, 720px);
  }
  .mb-eyebrow, .mb-body, .mb .r-hand.mb-hand { display: none; }
  .mb-title { grid-area: ti; }
  .mb-cta { grid-area: ct; margin: 0; padding: 0; }
  .mb-rcpt, .mb-field, .mb-ticket { grid-area: rc; }
  .mb .mb-ex { grid-area: ex; align-self: center; margin: 0; }
  .mb-field { min-height: 0; margin-top: 4px; padding: 4px 12px; border-width: 1.5px; border-radius: 2px; }
  .mb-field-l { display: inline; }
  .mb-field-l + .mb-field-l::before { content: ' '; }
  .mb-ticket { flex-direction: row; flex-wrap: wrap; align-items: center; column-gap: 24px; margin: 4px 6px 6px 0; padding: 8px 12px; box-shadow: 6px 6px 0 -1px var(--r-canary), 6px 6px 0 0 var(--r-hair-2); }
  .mb-pick { align-self: auto; gap: 24px; }
  .mb-sum { align-self: auto; padding-top: 0; background: none; gap: 24px; }
  .mb-chips, .mb-fee { gap: 4px; }
  .mb-chip { min-width: 34px; padding: 2px 4px; }
  .mb-lev { --mb-rail: 52px; gap: 6px; }
}
`;
