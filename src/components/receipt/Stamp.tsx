"use client";

import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { EASE } from "@/design/tokens";
import { StampMark, type StampTone as MarkTone } from "@/design/StampMark";
import { fmtPct } from "@/lib/client/format";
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
      return { text: "Target hit", sub: `final ${fmtPct(r.returnPct)}`, tone: "green" };
    case "stopped":
      return { text: "Stopped out", sub: `final ${fmtPct(r.returnPct)}`, tone: "red" };
    case "closed":
      return { text: "Expired", sub: `closed ${fmtPct(r.returnPct)}`, tone: "black" };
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
 * `size` is the stamp's type size in px; below 24 it takes StampMark's `sm`
 * form, whose speckle-sm mask keeps small letterforms intact (§5.6). `rotate`
 * is the angle the caller asks for (pass `stampRotation(id)` for the §7.12 id
 * hash). `delay` animates the strike: a `slam` drop from 1.5× with the 60 ms
 * squash of §5.5, landing at `delay` seconds; null renders it already struck.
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
  /** seconds before the stamp lands; null renders it already stamped */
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
      <span className={`rc-stamp-slam ${className}`} style={vars}>
        {mark}
      </span>
    );
  }
  return (
    <motion.span
      className={`rc-stamp-slam ${className}`}
      style={vars}
      initial={{ scale: 1.5, opacity: 0 }}
      animate={{ scale: [1.5, 0.96, 1], opacity: [0, 1, 1] }}
      transition={{ delay, duration: 0.24, times: [0, 0.75, 1], ease: [EASE.slam, EASE.pen] }}
    >
      {mark}
    </motion.span>
  );
}
