'use client';
/**
 * src/intro/Handoff.tsx — DESIGN §4.15, the intro → app hand-off. Owner `road`.
 *
 *   0.00  the pressed button sinks 3 px and its label lifts off the paper (0.22 s, opacity only),
 *         so `OPENING` (0.12 → 0.30 s) is done printing ~80 ms after the label has cleared and
 *         never overprints it (ERRATA 2026-12-04 22:20, art pass: at +300 ms the two words
 *         printed over each other). It prints square into the label's cell, fitted inside it, a
 *         raster row at a time (`steps(6)`, printMark.ts): no rubber-stamp slam (ERRATA
 *         2026-12-06 21:36). It is the button's new label, so it LEAVES WITH ITS BUTTON
 *         (introFc r18): pressed on a card it is clipped with the card into the slot, pressed on
 *         a phone band it feeds down with the band, pressed on the hero it fades with the hero;
 *         on the nav, the plies and the footer (which stay seated) it stays until the sheet
 *         covers it, as the button does (`markLeaves`)
 *   0.12  the paper window closes to the slot line, 0.45 s on `toss`, and every card on the
 *         paper (the beat cards with the composer, scorer and ticket they carry, the proof card,
 *         the manifesto) is swallowed with it: `html[data-r-ho]` clips them to the window's
 *         top and bottom edges, so they go into the slot instead of floating over shut paper;
 *         the flow below (the three plies with their stub tabs, the footer) stays seated, each
 *         tab with its section, until the sheet covers them (ERRATA 22:20; the teardown keeps
 *         the plies' scrubbed state, see IntroExperience `teardownForHandoff`)
 *   0.45  `PRINTING YOUR TAPE…` types into the slit, 0.02 s a glyph, in ink under the slot line
 *   0.57  the window is shut: nothing of the 3D is visible, so the WebGL stage, Lenis and every
 *         ScrollTrigger are torn down here (the teardown accept runs 50 ms after the push and
 *         must not depend on how long `/app` takes to arrive)
 *   0.72  a full-viewport receipt feeds down, 0.5 s on `feed(12)`, already printed as /app's
 *         first frame (ERRATA 2026-12-04 04:31, closed 14:55): the `NAV` strip at the real
 *         nav's pixels and tones (one shared constant, tokens.ts) — `--r-paper-hi` with its
 *         8 / 4 teeth on the `--r-paper` dot-grid ground, the logo mark, the wordmark, and the
 *         Connect and Post-a-call frames (>= 1240 px) or the Menu button (below, where /app's
 *         strip is 48 px and carries no CTA) — then /app's slot bar and three receipt-column skeletons, drawn by
 *         /app's own `LoadingSlot` where /app's tape puts it, so no frame of the feed is blank
 *         and the push swaps like for like
 *   1.22  the sheet covers the viewport; `sessionStorage[RETURN_KEY] = V`,
 *         `sessionStorage[HANDOFF_KEY] = '1'`, `router.push('/app')`
 *
 * The push waits for the feed to land (§4.15 tables it at 1.05 with the real header at 1.25):
 * with `/app` prefetched (on intent, and again on the press) the route commits within a frame or
 * two of the push, and a push
 * before the sheet has covered the viewport showed `/app` under a half-fed sheet.
 *
 * ONE PRESS, ONE HAND-OFF. A press is consumed by the timeline it starts. Next keeps `/` alive in
 * an `Activity` while `/app` is shown, so coming back re-runs this component's effects with the
 * state they had; the `fired` ref (which survives that) refuses a second run for the same press.
 *
 * Reduced motion: an instant push; both flags are still written.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { gsap } from 'gsap';
import { HANDOFF_KEY, NAV, RETURN_KEY } from '@/design/tokens';
import { Glyph } from '@/design/glyphs/Glyph';
import { PaperButton } from '@/design/PaperButton';
import { LoadingSlot } from '@/components/ui/LoadingSlot';
import { slotTopCss } from '@/components/ui/handoffSlots';
import { buildGrainTile } from '@/design/grain';
import { HANDOFF, NAV_COPY } from '@/intro/copy';
import { LANDING_ATTR } from '@/intro/fx/IntroDoc';
import { easeOf } from '@/intro/eases';
import { printMarkIn } from '@/intro/printMark';
import type { PaperWindowEngine } from '@/intro/paperWindow';

export const HANDOFF_T = { stamp: 0, close: 0.12, slit: 0.45, teardown: 0.57, feed: 0.72, push: 1.22 } as const;
/** The `OPENING` mark's print: it starts at `close` and its last raster row lands this long after. */
export const HANDOFF_STAMP_S = 0.18;
/**
 * §4.15 on a phone: the band feeds down with the window as it closes (IntroExperience's
 * `html[data-r-ho] .r-intro .mb`). One string, so a band's `OPENING` rides down on the same curve.
 */
