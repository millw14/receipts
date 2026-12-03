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
 */
import { useEffect, useState, type CSSProperties } from "react";
import "./paper.css";

export type HandVoice = "caller" | "auditor";

/** idle = unwritten, writing = the wipe is running, done = the tip has dropped. */
type HandPhase = "idle" | "writing" | "done";

/** §6: 0.06 s per glyph, on `pen`. */
export const HAND_MS_PER_GLYPH = 60;

export interface HandProps {
  children: string;
  /** `'caller'` is the ballpoint, `'auditor'` the pencil. */
  voice?: HandVoice;
  /** Run the clip-path write-on. Default true. */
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
   * A RUN is one write-on: a given text at a given timing. The phase is
   * DERIVED from whether the run now mounted is the run the stored mark belongs
   * to, which is what lets a new text read `idle` without the effect body
   * resetting it and `reveal: false` read `done` with no state at all. Both
   * writes sit in setTimeout callbacks, so the effect body calls no setState
   * (`react-hooks/set-state-in-effect`).
   */
  const run = `${children}\u0000${delay}\u0000${dur}`;
  const [mark, setMark] = useState<{ run: string; phase: HandPhase } | null>(null);
  const phase: HandPhase = !reveal ? "done" : mark?.run === run ? mark.phase : "idle";

  useEffect(() => {
    if (!reveal) return;
    const reduced =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduced ? 0 : dur;
    const t = [
      window.setTimeout(() => setMark({ run, phase: "writing" }), delay),
      // The pen tip fades 0.2s AFTER the line ends (§6), so `done` is what drops it.
      window.setTimeout(() => setMark({ run, phase: "done" }), delay + ms + 16),
    ];
    return () => {
      t.forEach((id) => window.clearTimeout(id));
    };
  }, [run, reveal, delay, dur]);

  return (
    <span
      className={className ? `r-hand ${className}` : "r-hand"}
      data-voice={voice}
      data-revealed={phase === "done" || phase === "writing" ? "1" : undefined}
      data-writing={phase === "writing" ? "1" : undefined}
      style={{ "--r-hand-dur": `${dur}ms` } as CSSProperties}
    >
      <span className="r-hand-wipe">{children}</span>
      {/* The 3px ink dot that rides the wipe edge and fades 0.2s after the
          line ends (§6). It is the pen tip, so it is decorative. */}
      <span className="r-hand-tip" aria-hidden="true" />
    </span>
  );
}
