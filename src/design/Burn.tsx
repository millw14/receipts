"use client";
/**
 * src/design/Burn.tsx — the Doto burn-in (DESIGN v1.1 §5.6 item 3). Owner `dsys`.
 *
 * Doto text burns on entry, from `--r-preheat` at `wght 120` to the §5.3
 * weight-by-size target over 0.4s, per glyph on the `glyphBurn` stagger of
 * 0.05s. Live ticks re-burn ONLY the changed glyphs. Where burn is too subtle
 * (below 24px) changed glyphs roll as an odometer instead — that half lives in
 * `DotoNum`, because below 18px a numeral is not Doto at all (§7.13) and a
 * number is the only thing in the product that ticks.
 *
 * This component is the burn for Doto TEXT: the hero and beat titles, the
 * footer title, the loader's header, the manifesto's rule dots. `DotoNum` burns
 * its own digit spans through the same two declarations in `paper.css`, so the
 * two never drift.
 *
 * React + CSS only (BUILD-PLAN §1 rule 5): the burn is a CSS transition on
 * `font-weight` and `color`, with the pre-state carried by one attribute.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { dotoWeight } from "./DotoNum";
import "./paper.css";

/** §5.5: the glyph-burn stagger. */
export const BURN_STAGGER_S = 0.05;
/** §5.6 item 3: the burn itself. */
export const BURN_DUR_S = 0.4;
/** §5.6 item 3: the pre-burn weight. */
export const BURN_FROM_WGHT = 120;

export interface BurnProps {
  children: string;
  /**
   * px in the app, u in the intro. It picks the §5.3 weight-by-size target —
   * 850 at 18-31, 820 at 32-63, 760 at >= 64 — and is NOT applied as a
   * font-size: the caller sets the size from its `--r-fs-*` role, because a
   * role's size is a `max()` of a u expression and a px floor and cannot be
   * reduced to one number here.
   */
  size: number;
  /**
   * The ROND axis. 0 everywhere but the two roles §5.3 rounds: the nav wordmark
   * and the hero title. (Phrased around the axis name so this comment is not
   * counted by BUILD-PLAN §5's `grep -rn "ROND. 40" src/` call-site census.)
   */
  rond?: 0 | 40;
  /** Run the burn. Default true. */
  burn?: boolean;
  /** Delay the first glyph, in seconds. */
  delay?: number;
  className?: string;
  style?: CSSProperties;
  /** `'h1'`-style tags for a title; defaults to a `<span>`. */
  as?: "span" | "div" | "h1" | "h2" | "h3";
}

export function Burn({
  children,
  size,
  rond = 0,
  burn = true,
  delay = 0,
  className,
  style,
  as: Tag = "span",
}: BurnProps) {
  const [lit, setLit] = useState(!burn);
  const shown = useRef<string | null>(null);

  useEffect(() => {
    if (!burn) {
      setLit(true);
      return;
    }
    // Re-burn only after the text actually changed: a re-render with the same
    // string must not re-run the burn, or a live tape flickers every poll.
    if (shown.current === children) return;
    shown.current = children;
    setLit(false);
    const id = requestAnimationFrame(() => setLit(true));
    return () => cancelAnimationFrame(id);
  }, [children, burn]);

  const chars = [...children];

  return (
    <Tag
      className={className ? `r-burn ${className}` : "r-burn"}
      data-burn={burn ? (lit ? "on" : "pre") : undefined}
      style={{
        fontWeight: dotoWeight(size),
        fontVariationSettings: `"ROND" ${rond}`,
        ...style,
      }}
    >
      {chars.map((ch, i) => (
        <span
          key={`${i}-${ch}`}
          className="r-burn-g"
          style={{ transitionDelay: `${(delay + i * BURN_STAGGER_S).toFixed(3)}s` }}
        >
          {/* A space has no ink to burn, but it must still take its turn in the
              stagger so the glyph rhythm does not compress across a word gap. */}
          {ch === " " ? " " : ch}
        </span>
      ))}
    </Tag>
  );
}
