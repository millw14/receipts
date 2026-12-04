'use client';
/**
 * src/intro/Handoff.tsx — DESIGN §4.15, the intro → app hand-off. Owner `road`.
 *
 *   0.00  the pressed button sinks 3 px; the `OPENING` stamp lands (0.18 s)
 *   0.12  the paper window closes to the slot line, 0.45 s on `toss`, and every card on the
 *         paper (the beat cards with the composer, scorer and ticket they carry, the proof card,
 *         the manifesto) is swallowed with it: `html[data-r-ho]` clips them to the window's
 *         top and bottom edges, so they go into the slot instead of floating over shut paper
 *   0.45  `PRINTING YOUR TAPE…` types into the slit, 0.02 s a glyph, in ink under the slot line
 *   0.57  the window is shut: nothing of the 3D is visible, so the WebGL stage, Lenis and every
 *         ScrollTrigger are torn down here (the teardown accept runs 50 ms after the push and
 *         must not depend on how long `/app` takes to arrive)
 *   0.72  a full-viewport receipt feeds down, 0.5 s on `feed(12)`, carrying the `NAV` header at
 *         the real nav's pixels (one shared constant, tokens.ts) — the logo mark, the wordmark
 *         and the CTA's frame — and the slit's line, so no frame of the feed is a blank sheet
 *   1.22  the sheet covers the viewport; `sessionStorage[RETURN_KEY] = V`,
 *         `sessionStorage[HANDOFF_KEY] = '1'`, `router.push('/app')`
 *
 * The push waits for the feed to land (§4.15 tables it at 1.05 with the real header at 1.25):
 * with `/app` prefetched the route commits within a frame or two of the push, and a push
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
import { HANDOFF, NAV_COPY } from '@/intro/copy';
import { easeOf } from '@/intro/eases';
import type { PaperWindowEngine } from '@/intro/paperWindow';

export const HANDOFF_T = { stamp: 0, close: 0.12, slit: 0.45, teardown: 0.57, feed: 0.72, push: 1.22 } as const;
/** §4.15: the receipt feeds for 0.5 s on `feed(12)`; the push lands on its last frame. */
export const HANDOFF_FEED_S = HANDOFF_T.push - HANDOFF_T.feed;
/** The attribute that swallows the paper's cards into the slot (IntroExperience's ROOT_CSS). */
export const HANDOFF_ATTR = 'data-r-ho';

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

/** The serrated bottom edge of the skeleton header: NAV.serration's 8 px period, 4 px depth. */
function serration(w: number): string {
  const { period, depth } = NAV.serration;
  let d = `M0 0H${w}V${NAV.h}`;
  for (let x = w; x > 0; x -= period) d += `L${Math.max(x - period / 2, 0)} ${NAV.h + depth}L${Math.max(x - period, 0)} ${NAV.h}`;
  return `${d}Z`;
}

const SLIT_STYLE: CSSProperties = {
  position: 'fixed', left: 0, right: 0, top: '50%', textAlign: 'center', opacity: 0,
  fontFamily: 'var(--r-ff-mono), ui-monospace, monospace', fontSize: 'var(--r-fs-label, 13px)',
  color: 'var(--r-ink-2, #4A4453)', letterSpacing: '0.08em', pointerEvents: 'none', zIndex: 3,
  whiteSpace: 'pre',
};

