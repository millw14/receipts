'use client';
/**
 * src/intro/CutSlit.tsx — the feed cut's slit line. Owner `road`. DESIGN §3.5, ERRATA 2026-12-04 04:33.
 *
 * "A cut keeps its 0.4 V, and the slit is never empty: it carries a one-line ink label
 * (`FEEDING PAPER`, set like the HUD) and a perforation tick that moves with scroll."
 *
 * A feed cut (4c, 5c, 7c) shuts the window to the slot line and reopens it on the next key. With
 * nothing on the shut paper it read as a failed load. This is the one line that says what is
 * happening, and the one mark that shows it is the reader doing it: the tick's x along the
 * perforation is the cut chapter's own p, so it advances exactly as far as the reader scrolls
 * and stops when they stop.
 *
 * THE LABEL AND THE TICK NEVER SHARE A RULE. The line is `[FEEDING PAPER][perforation]`: the label
 * is set at the left and the perforation is the rest of the line, so the tick runs its whole
 * 0 → 1 on dots the label does not knock out. (Centred on the perforation, the label's paper hid
 * the tick for p 0.4475 – 0.5525, which is exactly the shut phase: the one frame the line exists
 * for showed a label and no tick.)
 *
 * THE LINE NEVER SITS UNDER A HUD TAPE. The tapes ride the hole's top edge down to the slot line
 * and this line rides its bottom edge up to it, so shut they meet. On the desktop artboard they
 * share one row: the line is inset by each tape's own width (`--r-slit-tl` / `--r-slit-tr`, kept
 * by a ResizeObserver on the two tapes — a layout read when a tape changes size, never per
 * frame). On the mobile artboard the one tape is as wide as the hole, so intro.css seats the line
 * at the lower of two places, both the hole's own edges in px: 14u_m under its bottom edge, or
 * 8 px under the tape that hangs from its top edge. The line is clear of the tape at every hole
 * height, and shut it sits one row below it.
 *
 * NO PER-FRAME REACT STATE, NO CLOCK. The frame callback writes two things, change-only: `data-on`
 * on the chapter edge, and `--r-slit-p` while a cut is live. intro.css does the rest (the line's
 * fade is a clamp() of the same p; the tick is a transform of it).
 */
import { useEffect, useRef } from 'react';
import type { FrameState } from '@/stage/types';
import { isCut } from './Marginalia';
import { useFrame } from './useDirector';
import './intro.css';

export interface CutSlitProps {
  /** `FEEDING PAPER` (fx/introCopy's `FEEDING`). */
  label: string;
}

/** The custom property that carries each HUD tape's width to the slit, px. */
export const SLIT_TAPE_VAR = { L: '--r-slit-tl', R: '--r-slit-tr' } as const;

export function CutSlit({ label }: CutSlitProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const on = useRef(false);
  const last = useRef('');

  // The two HUD tapes' widths, so the line can sit between them (see the header).
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const tapes = (['L', 'R'] as const).map((side) => ({
      side,
      tape: document.querySelector<HTMLElement>(`.r-hud[data-side="${side}"] .r-hud-tape`),
      w: '',
    }));
    const write = () => {
      for (const t of tapes) {
        const w = `${(t.tape?.offsetWidth ?? 0).toFixed(1)}px`;
        if (w === t.w) continue;
        t.w = w;
        el.style.setProperty(SLIT_TAPE_VAR[t.side], w);
      }
    };
    const ro = new ResizeObserver(write);
    for (const t of tapes) if (t.tape) ro.observe(t.tape);
    write();
    return () => {
      ro.disconnect();
      for (const t of tapes) el.style.removeProperty(SLIT_TAPE_VAR[t.side]);
    };
  }, []);

  useFrame((s: FrameState) => {
    const el = ref.current;
    if (!el) return;
    const cut = isCut(s.chapter);
    if (cut !== on.current) {
      on.current = cut;
      el.dataset.on = cut ? '1' : '0';
      if (cut) el.dataset.ch = s.chapter; else delete el.dataset.ch;
    }
    if (!cut) return;
    const p = Math.min(1, Math.max(0, s.p)).toFixed(4);
    if (p === last.current) return;
    last.current = p;
    el.style.setProperty('--r-slit-p', p);
  });
  return (
    <div ref={ref} className="r-slit" data-on="0" aria-hidden="true">
      <span className="r-slit-k">{label}</span>
      <span className="r-slit-rule">
        <i className="r-slit-perf" />
        <span className="r-slit-run"><i className="r-slit-tick" /></span>
      </span>
    </div>
  );
}

export default CutSlit;
