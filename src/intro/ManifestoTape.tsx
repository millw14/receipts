'use client';
/**
 * src/intro/ManifestoTape.tsx — the manifesto, printed and torn. Owner `domC`. DESIGN §4.12.
 *
 * A `--r-paper-hi` tape that PRINTS downward out of a fixed `--r-violet-deep` slot bar at the
 * top of the hole's RIGHT part, HANGS while the signature draws on, and is TORN at the bar and
 * DROPPED. It never flies: the only upward motion anywhere in this file is none — the tear is
 * a 5° rotation about the tape's top-RIGHT corner, which sits ON the slot line (so every other
 * point of the paper swings down, never up), and the drop is y +120 % at 9°. The paper is also
 * clipped to the hole: nothing of it can paint above the slot line, below the hole's bottom
 * edge or past its right edge, and it fades out over the drop's last 30 %.
 *
 * WHERE IT HANGS (ERRATA 2026-12-03 19:18). The spike is the hero of 7b, so while the proof
 * card is on screen — the whole of the manifesto's life — the tape never overlaps the card or
 * the slip band, hole fx .41 → .59 (`SLIP_BAND_FX`, the band K7 is graded to: ERRATA 18:10,
 * measured .4114 → .5887). Its column is the hole's right part, from the band's right edge
 * to the hole's right edge, 8u in from each: 560u wide (§4.12) where that part is wide enough,
 * and the part's own width where it is not (≈ 0.26 of the viewport ≤ 1920, so 374 px at 1440
 * and 332 px at 1280). The tear turns about the top-RIGHT corner, counter-clockwise, at §4.12's
 * 5° and 9°: every point of the paper moves right and down, away from the spike, never left
 * into the band. The clip's left edge is the band's edge, so nothing can paint into it.
 *
 * FITTING A NARROWER COLUMN. The rows are set in Martian at §5's narrow receipt width, wdth
 * 87.5 (§5: receipt lines take wdth 87.5–100), at the receipt role's size and its 12 px floor.
 * The longest row, "If you were right, you'll have the receipt." (43 characters), measures
 * 335 px at 12 px — wider than the column at 1280 and 1366 — so a text row that does not fit
 * WRAPS onto a second line, the way a narrower roll prints a long line, instead of shrinking
 * below the floor or running into the slips. The print counts LINES, not rows: a wrapped row
 * feeds two lines on its step. Leader rows and the signing row never wrap.
 *
 * ONE PAUSED TIMELINE ON `7b`, positions in `7b`'s p, converted from §4.12's desktop V through
 * the ladder's own `7b` row (so the mobile ladder lands the same beats at the same p):
 *   print  V 15.60 → 16.00   18 row-aligned feed steps, each an `ink`-eased advance
 *   hang   V 16.00 → 16.35   the 3-stroke `signature` glyph draws on, `pen`
 *   tear   V 16.35 → 16.60   rot 0 → 5° about the slot line over the first 0.12, then
 *                            y +120 % at 9° on `toss`, autoAlpha → 0 over the last 30 %
 *
 * CHAPTER GATE. The slot bar and the paper are `visibility: hidden` until the timeline opens
 * them at 7b's p 0, and the bar closes with the spike's (V 16.96 → 17.0), so nothing of the
 * printer paints outside 7b: the Director parks a left chapter at p 0 or p 1, both hidden.
 *
 * THE STEPS. 21 rows print in 18 steps: each single `-` rule prints on the same step as the
 * row above it (a rule is drawn, not typed) and each `=` double rule takes a step of its own.
 * Every step advances the tape by exactly its rows' LINES (a wrapped row is two), and a row's
 * INK lands only once the paper under it has fed (`--m-ink`, in lines, set when the step's
 * `ink` advance is ~90 % through), so no row is ever shown cut through its x-height while the
 * paper is still moving.
 *
 * COPY. `lines` is §4.12's block verbatim, one string per row. A row of `=` renders as the
 * double dot rule and a row of `-` as the single (§4.12 "Type"): drawn square dots, side
 * 0.16em of `--r-fs-rule-dots`, pitch 0.36em, `--r-ink-3`. They are `aria-hidden`; every other
 * row is real text. The `x ____` row carries the signature: the underscores stay in the text
 * (transparent) and are drawn as a 1u ink hairline rule, and the signature sits on that rule
 * at ~85 % of its length.
 */
import { gsap } from 'gsap';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { GLYPH_PATHS } from '@/design/glyphs/paths';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { prefersReducedMotion } from '@/stage/quality';
import { createLadder } from '@/stage/timeline/ladder';
import { easeOf } from './eases';
import { useIntroTrack } from './useDirector';
import { SHORT_LANDSCAPE_MQ } from './gate';

export interface ManifestoTapeProps {
  /** DESIGN §4.12's 21 rows, verbatim. */
  lines: readonly string[];
}

type Row =
  | { kind: 'text'; text: string; lead: boolean }
  | { kind: 'rule'; double: boolean; text: string }
  | { kind: 'sig'; text: string };

function classify(line: string): Row {
  if (/^=+$/.test(line)) return { kind: 'rule', double: true, text: line };
  if (/^-+$/.test(line)) return { kind: 'rule', double: false, text: line };
  if (/^x _+$/.test(line)) return { kind: 'sig', text: line };
  // A leader row ("SIGNED .... by the caller") is set flush left inside the centred block so
  // its "by" column lines up, as it does on a real till receipt.
  return { kind: 'text', text: line, lead: /\.{4,}/.test(line) };
}

/**
 * A leader row split at its dot run: the head ("SIGNED ..............") and the tail (" by the
 * caller"). The head is the part a narrower roll prints shorter: where the column cannot hold the
 * whole 36-glyph block clear of the tear's swing, the head loses trailing DOTS (whole glyphs, the
 * block's width is rounded down to 1ch) and the tail keeps its column, so "by" still lines up.
 * Pure; the row's text is unchanged (head + tail is the verbatim line).
 */
