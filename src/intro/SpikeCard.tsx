'use client';
/**
 * src/intro/SpikeCard.tsx — the proof card at the receipt spike. Owner `domC`. DESIGN §4.11.
 *
 * A `--r-paper-hi` receipt that feeds DOWN out of a `--r-violet-deep` slot bar at the top edge
 * of the 40-cell `textL` panel, carries the proof copy, and holds through V 17.0 (ERRATA
 * 2026-12-04 22:20: §4.11's upward tear at V 16.9–17.0 left the K7 column bare). Below it
 * the Auditor writes "ok. that's actually checkable." in graphite, and a
 * long ballpoint leader — the hero arrow's violet stroke, drawn with a hand's wobble (ERRATA
 * 2026-12-03 19:17) — runs from the note to a tip that is the LIVE projection of `spikeTop`.
 *
 * TWO PAUSED TIMELINES, EACH SCRUBBED BY ITS CHAPTER'S p (DESIGN §3.6, §4.4 "Binding"). The
 * feed, the settle and the ink developing run on the cut `7c`'s reopen, `[CUT_OPEN_P, 1]`, as
 * every beat card's in does on a cut; the write-on and the leader run on `7b`. Each timeline
 * runs 0 → 1 over its chapter, so its time IS that chapter's p. The V numbers DESIGN §4.11 prints are desktop V; `p7b()` converts them through
 * the ladder's own `7b` row, so on the mobile ladder (1.2 V instead of 1.6 V) the same beats land
 * at the same p and nothing here repeats a ladder number.
 *
 * THE LEADER IS NEVER REACT STATE. `useAnchor('spikeTop', …)` writes the path's `d` directly
 * (§3.6 rule 3). `spikeTop` is the alias of `spike.slipTop`, the middle of slip 24's leading
 * top edge, re-read by `Stage.project` every frame — so the tip follows a flicked slip as it
 * swings on its springs and rises as slips are added (§4.11 AMENDED 12-03, ERRATA 15:10).
 * Nothing in this file caches the point: each callback rewrites the path from the point it is
 * handed, and the start of the line is re-measured from LAYOUT (`offset*`), which a transform
 * cannot move, so a card mid-feed cannot drag the line's tail.
 *
 * COPY. Every string arrives through `copy` (BUILD-PLAN §1: `intro/copy.ts` is `domB`'s file).
 * The component adds no words of its own; it only decides which run is Doto, which is a `.r-dp`
 * and which is code. A title line ending in "." has that period rendered as §7.13's `.r-dp`
 * span, because Doto draws a trailing period as a sub-baseline cluster.
 *
 * `featuredId` is in the props because BUILD-PLAN §4 declares it there; §4.11 prints nothing
 * from it, so it is accepted and not read.
 */
import { gsap } from 'gsap';
import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { DotoNum, assertDotoText } from '@/design/DotoNum';
import { PaperButton } from '@/design/PaperButton';
import { Glyph } from '@/design/glyphs/Glyph';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { prefersReducedMotion } from '@/stage/quality';
import { CUT_OPEN_P, createLadder } from '@/stage/timeline/ladder';
import type { AnchorPoint } from '@/stage/types';
import { easeOf, feedEase } from './eases';
import { useChapterTrack } from './Marginalia';
import { useAnchor } from './useDirector';

/** Both tracks scrub over their whole chapter. */
const FULL_RANGE = [0, 1] as const;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** A run of the body: plain text, a bold run, or a code run (Martian, on a paper-lo well). */
export type SpikeBodyRun = string | { strong: string } | { code: string };

export interface SpikeCardCopy {
  /** The ballpoint phrase beside the circled ⑥: "don't trust. verify." */
  eyebrow: string;
  /** Two authored lines (§5.9: `Proven, not` n 11 / `promised.` n 9). A trailing "." becomes `.r-dp`. */
  title: readonly [string, string];
  body: readonly SpikeBodyRun[];
  /** `THEOREMS .... 25` / `SORRY ....... 0`. Values print through `DotoNum`. */
  lines: ReadonlyArray<{ label: string; value: number }>;
  /** "Read Ledger.lean". */
  cta: string;
  /** The Auditor's pencil: "ok. that's actually checkable." */
  marginalia: string;
}

export interface SpikeCardProps {
  /** BUILD-PLAN §4. §4.11 prints nothing from it. */
  featuredId: string | null;
  /** `LEDGER_LEAN_PATH` from `design/tokens.ts`: a full https URL, opened in a new tab. */
  leanPath: string;
  copy: SpikeCardCopy;
  /**
   * The mobile artboard (§9.1): the proof card sits in normal flow after the story, with no
   * 3D behind it, so it renders as a still sheet — no slot, no scrub, no leader.
   */
  flow?: boolean;
}

// ---------------------------------------------------------------------------
// The beats, in 7b's p
// ---------------------------------------------------------------------------

const DESKTOP = createLadder('desktop');
const CH_7B = DESKTOP.chapters.find((c) => c.id === '7b');

/** DESIGN §4.11 quotes desktop V; this is that V as `7b`'s p, read from the ladder. */
function p7b(V: number): number {
  if (!CH_7B) return 0;
  return (V - CH_7B.v0) / (CH_7B.v1 - CH_7B.v0);
}

/**
 * §4.11 as amended by ERRATA 2026-12-04 22:20 (art pass, K7: "the K7 left column keeps the
 * manifesto or a proof caption through V 17.0"). At 1440 V 17.0 the column beside the hole was
 * bare paper (x 0–480), and from V 15.40 to ~15.55 it held a blank sheet still feeding.
 *
 * So the sheet is dealt IN ON THE CUT BEFORE IT, as every beat card is (`inRangeOf`: a card on
 * a feed cut feeds while the window reopens, `[CUT_OPEN_P, 1]` of `7c`, V 15.22–15.40), its ink
 * develops before that cut ends, and it HOLDS through 7b and V 17.0: no tear. 7b keeps the
 * Auditor's write-on and the leader (p 0.55–0.80). Positions are in each chapter's own p.
 */
