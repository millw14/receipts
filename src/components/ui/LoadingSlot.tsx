"use client";

/**
 * ui/LoadingSlot.tsx — the designed wait (DESIGN §7.14, §8.4). Owner `app1`.
 *
 * A 6 px `--r-violet-deep` slot bar whose print head — a 12 px `--r-ink` bar —
 * scans left ↔ right in 0.5 s on `pen` (the loader's polyrhythm at app scale,
 * one of §5.5's permitted wall-clock motions), above blank skeleton sheets in
 * `--r-paper-hi`. Under reduced motion the head holds still and the bar's fill
 * cross-fades at 0.5 s instead.
 *
 * THE HAND-OFF (ERRATA 2026-12-04 19:45). The intro's hand-off sheet draws this
 * same component as /app's first frame, and /app's tape mounts its own when the
 * push lands. Two things made the swap visible, and both are settled here:
 *
 * - The skeletons' entry stagger re-ran, so /app's first frame had no card
 *   where the sheet had three solid ones. When /app is entered through the
 *   hand-off (`sessionStorage[HANDOFF_KEY]`, written by the intro at the push)
 *   the sheets start solid, and the flag is consumed so the next wait in the
 *   session deals in as usual. /app's tape also ends the hand-off when it
 *   mounts (`endHandoff`): with its data already cached it draws no
 *   LoadingSlot, and the flag would otherwise outlive the hand-off and skip
 *   the stagger of the next wait elsewhere (a /leaderboard skeleton).
 * - Each head started its scan at the left end when it mounted, so the head
 *   jumped from where the sheet had it back to x 0. Every head mounted on the
 *   client is now phase-locked to the document clock (its animations' start
 *   time is the timeline's origin), so any two heads agree to the frame and
 *   /app's carries on from where the sheet's was. A head that hydrates from
 *   server HTML keeps the phase it painted with: re-timing it would jump it.
 */

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { HANDOFF_KEY } from "@/design/tokens";
import "./ui.css";

export interface LoadingSlotProps {
  /** `cards`: blank receipts in the feed's 3 / 2 / 1 grid. `rows`: 40 px ledger rows. */
  variant?: "cards" | "rows";
  /** How many skeleton sheets. Defaults: 6 cards, 5 rows (§8.4). */
  count?: number;
  /** What is loading, for screen readers. */
  label?: string;
  className?: string;
}

const subscribeNever = () => () => {};
/** `true` on a client-only render, `false` on the server and while hydrating. */
const onClient = () => true;
const onServer = () => false;
/**
 * Ends the hand-off entry: the flag is spent. LoadingSlot calls it once its sheets have started
 * solid; /app's tape calls it on mount, whether or not it drew a LoadingSlot.
 */
export function endHandoff(): void {
  try {
    sessionStorage.removeItem(HANDOFF_KEY);
  } catch {}
}
function handoffFlag(): boolean {
  try {
    return sessionStorage.getItem(HANDOFF_KEY) === "1";
  } catch {
    return false;
  }
}

export function LoadingSlot({ variant = "cards", count, label = "Loading", className = "" }: LoadingSlotProps) {
  const n = count ?? (variant === "cards" ? 6 : 5);
  const client = useSyncExternalStore(subscribeNever, onClient, onServer);
  const flag = useSyncExternalStore(subscribeNever, handoffFlag, onServer);
  // Decided by this mount's first render and kept: the effect below consumes the flag, and a
  // re-render must not turn the stagger back on under sheets that are already down.
  const [mount] = useState(() => ({ client, handoff: client && flag }));
  const slot = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!mount.client) return;
    // Before the first paint: the head (and, under reduced motion, the slot's breathing fill).
    for (const el of [slot.current, slot.current?.firstElementChild]) {
      for (const a of (el as HTMLElement | null | undefined)?.getAnimations?.() ?? []) a.startTime = 0;
    }
  }, [mount]);

  useEffect(() => {
    if (mount.handoff) endHandoff();
  }, [mount]);

  return (
    <div
      className={`r-load ${className}`}
      role="status"
      aria-live="polite"
      data-state="loading"
      data-entry={mount.handoff ? "handoff" : undefined}
    >
      <span className="sr-only">{label}…</span>
      <div ref={slot} className="r-load-slot" aria-hidden="true">
        <span className="r-load-head" />
      </div>
      <div className="r-load-lip" aria-hidden="true" />
      {variant === "cards" ? (
        <div className="r-load-cards" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="r-skel-card" style={{ animationDelay: `${i * 0.05}s` }}>
              <span className="r-skel-bar" data-w="m" />
              <span className="r-skel-bar" data-w="s" />
              <span className="r-skel-rule" />
              <span className="r-skel-bar" data-h="big" />
              <span className="r-skel-bar" data-w="l" />
              <span className="r-skel-rule" />
              <span className="r-skel-bar" data-w="s" />
            </div>
          ))}
        </div>
      ) : (
        <div className="r-load-rows paper-fanfold" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="r-skel-row">
              <span className="r-skel-bar" />
              <span className="r-skel-bar" data-w="m" />
              <span className="r-skel-bar" />
              <span className="r-skel-bar" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
