"use client";
/**
 * src/design/StampMark.tsx — the one stamp (DESIGN v1.1 §7.12). Owner `dsys`.
 *
 * `receipt/Stamp.tsx` (owner `app2`) renders this internally and keeps its
 * `stampFor` / `StampSpec` exports unchanged; `.stamp`, `.stamp-*` and
 * `.stamp.sm` are this component's CSS aliases in `paper.css`.
 *
 * Stencil caps in a double-rule box with 2px corners; tone in {violet, long,
 * short, void} resolving to `--r-stamp-*`; rotation -8deg to +4deg from the id
 * hash, so the same receipt always stamps at the same angle.
 *
 * TWO MASKS, and the choice is not cosmetic (§5.6 item 2). `speckle`
 * (baseFrequency .9, 2 octaves, threshold cut .55) at >= 24px; `speckle-sm`
 * (baseFrequency 1.6, ONE octave, alpha -14R + 9.6, no cut) below 24px and for
 * every side tag, mini stamp and `.stamp.sm`, because the full mask's .55 cut
 * destroys letterforms at small sizes.
 *
 * THE SUB-LINE. `.stamp-sub` is the small caps beneath `TARGET HIT` /
 * `STOPPED OUT` / `EXPIRED` carrying the settling slot or price (§8.0). It is
 * never the only label for a state — the stamp above it always carries the word
 * — and it is a SIBLING inside the rotated `.r-stamp` host, so the id-hash
 * rotation is applied once, to both together, and its baseline sits exactly 4px
 * below the stamp box's bottom rule in that host's own space.
 */
import type { CSSProperties, ReactNode } from "react";
import "./paper.css";

export type StampTone = "violet" | "long" | "short" | "void";

export interface StampMarkProps {
  /** The word. `SIGNED`, `COPIED`, `POSTED`, `MATCHES CHAIN`, `VOID`, … */
  label: string;
  tone?: StampTone;
  /** The small caps under the stamp: the settling slot or price (§8.0). */
  sub?: ReactNode;
  /** `'sm'` takes `--r-fs-stamp-sm` and the speckle-sm mask. */
  size?: "lg" | "sm";
  /**
   * The id the rotation is hashed from, so a given receipt always stamps at the
   * same angle. Omit for the design's own default of -8deg.
   */
  seed?: string;
  className?: string;
}

/**
 * -8deg to +4deg from the id hash (§7.12), as a 12-degree span off -8.
 *
 * FNV-1a over the seed's code units: a one-line, stable, non-cryptographic hash.
 * Nothing about the stamp is secret; what matters is that the same id gives the
 * same angle in the browser, in Satori and in a still, so a regenerated frame
 * does not differ by a degree nobody asked for.
 */
export function stampRotation(seed?: string): number {
  if (!seed) return -8;
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return Math.round((-8 + (h % 1201) / 100) * 100) / 100;
}

export function StampMark({ label, tone = "violet", sub, size = "lg", seed, className }: StampMarkProps) {
  const rot = stampRotation(seed);
  const style = { "--r-stamp-rot": `${rot}deg` } as CSSProperties;
  const cls = size === "sm" ? "stamp sm" : "stamp";

  return (
    <span
      className={className ? `r-stamp ${className}` : "r-stamp"}
      style={style}
      data-rot={rot}
      data-tone={tone}
    >
      <span className={cls} data-tone={tone}>
        {label}
      </span>
      {sub ? <span className="stamp-sub">{sub}</span> : null}
    </span>
  );
}
