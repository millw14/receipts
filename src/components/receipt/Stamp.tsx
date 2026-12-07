"use client";

import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { EASE } from "@/design/tokens";
import { StampMark, type StampTone as MarkTone } from "@/design/StampMark";
import { closedFlat, FLAT_SUB, FLAT_WORD, fmtRet } from "@/lib/flat";
import type { ReceiptData } from "./model";
import "./receipt.css";

/**
 * receipt/Stamp.tsx (DESIGN §8.2, §8.5). Owner `app2`.
 *
 * Renders `design/StampMark` — the one stamp — and keeps its `stampFor` and
 * `StampSpec` exports unchanged. The four legacy tones map onto StampMark's
 * four inks exactly as §8.2 states: red → short, green → long, blue → violet,
 * black → void.
 */
export type StampTone = "red" | "green" | "blue" | "black";
export interface StampSpec {
  text: string;
  sub?: string;
  tone: StampTone;
}

/** §8.2's `stampFor` tone map, the one place a legacy tone becomes a StampMark ink. */
export const STAMP_TONE: Readonly<Record<StampTone, MarkTone>> = {
  red: "short",
  green: "long",
  blue: "violet",
  black: "void",
};

/** The open stamp of a seeded demo row: the length of "Stopped out", so it fits every stamp zone. */
export const SEEDED_STAMP = { text: "Seeded demo", sub: "not on chain" } as const;

export function stampFor(r: ReceiptData): StampSpec | null {
  switch (r.status) {
    case "target":
      return { text: "Target hit", sub: `final ${fmtRet(r.returnPct)}`, tone: "green" };
    case "stopped":
      return { text: "Stopped out", sub: `final ${fmtRet(r.returnPct)}`, tone: "red" };
    case "closed":
      // closed flat the moment its entry locked (lib/flat.ts): not an expiry, whatever the date says,
      // and never a win or a loss, so the void ink (ERRATA 2026-12-07 16:31)
      if (closedFlat(r)) return { text: FLAT_WORD, sub: FLAT_SUB, tone: "black" };
      return { text: "Expired", sub: `closed ${fmtRet(r.returnPct)}`, tone: "black" };
    case "open":
      // A seeded demo row was never put on record anywhere but this site's database: its stamp
      // says so instead of printing the seed's made-up slot (app8, ERRATA 2026-12-04 22:20).
      if (r.demo) return { text: SEEDED_STAMP.text, sub: SEEDED_STAMP.sub, tone: "blue" };
      return { text: "On record", sub: r.slot ? `slot ${r.slot.toLocaleString("en-US")}` : "solana", tone: "blue" };
    default:
      return null;
  }
}

/**
 * The ink's way onto the paper (r18, ART18-01; ERRATA 2026-12-06 21:36, no stamp slams): the
 * stamp is already at its size and its angle, and is laid down top to bottom like the print head
 * passing its lines. The insets reach past the box so a rotated corner is never cut, and the wipe
 * starts and ends there.
 */
export const STAMP_INK = {
  from: "inset(-80% -14% 180% -14%)",
  to: "inset(-80% -14% -80% -14%)",
  duration: 0.24,
} as const;

/**
 * `size` is the stamp's type size in px; below 24 it takes StampMark's `sm`
 * form, whose speckle-sm mask keeps small letterforms intact (§5.6). `rotate`
 * is the angle the caller asks for (pass `stampRotation(id)` for the §7.12 id
 * hash). `delay` inks the stamp in place (`STAMP_INK`), done at `delay` +
 * 0.24 s; null renders it already struck.
 */
export function Stamp({
  spec,
  size = 30,
  rotate = -9,
  delay = null,
  className = "",
}: {
  spec: StampSpec;
  size?: number;
  rotate?: number;
  /** seconds before the stamp is inked; null renders it already stamped */
  delay?: number | null;
  className?: string;
}) {
  const vars = {
    "--r-fs-stamp": `${size}px`,
    "--r-fs-stamp-sm": `${size}px`,
    "--rc-stamp-rot": `${rotate}deg`,
  } as CSSProperties;
  const mark = (
    <StampMark
      label={spec.text}
      tone={STAMP_TONE[spec.tone]}
      sub={spec.sub}
      size={size < 24 ? "sm" : "lg"}
      className="rc-stamp"
    />
  );
  if (delay == null) {
    return (
      <span className={`rc-stamp-ink ${className}`} style={vars}>
        {mark}
      </span>
    );
  }
  return (
    <motion.span
      className={`rc-stamp-ink ${className}`}
      style={vars}
      initial={{ clipPath: STAMP_INK.from }}
      // at rest the clip comes off, so the struck stamp is the same node as a stamp served struck
      animate={{ clipPath: STAMP_INK.to, transitionEnd: { clipPath: "none" } }}
      transition={{ delay, duration: STAMP_INK.duration, ease: EASE.ink }}
    >
      {mark}
    </motion.span>
  );
}
