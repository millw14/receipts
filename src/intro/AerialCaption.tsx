'use client';
/**
 * src/intro/AerialCaption.tsx — the aerial's receipt caption (DESIGN §4.10). Owner `domB`.
 *
 * A small receipt card at the bottom-left of the hole: 420u wide, `--r-paper-hi`, 1u
 * `--r-hair`, `--r-sh-2`, serrated top and bottom.
 *
 * DESKTOP ONLY NOW (ERRATA 2026-12-04 19:45, Mobile bands). Below 1240 px the caption prints in
 * 6h's MobileBand (`MobileAerialBand`) and this card does not lay out (`display: none`). The
 * mobile dock, feed lift and tear below are kept, inert, for a ruling that brings the card back.
 *
 *   line 1  Doto `--r-fs-caption`, `--r-ink`: `EVERY CALL STAYS ON THE LAND.` (or, when the
 *           older roads are cut, `EVERY CALL STAYS ON YOUR SCORECARD.`)
 *   line 2  Martian `--r-fs-label`: the four outcomes, each after a 10u swatch in its own
 *           stamp ink (long, short, void, violet)
 *   line 3  Martian `--r-fs-label`, `--r-ink-3`: the illustrative note
 *
 * Prints in at V 14.3–14.6 on `feed(6)`, holds through V 15.0, and tears out at V 15.0, the
 * start of feed cut `7c` (rot +4°, y −118 %, toss), over the cut's close, ENDING HIDDEN
 * (autoAlpha 0) — ERRATA 2026-12-04 04:34. The thesis payoff had the shortest legible hold of
 * any beat (V 14.9–15.0), and the torn card, still inside the hole at rot 4°, stood over the
 * spike when the window reopened at 7b.
 *
 * THE PRINT SPANS TWO CHAPTERS. V 14.3–14.4 is the last 5 % of chapter `6` and V 14.4–14.6 the
 * first third of `6h`, and a Director track belongs to one chapter. So the print is ONE paused
 * master timeline that nothing tracks, and two one-tween driver timelines that are: `6` over
 * p [0.95, 1] carries the master's first third, `6h` over p [0, 1/3] the rest, and the master's
 * progress is their sum. Each driver is pinned to 0 before its chapter and 1 after it on every
 * chapter change (`useChapterTrack`'s rule), so a jump or a reload mid-ladder lands on the
 * right frame, and the card hides itself everywhere outside V 14.3 → the end of its tear with no
 * wrapper holding it. Docked through `useDock('printerSlot')`, falling back to the hole's bottom-left +
 * (48u, −196u). On the mobile artboard 1u becomes u_m and the card spans the hole less a
 * mobile cell each side, at the hole's TOP — in the sky band under the nav pill, so the road
 * the aerial exists to show stays clear (ERRATA 19:04; it sat one cell above the hole's bottom,
 * over the road) — and 8 px BELOW THE HUD TAPE, which hangs in the same band (`aerialMobileTop`):
 * one cell below the hole's top put the card's first 22 px under the tape, which is drawn above
 * every card. No per-frame React state.
 *
 * THE MOBILE TEAR GOES OVER THE TAPE. Docked 8 px under the HUD tape, the mobile card is tossed UP
 * through the tape's own row while the hole's top edge carries that tape down: at 390 × 844 the
 * tape overprinted the card for V 14.12 – 14.23 (the headline's whole first line, at full opacity,
 * at V 14.18). So while the tear runs — its progress strictly between 0 and 1 — the card's hole
 * layer is one layer over the HUD, the rule a torn beat card follows (BeatCard's
 * `[data-torn="tearing"]`); at rest, and once the tear has ended hidden, it is the hole layer's
 * own z again. The layer keeps its clip, so the card is still cut off at the hole's edges. The
 * mobile artboard only: the desktop card docks at the hole's bottom-left, far from the tapes, and
 * is at 44 % and fading by the time the shutting hole brings the left tape to it, so there the
 * tape stays on top.
 *
 * ...AND NOW NEVER MEETS IT (ERRATA 2026-12-04 14:55). Lifted over the tape, the mobile card still
 * showed three artefacts while the shutting hole carried the tape down through it (390 × 844,
 * V 14.12 – 14.23): the tape's 4 px past the card's right edge, the hole's top teeth under the
 * raised card, and the tape ghosting through the card's last-quarter fade. So the mobile tear is
 * its own, short exit (`AERIAL_MOBILE_TEAR`): the card peels off its top-left corner — rot +4°,
 * dropping 8 % AWAY from the tape, on `toss` — and is gone (autoAlpha 0) by the timeline's 0.36,
 * V 14.115, before the tape's bottom edge reaches the card's top at V 14.12. The lift rule stays
 * as a guard; with nothing left to lift it no longer draws anything over the teeth.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { dotoWeight } from '@/design/DotoNum';
import { createLadder } from '@/stage/timeline/ladder';
import type { ChapterId } from '@/stage/types';
import { AERIAL } from './copy';
import { getDirector } from './director';
import { feedEase } from './eases';
import { HoleLayer, chapterIndex, clamp, outRangeOf, useChapterTrack, useDock, useLayoutKey } from './Marginalia';
import { useFrame } from './useDirector';

export interface AerialCaptionProps {
  /** Cut order #5: the older roads are cut, so line 1 names the scorecard instead. */
  roadsCut?: boolean;
}

