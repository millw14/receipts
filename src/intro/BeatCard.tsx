'use client';
/**
 * src/intro/BeatCard.tsx — the beat card (DESIGN §4.4, template for §4.5–§4.9). Owner `domB`.
 *
 * WHAT IT IS. A length of thermal receipt hanging from a `--r-violet-deep` slot bar at the top
 * of the window's 40-cell text panel (`textL` or `textR`), with the beat printed on it. It
 * enters by FEEDING DOWN out of the slot and leaves by TEARING OFF UPWARD at the slot's lip,
 * leaving a serrated stub behind (§0 row 12: "nothing in this design flies"). The content
 * column is x 64u → 576u of the panel (`--r-content-w` 512u), mirrored for `textR`.
 *
 * THE THREE SCRUBS, all paused GSAP timelines on the Director (§3.6), never `.play()`:
 *   in   chapterIn,  last 0.5 V of the approach  — y −100 % → 0 on feed(8), rot +2° → 0 over
 *        the last 0.15; then eyebrow draw-on, title burn (0.05 stagger), body register
 *        (0.12 per line), receipt type-on (0.03 per glyph), CTA stub unfurl.
 *   hold chapterHold — the marginalia writes on at p 0.55–0.80 (Marginalia.tsx).
 *   out  the chapter after chapterHold, first 0.4 V — rot 0 → +4° about the top-INNER corner
 *        (top-left for textL, top-right for textR), y 0 → −(card height + 48 px), on toss.
 *        Opacity stays 1.
 *
 * THE THROW IS A PX VALUE, MEASURED PER CARD AT EXIT (ERRATA 2026-12-04 03:50). §4.4's −118 %
 * of the card's own height stopped clearing the viewport once ERRATA 18:59 shortened the cards:
 * a 520 px card thrown 118 % travels 614 px, and its foot started 610 px down the page with the
 * +4° rotation dropping its outer corner another 29 px. The card height the throw uses is the
 * card AS IT HANGS — from the top of the viewport to the lowest px it paints (the slot's offset,
 * the tape, its serrated foot and its 4 px shadow) — read from layout when the tear leaves rest,
 * so every card ends ≥ 48 px above the viewport before the rotation and clear of it after,
 * whatever its height. The scrub tweens one unitless `--r-tear-k` 0 → 1 on toss; the transform
 * is CSS (`k × throw`, `k × 4°`), so re-measuring the throw mid-tear never fights the tween.
 * Times inside a timeline are authored in timeline-seconds (the §5.5 staggers) and the
 * Director maps the scroll range onto the whole timeline, so "0.12 stagger in p" means 0.12 of
 * the timeline's own clock, scrubbed.
 *
 * THE FEED AND THE TEAR ARE TWO ELEMENTS. `.r-bc-feed` carries the in transform and
 * `.r-bc-tear` (inside it) the out transform, so the two scrubs can never fight over one
 * transform, whichever order the Director parks them in.
 *
 * HEADROOM. `.r-bc-group` is the measured card group of §4.0 (eyebrow → marginalia); the
 * tape's blank lead above it is paper, not content, and is not part of that height. That lead
 * is two hole cells — a finger's width of receipt lead, inside ERRATA 18:59's 3-cell cap
 * (36 px at 1440) — not the 288u eyebrow line §4.4 authored, which left ~10 cells of blank
 * paper under the slot bar at every width.
 *
 * Nothing here is React state after mount: the panel clip is written in `useFrame`, every
 * transform by a tracked timeline, the leader by `anchor()`. A 3 V scroll inside one chapter
 * commits nothing (accept: `__rcpt.commits()` unchanged).
 */
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { PaperButton } from '@/design/PaperButton';
import { DotoNum, dotoWeight } from '@/design/DotoNum';
import { GLYPH_PATHS } from '@/design/glyphs/paths';
import type { ChapterId } from '@/stage/types';
import type { ReceiptLine } from './copy';
import { ExampleTag } from './ExampleTag';
import { useFrame } from './useDirector';
import { useRowFit } from './rowFit';
import { feedEase } from './eases';
import {
  CardContext,
  Marginalia,
  inRangeOf,
  nextChapter,
  outRangeOf,
  useChapterTrack,
  useLayoutKey,
  uPx,
} from './Marginalia';

