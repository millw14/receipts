'use client';
/**
 * src/intro/StillsFallback.tsx — the world as pre-rendered stills. Owner `mobile`. DESIGN §9.2.
 *
 * WHEN. The reduced-motion path and the low-end path (`gate.ts`): WebGL never boots, or was
 * torn down. One fixed, full-viewport `<picture>` stands where the canvas would be, under
 * the PaperWindow and the bands, and shows one still per chapter of the REDUCED ladder
 * (§9.2's table: H K0, B1 K1 … Aerial K6, Spike K7 — 4.6 V).
 *
 * WHICH FILE. Art direction is the browser's, not ours: four `<source media>` rows pick
 * artboard × density with no script, so the first still paints before hydration.
 *   desktop artboard (≥ 1240) · landscape → K*-d  (1920 × 1080)
 *   desktop artboard          · portrait  → K*-m  (780 × 1688)  a tablet on the desktop artboard
 *   mobile artboard           · landscape → M*-d               a desktop browser in a narrow window
 *   mobile artboard           · portrait  → M*-m               a phone
 * `keys` names DESKTOP keys in ladder order; the mobile artboard shows each one's M twin.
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
import { ARTBOARD_BREAKPOINT } from '@/stage/quality';
import { createLadder } from '@/stage/timeline/ladder';
import type { ChapterId, KeyId } from '@/stage/types';
import { getDirector } from './director';
import { artboardOf, stillKeyFor, stillUrl, type StillsMode } from './gate';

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

const DESKTOP_MQ = `(min-width: ${ARTBOARD_BREAKPOINT}px)`;

function sourcesFor(key: KeyId): Array<{ media: string; srcSet: string }> {
  const k = stillKeyFor(key, 'desktop');
  const m = stillKeyFor(key, 'mobile');
  return [
    { media: `${DESKTOP_MQ} and (orientation: landscape)`, srcSet: stillUrl(k, 'd') },
    { media: DESKTOP_MQ, srcSet: stillUrl(k, 'm') },
    { media: '(orientation: landscape)', srcSet: stillUrl(m, 'd') },
  ];
}

/** The one file the browser will pick for `key` right now — for decode-ahead. */
function currentUrl(key: KeyId): string {
  const art = artboardOf(window.innerWidth);
  const density = window.innerWidth > window.innerHeight ? 'd' : 'm';
  return stillUrl(stillKeyFor(key, art), density);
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
      img.src = stillUrl(stillKeyFor(k, 'mobile'), 'm');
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
        <img src={stillUrl(stillKeyFor(first, 'mobile'), 'm')} alt="" decoding="async" fetchPriority="high" />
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
`;
