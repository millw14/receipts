'use client';
/**
 * src/intro/ComposerCard.tsx — beat 1's composer card (DESIGN §4.5). Owner `domB`.
 *
 * A 520u slip of `--r-paper-hi` docked in the hole under the Caller's pad, on which the call
 * she is writing is TYPED glyph by glyph during the hold, then signed, then torn away:
 *
 *   p 0.00 – 0.045   the slip prints up into the hole (stepped clip, feed(6))
 *   p 0.05 – 0.85    `LONG SOL · TP {tp} · SL {sl} · 24H` types, one glyph per step
 *   p 0.88           Sign takes `--r-sh-press`; `SIGNED` slams (stencil, −8°, speckle)
 *   p 0.94 – 1.00    the card tears out: rot 7° about the top-left, y +40u, on toss
 *
 * The three numbers are §4.5's derived ordering — write, THEN sign, THEN tear: the pen stops
 * at T 12.03 (p 0.842), the press lands at T 12.17 (p 0.88), and the tear ends exactly on
 * the hold's end. They live in `COMPOSER_TIMING`, which `copy.test.ts` pins by snapshot.
 *
 * `.r-stamp-signed` is the accept's probe. It is NOT in the server markup: the stamp's host
 * gains that class only when the scrubbed timeline crosses `signP` (a zero-length attribute
 * set, reverted when scrubbing back), so `document.querySelector('.r-stamp-signed')` is null
 * at p 0.85 and present at p 0.88.
 *
 * Positioned by `useDock('pad')` (§3.6 rule 3): top at hole fy .76 — or lower, to clear the
 * pad and its ring when the world frames the pad below fy .66 — centred on the pad's
 * projected x, clamped to the hole by 24u. The caret blinks on the wall clock (a CSS
 * animation; §4.5 allows it — UI, not a human). Everything else is scrubbed.
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { PaperButton } from '@/design/PaperButton';
import { StampMark } from '@/design/StampMark';
import type { ChapterId } from '@/stage/types';
import { COMPOSER } from './copy';
import { feedEase } from './eases';
import { HoleLayer, clamp, useCard, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

/** BUILD-PLAN's `ComposerCardProps`, verbatim (absent from the frozen `src/stage/types.ts`). */
export interface ComposerCardProps {
  text: string;
  typeP: [number, number];
  signP: number;
  tearP: [number, number];
  anchor: 'pad';
}

/** §4.5's three derived numbers. Pinned by `copy.test.ts`. */
export const COMPOSER_TIMING: Pick<ComposerCardProps, 'typeP' | 'signP' | 'tearP'> = {
  typeP: [0.05, 0.85],
  signP: 0.88,
  tearP: [0.94, 1.0],
};

/** How far below the pad's projected centre the card's top sits, at least (u). */
const PAD_CLEAR_U = 72;

const CSS = `
/* 520u, floored at 390 px (= 520u at 1440): below 1440 the field's 14 px type floor needs
   the room, or the 38-glyph call clips its "24H" (measured 27 px over at 1280, 6 at 1366). */
.r-cc-dock{position:absolute;left:0;top:0;width:max(calc(520 * var(--r-u)),390px);will-change:translate}
.r-cc{position:relative;transform-origin:0 0;visibility:hidden}
.r-cc-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-cc-sheet{position:relative;box-sizing:border-box;width:100%;background:var(--r-paper-hi);
  padding:calc(6 * var(--r-u)) calc(20 * var(--r-u)) calc(10 * var(--r-u));
  --r-tooth:calc(8 * var(--r-u));
  -webkit-mask:linear-gradient(#000,#000) bottom/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x;
  mask:linear-gradient(#000,#000) bottom/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x}
.r-cc-lab{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.06em;line-height:1.2;
  color:var(--r-ink-3);white-space:nowrap;font-variant-numeric:tabular-nums}
.r-cc-head{display:flex;align-items:flex-end;justify-content:space-between;box-sizing:border-box;height:max(calc(24 * var(--r-u)),20px);padding-bottom:calc(4 * var(--r-u))}
.r-cc-field{display:flex;align-items:center;box-sizing:border-box;height:calc(40 * var(--r-u));min-height:28px;
  padding:0 calc(8 * var(--r-u));background:var(--r-paper-lo);border:max(calc(1.5 * var(--r-u)),1px) solid var(--r-ink);
  border-radius:calc(2 * var(--r-u));font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-field);
  font-variation-settings:"wdth" 85;color:var(--r-ink);letter-spacing:-0.01em;white-space:pre;overflow:hidden}
.r-cc-typed{flex:none;display:inline-block;overflow:hidden;white-space:pre;vertical-align:bottom;width:0ch}
.r-cc-caret{flex:none;display:inline-block;width:max(calc(2 * var(--r-u)),1.5px);height:1.15em;margin-left:1px;background:var(--r-violet);
  animation:r-cc-blink 1s steps(1) infinite}
@keyframes r-cc-blink{50%{opacity:0}}
.r-cc-sign{display:flex;align-items:center;justify-content:space-between;gap:calc(16 * var(--r-u));height:calc(44 * var(--r-u));min-height:32px;
  border-bottom:max(var(--r-u),1px) dashed var(--r-rule);
  --r-k:max(calc(0.75 * var(--r-u)), calc(28px / 48))}
.r-cc-sign .btn{flex:none}
.r-cc-foot > div{height:max(calc(14 * var(--r-u)),13px);line-height:max(calc(14 * var(--r-u)),13px)}
.r-cc-foot{padding-top:calc(2 * var(--r-u))}
.r-cc-stamp.r-stamp{position:absolute;right:calc(128 * var(--r-u));top:calc(70 * var(--r-u));rotate:-8deg;opacity:0;pointer-events:none}
/* speckle-sm, not the full .55 cut: at 28-40 px the full mask eats the letterforms (style
   tile note 12). The size, ink and rotation stay §4.5's. */
.r-cc-stamp .stamp{-webkit-mask-image:var(--r-speckle-sm);mask-image:var(--r-speckle-sm)}
@media (prefers-reduced-motion: reduce){.r-cc-caret{animation:none}}
`;

