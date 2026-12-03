"use client";
/**
 * src/design/glyphs/Glyph.tsx — the icon set. Owner `dsys`, Wave 1a.
 *
 * THIS IS NOT `src/components/ui/Glyph.tsx`. That file is the 5 x 5 mirrored
 * WALLET IDENTICON (`Glyph({ seed, size })`, owner `app1`) and it keeps that
 * API: giving it this glyph set would destroy every wallet seal in the product
 * (DESIGN §7 preamble, §8.5). The two files share a basename and nothing else —
 * different directory, different props, different purpose — and no file imports
 * both. `decisions.md` R6-19 and R7-12 settled the naming; neither is renamed.
 *
 * Exports `Glyph` and `GlyphName`, and deliberately NOT `Mark`.
 *
 * `GlyphName` is both a type and a value. The type is the union every consumer
 * narrows against; the value is `GLYPH_NAMES`, the frozen list, so a name
 * arriving at runtime is checked against one source rather than a copy. That
 * also makes the pair greppable from the module namespace, which is what
 * BUILD-PLAN §5's Wave 1a accept reads.
 *
 * React + CSS only (BUILD-PLAN §1 rule 5): the draw-on is WAAPI, not gsap.
 */
import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import {
  GLYPH_CAPS,
  GLYPH_GROUP,
  GLYPH_JOINS,
  GLYPH_NAMES,
  GLYPH_PATHS,
  GLYPH_STROKE,
  GLYPH_VIEWBOX,
  MARK_DRAW_PX_PER_S,
  type GlyphName as GlyphNameT,
} from "./paths";
import "../paper.css";

export type GlyphName = GlyphNameT;

/** The runtime half of `GlyphName`: every valid name, in DESIGN §6's order. */
export const GlyphName: readonly GlyphNameT[] = GLYPH_NAMES;

/**
 * The §6 draw cap. DESIGN §6 draws hand marks at 120 px/s along the path, and a
 * 24-grid mark is 30-45 units, so most land at 250-375 ms. The long UI marks are
 * the exception: the `logo`'s five-tooth tear edge is about 90 units, which at
 * 120 px/s is 750 ms and breaks the "draws on in <= 0.6 s" rule outright. A mark
 * past 67.2 units therefore fills this cap instead of holding the rate — the
 * rate serves the rule, not the other way round.
 */
export const GLYPH_DRAW_MS_MAX = 560;

export interface GlyphProps {
  name: GlyphNameT;
  /**
   * Rendered box. A number is px; a string is used verbatim. The default `1em`
   * is what makes a glyph drop into `.ico`'s 1em box and inherit `currentColor`
   * and the §6.1 caps from the CSS alias (DESIGN §8.0).
   */
  size?: number | string;
  /** Accessible name. Omit for a decorative mark: it then renders `aria-hidden`. */
  title?: string;
  /** Animate `stroke-dashoffset` 1 -> 0 on mount (§6). Default false. */
  draw?: boolean;
  /** Override the computed duration. Clamped to `GLYPH_DRAW_MS_MAX`. */
  drawMs?: number;
  /**
   * Called once the draw has genuinely finished — from the animation's `finish`
   * event, gated on `playState === 'finished'`. It is NEVER called from the
   * rejection of `anim.finished`: StrictMode's mount -> unmount -> mount cancels
   * the first animation, a cancel rejects that promise, and reporting it reads
   * every glyph back at about 2.5 ms, which passes a 600 ms gate while proving
   * nothing (BUILD-PLAN SINCE_C0 G).
   */
  onDrawn?: (name: GlyphNameT, ms: number) => void;
  className?: string;
  style?: CSSProperties;
}

export function Glyph({
  name,
  size = "1em",
  title,
  draw = false,
  drawMs,
  onDrawn,
  className,
  style,
}: GlyphProps) {
  const ref = useRef<SVGPathElement | null>(null);
  const done = useRef(false);
  const group = GLYPH_GROUP[name];
  const box = typeof size === "number" ? `${size}px` : size;

  const report = useCallback(
    (ms: number) => {
      if (done.current) return;
      done.current = true;
      onDrawn?.(name, ms);
    },
    [name, onDrawn],
  );

  useEffect(() => {
    const el = ref.current;
    if (!el || !draw) return;
    done.current = false;

    const reduced =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // `getTotalLength()` is in viewBox user units, which is the 24-grid the
    // 120 px/s rate is quoted against.
    const pathLen = typeof el.getTotalLength === "function" ? el.getTotalLength() : 40;
    const want = drawMs ?? (pathLen / MARK_DRAW_PX_PER_S) * 1000;
    const dur = reduced ? 0 : Math.min(want, GLYPH_DRAW_MS_MAX);

    const t0 = performance.now();
    if (typeof el.animate !== "function" || dur === 0) {
      el.style.strokeDashoffset = "0";
      report(performance.now() - t0);
      return;
    }

    const anim = el.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: dur,
      easing: "cubic-bezier(.45,0,.2,1)", // `pen` (§5.5): a write-on
      fill: "forwards",
    });
    const finish = () => {
      if (anim.playState !== "finished") return;
      report(performance.now() - t0);
    };
    anim.addEventListener("finish", finish);
    return () => {
      anim.removeEventListener("finish", finish);
      anim.cancel();
    };
  }, [name, draw, drawMs, report]);

  return (
    <svg
      viewBox={`0 0 ${GLYPH_VIEWBOX} ${GLYPH_VIEWBOX}`}
      width={box}
      height={box}
      className={className}
      style={{ display: "block", overflow: "visible", ...style }}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-glyph={name}
      data-group={group}
    >
      <path
        ref={ref}
        d={GLYPH_PATHS[name]}
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={GLYPH_STROKE}
        strokeLinecap={GLYPH_CAPS[group]}
        strokeLinejoin={GLYPH_JOINS[group]}
        strokeMiterlimit={group === "ui" ? 4 : undefined}
        strokeDasharray={draw ? 1 : undefined}
        strokeDashoffset={draw ? 1 : undefined}
      />
    </svg>
  );
}