export const HO_BAND_FEED = 'transform .45s cubic-bezier(.7,0,.84,.3)';
/** The layers the close swallows into the slot (IntroExperience's `html[data-r-ho]` clip). */
export const HO_SWALLOWED = '.r-bc, .r-spike, .r-mf';
/** The hero's roots, which fade at the close (IntroExperience's `html[data-r-ho]` opacity). */
export const HO_FADED = '.r-hero, .r-hero-over, .r-hero-strap, .r-ac-dock';
/** And how they fade. */
export const HO_FADE_S = 0.3;
/** The pressed CTA's label has cleared (opacity 0) by this time: ~80 ms before the stamp lands. */
export const HANDOFF_LABEL_CLEAR_S = HANDOFF_T.close + HANDOFF_STAMP_S - 0.08;
/** §4.15: the receipt feeds for 0.5 s on `feed(12)`; the push lands on its last frame. */
export const HANDOFF_FEED_S = HANDOFF_T.push - HANDOFF_T.feed;
/** The attribute that swallows the paper's cards into the slot (IntroExperience's ROOT_CSS). */
export const HANDOFF_ATTR = 'data-r-ho';
/** Everything on `/` that opens the app: the nav card's button (and the skip link to it), every `/app` link. */
export const APP_OPENERS = '#open-app, .r-skip, a[href="/app"]';

export interface HandoffProps {
  /** Null while idle; the pressed element once a hand-off starts. */
  from: HTMLElement | null;
  engine: PaperWindowEngine | null;
  reduced: boolean;
  /** The Director's V at the press, written to `RETURN_KEY`. */
  readV: () => number;
  /** Tear the stage, Lenis and the triggers down (the window is shut by then). */
  onTeardown: () => void;
}

function writeFlags(v: number): void {
  try {
    sessionStorage.setItem(RETURN_KEY, String(Math.round(v * 1000) / 1000));
    sessionStorage.setItem(HANDOFF_KEY, '1');
  } catch {
    // Storage blocked: the hand-off still navigates; /app simply runs its own entry feed.
  }
}

/** NAV (tokens.ts) as custom properties, the way the real strip (`chrome/Nav.tsx`) takes it. */
const SHEET_VARS = {
  '--ho-h': `${NAV.h}px`,
  '--ho-h-c': `${NAV.hCompact}px`,
  '--ho-px': `${NAV.padX}px`,
  '--ho-px-m': `${NAV.padXMobile}px`,
  '--ho-brand': `${NAV.brandSize}px`,
  '--ho-logo-w': `${NAV.logoW}px`,
  '--ho-cta-w': `${NAV.ctaW}px`,
  '--ho-cta-h': `${NAV.ctaH}px`,
  '--ho-tooth-p': `${NAV.serration.period}px`,
  '--ho-tooth-d': `${NAV.serration.depth}px`,
  '--ho-max-w': `${NAV.maxW}px`,
} as CSSProperties;

/*
 * THE SHEET IS /app's FIRST FRAME (ERRATA 2026-12-04 04:31 / 14:55). The strip copies
 * `chrome.css`'s `.r-nav` rules (DESIGN §8.1) — not imported, the intro does not load the app
 * chrome — and its breakpoint: /app's strip turns compact below 1240 px, so the sheet does too
 * (which covers 14:55's "below 768 px"). At >= 1240 it draws BOTH of /app's CTA frames, Connect
 * (147.53 px, measured: the disconnected ConnectButton's label and icon cell, at app scale) and Post a call
 * (NAV.ctaW), 12 px apart as `.r-nav-cta` sets them, so neither frame pops in at the swap. The body
 * is /app's tape column: the `.shell` gutters (24 / 16 px), the 1016 px column beside the 336 px
 * rail from 1280 px, and the slot bar at the y /app's tape head leaves it. That y follows how
 * /app's title and controls wrap; /app exports it per breakpoint as one constant
 * (`components/ui/handoffSlots`, ERRATA 2026-12-05 01:10), summed from /app's own layout numbers and
 * pinned to them and to the measured slot tops by its unit test, so the sheet cannot drift from it.
 */