export function ComposerCard({ text, typeP, signP, tearP, anchor }: ComposerCardProps): ReactNode {
  const card = useCard();
  const hold: ChapterId = card?.hold ?? '1b';
  const layoutKey = useLayoutKey();
  const glyphs = [...text].length;
  const range = useMemo<[number, number]>(() => [0, 1], []);

  const dockRef = useDock<HTMLDivElement>(anchor, ({ hole, a, w, h, u }) => {
    const m = 24 * u;
    const seen = !!a && a.visible;
    const cx = seen ? a.x : hole.left + hole.width / 2;
    // §4.5: top at hole fy .76, "docked under the pad". Where the shipped K1 frames the pad
    // lower than its authored fy .66 (DESIGN §3.4 measures .7548), fy .76 would cover the pad
    // and B1's ring around it, so the card drops to clear them: PAD_CLEAR_U below the pad's
    // projected centre, which is past the ring's lower edge at 1440 × 900 (ring ry 49.5 px).
    const y = Math.max(hole.top + hole.height * 0.76, seen ? a.y + PAD_CLEAR_U * u : -Infinity);
    return {
      x: clamp(cx - w / 2, hole.left + m, hole.right - m - w),
      y: clamp(y, hole.top + m, hole.bottom - m - h),
    };
  });

  // The hold's one timeline, authored in p (duration exactly 1, scrubbed over [0, 1]).
  const ref = useChapterTrack<HTMLDivElement>(hold, range, (el) => {
    const u = window.innerWidth / 1920;
    const typed = el.querySelector<HTMLElement>('.r-cc-typed');
    const caret = el.querySelector<HTMLElement>('.r-cc-caret');
    const btn = el.querySelector<HTMLElement>('.r-cc-sign .btn');
    const stamp = el.querySelector<HTMLElement>('.r-cc-stamp');
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    gsap.set(el, { visibility: 'hidden', clipPath: 'inset(-20% -12% 100% -12%)', rotate: 0, y: 0, opacity: 1, transformOrigin: '0% 0%' });
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, 0);
    tl.fromTo(el, { clipPath: 'inset(-20% -12% 100% -12%)' }, { clipPath: 'inset(-20% -12% -20% -12%)', duration: 0.045, ease: feedEase(6) }, 0);
    if (typed) {
      gsap.set(typed, { width: '0ch' });
      tl.fromTo(typed, { width: '0ch' }, { width: `${glyphs}ch`, duration: typeP[1] - typeP[0], ease: `steps(${glyphs})` }, typeP[0]);
    }
    if (caret) {
      gsap.set(caret, { visibility: 'visible' });
      tl.fromTo(caret, { visibility: 'visible' }, { visibility: 'hidden', duration: 0.0005, ease: 'none' }, signP);
    }
    if (btn) tl.set(btn, { attr: { 'data-force': 'press' } }, signP);
    if (stamp) {
      gsap.set(stamp, { opacity: 0, scale: 1.45 });
      tl.set(stamp, { attr: { class: `${stamp.getAttribute('class') ?? 'r-stamp'} r-stamp-signed` } }, signP);
      tl.fromTo(stamp, { opacity: 0, scale: 1.45 }, { opacity: 1, scale: 1, duration: 0.014, ease: 'slam' }, signP);
    }
    tl.fromTo(el, { rotate: 0, y: 0 }, { rotate: 7, y: 40 * u, duration: tearP[1] - tearP[0], ease: 'toss' }, tearP[0]);
    tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: (tearP[1] - tearP[0]) * 0.45, ease: 'none' }, tearP[1] - (tearP[1] - tearP[0]) * 0.45);
    tl.set({}, {}, 1);
    return tl;
  }, `${layoutKey}:${text}`);

  return (
    <HoleLayer>
      <style href="rcpt-domb-composer" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-cc-dock" data-glyphs={glyphs}>
        <div ref={ref} className="r-cc" role="img" aria-label={`${COMPOSER.header}. ${text}. ${COMPOSER.signer}.`}>
          <div className="r-cc-shadow" aria-hidden="true" inert>
            <div className="r-cc-sheet">
              <div className="r-cc-head r-cc-lab">
                <span>{COMPOSER.header}</span>
              </div>
              <div className="r-cc-field">
                <span className="r-cc-typed" style={{ '--n': glyphs } as CSSProperties}>{text}</span>
                <span className="r-cc-caret" />
              </div>
              <div className="r-cc-sign">
                <span className="r-cc-lab">{COMPOSER.signer}</span>
                <PaperButton label={COMPOSER.button} variant="primary" />
              </div>
              <div className="r-cc-foot r-cc-lab">
                <div>{COMPOSER.footer[0]}</div>
                <div>{COMPOSER.footer[1]}</div>
              </div>
            </div>
          </div>
          <StampMark label={COMPOSER.stamp} tone="violet" className="r-cc-stamp" />
        </div>
      </div>
    </HoleLayer>
  );
}

export default ComposerCard;
