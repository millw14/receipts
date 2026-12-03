'use client';
/**
 * src/intro/AerialCaption.tsx — the aerial's receipt caption (DESIGN §4.10). Owner `domB`.
 *
 * A small receipt card at the bottom-left of the hole: 420u wide, `--r-paper-hi`, 1u
 * `--r-hair`, `--r-sh-2`, serrated top and bottom.
 *
 *   line 1  Doto `--r-fs-caption`, `--r-ink`: `EVERY CALL STAYS ON THE LAND.` (or, when the
 *           older roads are cut, `EVERY CALL STAYS ON YOUR SCORECARD.`)
 *   line 2  Martian `--r-fs-label`: the four outcomes, each after a 10u swatch in its own
 *           stamp ink (long, short, void, violet)
 *   line 3  Martian `--r-fs-label`, `--r-ink-3`: the illustrative note
 *
 * Prints in at V 14.6–14.9 on `feed(6)` — chapter `6h` is V 14.4–15.0, so p 1/3 → 5/6 — and
 * tears out at V 15.0, the start of feed cut `7c` (rot +4°, y −118 %, toss), over the cut's
 * close. Docked through `useDock('printerSlot')`, falling back to the hole's bottom-left +
 * (48u, −196u). On the mobile artboard 1u becomes u_m and the card spans the hole less a
 * mobile cell each side, one cell below the hole's TOP — in the sky band under the nav pill,
 * so the road the aerial exists to show stays clear (ERRATA 19:04; it sat one cell above the
 * hole's bottom, over the road). No per-frame React state.
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { dotoWeight } from '@/design/DotoNum';
import { AERIAL } from './copy';
import { feedEase } from './eases';
import { HoleLayer, clamp, outRangeOf, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

export interface AerialCaptionProps {
  /** Cut order #5: the older roads are cut, so line 1 names the scorecard instead. */
  roadsCut?: boolean;
}

const PRINT: [number, number] = [(14.6 - 14.4) / 0.6, (14.9 - 14.4) / 0.6];

const TONE: Record<string, string> = {
  long: 'var(--r-stamp-long)',
  short: 'var(--r-stamp-short)',
  void: 'var(--r-stamp-void)',
  violet: 'var(--r-stamp-violet)',
};

const CSS = `
.r-ac-dock{--r-ac-u:var(--r-u);position:absolute;left:0;top:0;width:calc(420 * var(--r-ac-u));will-change:translate}
/* Mobile artboard (§9.1): 1u becomes u_m, and 420u_m is wider than the 358u_m hole, so the
   card spans the hole less one mobile cell each side. The type roles are already the mobile
   ones (tokens.css redeclares all nineteen below 1240). */
@media (max-width: 1239.98px){.r-ac-dock{--r-ac-u:var(--r-um);width:calc(100vw - 64 * var(--r-um))}}
.r-ac{position:relative;transform-origin:0 0;visibility:hidden}
.r-ac-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-ac-sheet{position:relative;box-sizing:border-box;width:100%;background:var(--r-paper-hi);
  padding:calc(22 * var(--r-ac-u)) calc(22 * var(--r-ac-u)) calc(20 * var(--r-ac-u));
  box-shadow:inset 0 0 0 max(var(--r-ac-u),1px) var(--r-hair);
  --r-tooth:calc(8 * var(--r-ac-u));
  -webkit-mask:conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x,
    linear-gradient(#000,#000) center/100% calc(100% - var(--r-tooth) + 2px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x;
  mask:conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x,
    linear-gradient(#000,#000) center/100% calc(100% - var(--r-tooth) + 2px) no-repeat,
    conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x}
.r-ac-l1{margin:0;font-family:var(--r-ff-doto),ui-monospace,monospace;font-variation-settings:"ROND" 0;
  font-size:var(--r-fs-caption);line-height:1.2;color:var(--r-ink);font-weight:var(--r-ac-wght,850);text-wrap:balance}
.r-ac-l1 .r-dp{background:currentColor}
.r-ac-l2,.r-ac-l3{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.05em;line-height:1.5}
.r-ac-l2{display:flex;flex-wrap:wrap;column-gap:calc(12 * var(--r-ac-u));row-gap:2px;margin-top:calc(12 * var(--r-ac-u));color:var(--r-ink)}
.r-ac-o{display:inline-flex;align-items:center;gap:calc(6 * var(--r-ac-u));white-space:nowrap}
.r-ac-sw{flex:none;display:inline-block;width:calc(10 * var(--r-ac-u));height:calc(10 * var(--r-ac-u));min-width:8px;min-height:8px;background:var(--r-sw);
  border-radius:1px;rotate:-4deg}
/* pretty, not balance: balance evens a 3-line wrap into a narrow column. .03em tracking (the
   label role's .05em less 2/100) lets the 69-glyph line set in two full lines at 420u. */
.r-ac-l3{margin-top:calc(8 * var(--r-ac-u));color:var(--r-ink-3);letter-spacing:.03em;text-wrap:pretty}
`;

