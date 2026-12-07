'use client';
/**
 * src/intro/Hero.tsx — the hero printed on the paper above the window. Owner `domA`. DESIGN §4.3.
 *
 * Desktop hero units (intro.css: the hole cell / 16, which IS u wherever the cell is 100vw / 120)
 * from the artboard's top-left; the subline column and the annotation are held from the right:
 *   title       "Receipts,"  Doto, fit rule (--n 9), wght 760, ROND 40, baseline 284u at x 64u
 *   line 2      Newsreader italic, --r-violet, baseline 372u at x 72u, registration entry
 *   subline     Newsreader, --r-ink-2, max 560u, x 1296u from 300u
 *   cue         Martian caps + a bobbing arrow that stops on the first scroll
 *   annotation  Nanum Pen, caller voice at −3.5°, baseline 212u at x 1180u
 *   arrow       one cubic, tip-last: P0 (1520,228) C1 (1360,214) C2 (1150,300) P3 = the tape face
 *   strap       Martian caps, right-aligned 1056u → 1856u, centred in the bottom paper band
 *
 * RIDING THE PAPER. The text sits in the top paper, clipped to it, and translates by
 * (ht − 26 cells), so as the window moves from `hero` to `nav` the print feeds up with the sheet
 * it is printed on rather than sliding over it. The annotation and arrow cross into the hole, so
 * they ride in an unclipped overlay.
 *
 * THE SCROLL TRACK (chapter H, V 0 → 0.8) is one paused timeline handed to the Director:
 *   V 0.00–0.55  the title block tears off at the lip: rot 0 → −3°, y 0 → −135 %, linear
 *   V 0.15–0.35  the annotation and arrow fade
 *   V 0.45–0.75  the subline, cue and strap fade as their paper feeds out of frame
 *
 * THE HERO HIDES ITSELF OUTSIDE CHAPTER H (ERRATA 2026-12-04 04:36). Its print is torn off by
 * V 0.44 and rides the top paper, so wherever that paper grows tall again — the `slot` cuts at
 * 4c / 5c / 7c — the torn title came back into frame. The three roots take `data-live="0"`
 * (intro.css: `visibility: hidden`) from the frame callback on the chapter edge: no React state,
 * no wrapper, and nothing a descendant's own opacity track can undo.
 *
 * THE PEN TIP (ERRATA 2026-12-04 03:55) has no rest state. The annotation is written on the wall
 * clock, so its tip is ONE CSS animation — on for the write, a 0.2 s fade, gone — keyed off the
 * attribute the write itself sets (intro.css `r-hero-tip-*`); no timer of this file's or of
 * `Hand`'s holds it up or takes it down.
 */
import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { Burn } from '@/design/Burn';
import { Hand } from '@/design/Hand';
import { Glyph } from '@/design/glyphs/Glyph';
import type { AnchorPoint, FrameState } from '@/stage/types';
import { useAnchor, useFrame, useIntroTrack } from './useDirector';
import './intro.css';

export interface HeroCopy {
  title: string;
  line2: string;
  subline: string;
  cue: string;
  annotation: string;
  strap: string;
}

export interface HeroProps {
  copy: HeroCopy;
  /** False holds every entry (the loader is still up); true runs them, title first (§4.1 T0 + 0.70). */
  play?: boolean;
  /** Seconds from `play` to the annotation (§4.1: T0 + 1.70 − T0 + 0.70). */
  annotationDelay?: number;
  /** The world anchor the arrow ends on (§4.3: the hanging tape face). */
  anchor?: string;
}

/**
 * §4.3's route in artboard u. P3 is the static fallback when the anchor is not visible.
 * C2 is (1120, 280), not §4.3's (1150, 300) (ERRATA 2026-12-05 10:40 "Hero arrow"): the subline's
 * size has a 16 px floor, so below 1920 its first glyph's box rises toward the curve, and the
 * authored C2 passed 7.0 px from "Trade" at 1366 and 8.3 px at 1440 (stroke edge to the glyph's
 * em box). Pulled 30u out and 20u up, the bow clears it by 14 px or more at 1366, 1440 and 1920;
 * x still falls monotonically from P0 to P3, so the arrow still never crosses the subline.
 */
export const ARROW = { p0: [1520, 228], c1: [1360, 214], c2: [1120, 280], p3: [1032, 442] } as const;
/** P3 = anchor + (64u, 18u): the tape face's top-right corner from the printer slot. */
export const ARROW_ANCHOR_OFFSET_U = [64, 18] as const;
const HEAD_U = 15;
const HEAD_DEG = 28;

