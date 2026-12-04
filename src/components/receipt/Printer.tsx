"use client";

import { cubicBezier, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { EASE } from "@/design/tokens";
import "./receipt.css";

/**
 * `feed(n)` (DESIGN §5.5): the `ink` curve quantised to n steps — the paper
 * advances a line, the head burns it, the paper advances again. Each tread
 * starts with a riser 8 % of the tread wide (a zero-width step defeats the
 * lookup), then holds on `ink`'s value at k/n, exactly as `paper.css`'s CSS
 * `--r-ease-feed-*` and road's stepped path do.
 */
function feed(n: number) {
  const ink = cubicBezier(...EASE.ink);
  return (t: number) => {
    if (t >= 1) return 1;
    const x = Math.max(0, t) * n;
    const k = Math.floor(x);
    const a = ink(k / n);
    const b = ink(Math.min(1, (k + 1) / n));
    return a + (b - a) * Math.min(1, (x - k) / 0.08);
  };
}

/**
 * A printer slot the receipt feeds out of (DESIGN §8.2 `receipt/Printer.tsx`):
 * the 10 px `--r-violet-deep` slot bar with its 10-tooth tear lip (`.slot`),
 * and the paper fed out under it on `feed(12)` — twelve lines in the default
 * 2.2 s, 0.18 s a line (§5.5). `printKey` restarts the print whenever it
 * changes (e.g. a new call id). Under reduced motion the paper does not feed:
 * it is set in place at once (`duration: 0`), from the same first render the
 * server sent, so the component hydrates cleanly and is used directly — there
 * is no client-only wrapper.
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
    <div className={`rc-printer ${className}`}>
      <div className="slot relative z-20 mx-auto w-full max-w-[396px]" />
      {/* the mouth clips the paper at the slot and leaves room for its shadow */}
      <div className="rc-printer-mouth">
        <motion.div
          key={printKey}
          className="rc-printer-feed"
          // ALWAYS the unfed paper, so the server and the client agree.
          // `useReducedMotion()` is null on the server and true on a
          // reduced-motion client: `initial={reduce ? false : …}` rendered
          // translateY(-101%) into the server HTML and no transform on the
          // client's first render, and React logged a hydration mismatch on
          // /u, /new and the /c loading state. Reduced motion is honoured in
          // the TRANSITION instead: no feed, the paper is simply there.
          initial={{ y: "-101%" }}
          animate={{ y: "0%" }}
          transition={
            reduce ? { duration: 0 } : { duration, delay, ease: feed(Math.max(4, Math.round(duration / 0.18))) }
          }
        >
          {children}
        </motion.div>
      </div>
    </div>
  );
}