const CSS = `
.r-bc{position:fixed;inset:0;pointer-events:none;z-index:var(--r-z-card,6);
  --r-pu:min(var(--r-u), calc(40 * var(--r-hole-cell) / 640));
  --r-content-w:calc(512 * var(--r-pu));
  --r-slot-y:calc(7 * var(--r-hole-cell));
  --r-slot-h:calc(10 * var(--r-u));}
.r-bc-clip,.r-bc-overlay{position:absolute;inset:0;pointer-events:none}
.r-bc-well{position:absolute;left:0;right:0;bottom:0;top:calc(var(--r-slot-y) + var(--r-slot-h) - 1px);overflow:hidden}
/* TORN (the out track has begun): the paper is ripped off at the slot and tossed up and away,
   so nothing clips it any more — not the closing panel edge (that read as a wipe), not the
   slot line (that read as the printer swallowing it back) — and it passes OVER the slot bar
   and the serrated stub it leaves behind. */
.r-bc[data-torn] .r-bc-well{overflow:visible;z-index:2}
/* While it is being torn the card is loose paper tossed up across the frame, and the window is
   moving under it: the HUD tape that hangs in the hole slid across the card and overprinted its
   title (B1, V 4.3 to 4.5) and the first glyphs of its body (B3, V 9.12). So for the tear alone
   the card is one layer over the HUD (and the slit and crosshair under it), still under the nav
   card; hanging, and once gone, it is the card layer of ERRATA 04:36 again. */
.r-bc[data-torn="tearing"]{z-index:calc(var(--r-z-hud,14) + 1)}
.r-bc-feed{position:absolute;top:0;width:calc(560 * var(--r-pu));transform-origin:50% 0;will-change:transform}
.r-bc[data-side="L"] .r-bc-feed{left:calc(40 * var(--r-pu))}
.r-bc[data-side="R"] .r-bc-feed{right:calc(40 * var(--r-pu))}
.r-bc-tear{position:relative;will-change:transform;
  transform:translate3d(0,calc(var(--r-tear-k,0) * -1 * var(--r-tear-throw,0px)),0) rotate(calc(var(--r-tear-k,0) * 4deg))}
.r-bc[data-side="L"] .r-bc-tear{transform-origin:0 0}
.r-bc[data-side="R"] .r-bc-tear{transform-origin:100% 0}
.r-bc-tape{position:relative;pointer-events:auto;
  padding:calc(2 * var(--r-hole-cell)) calc(24 * var(--r-pu)) calc(44 * var(--r-u));
  --r-tooth:calc(8 * var(--r-u))}
.r-bc-paperwrap{position:absolute;left:0;right:0;top:0;bottom:calc(var(--r-tooth) / -2);filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10));pointer-events:none}
.r-bc-paper{position:absolute;inset:0;background:var(--r-paper-hi);
  -webkit-mask:linear-gradient(#000,#000) top/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x;
  mask:linear-gradient(#000,#000) top/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x}
.r-bc-paper::before{content:"";position:absolute;inset:0 0 auto 0;height:calc(3 * var(--r-u));
  background:linear-gradient(rgb(34 29 43 / .10),transparent)}
.r-bc-group{position:relative;display:flex;flex-direction:column;align-items:flex-start;width:var(--r-content-w)}
.r-bc-eyebrow{display:flex;align-items:center;gap:calc(12 * var(--r-u));height:calc(40 * var(--r-u));min-height:28px;color:var(--r-violet)}
.r-bc-num{width:var(--r-fs-eyebrow-num);height:var(--r-fs-eyebrow-num);flex:none;overflow:visible}
.r-bc-num path{fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.r-bc-phrase{font-family:var(--r-ff-hand),cursive;font-weight:400;font-size:var(--r-fs-eyebrow);
  line-height:1.05;rotate:-2deg;transform-origin:0 60%;-webkit-text-stroke:0.012em currentColor;white-space:nowrap;
  clip-path:inset(-30% -6% -30% -6%)}
.r-bc-title{margin:calc(16 * var(--r-u)) 0 0;padding:0;
  --r-title-fit:calc(var(--r-content-w) / (0.62 * var(--n)));
  font-family:var(--r-ff-doto),ui-monospace,monospace;font-variation-settings:"ROND" 0;
  font-size:max(min(var(--r-fs-beat-title),var(--r-title-fit)),44px);
  line-height:0.96;letter-spacing:-0.01em;color:var(--r-ink);font-weight:var(--r-title-wght,820);
  text-wrap:pretty}
.r-bc-tl{display:block;white-space:nowrap}
.r-bc-g{display:inline}
.r-bc-title .r-dp{background:currentColor}
.r-bc-body{position:relative;margin:calc(28 * var(--r-u)) 0 0;max-width:var(--r-content-w);
  font-family:var(--r-ff-news),Georgia,serif;font-optical-sizing:auto;
  /* = --r-fs-body up to 1920. Above it the hole cell is 100vw/150, so the 40-cell panel (and the
     512u column with it) shrinks against u while the token keeps growing with u: at 2560 the
     32 px token in a 546 px column set B5 in 6 lines. Following the panel's unit there keeps the
     column's measure — and §4.4's ≤ 5 lines — exactly what it is at 1920. */
  font-size:min(var(--r-fs-body),max(calc(24 * var(--r-pu)),16px));
  line-height:1.30;color:var(--r-ink-2);text-wrap:pretty}
.r-bc-dup{position:absolute;inset:0;color:var(--r-violet);pointer-events:none}
.r-bc-bw{display:inline}
.r-bc-nw{white-space:nowrap}
.r-bc-lines{position:relative;margin:calc(24 * var(--r-u)) 0 0;width:var(--r-content-w);
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-variation-settings:"wdth" 100;
  font-size:var(--r-fs-receipt);line-height:1.71;letter-spacing:0.04em;color:var(--r-ink);
  font-variant-numeric:tabular-nums}
.r-bc-row{display:flex;align-items:baseline;gap:0.6em;white-space:nowrap}
.r-bc-lines[data-cond]{font-variation-settings:"wdth" 81.25}
/* ERRATA 04:30: a card whose rows quote the example says so, with its date. The tag is a caption
   to the rows and is set like one: 20u under the body, 4u over the rows — the reduced still's own
   spacing (fx/IntroDoc, .r-rd-ex), so both modes set it alike. It is in the flow (the −4u takes
   the rows' 24u lead down to that 20u), so a card that quotes the example is one label line
   taller; hung in the 24u above the rows it sat 1 – 3 px under the body's last line. */
.r-bc-lines > .r-bc-ex{display:flex;width:max-content;margin:calc(-4 * var(--r-u)) 0 calc(4 * var(--r-u))}
.r-bc-lead{flex:1;align-self:stretch;min-width:1em;
  background:radial-gradient(circle,var(--r-ink-3) calc(0.75 * var(--r-u) + .35px),transparent calc(0.75 * var(--r-u) + .6px)) 0 calc(100% - .45em)/calc(4 * var(--r-u) + 1px) 3px repeat-x;opacity:.75}
.r-bc-val{text-align:right}
/* A held row (BeatCardProps.result; B4's RESULT until candle 31's snap, art pass 2026-12-04 22:20):
   ONE dot run from the label to the row's end, the leader's own dots and spot (75 % ink-3), and the
   label's and the value's paper knocking it out — each reaching back over the row's 0.6em gap — so
   while the value is clipped away the line is its label over an unbroken dotted field, and as the
   value types its paper takes the dots glyph by glyph. */
.r-bc-row[data-held]{background:radial-gradient(circle,color-mix(in srgb,var(--r-ink-3) 75%,transparent) calc(0.75 * var(--r-u) + .35px),transparent calc(0.75 * var(--r-u) + .6px)) 0 calc(100% - .45em)/calc(4 * var(--r-u) + 1px) 3px repeat-x}
.r-bc-row[data-held] .r-bc-lead{background:none}
.r-bc-row[data-held] > span:first-child,.r-bc-row[data-held] .r-bc-val{position:relative;background:var(--r-paper-hi)}
.r-bc-row[data-held] > span:first-child{padding-right:.6em;margin-right:-.6em}
.r-bc-row[data-held] .r-bc-val{padding-left:.6em;margin-left:-.6em}
.r-bc-val .r-num,.r-bc-val .r-num-mono{font-size:inherit;font-family:inherit;line-height:inherit}
.r-bc-cta{margin:calc(32 * var(--r-u)) 0 0;--r-k:max(var(--r-u), calc(40px / 48));pointer-events:auto}
.r-bc-cta .btn{white-space:nowrap}
/* §4.4: the note starts at x 360u of the 40-cell panel and stays ON the receipt: 360u → 576u
   for textL, mirrored to 64u → 280u for textR, so the graphite never runs off the tape's edge
   (the tape is 40u → 600u). It wraps a line rather than overhang. */
.r-bc-marg{margin:calc(50 * var(--r-u)) 0 0;width:calc(216 * var(--r-pu))}
.r-bc[data-side="L"] .r-bc-marg{margin-left:calc(296 * var(--r-pu))}
.r-bc[data-side="R"] .r-bc-marg{margin-left:0}
.r-bc-slot{position:absolute;top:var(--r-slot-y);height:calc(16 * var(--r-u));width:calc(584 * var(--r-pu));pointer-events:none}
.r-bc[data-side="L"] .r-bc-slot{left:calc(28 * var(--r-pu))}
.r-bc[data-side="R"] .r-bc-slot{right:calc(28 * var(--r-pu))}
.r-bc-slot svg{display:block;width:100%;height:100%;overflow:visible}
.r-bc-stub{position:absolute;top:calc(var(--r-slot-y) + var(--r-slot-h) - 1px);height:calc(9 * var(--r-u));
  width:calc(560 * var(--r-pu));background:var(--r-paper-hi);opacity:0;
  -webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(8 * var(--r-u)) 100% repeat-x;
  mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(8 * var(--r-u)) 100% repeat-x}
.r-bc[data-side="L"] .r-bc-stub{left:calc(40 * var(--r-pu))}
.r-bc[data-side="R"] .r-bc-stub{right:calc(40 * var(--r-pu))}
/* The title read aloud: clipped to nothing, laid out from its card's top-left at the card's width
   and wrapped. A 1 px nowrap box ran "Priced at the mark." out to x 1565 on a 1440 screen (3b,
   textR); every glyph box of it is now on screen (as the bands', ERRATA 2026-12-04 19:45). */
.r-bc-sr{position:absolute;left:0;top:0;width:100%;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:normal}
@media (max-width: 1239.98px){.r-bc{display:none}}
`;

