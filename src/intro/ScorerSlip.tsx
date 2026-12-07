'use client';
/**
 * src/intro/ScorerSlip.tsx — beat 4's scorer's slip and caption (DESIGN §4.8). Owner `domB`.
 *
 * 496u × 124u of `--r-paper-hi`, serrated top and bottom (8u period, 4u depth), `--r-sh-2`,
 * docked in the hole at y 960u, centred under candle 31 (`project('c31top').x` − half its
 * width), clamped to the hole by 24u (`useDock('c31top')`, §3.6 rule 3).
 *
 * The slip's geometry is set in `--r-cu` = max(u, 0.75 px): exactly u at ≥ 1440 (so the
 * 496u × 124u accept stands there), held at its 1440 size below. Its type is floored (the
 * receipt line at 12 px, the stamp at 24 px) and stops shrinking at 1440, so a slip that kept
 * shrinking in u put `TARGET HIT` on line 2's figures at 1280 (ERRATA 19:00).
 *
 *   hold p 0.79 (T 31.52)  the slip prints: a stepped clip feeds it down, the three
 *                          lines type on (Martian `--r-fs-receipt`, values via DotoNum)
 *   hold p 0.86 (T 31.81)  `TARGET HIT` prints (stencil `--r-fs-stamp-sm`, `--r-stamp-long`,
 *                          −6°; a raster row at a time, no slam: ERRATA 2026-12-06 21:36,
 *                          printMark.ts), seated at right 22u, top 40u — or, where that seat would
 *                          touch a glyph, at the nearest one that clears them all
 *                          (`seatStamp`, ERRATA 19:00)
 *   next chapter (5c)      it tears off with the beat card over the cut's close
 *
 * `T = 28.2 + 4.2 p` on this hold, so p 0.79 sits after candle 31's snap at T 31.3 and inside
 * the ladder's `result prints T 31.5–32.1` window. The caption (fx/introCopy
 * `scorerExampleCaption`: `EXAMPLE · {date} · PHOENIX 1-MIN CANDLES · ENTRY {mark}`, the chart
 * being the example's real one-minute candles, ERRATA 2026-12-06 01:55) sits under the hole's
 * bottom-right, printed with the slip, on a patch of plain `--r-paper` so the page's dot grid does
 * not run through its glyphs.
 */
