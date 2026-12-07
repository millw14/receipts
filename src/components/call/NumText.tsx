"use client";

import { Fragment } from "react";
import { DotoNum } from "@/design/DotoNum";
import { fmtDuration, priceDecimals } from "@/lib/client/format";
import { s } from "./styles";

/**
 * Number helpers for the app's paper re-skin (DESIGN §7.13, §8.2): every numeral
 * on these screens is printed by `DotoNum`. Below 18 px DotoNum itself collapses
 * the run to Martian Mono, so a sentence that carries a slot or a price reads as
 * one line of type while the digits still go through the one component.
 */

/** A grouped number (`12,345.67`) or a plain one (`42`, `0.0262`). */
const NUM_RE = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/;

/**
 * Prints a pre-formatted sentence with every numeral routed through `DotoNum`.
 * The text runs stay text; the numerals inherit the sentence's colour.
 * Only for words and numbers — never pass an address or a signature.
 */
export function NumText({ text, size = 12, className = "" }: { text: string; size?: number; className?: string }) {
  // A word that carries a numeral stays on one line with its punctuation, so a
  // wrap never strands "(" or "$" away from the figure it belongs to.
  const words = text.split(/(\s+)/);
  return (
    <span className={`${s.inherit} ${className}`}>
      {words.map((w, wi) =>
        NUM_RE.test(w) ? (
          <span key={wi} className="whitespace-nowrap">
            {w.split(NUM_RE).map((p, i) =>
              i % 2 ? (
                <DotoNum key={i} value={p} size={size} group={p.includes(",")} burn={false} />
              ) : (
                <Fragment key={i}>{p}</Fragment>
              ),
            )}
          </span>
        ) : (
          <Fragment key={wi}>{w}</Fragment>
        ),
      )}
    </span>
  );
}

/** A price, grouped, at the market's own decimals (the same digits `fmtPrice` prints). */
export function Price({
  v,
  size,
  tone,
  className,
  burn,
  label,
}: {
  v: number | null | undefined;
  size: number;
  tone?: "ink" | "ink-2" | "ink-3" | "long" | "short" | "violet" | "paper";
  className?: string;
  burn?: boolean;
  /** The screen reader's words for an absent price (DotoNum's default: "unavailable"). */
  label?: string;
}) {
  const ok = v != null && Number.isFinite(v);
  return (
    <DotoNum
      value={ok ? v : null}
      frac={ok ? priceDecimals(v) : 2}
      group
      size={size}
      tone={tone}
      className={className}
      burn={burn}
      label={ok ? undefined : label}
    />
  );
}

/** `fmtDuration`'s own output (`22h 04m`, `3d 6h`, `41s`), digits through DotoNum, units in Martian. */
export function Duration({ ms, size, tone }: { ms: number; size: number; tone?: "ink" | "ink-2" | "ink-3" | "violet" }) {
  const pairs = [...fmtDuration(ms).matchAll(/(\d+)([dhms])/g)];
  return (
    <span className={s.dur}>
      <span className="sr-only">{fmtDuration(ms)}</span>
      {pairs.map((m, i) => (
        <span key={i} className={s.durPair} aria-hidden="true">
          <DotoNum value={m[1]} size={size} tone={tone} burn={false} />
          <span className={s.durUnit}>{m[2]}</span>
        </span>
      ))}
    </span>
  );
}

/** Width, in em, that a DotoNum string prints at (Doto advances 0.6 em; the point ≈ 0.29 em). */
export function dotoEm(text: string, unitChars = 0): number {
  let w = 0;
  for (const ch of text) {
    if (ch === ".") w += 0.29;
    else if (/[\d,+\-−]/.test(ch)) w += 0.6;
  }
  if (/^[+\-−]/.test(text)) w += 0.06;
  if (unitChars) w += 0.08 + 0.62 * 0.7 * unitChars;
  return w;
}

/** Width, in em, of `Duration`'s print of `ms`. */
export function durationEm(ms: number): number {
  const pairs = [...fmtDuration(ms).matchAll(/(\d+)([dhms])/g)];
  return pairs.reduce((w, m) => w + m[1].length * 0.6 + 0.4, 0) + Math.max(0, pairs.length - 1) * 0.22;
}

/** Dollars: a `$` and the amount through DotoNum, two decimals, grouped (what `fmtUsd` prints). Inherits colour. */
export function Usd({ v, size, burn = false }: { v: number | null | undefined; size: number; burn?: boolean }) {
  const ok = v != null && Number.isFinite(v);
  return (
    <span className={s.inherit} style={{ whiteSpace: "nowrap" }}>
      <span>$</span>
      <DotoNum value={ok ? v : null} frac={2} group size={size} burn={burn} />
    </span>
  );
}