export function splitLeader(line: string): { head: string; tail: string } {
  const m = /^(.*?\.{4,})(\s.*)$/.exec(line);
  return m ? { head: m[1], tail: m[2] } : { head: line, tail: '' };
}

/**
 * A text row that has to wrap breaks at its clause: the clause after its last comma is set
 * `nowrap` (`.r-mf-clause`), so a balanced wrap breaks after the comma, never inside the clause
 * ("If you weren't, so / will everyone else." sets as "If you weren't, / so will everyone else.",
 * and "RECEIPTS, OR IT / DIDN'T HAPPEN." as "RECEIPTS, / OR IT DIDN'T HAPPEN."). Where the row's
 * measure is narrower than the clause itself, fitSwing marks the row `data-loose` and the clause
 * wraps like any text, so binding it can never push a glyph out of the column. Pure: `head + ', '
 * + clause` is the verbatim row; a row with no comma returns a null clause.
 */
export function splitClause(text: string): { head: string; clause: string | null } {
  const at = text.lastIndexOf(', ');
  return at > 0 ? { head: text.slice(0, at + 1), clause: text.slice(at + 2) } : { head: text, clause: null };
}

/** Bind or loosen a row's clause: loose only where the clause is wider than the row's measure. */
function fitClause(r: HTMLElement): boolean {
  const clause = r.querySelector<HTMLElement>('.r-mf-clause');
  const had = r.hasAttribute('data-loose');
  if (!clause) return false;
  if (had) r.removeAttribute('data-loose');
  const rs = getComputedStyle(r);
  const measure = r.clientWidth - parseFloat(rs.paddingLeft) - parseFloat(rs.paddingRight);
  const loose = clause.getBoundingClientRect().width > measure + 0.5;
  if (loose) r.setAttribute('data-loose', '');
  return loose !== had;
}

/** Rows → steps: a single rule joins the step of the row above it; everything else is a step. */
export function manifestoSteps(lines: readonly string[]): number[] {
  const rowsPerStep: number[] = [];
  lines.forEach((l, i) => {
    const single = /^-+$/.test(l);
    if (single && i > 0 && rowsPerStep.length) rowsPerStep[rowsPerStep.length - 1] += 1;
    else rowsPerStep.push(1);
  });
  return rowsPerStep;
}

/**
 * The slip band at K7 in HOLE fractions (§3.1's K7 row, ERRATA 2026-12-03 18:10: the band
 * covers fx .41 → .59 at the graded span, measured .4114 → .5887). ERRATA 19:18: while the
 * proof card is on screen the manifesto stays right of it.
 */
export const SLIP_BAND_FX = [0.41, 0.59] as const;

/** The space between the tape and the band's edge, and between the tape and the hole's right edge. */
export const MANIFESTO_GAP_U = 8;

/** Lines per row, measured from layout: a row that wrapped is 2 (or more) lines of the 24u baseline. */
function measureLines(root: HTMLElement): number[] {
  const print = root.querySelector<HTMLElement>('.r-mf-print');
  if (!print) return [];
  const lh = parseFloat(getComputedStyle(print).lineHeight);
  return Array.from(print.querySelectorAll<HTMLElement>('.r-mf-row')).map((r) => (
    Number.isFinite(lh) && lh > 0 ? Math.max(1, Math.round(r.offsetHeight / lh)) : 1
  ));
}

/** §4.12's tear, mirrored (see buildTimeline): 5° over the first 0.12, then 9° and y +120 % on `toss`. */
export const TEAR = { deg: [5, 9], knee: 0.12, dropShare: 1.2 } as const;
/** Clear air kept between a swinging glyph's right edge and the hole's right edge, px. */
export const SWING_MARGIN_PX = 2;

/**
 * How far right a point of the paper `bottom` px below the slot line travels during the tear
 * while its line (centre `centre` px below the line) is still inside the hole. The tear turns
 * the paper about its top-RIGHT corner, so the point moves `bottom · sin θ` right; the drop
 * carries it down by `dropShare · tapeH · toss`, and once its line is past the hole's bottom
 * edge the clip has taken it, so it no longer counts. The `−c (1 − cos θ)` term (a point c left
 * of the corner moves back left a little) is left out: the answer is an upper bound. Pure.
 */
export function swingReach(
  bottom: number, centre: number, slotY: number, holeB: number, tapeH: number,
  toss: (t: number) => number, steps = 240,
): number {
  let reach = 0;
  for (let i = 0; i <= steps; i += 1) {
    const tau = i / steps;
    const s = tau < TEAR.knee ? 0 : toss((tau - TEAR.knee) / (1 - TEAR.knee));
    const deg = tau < TEAR.knee ? (TEAR.deg[0] * tau) / TEAR.knee : TEAR.deg[0] + (TEAR.deg[1] - TEAR.deg[0]) * s;
    const th = (deg * Math.PI) / 180;
    if (slotY + TEAR.dropShare * tapeH * s + centre * Math.cos(th) >= holeB) continue;
    reach = Math.max(reach, bottom * Math.sin(th));
  }
  return reach;
}

/** `inset(t r b l)` (1–4 px values, as getComputedStyle prints a clip-path) → its four insets. */
function parseInset(v: string): { t: number; r: number; b: number; l: number } | null {
  const m = /^inset\(([^)]*)\)/.exec(v.trim());
  if (!m) return null;
  const n = m[1].split(/\s+/).map((x) => parseFloat(x));
  if (n.some((x) => !Number.isFinite(x))) return null;
  const [t, r = t, b = t, l = r] = n;
  return { t, r, b, l };
}

