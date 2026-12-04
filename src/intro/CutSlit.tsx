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
 * NO PER-FRAME REACT STATE, NO CLOCK. The frame callback writes two things, change-only: `data-on`
 * on the chapter edge, and `--r-slit-p` while a cut is live. intro.css does the rest (the line's
 * fade is a clamp() of the same p; the tick is a transform of it).
 */
import { useRef } from 'react';
import type { FrameState } from '@/stage/types';
import { isCut } from './Marginalia';
import { useFrame } from './useDirector';
import './intro.css';

export interface CutSlitProps {
  /** `FEEDING PAPER` (fx/introCopy's `FEEDING`). */
  label: string;
}

export function CutSlit({ label }: CutSlitProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const on = useRef(false);
  const last = useRef('');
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
      <i className="r-slit-perf" />
      <span className="r-slit-run"><i className="r-slit-tick" /></span>
      <span className="r-slit-k">{label}</span>
    </div>
  );
}

export default CutSlit;