/** ERRATA 04:34: the caption prints over these V, then holds to the end of `6h` (V 15.0). */
export const AERIAL_PRINT_V: readonly [number, number] = [14.3, 14.6];

/**
 * The print's two legs on the desktop ladder: the p-range of each chapter it crosses and the
 * share of the print that leg carries. Pure; `6` is V 12.4–14.4 and `6h` V 14.4–15.0, so the
 * legs are `6` [0.95, 1] × 1/3 and `6h` [0, 1/3] × 2/3.
 */
export function aerialPrintLegs(): ReadonlyArray<{ ch: ChapterId; range: [number, number]; share: number }> {
  const [v0, v1] = AERIAL_PRINT_V;
  const out: Array<{ ch: ChapterId; range: [number, number]; share: number }> = [];
  for (const c of createLadder('desktop').chapters) {
    const a = Math.max(v0, c.v0);
    const b = Math.min(v1, c.v1);
    if (b - a <= 1e-9) continue;
    const len = c.v1 - c.v0;
    out.push({ ch: c.id, range: [(a - c.v0) / len, (b - c.v0) / len], share: (b - a) / (v1 - v0) });
  }
  return out;
}

/**
 * The mobile HUD tape as intro.css hangs it below 1240 px: `top: win-t + 10px`, 28 px tall
 * (`polish1204.test.ts` reads both back out of the stylesheet, so the two cannot drift apart).
 */
export const MOBILE_HUD_PX = { top: 10, height: 28 } as const;
/** Clear air between the HUD tape's bottom edge and the caption's serrated top, px. */
export const AERIAL_HUD_GAP_PX = 8;

/** The mobile caption's top for a hole whose top edge is at `holeTop`: the HUD's bottom + 8 px. Pure. */
export function aerialMobileTop(holeTop: number): number {
  return holeTop + MOBILE_HUD_PX.top + MOBILE_HUD_PX.height + AERIAL_HUD_GAP_PX;
}

/** The feed's lift on the desktop artboard: the card starts 18 % of its own height up. */
export const AERIAL_FEED_LIFT_PCT = -18;

/**
 * The print's starting `yPercent` for a card `cardH` px tall. On the mobile artboard the card
 * docks 8 px under the HUD tape, so the feed starts it flush with the tape's bottom edge — a lift
 * of that gap, never more — where 18 % of a 178 px card (32 px) started its top edge behind the
 * tape. Pure.
 */
export function aerialFeedLiftPct(mobile: boolean, cardH: number): number {
  if (!mobile || !(cardH > 0)) return AERIAL_FEED_LIFT_PCT;
  return Math.max(AERIAL_FEED_LIFT_PCT, -(AERIAL_HUD_GAP_PX / cardH) * 100);
}

