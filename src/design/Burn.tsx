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
 * GLYPH POLICY. Its children are Doto glyphs, so §7.13's ban on a raw Doto `.`
 * or `%` applies to them exactly as it applies to a numeral, and `assertDotoText`
 * (the guard `DotoNum` uses) enforces it in development. A title's stop is a
 * `.r-dp` span composed BESIDE the burn, per DESIGN §4.4.
 *
 * React + CSS only (BUILD-PLAN §1 rule 5): the burn is a CSS transition on
 * `font-weight` and `color`, with the pre-state carried by one attribute.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { assertDotoText, dotoWeight } from "./DotoNum";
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
   * counted by BUILD-PLAN §5's call-site census, which greps `src/` for the
   * axis name, any one character, a space and 40.)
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
  /**
   * `lit` is DERIVED, never assigned from inside an effect body. `litText` is
   * the string this component has already given a pre-burn frame to, so the
   * burn is on exactly when the mounted string is that one. Two things fall out
   * of that: a re-render with the SAME text cannot re-run the burn (which is
   * what would make a live tape flicker on every poll), and a new text reads
   * `lit === false` by derivation rather than by a `setLit(false)` the effect
   * has to fire first. The only state write left is inside the rAF callback, so
   * the effect body calls none (`react-hooks/set-state-in-effect`).
   */
  const [litText, setLitText] = useState<string | null>(burn ? null : children);
  const lit = !burn || litText === children;

  useEffect(() => {
    if (!burn || litText === children) return;
    // One frame at `wght 120` before the transition starts, or there is nothing
    // to transition FROM and the text simply appears at its target weight.
    const id = requestAnimationFrame(() => setLitText(children));
    return () => cancelAnimationFrame(id);
  }, [children, burn, litText]);

  /*
   * §7.13's GLYPH POLICY, ENFORCED HERE TOO (RULED 2026-12-03).
   *
   * Until today this component had no throw of any kind, and `doto-no-dot.test.ts`
   * matched no `<Burn>` element however it was written, so the one rule §7.13
   * opens by naming — Doto draws a trailing period as a sub-baseline dot cluster —
   * was unenforced on the LARGEST type in the product: §4.3's hero title and all
   * five §4.4 beat titles render through this component. The specimen in
   * `dev/_views/dsys.tsx` shipped the artefact for exactly that reason.
   *
   * It is deliberately a throw and not a silent substitution. Substituting here
   * would duplicate the policy in a second place — the drift §7.13's single-owner
   * rule exists to prevent — and would make the source-text half of the test a
   * false-positive generator, since `<Burn>Call it.</Burn>` would then be safe.
   * One policy, one owner, and the caller composes the stop that DESIGN §4.4
   * already tells it to compose.
   *
   * The check runs AFTER the hooks on purpose: a `throw` before them is a
   * conditional hook call to `react-hooks/rules-of-hooks`, and the rule is right —
   * the path that throws must not change the hook order on the path that does not.
   */
  assertDotoText(children, "Burn");

  const chars = [...children];

  return (
    <Tag
      className={className ? `r-burn ${className}` : "r-burn"}
      data-burn={burn ? (lit ? "on" : "pre") : undefined}
      // Published so a `.r-dp` stop composed beside the title draws at THIS
      // weight's dot diameter (paper.css, ERRATA 2026-12-03 18:57).
      data-doto-wght={dotoWeight(size)}
      style={{
        fontWeight: dotoWeight(size),
        fontVariationSettings: `"ROND" ${rond}`,
        ...style,
      }}
    >
      {chars.map((ch, i) => (
        <span
          key={`${i}-${ch}`}
          // r18 A18-01: each glyph is an inline-block, and a screen reader spelled the word out
          // ("R e c e i p t s ,"). The glyphs are ink; the word is read once, from the span after
          // them (last, so `.r-burn-g:nth-child(n)` still counts glyphs).
          aria-hidden="true"
          className="r-burn-g"
          style={{ transitionDelay: `${(delay + i * BURN_STAGGER_S).toFixed(3)}s` }}
        >
          {/* A space has no ink to burn, but it must still take its turn in the
              stagger so the glyph rhythm does not compress across a word gap. */}
          {ch === " " ? " " : ch}
        </span>
      ))}
      <span className="sr-only">{children}</span>
    </Tag>
  );
}
