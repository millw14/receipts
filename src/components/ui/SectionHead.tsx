import type { ReactNode } from "react";
import "./ui.css";

/**
 * ui/SectionHead.tsx (DESIGN §6, §8.2). Owner `app1`.
 *
 * The `label-idx` hand ring round the index, a Doto title, and a hand-ruled
 * line under the pair. `idx` keeps its letter/number API — `"01"`, `"R"`,
 * `"V"` — and only the rendering changed: the ring is the bracket now, so the
 * pre-flip `{…}` braces are not printed.
 *
 * A trailing sentence period is the §7.13 substituted dot (`.r-dp`), never a
 * Doto `.` glyph: no raw Doto text may contain `.` or `%`.
 */
export function SectionHead({
  idx,
  title,
  right,
  className = "",
  as: H = "h2",
}: {
  idx: string;
  title: string;
  right?: ReactNode;
  className?: string;
  /** `h1` where the head is the page's title, as on /new (A11Y-11). */
  as?: "h1" | "h2";
}) {
  const period = title.endsWith(".");
  const words = period ? title.slice(0, -1) : title;
  return (
    <div className={`r-shead ${className}`}>
      <div className="r-shead-row">
        <H className="r-shead-title">
          <span className="label-idx" aria-hidden="true">
            {idx}
          </span>
          <span className="r-shead-text">
            {words}
            {period ? <span className="r-dp" aria-hidden="true" /> : null}
          </span>
        </H>
        {right ? <div className="label r-shead-right">{right}</div> : null}
      </div>
      {/* Ruled by hand: one pen line with a little drift in it, drawn on. */}
      <svg className="r-shead-rule" viewBox="0 0 1000 6" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M1 3.4C140 2.6 300 4.1 470 3.1S760 2.5 999 3.6"
            fill="none"
          stroke="currentColor"
          strokeWidth={1.25}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/** A `--r-paper-hi` sheet with `--r-sh-2` (§8.2). */
export function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`r-frame ${className}`}>{children}</div>;
}
