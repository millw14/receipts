'use client';
/**
 * src/intro/StillsFallback.tsx — the world as pre-rendered stills. Owner `mobile`. DESIGN §9.2.
 *
 * WHEN. The reduced-motion path and the low-end path (`gate.ts`): WebGL never boots, or was
 * torn down. One fixed, full-viewport `<picture>` stands where the canvas would be, under
 * the PaperWindow and the bands, and shows one still per chapter of the REDUCED ladder
 * (§9.2's table: H K0, B1 K1 … Aerial K6, Spike K7 — 4.6 V).
 *
 * WHICH FILE. Chosen by ASPECT, on either artboard (ERRATA 2026-12-03 19:02), and by the
 * browser with no script, so the first still paints before hydration:
 *   landscape (w > h) → K*-d  (1920 × 1080)  one `<source media="(orientation: landscape)">`
 *   portrait  (w ≤ h) → M*-m  (780 × 1688)   the `<img>` itself
 * The M stills are art-directed for a portrait phone; under `object-fit: cover` in landscape
 * their subject sat off-centre, and the K stills are already framed for landscape. So a phone
 * held sideways, a narrowed desktop window and an iPad in landscape take K*-d, and a portrait
 * window on the desktop artboard takes M*-m. `keys` names DESKTOP keys in ladder order.
 *
 * THE SWAP. On a chapter change (`Director.onChapter`, which runs outside the frame phase)
 * the layer blinks — opacity only, 0.075 s out + 0.075 s in = **0.15 s** under reduced
 * motion; 0.175 s on `toss` + 0.175 s on `ink` = 0.35 s on the low path, the same length
 * as the window's shutter blink — and the sources are re-pointed while it is dark. The
 * blink is the Web Animations API, so there is no rAF of our own, and the swap is
 * imperative DOM, so a chapter change costs **0 React commits** (§3.6: ≤ 8 for the whole
 * reduced page). The next and previous stills are decoded ahead so the dark half never
 * waits on the network.
 *
 * THE PAPER POINT. `onSwap` fires once per blink, at the dark instant, right after the sources
 * are re-pointed — the one moment nothing of either still is on screen. Anything else that
 * changes with the chapter on this path (the window's state, §3.1) belongs there, so the
 * reader sees ONE cut, not a window that jumps over a still that is still fully visible.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createLadder } from '@/stage/timeline/ladder';
import type { ChapterId, KeyId } from '@/stage/types';
import { getDirector } from './director';
import { LANDSCAPE_MQ, SHORT_LANDSCAPE_MQ, stillUrl, type StillsMode } from './gate';

export interface StillsFallbackProps {
  mode: StillsMode;
  /** Desktop keys, one per chapter of the reduced ladder, in order (§9.2). */
  keys: KeyId[];
  /**
   * Called at the blink's paper point (opacity 0, sources just re-pointed) with the chapter
   * the new still belongs to. Read through a ref: changing it never re-runs the effect.
   */
  onSwap?: (chapter: ChapterId, key: KeyId) => void;
}

/** §9.2: the reduced blink is 0.15 s of opacity; the low path keeps the 0.35 s shutter. */
export const STILL_BLINK_S: Record<StillsMode, number> = { reduced: 0.15, low: 0.35 };
const EASE: Record<StillsMode, [string, string]> = {
  reduced: ['linear', 'linear'],
  low: ['cubic-bezier(.7, 0, .84, .3)', 'cubic-bezier(.12, .55, .25, 1)'],
};

function sourcesFor(key: KeyId): Array<{ media: string; srcSet: string }> {
  return [{ media: LANDSCAPE_MQ, srcSet: stillUrl(key, 'landscape') }];
}

/**
 * The one file the browser will pick for `key` right now — for decode-ahead. It asks the
 * SAME media query the `<source>` row carries, so what is decoded ahead is what is shown.
 */
function currentUrl(key: KeyId): string {
  return stillUrl(key, window.matchMedia(LANDSCAPE_MQ).matches ? 'landscape' : 'portrait');
}

