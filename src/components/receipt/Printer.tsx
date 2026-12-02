"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/**
 * A printer slot the receipt feeds out of. `printKey` restarts the print
 * whenever it changes (e.g. a new call id).
 */
export function Printer({
  children,
  printKey,
  duration = 2.2,
  delay = 0.25,
  className = "",
}: {
  children: ReactNode;
  printKey: string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={`relative ${className}`}>
      <div className="slot relative z-20 mx-auto w-full max-w-[396px]" />
      {/* clip the paper at the slot, leave room for its shadow */}
      <div className="relative z-10 -mt-[6px] overflow-hidden px-3 pb-16 sm:px-10">
        <motion.div
          key={printKey}
          className="paper-shadow mx-auto w-fit max-w-full"
          initial={reduce ? false : { y: "-101%" }}
          animate={{ y: "0%" }}
          transition={{ duration, delay, ease: [0.45, 0, 0.2, 1] }}
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
}