/**
 * BUILD-PLAN's `BeatCardProps`, verbatim in shape (it is absent from the frozen
 * `src/stage/types.ts`). `cta.featuredId` / `cta.fallback` per DESIGN §4.6 / §4.11.
 */
export interface BeatCardProps {
  n: 1 | 2 | 3 | 4 | 5 | 6;
  side: 'L' | 'R';
  chapterIn: ChapterId;
  chapterHold: ChapterId;
  eyebrow: string;
  title: readonly [string, string?];
  body: string;
  lines: readonly [ReceiptLine, ReceiptLine];
  cta: {
    label: string;
    href?: string;
    handoff?: boolean;
    featuredId?: string | null;
    fallback?: { label: string; href?: string; handoff?: boolean };
  };
  marginalia?: { text: string; anchor: string };
  /** `EXAMPLE · {date}` when the receipt rows quote the example call (ERRATA 04:30). */
  example?: string;
  /**
   * A row whose VALUE waits for the picture (art pass 2026-12-04 22:20: B4's RESULT until candle
   * 31's snap). Row `line` prints its label over an unbroken dotted field; its value types over
   * `typeP` of the hold chapter and the Auditor's note writes over `writeP` (instead of 0.55–0.80).
   * Desktop only: the mobile band holds its own result (MobileBand `resultAt`). `also` holds a
   * second row with it, typed first over the first half of `typeP` (r18: B4's BAR row quoted the
   * bar's HIGH, above the target, before the candle had got there).
   */
  result?: { line: 0 | 1; also?: 0 | 1; typeP: readonly [number, number]; writeP: readonly [number, number] };
  children?: ReactNode;
}

