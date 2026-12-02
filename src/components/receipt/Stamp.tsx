"use client";

import { motion } from "motion/react";
import { fmtPct } from "@/lib/client/format";
import type { ReceiptData } from "./model";

export type StampTone = "red" | "green" | "blue" | "black";
export interface StampSpec {
  text: string;
  sub?: string;
  tone: StampTone;
}

export function stampFor(r: ReceiptData): StampSpec | null {
  switch (r.status) {
    case "target":
      return { text: "Target hit", sub: `final ${fmtPct(r.returnPct)}`, tone: "green" };
    case "stopped":
      return { text: "Stopped out", sub: `final ${fmtPct(r.returnPct)}`, tone: "red" };
    case "closed":
      return { text: "Expired", sub: `closed ${fmtPct(r.returnPct)}`, tone: "black" };
    case "open":
      return { text: "On record", sub: r.slot ? `slot ${r.slot.toLocaleString("en-US")}` : "solana", tone: "blue" };
    default:
      return null;
  }
}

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
  const inner = (
    <span className={`stamp stamp-${spec.tone}`} style={{ fontSize: size }}>
      <span>{spec.text}</span>
      {spec.sub && <span className="stamp-sub">{spec.sub}</span>}
    </span>
  );
  if (delay == null) {
    return (
      <span className={`pointer-events-none inline-block ${className}`} style={{ transform: `rotate(${rotate}deg)` }}>
        {inner}
      </span>
    );
  }
  return (
    <motion.span
      className={`pointer-events-none inline-block ${className}`}
      initial={{ scale: 2.4, opacity: 0, rotate: rotate - 10 }}
      animate={{ scale: 1, opacity: 1, rotate }}
      transition={{
        delay,
        scale: { type: "spring", stiffness: 700, damping: 26, mass: 0.9, delay },
        rotate: { type: "spring", stiffness: 500, damping: 30, delay },
        opacity: { duration: 0.08, delay },
      }}
    >
      {inner}
    </motion.span>
  );
}