/**
 * The mobile 7c tear, in its timeline's own progress (the timeline spans `outRangeOf('7c')`, the
 * cut's close, V 14.05 – 14.23 on the mobile ladder): the peel runs [0, end] on `toss`, the fade
 * [fadeAt, end], and the card is hidden from `end` on (ERRATA 14:55, see the header).
 */
export const AERIAL_MOBILE_TEAR = { end: 0.36, fadeAt: 0.1, rotate: 4, dropPct: 8 } as const;

/** The mobile ladder V at which the mobile tear has ended hidden. Pure. */
export function aerialMobileTearEndV(): number {
  const c = createLadder('mobile').chapters.find((x) => x.id === '7c');
  if (!c) return Number.NaN;
  const [p0, p1] = outRangeOf('7c', 'mobile');
  return c.v0 + (p0 + (p1 - p0) * AERIAL_MOBILE_TEAR.end) * (c.v1 - c.v0);
}

/**
 * Is the 7c tear running, from its timeline's progress? False at rest (0: the card hangs) and once
 * it has ended hidden (1: autoAlpha 0); true for everything between, where the card is loose
 * paper on its way out and still has ink showing. Pure.
 */
export function aerialTearing(progress: number): boolean {
  return progress > 0 && progress < 1;
}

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
/* ERRATA 2026-12-04 19:45 (Mobile bands): below 1240 px the caption prints in 6h's MobileBand
   (MobileAerialBand), so the card does not lay out there. */
@media (max-width: 1239.98px){.r-ac-dock{display:none}}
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
/* The mobile tear goes over the HUD tape (see the header). The attribute is written on the
   caption's own hole layer, and only while its tear runs; !important because HoleLayer sets its
   resting z inline. Still under the nav card (--r-z-nav). */
