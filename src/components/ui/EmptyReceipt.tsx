"use client";

/**
 * ui/EmptyReceipt.tsx — the designed blank (DESIGN §7.14, §8.4). Owner `app1`.
 *
 * A blank torn receipt, 420 px wide, rot −2°, `--r-paper-hi` with a serrated
 * foot, carrying ONE ballpoint line in the Auditor's voice — Nanum Pen,
 * `--r-graphite`, +2°: the house says this plainly, it does not sell — and one
 * `PaperButton` below it. No route invents its own empty state.
 */

import type { ReactNode } from "react";
import type { GlyphName } from "@/design/glyphs/Glyph";
import { Hand } from "@/design/Hand";
import { PaperButton } from "@/design/PaperButton";
import { useNavClick } from "./useNavClick";
import "./ui.css";

export interface EmptyReceiptProps {
  /** The one ballpoint line, e.g. "nothing on the tape yet." */
  line: string;
  /** The CTA under the receipt, e.g. Post a call → /new. */
  cta?: { label: string; href: string; icon?: GlyphName };
  /** The dot-matrix header's left half. */
  head?: string;
  /** Anything that belongs on the blank under the line (rare). */
  children?: ReactNode;
  className?: string;
}

export function EmptyReceipt({ line, cta, head = "Receipts · no entries", children, className = "" }: EmptyReceiptProps) {
  const go = useNavClick(cta?.href ?? "/");
  return (
    <div className={`r-empty ${className}`} data-state="empty">
      <div className="r-empty-sheet">
        <div className="r-empty-hd" aria-hidden="true">
          <span>{head}</span>
          <span>No. ———</span>
        </div>
        <div className="r-dash" aria-hidden="true" />
        <p className="r-empty-line">
          <Hand voice="auditor">{line}</Hand>
        </p>
        {children}
        <div className="r-empty-ghost" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
      {cta ? (
        <PaperButton label={cta.label} href={cta.href} icon={cta.icon} scale="app" onClick={go} />
      ) : null}
    </div>
  );
}
