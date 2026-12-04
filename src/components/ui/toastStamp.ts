/**
 * ui/toastStamp.ts — which stamp a toast carries (DESIGN §7.11, as amended by
 * ERRATA 2026-12-04 03:54 and 05:33). Owner `app1`.
 *
 * ONE ink: violet. A toast reports a STATE (copied, noted, declined), never an
 * outcome, and green and red are outcome and direction only: a red `VOID` next
 * to a trade reads as a loss and a green `COPIED` as a win. So no toast tone
 * resolves to `long` or `short`:
 *
 *   ok   → `DONE` (or `COPIED`) in violet
 *   info → `NOTE` in violet
 *   err  → `VOID` in violet at overprint strength (about 30 %), the same ink
 *          `ui/ErrorVoid` voids a slip with (`overprint`, inked in ui.css)
 *
 * Pure — no React, no CSS — so the mapping can be tested without a DOM.
 */
import type { StampTone } from "@/design/StampMark";

export type ToastTone = "info" | "ok" | "err";

export interface ToastStamp {
  label: string;
  tone: StampTone;
  /** Struck at overprint strength (about 30 %), like every VOID in the app. */
  overprint: boolean;
}

export function toastStamp(t: { tone: ToastTone; title: string }): ToastStamp {
  if (t.tone === "err") return { label: "VOID", tone: "violet", overprint: true };
  if (t.tone === "info") return { label: "NOTE", tone: "violet", overprint: false };
  return { label: /\bcop(y|ied)\b/i.test(t.title) ? "COPIED" : "DONE", tone: "violet", overprint: false };
}