/** ERRATA 03:50: the tear's throw is the hanging card's height plus this, in px. */
export const TEAR_CLEAR_PX = 48;
/** `.r-bc-paperwrap`'s drop-shadow reaches this far below the serrated foot, px. */
const TEAR_SHADOW_PX = 4;

/** The toss turns the card this far (the CSS above multiplies the same 4deg by `--r-tear-k`). */
export const TEAR_ROT_DEG = 4;

/**
 * How far the toss's turn swings the card's outer bottom corner DOWN, px. A left-side card turns
 * about its top-left corner, so its bottom-right corner drops by `width × sin 4°` (29 px of a
 * 420 px card); a right-side card turns about its top-right corner and its far corner rises.
 */
export function tearSwingPx(side: 'L' | 'R', width: number): number {
  return side === 'L' ? Math.max(0, width) * Math.sin((TEAR_ROT_DEG * Math.PI) / 180) : 0;
}

/**
 * The throw for one card, px: from the viewport's top to the lowest px the hanging card paints —
 * its foot, the foot's shadow and the corner the turn swings down — plus `TEAR_CLEAR_PX`.
 * Layout-only reads (`offsetHeight`, the untransformed well's rect), so the answer is the same
 * whether the card is fed, mid-feed or already tossed.
 */
export function tearThrowPx(wellTop: number, tearH: number, footOverhang: number, swing = 0): number {
  return Math.max(0, wellTop) + tearH + footOverhang + TEAR_SHADOW_PX + Math.max(0, swing) + TEAR_CLEAR_PX;
}

/** §4.4: the marginalia writes on at hold p 0.55–0.80. */
const NOTE_P: readonly [number, number] = [0.55, 0.8];

/** The in timeline's own clock, timeline-seconds; the Director maps the range onto it. */
const IN_T = 2.4;
/** Peak opacity of the body's violet register duplicate (§4.3's Newsreader register). */
const DUP_PEAK = 0.35;

const NUM_GLYPH: Record<string, 'num-1' | 'num-2' | 'num-3' | 'num-4' | 'num-5' | 'num-6'> = {
  '①': 'num-1', '②': 'num-2', '③': 'num-3', '④': 'num-4', '⑤': 'num-5', '⑥': 'num-6',
};

/** Split `② no take-backs` into the circled numeral (drawn as our glyph) and the phrase. */
function splitEyebrow(s: string, n: number): { glyph: (typeof NUM_GLYPH)[string]; phrase: string } {
  const first = [...s][0];
  const g = NUM_GLYPH[first];
  if (g) return { glyph: g, phrase: s.slice(first.length).trim() };
  return { glyph: `num-${Math.min(Math.max(n, 1), 6)}` as (typeof NUM_GLYPH)[string], phrase: s };
}

