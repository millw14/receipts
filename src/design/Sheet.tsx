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
 * ONE close control, "× CLOSE", top right, centred on the first line of the
 * sheet's first heading — the Sheet's own title, or the consumer's (WalletModal
 * draws its own) — so the header reads as one line (ERRATA 2026-12-03 19:13).
 *
 * `feed(6)` is the CSS `linear()` in `paper.css`, whose plateaus are the `ink`
 * curve sampled at k/6: `src/design/**` may not import gsap at all, so the
 * CustomEase in `src/intro/eases.ts` is not reachable from here (BUILD-PLAN §1
 * rule 5).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
  /**
   * Hold the page still while the sheet is up (app10, WK-08): the root's overflow is hidden on
   * open and restored on close, as the phone menu does (Nav.tsx). Opt-in, so the intro's proof
   * sheet keeps its own scroll handling; the wallet sheet passes it.
   */
  lockScroll?: boolean;
  /**
   * Where focus goes on close when the control that opened the sheet is gone (r18, A18-04): the
   * phone menu's CONNECT unmounts with the menu as the wallet sheet opens, and focus used to fall
   * to <body>. The node that had focus at open still wins whenever it is still on the page.
   */
  returnFocus?: () => HTMLElement | null | undefined;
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
  lockScroll = false,
  returnFocus,
  children,
  className,
}: SheetProps) {
  const panel = useRef<HTMLDivElement | null>(null);
  /** Did the current press START on the backdrop itself (not in the sheet)? */
  const downOnBackdrop = useRef(false);
  const closeBtn = useRef<HTMLButtonElement | null>(null);
  const restore = useRef<HTMLElement | null>(null);
  /**
   * The tear-off has to finish before the node leaves, so closing is two steps:
   * `leaving` runs the 0.45s `toss` and the unmount follows it. A sheet that
   * unmounted on the click would have no exit at all.
   */
  const [leaving, setLeaving] = useState(false);

  const begin = useCallback(() => setLeaving(true), []);

  /*
   * Seat the close on the heading's FIRST LINE, measured, not guessed: the Sheet
   * cannot know a consumer's padding or title size, and a close 9px off the title
   * line is what made the header read as two things. A transform on the panel
   * (the feed-in) moves both rects equally, so the difference is exact mid-feed.
   * Written straight to the node — layout, not state — so nothing re-renders.
   */
  useLayoutEffect(() => {
    const btn = closeBtn.current;
    const head = panel.current?.querySelector<HTMLElement>("h1, h2, h3");
    if (!btn || !head || !panel.current) return;
    const range = document.createRange();
    range.selectNodeContents(head);
    const line = range.getClientRects()[0] ?? head.getBoundingClientRect();
    const top = line.top + line.height / 2 - panel.current.getBoundingClientRect().top - btn.offsetHeight / 2;
    btn.style.top = `${Math.round(top)}px`;
  }, []);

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
      if (!autoFocus) return;
      const t = restore.current;
      // the opener, if it is still on the page; else the host's fallback (A18-04)
      (t && t.isConnected && t !== document.body ? t : returnFocus?.())?.focus();
    };
  }, [begin, autoFocus, returnFocus]);

  useEffect(() => {
    if (!lockScroll) return;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = was;
    };
  }, [lockScroll]);

  return (
    <>
      {/* The slot bar the sheet feeds out of (§7.10). */}
      <div className="r-sheet-slot" aria-hidden="true" />
      {/*
       * A tap on the dimmed page closes the sheet, on iOS too (app10, WK-02). It was
       * `onMouseDown` alone, and iOS Safari sends a tap's mouse events only to a node it counts
       * as clickable: React delegates at the document, so this div had no listener of its own
       * and a tap did nothing on an iPhone. `onClick` makes React set a native `onclick` here,
       * which makes it clickable; the press must also START on the backdrop (pointer events
       * reach every node on iOS 13+), so a drag that begins in the sheet and ends outside it
       * never closes it, and a scroll gesture, which sends no click, never does either.
       */}
      <div
        className="r-sheet-backdrop"
        onPointerDown={(e) => {
          downOnBackdrop.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && downOnBackdrop.current) begin();
          downOnBackdrop.current = false;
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
          {/*
           * ONE close affordance (ERRATA 2026-12-03 19:13): "× CLOSE" is a single
           * label on a single ghost button. As first built the × sat in PaperButton's
           * icon square behind a 1.5px rule and CLOSE in the label beside it, which
           * read as two controls for one action. The × is Martian Mono's own U+00D7,
           * set in the label's face and weight, so it reads as part of the word —
           * the same × the DotoNum unit uses. The accessible name stays "Close".
           */}
          <button
            ref={closeBtn}
            type="button"
            className="btn r-sheet-close"
            data-variant="ghost"
            data-scale="app"
            onClick={begin}
          >
            <span className="btn-label">
              <span className="btn-roll">
                <span>
                  <span className="r-sheet-x" aria-hidden="true">
                    ×
                  </span>
                  Close
                </span>
                <span aria-hidden="true">
                  <span className="r-sheet-x">×</span>
                  Close
                </span>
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
