'use client';
/**
 * src/intro/ManifestoTape.tsx — the manifesto, printed and torn. Owner `domC`. DESIGN §4.12.
 *
 * A 560u `--r-paper-hi` tape that PRINTS downward out of a fixed `--r-violet-deep` slot bar at
 * the top of the hole's centre-right column, HANGS while the signature draws on, and is TORN
 * at the bar and DROPPED. It never flies: the only upward motion anywhere in this file is
 * none — the tear is a 5° rotation about the slot line and the drop is y +120 % at 9°.
 *
 * ONE PAUSED TIMELINE ON `7b`, positions in `7b`'s p, converted from §4.12's desktop V through
 * the ladder's own `7b` row (so the mobile ladder lands the same beats at the same p):
 *   print  V 15.60 → 16.00   18 row-aligned feed steps, each an `ink`-eased advance
 *   hang   V 16.00 → 16.35   the 3-stroke `signature` glyph draws on, `pen`
 *   tear   V 16.35 → 16.60   rot 0 → 5° about the slot line over the first 0.12, then
 *                            y +120 % at 9° on `toss`
 *
 * THE STEPS. 21 rows print in 18 steps: each single `-` rule prints on the same step as the
 * row above it (a rule is drawn, not typed) and each `=` double rule takes a step of its own.
 * Every step advances the tape by exactly its rows, so no row is ever shown half-printed.
 *
 * COPY. `lines` is §4.12's block verbatim, one string per row. A row of `=` renders as the
 * double dot rule and a row of `-` as the single (§4.12 "Type"): drawn square dots, side
 * 0.16em of `--r-fs-rule-dots`, pitch 0.36em, `--r-ink-3`. They are `aria-hidden`; every other
 * row is real text. The `x ____` row carries the signature.
 */
import { gsap } from 'gsap';
import { useMemo, type CSSProperties } from 'react';
import { Glyph } from '@/design/glyphs/Glyph';
import { HOLE_CELLS } from '@/stage/camera/keys';
import { prefersReducedMotion } from '@/stage/quality';
import { createLadder } from '@/stage/timeline/ladder';
import { easeOf } from './eases';
import { useIntroTrack } from './useDirector';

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

const DESKTOP = createLadder('desktop');
const CH = DESKTOP.chapters.find((c) => c.id === '7b');
const p7b = (V: number) => (CH ? (V - CH.v0) / (CH.v1 - CH.v0) : 0);

export const MANIFESTO_BEATS = {
  print0: p7b(15.6),
  print1: p7b(16.0),
  hang1: p7b(16.35),
  tear1: p7b(16.6),
} as const;