/**
 * /app lays the §5.7 grain over its whole viewport (`#r-grain`, the seeded 384 px tile); the
 * intro does not. The sheet carries the same tile, built once (on the 4 s idle, or at the
 * press), so the landed sheet and /app's first frame are the same paper to the pixel.
 */
let grainUrl: string | null = null;
function grainTile(): string | null {
  if (grainUrl === null) {
    try { grainUrl = buildGrainTile().canvas.toDataURL('image/png'); } catch { grainUrl = ''; }
  }
  return grainUrl || null;
}

/** /app's Connect frame at >= 1240 px: the disconnected `ConnectButton` (label + 40 px icon cell). */
const CONNECT_W = 147.53;
/**
 * The labels /app's strip prints on its two CTAs (src/components/wallet/ConnectButton.tsx, disconnected;
 * src/components/chrome/Nav.tsx). Not §4 copy: /app's own, repeated here so the sheet's last frame is
 * /app's first (the intro does not load the app chrome).
 */
export const APP_CTA = { connect: 'Connect', post: 'Post a call' } as const;

const SHEET_CSS = `
.r-ho-sheet{position:fixed;inset:0;z-index:4;visibility:hidden;overflow:hidden;will-change:transform;color:var(--r-ink);background-color:var(--r-paper);background-image:var(--r-dot-grid);background-size:16px 16px;background-position:0 0;box-shadow:0 4px 0 rgb(34 29 43 / .10)}
.r-ho-sheet[data-landed]{will-change:auto}
.r-ho-sheet::after{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;background-image:var(--ho-grain,none);background-repeat:repeat;background-position:0 0}
.r-ho-nav{position:relative;z-index:1;height:var(--ho-h);background:var(--r-paper-hi);filter:drop-shadow(0 3px 0 rgb(34 29 43 / .08))}
.r-ho-nav::after{content:"";position:absolute;left:0;right:0;top:100%;height:var(--ho-tooth-d);background:var(--r-paper-hi);-webkit-mask:var(--r-teeth-down) 0 0 / var(--ho-tooth-p) 100% repeat-x;mask:var(--r-teeth-down) 0 0 / var(--ho-tooth-p) 100% repeat-x}
.r-ho-nav-in{display:flex;align-items:center;justify-content:space-between;height:100%;max-width:var(--ho-max-w);margin-inline:auto;padding-inline:var(--ho-px)}
.r-ho-brand{display:inline-flex;align-items:center;gap:9px;flex:0 0 var(--ho-logo-w);width:var(--ho-logo-w)}
.r-ho-brand>svg{flex:none}
.r-ho-word{font-family:var(--r-ff-doto),ui-monospace,monospace;font-size:var(--ho-brand);font-weight:850;font-variation-settings:"ROND" 40;line-height:1;letter-spacing:0;white-space:nowrap}
.r-ho-ctas{display:flex;align-items:center;gap:12px}
/* chrome.css's .r-nav-cta / .r-nav-post / .r-conn rules, scoped to the sheet: the 3 px shadow, the
   148 px Post a call with its centred 11 px label, Connect at its own width (${CONNECT_W} px). */
.r-ho-conn{position:relative;display:inline-flex;min-width:${CONNECT_W}px}
.r-ho-ctas .btn{box-shadow:3px 3px 0 rgb(34 29 43 / .12)}
.r-ho-cta{width:var(--ho-cta-w)}
.r-ho-cta .btn-label{--r-btn-pad:8px;--r-btn-fs:11px;padding-inline:8px;letter-spacing:.04em;flex:1;justify-content:center}
.r-ho-menu{display:none}
.r-ho-body{position:absolute;z-index:0;left:0;right:0;max-width:1440px;margin-inline:auto;padding-inline:24px}
.r-ho-grid{display:grid;grid-template-columns:minmax(0,1fr);column-gap:40px}
@media (min-width:1280px){.r-ho-grid{grid-template-columns:minmax(0,1fr) 336px}}
@media (max-width:1239.98px){
  .r-ho-nav{height:var(--ho-h-c)}
  .r-ho-nav-in{padding-inline:var(--ho-px-m)}
  .r-ho-ctas{display:none}
  .r-ho-menu{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:40px;height:40px;border:1.5px solid var(--r-ink);background:var(--r-paper-hi);box-shadow:var(--r-sh-1);color:var(--r-ink)}
}
@media (max-width:767.98px){.r-ho-body{padding-inline:16px}}
${slotTopCss('.r-ho-body')}
`;

