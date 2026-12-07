'use client';
/**
 * src/intro/CopyTicket.tsx — beat 5's copy ticket (DESIGN §4.9). Owner `domB`.
 *
 * A's order-ticket anatomy on a 460u × 220u carbon sheet — `--r-ply-white` 90 % /
 * `--r-carbon` 10 % — with a perforated top edge (punched holes, r 0.6u at 6u pitch, on a 1u
 * dashed `--r-rule`) and a `--r-canary` under-ply peeking 6u at the bottom-right:
 *
 *   header   `COPY ORDER · TICKET 7Q2X`
 *   amounts  four stubs `10 · 25 · 50 · 100 USDC`, 100 pre-selected with a hand tick
 *   ruler    `1× · 2× · 3× · 5× · 10×`, evenly spaced, the thumb at 3×
 *   rows     `LONG SOL-PERP · TP {tp} · SL {sl}` / `BUILDER FEE · 5 BPS → REGISTERED CALLER`
 *   action   PaperButton primary `Copy on Phoenix`
 *
 * The presets and the 3× default are the app's real `PRESETS = [10, 25, 50, 100]` and its
 * default leverage, so the intro promises the product the app ships.
 *
 *   hold p 0.00 – 0.04   prints up into the hole
 *   hold p 0.05 – 0.45   values type on
 *   hold p 0.50 (T 35.4) the button sinks and `COPIED` prints (−7°; a raster row at a time, no
 *                        slam: ERRATA 2026-12-06 21:36, printMark.ts), on the Auditor's tap,
 *                        struck in the top-right corner clear of every glyph (`seatStamp`)
 *   hold p 0.90 – 1.00   the ticket tears: rot +5°, y +115 %, on toss
 *
 * Docked at hole fy .70 → .96, right of the Auditor (fx .45 → .85), through
 * `useDock('phone')`.
 *
 * Geometry is set in `--r-cu` = max(u, 0.75 px): exactly u at ≥ 1440, held at the 1440 size
 * below it, where the floored type (11 px labels, 12 px values, the 28 px button) stops
 * shrinking — a ticket that kept shrinking in u ran its type into the stamp and the button at
 * 1280 (ERRATA 19:00). The stubs are 46u (not 52u) with 6u gaps, so the amounts row ends
 * short of the header's end and the corner seat stays paper.
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { DotoNum } from '@/design/DotoNum';
import { PaperButton } from '@/design/PaperButton';
import { StampMark } from '@/design/StampMark';
import type { ChapterId } from '@/stage/types';
import { TICKET, fill } from './copy';
import { ExampleTag } from './ExampleTag';
import { feedEase } from './eases';
import { printMarkIn } from './printMark';
import { HoleLayer, clamp, seatStamp, useCard, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

/** BUILD-PLAN's `CopyTicketProps`, verbatim. */
export interface CopyTicketProps {
  presets: [10, 25, 50, 100];
  lev: 3;
  tp: string;
  sl: string;
  typeP: [number, number];
  copyP: number;
  tearP: number;
  /**
   * `EXAMPLE · {date}`: the order's TP / SL are the example call's, and the ticket carries
   * the same tag as the composer and the beat cards, date included (ERRATA 2026-12-04 04:30). On
   * one line the tag (157 px at 1440) beside the 182 px button overflows the 315 px action row by
   * 24 px, so here it is set as two short rows, the boxed word over its date, left of the button.
   */
  example?: string;
}

const LEV_TICKS = [1, 2, 3, 5, 10] as const;

