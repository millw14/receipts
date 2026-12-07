"use client";

/**
 * receipt/nums.tsx — the receipt's numerals, through `DotoNum` (DESIGN §7.13,
 * §8.1 "Numerals"). Owner `app2`.
 *
 * Two thin call-site wrappers so a price and a percentage print the SAME digits
 * here as `fmtPrice` / `fmtPct` print as text elsewhere — the decimals come from
 * `priceDecimals` and the grouping from `en-US` (a comma from 1,000 up, decided
 * on the value as it prints: `groupsFrom1000`, so 999.995 is `1,000.00`) — while
 * the glyph policy stays `DotoNum`'s alone: below 18 px it is Martian Mono 500,
 * from 18 px the Doto digits with the substituted point. They format nothing
 * themselves and re-implement no part of the split.
 */
import { DotoNum, groupsFrom1000, type DotoTone } from "@/design/DotoNum";
import { priceDecimals } from "@/lib/client/format";

/** The stamp ink a signed number takes: green up, red down, ink at zero (§8.1). */
export function outcomeTone(x: number | null | undefined): DotoTone {
  if (x == null || !Number.isFinite(x) || x === 0) return "ink";
  return x > 0 ? "long" : "short";
}

/** A price, at `fmtPrice`'s decimals. Absent prints one dash cell, never `0`. */
export function PriceNum({
  p,
  size = 12,
  tone,
  label,
  className,
}: {
  p: number | null | undefined;
  size?: number;
  tone?: DotoTone;
  label?: string;
  className?: string;
}) {
  if (p == null || !Number.isFinite(p)) {
    return <DotoNum value={null} absentWhole={1} size={size} tone={tone} label={label ?? "none"} className={className} />;
  }
  const frac = priceDecimals(p);
  return (
    <DotoNum
      value={p}
      frac={frac}
      group={groupsFrom1000(p, frac)}
      size={size}
      tone={tone}
      label={label}
      className={className}
    />
  );
}

/**
 * A percentage already in percent units (the receipt model's `returnPct` is
 * `+3.00`, not `0.03`, so no `pct`). Signed like `fmtPct`: `+` up, U+2212 down,
 * and a flat zero unsigned. `tone="auto"` takes the outcome ink.
 */
export function PctNum({
  x,
  size = 12,
  frac = 2,
  tone = "auto",
  className,
  label,
}: {
  x: number | null | undefined;
  size?: number;
  frac?: number;
  tone?: DotoTone | "auto";
  className?: string;
  /** The screen reader's words for an absent figure (DotoNum's default: "unavailable"). */
  label?: string;
}) {
  const t = tone === "auto" ? outcomeTone(x) : tone;
  if (x == null || !Number.isFinite(x)) {
    return <DotoNum value={null} absentWhole={1} frac={frac} unit="%" size={size} tone={t} className={className} label={label} />;
  }
  return (
    <DotoNum
      value={x}
      frac={frac}
      unit="%"
      sign={x === 0 ? "auto" : "always"}
      size={size}
      tone={t}
      className={className}
    />
  );
}

/** A whole count — slots, copies — grouped from 1,000 like `fmtInt`. */
export function IntNum({ n, size = 12, className }: { n: number; size?: number; className?: string }) {
  return <DotoNum value={Math.round(n)} frac={0} group={groupsFrom1000(n, 0)} size={size} className={className} />;
}
