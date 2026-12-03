"use client";

/**
 * ui/ErrorVoid.tsx — the designed failure (DESIGN §7.14, §8.4). Owner `app1`.
 *
 * Error: a `VOID` stamp in `--r-short` (`StampMark`, tone `short`), the message
 * in Martian 13 `--r-ink-2`, and a **Retry** secondary `PaperButton`.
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
          <h2 className="r-void-words">{words}</h2>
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
      <StampMark label="VOID" tone="short" seed={message ?? "void"} />
      <p className="r-void-msg">{message ?? "Something didn’t print. The record is safe; this view isn’t."}</p>
      {onRetry ? (
        <div className="r-void-actions">
          <PaperButton label="Retry" icon="arrow-hook" variant="secondary" scale="app" onClick={onRetry} />
        </div>
      ) : null}
    </div>
  );
}
