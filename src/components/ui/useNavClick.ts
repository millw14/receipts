"use client";

import { useRouter } from "next/navigation";
import { useCallback, type MouseEvent } from "react";

/**
 * Client-side navigation for a `PaperButton` link (owner `app1`).
 *
 * `PaperButton` renders a plain `<a href>` because it is shared with the intro,
 * so an internal target would cost a full document load and a wallet
 * re-connect. This keeps the href — middle-click, new tab and no-JS still work —
 * while a plain primary click routes in place.
 */
export function useNavClick(href: string, after?: () => void) {
  const router = useRouter();
  return useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!href.startsWith("/") || href.startsWith("//")) return;
      e.preventDefault();
      after?.();
      router.push(href);
    },
    [router, href, after],
  );
}