const CSS = `
.r-ct-dock{position:absolute;left:0;top:0;--r-cu:max(var(--r-u),.75px);width:calc(460 * var(--r-cu));will-change:translate}
.r-ct{position:relative;transform-origin:0 0;visibility:hidden}
.r-ct-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-ct-under{position:absolute;left:calc(6 * var(--r-cu));top:calc(6 * var(--r-cu));right:calc(-6 * var(--r-cu));bottom:calc(-6 * var(--r-cu));
  background:var(--r-canary)}
.r-ct-sheet{position:relative;box-sizing:border-box;width:100%;min-height:calc(220 * var(--r-cu));
  background:color-mix(in srgb, var(--r-ply-white) 90%, var(--r-carbon) 10%);
  padding:calc(16 * var(--r-cu)) calc(20 * var(--r-cu)) calc(12 * var(--r-cu));
  display:flex;flex-direction:column;gap:calc(5 * var(--r-cu));
  -webkit-mask:radial-gradient(circle at 50% calc(5 * var(--r-cu)),#0000 calc(0.6 * var(--r-cu) + .4px),#000 calc(0.6 * var(--r-cu) + .9px)) top left/calc(6 * var(--r-cu)) 100% repeat-x;
  mask:radial-gradient(circle at 50% calc(5 * var(--r-cu)),#0000 calc(0.6 * var(--r-cu) + .4px),#000 calc(0.6 * var(--r-cu) + .9px)) top left/calc(6 * var(--r-cu)) 100% repeat-x}
.r-ct-sheet::before{content:"";position:absolute;left:0;right:0;top:calc(5 * var(--r-cu));height:0;
  border-top:max(var(--r-cu),1px) dashed var(--r-rule);opacity:.9}
.r-ct-lab{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.06em;
  color:var(--r-ink-3);white-space:nowrap;font-variant-numeric:tabular-nums;line-height:1.35}
.r-ct-head{display:flex;justify-content:space-between;margin-top:calc(2 * var(--r-cu))}
.r-ct-amts{display:flex;align-items:center;gap:calc(6 * var(--r-cu))}
.r-ct-stub{position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;
  min-width:calc(46 * var(--r-cu));height:calc(30 * var(--r-cu));min-height:22px;padding:0 calc(8 * var(--r-cu));
  border:max(var(--r-cu),1px) solid var(--r-rule);border-radius:calc(2 * var(--r-cu));background:var(--r-paper-hi);
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-receipt);color:var(--r-ink-2)}
.r-ct-stub .r-num,.r-ct-stub .r-num-mono{font-size:inherit;font-family:inherit;line-height:1}
.r-ct-stub[data-on]{border:max(calc(1.5 * var(--r-cu)),1.25px) solid var(--r-ink);color:var(--r-ink)}
.r-ct-unit{margin-left:calc(2 * var(--r-cu))}
/* hangs off the 100 stub's top-right corner, clear of the header line above it */
.r-ct-tick{position:absolute;left:74%;top:-30%;width:calc(24 * var(--r-cu));height:calc(21 * var(--r-cu));overflow:visible;pointer-events:none}
.r-ct-tick path{fill:none;stroke:var(--r-violet);stroke-width:max(calc(2.4 * var(--r-cu)),1.6px);stroke-linecap:round;stroke-linejoin:round}
/* §4.9's 30u, grown only where the 11 px label floor binds, so the tick labels (top 16u, 1.2
   leading) always clear the first row's dashed rule by ≥ 3u (dash + 2u) instead of sitting on
   it below 1920. At ≥ 1920 the max() is the 30u and the 460u × 220u frame is unchanged. */
.r-ct-ruler{position:relative;height:max(calc(30 * var(--r-cu)),calc(14 * var(--r-cu) + 1.2 * var(--r-fs-label)));margin:calc(2 * var(--r-cu)) calc(10 * var(--r-cu)) 0}
.r-ct-rail{position:absolute;left:0;right:0;top:calc(8 * var(--r-cu));height:max(var(--r-cu),1px);background:var(--r-ink-2)}
.r-ct-mk{position:absolute;top:calc(4 * var(--r-cu));width:0;height:calc(9 * var(--r-cu));border-left:max(var(--r-cu),1px) solid var(--r-ink-2)}
.r-ct-mk span{position:absolute;top:calc(12 * var(--r-cu));left:0;translate:-50% 0;font-family:var(--r-ff-mono),ui-monospace,monospace;
  font-size:var(--r-fs-label);line-height:1.2;color:var(--r-ink-3);white-space:nowrap}
.r-ct-mk[data-on] span{color:var(--r-ink)}
.r-ct-thumb{position:absolute;top:calc(8 * var(--r-cu));width:calc(14 * var(--r-cu));height:calc(14 * var(--r-cu));min-width:10px;min-height:10px;
  translate:-50% -50%;border-radius:50%;background:var(--r-ink);box-shadow:0 0 0 max(calc(2 * var(--r-cu)),1.5px) var(--r-paper-hi)}
.r-ct-rows{display:flex;flex-direction:column}
.r-ct-row{display:flex;justify-content:space-between;gap:1em;padding:calc(3 * var(--r-cu)) 0;border-top:max(var(--r-cu),1px) dashed var(--r-rule);
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.04em;color:var(--r-ink);white-space:nowrap}
.r-ct-row:last-child{border-bottom:max(var(--r-cu),1px) dashed var(--r-rule)}
.r-ct-row .r-num,.r-ct-row .r-num-mono{font-size:inherit;font-family:inherit;line-height:inherit}
.r-ct-act{display:flex;align-items:center;justify-content:flex-end;--r-k:max(calc(0.75 * var(--r-u)), calc(28px / 48))}
/* ERRATA 04:30: the ticket copies the EXAMPLE call, and says so in the paper left of the button —
   the boxed word over its date, two rows no taller than the button beside them. */
.r-ct-ex{margin-right:auto;flex-direction:column;align-items:flex-start;gap:2px;line-height:1.1}
/* COPIED is struck in the ticket's top-right corner, right of the header and the amounts —
   the one pocket that holds a −7° 40u stamp clear of every glyph and of the button at every
   artboard (ERRATA 19:00). The action row's left half, where it sat, leaves 48.5 px of paper
   and ply under the fee row's glyphs at 1440 (11 px label floor) while the stamp's rotated box
   is 56 px tall. seatStamp() writes left/top; these are its pre-measure defaults. */
.r-ct-stamp.r-stamp{position:absolute;right:calc(16 * var(--r-cu));top:calc(10 * var(--r-cu));rotate:-7deg;opacity:0;pointer-events:none}
.r-ct-stamp .stamp{-webkit-mask-image:var(--r-speckle-sm);mask-image:var(--r-speckle-sm)}
`;