/**
 * THE SWING, ROW BY ROW (ERRATA 2026-12-04 19:45, 7b on desktop: no glyph past the hole's right
 * edge). A row's distance from the slot line sets how far the tear carries it right before the
 * drop takes it out of the hole: at 1240 × 800 the sign-off row, 486 px down, travels 50.7 px and
 * the 'candles' row, 302 px down, 37.5 px (measured), and one fixed 2.5em allowance cannot hold
 * both at every width. So each text row is set in from both sides by what its own depth needs
 * (`--m-swing-row`; it is centred, so the inset only decides whether it wraps), and the leader
 * block's right edge by what its deepest row needs (`--m-swing-lead`), never less than 2.5em.
 * Read from layout and the clip's own edges on mount, resize and font load; returns whether
 * anything changed, so the caller can settle a wrap that moved the rows under it. Desktop full
 * motion only: the phone has no hole edge to swing past, and the reduced tape does not turn.
 */
function fitSwing(root: HTMLElement): boolean {
  const print = root.querySelector<HTMLElement>('.r-mf-print');
  const clip = root.querySelector<HTMLElement>('.r-mf-clip');
  if (!print || !clip) return false;
  const rows = Array.from(print.querySelectorAll<HTMLElement>('.r-mf-row'));
  let changed = false;
  const write = (el: HTMLElement, name: string, v: string) => {
    if (el.style.getPropertyValue(name) === v) return;
    if (v) el.style.setProperty(name, v); else el.style.removeProperty(name);
    changed = true;
  };
  const ins = parseInset(getComputedStyle(clip).clipPath);
  if (window.matchMedia('(max-width: 1239.98px)').matches || prefersReducedMotion() || !ins) {
    rows.forEach((r) => { write(r, '--m-swing-row', ''); if (fitClause(r)) changed = true; });
    write(print, '--m-swing-lead', '');
    return changed;
  }
  const box = clip.getBoundingClientRect();
  const holeR = box.right - ins.r;
  const holeB = box.bottom - ins.b;
  const ps = getComputedStyle(print);
  const lh = parseFloat(ps.lineHeight);
  const padR = parseFloat(ps.paddingRight);
  const lines = measureLines(root).reduce((a, b) => a + b, 0);
  const tapeH = parseFloat(ps.paddingTop) + parseFloat(ps.paddingBottom) + lines * lh;
  const toss = gsap.parseEase(easeOf('toss'));
  if (!(lh > 0) || typeof toss !== 'function') return changed;
  // The pivot is the column's top-right corner; the hole's edge is `holeR - box.right` beyond it.
  const room = holeR - box.right - SWING_MARGIN_PX + padR;
  let lead = 0;
  for (const r of rows) {
    const bottom = r.offsetTop + r.offsetHeight;
    const need = swingReach(bottom, bottom - lh / 2, box.top, holeB, tapeH, toss) - room;
    if (r.classList.contains('r-mf-text')) {
      write(r, '--m-swing-row', need > 0 ? `${need.toFixed(1)}px` : '');
      if (fitClause(r)) changed = true;
    }
    // The signing row sits in the same block but its 18 glyphs end half a block short of the
    // leaders' edge (164 px clear at 1240 × 800), so the leaders alone set the block's inset.
    else if (r.classList.contains('r-mf-lead')) lead = Math.max(lead, need);
  }
  write(print, '--m-swing-lead', lead > 0 ? `${lead.toFixed(1)}px` : '');
  return changed;
}

const DESKTOP = createLadder('desktop');
const CH = DESKTOP.chapters.find((c) => c.id === '7b');
const p7b = (V: number) => (CH ? (V - CH.v0) / (CH.v1 - CH.v0) : 0);

export const MANIFESTO_BEATS = {
  print0: p7b(15.6),
  print1: p7b(16.0),
  hang1: p7b(16.35),
  tear1: p7b(16.6),
  /** The bar leaves with the spike's own (§4.11 out, its last 40 %: V 16.96 → 17.0). */
  slotOut0: p7b(16.96),
  slotOut1: p7b(17.0),
} as const;

/**
 * The share of 7b the tape is on screen for — print0 → tear1 (0.125 → 0.75) with a margin either
 * side. Below 1240 px the tape and the spike's copy cannot share a phone's height, so the copy
 * yields over this span: the MobileBand on the WebGL path, the 7b panel on the stills path
 * (ERRATA 2026-12-04 14:55).
 */
export const MANIFESTO_SCREEN_P: readonly [number, number] = [
  +(MANIFESTO_BEATS.print0 - 0.025).toFixed(4),
  +(MANIFESTO_BEATS.tear1 + 0.02).toFixed(4),
];

/**
 * The reduced-motion tape's own span (§4.12 reduced: full height from print0, gone by a 0.02-p fade
 * from hang1). The stills path's 7b panel yields over exactly this span below 1240 px, so no frame
 * shows the spike's still with neither the panel nor the tape (ERRATA 2026-12-04 19:45; yielding
 * over MANIFESTO_SCREEN_P left two empty stretches, 390 × 844 y 3360–3380 and 3660–3760).
 */
export const MANIFESTO_REDUCED_P: readonly [number, number] = [MANIFESTO_BEATS.print0, MANIFESTO_BEATS.hang1 + 0.02];

/**
 * The house signature (§6.1), stretched SIG_K× along x about its first point and SIG_KY×
 * along y about its baseline, by rewriting its coordinates rather than by a transform: the
 * stroke stays round and even, and `pathLength=1` still draws it. A signature is wide and
 * low; the square glyph is neither.
 */
