"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Where a copy button stands: at rest, just copied, or refused by the browser. */
export type CopyState = "idle" | "copied" | "failed";

/**
 * Copy text to the clipboard from a tap, and say how it went (app10, A11Y-04 / WK-14).
 *
 * `navigator.clipboard.writeText` is the first await inside the tap, so iOS allows it; when it is
 * refused anyway (a denied permission, an unfocused document, an in-app WebView, or no clipboard
 * at all on an insecure origin) the state goes to `failed` instead of an unhandled rejection and
 * a button that silently does nothing. `copied` falls back to `idle` after `ms`, `failed` after 4 s.
 */
export function useCopy(ms = 1400) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = useCallback(
    async (text: string) => {
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
      setState(ok ? "copied" : "failed");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("idle"), ok ? ms : 4000);
      return ok;
    },
    [ms],
  );
  return [state, copy] as const;
}

/**
 * What a polite live region says for a copy: nothing at rest (so a page load announces nothing),
 * one sentence after it. The region itself is rendered from the first paint, empty, because a
 * live region that appears together with its text is not announced by every screen reader.
 */
export function copyAnnouncement(state: CopyState, what: string, fallback: string): string {
  if (state === "copied") return `${what} copied to the clipboard.`;
  if (state === "failed") return `Couldn’t copy the ${what.toLowerCase()}. ${fallback}`;
  return "";
}
