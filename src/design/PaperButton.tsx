"use client";
/**
 * src/design/PaperButton.tsx — the one button (DESIGN v1.1 §7.3). Owner `dsys`.
 *
 * `.btn` in `src/design/paper.css` is this component's CSS alias and nothing
 * else; `app1` re-exports it from `globals.css` in the Wave 3 flip. A second
 * implementation of a button is a defect, not a variant (§7 preamble).
 *
 * Anatomy: height 48u (40px in the app), an icon square of height x height in
 * `--r-hi` carrying the slot glyph, a Martian label in `--r-fs-label` caps with
 * 20u of padding, a 1.5u `--r-ink` border and `--r-sh-2`.
 *
 * MOBILE NAV SCALING. The intro-scale 48u control does not fit a 48px mobile nav
 * bar, so the geometry is authored in `--r-k`, which resolves to `--r-u` unless
 * an ancestor overrides it. The mobile nav strip sets `--r-k: 0.7px`, giving a
 * 33.6px button with 7.2px of clearance above and below. Nothing else on the
 * page sets `--r-k`.
 *
 * `data-force` exists so a harness can hold a state open without a pointer:
 * `data-force="hover press focus"` is a space list, and the CSS pairs every
 * `:hover` / `:active` / `:focus-visible` rule with its `[data-force~=...]`
 * twin. That is what BUILD-PLAN §5's accept (5) drives.
 */
import type { MouseEventHandler, ReactNode } from "react";
import { Glyph, type GlyphName } from "./glyphs/Glyph";
import "./paper.css";

export type PaperButtonVariant = "primary" | "secondary" | "inverse" | "ghost";
/** Forced visual states, for a dev harness and for nothing else. */
export type PaperButtonForce = "hover" | "press" | "focus";

export interface PaperButtonProps {
  label: string;
  /** The icon square's mark. `'slot'` is §7.3's default. */
  icon?: GlyphName;
  variant?: PaperButtonVariant;
  /** `'intro'` is 48u on `--r-k`; `'app'` is a flat 40px with 12px caps. */
  scale?: "intro" | "app";
  href?: string;
  /** Set on an external link: adds `target`, `rel` and the external glyph. */
  external?: boolean;
  onClick?: MouseEventHandler<HTMLElement>;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  /** The commit state of §5.6 item 2: sunk, with its stamp landed beside it. */
  stamped?: boolean;
  force?: readonly PaperButtonForce[];
  /** Hide the icon square entirely; the label then fills the control. */
  bare?: boolean;
  className?: string;
  children?: ReactNode;
}

export function PaperButton({
  label,
  icon = "slot",
  variant = "primary",
  scale = "intro",
  href,
  external = false,
  onClick,
  disabled = false,
  type = "button",
  stamped = false,
  force,
  bare = false,
  className,
  children,
}: PaperButtonProps) {
  const cls = className ? `btn ${className}` : "btn";

  const inner = (
    <>
      {bare ? null : (
        <span className="btn-ico" aria-hidden="true">
          <Glyph name={external ? "external" : icon} size="1em" />
        </span>
      )}
      <span className="btn-label">
        {/* The label rolls to its duplicate on hover, 0.45s `pen` (§7.3). */}
        <span className="btn-roll">
          <span>{label}</span>
          <span aria-hidden="true">{label}</span>
        </span>
      </span>
      {/* Print-on-hover: the icon square feeds out a 3-row mini tape (§5.6). */}
      {bare ? null : <span className="btn-tape" aria-hidden="true" />}
      {variant === "secondary" ? (
        <span className="btn-stub" aria-hidden="true">
          <Glyph name="arrow-straight" size="1em" />
        </span>
      ) : null}
      {children}
    </>
  );

  const shared = {
    className: cls,
    "data-variant": variant,
    "data-scale": scale,
    "data-stamped": stamped ? "1" : undefined,
    "data-force": force && force.length ? force.join(" ") : undefined,
  } as const;

  if (href) {
    return (
      <a
        {...shared}
        href={href}
        onClick={onClick}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener" : undefined}
        aria-disabled={disabled || undefined}
      >
        {inner}
      </a>
    );
  }

  return (
    <button {...shared} type={type} onClick={onClick} disabled={disabled}>
      {inner}
    </button>
  );
}
