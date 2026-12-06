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
 *
 * THE LABEL ROLL, added 2026-12-03. This file's header claimed it and §7.4
 * specifies it ("Hover: highlighter swipe plus the label rolling"), but the
 * component rendered `{children}` directly: no roll wrapper, no second span, no
 * aria-hidden duplicate, and `.r-link` with `overflow: visible` and zero inner
 * spans. The orchestrator ruled that it is implemented rather than §7.4 amended,
 * because it is the same mechanism `PaperButton` already has and shares its
 * 0.45s `pen` timing.
 *
 * It is NOT the same construction as the button's, and the difference is the
 * point. The button's window is the whole control, a definite height it can take
 * a percentage of. A link has no height of its own — it is a run of text in a
 * sentence — so here the window is the FIRST ROW's own line box and the
 * duplicate is taken out of flow beneath it. That keeps the link's baseline and
 * its dotted underline exactly where they were, and a link whose label wraps to
 * two lines still works. See the `.r-link-label` block in `paper.css`.
 *
 * The duplicate is `aria-hidden`, so the accessible name is one copy of the
 * label, unchanged.
 */
import type { MouseEventHandler, ReactNode } from "react";
import { Glyph } from "./glyphs/Glyph";
import "./paper.css";

export interface PaperLinkProps {
  href: string;
  children: ReactNode;
  /** Adds the external glyph, `target="_blank"` and `rel="noopener"`, and tells a screen reader so. */
  external?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  /** Hold the hover state open for a harness. */
  force?: readonly "hover"[];
  className?: string;
}

/** The label roll and the external glyph, shared by the link and the link-styled button. */
function LinkBody({ children, external }: { children: ReactNode; external: boolean }) {
  return (
    <>
      {/* The label rolls to its duplicate on hover, 0.45s `pen` (§7.4, §7.3). */}
      <span className="r-link-label">
        <span className="r-link-roll">
          <span className="r-link-row">{children}</span>
          <span className="r-link-row" aria-hidden="true">
            {children}
          </span>
        </span>
      </span>
      {external ? (
        <>
          <span className="r-link-ico ico" aria-hidden="true">
            <Glyph name="external" size="1em" />
          </span>
          {/* The glyph says it to the eye; this says it to a screen reader (WCAG G201, app10). */}
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      ) : null}
    </>
  );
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
      <LinkBody external={external}>{children}</LinkBody>
    </a>
  );
}

/**
 * A PaperLink that is an ACTION, not a navigation: "Copy link", "Copy address" (app10). It wears
 * the link's ink, dotted rule, swipe and roll, but it is a `<button type="button">`, so Space
 * activates it as it does any button, and a screen reader hears a button, not a link that goes
 * nowhere. `.r-link-btn` in paper.css only takes the browser's button chrome away.
 */
export function PaperLinkButton({
  children,
  onClick,
  force,
  className,
  "aria-describedby": describedBy,
}: {
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  force?: readonly "hover"[];
  className?: string;
  "aria-describedby"?: string;
}) {
  return (
    <button
      type="button"
      className={className ? `r-link r-link-btn ${className}` : "r-link r-link-btn"}
      onClick={onClick}
      aria-describedby={describedBy}
      data-force={force && force.length ? force.join(" ") : undefined}
    >
      <LinkBody external={false}>{children}</LinkBody>
    </button>
  );
}