function Nums({ s }: { s: string }) {
  const out: ReactNode[] = [];
  const re = /(\d[\d,]*(?:\.\d+)?)/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const after = s[m.index + m[0].length];
    if (after === '×') continue;
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(<DotoNum key={m.index} value={m[1]} size={12} burn={false} />);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out}</>;
}

/** The two halves of a `LABEL · rest` row, so the label sits left and the value right. */
function splitRow(r: string): [string, string] {
  const i = r.indexOf(' · ');
  return i < 0 ? [r, ''] : [r.slice(0, i), r.slice(i + 3)];
}

export function CopyTicket({ presets, lev, tp, sl, typeP, copyP, tearP, example }: CopyTicketProps): ReactNode {
  const card = useCard();
  const hold: ChapterId = card?.hold ?? '5b';
  const layoutKey = useLayoutKey();
  const range = useMemo<[number, number]>(() => [0, 1], []);
  const rows = useMemo(() => TICKET.rows.map((r) => splitRow(fill(r, { tp, sl }))), [tp, sl]);
  const sel = presets[presets.length - 1];
  const levIdx = LEV_TICKS.indexOf(lev);
  const pctOf = (i: number) => (i / (LEV_TICKS.length - 1)) * 100;

  const dockRef = useDock<HTMLDivElement>('phone', ({ hole, a, w, u }) => {
    const lo = hole.left + hole.width * 0.45;
    const hi = hole.left + hole.width * 0.85 - w;
    const want = a && a.visible ? a.x + 56 * u : lo;
    return { x: clamp(want, lo, Math.max(lo, hi)), y: hole.top + hole.height * 0.7 };
  });

  const ref = useChapterTrack<HTMLDivElement>(hold, range, (el) => {
    const typed = Array.from(el.querySelectorAll<HTMLElement>('[data-type]'));
    const tick = el.querySelector<SVGPathElement>('.r-ct-tick path');
    const thumb = el.querySelector<HTMLElement>('.r-ct-thumb');
    const btn = el.querySelector<HTMLElement>('.r-ct-act .btn');
    const stamp = el.querySelector<HTMLElement>('.r-ct-stamp');
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    gsap.set(el, { visibility: 'hidden', clipPath: 'inset(100% -12% -20% -12%)', rotate: 0, yPercent: 0, transformOrigin: '0% 0%' });
    const sheet = el.querySelector<HTMLElement>('.r-ct-sheet');
    const tickBox = el.querySelector<SVGSVGElement>('.r-ct-tick');
    if (stamp && sheet) {
      const cu = Math.max(window.innerWidth / 1920, 0.75);
      const W = sheet.offsetWidth;
      const H = sheet.offsetHeight;
      const sw = stamp.offsetWidth;
      const sh = stamp.offsetHeight;
      seatStamp({
        root: el,
        host: stamp,
        rot: -7,
        // the sheet below its perforation (holes at 5u) and the canary ply 6u down-right
        paper: [{ l: 0, t: 7 * cu, r: W, b: H }, { l: 6 * cu, t: 6 * cu, r: W + 6 * cu, b: H + 6 * cu }],
        avoid: [sheet],
        boxes: tickBox ? [tickBox] : [],
        area: { l: W * 0.45, t: 0, r: W, b: H * 0.6 },
        prefer: { x: W - 16 * cu - sw / 2, y: 10 * cu + sh / 2 },
        want: 4,
      });
    }
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, 0);
    tl.fromTo(el, { clipPath: 'inset(100% -12% -20% -12%)' }, { clipPath: 'inset(-12% -12% -20% -12%)', duration: 0.04, ease: feedEase(6) }, 0);
    // Values type on over typeP, in reading order, a stepped clip per run.
    const span = typeP[1] - typeP[0];
    const each = span / Math.max(1, typed.length);
    typed.forEach((t, i) => {
      const n = Math.max(2, (t.textContent ?? '').length);
      gsap.set(t, { clipPath: 'inset(-30% 100% -30% 0%)' });
      tl.fromTo(t, { clipPath: 'inset(-30% 100% -30% 0%)' }, { clipPath: 'inset(-30% -2% -30% 0%)', duration: each * 0.9, ease: `steps(${n})` }, typeP[0] + i * each);
    });
    if (tick) {
      gsap.set(tick, { strokeDashoffset: 1 });
      tl.fromTo(tick, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.03, ease: 'pen' }, typeP[0] + span * 0.3);
    }
    if (thumb) {
      gsap.set(thumb, { scale: 0 });
      tl.fromTo(thumb, { scale: 0 }, { scale: 1, duration: 0.02, ease: 'ink' }, typeP[0] + span * 0.55);
    }
    if (btn) tl.set(btn, { attr: { 'data-force': 'press' } }, copyP);
    // Printed, not slammed (ERRATA 2026-12-06 21:36): the head lays COPIED down a raster row at a
    // time over the slam's old window, at its seat and size (printMark.ts).
    if (stamp) printMarkIn(tl, stamp, copyP, 0.012);
    tl.fromTo(el, { rotate: 0, yPercent: 0 }, { rotate: 5, yPercent: 115, duration: 1 - tearP, ease: 'toss' }, tearP);
    tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: (1 - tearP) * 0.35, ease: 'none' }, 1 - (1 - tearP) * 0.35);
    tl.set({}, {}, 1);
    return tl;
  }, `${layoutKey}:${tp}:${sl}`);

  return (
    <HoleLayer>
      <style href="rcpt-domb-ticket" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-ct-dock">
        <div ref={ref} className="r-ct" role="group" aria-label={`${TICKET.header}. ${example ? `${example}. ` : ''}${TICKET.amounts}, ${sel} selected. Leverage ${lev}×.`}>
          <div className="r-ct-shadow" aria-hidden="true" inert>
            <div className="r-ct-under" />
            <div className="r-ct-sheet">
              <div className="r-ct-head r-ct-lab"><span>{TICKET.header}</span></div>
              <div className="r-ct-amts" data-amounts={presets.join(',')}>
                {presets.map((v) => (
                  <span key={v} className="r-ct-stub" data-v={v} data-on={v === sel ? '' : undefined}>
                    <span data-type=""><DotoNum value={v} size={12} burn={false} /></span>
                    {v === sel ? (
                      <svg className="r-ct-tick" viewBox="0 0 30 26" aria-hidden="true">
                        <path d="M3 15.5c2.6 1.4 5 4 6.6 7.2C13.4 14.3 19.6 6.4 27.4 2.2" pathLength={1} strokeDasharray="1 1" />
                      </svg>
                    ) : null}
                  </span>
                ))}
                <span className="r-ct-lab r-ct-unit">{TICKET.unit}</span>
              </div>
              <div className="r-ct-ruler" data-lev={lev}>
                <span className="r-ct-rail" />
                {LEV_TICKS.map((t, i) => (
                  <span key={t} className="r-ct-mk" data-t={t} data-on={t === lev ? '' : undefined} style={{ left: `${pctOf(i)}%` }}>
                    <span>{TICKET.ticks[i]}</span>
                  </span>
                ))}
                <span className="r-ct-thumb" style={{ left: `${pctOf(levIdx)}%` } as CSSProperties} />
              </div>
              <div className="r-ct-rows">
                {rows.map(([k, v], i) => (
                  <div key={i} className="r-ct-row">
                    <span data-type="">{k}</span>
                    <span data-type=""><Nums s={v} /></span>
                  </div>
                ))}
              </div>
              <div className="r-ct-act">
                {example ? <ExampleTag tag={example} className="r-ct-ex" /> : null}
                <PaperButton label={TICKET.button} variant="primary" />
              </div>
            </div>
          </div>
          <StampMark label={TICKET.stamp} tone="violet" className="r-ct-stamp" />
        </div>
      </div>
    </HoleLayer>
  );
}

export default CopyTicket;
