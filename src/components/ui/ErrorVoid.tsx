"use client";

/**
 * ui/ErrorVoid.tsx — the designed failure (DESIGN §7.14, §8.4). Owner `app1`.
 *
 * Error: a `VOID` stamp in violet (`StampMark`, tone `violet`; ERRATA
 * 2026-12-04 05:33 — VOID is a state, not an outcome, so it is never
 * stamp-red), struck at 70 % so the slip's one mark reads at 4.2 : 1 on its
 * paper (ERRATA 14:55; ui.css), the message in Martian 13 `--r-ink-2`, and a **Retry**
 * secondary `PaperButton`. The stamp
 * and the message sit on the same torn `--r-paper-hi` sheet as the not-found
 * card and EmptyReceipt, so a failure is a voided receipt, not loose type on
 * the page.
 * Not found (`notFound`): its words — `NO SUCH RECEIPT` by default — stencilled
 * on a torn blank receipt, plus **Back to the tape** → `/app`.
 */

import { PaperButton } from "@/design/PaperButton";
import { StampMark } from "@/design/StampMark";
import { useNavClick } from "./useNavClick";
import "./ui.css";

export interface ErrorVoidProps {
  /** What went wrong, in a sentence. Shown under the stamp. */
  message?: string;
  onRetry?: () => void;
  /** Render the not-found receipt instead of the VOID stamp. */
  notFound?: boolean;
  /** The stencilled words on the not-found receipt. */
  words?: string;
  backHref?: string;
  backLabel?: string;
  className?: string;
}

export function ErrorVoid({
  message,
  onRetry,
  notFound = false,
  words = "No such receipt",
  backHref = "/app",
  backLabel = "Back to the tape",
  className = "",
}: ErrorVoidProps) {
  const back = useNavClick(backHref);

  if (notFound) {
    return (
      <div className={`r-void ${className}`} data-state="not-found">
        <div className="r-void-sheet">
          {/* A not-found void is the whole page, so its words are the page's one h1 (A11Y-11). */}
          <h1 className="r-void-words">{words}</h1>
        </div>
        {message ? <p className="r-void-msg">{message}</p> : null}
        <div className="r-void-actions">
          <PaperButton label={backLabel} href={backHref} scale="app" onClick={back} />
        </div>
      </div>
    );
  }

  return (
    <div className={`r-void ${className}`} role="alert" data-state="error">
      <div className="r-void-sheet" data-sheet="error">
        <StampMark label="VOID" tone="violet" seed={message ?? "void"} className="r-void-stamp" />
        <p className="r-void-msg">{message ?? "Something didn’t print. The record is safe; this view isn’t."}</p>
      </div>
      {onRetry ? (
        <div className="r-void-actions">
          <PaperButton label="Retry" icon="arrow-hook" variant="secondary" scale="app" onClick={onRetry} />
        </div>
      ) : null}
    </div>
  );
}
