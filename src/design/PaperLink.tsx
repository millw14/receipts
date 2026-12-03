"use client";
/**
 * src/design/PaperLink.tsx — the one link (DESIGN v1.1 §7.4). Owner `dsys`.
 *
 * `--r-ink` text with a dotted underline, 1.5u dots at 4u. Hover is the
 * highlighter swipe of §5.6 item 6 — scaleX 0 -> 1 from the left, 0.35s `pen`,
 * -1deg, `mix-blend-mode: multiply` — plus the label roll. External links get
 * the external glyph, `target="_blank"` and `rel="noopener"`.
 *
 * The swipe is `--r-hi` behind the ink, never a text colour: §5.1 is explicit
 * that `--r-hi` is a fill under ink only, and ink on highlighter reads 13.69:1.
 */
import type { MouseEventHandler, ReactNode } from "react";
import { Glyph } from "./glyphs/Glyph";
import "./paper.css";

export interface PaperLinkProps {
  href: string;
  children: ReactNode;
  /** Adds the external glyph, `target="_blank"` and `rel="noopener"`. */
  external?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  /** Hold the hover state open for a harness. */
  force?: readonly "hover"[];
  className?: string;
}

export function PaperLink({ href, children, external = false, onClick, force, className }: PaperLinkProps) {
  return (
    <a
      className={className ? `r-link ${className}` : "r-link"}
      href={href}
      onClick={onClick}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener" : undefined}
      data-force={force && force.length ? force.join(" ") : undefined}
    >
      {children}
      {external ? (
        <span className="r-link-ico ico" aria-hidden="true">
          <Glyph name="external" size="1em" />
        </span>
      ) : null}
    </a>
  );
}