/** Chapter H spans V 0 → 0.8, so a V on the hero's track is V / 0.8 of the timeline. */
const H_LEN_V = 0.8;
const at = (V: number) => V / H_LEN_V;

/**
 * The arrow in hero units. `dx` is how many units the viewport is wider than the 1920 artboard
 * (0 wherever the hero unit is u): the annotation is held from the right edge, so the pen's start
 * and both handles move with it, and only the tip follows the world.
 */
export function arrowPaths(x: number, y: number, dx = 0): { body: string; head: string } {
  const x0 = ARROW.p0[0] + dx;
  const x1 = ARROW.c1[0] + dx;
  const x2 = ARROW.c2[0] + dx;
  const [, y0] = ARROW.p0;
  const [, y1] = ARROW.c1;
  const [, y2] = ARROW.c2;
  const body = `M${x0} ${y0}C${x1} ${y1} ${x2} ${y2} ${x.toFixed(1)} ${y.toFixed(1)}`;
  const ang = Math.atan2(y - y2, x - x2);
  const a1 = ang + Math.PI - (HEAD_DEG * Math.PI) / 180;
  const a2 = ang + Math.PI + (HEAD_DEG * Math.PI) / 180;
  const head = `M${(x + HEAD_U * Math.cos(a1)).toFixed(1)} ${(y + HEAD_U * Math.sin(a1)).toFixed(1)}`
    + `L${x.toFixed(1)} ${y.toFixed(1)}`
    + `L${(x + HEAD_U * Math.cos(a2)).toFixed(1)} ${(y + HEAD_U * Math.sin(a2)).toFixed(1)}`;
  return { body, head };
}

const STATIC = arrowPaths(ARROW.p3[0], ARROW.p3[1]);