export function AerialCaption({ roadsCut = false }: AerialCaptionProps): ReactNode {
  const layoutKey = useLayoutKey();
  const line1 = roadsCut ? AERIAL.line1Cut : AERIAL.line1;
  const words = useMemo(() => line1.slice(0, -1), [line1]);
  const outRange = useMemo(() => outRangeOf('7c'), []);

  const dockRef = useDock<HTMLDivElement>('printerSlot', ({ hole, a, w, h, u, mobile }) => {
    // Mobile: centred in the hole, one mobile cell below its top — the sky band under the nav
    // pill, off the road (ERRATA 19:04).
    if (mobile) return { x: hole.left + (hole.width - w) / 2, y: hole.top + 16 * u };
    const fx = hole.left + 48 * u;
    const fy = hole.bottom - 196 * u;
    if (!a || !a.visible) return { x: fx, y: fy };
    return {
      x: clamp(a.x - w * 0.5, hole.left + 48 * u, hole.right - 48 * u - w),
      y: clamp(Math.max(a.y + 24 * u, fy), hole.top + 24 * u, hole.bottom - 24 * u - h),
    };
  });

  const ref = useChapterTrack<HTMLDivElement>('6h', PRINT, (el) => {
    const l1 = el.querySelector<HTMLElement>('.r-ac-l1');
    const rest = Array.from(el.querySelectorAll<HTMLElement>('.r-ac-l2, .r-ac-l3'));
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    const wght = l1 ? dotoWeight(parseFloat(getComputedStyle(l1).fontSize)) : 850;
    if (l1) l1.style.setProperty('--r-ac-wght', String(wght));
    gsap.set(el, { visibility: 'hidden', clipPath: 'inset(-10% -10% 100% -10%)', yPercent: -18 });
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.001, ease: 'none' }, 0);
    tl.fromTo(el, { clipPath: 'inset(-10% -10% 100% -10%)', yPercent: -18 }, { clipPath: 'inset(-10% -10% -10% -10%)', yPercent: 0, duration: 0.6, ease: feedEase(6) }, 0);
    if (l1) {
      gsap.set(l1, { fontWeight: 120, color: '#B8B0C8' });
      tl.fromTo(l1, { fontWeight: 120, color: '#B8B0C8' }, { fontWeight: wght, color: '#221D2B', duration: 0.35, ease: 'ink' }, 0.25);
    }
    rest.forEach((r, i) => {
      gsap.set(r, { clipPath: 'inset(-20% 100% -20% 0%)' });
      tl.fromTo(r, { clipPath: 'inset(-20% 100% -20% 0%)' }, { clipPath: 'inset(-20% 0% -20% 0%)', duration: 0.3, ease: 'steps(24)' }, 0.5 + i * 0.2);
    });
    tl.set({}, {}, 1);
    return tl;
  }, `${layoutKey}:${line1}`);

  const tearRef = useChapterTrack<HTMLDivElement>('7c', outRange, (el) => {
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    gsap.set(el, { rotate: 0, yPercent: 0, transformOrigin: '0% 0%' });
    tl.fromTo(el, { rotate: 0, yPercent: 0 }, { rotate: 4, yPercent: -118, duration: 1, ease: 'toss' }, 0);
    return tl;
  }, layoutKey);

  return (
    <HoleLayer z={6}>
      <style href="rcpt-domb-aerial" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-ac-dock">
        <div ref={tearRef}>
          <div ref={ref} className="r-ac" role="note" aria-label={`${line1} ${AERIAL.line2}. ${AERIAL.line3}`}>
            <div className="r-ac-shadow" aria-hidden="true">
              <div className="r-ac-sheet">
                <p className="r-ac-l1">{words}<span className="r-dp" /></p>
                <div className="r-ac-l2">
                  {AERIAL.outcomes.map((o) => (
                    <span key={o.label} className="r-ac-o" data-tone={o.tone}>
                      <span className="r-ac-sw" style={{ '--r-sw': TONE[o.tone] } as CSSProperties} />
                      {o.label}
                    </span>
                  ))}
                </div>
                <div className="r-ac-l3">{AERIAL.line3}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </HoleLayer>
  );
}

export default AerialCaption;