export function Handoff({ from, engine, reduced, readV, onTeardown }: HandoffProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stampRef = useRef<HTMLDivElement | null>(null);
  const slitRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const fired = useRef<HTMLElement | null>(null);
  const cbs = useRef({ readV, onTeardown });
  useEffect(() => { cbs.current = { readV, onTeardown }; });

  // Prefetch: after 4 s idle (§4.15). The press prefetches again, which is a no-op when warm.
  useEffect(() => {
    const t = window.setTimeout(() => router.prefetch('/app'), 4000);
    return () => window.clearTimeout(t);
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
    // 0.00: the press. The element sinks; the stamp lands over it.
    tl.to(from, { x: 3, y: 3, duration: 0.12, ease: 'none' }, T.stamp);
    const r = from.getBoundingClientRect();
    const stamp = stampRef.current;
    if (stamp) {
      gsap.set(stamp, { left: r.left + r.width / 2, top: r.top + r.height / 2, xPercent: -50, yPercent: -50, rotate: -6 });
      tl.fromTo(stamp, { opacity: 0, scale: 1.35 }, { opacity: 1, scale: 1, duration: 0.18, ease: easeOf('slam') }, T.stamp + 0.12);
    }
    // 0.12: the window closes to the slot line, and the cards on the paper go with it.
    tl.call(() => {
      html.setAttribute(HANDOFF_ATTR, '1');
      engine.tweenTo('slot', { dur: 0.45, ease: 'toss' });
    }, undefined, T.close);
    // 0.45: the slit types, in ink, just under the slot line.
    const slit = slitRef.current;
    if (slit) {
      const text = HANDOFF.slit;
      const o = { n: 0 };
      tl.call(() => {
        const h = engine.hole();
        slit.style.top = `${Math.round(h.y + h.height / 2 + 12)}px`;
      }, undefined, T.slit);
      tl.set(slit, { opacity: 1 }, T.slit);
      tl.to(o, {
        n: text.length, duration: Math.min(0.38, 0.02 * text.length), ease: `steps(${text.length})`,
        onUpdate: () => { slit.textContent = text.slice(0, Math.round(o.n)); },
      }, T.slit);
    }
    // 0.57: shut. Tear down what the shut window hides.
    tl.call(() => cbs.current.onTeardown(), undefined, T.teardown);
    // 0.72: the receipt feeds down over everything, already printed.
    const sheet = sheetRef.current;
    if (sheet) {
      tl.set(sheet, { visibility: 'visible' }, T.feed);
      tl.fromTo(sheet, { yPercent: -100 }, { yPercent: 0, duration: HANDOFF_FEED_S, ease: easeOf('feed12') }, T.feed);
    }
    if (slit) tl.set(slit, { opacity: 0 }, T.push);
    // 1.22: the sheet covers the viewport; the flags, then the push.
    tl.call(() => {
      writeFlags(V);
      router.push('/app');
    }, undefined, T.push);

    return () => {
      tl.kill();
      html.removeAttribute(HANDOFF_ATTR);
    };
  }, [from, engine, reduced, router]);

  if (!from) return null;

  const pad = NAV.padX;
  const host: CSSProperties = { position: 'fixed', inset: 0, zIndex: 80, pointerEvents: 'auto' };
  return (
    <div ref={rootRef} className="r-handoff" style={host} aria-live="polite" data-r-handoff="">
      <div
        ref={stampRef}
        aria-hidden="true"
        style={{
          position: 'fixed', opacity: 0, padding: '2px 12px', border: '3px solid var(--r-stamp-violet, #443493)',
          color: 'var(--r-stamp-violet, #443493)', fontFamily: 'var(--font-stencil)', fontSize: 'var(--r-fs-stamp, 40px)',
          lineHeight: 1, letterSpacing: '0.04em', mixBlendMode: 'multiply', pointerEvents: 'none', zIndex: 2,
        }}
      >
        {HANDOFF.stamp}
      </div>
      <div ref={slitRef} style={SLIT_STYLE} />
      <div
        ref={sheetRef}
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, background: 'var(--r-paper-hi, #FAF9F4)', visibility: 'hidden', zIndex: 4,
          willChange: 'transform', boxShadow: '0 4px 0 rgb(34 29 43 / .10)',
        }}
      >
        <svg
          width="100%" height={NAV.h + NAV.serration.depth} style={{ position: 'absolute', top: 0, left: 0, overflow: 'visible' }}
          viewBox={`0 0 1440 ${NAV.h + NAV.serration.depth}`} preserveAspectRatio="none"
        >
          <path d={serration(1440)} fill="var(--r-paper, #ECEAE4)" stroke="var(--r-hair, rgb(34 29 43 / .14))" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        <div
          style={{
            position: 'relative', height: NAV.h, maxWidth: NAV.maxW, margin: '0 auto', padding: `0 ${pad}px`,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--r-ink, #221D2B)',
          }}
        >
          <span style={{ width: NAV.logoW, display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <Glyph name="logo" size={NAV.logoGlyph} />
            <span
              style={{
                fontFamily: 'var(--r-ff-doto), ui-monospace, monospace', fontSize: NAV.brandSize, lineHeight: 1,
                fontWeight: 850, fontVariationSettings: '"ROND" 40', whiteSpace: 'nowrap',
              }}
            >
              {NAV_COPY.brand}
            </span>
          </span>
          <span
            style={{
              width: NAV.ctaW, height: NAV.ctaH, boxSizing: 'border-box', border: '1px solid var(--r-ink, #221D2B)',
              boxShadow: '3px 3px 0 rgb(34 29 43 / .12)', background: 'var(--r-paper-hi, #FAF9F4)',
            }}
          />
        </div>
        <div
          style={{
            position: 'absolute', left: 0, right: 0, top: '50%', display: 'flex', flexDirection: 'column', alignItems: 'center',
            gap: 14, fontFamily: 'var(--r-ff-mono), ui-monospace, monospace', fontSize: 'var(--r-fs-label, 13px)',
            letterSpacing: '0.08em', color: 'var(--r-ink-3, #655E70)',
          }}
        >
          <span style={{ width: 'min(420px, 60vw)', borderTop: '1px dashed var(--r-rule, #CFC9D8)' }} />
          <span>{HANDOFF.slit}</span>
        </div>
      </div>
    </div>
  );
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