/** A value string → runs, numbers through DotoNum (§7.13), words as Martian text. */
function Value({ v }: { v: string }) {
  const NUM_RE = /([+−-]?\d[\d,]*(?:\.\d+)?)(%?)/g;
  const out: ReactNode[] = [];
  let last = 0;
  for (let m = NUM_RE.exec(v); m; m = NUM_RE.exec(v)) {
    // A clock (`14:33`) or a ticker digit run inside a word stays text.
    const before = v[m.index - 1];
    const after = v[m.index + m[0].length];
    if (before === ':' || after === ':' || /[A-Za-z]/.test(before ?? '') || /[A-Za-z]/.test(after ?? '')) continue;
    if (m.index > last) out.push(v.slice(last, m.index));
    const raw = m[1].replace('−', '-');
    const signed = /^[+-]/.test(raw);
    out.push(
      <DotoNum
        key={m.index}
        value={raw.replace(/^\+/, '')}
        size={12}
        burn={false}
        unit={m[2] === '%' ? '%' : ''}
        sign={signed ? 'always' : 'auto'}
        group={raw.includes(',')}
      />,
    );
    last = m.index + m[0].length;
  }
  if (last < v.length) out.push(v.slice(last));
  return <span className="r-bc-val">{out}</span>;
}

function Row({ line, held = false }: { line: ReceiptLine; held?: boolean }) {
  return (
    <div className="r-bc-row" data-glyphs={line.label.length + line.value.length + 9} data-held={held ? '' : undefined}>
      <span>{line.label}</span>
      <span className="r-bc-lead" aria-hidden="true" />
      <Value v={line.value} />
    </div>
  );
}

/** Group word spans into rendered lines by their offsetTop. */
function linesOf(words: HTMLElement[]): HTMLElement[][] {
  const rows: HTMLElement[][] = [];
  let top = Number.NaN;
  for (const w of words) {
    const t = w.offsetTop;
    if (!(Math.abs(t - top) < 2)) { rows.push([]); top = t; }
    rows[rows.length - 1].push(w);
  }
  return rows;
}

/** fromTo that also records the FIRST from-state per target, applied once after building. */
function recorder() {
  const pre = new Map<Element, gsap.TweenVars>();
  const note = (targets: Element | Element[], from: gsap.TweenVars) => {
    for (const t of Array.isArray(targets) ? targets : [targets]) {
      const cur = pre.get(t) ?? {};
      for (const [k, v] of Object.entries(from)) if (!(k in cur)) (cur as Record<string, unknown>)[k] = v;
      pre.set(t, cur);
    }
  };
  const apply = () => { pre.forEach((v, el) => { gsap.set(el, v); }); };
  return { note, apply };
}