const SLIT_STYLE: CSSProperties = {
  position: 'fixed', left: 0, right: 0, top: '50%', textAlign: 'center', opacity: 0,
  fontFamily: 'var(--r-ff-mono), ui-monospace, monospace', fontSize: 'var(--r-fs-label, 13px)',
  color: 'var(--r-ink-2, #4A4453)', letterSpacing: '0.08em', pointerEvents: 'none', zIndex: 3,
  whiteSpace: 'pre',
};

/** The `OPENING` mark's own full-viewport layer: what the button's layer does at the close, it does. */
const MARK_LAYER: CSSProperties = { position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 2 };

/**
 * Where the pressed button goes at the close, so its `OPENING` goes there too: into the slot with
 * a card (`card`, the layer whose clip it takes), down with a phone band (`band`), out with the
 * hero (`hero`); null where the button stays seated (the nav card, the plies, the footer, a
 * document link) until the sheet covers it. Pure but for `closest`.
 */
export function markLeaves(from: HTMLElement): { kind: 'card' | 'band' | 'hero'; el: HTMLElement } | null {
  if (typeof from.closest !== 'function' || from === from.ownerDocument?.body) return null;
  const band = from.closest<HTMLElement>('.r-intro .mb');
  if (band) return { kind: 'band', el: band };
  const card = from.closest<HTMLElement>(HO_SWALLOWED);
  if (card) return { kind: 'card', el: card };
  const hero = from.closest<HTMLElement>(HO_FADED);
  if (hero) return { kind: 'hero', el: hero };
  return null;
}