export function ManifestoTape({ lines }: ManifestoTapeProps) {
  const rows = useMemo(() => lines.map(classify), [lines]);
  const steps = useMemo(() => manifestoSteps(lines), [lines]);
  const ref = useIntroTrack<HTMLDivElement>('7b', (root) => buildTimeline(root, steps, rows.length), { deps: [steps.join(',')] });

  const c = HOLE_CELLS.textL;
  const style = {
    '--m-hole-top': `calc(${c.top ?? 7} * var(--r-hole-cell))`,
    '--m-hole-l': `calc(${c.left} * var(--r-hole-cell))`,
    '--m-hole-w': `calc(100vw - ${c.left + c.right} * var(--r-hole-cell))`,
    '--m-rows': rows.length,
  } as CSSProperties;

  return (
    <div className="r-mf" ref={ref} style={style}>
      <style href="rcpt-domc-manifesto" precedence="rcpt-intro">{CSS}</style>
      <div className="r-mf-col">
        <div className="r-mf-drop">
          <div className="r-mf-tape">
            <div className="r-mf-print" role="group" aria-label={rows.find((r) => r.kind === 'text')?.text}>
              {rows.map((r, i) => {
                if (r.kind === 'rule') {
                  return <div key={i} className={`r-mf-row r-mf-rule${r.double ? ' r-mf-rule-2' : ''}`} aria-hidden="true"><i /><i /></div>;
                }
                if (r.kind === 'sig') {
                  return (
                    <p key={i} className="r-mf-row r-mf-sig">
                      <span className="r-mf-sig-line">{r.text}</span>
                      <span className="r-mf-sig-mark" aria-hidden="true"><Glyph name="signature" size="100%" /></span>
                    </p>
                  );
                }
                return <p key={i} className={`r-mf-row${r.lead ? ' r-mf-lead' : ''}`}>{r.text}</p>;
              })}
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

function buildTimeline(root: HTMLDivElement, steps: number[], rowCount: number): gsap.core.Timeline {
  const B = MANIFESTO_BEATS;
  const tape = root.querySelector<HTMLElement>('.r-mf-tape');
  const drop = root.querySelector<HTMLElement>('.r-mf-drop');
  const sig = Array.from(root.querySelectorAll<SVGPathElement>('.r-mf-sig-mark path'));
  const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
  tl.set({}, {}, 1);
  if (!tape || !drop) return tl;

  if (prefersReducedMotion()) {
    // §4.12: full height from the start, the signature drawn, the tear a 0.15 s-equivalent fade.
    gsap.set(tape, { '--m-shown': rowCount });
    gsap.set(sig, { strokeDasharray: 1, strokeDashoffset: 0 });
    gsap.set(drop, { opacity: 0 });
    tl.fromTo(drop, { opacity: 0 }, { opacity: 1, duration: 0.005, ease: 'none' }, B.print0)
      .to(drop, { opacity: 0, duration: 0.02, ease: 'none' }, B.hang1);
    return tl;
  }

  const ink = easeOf('ink');
  const pen = easeOf('pen');
  const toss = easeOf('toss');

  gsap.set(tape, { '--m-shown': 0 });
  gsap.set(drop, { rotation: 0, yPercent: 0, transformOrigin: '50% 0%' });
  gsap.set(tape, { '--torn': 0 });
  gsap.set(sig, { strokeDasharray: 1, strokeDashoffset: 1 });

  // ---- PRINT: 18 row-aligned steps, each an `ink`-eased advance -----------------------------
  const dp = (B.print1 - B.print0) / Math.max(steps.length, 1);
  let shown = 0;
  steps.forEach((n, k) => {
    const from = shown;
    shown += n;
    tl.fromTo(tape, { '--m-shown': from }, { '--m-shown': shown, duration: dp * 0.8, ease: ink }, B.print0 + k * dp);
  });

  // ---- HANG: the signature draws on, stroke by stroke -------------------------------------
  const hang = B.hang1 - B.print1;
  const per = (0.7 * hang) / Math.max(sig.length, 1);
  // pathLength=1: the draw is "1px" → "0px", which GSAP's default px rounding would snap.
  sig.forEach((path, i) => {
    tl.fromTo(path, { strokeDashoffset: 1 }, { strokeDashoffset: 0, autoRound: false, duration: per, ease: pen }, B.print1 + 0.12 * hang + i * per);
  });

  // ---- TEAR at the bar, then DROP ------------------------------------------------------------
  const tear = B.tear1 - B.hang1;
  tl.set(tape, { '--torn': 1 }, B.hang1)
    .fromTo(drop, { rotation: 0 }, { rotation: 5, duration: 0.12 * tear, ease: 'none' }, B.hang1)
    .fromTo(drop, { yPercent: 0 }, { yPercent: 120, duration: 0.88 * tear, ease: toss }, B.hang1 + 0.12 * tear)
    .fromTo(drop, { rotation: 5 }, { rotation: 9, duration: 0.88 * tear, ease: toss }, B.hang1 + 0.12 * tear);

  return tl;
}

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

const CSS = String.raw`
.r-mf {
  --m-u: var(--r-u);
  --m-row: calc(var(--r-fs-receipt) * 1.71);   /* the 24u baseline (14 x 1.71 = 23.94u) */
  position: fixed;
  inset: 0;
  z-index: var(--r-z-card, 3);
  pointer-events: none;
  color: var(--r-ink);
}
.r-mf-col {
  position: absolute;
  top: var(--m-hole-top);
  /* Centre-right of the hole: centred on 75 % of its width, 560u wide. */
  left: calc(var(--m-hole-l) + 0.75 * var(--m-hole-w) - 280 * var(--m-u));
  width: calc(560 * var(--m-u));
  height: calc(100% - var(--m-hole-top));
}
.r-mf-slot {
  position: absolute;
  z-index: 2;
  left: calc(-16 * var(--m-u));
  width: calc(100% + 32 * var(--m-u));
  top: calc(-10 * var(--m-u));
  height: calc(16 * var(--m-u));
  fill: var(--r-violet-deep);
  overflow: visible;
  filter: drop-shadow(0 calc(2 * var(--m-u)) 0 rgb(34 29 43 / .16));
}
/* The drop wrapper rotates about the slot line (its top edge) and carries the tape down. */
.r-mf-drop {
  position: relative;
  z-index: 1;
  transform-origin: 50% 0%;
  will-change: transform;
  /* --r-sh-2 as a filter: the tape's own mask (the torn edge) would clip a box-shadow. */
  filter: drop-shadow(4px 4px 0 rgb(34 29 43 / .10));
}
.r-mf-tape {
  --m-shown: 21;
  --m-pad-t: calc(28 * var(--m-u));
  --m-pad-b: calc(36 * var(--m-u));
  position: relative;
  /* The paper grows downward with the print: its own height is the reveal (§4.12). */
  height: calc(var(--m-pad-t) + var(--m-shown) * var(--m-row) + var(--m-pad-b) * min(1, var(--m-shown)));
  overflow: hidden;
  background: var(--r-paper-hi);
  border-radius: 0 0 calc(2 * var(--m-u)) calc(2 * var(--m-u));
  /* The tear. Until it, the top edge is whole and hidden under the slot's lip. At the tear
     --torn goes to 1 and the top 6u takes the lip's own outline: one V notch per tooth, the
     tiles laid from the slot's left edge (-16u) at its pitch (592u / 6), so the paper that
     leaves is the exact complement of the teeth that tore it. */
  --torn: 0;
  --tt: calc(var(--torn) * 6 * var(--m-u));
  --tooth: calc(592 / 6 * var(--m-u));
  -webkit-mask:
    linear-gradient(#000 0 0) 0 var(--tt) / 100% calc(100% - var(--tt)) no-repeat,
    var(--m-notch) calc(-16 * var(--m-u)) 0 / var(--tooth) var(--tt) repeat-x;
  mask:
    linear-gradient(#000 0 0) 0 var(--tt) / 100% calc(100% - var(--tt)) no-repeat,
    var(--m-notch) calc(-16 * var(--m-u)) 0 / var(--tooth) var(--tt) repeat-x;
  --m-notch: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 6' preserveAspectRatio='none'%3E%3Cpath d='M0 0L50 6L100 0V6H0Z'/%3E%3C/svg%3E");
}
.r-mf-print {
  padding: var(--m-pad-t) calc(40 * var(--m-u)) var(--m-pad-b);
  font-family: var(--r-ff-mono), ui-monospace, monospace;
  font-variation-settings: "wdth" 100;
  font-size: var(--r-fs-receipt);
  line-height: 1.71;
  letter-spacing: 0.02em;
  text-align: center;
  white-space: pre;
}
.r-mf-row { margin: 0; height: var(--m-row); }
/* Leader rows: flush left inside a centred block, so the "by" column aligns. */
.r-mf-lead { text-align: left; width: 35ch; margin-inline: auto; }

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

.r-mf-sig { position: relative; text-align: left; width: 35ch; margin-inline: auto; }
/* The signature is seated ON the underline: the glyph's wave troughs (y 17 of its 24 grid)
   land on the "_" rule, and its tallest loop (y 6.9) stays inside this row and the empty
   leading under the all-caps row above. A signature is wide and fast, so the square glyph
   is drawn 1.9x wide from its left edge (a transform, so pathLength=1 and the dash draw are
   untouched); it starts where the rule starts, after "x ". */
.r-mf-sig-mark {
  --sig-s: 4.5em;
  --sig-sx: 1.9;
  position: absolute;
  left: calc(2.15ch - 3 / 24 * var(--sig-s) * var(--sig-sx));
  bottom: calc(0.4em - 7 / 24 * var(--sig-s));
  width: var(--sig-s);
  height: var(--sig-s);
  transform: scaleX(var(--sig-sx));
  transform-origin: 0 100%;
  color: var(--r-violet);
  pointer-events: none;
}
.r-mf-sig-mark svg { width: 100%; height: 100%; overflow: visible; }
/* At 4.5em the 24-grid stroke would be a marker, not a pen: ~2 px on the paper, which the
   1.9x stretch swells on the upstrokes the way nib pressure does. */
.r-mf-sig-mark path { stroke-width: 0.9; }

@media (max-width: 1239.98px) {
  .r-mf { --m-u: var(--r-um); }
  .r-mf-col { left: calc(50% - 170 * var(--m-u)); width: calc(340 * var(--m-u)); }
  .r-mf-print { padding-inline: calc(16 * var(--m-u)); font-size: 11px; }
}
`;
