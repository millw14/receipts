'use client';
/**
 * src/intro/ScorerSlip.tsx — beat 4's scorer's slip and caption (DESIGN §4.8). Owner `domB`.
 *
 * 496u × 124u of `--r-paper-hi`, serrated top and bottom (8u period, 4u depth), `--r-sh-2`,
 * docked in the hole at y 960u with its left edge at `project('c31top').x − 248u` — centred
 * under candle 31 — clamped to the hole by 24u (`useDock('c31top')`, §3.6 rule 3).
 *
 *   hold p 0.79 (T 31.52)  the slip prints: a stepped clip feeds it down, the three
 *                          lines type on (Martian `--r-fs-receipt`, values via DotoNum)
 *   hold p 0.86 (T 31.81)  `TARGET HIT` slams (stencil `--r-fs-stamp-sm`, `--r-stamp-long`,
 *                          −6°), seated at right 22u, top 40u
 *   next chapter (5c)      it tears off with the beat card over the cut's close
 *
 * `T = 28.2 + 4.2 p` on this hold, so p 0.79 sits after candle 31's snap at T 31.3 and inside
 * the ladder's `result prints T 31.5–32.1` window. The caption `ILLUSTRATIVE CANDLES · LIVE
 * ENTRY {mark}` sits under the hole's bottom-right, printed with the slip.
 */
import { useMemo, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { DotoNum } from '@/design/DotoNum';
import { StampMark } from '@/design/StampMark';
import type { ChapterId } from '@/stage/types';
import { SCORER, fill } from './copy';
import { feedEase } from './eases';
import { HoleLayer, clamp, nextChapter, outRangeOf, useCard, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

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
.r-ss-dock{position:absolute;left:0;top:0;width:calc(496 * var(--r-u));will-change:translate}
.r-ss{position:relative;transform-origin:0 0;visibility:hidden}
.r-ss-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-ss-sheet{position:relative;box-sizing:border-box;width:100%;height:calc(124 * var(--r-u));
  background:var(--r-paper-hi);padding:0 calc(20 * var(--r-u));
  display:flex;flex-direction:column;justify-content:center;
  --r-tooth:calc(8 * var(--r-u));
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
.r-ss-stamp.r-stamp{position:absolute;right:calc(22 * var(--r-u));top:calc(40 * var(--r-u));rotate:-6deg;opacity:0;pointer-events:none}
.r-ss-cap{position:fixed;left:0;top:0;z-index:6;font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);
  letter-spacing:.06em;color:var(--r-ink-3);white-space:nowrap;visibility:hidden;will-change:translate}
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
      x: clamp(cx - 248 * u, hole.left + m, hole.right - m - w),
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
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, printP);
    tl.fromTo(el, { clipPath: 'inset(-10% -10% 100% -10%)' }, { clipPath: 'inset(-10% -10% -10% -10%)', duration: 0.03, ease: feedEase(6) }, printP);
    rows.forEach((r, i) => {
      const n = Math.max(6, (r.textContent ?? '').length);
      gsap.set(r, { clipPath: 'inset(-20% 100% -20% 0%)' });
      tl.fromTo(r, { clipPath: 'inset(-20% 100% -20% 0%)' }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.012, ease: `steps(${n})` }, printP + 0.012 + i * 0.013);
    });
    if (stamp) {
      gsap.set(stamp, { opacity: 0, scale: 1.4 });
      tl.fromTo(stamp, { opacity: 0, scale: 1.4 }, { opacity: 1, scale: 1, duration: 0.012, ease: 'slam' }, stampP);
    }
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
    {caption ? <div ref={capRef} className="r-ss-cap">{caption}</div> : null}
    </>
  );
}

/** The caption string for a mark, so the consumer and the harness fill it the same way. */
export const scorerCaption = (mark: string): string => fill(SCORER.caption, { mark });

export default ScorerSlip;