@media (max-width: 1239.98px){.r-hole-layer[data-torn="tearing"]{z-index:calc(var(--r-z-hud,14) + 1) !important}}
`;

/** The print as one paused timeline of duration 1 (its legs drive it; nothing tracks it). */
function buildPrint(el: HTMLDivElement): gsap.core.Timeline {
  const l1 = el.querySelector<HTMLElement>('.r-ac-l1');
  const rest = Array.from(el.querySelectorAll<HTMLElement>('.r-ac-l2, .r-ac-l3'));
  const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
  const wght = l1 ? dotoWeight(parseFloat(getComputedStyle(l1).fontSize)) : 850;
  if (l1) l1.style.setProperty('--r-ac-wght', String(wght));
  // Layout reads, once per build (`useLayoutKey` rebuilds on a resize): the artboard and the card's height.
  const lift = aerialFeedLiftPct(window.innerWidth < 1240, el.offsetHeight);
  gsap.set(el, { visibility: 'hidden', clipPath: 'inset(-10% -10% 100% -10%)', yPercent: lift });
  tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.001, ease: 'none' }, 0);
  tl.fromTo(el, { clipPath: 'inset(-10% -10% 100% -10%)', yPercent: lift }, { clipPath: 'inset(-10% -10% -10% -10%)', yPercent: 0, duration: 0.6, ease: feedEase(6) }, 0);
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
}

export function AerialCaption({ roadsCut = false }: AerialCaptionProps): ReactNode {
  const layoutKey = useLayoutKey();
  const line1 = roadsCut ? AERIAL.line1Cut : AERIAL.line1;
  const words = useMemo(() => line1.slice(0, -1), [line1]);
  const outRange = useMemo(() => outRangeOf('7c'), []);

  const dockRef = useDock<HTMLDivElement>('printerSlot', ({ hole, a, w, h, u, mobile }) => {
    // Mobile: centred in the hole, at its top — the sky band under the nav pill, off the road
    // (ERRATA 19:04) — and under the HUD tape that hangs there, not behind it.
    if (mobile) return { x: hole.left + (hole.width - w) / 2, y: aerialMobileTop(hole.top) };
    const fx = hole.left + 48 * u;
    const fy = hole.bottom - 196 * u;
    if (!a || !a.visible) return { x: fx, y: fy };
    return {
      x: clamp(a.x - w * 0.5, hole.left + 48 * u, hole.right - 48 * u - w),
      y: clamp(Math.max(a.y + 24 * u, fy), hole.top + 24 * u, hole.bottom - 24 * u - h),
    };
  });

  // ---- the print: one master, driven by a leg per chapter it crosses (see the header) ---------
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const master = buildPrint(el);
    const dir = getDirector();
    // Each leg's contribution to the master's progress, written by its driver's one tween.
    const part: number[] = [];
    const apply = () => { master.progress(Math.min(1, part.reduce((s, x) => s + x, 0))); };
    const legs = aerialPrintLegs().map((leg, i) => {
      part[i] = 0;
      const cell = { v: 0 };
      const tl = gsap.timeline({ paused: true }).fromTo(cell, { v: 0 }, {
        v: leg.share, duration: 1, ease: 'none', immediateRender: false,
        onUpdate: () => { part[i] = cell.v; apply(); },
      });
      return { ...leg, i, at: chapterIndex(leg.ch), tl };
    });
    // A chapter the ladder never entered (a jump, a reload mid-ladder) leaves no track parked:
    // before a leg's chapter it is pinned at 0, after it at its full share.
    const sync = (cur: ChapterId) => {
      const k = chapterIndex(cur);
      for (const leg of legs) {
        if (k < leg.at) { leg.tl.progress(0); part[leg.i] = 0; }
        else if (k > leg.at) { leg.tl.progress(1); part[leg.i] = leg.share; }
      }
      apply();
    };
    sync(dir.state.chapter);
    const un = legs.map((leg) => dir.track(leg.ch, leg.tl, { range: leg.range }));
    un.push(dir.onChapter((cur) => sync(cur)));
    return () => {
      un.forEach((u) => u());
      legs.forEach((leg) => leg.tl.kill());
      master.progress(0);
      master.kill();
    };
  }, [layoutKey, line1]);

  const tearTl = useRef<gsap.core.Timeline | null>(null);
  const lastTearing = useRef<boolean | null>(null);
  const tearRef = useChapterTrack<HTMLDivElement>('7c', outRange, (el) => {
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    tearTl.current = tl;
    gsap.set(el, { rotate: 0, yPercent: 0, autoAlpha: 1, transformOrigin: '0% 0%' });
    if (window.matchMedia('(max-width: 1239.98px)').matches) {
      // ERRATA 14:55: the mobile card peels down and away from the tape it hangs under, and is
      // gone before the shutting hole brings that tape to it (see the header).
      const m = AERIAL_MOBILE_TEAR;
      tl.fromTo(el, { rotate: 0, yPercent: 0 }, { rotate: m.rotate, yPercent: m.dropPct, duration: m.end, ease: 'toss' }, 0);
      tl.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: m.end - m.fadeAt, ease: 'none' }, m.fadeAt);
      tl.set({}, {}, 1);
      return tl;
    }
    tl.fromTo(el, { rotate: 0, yPercent: 0 }, { rotate: 4, yPercent: -118, duration: 1, ease: 'toss' }, 0);
    // ERRATA 04:34: the tear ENDS HIDDEN. At rot 4°, y −118 % the card is still inside the hole;
    // autoAlpha 0 (opacity 0 + visibility hidden) is what keeps it off the spike at 7b.
    tl.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.25, ease: 'none' }, 0.75);
    return tl;
  }, layoutKey);
  // The torn state, on the caption's own hole layer: read from the tear's progress in the frame
  // (the Director scrubs the timeline; a jump pins it at 0 or 1), written only when it changes.
  useFrame(() => {
    const el = tearRef.current;
    if (!el) return;
    const tearing = aerialTearing(tearTl.current?.progress() ?? 0);
    if (tearing === lastTearing.current) return;
    const layer = el.closest<HTMLElement>('.r-hole-layer');
    if (!layer) return;
    lastTearing.current = tearing;
    if (tearing) layer.dataset.torn = 'tearing'; else delete layer.dataset.torn;
  });

  return (
    <HoleLayer z={6}>
      <style href="rcpt-domb-aerial" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-ac-dock">
        <div ref={tearRef} className="r-ac-tear">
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