export const SPIKE_IN = {
  /** In 7c's p: the slot bar fades up as the window starts to reopen. */
  gate0: CUT_OPEN_P,
  gate1: CUT_OPEN_P + 0.05,
  in0: CUT_OPEN_P,
  in1: CUT_OPEN_P + (2 / 3) * (1 - CUT_OPEN_P),
  /** §4.4: the 2° settle is the last 0.15 of the in range. */
  settle: CUT_OPEN_P + (2 / 3 - 0.15 * (2 / 3)) * (1 - CUT_OPEN_P),
  /** The ink develops in reading order once most of the sheet is out, done as 7c ends. */
  ink0: CUT_OPEN_P + (1 / 3) * (1 - CUT_OPEN_P),
  ink1: 1,
} as const;

/** In 7b's p: the Auditor writes, and the leader draws, over the hold. */
export const SPIKE_BEATS = {
  write0: 0.55,
  write1: 0.8,
  /** §4.11's out (V 16.9–17.0), kept for reference: ERRATA 22:20 holds the sheet instead. */
  heldFrom: p7b(16.9),
  heldTo: p7b(17.0),
} as const;

/** The leader draws after most of the line is written, and finishes with the write-on. */
const LEADER0 = 0.69;

// ---------------------------------------------------------------------------
// The leader's geometry
// ---------------------------------------------------------------------------

/**
 * ERRATA 2026-12-03 19:17: the spike leader is the hero's ballpoint stroke, not a graphite
 * diagram line. Its head is the hero arrow's own (domA's `Hero.tsx`: `HEAD_U` 15, `HEAD_DEG` 28,
 * in hero units — the hole cell / 16, which is u wherever the cell is 100vw / 120), and its
 * weight is the hero arrow's 3 hero units (`.r-hero-arrow path { stroke-width: 3 }` in a viewBox
 * 1920 hero units wide). Only the wobble is the spike's own: the hero arrow is short and lands on
 * a still target; this one is long and live, so it is drawn the way a hand draws a long line.
 */
const HEAD_DEG = 28;
const HEAD_U = 15;

/**
 * The approach into the tip: the line rises from the note, then turns to run in nearly level
 * (tangent at the tip ≈ 8° above horizontal), so the head lands on the slip's edge like the
 * arrow-hook glyph's does. The leader keeps that hook at any length.
 */
const APPROACH = { x: 1, y: -0.14 };

/**
 * The hand's wobble: three low harmonics of the stroke's own length — a drift, a correction
 * and a faint tremor — in fixed phases, so the line is the same line on every frame and only
 * stretches as the anchor moves (it never shimmers). The envelope is flat in the middle and
 * eases to zero, WITH zero slope, at both ends: the stroke still leaves the note exactly, and
 * the tip lands exactly on `project('spikeTop')` along the un-wobbled tangent, so the head
 * stays aligned with the line it ends.
 */
const WOBBLE = [
  { k: 1.55, a: 0.62, ph: 0.7 },
  { k: 3.35, a: 0.28, ph: 2.1 },
  { k: 7.3, a: 0.1, ph: 4.0 },
] as const;

interface Pt { x: number; y: number }

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The wobble's peak, in px: about 0.45 % of the stroke's length, held between 1.2 and 3.4 hero units. */
export function wobbleAmp(len: number, hu: number): number {
  return Math.min(3.4 * hu, Math.max(1.2 * hu, 0.0045 * len));
}

/**
 * The leader as one ballpoint stroke: the hooked cubic from the note to the tip, sampled and
 * offset along its normal by the wobble, re-joined as a Catmull-Rom spline (so the `d` is one
 * `M` and a run of `C`s ending exactly on the tip), then the hero's open head as a second
 * subpath. `hu` is one hero unit in CSS px.
 */