const SIG_K = 2.7;
const SIG_KY = 1.2;
/** The glyph's baseline: the troughs of its first stroke. */
const SIG_Y0 = 17;
const sx = (x: number) => 3 + (x - 3) * SIG_K;
const sy = (y: number) => SIG_Y0 + (y - SIG_Y0) * SIG_KY;
const SIG_VB = { x: 2.2, y: sy(5.6), w: sx(21) - 2.2 + 0.8, h: sy(19.4) - sy(5.6) } as const;
/** Where the baseline sits in the mark's box, top to bottom. */
const SIG_BASE = (SIG_Y0 - SIG_VB.y) / SIG_VB.h;
const SIG_D = GLYPH_PATHS.signature.replace(
  /(-?\d*\.?\d+)[ ,]+(-?\d*\.?\d+)/g,
  (_m, x: string, y: string) => `${sx(Number(x)).toFixed(2)} ${sy(Number(y)).toFixed(2)}`,
);

const SIG_STYLE = { '--sig-base': SIG_BASE.toFixed(4), '--sig-ar': (SIG_VB.h / SIG_VB.w).toFixed(4) } as CSSProperties;

function SigRow({ text }: { text: string }) {
  const m = /^(x )(_+)$/.exec(text);
  const blank = m ? m[2] : '';
  return (
    <p className="r-mf-row r-mf-sig">
      {m ? m[1] : text}
      {blank ? (
        <span className="r-mf-sig-blank" style={{ '--n': blank.length } as CSSProperties}>
          <span className="r-mf-sig-us">{blank}</span>
          <span className="r-mf-sig-mark" aria-hidden="true" style={SIG_STYLE}>
            <svg viewBox={`${SIG_VB.x} ${SIG_VB.y.toFixed(2)} ${SIG_VB.w.toFixed(2)} ${SIG_VB.h.toFixed(2)}`}>
              <path d={SIG_D} pathLength={1} />
            </svg>
          </span>
        </span>
      ) : null}
    </p>
  );
}