import { useMemo, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { DotoNum } from '@/design/DotoNum';
import { StampMark } from '@/design/StampMark';
import type { ChapterId } from '@/stage/types';
import { SCORER, fill } from './copy';
import { feedEase } from './eases';
import { printMarkIn } from './printMark';
import { HoleLayer, clamp, nextChapter, outRangeOf, seatStamp, useCard, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

/** BUILD-PLAN's `ScorerSlipProps`, plus the filled caption (§4.8 prints it with the slip). */
export interface ScorerSlipProps {
  t31: string;
  h31: string;
  tp: string;
  printP: number;
  stampP: number;
  caption?: string;
}

const CSS = `
.r-ss-dock{position:absolute;left:0;top:0;--r-cu:max(var(--r-u),.75px);width:calc(496 * var(--r-cu));will-change:translate}
.r-ss{position:relative;transform-origin:0 0;visibility:hidden}
.r-ss-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-ss-sheet{position:relative;box-sizing:border-box;width:100%;height:calc(124 * var(--r-cu));
  background:var(--r-paper-hi);padding:0 calc(20 * var(--r-cu));
  display:flex;flex-direction:column;justify-content:center;
  --r-tooth:calc(8 * var(--r-cu));
  -webkit-mask:conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x,
    linear-gradient(#000,#000) center/100% calc(100% - var(--r-tooth) + 2px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x;
  mask:conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x,
    linear-gradient(#000,#000) center/100% calc(100% - var(--r-tooth) + 2px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x}
/* letter-spacing 0 (was .02em): line 3 then ends clear of the stamp §4.8 seats at right 22u. */
.r-ss-line{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-receipt);line-height:1.71;
  letter-spacing:0;color:var(--r-ink);white-space:nowrap;font-variant-numeric:tabular-nums}
.r-ss-line .r-num,.r-ss-line .r-num-mono{font-size:inherit;font-family:inherit;line-height:inherit}
/* Line 3 is the result in the long ink, numerals included: DotoNum's tone follows the line. */
.r-ss-line[data-k="2"]{color:var(--r-stamp-long);--r-num-tone:currentColor}
.r-ss-line[data-k="2"] .r-num{color:inherit}
/* §4.8's seat; seatStamp() keeps it wherever it clears every glyph and moves it otherwise. */
.r-ss-stamp.r-stamp{position:absolute;right:calc(22 * var(--r-cu));top:calc(40 * var(--r-cu));rotate:-6deg;opacity:0;pointer-events:none}
.r-ss-cap{position:fixed;left:0;top:0;z-index:6;font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);
  letter-spacing:.06em;color:var(--r-ink-3);white-space:nowrap;visibility:hidden;will-change:translate}
/* The strip under the hole is the page's dot grid, and a dot through a glyph of an 11 px label
   reads as a misprint. The caption is set on a patch of plain paper, like the hero's strap; the
   negative margin keeps the caption's own box (what useDock measures) the size of its type, so
   the line stays where §4.8 puts it. */
.r-ss-cap > span{display:inline-block;padding:.2em .6em;margin:-.2em -.6em;background:var(--r-paper)}
`;

/** Numbers through DotoNum (Martian below 18 px, §7.13); words stay text. */
function Nums({ s }: { s: string }) {
  const out: ReactNode[] = [];
  const re = /([+−-]?\d[\d,]*(?:\.\d+)?)(%?)/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const before = s[m.index - 1];
    const after = s[m.index + m[0].length];
    if (before === ':' || after === ':') continue;
    if (m.index > last) out.push(s.slice(last, m.index));
    const raw = m[1].replace('−', '-');
    out.push(
      <DotoNum key={m.index} value={raw.replace(/^\+/, '')} size={12} burn={false}
        unit={m[2] === '%' ? '%' : ''} sign={/^[+-]/.test(raw) ? 'always' : 'auto'} />,
    );
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out}</>;
}

export function ScorerSlip({ t31, h31, tp, printP, stampP, caption }: ScorerSlipProps): ReactNode {
  const card = useCard();
  const hold: ChapterId = card?.hold ?? '4b';
  const out = nextChapter(hold);
  const layoutKey = useLayoutKey();
  const lines = useMemo(
    () => [fill(SCORER.lines[0], { t31, h31 }), fill(SCORER.lines[1], { tp }), SCORER.lines[2]],
    [t31, h31, tp],
  );
  const range = useMemo<[number, number]>(() => [0, 1], []);
  const outRange = useMemo(() => outRangeOf(out), [out]);

  const dockRef = useDock<HTMLDivElement>('c31top', ({ hole, a, w, h, u }) => {
    const m = 24 * u;
    const cx = a && a.visible ? a.x : hole.left + hole.width / 2;
    return {
      x: clamp(cx - w / 2, hole.left + m, hole.right - m - w),
      y: clamp(960 * u, hole.top + m, hole.bottom - m - h),
    };
  });
  // "Under the hole's bottom-right": on the paper below the hole, right-aligned to it, set
  // 1.5u higher than the strip's arithmetic middle so the caps, not the descender room, centre.
  const capRef = useDock<HTMLDivElement>(null, ({ hole, w, u }) => ({
    x: hole.right - w - 8 * u,
    y: hole.bottom + 4.5 * u,
  }));

  const ref = useChapterTrack<HTMLDivElement>(hold, range, (el) => {
    const rows = Array.from(el.querySelectorAll<HTMLElement>('.r-ss-line'));
    const stamp = el.querySelector<HTMLElement>('.r-ss-stamp');
    const cap = capRef.current;
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    gsap.set(el, { visibility: 'hidden', clipPath: 'inset(-10% -10% 100% -10%)' });
    // Seat TARGET HIT against the printed lines, measured with the tear wrapper's transform
    // set aside (a resize can rebuild this mid-tear) and restored as GSAP left it.
    const sheet = el.querySelector<HTMLElement>('.r-ss-sheet');
    if (stamp && sheet) {
      const wrap = el.parentElement;
      const prevT = wrap?.style.transform ?? '';
      if (wrap) wrap.style.transform = 'none';
      const cu = Math.max(window.innerWidth / 1920, 0.75);
      const W = sheet.offsetWidth;
      const H = sheet.offsetHeight;
      seatStamp({
        root: el,
        host: stamp,
        rot: -6,
        // inside the serrations (4u deep, top and bottom)
        paper: [{ l: 0, t: 4 * cu, r: W, b: H - 4 * cu }],
        avoid: [sheet],
        area: { l: W * 0.4, t: 0, r: W, b: H },
        prefer: { x: W - 22 * cu - stamp.offsetWidth / 2, y: 40 * cu + stamp.offsetHeight / 2 },
        want: 4,
      });
      if (wrap) wrap.style.transform = prevT;
    }
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, printP);
    tl.fromTo(el, { clipPath: 'inset(-10% -10% 100% -10%)' }, { clipPath: 'inset(-10% -10% -10% -10%)', duration: 0.03, ease: feedEase(6) }, printP);
    rows.forEach((r, i) => {
      const n = Math.max(6, (r.textContent ?? '').length);
      gsap.set(r, { clipPath: 'inset(-20% 100% -20% 0%)' });
      tl.fromTo(r, { clipPath: 'inset(-20% 100% -20% 0%)' }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.012, ease: `steps(${n})` }, printP + 0.012 + i * 0.013);
    });
    // Printed, not slammed (ERRATA 2026-12-06 21:36): the head lays TARGET HIT down a raster row
    // at a time over the slam's old window, at its seat and size (printMark.ts).
    if (stamp) printMarkIn(tl, stamp, stampP, 0.012);
    if (cap) {
      gsap.set(cap, { visibility: 'hidden' });
      tl.fromTo(cap, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, printP);
    }
    tl.set({}, {}, 1);
    return tl;
  }, `${layoutKey}:${lines.join('|')}`);

  const tearRef = useChapterTrack<HTMLDivElement>(out, outRange, (el) => {
    const cap = capRef.current;
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    tl.fromTo(el, { rotate: 0, yPercent: 0 }, { rotate: 4, yPercent: -118, duration: 1, ease: 'toss' }, 0);
    if (cap) tl.fromTo(cap, { opacity: 1 }, { opacity: 0, duration: 0.3, ease: 'none' }, 0);
    // Gone by the end of the close, so the reopened window never shows a stale slip.
    tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: 0.25, ease: 'none' }, 0.75);
    return tl;
  }, layoutKey);

  return (
    <>
    <HoleLayer>
      <style href="rcpt-domb-slip" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-ss-dock">
        <div ref={tearRef} style={{ transformOrigin: '0 0' }}>
          <div ref={ref} className="r-ss" role="group" aria-label={`${lines.join('. ')}. ${SCORER.stamp}.`}>
            <div className="r-ss-shadow" aria-hidden="true">
              <div className="r-ss-sheet">
                {lines.map((l, i) => (
                  <div key={i} className="r-ss-line" data-k={i}><Nums s={l} /></div>
                ))}
              </div>
            </div>
            <StampMark label={SCORER.stamp} tone="long" size="sm" className="r-ss-stamp" />
          </div>
        </div>
      </div>
    </HoleLayer>
    {caption ? <div ref={capRef} className="r-ss-cap"><span>{caption}</span></div> : null}
    </>
  );
}

export default ScorerSlip;