export function leaderPath(s: Pt, p: Pt, hu: number): string {
  const dx = p.x - s.x;
  const dy = p.y - s.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return '';
  const side = dx >= 0 ? 1 : -1;
  const an = Math.hypot(APPROACH.x, APPROACH.y);
  const ex = (APPROACH.x / an) * side;
  const ey = APPROACH.y / an;

  // Rise steeply from the note, then bend in level to the tip.
  const c1 = { x: s.x + dx * 0.1, y: s.y + dy * 0.62 };
  const c2 = { x: p.x - ex * len * 0.34, y: p.y - ey * len * 0.34 };

  const amp = wobbleAmp(len, hu);
  const n = Math.max(12, Math.min(48, Math.round(len / 14)));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const mt = 1 - t;
    const bx = mt * mt * mt * s.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p.x;
    const by = mt * mt * mt * s.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p.y;
    const tx = 3 * mt * mt * (c1.x - s.x) + 6 * mt * t * (c2.x - c1.x) + 3 * t * t * (p.x - c2.x);
    const ty = 3 * mt * mt * (c1.y - s.y) + 6 * mt * t * (c2.y - c1.y) + 3 * t * t * (p.y - c2.y);
    const tl = Math.hypot(tx, ty) || 1;
    const env = smooth(0, 0.16, t) * (1 - smooth(0.78, 1, t));
    const w = amp * env * WOBBLE.reduce((acc, h) => acc + h.a * Math.sin(2 * Math.PI * h.k * t + h.ph), 0);
    pts.push(i === 0 ? { x: s.x, y: s.y } : i === n ? { x: p.x, y: p.y } : { x: bx - (ty / tl) * w, y: by + (tx / tl) * w });
  }

  const f = (v: number) => v.toFixed(2);
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n, i + 2)];
    d += `C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }

  // The hero's head: two strokes of HEAD_U at ±HEAD_DEG about the line's arrival direction.
  const h = HEAD_U * hu;
  const a = (HEAD_DEG * Math.PI) / 180;
  const ang = Math.atan2(p.y - c2.y, p.x - c2.x);
  const l = { x: p.x + h * Math.cos(ang + Math.PI - a), y: p.y + h * Math.sin(ang + Math.PI - a) };
  const r = { x: p.x + h * Math.cos(ang + Math.PI + a), y: p.y + h * Math.sin(ang + Math.PI + a) };
  return `${d}M${f(l.x)} ${f(l.y)}L${f(p.x)} ${f(p.y)}L${f(r.x)} ${f(r.y)}`;
}

/** Sum of `offsetLeft/Top` up to `stop`: the element's REST position, which no transform moves. */
function restOffset(el: HTMLElement, stop: HTMLElement): Pt {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== stop) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

// ---------------------------------------------------------------------------
// Doto lines
// ---------------------------------------------------------------------------

/** A Doto line, one span per glyph so the burn can run glyph by glyph; a final "." is a `.r-dp`. */
function DotoLine({ text }: { text: string }) {
  const stop = text.endsWith('.');
  const body = stop ? text.slice(0, -1) : text;
  assertDotoText(body, 'SpikeCard title');
  return (
    <span className="r-spike-tl">
      {[...body].map((ch, i) => (
        <span key={`${i}-${ch}`} className="r-spike-g">{ch}</span>
      ))}
      {stop ? <span className="r-dp r-spike-g" aria-hidden="true" /> : null}
    </span>
  );
}

function bodyRun(r: SpikeBodyRun, i: number): ReactNode {
  if (typeof r === 'string') return r;
  if ('strong' in r) return <strong key={i}>{r.strong}</strong>;
  return <code key={i}>{r.code}</code>;
}

/**
 * The Auditor's note in two hand-set lines. It must stay on the paper, left of the hole, and
 * the paper there is narrower than the note (§4.11 starts it at 360u; the hole starts at 640u),
 * so it breaks once, at the word boundary that leaves the shorter longest line — ties break
 * LATER, so the punchline ends the note ("…actually / checkable."). Each line is its own block,
 * so the note's box hugs its longest line and each line writes on in turn, the way a pencil
 * does. The first line keeps its trailing space, so the text content is the copy verbatim.
 */
export function noteLines(text: string): [string, string] | [string] {
  const words = text.split(' ');
  if (words.length < 2) return [text];
  let best = 1;
  let bestMax = Number.POSITIVE_INFINITY;
  for (let k = 1; k < words.length; k += 1) {
    const m = Math.max(words.slice(0, k).join(' ').length, words.slice(k).join(' ').length);
    if (m <= bestMax) { bestMax = m; best = k; }
  }
  return [`${words.slice(0, best).join(' ')} `, words.slice(best).join(' ')];
}

function Note({ text }: { text: string }) {
  return (
    <span className="r-spike-margin-text">
      {noteLines(text).map((l, i) => <span key={i} className="r-spike-note-line">{l}</span>)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export function SpikeCard({ leanPath, copy, flow = false }: SpikeCardProps) {
  const titleText = `${copy.title[0]} ${copy.title[1]}`;

  if (flow) {
    return (
      <section className="r-spike r-spike-flow" aria-labelledby="r-spike-title">
        <style href="rcpt-domc-spike" precedence="rcpt-intro">{CSS}</style>
        <SpikeSheet copy={copy} leanPath={leanPath} titleText={titleText} />
        <p className="r-spike-margin r-spike-margin-flow">
          <Note text={copy.marginalia} />
        </p>
      </section>
    );
  }
  return <SpikeOverlay copy={copy} leanPath={leanPath} titleText={titleText} />;
}

function SpikeSheet({ copy, leanPath, titleText }: { copy: SpikeCardCopy; leanPath: string; titleText: string }) {
  return (
    <div className="r-spike-sheet-wrap"><article className="r-spike-sheet">
      <p className="r-spike-eyebrow">
        <span className="r-spike-num" aria-hidden="true"><Glyph name="num-6" size="100%" /></span>
        <span className="r-spike-phrase">{copy.eyebrow}</span>
      </p>
      <h2 id="r-spike-title" className="r-spike-title" aria-label={titleText}>
        <span aria-hidden="true">
          <DotoLine text={copy.title[0]} />
          <DotoLine text={copy.title[1]} />
        </span>
      </h2>
      <p className="r-spike-body">{copy.body.map(bodyRun)}</p>
      <dl className="r-spike-lines">
        {copy.lines.map((l) => (
          <div key={l.label} className="r-spike-line">
            <dt>{l.label}</dt>
            <span className="r-spike-lead" aria-hidden="true" />
            <dd><DotoNum value={l.value} frac={0} size={14} burn={false} /></dd>
          </div>
        ))}
      </dl>
      <div className="r-spike-cta-row">
        <PaperButton variant="secondary" label={copy.cta} href={leanPath} external className="r-spike-cta" />
      </div>
    </article></div>
  );
}

function SpikeOverlay({ copy, leanPath, titleText }: { copy: SpikeCardCopy; leanPath: string; titleText: string }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastPoint = useRef<AnchorPoint | null>(null);

  /** Rewrite the leader from a projected point. Imperative; never React state (§3.6 rule 3). */
  const draw = useCallback((svg: SVGSVGElement, p: AnchorPoint) => {
    lastPoint.current = p;
    const root = rootRef.current;
    const lines = root ? Array.from(root.querySelectorAll<HTMLElement>('.r-spike-margin .r-spike-note-line')) : [];
    // The leader leaves the note from the end of its TOP line, the one nearest the spike, so
    // the leader climbs away from the writing and never crosses it.
    const text = lines[0];
    const path = svg.querySelector<SVGPathElement>('.r-spike-leader-path');
    const halo = svg.querySelector<SVGPathElement>('.r-spike-leader-halo');
    const group = root?.querySelector<HTMLElement>('.r-spike-margin');
    if (!root || !text || !path || !group) return;

    // §4.4: hidden (opacity 0, no pointer events) whenever the anchor is off-hole.
    const off = !p.visible;
    root.toggleAttribute('data-anchor-off', off);
    if (off) return;

    const u = root.offsetWidth / 1920 || 1;
    const rest = restOffset(text, root);
    const s = { x: rest.x + text.offsetWidth + 10 * u, y: rest.y + text.offsetHeight * 0.5 };
    const d = leaderPath(s, { x: p.x, y: p.y }, heroUnitPx(root));
    path.setAttribute('d', d);
    halo?.setAttribute('d', d);
    path.dataset.tipX = p.x.toFixed(2);
    path.dataset.tipY = p.y.toFixed(2);
  }, []);

  const leaderRef = useAnchor<SVGSVGElement>('spikeTop', draw);

  // A font swap or a reflow moves the note without moving the anchor: redraw from the last point.
  useEffect(() => {
    const root = rootRef.current;
    const text = root?.querySelector<HTMLElement>('.r-spike-margin .r-spike-margin-text');
    if (!text || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(() => {
      const svg = leaderRef.current;
      if (svg && lastPoint.current) draw(svg, lastPoint.current);
    });
    ro.observe(text);
    return () => ro.disconnect();
  }, [draw, leaderRef]);

  // useChapterTrack, not useIntroTrack: a jump that never enters 7c (a Tab to the proof's CTA from
  // 5b, the PROOFS link, a return to V 16 from /app) must still find the card fed in, so the 7c
  // track is parked by chapter order as well as on leaving (1 past 7c, 0 before it).
  const inRef = useChapterTrack<HTMLDivElement>('7c', FULL_RANGE, buildIn);
  const holdRef = useChapterTrack<HTMLDivElement>('7b', FULL_RANGE, buildHold);

  const setRoot = useCallback((el: HTMLDivElement | null) => {
    rootRef.current = el;
    inRef.current = el;
    holdRef.current = el;
  }, [inRef, holdRef]);

  const style = {
    '--c-slot-top': `calc(${HOLE_CELLS.textL.top ?? 7} * var(--r-hole-cell))`,
  } as CSSProperties;

  return (
    <div className="r-spike" ref={setRoot} style={style}>
      <style href="rcpt-domc-spike" precedence="rcpt-intro">{CSS}</style>
      <section className="r-spike-col" aria-labelledby="r-spike-title">
        <div className="r-spike-clip">
          <div className="r-spike-group">
            <SpikeSheet copy={copy} leanPath={leanPath} titleText={titleText} />
            <p className="r-spike-margin">
              <Note text={copy.marginalia} />
            </p>
          </div>
        </div>
        <div className="r-spike-stub" aria-hidden="true" />
        <SlotBar />
      </section>
      <svg className="r-spike-leader" ref={leaderRef} aria-hidden="true">
        <path className="r-spike-leader-halo" pathLength={1} d="" />
        <path className="r-spike-leader-path" pathLength={1} d="" />
      </svg>
      {/* A 1600-hero-unit ruler: the leader reads the hero unit (the hole cell / 16) from it. */}
      <span className="r-spike-hu" aria-hidden="true" />
    </div>
  );
}

/**
 * The `--r-violet-deep` slot bar: 10u of bar and a 6-tooth tear lip below it (§4.11, §4.4).
 * Drawn, not masked, so the six teeth span the bar exactly and stay crisp at any dpr.
 */
function SlotBar() {
  const teeth = 6;
  const w = 600;
  const pts: string[] = [`0,0`, `${w},0`, `${w},10`];
  for (let i = teeth - 1; i >= 0; i -= 1) {
    const x0 = (i * w) / teeth;
    const x1 = ((i + 1) * w) / teeth;
    pts.push(`${((x0 + x1) / 2).toFixed(2)},16`, `${x0.toFixed(2)},10`);
  }
  return (
    <svg className="r-spike-slot" viewBox={`0 0 ${w} 16`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={pts.join(' ')} />
      <rect className="r-spike-slot-mouth" x="0" y="8.4" width={w} height="1.6" />
    </svg>
  );
}

/**
 * One HERO unit in CSS px — the hole cell / 16, the unit the hero arrow is drawn in (it is u
 * wherever the cell is 100vw / 120, and follows the cell to 100vw / 150 above 1920) — read from
 * the layer's ruler, so the leader's weight and head always match the hero arrow's.
 */
function heroUnitPx(root: HTMLElement): number {
  const ruler = root.querySelector<HTMLElement>('.r-spike-hu');
  const w = ruler?.offsetWidth ?? 0;
  if (w > 0) return w / 1600;
  return (root.offsetWidth || (typeof window === 'undefined' ? 1920 : window.innerWidth)) / 1920;
}

// ---------------------------------------------------------------------------
// The timeline
// ---------------------------------------------------------------------------

interface SpikeEls {
  group: HTMLElement; sheet: HTMLElement; slot: HTMLElement; stub: HTMLElement | null; numPath: SVGPathElement;
  phrase: HTMLElement; glyphs: HTMLElement[]; body: HTMLElement; lines: HTMLElement[]; cta: HTMLElement | null;
  ctaIco: HTMLElement | null; ctaLabel: HTMLElement | null; noteLines: HTMLElement[]; leader: SVGPathElement[];
}

function spikeEls(root: HTMLElement): SpikeEls | null {
  const q = <E extends Element = HTMLElement>(s: string) => root.querySelector<E>(s);
  const qa = <E extends Element = HTMLElement>(s: string) => Array.from(root.querySelectorAll<E>(s));
  const group = q('.r-spike-group');
  const sheet = q('.r-spike-sheet');
  const slot = q('.r-spike-slot');
  const numPath = q<SVGPathElement>('.r-spike-num path');
  const phrase = q('.r-spike-phrase');
  const body = q('.r-spike-body');
  const noteLines = qa('.r-spike-margin .r-spike-note-line');
  const leaderPathEl = q<SVGPathElement>('.r-spike-leader-path');
  if (!group || !sheet || !slot || !numPath || !phrase || !body || !noteLines.length || !leaderPathEl) return null;
  return {
    group, sheet, slot, stub: q('.r-spike-stub'), numPath, phrase, glyphs: qa('.r-spike-g'), body, lines: qa('.r-spike-line'),
    cta: q('.r-spike-cta'), ctaIco: q('.r-spike-cta .btn-ico'), ctaLabel: q('.r-spike-cta .btn-label'), noteLines,
    leader: [leaderPathEl, ...qa<SVGPathElement>('.r-spike-leader-halo')],
  };
}

/** Length 1, so the timeline's time is the chapter's p and every position below reads as p. */
function chapterTimeline(): gsap.core.Timeline {
  const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
  tl.set({}, {}, 1);
  return tl;
}

/**
 * `7c`: the sheet is dealt in while the window reopens, and its ink develops before the cut ends.
 * CHAPTER GATE. Before `[CUT_OPEN_P, 1]` of 7c the slot bar and the sheet are `visibility:
 * hidden` (out of paint and hit-testing); after 7c (this track parked at 1) the sheet is seated
 * and printed, and nothing here ever takes it away again (ERRATA 2026-12-04 22:20).
 */
function buildIn(root: HTMLDivElement): gsap.core.Timeline {
  const B = SPIKE_IN;
  const tl = chapterTimeline();
  const e = spikeEls(root);
  if (!e) return tl;
  const { group, sheet, slot, stub, numPath, phrase, glyphs, body, lines, cta, ctaIco, ctaLabel } = e;

  if (prefersReducedMotion()) {
    // §9.2: no transform. The sheet and the slot bar crossfade in over the same beats.
    gsap.set([group, slot], { autoAlpha: 0 });
    if (stub) gsap.set(stub, { autoAlpha: 0 });
    tl.fromTo([group, slot], { autoAlpha: 0 }, { autoAlpha: 1, duration: B.in1 - B.in0, ease: 'none' }, B.in0);
    return tl;
  }

  const pen = easeOf('pen');
  const ink = easeOf('ink');
  const inDur = B.in1 - B.in0;
  const inkDur = B.ink1 - B.ink0;

  // ---- pre-state: what every element is before the sheet is dealt -------------------------
  gsap.set(group, { yPercent: -100, rotation: 2, transformOrigin: '50% 0%', autoAlpha: 0 });
  gsap.set(slot, { autoAlpha: 0 });
  if (stub) gsap.set(stub, { autoAlpha: 0 });
  gsap.set(sheet, { '--torn': 0 });
  gsap.set(numPath, { strokeDasharray: 1, strokeDashoffset: 1 });
  gsap.set(phrase, { clipPath: 'inset(-20% 100% -20% 0%)' });
  gsap.set(glyphs, { '--b': 0 });
  gsap.set(body, { '--k': 0 });
  gsap.set(lines, { '--t': 0 });
  if (cta) gsap.set(cta, { clipPath: 'inset(-12px 100% -16px -4px)' });
  if (ctaIco) gsap.set(ctaIco, { scaleX: 0, transformOrigin: '0% 50%' });
  if (ctaLabel) gsap.set(ctaLabel, { x: '-0.6em' });

  // ---- the chapter gate opens as the window starts to reopen ------------------------------
  tl.fromTo([slot, group], { autoAlpha: 0 }, { autoAlpha: 1, duration: B.gate1 - B.gate0, ease: 'none' }, B.gate0);

  // ---- IN: the sheet feeds down out of the slot on feed(8), then settles 2° → 0 -----------
  tl.fromTo(group, { yPercent: -100 }, { yPercent: 0, duration: inDur, ease: feedEase(8) }, B.in0)
    .fromTo(group, { rotation: 2 }, { rotation: 0, duration: B.in1 - B.settle, ease: ink }, B.settle);

  // ---- the ink develops, in reading order ---------------------------------------------------
  const at = (f: number) => B.ink0 + f * inkDur;
  // Every dashoffset tween here runs on pathLength=1, so its whole range is "1px" → "0px":
  // GSAP rounds px CSS values by default, which would snap each draw at its half-way point.
  tl.fromTo(numPath, { strokeDashoffset: 1 }, { strokeDashoffset: 0, autoRound: false, duration: 0.16 * inkDur, ease: pen }, at(0))
    .fromTo(phrase, { clipPath: 'inset(-20% 100% -20% 0%)' }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.22 * inkDur, ease: pen }, at(0.06))
    // §5.6 item 3: preheat → burn, glyph by glyph (0.05 stagger of the in range per glyph).
    .fromTo(glyphs, { '--b': 0 }, {
      '--b': 1, duration: 0.14 * inkDur, ease: pen, stagger: { each: (0.3 * inkDur) / Math.max(glyphs.length, 1) },
    }, at(0.14))
    // Body: each line develops in turn (`--k` counts lines; the mask feathers the newest one).
    .fromTo(body, { '--k': 0 }, { '--k': 9, duration: 0.42 * inkDur, ease: 'none' }, at(0.34));

  // Receipt lines type on, one glyph per step (§4.4: 0.03 per glyph).
  lines.forEach((line, i) => {
    const n = Math.max(8, Math.round(line.offsetWidth / Math.max(chPx(line), 1)));
    tl.fromTo(line, { '--t': 0 }, { '--t': 1, duration: 0.16 * inkDur, ease: `steps(${n})` }, at(Math.min(0.66 + i * 0.1, 0.84)));
  });
  // CTA stub unfurl: the icon square opens, then the label counter-slides out of it. The
  // button's own frame is clipped with them, so no empty outline rides in on the feed.
  if (cta && ctaIco && ctaLabel) {
    const icoFrac = Math.min(1, ctaIco.offsetWidth / Math.max(cta.offsetWidth, 1));
    const shut = 'inset(-12px 100% -16px -4px)';
    const icoOnly = `inset(-12px ${((1 - icoFrac) * 100).toFixed(2)}% -16px -4px)`;
    const open = 'inset(-12px -12px -16px -4px)';
    tl.fromTo(cta, { clipPath: shut }, { clipPath: icoOnly, duration: 0.08 * inkDur, ease: pen }, at(0.8))
      .fromTo(ctaIco, { scaleX: 0 }, { scaleX: 1, duration: 0.08 * inkDur, ease: pen }, at(0.8))
      .fromTo(cta, { clipPath: icoOnly }, { clipPath: open, duration: 0.1 * inkDur, ease: pen, immediateRender: false }, at(0.88))
      .fromTo(ctaLabel, { x: '-0.6em' }, { x: '0em', duration: 0.1 * inkDur, ease: pen }, at(0.88))
      // At rest the button is unclipped, so its hover stub and press shadow are never cut.
      .set(cta, { clipPath: 'none' }, at(0.88) + 0.1 * inkDur + 0.001);
  }
  return tl;
}

/**
 * `7b`: the Auditor writes, line by line, then draws the leader to the live anchor, and both
 * HOLD through V 17.0 with the sheet (ERRATA 2026-12-04 22:20: no tear at the chapter's end).
 */
function buildHold(root: HTMLDivElement): gsap.core.Timeline {
  const B = SPIKE_BEATS;
  const tl = chapterTimeline();
  const e = spikeEls(root);
  if (!e) return tl;
  const { noteLines, leader } = e;

  if (prefersReducedMotion()) {
    gsap.set(leader, { strokeDasharray: 1, strokeDashoffset: 0, opacity: 0 });
    tl.fromTo(leader, { opacity: 0 }, { opacity: 1, duration: 0.01, ease: 'none' }, B.write0);
    return tl;
  }

  const pen = easeOf('pen');
  gsap.set(noteLines, { clipPath: NOTE_SHUT });
  gsap.set(leader, { strokeDasharray: 1, strokeDashoffset: 1 });
  // Each line takes its share of the write by its length, so the hand keeps one speed.
  const wDur = LEADER0 + 0.04 - B.write0;
  const lens = noteLines.map((l) => Math.max((l.textContent ?? '').trim().length, 1));
  const total = lens.reduce((a, b) => a + b, 0);
  let wAt = B.write0;
  noteLines.forEach((line, i) => {
    const d = (wDur * lens[i]) / total;
    tl.fromTo(line, { clipPath: NOTE_SHUT }, { clipPath: NOTE_OPEN, duration: d, ease: 'none' }, wAt);
    wAt += d;
  });
  tl.fromTo(leader, { strokeDashoffset: 1 }, { strokeDashoffset: 0, autoRound: false, duration: B.write1 - LEADER0, ease: pen }, LEADER0);
  return tl;
}

/** The note's per-line write-on clip: shut and written. */
const NOTE_SHUT = 'inset(-30% 100% -30% -4%)';
const NOTE_OPEN = 'inset(-30% -4% -30% -4%)';

/** Martian's advance at this element's size, measured, so the type-on steps one glyph at a time. */
function chPx(el: HTMLElement): number {
  const probe = document.createElement('span');
  probe.textContent = '0000000000';
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:inherit;letter-spacing:inherit';
  el.appendChild(probe);
  const w = probe.getBoundingClientRect().width / 10;
  probe.remove();
  return w;
}

// ---------------------------------------------------------------------------
// CSS (hoisted and de-duplicated by React 19's <style href precedence>)
// ---------------------------------------------------------------------------

const CSS = String.raw`
.r-spike {
  --c-u: var(--r-u);
  --c-w: calc(560 * var(--c-u));            /* the sheet: content 512u plus 24u each side */
  --c-x: calc(40 * var(--c-u));             /* sheet x 40u → 600u; content 64u → 576u (§4.4) */
  --r-content-w: calc(512 * var(--c-u));
  position: fixed;
  inset: 0;
  /* Above the paper window it rides on (§4.4: "a fixed layer over that panel"). */
  z-index: var(--r-z-card, 3);
  pointer-events: none;
  color: var(--r-ink);
}
.r-spike-col { position: absolute; left: 0; top: 0; width: calc(640 * var(--c-u)); height: 100%; }
/* The sheet is dealt in on 7c's reopen (ERRATA 2026-12-04 22:20), while the window's left edge is
   still travelling out to K7's: the column is cut at that edge, so the sheet never lies over the
   opening hole. At K7 the edge IS the column's width, so at rest nothing is cut. */