export function ManifestoTape({ lines }: ManifestoTapeProps) {
  const rows = useMemo(() => lines.map(classify), [lines]);
  const steps = useMemo(() => manifestoSteps(lines), [lines]);
  // The lines each row takes at the column's current width. The timeline is rebuilt when they
  // change (a resize across a wrap, or the font arriving), never per frame.
  const [lineKey, setLineKey] = useState(() => rows.map(() => 1).join(','));
  const ref = useIntroTrack<HTMLDivElement>('7b', (root) => buildTimeline(root, steps), { deps: [steps.join(','), lineKey] });

  useEffect(() => {
    const root = ref.current;
    const print = root?.querySelector<HTMLElement>('.r-mf-print');
    if (!root || !print || typeof ResizeObserver !== 'function') return undefined;
    const read = () => {
      // Each pass settles at least one more row (a row's inset depends only on the rows above it).
      for (let pass = 0; pass < 4 && fitSwing(root); pass += 1) { /* re-read the new layout */ }
      setLineKey(measureLines(root).join(','));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(print);
    window.addEventListener('resize', read);
    return () => { ro.disconnect(); window.removeEventListener('resize', read); };
  }, [ref, rows.length]);

  const totalLines = lineKey.split(',').reduce((a, b) => a + Number(b), 0);
  // The leader block is as wide as its longest row (36 characters for SCORED), so every row's
  // right edge is inside the box and the block centres on its real width. 35ch cut it by one.
  const leadCh = rows.reduce((n, r) => ((r.kind === 'text' && r.lead) || r.kind === 'sig' ? Math.max(n, r.text.length) : n), 0);
  // The tail column ("by the candles" and its space): every tail starts at the same column.
  const tailCh = rows.reduce((n, r) => (r.kind === 'text' && r.lead ? Math.max(n, splitLeader(r.text).tail.length) : n), 0);
  const c = HOLE_CELLS.textL;
  const style = {
    '--m-hole-top': `calc(${c.top ?? 7} * var(--r-hole-cell))`,
    '--m-hole-l': `calc(${c.left} * var(--r-hole-cell))`,
    '--m-hole-w': `calc(100vw - ${c.left + c.right} * var(--r-hole-cell))`,
    '--m-hole-b': `calc(${c.bottom ?? 0} * var(--r-hole-cell))`,
    '--m-band-r': SLIP_BAND_FX[1],
    '--m-gap-u': MANIFESTO_GAP_U,
    '--m-lines': totalLines,
    '--m-lead-ch': leadCh || 35,
    '--m-tail-ch': tailCh || 15,
  } as CSSProperties;

  return (
    <div className="r-mf" ref={ref} style={style}>
      <style href="rcpt-domc-manifesto" precedence="rcpt-intro">{CSS}</style>
      <div className="r-mf-col">
        <div className="r-mf-clip">
        <div className="r-mf-drop">
          <div className="r-mf-tape">
            <div className="r-mf-print" role="group" aria-label={rows.find((r) => r.kind === 'text')?.text}>
              {rows.map((r, i) => {
                if (r.kind === 'rule') {
                  return <div key={i} className={`r-mf-row r-mf-rule${r.double ? ' r-mf-rule-2' : ''}`} aria-hidden="true"><i /><i /></div>;
                }
                if (r.kind === 'sig') return <SigRow key={i} text={r.text} />;
                if (r.lead) {
                  const { head, tail } = splitLeader(r.text);
                  return (
                    <p key={i} className="r-mf-row r-mf-lead">
                      <span className="r-mf-lh">{head}</span>
                      <span className="r-mf-lt">{tail}</span>
                    </p>
                  );
                }
                const { head, clause } = splitClause(r.text);
                return (
                  <p key={i} className="r-mf-row r-mf-text">
                    {head}
                    {clause !== null ? <>{' '}<span className="r-mf-clause">{clause}</span></> : null}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
        </div>
        <SlotBar />
      </div>
    </div>
  );
}

function SlotBar() {
  const teeth = 6;
  const w = 600;
  const pts: string[] = ['0,0', `${w},0`, `${w},10`];
  for (let i = teeth - 1; i >= 0; i -= 1) {
    const x0 = (i * w) / teeth;
    const x1 = ((i + 1) * w) / teeth;
    pts.push(`${((x0 + x1) / 2).toFixed(2)},16`, `${x0.toFixed(2)},10`);
  }
  return (
    <svg className="r-mf-slot" viewBox={`0 0 ${w} 16`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={pts.join(' ')} />
      <rect x="0" y="8.4" width={w} height="1.6" fill="rgb(0 0 0 / .28)" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The timeline
// ---------------------------------------------------------------------------

function buildTimeline(root: HTMLDivElement, steps: number[]): gsap.core.Timeline {
  const B = MANIFESTO_BEATS;
  const tape = root.querySelector<HTMLElement>('.r-mf-tape');
  const drop = root.querySelector<HTMLElement>('.r-mf-drop');
  const slot = root.querySelector<SVGSVGElement>('.r-mf-slot');
  const sig = Array.from(root.querySelectorAll<SVGPathElement>('.r-mf-sig-mark path'));
  const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
  tl.set({}, {}, 1);
  if (!tape || !drop || !slot) return tl;

  // Steps in LINES: each step feeds the lines of its rows (a wrapped row is two).
  const rowLines = measureLines(root);
  let r = 0;
  const stepLines = steps.map((n) => {
    let sum = 0;
    for (let k = 0; k < n; k += 1) { sum += rowLines[r] ?? 1; r += 1; }
    return sum;
  });
  const lineCount = stepLines.reduce((a, b) => a + b, 0);

  /** The chapter gate: a hair of p, so a park at p 0 or p 1 is fully closed. */
  const GATE = 0.012;
  /** Every line inked, and the signature's overhang below the last row with them. */
  const ALL_INK = lineCount + 2;
  const tear = B.tear1 - B.hang1;
  const fade0 = B.tear1 - 0.3 * tear;

  if (prefersReducedMotion()) {
    // §4.12: full height from the start, the signature drawn, the tear a 0.15 s-equivalent fade.
    // The tape comes in as a CUT at print0, the same p the stills path's 7b panel yields at below
    // 1240 px (MANIFESTO_REDUCED_P): with a 0.005-p fade-in, 2 px of a 360 × 640 scroll showed the
    // still with neither the panel nor the tape (ERRATA 2026-12-04 19:45).
    gsap.set(tape, { '--m-shown': lineCount, '--m-ink': ALL_INK });
    gsap.set(sig, { strokeDasharray: 1, strokeDashoffset: 0 });
    gsap.set([slot, drop], { autoAlpha: 0 });
    tl.fromTo(slot, { autoAlpha: 0 }, { autoAlpha: 1, duration: GATE, ease: 'none' }, 0)
      .fromTo(drop, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0, ease: 'none' }, MANIFESTO_REDUCED_P[0])
      .to(drop, { autoAlpha: 0, duration: MANIFESTO_REDUCED_P[1] - B.hang1, ease: 'none' }, B.hang1)
      .to(slot, { autoAlpha: 0, duration: B.slotOut1 - B.slotOut0, ease: 'none' }, B.slotOut0);
    return tl;
  }

  const ink = easeOf('ink');
  const pen = easeOf('pen');
  const toss = easeOf('toss');

  // The pre-state is the closed printer: what a never-entered or parked-at-0 chapter shows.
  gsap.set([slot, drop], { autoAlpha: 0 });
  gsap.set(tape, { '--m-shown': 0, '--m-ink': 0, '--torn': 0 });
  gsap.set(drop, { rotation: 0, yPercent: 0, transformOrigin: '100% 0%' });
  gsap.set(sig, { strokeDasharray: 1, strokeDashoffset: 1 });

  // ---- GATE: the bar and the (still empty) paper open at 7b's start -------------------------
  tl.fromTo([slot, drop], { autoAlpha: 0 }, { autoAlpha: 1, duration: GATE, ease: 'none' }, 0);

  // ---- PRINT: 18 row-aligned steps, each an `ink`-eased advance -----------------------------
  // The paper feeds smoothly; the ink of the step's rows lands at half the advance, where the
  // `ink` curve has fed ~90 % of it, so a row is never shown cut through its x-height.
  const dp = (B.print1 - B.print0) / Math.max(stepLines.length, 1);
  let shown = 0;
  stepLines.forEach((n, k) => {
    const from = shown;
    shown += n;
    const at = B.print0 + k * dp;
    tl.fromTo(tape, { '--m-shown': from }, { '--m-shown': shown, duration: dp * 0.8, ease: ink }, at)
      .set(tape, { '--m-ink': k === stepLines.length - 1 ? ALL_INK : shown }, at + dp * 0.4);
  });

  // ---- HANG: the signature draws on, stroke by stroke -------------------------------------
  const hang = B.hang1 - B.print1;
  const per = (0.7 * hang) / Math.max(sig.length, 1);
  // pathLength=1: the draw is "1px" → "0px", which GSAP's default px rounding would snap.
  sig.forEach((path, i) => {
    tl.fromTo(path, { strokeDashoffset: 1 }, { strokeDashoffset: 0, autoRound: false, duration: per, ease: pen }, B.print1 + 0.12 * hang + i * per);
  });

  // ---- TEAR at the bar, then DROP, then GONE ------------------------------------------------
  // The pivot is the tape's top-RIGHT corner, ON the slot line: a counter-clockwise turn about
  // it moves every other point of the paper down and to the right — never up into the slot,
  // and never left into the slip band (ERRATA 19:18). §4.12's 5° and 9°, mirrored.
  // (TEAR holds these numbers once: fitSwing models the same path to keep every glyph in the hole.)
  const [d0, d1] = TEAR.deg;
  const knee = TEAR.knee * tear;
  tl.set(tape, { '--torn': 1 }, B.hang1)
    .fromTo(drop, { rotation: 0 }, { rotation: -d0, duration: knee, ease: 'none' }, B.hang1)
    .fromTo(drop, { yPercent: 0 }, { yPercent: TEAR.dropShare * 100, duration: tear - knee, ease: toss }, B.hang1 + knee)
    .fromTo(drop, { rotation: -d0 }, { rotation: -d1, duration: tear - knee, ease: toss }, B.hang1 + knee)
    .fromTo(drop, { autoAlpha: 1 }, { autoAlpha: 0, duration: B.tear1 - fade0, ease: 'none' }, fade0)
    // ---- the empty printer leaves with the spike's -----------------------------------------
    .fromTo(slot, { autoAlpha: 1 }, { autoAlpha: 0, duration: B.slotOut1 - B.slotOut0, ease: 'none' }, B.slotOut0);

  return tl;
}

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

/**
 * Sideways (SHORT_LANDSCAPE_MQ), the rows before this index print on the tape's left stub and the
 * rest on its right: §4.12's block breaks before its first leader row, SIGNED.
 */
export const MANIFESTO_SPLIT = 9;

const CSS = String.raw`
.r-mf {
  --m-u: var(--r-u);
  --m-row: calc(var(--r-fs-receipt) * 1.71);   /* the 24u baseline (14 x 1.71 = 23.94u) */
  /* ERRATA 19:18: the hole's right part, from the slip band's right edge (hole fx .59) to the
     hole's right edge, 8u in from each; the tape is 560u (§4.12) or that part's width. */
  --m-gap: calc(var(--m-gap-u, 8) * var(--m-u));
  --m-zone-l: calc(var(--m-hole-l) + var(--m-band-r, .59) * var(--m-hole-w) + var(--m-gap));
  --m-zone-r: calc(var(--m-hole-l) + var(--m-hole-w) - var(--m-gap));
  --m-w: min(calc(560 * var(--m-u)), calc(var(--m-zone-r) - var(--m-zone-l)));
  /* How far the clip reaches past the column on each side: to the band's edge on the left
     and to the hole's edge on the right (negative insets). */
  --m-reach: calc((var(--m-w) - (var(--m-zone-r) - var(--m-zone-l))) / 2 - var(--m-gap));
  position: fixed;
  inset: 0;
  z-index: var(--r-z-card, 3);
  pointer-events: none;
  color: var(--r-ink);
}
/* The column hangs under the right HUD tape, as the mobile one does: the tape rides the hole at
   ht + 14u (floored under the nav card) and is max(32u, 24 px) tall (intro.css .r-hud), and at the
   hole's top the slot bar and the RECEIPTS row ran under it (1440 × 900: 10.5 px, 8 glyphs). The
   bar's top (the column's top less its 10u lip) sits 16u under the tape's bottom edge: at 8u the
   tape's teeth all but touched the bar (6 px at 1440) and read as a near-collision, not a gap
   (ERRATA 2026-12-04 19:45, 7b on desktop). */
.r-mf-col {
  --m-hud-b: calc(max(calc(var(--m-hole-top) + 14 * var(--m-u)), calc(38 * var(--m-u) + 64px)) + max(calc(32 * var(--m-u)), 24px));
  --m-top: max(var(--m-hole-top), calc(var(--m-hud-b) + 26 * var(--m-u)));
  position: absolute;
  top: var(--m-top);
  left: calc((var(--m-zone-l) + var(--m-zone-r) - var(--m-w)) / 2);
  width: var(--m-w);
  height: calc(100% - var(--m-top));
}
.r-mf-slot {
  position: absolute;
  z-index: 2;
  /* The bar overhangs the tape by the zone's gap less 2u, so it stays 2u clear of the slip
     band (ERRATA 19:18); at the authored 16u it reached 8u into the band. */
  --m-over: calc(var(--m-gap) - 2 * var(--m-u));
  left: calc(-1 * var(--m-over));
  width: calc(100% + 2 * var(--m-over));
  top: calc(-10 * var(--m-u));
  height: calc(16 * var(--m-u));
  fill: var(--r-violet-deep);
  overflow: visible;
  filter: drop-shadow(0 calc(2 * var(--m-u)) 0 rgb(34 29 43 / .16));
}
/* Closed until the timeline's chapter gate opens them (autoAlpha), so nothing of the printer
   paints before hydration or outside 7b. */
.r-mf-slot, .r-mf-drop { visibility: hidden; }
/* The paper lives in the hole's right part: clipped at the slot line above, the hole's bottom
   and right edges, and the slip band's edge on the left, so a torn tape can neither rise into
   the slot, nor fall onto the page, nor cross the spike. */
.r-mf-clip {
  position: absolute;
  inset: 0;
  z-index: 1;
  clip-path: inset(0 var(--m-reach) var(--m-hole-b) var(--m-reach));
}
/* The drop wrapper turns about the tape's top-right corner (on the slot line) and carries the
   tape down. */
.r-mf-drop {
  position: relative;
  transform-origin: 100% 0%;
  will-change: transform;
  /* --r-sh-2 as a filter: the tape's own mask (the torn edge) would clip a box-shadow. */
  filter: drop-shadow(4px 4px 0 rgb(34 29 43 / .10));
}
.r-mf-tape {
  --m-shown: var(--m-lines, 21);
  --m-ink: 99;
  --m-pad-t: calc(28 * var(--m-u));
  --m-pad-b: calc(36 * var(--m-u));
  --m-zz: calc(8 * var(--m-u));
  position: relative;
  /* The paper grows downward with the print: its own height is the reveal (§4.12). At 0 rows
     there is no paper at all, not a 28u lip of it. */
  height: calc((var(--m-pad-t) + var(--m-pad-b)) * min(1, var(--m-shown)) + var(--m-shown) * var(--m-row));
  overflow: hidden;
  background: var(--r-paper-hi);
  /* The tear. Until it, the top edge is whole and hidden under the slot's lip. At the tear
     --torn goes to 1 and the top 6u takes the lip's own outline: one V notch per tooth, the
     tiles laid from the slot's left edge (-16u) at its pitch (the slot's width, tape + 32u, / 6),
     so the paper that leaves is the exact complement of the teeth that tore it. */
  --torn: 0;
  --tt: calc(var(--torn) * 6 * var(--m-u));
  --tooth: calc((100% + 32 * var(--m-u)) / 6);
  /* The LEADING (bottom) edge is the last tear on the roll: 8u teeth at 16u, like the spike
     sheet's. */
  -webkit-mask:
    linear-gradient(#000 0 0) 0 var(--tt) / 100% calc(100% - var(--tt) - var(--m-zz)) no-repeat,
    var(--m-notch) calc(-16 * var(--m-u)) 0 / var(--tooth) var(--tt) repeat-x,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) 0 100% / calc(16 * var(--m-u)) var(--m-zz) repeat-x;
  mask:
    linear-gradient(#000 0 0) 0 var(--tt) / 100% calc(100% - var(--tt) - var(--m-zz)) no-repeat,
    var(--m-notch) calc(-16 * var(--m-u)) 0 / var(--tooth) var(--tt) repeat-x,
    conic-gradient(from -45deg at 50% 100%, #000 90deg, #0000 0) 0 100% / calc(16 * var(--m-u)) var(--m-zz) repeat-x;
  --m-notch: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 6' preserveAspectRatio='none'%3E%3Cpath d='M0 0L50 6L100 0V6H0Z'/%3E%3C/svg%3E");
}
.r-mf-print {
  padding: var(--m-pad-t) calc(12 * var(--m-u)) var(--m-pad-b);
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  /* §5: receipt lines take Martian at wdth 87.5-100; the narrow till face fits the column. */
  font-variation-settings: "wdth" 87.5;
  font-size: var(--r-fs-receipt);
  line-height: 1.71;
  letter-spacing: 0;
  text-align: center;
  /* A text row wider than the column wraps (balanced), as a narrower roll prints it. */
  white-space: pre-wrap;
  text-wrap: balance;
  /* Ink only on whole rows: the paper may be mid-feed, the print never is. */
  clip-path: inset(0 -50% calc(100% - var(--m-pad-t) - var(--m-ink) * var(--m-row)) -50%);
}
.r-mf-row { margin: 0; min-height: var(--m-row); }
/* The tear's swing (ERRATA 2026-12-04 19:45). The tear turns the paper about its top-RIGHT
   corner, so a row d below the slot line moves d · sin θ to the right — at 5° a row 400 px down
   moves 35 px — and the column's right edge is only 8u from the hole's. A text row is therefore
   set at least 2.5em in from each side of the print area: a row that would swing past the hole's
   right edge wraps (balanced) instead, so the hole never cuts a word. Leader and signing rows
   never wrap: their block keeps the same inset clear on its right, centred where the column
   allows and nudged left where it does not (1280-1400 px wide).
   2.5em is the floor. A deeper row swings further before the drop takes it out of the hole, so
   fitSwing (above) raises the inset row by row to what that row's depth needs: --m-swing-row on
   a text row, --m-swing-lead for the leader block (its deepest row). At 1240 x 800 the sign-off
   row, 486 px down, swung 6.7 px past the hole at 2.5em and now wraps; 1440 and 1920 set as before.
   Below about 1300 px the 36ch leader block is wider than the print less its inset (1240 x 800:
   280.8 in 265.9 px, and 'candles' lost its s at the hole's edge), so the block is as wide as the
   print allows, rounded DOWN to whole glyphs: the leader heads print fewer dots, as a narrower
   roll does, and the tails keep their column (see splitLeader). */
.r-mf-print { --m-swing: 2.5em; }
.r-mf-text { padding-inline: max(var(--m-swing), var(--m-swing-row, 0px)); }
/* A row wraps at its clause (splitClause); a measure narrower than the clause loosens it. */
.r-mf-clause { white-space: nowrap; }
.r-mf-text[data-loose] .r-mf-clause { white-space: inherit; }
/* Leader rows: flush left inside a centred block, so the "by" column aligns. Never wrapped. */
.r-mf-lead, .r-mf-sig {
  --m-sw: max(var(--m-swing), var(--m-swing-lead, 0px));
  --m-lead-w: calc(var(--m-lead-ch, 35) * 1ch);
  text-align: left;
  width: var(--m-lead-w);
  margin-left: max(0px, min((100% - var(--m-lead-w)) / 2, 100% - var(--m-lead-w) - var(--m-sw)));
  margin-right: auto;
  white-space: pre;
}
@supports (width: round(down, 100%, 1ch)) {
  .r-mf-lead, .r-mf-sig { --m-lead-w: min(calc(var(--m-lead-ch, 35) * 1ch), round(down, 100% - var(--m-sw), 1ch)); }
}
/* The head gives up its trailing dots (clipped on a glyph boundary); the tail is one fixed column. */
.r-mf-lead { display: flex; }
.r-mf-lh { flex: 1 1 0; min-width: 0; overflow: hidden; }
.r-mf-lt { flex: none; width: calc(var(--m-tail-ch, 15) * 1ch); }

/* §4.12 rules: drawn square dots, side 0.16em of --r-fs-rule-dots, pitch 0.36em, --r-ink-3. */
.r-mf-rule {
  --dot: calc(0.16 * var(--r-fs-rule-dots));
  --pitch: calc(0.36 * var(--r-fs-rule-dots));
  position: relative;
  width: calc(32 * var(--pitch) - (var(--pitch) - var(--dot)));
  margin-inline: auto;
}
.r-mf-rule i {
  position: absolute;
  left: 0;
  right: 0;
  height: var(--dot);
  top: calc(50% - var(--dot) / 2);
  background: repeating-linear-gradient(to right, var(--r-ink-3) 0 var(--dot), transparent var(--dot) var(--pitch));
}
.r-mf-rule i + i { display: none; }
.r-mf-rule-2 i { top: calc(50% - var(--dot) - 0.11 * var(--r-fs-rule-dots)); }
.r-mf-rule-2 i + i { display: block; top: calc(50% + 0.11 * var(--r-fs-rule-dots)); }

.r-mf-sig { position: relative; }
/* The signing line: the underscores stay in the text, transparent, and the line is drawn as a
   1u ink hairline. The blank is a zero-height inline-block, so its top edge IS the baseline;
   the rule hangs 0.12em under it, where an underscore would print. */
.r-mf-sig-blank {
  position: relative;
  display: inline-block;
  vertical-align: baseline;
  width: calc(var(--n) * (1ch + 0.02em) - 0.02em);
  height: 0;
}
.r-mf-sig-us { position: absolute; left: 0; bottom: 0; color: transparent; }
.r-mf-sig-blank::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 0.12em;
  height: max(calc(1 * var(--m-u)), 1px);
  background: var(--r-ink);
}
/* The signature: ~85 % of the rule, its baseline (the troughs of the first stroke) ON the
   rule, in ballpoint violet with a pen's weight. */
.r-mf-sig-mark {
  --sig-w: calc(0.85 * (var(--n) * (1ch + 0.02em) - 0.02em));
  position: absolute;
  left: 5%;
  width: var(--sig-w);
  height: calc(var(--sig-w) * var(--sig-ar));
  top: calc(0.12em - var(--sig-base) * var(--sig-w) * var(--sig-ar));
  color: var(--r-violet);
  pointer-events: none;
}
.r-mf-sig-mark svg { display: block; width: 100%; height: 100%; overflow: visible; }
.r-mf-sig-mark path {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@media (max-width: 1239.98px) {
  .r-mf { --m-u: var(--r-um); }
  /* The slot bar hangs 8 px under the HUD tape (win-t + 10 px, 28 px tall), so the tape, the HUD
     and the spike's band never share a pixel (ERRATA 2026-12-04 14:55; the band yields while the
     tape is out). The bar's 10u lip sits above the column's top. */
  /* The column is 340u_m, but never narrower than the 36-glyph leader block at the receipt
     role's 12 px floor needs (312 px with its pads): u_m is bounded by the HEIGHT too, so at
     360 × 640 340u_m is 258 px and the leaders ran 46 px off the screen's right edge. */
  .r-mf-col {
    --m-top: calc(var(--r-win-t, 64px) + 46px + 10 * var(--m-u));
    --m-cw: min(calc(100vw - 24px), max(calc(340 * var(--m-u)), 312px));
    top: var(--m-top);
    height: calc(100% - var(--m-top));
    left: calc(50% - var(--m-cw) / 2);
    width: var(--m-cw);
  }
  /* The receipt role at its mobile size and 12 px floor (was a raw 11 px); long rows wrap. */
  .r-mf-print { padding-inline: calc(16 * var(--m-u)); }
  /* No hole edge to swing past on the mobile artboard: text rows take the whole print width and
     the leader block stays centred. */
  .r-mf-print { --m-swing: 0px; }
  .r-mf-lead, .r-mf-sig { margin-inline: auto; }
  /* No hole on the mobile artboard: the paper is clipped at the slot line only. */
  .r-mf-clip { clip-path: inset(0 -100vw -100vh -100vw); }
  .r-mf-slot { --m-over: calc(16 * var(--m-u)); }
}
/* A short phone (360 × 640, 375 × 667): the tape's 23 printed lines at 1.71 reach the screen's
   foot (638 of 640 px, measured), so the roll is set at a till's tighter 1.5 leading there. */
@media (max-width: 1239.98px) and (max-height: 760px) {
  .r-mf { --m-row: calc(var(--r-fs-receipt) * 1.5); }
  .r-mf-print { line-height: 1.5; }
}
/* A phone held sideways (ERRATA 2026-12-05 10:40; gate.ts SHORT_LANDSCAPE_MQ) is on the stills
   path, where the tape is a cut, whole from the start. One roll of 21 rows at the 12 px floor is
   ~410 px under a slot bar 115 px down: at 375 and 360 px tall its last six rows were under the
   screen's foot. Sideways it is a wide ticket in two columns, the header and its three lines on
   the left stub, the five signatures and the sign-off on the right, at a till's 1.4 leading:
   12 rows, the right stub's, are the tape's height. */
@media ${SHORT_LANDSCAPE_MQ} and (max-width: 1239.98px) {
  .r-mf { --m-row: calc(var(--r-fs-receipt) * 1.4); }
  .r-mf-col { --m-cw: min(calc(100vw - 48px), 720px); }
  .r-mf-tape { height: auto; }
  .r-mf-print {
    line-height: 1.4;
    display: grid;
    grid-template-columns: auto auto;
    grid-auto-flow: row dense;
    justify-content: center;
    column-gap: 40px;
    align-items: start;
  }
  .r-mf-row { grid-column: 1; }
  .r-mf-row:nth-child(n + ${MANIFESTO_SPLIT + 1}) { grid-column: 2; }
}
`;