export function StillsFallback({ mode, keys, onSwap }: StillsFallbackProps) {
  const layer = useRef<HTMLDivElement | null>(null);
  const picture = useRef<HTMLPictureElement | null>(null);
  const swapRef = useRef(onSwap);
  useLayoutEffect(() => { swapRef.current = onSwap; });
  const first = keys[0] ?? 'K0';

  useEffect(() => {
    const el = layer.current;
    const pic = picture.current;
    if (!el || !pic) return undefined;
    const img = pic.querySelector('img');
    const sources = Array.from(pic.querySelectorAll('source'));
    if (!img) return undefined;

    const ladder = createLadder('reduced');
    const order: ChapterId[] = ladder.chapters.map((c) => c.id);
    const keyOf = (ch: ChapterId): KeyId => keys[Math.max(0, order.indexOf(ch))] ?? first;

    const half = (STILL_BLINK_S[mode] / 2) * 1000;
    const [outEase, inEase] = EASE[mode];
    let shown: KeyId = first;
    let want: KeyId = first;
    let wantCh: ChapterId = order[0] ?? 'H';
    let running: Animation | null = null;
    const warm = new Map<string, HTMLImageElement>();

    const decodeAhead = (k: KeyId) => {
      const url = currentUrl(k);
      if (warm.has(url)) return;
      const im = new Image();
      im.decoding = 'async';
      im.src = url;
      warm.set(url, im);
      im.decode().catch(() => { /* a missing still shows the paper behind it; nothing to do */ });
    };
    const warmAround = (k: KeyId) => {
      const i = keys.indexOf(k);
      if (i >= 0) {
        if (keys[i + 1]) decodeAhead(keys[i + 1]);
        if (keys[i - 1]) decodeAhead(keys[i - 1]);
      }
    };

    const point = (k: KeyId) => {
      const rows = sourcesFor(k);
      sources.forEach((s, i) => { if (rows[i]) s.srcset = rows[i].srcSet; });
      img.src = stillUrl(k, 'portrait');
      el.dataset.still = k;
      shown = k;
    };

    const blinkTo = () => {
      if (running) return; // the in-flight blink re-reads `want` when it lands
      el.dataset.blink = '1';
      const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: half, easing: outEase, fill: 'forwards' });
      running = out;
      const fadeIn = () => {
        const inn = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: half, easing: inEase, fill: 'forwards' });
        running = inn;
        inn.onfinish = () => {
          out.cancel();
          inn.cancel();
          running = null;
          delete el.dataset.blink;
          warmAround(shown);
          if (want !== shown) blinkTo();
        };
      };
      out.onfinish = () => {
        point(want);
        swapRef.current?.(wantCh, want);
        // Decoded ahead (the usual case): open in the same task, so the dark half is
        // exactly `half`. Not yet decoded (a jump past the neighbours): wait for it.
        const pending = warm.get(currentUrl(want));
        if (!pending || (pending.complete && pending.naturalWidth > 0)) fadeIn();
        else void pending.decode().catch(() => undefined).then(fadeIn);
      };
    };

    warmAround(first);
    const off = getDirector().onChapter((ch) => {
      wantCh = ch;
      want = keyOf(ch);
      if (want !== shown) blinkTo();
    });
    return () => {
      off();
      running?.cancel();
      el.getAnimations().forEach((a) => a.cancel());
    };
  }, [mode, keys, first]);

  return (
    <div ref={layer} className="sf" data-r-stills={mode} data-still={first} aria-hidden="true">
      <style href="rcpt-stills" precedence="medium">{STILLS_CSS}</style>
      <picture ref={picture}>
        {sourcesFor(first).map((s) => <source key={s.media} media={s.media} srcSet={s.srcSet} />)}
        <img src={stillUrl(first, 'portrait')} alt="" decoding="async" fetchPriority="high" />
      </picture>
    </div>
  );
}

const STILLS_CSS = `
.sf {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--r-paper);
}
.sf picture, .sf img {
  display: block;
  width: 100%;
  height: 100%;
}
.sf img { object-fit: cover; object-position: 50% 50%; }
/* A short portrait phone (360 x 640, 375 x 667) crops ~140 px of the 780 x 1688 still. Centred,
   M3's board numerals and M5's RECEIPTS header rode up under the HUD chips (art pass 2026-12-05
   22:45 (c)): those two crop from the foot instead. \`data-still\` is re-pointed at the blink's dark
   instant, so the framing changes with the still, never on screen. */
@media (orientation: portrait) and (max-height: 700px) {
  .sf[data-still="K3"] img { object-position: 50% 0%; }
  .sf[data-still="K5"] img { object-position: 50% 20%; }
}
/* The framings below move the PICTURE inside the layer (object-position, the image's offset in its
   box), never the box: a translated <img> takes its object-fit clip with it, and on a desktop a box
   moved left uncovered the hole's right edge. \`data-still\` is re-pointed at the blink's dark
   instant, so a framing changes with its still, never on screen.

   K4's chart (K4-d: the poles at x 740 and 1810 of 1920, the touch, the hatched post-touch candles
   and the ring at x 1790, y 500–835 of 1080). Cover-fit on a viewport narrower than 16 : 9 crops
   the still's sides, and centred it cut the ring and the post-touch candles at the hole's right
   edge (1280 x 800, 1440 x 900; 1024 x 768 too). The still slides left so the chart is centred in
   the hole, never so far that x 1820 leaves it (desktop), nor that its right edge comes inside the
   hole (a landscape tablet, whose band also takes the chart's foot: there the still also rises, to
   centre y 500–835 between the HUD tape and the band). Height-fit, the still is 177.78vh wide. */
@media (min-width: 1240px) and (orientation: landscape) and (max-aspect-ratio: 1599/900) {
  .sf[data-still="K4"] img { object-position: calc(50% + min(15vw - 30.09vh, 46.67vw - 79.63vh - 2px)) 50%; }
}
@media (max-width: 1239.98px) and (orientation: landscape) and (max-aspect-ratio: 1599/900) {
  .sf[data-still="K4"] img { object-position: calc(50% + max(-30.09vh, 50vw - 88.89vh - 12px)) calc(52px - 33.37vh); }
}
/* A phone held sideways (SHORT_LANDSCAPE_MQ, >= 16 : 9, so the still is width-fit: 56.25vw tall
   and its top sits at the offset given). The hole is ~150 px between the nav and the band, and the
   HUD tape straddles its top edge (intro.css, y 52–80). Each still rises so its subject starts just
   under the tape: K4's chart top (y 500 of 1080) at 82 px, which keeps the touch and the post-touch
   candles above the band at every width (the ring at the tape's far end reaches the band's edge
   past 2 : 1); K5's RECEIPTS header (y 150) at 86 px; K6's STOPPED OUT (y 190) at 88 px, but only
   up to 1.85 : 1 — wider, the stamp sits above the hole, hidden, and rising would push the strip
   under the band. */
@media ${SHORT_LANDSCAPE_MQ} {
  .sf[data-still="K4"] img { object-position: 50% calc(82px - 26.04vw); }
  .sf[data-still="K5"] img { object-position: 50% calc(86px - 7.81vw); }
}
@media ${SHORT_LANDSCAPE_MQ} and (max-aspect-ratio: 185/100) {
  .sf[data-still="K6"] img { object-position: 50% calc(88px - 9.9vw); }
}
`;