export function BeatCard(props: BeatCardProps) {
  const { n, side, chapterIn, chapterHold, eyebrow, title, body, lines, cta, marginalia, example, result, children } = props;
  const rootRef = useRef<HTMLElement | null>(null);
  const out = nextChapter(chapterHold);
  const layoutKey = useLayoutKey();
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const ctx = useMemo(
    () => ({ n, side, hold: chapterHold, out, overlay, layoutKey }),
    [n, side, chapterHold, out, overlay, layoutKey],
  );
  const inRange = useMemo(() => inRangeOf(chapterIn), [chapterIn]);
  const outRange = useMemo(() => outRangeOf(out), [out]);
  const eb = splitEyebrow(eyebrow, n);
  const titleLines = title.filter((x): x is string => typeof x === 'string' && x.length > 0);
  const nFit = Math.max(...titleLines.map((l) => [...l].length));
  const bodyWords = useMemo(() => body.split(/\s+/).filter(Boolean), [body]);
  const words = (key: string) => {
    // The last two words share a nowrap box, so the paragraph never ends on a lone word
    // ("not you." stays together). Each word keeps its own span for the per-line register.
    const k = bodyWords.length - 2;
    const w = (i: number) => <span key={`${key}${i}`} className="r-bc-bw">{bodyWords[i]}</span>;
    const head = bodyWords.slice(0, Math.max(0, k)).map((_, i) => <span key={`${key}h${i}`}>{w(i)}{' '}</span>);
    const tail = k >= 0 ? <span key={`${key}t`} className="r-bc-nw">{w(k)}{' '}{w(k + 1)}</span> : bodyWords.map((_, i) => w(i));
    return <>{head}{tail}</>;
  };

  // ---- the panel clip and the torn state, written per frame (imperative; §3.6) ---------
  // While the card feeds in and hangs, it is clipped to the live text panel. Once the out
  // track starts it is TORN: the clip is lifted (CSS `[data-torn]` also lifts the slot-line
  // clip and raises the paper over the slot bar), so the viewer watches the paper rip off and
  // toss upward instead of being wiped by the closing panel edge. Fully torn (≥ 0.999) the
  // card is `inert`, so Tab never lands on a CTA that is no longer on screen; scrubbing back
  // restores all three. Every write is change-only.
  const clipRef = useRef<HTMLDivElement | null>(null);
  const feedElRef = useRef<HTMLDivElement | null>(null);
  const tearTl = useRef<gsap.core.Timeline | null>(null);
  const tearElRef = useRef<HTMLDivElement | null>(null);
  const lastClip = useRef('');
  const lastTorn = useRef(-1);
  // ERRATA 03:50: the throw, measured from layout. Called when the out track is built and again
  // each time the tear leaves rest (the card "at exit"), never per frame.
  const measureThrow = () => {
    const tear = tearElRef.current;
    const root = rootRef.current;
    if (!tear || !root) return;
    const well = tear.closest<HTMLElement>('.r-bc-well');
    const wrap = tear.querySelector<HTMLElement>('.r-bc-paperwrap');
    const foot = wrap ? Math.max(0, wrap.offsetTop + wrap.offsetHeight - tear.offsetHeight) : 0;
    const side = root.dataset.side === 'L' ? 'L' : 'R';
    const px = tearThrowPx(well ? well.getBoundingClientRect().top : 0, tear.offsetHeight, foot, tearSwingPx(side, tear.offsetWidth));
    const v = `${px.toFixed(1)}px`;
    if (tear.style.getPropertyValue('--r-tear-throw') !== v) tear.style.setProperty('--r-tear-throw', v);
    root.dataset.throw = px.toFixed(1);
  };
  useFrame((s) => {
    const el = clipRef.current;
    const root = rootRef.current;
    if (!el || !root) return;
    const t = tearTl.current?.progress() ?? 0;
    const torn = t >= 0.999 ? 2 : t > 0 ? 1 : 0;
    if (torn !== lastTorn.current) {
      if (torn && lastTorn.current <= 0) measureThrow();
      lastTorn.current = torn;
      if (torn) root.dataset.torn = torn === 2 ? 'gone' : 'tearing'; else delete root.dataset.torn;
      const feed = feedElRef.current;
      if (feed) feed.inert = torn === 2;
    }
    let v = 'none';
    if (!torn) {
      const W = window.innerWidth;
      const i = s.insets;
      const left = side === 'L' ? 0 : Math.max(0, W - i.right);
      const right = side === 'L' ? Math.max(0, W - i.left) : 0;
      v = `inset(0px ${right.toFixed(1)}px 0px ${left.toFixed(1)}px)`;
    }
    if (v !== lastClip.current) {
      lastClip.current = v;
      el.style.clipPath = v;
    }
  });

  // ---- in: feed down, then print -----------------------------------------------------
  const feedRef = useChapterTrack<HTMLDivElement>(chapterIn, inRange, (feed) => {
    feedElRef.current = feed;
    const root = rootRef.current;
    if (!root) return null;
    const u = uPx();
    const q = <T extends Element>(sel: string) => Array.from(feed.querySelectorAll<T & HTMLElement>(sel));
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    const rec = recorder();
    const ft = (t: Element | Element[], from: gsap.TweenVars, to: gsap.TweenVars, at: number) => {
      rec.note(t, from);
      tl.fromTo(t, from, to, at);
    };
    // Visible only once the feed has begun (a 1 ms flip, so progress 0 is "not yet fed").
    ft(root, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.001, ease: 'none' }, 0);
    // y −100 % → 0 on feed(8); rot +2° held, then settled → 0 over the last 0.15.
    ft(feed, { yPercent: -100 }, { yPercent: 0, duration: IN_T, ease: feedEase(8) }, 0);
    ft(feed, { rotate: 2 }, { rotate: 2, duration: IN_T * 0.85, ease: 'none' }, 0);
    tl.fromTo(feed, { rotate: 2 }, { rotate: 0, duration: IN_T * 0.15, ease: 'ink' }, IN_T * 0.85);
    // Eyebrow: the numeral draws on (dashoffset 1 → 0), the phrase writes on.
    const numPath = q<SVGPathElement>('.r-bc-num path');
    ft(numPath, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.4, ease: 'pen' }, 0.5);
    const phrase = q<HTMLElement>('.r-bc-phrase');
    const pn = Math.max(1, phrase[0]?.textContent?.length ?? 8);
    ft(phrase, { clipPath: 'inset(-30% 106% -30% -6%)' }, { clipPath: 'inset(-30% -6% -30% -6%)', duration: Math.min(0.7, pn * 0.045), ease: 'pen' }, 0.6);
    // Title burn: pre-heat (opacity on steps(2) at wght 120), then burn to the size's weight.
    const titleEl = feed.querySelector<HTMLElement>('.r-bc-title');
    const glyphs = q<HTMLElement>('.r-bc-title .r-bc-g, .r-bc-title .r-dp');
    const px = titleEl ? parseFloat(getComputedStyle(titleEl).fontSize) : 63;
    const wght = dotoWeight(px);
    if (titleEl) titleEl.style.setProperty('--r-title-wght', String(wght));
    glyphs.forEach((g, i) => {
      const at = 0.75 + i * 0.05;
      ft(g, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: 'steps(2)' }, at);
      ft(g, { fontWeight: 120, color: '#B8B0C8' }, { fontWeight: wght, color: '#221D2B', duration: 0.28, ease: 'ink' }, at + 0.12);
    });
    // Body: Newsreader register — a violet duplicate at (+3u, −2u) arrives, the ink line
    // fades in under it, and the duplicate slides home and fades out. 0.12 per line.
    const ink = q<HTMLElement>('.r-bc-body > .r-bc-ink .r-bc-bw');
    const dup = q<HTMLElement>('.r-bc-dup .r-bc-bw');
    const rows = linesOf(ink);
    let k = 0;
    rows.forEach((row, li) => {
      const at = 0.95 + li * 0.12;
      const d = dup.slice(k, k + row.length);
      k += row.length;
      // The violet duplicate is a registration ghost, capped at DUP_PEAK, so the mid-state
      // reads as ink settling into place and never as a violet paragraph.
      ft(d, { opacity: 0, x: 3 * u, y: -2 * u }, { opacity: DUP_PEAK, duration: 0.15, ease: 'none' }, at);
      tl.fromTo(d, { opacity: DUP_PEAK, x: 3 * u, y: -2 * u }, { opacity: 0, x: 0, y: 0, duration: 0.4, ease: 'pen' }, at + 0.15);
      ft(row, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'pen' }, at + 0.02);
    });
    // The EXAMPLE tag prints just ahead of the rows it captions (ERRATA 04:30).
    const ex = feed.querySelector<HTMLElement>('.r-bc-ex');
    if (ex) ft(ex, { clipPath: 'inset(-30% 100% -30% -2%)' }, { clipPath: 'inset(-30% -2% -30% -2%)', duration: 0.3, ease: 'steps(10)' }, 1.08);
    // Receipt lines: typed, 0.03 per glyph — a clip stepped once per glyph.
    q<HTMLElement>('.r-bc-row').forEach((row, li) => {
      const g = Math.max(8, Number(row.dataset.glyphs) || 24);
      ft(row, { clipPath: 'inset(-20% 100% -20% 0%)' }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: g * 0.03, ease: `steps(${g})` }, 1.2 + li * 0.18);
    });
    // CTA: the stub unfurls (icon square scaleX 0 → 1), then the label counter-slides in.
    const cta = feed.querySelector<HTMLElement>('.r-bc-cta');
    const ico = feed.querySelector<HTMLElement>('.r-bc-cta .btn-ico');
    const lab = feed.querySelector<HTMLElement>('.r-bc-cta .btn-label');
    if (cta) ft(cta, { clipPath: 'inset(-40% 100% -60% -20%)' }, { clipPath: 'inset(-40% -20% -60% -20%)', duration: 0.3, ease: 'pen' }, 1.95);
    if (ico) ft(ico, { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.18, ease: 'pen' }, 1.95);
    if (lab) ft(lab, { x: -16 * u, opacity: 0 }, { x: 0, opacity: 1, duration: 0.25, ease: 'pen' }, 2.1);
    tl.set({}, {}, IN_T);
    rec.apply();
    return tl;
  }, layoutKey);

  // ---- a held value: types once the picture gets there (`result`) --------------------
  // One stepped clip on the value, scrubbed over `typeP` of the hold: before it the row is its
  // label over the dotted field (the value's paper is what knocks the dots out, so a clipped
  // value leaves them whole), inside it the value types glyph by glyph, after it it stays.
  const typeP = result?.typeP;
  // Two held rows (`also`) type in reading order, each over its half of `typeP`.
  const linesRef = useChapterTrack<HTMLDivElement>(result ? chapterHold : null, typeP ?? null, (box) => {
    const vals = Array.from(box.querySelectorAll<HTMLElement>('.r-bc-row[data-held] .r-bc-val'));
    if (!vals.length) return null;
    const shut = 'inset(-20% 100% -20% 0%)';
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    const span = 1 / vals.length;
    vals.forEach((val, i) => {
      const g = Math.max(4, [...(val.textContent ?? '')].length + 1);
      gsap.set(val, { clipPath: shut });
      tl.fromTo(val, { clipPath: shut }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: span, ease: `steps(${g})` }, i * span);
    });
    return tl;
  }, layoutKey);
  // H18-01's long fee row: the rows set condensed where the longest would clip (rowFit.ts).
  useRowFit(linesRef, '.r-bc-row');

  // ---- out: tear off upward about the top-inner corner -------------------------------
  const tearRef = useChapterTrack<HTMLDivElement>(out, outRange, (tear) => {
    const clip = clipRef.current;
    const stub = rootRef.current?.querySelector<HTMLElement>('.r-bc-stub') ?? null;
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    const rec = recorder();
    const ft = (t: Element, from: gsap.TweenVars, to: gsap.TweenVars, at: number) => {
      rec.note(t, from);
      tl.fromTo(t, from, to, at);
    };
    // One unitless progress on toss; the CSS turns it into y −throw px and rot +4° (see the header).
    tearElRef.current = tear;
    measureThrow();
    ft(tear, { '--r-tear-k': 0 }, { '--r-tear-k': 1, duration: 1, ease: 'toss' }, 0);
    if (stub) {
      ft(stub, { opacity: 0 }, { opacity: 1, duration: 0.02, ease: 'none' }, 0.02);
      tl.fromTo(stub, { opacity: 1 }, { opacity: 0, duration: 0.08, ease: 'none' }, 0.92);
    }
    // Gone at the end of the tear. Opacity, NOT visibility: an explicit `visibility: visible`
    // on a descendant would escape the root's hidden state before the card is ever fed.
    if (clip) ft(clip, { opacity: 1 }, { opacity: 0, duration: 0.001, ease: 'none' }, 0.999);
    rec.apply();
    tearTl.current = tl;
    return tl;
  }, layoutKey);

  const ctaLabel = cta.featuredId === null && cta.fallback ? cta.fallback.label : cta.label;
  const ctaHref = cta.featuredId === null && cta.fallback
    ? cta.fallback.href
    : cta.href?.includes('{featuredId}') && cta.featuredId
      ? cta.href.replace('{featuredId}', cta.featuredId)
      : cta.href;
  // A fallback to /app is the hand-off, as every other "Open the app" on the page is (MobileBand's
  // `resolveCta` reads it the same way).
  const handoff = cta.featuredId === null && cta.fallback ? (cta.fallback.handoff ?? cta.fallback.href === '/app') : cta.handoff;

  return (
    <CardContext.Provider value={ctx}>
      <style href="rcpt-domb-beatcard" precedence="medium">{CSS}</style>
      <section
        ref={rootRef}
        className="r-bc"
        data-beat={n}
        data-side={side}
        data-in={chapterIn}
        data-hold={chapterHold}
        aria-label={`${eb.phrase}: ${titleLines.join(' ')}`}
        style={{ visibility: 'hidden' }}
      >
        <div ref={clipRef} className="r-bc-clip">
          <div className="r-bc-well">
            <div ref={feedRef} className="r-bc-feed">
              <div ref={tearRef} className="r-bc-tear">
                <div className="r-bc-tape">
                  <div className="r-bc-paperwrap" aria-hidden="true"><div className="r-bc-paper" /></div>
                  <div className="r-bc-group">
                    <div className="r-bc-eyebrow">
                      <svg className="r-bc-num" viewBox="0 0 24 24" aria-hidden="true">
                        <path d={GLYPH_PATHS[eb.glyph]} pathLength={1} strokeDasharray="1 1" />
                      </svg>
                      <span className="r-bc-phrase">{eb.phrase}</span>
                    </div>
                    <h2 className="r-bc-title" style={{ '--n': nFit } as CSSProperties}>
                      <span className="r-bc-sr">{titleLines.join(' ')}</span>
                      {titleLines.map((line, li) => {
                        const dot = line.endsWith('.');
                        const text = dot ? line.slice(0, -1) : line;
                        return (
                          <span key={li} className="r-bc-tl" aria-hidden="true">
                            {[...text].map((c, ci) => (
                              <span key={ci} className="r-bc-g">{c}</span>
                            ))}
                            {dot ? <span className="r-dp" /> : null}
                          </span>
                        );
                      })}
                    </h2>
                    <p className="r-bc-body">
                      <span className="r-bc-ink">{words('i')}</span>
                      <span className="r-bc-dup" aria-hidden="true">{words('d')}</span>
                    </p>
                    <div ref={linesRef} className="r-bc-lines">
                      {example ? <ExampleTag tag={example} className="r-bc-ex" /> : null}
                      <Row line={lines[0]} held={result?.line === 0 || result?.also === 0} />
                      <Row line={lines[1]} held={result?.line === 1 || result?.also === 1} />
                    </div>
                    <div className="r-bc-cta" data-rcpt-handoff={handoff ? '' : undefined}>
                      <PaperButton label={ctaLabel} variant="secondary" href={handoff ? '/app' : ctaHref} />
                    </div>
                    {marginalia ? (
                      <div className="r-bc-marg">
                        <Marginalia text={marginalia.text} anchor={marginalia.anchor} side={side} writeP={result?.writeP ?? NOTE_P} voice="auditor" />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="r-bc-stub" aria-hidden="true" />
          <div className="r-bc-slot" aria-hidden="true">
            <svg viewBox="0 0 584 16" preserveAspectRatio="none">
              <rect x="0" y="0" width="584" height="10" fill="var(--r-violet-deep)" />
              <polygon
                fill="var(--r-violet-deep)"
                points={`0,10 ${Array.from({ length: 6 }, (_, i) => {
                  const w = 584 / 6;
                  return `${(i * w + w / 2).toFixed(1)},15.5 ${((i + 1) * w).toFixed(1)},10`;
                }).join(' ')}`}
              />
              <rect x="0" y="0" width="584" height="1.2" fill="rgb(255 255 255 / .14)" />
            </svg>
          </div>
        </div>
        {children}
        <div ref={setOverlay} className="r-bc-overlay" />
      </section>
    </CardContext.Provider>
  );
}

export default BeatCard;
