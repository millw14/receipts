"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import { Printer } from "@/components/receipt/Printer";

const subscribe = () => () => {};

/**
 * `receipt/Printer`, mounted only once the page has hydrated. Printer picks its
 * `initial` from `useReducedMotion()`, which is null on the server and true on a
 * reduced-motion client, so a Printer in server HTML (translateY(-101%)) never
 * matched the client's first render (`initial={false}`). Until hydration this
 * prints the same slot and the same paper, unfed above the slot, so nothing
 * moves when the real Printer takes over and feeds it (or, reduced, shows it).
 * Client navigations skip the stand-in: the server snapshot is read only while
 * hydrating.
 */
export function ClientPrinter({ children, className = "", ...rest }: ComponentProps<typeof Printer>) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (hydrated) {
    return (
      <Printer className={className} {...rest}>
        {children}
      </Printer>
    );
  }
  return (
    <div className={`relative ${className}`}>
      <div className="slot relative z-20 mx-auto w-full max-w-[396px]" />
      <div className="relative z-10 -mt-[6px] overflow-hidden px-3 pb-16 sm:px-10">
        <div className="paper-shadow mx-auto w-fit max-w-full" style={{ transform: "translateY(-101%)" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
