"use client";
/**
 * src/design/Hand.tsx — the handwriting (DESIGN v1.1 §5.3, §6). Owner `dsys`.
 *
 * ONE FAMILY, TWO VOICES. There is one handwriting family, Nanum Pen Script.
 * The Auditor is not a second font — there is no `--r-ff-hand-2`, and Reenie
 * Beanie and Gochi Hand are cut outright and appear nowhere. His voice is four
 * measurable differences:
 *
 *             Caller                              Auditor
 *   Ink       `--r-violet` #443493                `--r-graphite` #55505E
 *   Tilt      -3deg (the -2 to -3.5 band)         +2deg
 *   Size      1.00x the role size                 0.92x
 *   Stroke    -webkit-text-stroke 0.012em         0 (a pencil that skates)
 *
 * All four are declared on `.r-hand[data-voice=...]` in `paper.css`, so the
 * comparison is readable off `getComputedStyle` rather than by eye — which is
 * what BUILD-PLAN §5's accept (2) measures on `/dev/type`.
 *
 * WORDS vs MARKS (§6). Words are Nanum Pen glyphs revealed by
 * `clip-path: inset(0 100% 0 0)` -> `inset(0 0 0 0)` at 0.06s PER GLYPH on
 * `pen`, with a 3px ink dot riding the wipe edge that fades 0.2s after the line
 * ends. Marks are `design/glyphs/Glyph.tsx` paths at 120 px/s.
 *
 * THE PEN TIP HAS NO REST STATE (ERRATA 2026-12-04 03:55). One timer starts the
 * write (`data-revealed`); the tip is then ONE CSS animation pair in
 * `paper.css` — on for the write, a 0.2 s fade, gone — so no JS timer holds it
 * up or takes it down and it cannot be left resting on the line. It is drawn
 * only when this component runs the write itself (`data-pen`): a hand whose
 * write is scroll- or state-driven (`reveal={false}`, the intro's marginalia)
 * owns its own tip, or has none. Under reduced motion the line is simply there
 * and the tip never shows (og2, 2026-12-04: the `writing` / `done` timers and
 * the `data-writing` attribute they drove are gone; the intro had stopped
 * reading them).
 */
import { useEffect, useState, type CSSProperties } from "react";
import "./paper.css";

export type HandVoice = "caller" | "auditor";

/** §6: 0.06 s per glyph, on `pen`. */
export const HAND_MS_PER_GLYPH = 60;

export interface HandProps {
  children: string;
  /** `'caller'` is the ballpoint, `'auditor'` the pencil. */
  voice?: HandVoice;
  /**
   * Run the clip-path write-on, with the pen tip. Default true. `false` paints
   * the finished line with no tip, for a caller that drives the wipe itself.
   */
  reveal?: boolean;
  /** Delay the write-on, in ms. */
  delay?: number;
  /** Override the computed duration (default `HAND_MS_PER_GLYPH` x glyphs). */
  durMs?: number;
  className?: string;
}

export function Hand({ children, voice = "caller", reveal = true, delay = 0, durMs, className }: HandProps) {
  const glyphs = [...children].length;
  const dur = durMs ?? glyphs * HAND_MS_PER_GLYPH;

  /**
   * A RUN is one write-on: a given text at a given timing. Whether it has
   * started is DERIVED from whether the run now mounted is the run the stored
   * mark belongs to, which is what lets a new text read unwritten without the
   * effect body resetting it, and `reveal: false` read written with no state at
   * all. The one write sits in a setTimeout callback, so the effect body calls
   * no setState (`react-hooks/set-state-in-effect`). Nothing times the END of
   * the write: the wipe's transition and the tip's animation both run off
   * `--r-hand-dur` in CSS, and reduced motion shortens them there.
   */
  const run = `${children}\u0000${delay}\u0000${dur}`;
  const [started, setStarted] = useState<string | null>(null);
  const revealed = !reveal || started === run;

  useEffect(() => {
    if (!reveal) return;
    const t = window.setTimeout(() => setStarted(run), delay);
    return () => window.clearTimeout(t);
  }, [run, reveal, delay]);

  return (
    <span
      className={className ? `r-hand ${className}` : "r-hand"}
      data-voice={voice}
      data-revealed={revealed ? "1" : undefined}
      data-pen={reveal ? "1" : undefined}
      style={{ "--r-hand-dur": `${dur}ms` } as CSSProperties}
    >
      <span className="r-hand-wipe">{children}</span>
      {/* The 3px ink dot that rides the wipe edge and fades 0.2s after the
          line ends (§6). It is the pen tip, so it is decorative. */}
      <span className="r-hand-tip" aria-hidden="true" />
    </span>
  );
}