.r-spike-col { clip-path: inset(-100vh calc(100% - var(--r-win-l, 100%)) -100vh -100vw); }

/* The slot bar: --r-violet-deep, 10u, a 6-tooth tear lip on its lower edge (§4.11, §4.4). */
.r-spike-slot {
  position: absolute;
  z-index: 2;
  display: block;
  left: calc(var(--c-x) - 16 * var(--c-u));
  width: calc(var(--c-w) + 32 * var(--c-u));
  top: calc(var(--c-slot-top) - 10 * var(--c-u));
  height: calc(16 * var(--c-u));
  overflow: visible;
  fill: var(--r-violet-deep);
  filter: drop-shadow(0 calc(2 * var(--c-u)) 0 rgb(34 29 43 / .16));
}
/* The mouth: a hairline of shadow where the paper leaves the bar. */
.r-spike-slot-mouth { fill: rgb(0 0 0 / .28); }
/* The serrated stub a tear leaves in the slot (§4.4 "Out"): 6u of paper and 8u of
   down-pointing teeth, the exact complement of the sheet's torn top edge. */
.r-spike-stub {
  position: absolute;
  z-index: 1;
  left: var(--c-x);
  width: var(--c-w);
  top: var(--c-slot-top);
  height: calc(14 * var(--c-u));
  background: var(--r-paper-hi);
  -webkit-mask:
    linear-gradient(#000 0 0) top / 100% calc(6 * var(--c-u)) no-repeat,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) 0 calc(6 * var(--c-u)) / calc(16 * var(--c-u)) calc(8 * var(--c-u)) repeat-x;
  mask:
    linear-gradient(#000 0 0) top / 100% calc(6 * var(--c-u)) no-repeat,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) 0 calc(6 * var(--c-u)) / calc(16 * var(--c-u)) calc(8 * var(--c-u)) repeat-x;
  visibility: hidden;
}

/* Everything above the slot line is inside the printer. */
.r-spike-clip {
  position: absolute;
  z-index: 1;
  left: 0;
  top: var(--c-slot-top);
  width: 100%;
  height: calc(100% - var(--c-slot-top));
  clip-path: inset(0 -100vw -100vh -100vw);
}
.r-spike-group { position: relative; will-change: transform; }
/* Hidden until the chapter gate opens them (the timeline's autoAlpha), so nothing of the
   printer paints before hydration or outside 7b. */
.r-spike-group, .r-spike-slot { visibility: hidden; }

/* A filter runs BEFORE the mask, so a shadow on the masked sheet would be cut away by its own
   teeth: the hard --r-sh-3 shadow lives on this wrapper, and the marginalia casts none. */
.r-spike-sheet-wrap {
  margin-left: var(--c-x);
  width: var(--c-w);
  filter: drop-shadow(calc(5 * var(--c-u)) calc(6 * var(--c-u)) 0 rgb(34 29 43 / .12));
}

/* The sheet. Hard shadow --r-sh-3 in u; the leading (bottom) edge carries the last tear. */
.r-spike-sheet {
  position: relative;
  width: 100%;
  box-sizing: border-box;
  /* The blank lead under the slot is a finger's width, not a layout gap: 2.5 hole cells of
     paper, so the eyebrow's ink starts at most 3 cells below the slot line (ERRATA 2026-12-03
     19:16, as 18:59 rules for the beat cards; 30 px of paper at 1440). The authored 288u eyebrow
     line left 123-131 px of empty paper at 1440. */
  padding: calc(2.5 * var(--r-hole-cell)) calc(24 * var(--c-u)) calc(40 * var(--c-u));
  background: var(--r-paper-hi);
  pointer-events: auto;
  /*
   * The two torn edges. The LEADING (bottom) edge is the last tear: 8u teeth at 16u.
   * The TOP edge is whole until the tear at out0 sets --torn to 1. Then the first 6u and an
   * 8u band of up-pointing teeth are cut away, offset half a period, so they interlock
   * EXACTLY with the stub left in the slot (6u of paper and 8u of down-pointing teeth): at
   * the instant of the tear the two pieces tile the original sheet, and as the sheet lifts
   * the matching serrations separate.
   */
  --torn: 0;
  --zz: calc(16 * var(--c-u));
  --ts: calc(var(--torn) * 6 * var(--c-u));
  --tt: calc(var(--torn) * 8 * var(--c-u));
  -webkit-mask:
    linear-gradient(#000 0 0) 0 calc(var(--ts) + var(--tt)) / 100% calc(100% - 8 * var(--c-u) - var(--ts) - var(--tt)) no-repeat,
    conic-gradient(from 135deg at 50% 0, #000 90deg, #0000 0) calc(8 * var(--c-u)) var(--ts) / var(--zz) var(--tt) repeat-x,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) bottom / var(--zz) calc(8 * var(--c-u)) repeat-x;
  mask:
    linear-gradient(#000 0 0) 0 calc(var(--ts) + var(--tt)) / 100% calc(100% - 8 * var(--c-u) - var(--ts) - var(--tt)) no-repeat,
    conic-gradient(from 135deg at 50% 0, #000 90deg, #0000 0) calc(8 * var(--c-u)) var(--ts) / var(--zz) var(--tt) repeat-x,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) bottom / var(--zz) calc(8 * var(--c-u)) repeat-x;
}

.r-spike-eyebrow {
  display: flex;
  align-items: center;
  gap: calc(12 * var(--c-u));
  margin: 0 0 calc(16 * var(--c-u));
  color: var(--r-violet);
}
.r-spike-num {
  display: block;
  flex: 0 0 auto;
  width: var(--r-fs-eyebrow-num);
  height: var(--r-fs-eyebrow-num);
}
.r-spike-num svg { width: 100%; height: 100%; }
.r-spike-phrase {
  font-family: var(--r-ff-hand), cursive;
  font-size: var(--r-fs-eyebrow);
  line-height: calc(1.05 * var(--r-fs-eyebrow));
  rotate: -2deg;
  -webkit-text-stroke: 0.012em currentColor;
  white-space: nowrap;
  padding: 0 0.1em;
}

/* Title: Doto through the fit rule (§5.9), n 11 for "Proven, not". */
.r-spike-title {
  --n: 11;
  --r-title-fit: calc(var(--r-content-w) / (0.62 * var(--n)));
  --w: 820;
  margin: 0 0 calc(28 * var(--c-u));
  font-family: var(--r-ff-doto), ui-monospace, monospace;
  font-variation-settings: "ROND" 0;
  font-weight: var(--w);
  font-size: max(min(var(--r-fs-beat-title), var(--r-title-fit)), 44px);
  line-height: 0.96;
  letter-spacing: 0;
  color: var(--r-ink);
}
/* §5.3 weight by size: the fit rule crosses 64 px at 75.1u ≥ 64 px, i.e. 1637 px wide. */
@media (min-width: 1637px) { .r-spike-title { --w: 760; } }
.r-spike-tl { display: block; white-space: nowrap; }
.r-spike-g {
  --b: 1;
  font-weight: calc(120 + var(--b) * (var(--w) - 120));
  color: color-mix(in srgb, var(--r-ink) calc(var(--b) * 100%), var(--r-preheat));
}
.r-spike-title .r-dp { background: color-mix(in srgb, var(--r-ink) calc(var(--b) * 100%), var(--r-preheat)); }

.r-spike-body {
  --k: 99;
  margin: 0 0 calc(24 * var(--c-u));
  font-family: var(--r-ff-news), Georgia, serif;
  font-size: var(--r-fs-body);
  line-height: 1.3;
  color: var(--r-ink-2);
  text-wrap: pretty;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(var(--k) * 1lh - 0.6lh), #0000 calc(var(--k) * 1lh));
  mask-image: linear-gradient(to bottom, #000 calc(var(--k) * 1lh - 0.6lh), #0000 calc(var(--k) * 1lh));
}
.r-spike-body strong { font-weight: 600; color: var(--r-ink); }
.r-spike-body code {
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: 0.8em;
  padding: 0.05em 0.3em 0.1em;
  background: var(--r-paper-lo);
  box-shadow: inset 0 0 0 1px var(--r-hair);
  color: var(--r-ink);
}

.r-spike-lines {
  margin: 0 0 calc(32 * var(--c-u));
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-receipt);
  line-height: 1.71;
  letter-spacing: 0.04em;
  color: var(--r-ink);
}
.r-spike-line {
  --t: 1;
  display: flex;
  align-items: baseline;
  clip-path: inset(-10% calc((1 - var(--t)) * 100%) -10% 0);
}
.r-spike-line dt { flex: 0 0 auto; text-transform: uppercase; }
.r-spike-line dd { flex: 0 0 auto; margin: 0; font-variant-numeric: tabular-nums; }
.r-spike-line .r-num { font-size: inherit; }
/* §4.4: dotted leaders, 1.5u dots at 4u pitch, --r-rule, sitting on the baseline. */
.r-spike-lead {
  flex: 1 1 auto;
  align-self: stretch;
  margin: 0 0.6em;
  background-image: radial-gradient(circle, var(--r-rule) calc(0.75 * var(--c-u) + 0.25px), #0000 calc(0.75 * var(--c-u) + 0.75px));
  background-size: calc(4 * var(--c-u) + 1px) calc(4 * var(--c-u) + 1px);
  background-repeat: repeat-x;
  background-position: 0 calc(50% + 0.28em);
}

.r-spike-cta-row { display: flex; }
.r-spike-cta .btn-label { will-change: clip-path; }

/* The Auditor's pencil (§6): graphite, +2°, 0.92 x the hand role, no stroke, two lines
   (noteLines). Graphite is ink on PAPER, so the note may never run into the hole: its box
   spans the column up to the hole's left edge (40 hole cells) less 16u, and the two lines are
   set flush to that edge. Their left edge lands near §4.4's 360u (343u at the authored copy)
   and the longer line always ends 16u short of the hole, whatever the copy or the width. */
.r-spike-margin {
  position: relative;
  display: flex;
  justify-content: flex-end;
  margin: calc(28 * var(--c-u)) 0 0;
  width: calc(40 * var(--r-hole-cell) - 16 * var(--c-u));
  font-family: var(--r-ff-hand), cursive;
  font-size: calc(0.92 * var(--r-fs-hand));
  line-height: 1.06;
  color: var(--r-graphite);
}
.r-spike-margin-text { display: block; width: max-content; rotate: 2deg; transform-origin: 0 50%; }
.r-spike-note-line { display: block; width: max-content; padding: 0 0.08em; white-space: nowrap; }
/* The second line starts a little in from the first, the way a hand drifts. */
.r-spike-note-line + .r-spike-note-line { margin-left: 0.6em; }

/* The leader (ERRATA 19:17): the hero arrow's ballpoint — --r-violet at the hero arrow's 3 hero
   units with its open 15-unit head — drawn with a hand's wobble from the note to the live
   project('spikeTop'). The hero unit is the hole cell / 16 (Hero's --u). */
.r-spike { --c-hu: calc(var(--r-hole-cell) / 16); }
.r-spike-hu { position: absolute; left: 0; top: 0; width: calc(1600 * var(--c-hu)); height: 0; visibility: hidden; }
.r-spike-leader {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  z-index: 4;
}
.r-spike-leader-path,
.r-spike-leader-halo {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.r-spike-leader-path {
  stroke: var(--r-violet);
  stroke-width: calc(3 * var(--c-hu));
}
/* A paper knock-out under the ink, so the violet line still reads where it crosses the
   violet slips at its tip. */
.r-spike-leader-halo {
  stroke: var(--r-paper-hi);
  stroke-opacity: 0.8;
  stroke-width: calc(7 * var(--c-hu));
}
.r-spike[data-anchor-off] .r-spike-leader,
.r-spike[data-anchor-off] .r-spike-margin { opacity: 0; pointer-events: none; }

/* Mobile artboard (§9.1): a still sheet in normal flow. On the WebGL path's phone ladder the proof
   card's copy prints in the spike's MobileBand (ERRATA 2026-12-04 14:55): the 40-cell textL panel
   does not exist beside a phone's hole, and the desktop sheet laid out there sat under the
   manifesto with its body cut at the screen edge. */
@media (max-width: 1239.98px) { .r-spike { --c-u: var(--r-um); } .r-spike:not(.r-spike-flow) { display: none; } }
.r-spike-flow { position: relative; inset: auto; pointer-events: auto; padding: calc(24 * var(--c-u)) 0; }
.r-spike-flow .r-spike-sheet-wrap { margin: 0 auto; width: min(100% - 32 * var(--c-u), var(--c-w)); }
.r-spike-flow .r-spike-sheet { padding: calc(40 * var(--c-u)) calc(24 * var(--c-u)) calc(48 * var(--c-u)); }
/* PaperButton's geometry is on --r-k (= --r-u, 0.2 px at 390): follow the card's own unit. */
.r-spike-flow .r-spike-cta { --r-k: max(var(--c-u), 40px / 48); }
.r-spike-margin-flow { margin: calc(20 * var(--c-u)) calc(16 * var(--c-u)) 0 auto; width: max-content; max-width: 80%; }
`;
