"use client";
/**
 * src/design/Sheet.tsx — the one modal (DESIGN v1.1 §7.10). Owner `dsys`.
 *
 * `wallet/WalletModal.tsx` (owner `app1`) uses this; nothing else implements a
 * modal.
 *
 * `--r-paper-hi`, max-width 560 / 640px, `--r-sh-3`, a `--r-violet-night` 30%
 * backdrop with a 3px blur. It FEEDS UP from a bottom slot bar: y 100% -> 0 on
 * `feed(6)`, 0.55s. Exit is a TEAR-OFF: rot +5deg, y +115%, `toss` 0.45s.
 * Focus trap, Esc, `aria-modal`. Mobile is `min(420px, 100% - 32px)`, because a
 * fixed 420px clips labels at 390.
 *
 * `feed(6)` is the CSS `linear()` in `paper.css`, whose plateaus are the `ink`
 * curve sampled at k/6: `src/design/**` may not import gsap at all, so the
 * CustomEase in `src/intro/eases.ts` is not reachable from here (BUILD-PLAN §1
 * rule 5).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Glyph } from "./glyphs/Glyph";
import "./paper.css";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** The accessible name. Rendered as the sheet's heading unless `hideTitle`. */
  title: string;
  hideTitle?: boolean;
  /** `'sm'` is max-width 560px, `'lg'` 640px (§7.10). */
  size?: "sm" | "lg";
  /**
   * Move focus into the sheet on open. Default true, which is what the focus
   * trap requires of a real modal. A SPECIMEN sets it false: focusing a control
   * scrolls it into view, which would move the page under every gate shot.
   */
  autoFocus?: boolean;
  children?: ReactNode;
  className?: string;
}

/** Everything inside the sheet that can take focus, in document order. */
const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * A closed sheet renders nothing, and the panel below holds every piece of
 * state, so a sheet that closes UNMOUNTS that state. The next open therefore
 * starts un-torn by construction instead of by an effect resetting the flag,
 * and the panel's effect body calls no setState at all
 * (`react-hooks/set-state-in-effect`).
 */
export function Sheet(props: SheetProps) {
  if (!props.open) return null;
  return <SheetPanel {...props} />;
}

function SheetPanel({
  onClose,
  title,
  hideTitle = false,
  size = "lg",
  autoFocus = true,
  children,
  className,
}: SheetProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  const restore = useRef<HTMLElement | null>(null);
  /**
   * The tear-off has to finish before the node leaves, so closing is two steps:
   * `leaving` runs the 0.45s `toss` and the unmount follows it. A sheet that
   * unmounted on the click would have no exit at all.
   */
  const [leaving, setLeaving] = useState(false);

  const begin = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    restore.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (autoFocus) {
      const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE) ?? panel.current;
      first?.focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        begin();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      // The trap: wrap at both ends rather than letting focus walk the page.
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next].focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (autoFocus) restore.current?.focus();
    };
  }, [begin, autoFocus]);

  return (
    <>
      {/* The slot bar the sheet feeds out of (§7.10). */}
      <div className="r-sheet-slot" aria-hidden="true" />
      <div
        className="r-sheet-backdrop"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) begin();
        }}
      >
        <div
          ref={panel}
          className={className ? `r-sheet ${className}` : "r-sheet"}
          data-size={size}
          data-leaving={leaving ? "1" : undefined}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onAnimationEnd={() => {
            if (leaving) onClose();
          }}
        >
          {hideTitle ? null : (
            <h2
              style={{
                font: "600 12px/1 var(--r-ff-mono, ui-monospace), ui-monospace, monospace",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                margin: "0 0 16px",
                color: "var(--r-ink-3)",
              }}
            >
              {title}
            </h2>
          )}
          <button
            type="button"
            className="btn"
            data-variant="ghost"
            data-scale="app"
            onClick={begin}
            style={{ position: "absolute", top: 12, right: 12 }}
          >
            <span className="btn-ico" aria-hidden="true">
              <Glyph name="close" size="1em" />
            </span>
            <span className="btn-label">
              <span className="btn-roll">
                <span>Close</span>
                <span aria-hidden="true">Close</span>
              </span>
            </span>
          </button>
          {children}
          {/* The tear edge the exit rotates about (§8.0's `.perf`). */}
          <span className="perf" aria-hidden="true" style={{ marginTop: 20 }} />
        </div>
      </div>
    </>
  );
}