export function Handoff({ from, engine, reduced, readV, onTeardown }: HandoffProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stampRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const slitRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const fired = useRef<HTMLElement | null>(null);
  const cbs = useRef({ readV, onTeardown });
  useEffect(() => { cbs.current = { readV, onTeardown }; });

  // The sheet's grain tile is drawn after 4 s idle (§4.15), off the press's frame.
  useEffect(() => {
    const t = window.setTimeout(() => { grainTile(); }, 4000);
    return () => window.clearTimeout(t);
  }, [router]);

  // Prefetch on intent (r17), not on idle: the first pointer over, touch on or focus of anything
  // that opens the app (`APP_OPENERS`) warms `/app`, and the press prefetches again (a no-op when
  // warm; the push is 1.22 s after it). Next preloads /app's stylesheets and font with the route,
  // so the 4 s idle prefetch had Chrome warn about every unused preload, again and again: 77
  // console lines over a full scroll at 1440 (r17 item 3, measured). A reader who never reaches
  // for the app never loads it.
  useEffect(() => {
    const opts = { capture: true, passive: true } as const;
    const kinds = ['pointerover', 'touchstart', 'focusin'] as const;
    const off = () => { for (const k of kinds) document.removeEventListener(k, on, opts); };
    function on(e: Event) {
      const t = e.target;
      if (!(t instanceof Element) || !t.closest(APP_OPENERS)) return;
      // Focus the reader did not aim at the app is not intent: a skip's landing on `#open-app`
      // (IntroDoc `landOnOpenApp`), and the first Tab stop (.r-skip), which a keyboard reader meets
      // on the way into the page. The press prefetches. Without this a skip warmed /app and Chrome
      // warned about every unused preload 3 s later: 4 lines for the pointer's skip, 11 for Tab,
      // Enter (intro19 r19). Later intent still prefetches (no `off()`).
      if (e.type === 'focusin' && (document.documentElement.hasAttribute(LANDING_ATTR) || t.closest('.r-skip'))) return;
      off();
      router.prefetch('/app');
    }
    for (const k of kinds) document.addEventListener(k, on, opts);
    return off;
  }, [router]);

  useEffect(() => {
    if (!from || fired.current === from) return undefined;
    fired.current = from;
    router.prefetch('/app');
    const V = cbs.current.readV();

    if (reduced || !engine) {
      writeFlags(V);
      cbs.current.onTeardown();
      router.push('/app');
      return undefined;
    }

    const html = document.documentElement;
    const T = HANDOFF_T;
    const tl = gsap.timeline();
    // 0.00: the press. The element sinks; its label lifts off the paper, fast first (power2.out:
    // a fifth of it is left when the stamp starts), and is gone ~80 ms before the stamp lands, so
    // the stamp prints on blank paper. A press with no PaperButton label (the body, a bare link)
    // lifts the pressed element itself: the stamp takes its place.
    tl.to(from, { x: 3, y: 3, duration: 0.12, ease: 'none' }, T.stamp);
    const labels = from === document.body ? [] : Array.from(from.querySelectorAll<HTMLElement>('.btn-label'));
    const lifted = labels.length ? labels : from === document.body ? [] : [from];
    if (lifted.length) tl.to(lifted, { opacity: 0, duration: HANDOFF_LABEL_CLEAR_S - T.stamp, ease: 'power2.out' }, T.stamp);
    const stamp = stampRef.current;
    if (stamp) {
      // Printed, not slammed (ERRATA 2026-12-06 21:36): `OPENING` prints square into the label's
      // cell the lifted label left, a raster row at a time over the slam's old window
      // (printMark.ts), fitted inside it so the mark is the button's new label, not a seal
      // across the button and the paper beside it. A press with no label cell (the body, a page-
      // sized element) prints it at full size in the middle of the press.
      const seat = seatOpening(from, labels[0] ?? null);
      fitOpening(stamp, seat);
      // The cell is measured before the press sinks the button 3 px; the mark prints where it lands.
      const box = seat ? { ...seat, x: seat.x + 3, y: seat.y + 3 } : { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
      gsap.set(stamp, { left: box.x + box.w / 2, top: box.y + box.h / 2, xPercent: -50, yPercent: -50, rotate: 0 });
      printMarkIn(tl, stamp, T.close, HANDOFF_STAMP_S);
    }
    // The mark leaves with its button (introFc r18: it floated, position: fixed, over the shut
    // paper and the /app skeleton once the card or band it labelled had gone). Its full-viewport
    // layer takes what the button's own layer takes at the close.
    const mark = markRef.current;
    const leaves = mark ? markLeaves(from) : null;
    // 0.12: the window closes to the slot line, and the cards on the paper go with it.
    tl.call(() => {
      html.setAttribute(HANDOFF_ATTR, '1');
      engine.tweenTo('slot', { dur: 0.45, ease: 'toss' });
      if (mark && leaves?.kind === 'band') {
        // The band feeds down by its own height + 2 px on HO_BAND_FEED; so does the mark.
        mark.style.transition = HO_BAND_FEED;
        mark.style.transform = `translate3d(0, ${(leaves.el.getBoundingClientRect().height + 2).toFixed(1)}px, 0)`;
      } else if (mark && leaves?.kind === 'hero') {
        mark.style.transition = `opacity ${HO_FADE_S}s linear`;
        mark.style.opacity = '0';
      }
    }, undefined, T.close);
    // The card's layer is full-viewport (position: fixed; inset: 0), as the mark's is, so its
    // computed clip (the window's four edges, never above the gutter) IS the mark's, every frame,
    // until the window is shut; then the mark is gone with the card. Read on the ticker AFTER the
    // timelines have rendered (a listener added now runs after GSAP's root update), so the mark
    // takes the edges the window wrote on this frame, not the last one. Not left on the card's
    // last clip: the teardown hands the window's edges back to their defaults, and a mark still
    // following them reprinted half of itself at +800 ms (measured).
    const follow = mark && leaves?.kind === 'card'
      ? () => { mark.style.clipPath = getComputedStyle(leaves.el).clipPath; }
      : null;
    if (follow && mark) {
      tl.call(() => { follow(); gsap.ticker.add(follow); }, undefined, T.close);
      tl.call(() => { gsap.ticker.remove(follow); mark.style.visibility = 'hidden'; }, undefined, T.teardown);
    }
    // The flow (the plies with their stub tabs, the footer) stays seated: it is paper over the
    // shut window, and the sheet feeds down over it at 0.72 like over everything else. Dropping
    // it uncovered the window's last WebGL frame for 100–200 ms. The FAQ tab used to be left alone
    // over the shut paper because the teardown's trigger kill REVERTED each ply's form to y 100 %
    // under its clip while its stub stayed; the teardown now kills them with kill(false), so every
    // tab stays with its section until the sheet covers both (ERRATA 2026-12-04 22:20).
    // 0.45: the slit types, in ink, just under the slot line.
    const slit = slitRef.current;
    if (slit) {
      const text = HANDOFF.slit;
      const o = { n: 0 };
      // The slit types under the slot line only where that line is on screen: pressed from the
      // plies or the footer, the flow's paper covers the shut window, and the words printed over
      // the FAQ rows or the small print instead (introO r6, measured at 1024 × 768 from the end).
      let shown = true;
      tl.call(() => {
        const h = engine.hole();
        const y = Math.round(h.y + h.height / 2 + 12);
        const flow = document.querySelector<HTMLElement>('[data-r-flow]');
        shown = !flow || flow.getBoundingClientRect().top > y;
        slit.style.top = `${y}px`;
        if (shown) slit.style.opacity = '1';
      }, undefined, T.slit);
      tl.to(o, {
        n: text.length, duration: Math.min(0.38, 0.02 * text.length), ease: `steps(${text.length})`,
        onUpdate: () => { if (shown) slit.textContent = text.slice(0, Math.round(o.n)); },
      }, T.slit);
    }
    // 0.57: shut. Tear down what the shut window hides.
    tl.call(() => cbs.current.onTeardown(), undefined, T.teardown);
    // 0.72: the receipt feeds down over everything, already printed.
    const sheet = sheetRef.current;
    if (sheet) {
      const grain = grainTile();
      if (grain) sheet.style.setProperty('--ho-grain', `url(${grain})`);
      tl.set(sheet, { visibility: 'visible' }, T.feed);
      tl.fromTo(sheet, { yPercent: -100 }, {
        yPercent: 0,
        duration: HANDOFF_FEED_S,
        ease: easeOf('feed12'),
        // Landed: the sheet leaves its compositor layer and paints as /app paints (ERRATA
        // 2026-12-04 19:45). Kept on a `will-change: transform` layer at translate 0, its strip
        // rasterised softer than /app's at dpr 1 (1440 × 900 @1: 6.2 % of the nav band's pixels
        // differed, the wordmark 11.1 %), so the frames sharpened at the swap.
        onComplete: () => {
          gsap.set(sheet, { clearProps: 'transform' });
          sheet.setAttribute('data-landed', '');
        },
      }, T.feed);
    }
    if (slit) tl.set(slit, { opacity: 0 }, T.push);
    // 1.22: the sheet covers the viewport; the flags, then the push.
    tl.call(() => {
      writeFlags(V);
      router.push('/app');
    }, undefined, T.push);

    return () => {
      tl.kill();
      if (follow) gsap.ticker.remove(follow);
      if (lifted.length) gsap.set(lifted, { clearProps: 'opacity' });
      if (mark) for (const k of ['transition', 'transform', 'opacity', 'clipPath', 'visibility'] as const) mark.style[k] = '';
      html.removeAttribute(HANDOFF_ATTR);
    };
  }, [from, engine, reduced, router]);

  if (!from) return null;

  const host: CSSProperties = { position: 'fixed', inset: 0, zIndex: 80, pointerEvents: 'auto' };
  return (
    <div ref={rootRef} className="r-handoff" style={host} aria-live="polite" data-r-handoff="">
      <div ref={markRef} className="r-ho-mark" style={MARK_LAYER} aria-hidden="true">
        <div
          ref={stampRef}
          style={{
            position: 'fixed', opacity: 0, padding: '2px 12px', border: '3px solid var(--r-stamp-violet, #443493)',
            color: 'var(--r-stamp-violet, #443493)', fontFamily: 'var(--font-stencil)', fontSize: 'var(--r-fs-stamp, 40px)',
            lineHeight: 1, letterSpacing: '0.04em', mixBlendMode: 'multiply', pointerEvents: 'none', zIndex: 2,
          }}
        >
          {HANDOFF.stamp}
        </div>
      </div>
      <div ref={slitRef} style={SLIT_STYLE} />
      <style href="rcpt-handoff" precedence="rcpt-intro">{SHEET_CSS}</style>
      <div ref={sheetRef} className="r-ho-sheet" style={SHEET_VARS} aria-hidden="true" inert data-r-ho-sheet="">
        <div className="r-ho-nav">
          <div className="r-ho-nav-in">
            <span className="r-ho-brand">
              <Glyph name="logo" size={NAV.logoGlyph} />
              <span className="r-ho-word">{NAV_COPY.brand}</span>
            </span>
            {/* /app's two CTAs as /app prints them — the same PaperButtons, labels and icon cells
                (Nav.tsx: the disconnected ConnectButton, then Post a call) — so nothing prints in at
                the swap. The sheet is inert: nothing in it takes focus or a click. */}
            <span className="r-ho-ctas">
              <span className="r-ho-conn"><PaperButton label={APP_CTA.connect} icon="wallet" variant="secondary" scale="app" /></span>
              <PaperButton label={APP_CTA.post} href="/new" scale="app" className="r-ho-cta" />
            </span>
            <span className="r-ho-menu"><Glyph name="menu" size={20} /></span>
          </div>
        </div>
        <div className="r-ho-body">
          <div className="r-ho-grid">
            <LoadingSlot variant="cards" count={3} />
          </div>
        </div>
      </div>
    </div>
  );
}

interface Box { x: number; y: number; w: number; h: number }

/**
 * Where `OPENING` prints: the pressed button's label cell (the icon cell keeps its glyph), else
 * the pressed element when it is control-sized; null for the body or a page-sized element, which
 * print it at full size in the middle of the viewport.
 */
function seatOpening(from: HTMLElement, label: HTMLElement | null): Box | null {
  const r = (label ?? from).getBoundingClientRect();
  if (from === document.body || r.width < 24 || r.height < 12 || r.width > window.innerWidth * 0.6 || r.height > 160) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/**
 * Size the mark to its seat: the stencil steps down from `--r-fs-stamp` until the boxed word sits
 * inside the cell with 3 px of the cell's paper around it (never under 10 px). Unseated, it keeps
 * the full size and centres on the viewport.
 */
function fitOpening(stamp: HTMLElement, seat: Box | null): void {
  stamp.style.fontSize = '';
  stamp.style.borderWidth = '';
  stamp.style.padding = '';
  if (!seat) return;
  const full = parseFloat(getComputedStyle(stamp).fontSize) || 40;
  let fs = full;
  for (let i = 0; i < 4; i += 1) {
    const k = fs / full;
    stamp.style.fontSize = `${fs}px`;
    stamp.style.borderWidth = `${k < 0.7 ? 2 : 3}px`;
    stamp.style.padding = `${Math.max(1, Math.round(2 * k))}px ${Math.max(5, Math.round(12 * k))}px`;
    const fit = Math.min(1, (seat.w - 6) / stamp.offsetWidth, (seat.h - 6) / stamp.offsetHeight);
    if (fit >= 0.995) break;
    fs = Math.max(10, Math.floor(fs * fit * 10) / 10);
    if (fs === 10) break;
  }
}

/** Wire a document-level, capture-phase click delegate for every hand-off control. */
export function delegateHandoff(start: (el: HTMLElement) => void): () => void {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target as Element | null;
    const host = t?.closest?.('[data-rcpt-handoff]');
    if (!host) return;
    const el = (t?.closest?.('a,button') as HTMLElement | null) ?? (host as HTMLElement);
    e.preventDefault();
    e.stopPropagation();
    start(el);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
