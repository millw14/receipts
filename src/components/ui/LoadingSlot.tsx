/**
 * ui/LoadingSlot.tsx — the designed wait (DESIGN §7.14, §8.4). Owner `app1`.
 *
 * A 6 px `--r-violet-deep` slot bar whose print head — a 12 px `--r-ink` bar —
 * scans left ↔ right in 0.5 s on `pen` (the loader's polyrhythm at app scale,
 * one of §5.5's permitted wall-clock motions), above blank skeleton sheets in
 * `--r-paper-hi`. Under reduced motion the head holds still and the bar's fill
 * cross-fades at 0.5 s instead.
 */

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

export function LoadingSlot({ variant = "cards", count, label = "Loading", className = "" }: LoadingSlotProps) {
  const n = count ?? (variant === "cards" ? 6 : 5);
  return (
    <div className={`r-load ${className}`} role="status" aria-live="polite" data-state="loading">
      <span className="sr-only">{label}…</span>
      <div className="r-load-slot" aria-hidden="true">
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