export function Hero({ copy, play = true, annotationDelay = 1.0, anchor = 'printerSlot' }: HeroProps) {
  const block = useRef<HTMLDivElement | null>(null);
  const sideTrack = useRef<HTMLDivElement | null>(null);
  const overTrack = useRef<HTMLDivElement | null>(null);
  const strapTrack = useRef<HTMLSpanElement | null>(null);
  const head = useRef<SVGPathElement | null>(null);
  const over = useRef<HTMLDivElement | null>(null);
  const strap = useRef<HTMLParagraphElement | null>(null);
  const scrolled = useRef(false);
  const liveCh = useRef(true);
  const [annot, setAnnot] = useState(false);
  // §4.3 writes the cue as `FOLLOW ONE CALL ↓`; the arrow is drawn (and bobs), so the typed one
  // is not printed twice.
  const cueText = copy.cue.replace(/\s*\u2193\s*$/, '');
  const [arrow, setArrow] = useState(false);
  // The subline is two thoughts — what it is, then what it does — and sets as two lines rather than
  // wherever the measure happens to fall at this width. The string itself is printed verbatim.
  const sub = /^(.+?[.!?])\s+(.+)$/.exec(copy.subline);

  // Entry: the annotation writes `annotationDelay` after the title starts; its arrow follows.
  useEffect(() => {
    if (!play) return undefined;
    const t1 = window.setTimeout(() => setAnnot(true), annotationDelay * 1000);
    const t2 = window.setTimeout(() => setArrow(true), annotationDelay * 1000 + 350);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [play, annotationDelay]);

  // The scroll track. Built once, paused, scrubbed by the Director (§3.6 rule 1).
  const root = useIntroTrack<HTMLDivElement>('H', () => {
    const tl = gsap.timeline({ paused: true, defaults: { ease: 'none', immediateRender: false } });
    if (block.current) {
      tl.fromTo(block.current, { rotate: 0, yPercent: 0 }, { rotate: -3, yPercent: -135, duration: at(0.55) }, 0);
    }
    if (overTrack.current) tl.fromTo(overTrack.current, { opacity: 1 }, { opacity: 0, duration: at(0.2) }, at(0.15));
    const fades = [sideTrack.current, strapTrack.current].filter((n): n is HTMLDivElement => n !== null);
    if (fades.length) tl.fromTo(fades, { opacity: 1 }, { opacity: 0, duration: at(0.3) }, at(0.45));
    tl.set({}, {}, 1);
    return tl;
  });

  // P3 follows the tape face; the static route stands in when it is not on screen.
  // The hero unit in px (intro.css: cell / 16), read from a ruler when the viewport changes, never
  // per frame.
  const ruler = useRef<HTMLSpanElement | null>(null);
  const hu = useRef({ px: 0, dx: 0 });
  useEffect(() => {
    const el = ruler.current;
    if (!el) return undefined;
    const read = () => {
      const px = el.getBoundingClientRect().width / 1000;
      hu.current = { px, dx: px > 0 ? document.documentElement.clientWidth / px - 1920 : 0 };
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const body = useAnchor<SVGPathElement>(anchor, (el, p: AnchorPoint) => {
    const { px, dx } = hu.current;
    const pts = p.visible && px > 0
      ? arrowPaths(p.x / px + ARROW_ANCHOR_OFFSET_U[0], p.y / px + ARROW_ANCHOR_OFFSET_U[1], dx)
      : arrowPaths(ARROW.p3[0] + dx / 2, ARROW.p3[1], dx);
    el.setAttribute('d', pts.body);
    head.current?.setAttribute('d', pts.head);
  });

  // The cue's arrow stops bobbing on the first scroll, for good; and the hero is on the page in
  // chapter H only (ERRATA 04:36), written on the chapter edge.
  useFrame((s: FrameState) => {
    if (!scrolled.current && s.V > 0.002) {
      scrolled.current = true;
      root.current?.setAttribute('data-scrolled', '1');
    }
    const live = s.chapter === 'H';
    if (live === liveCh.current) return;
    liveCh.current = live;
    const v = live ? '1' : '0';
    root.current?.setAttribute('data-live', v);
    over.current?.setAttribute('data-live', v);
    strap.current?.setAttribute('data-live', v);
  });

  return (
    <>
      <div ref={root} className="r-hero" data-in={play ? '1' : '0'} data-scrolled="0" data-live="1">
        <div className="r-hero-ride">
          <div ref={block} className="r-hero-block">
            <h1 className="r-hero-h1">
              {/* The name is one string, before and after play (A18-01): the burn's glyph spans
                  are inline-blocks, read as "R e c e i p t s ,", and the pre-play title is
                  visibility: hidden, which dropped it from the name. The ink is aria-hidden; the
                  title is absolutely placed, so the wrapper changes no box. */}
              <span aria-hidden="true">
                {play ? (
                  <Burn
                    className="r-hero-title"
                    size={176}
                    rond={40}
                    style={{ fontVariationSettings: '"ROND" 40' }}
                  >
                    {copy.title}
                  </Burn>
                ) : (
                  <span className="r-hero-title r-burn" style={{ visibility: 'hidden' }}>{copy.title}</span>
                )}
              </span>
              <span className="r-sr">{`${copy.title} ${copy.line2}`}</span>
            </h1>
            <p className="r-hero-l2" aria-hidden="true">
              <span className="r-hero-l2-main">{copy.line2}</span>
              <span className="r-hero-l2-ghost">{copy.line2}</span>
            </p>
          </div>
          <div className="r-hero-side">
            <div ref={sideTrack}>
              <p className="r-hero-sub">
                {sub ? (
                  <>
                    <span className="r-hero-sub-l">{sub[1]}</span>
                    {' '}
                    <span className="r-hero-sub-l">{sub[2]}</span>
                  </>
                ) : copy.subline}
              </p>
              <p className="r-hero-cue">
                <span>{cueText}</span>
                <span className="r-hero-cue-ico" aria-hidden="true"><Glyph name="arrow-straight" size="100%" /></span>
              </p>
            </div>
          </div>
        </div>
      </div>

      <div ref={over} className="r-hero-over" data-arrow={arrow ? '1' : '0'} data-live="1">
        <span ref={ruler} className="r-hero-unit" aria-hidden="true" />
        <div className="r-hero-over-ride">
          <div ref={overTrack} style={{ position: 'absolute', inset: 0 }}>
            <div className="r-hero-annot">
              {/* Mounted when it is time to write: `Hand` with `reveal={false}` paints the
                  finished line, which would show it before the window has opened. */}
              {annot ? <Hand voice="caller" durMs={900}>{copy.annotation}</Hand> : null}
            </div>
            <svg className="r-hero-arrow" viewBox="0 0 1920 600" preserveAspectRatio="xMinYMin meet" aria-hidden="true">
              <path ref={body} className="r-hero-arrow-body" d={STATIC.body} pathLength={1} />
              <path ref={head} className="r-hero-arrow-head" d={STATIC.head} pathLength={1} />
            </svg>
          </div>
        </div>
      </div>

      <p ref={strap} className="r-hero-strap" data-in={play ? '1' : '0'} data-live="1">
        <span ref={strapTrack}>{copy.strap}</span>
      </p>
    </>
  );
}

export default Hero;
