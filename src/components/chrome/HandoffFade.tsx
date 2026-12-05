"use client";

/**
 * chrome/HandoffFade.tsx — /app's chrome after the intro's hand-off (ERRATA 2026-12-05 01:10,
 * "Hand-off, /app chrome"). Owner `app8`.
 *
 * The intro's hand-off sheet (src/intro/Handoff.tsx) feeds down already printed as /app's first
 * frame, but only part of it: the nav strip with its teeth, the logo and wordmark, the Connect and
 * Post a call buttons (>= 1240 px) or the Menu button (below), /app's slot bar with its scan head,
 * and three skeleton receipts. Everything else on /app's first frame used to print in at once at
 * the swap: the nav links, the HUD (SLOT and SOL), the demo tab, the tape's title row and rule, the
 * filter chips, the hand note and the Receipts | Ledger ticket, the skeletons past the third (the
 * second card row), and the rail. After a hand-off those now fade in together, over 160 ms,
 * opacity only, on one clock: `html[data-r-ho-in]` (chrome.css) gives each of them `r-ho-in`.
 * The carried parts are never touched, so the sheet's last frame and /app's first agree there,
 * and the cards and the scan head stay as LoadingSlot keeps them (solid, phase-locked).
 *
 * - Read before it is spent. The flag (`sessionStorage[HANDOFF_KEY]`) is consumed by /app's tape
 *   and its LoadingSlot in their passive effects; this reads it in a layout effect of the same
 *   commit, which React runs first, and sets the attribute before that commit paints.
 * - One clock. Every `r-ho-in` animation is held to the first one's start time for the length of
 *   the fade, so a part that commits a frame late joins the fade where it stands instead of
 *   starting its own (no stagger).
 * - Opacity only. Two of those parts draw themselves on when they mount — the title row's rule
 *   (`r-rule-draw`, 0.8 s) and the active link's hand ring (`r-ring-draw`, 0.5 s). After a
 *   hand-off they are finished at once, so they fade in drawn, with the rest.
 * - Reduced motion: no attribute, no fade; the parts are there on the first frame, as before.
 *
 * No cleanup on purpose: the attribute is cleared by its own timer, after the fade has ended (an
 * `r-ho-in` that has run holds opacity 1, so removing it changes nothing). A Strict Mode remount
 * finds the flag spent and does nothing; Activity re-runs the effect when /app is shown again.
 */

import { useLayoutEffect } from "react";
import { HANDOFF_KEY } from "@/design/tokens";

/** The attribute on <html> that runs the fade (chrome.css). */
export const HANDOFF_FADE_ATTR = "data-r-ho-in";
/** The fade's length, ms (chrome.css `r-ho-in` runs 0.16 s). */
export const HANDOFF_FADE_MS = 160;
/** How long the attribute (and the clock lock) stays, ms: the fade, and a late commit's margin. */
const HOLD_MS = HANDOFF_FADE_MS + 340;
/** The keyframes of the fade. */
const FADE = "r-ho-in";
/** Draw-on entries inside the faded parts, finished at once after a hand-off. */
const DRAW_ONS = new Set(["r-rule-draw", "r-ring-draw"]);
/** The faded parts that hold a draw-on (chrome.css's `r-ho-in` list). */
const DRAWN_IN = ".feed-shead, .r-nav-links";

let clearTimer = 0;

function handoffPending(): boolean {
  try {
    return sessionStorage.getItem(HANDOFF_KEY) === "1";
  } catch {
    return false;
  }
}

function nameOf(a: Animation): string | null {
  return "animationName" in a ? (a as CSSAnimation).animationName : null;
}

/** Hold every fade to one start time, and finish the draw-ons inside the faded parts. */
function lockFrame(clock: { t0: number | null }): void {
  const fades: Animation[] = [];
  for (const a of document.getAnimations()) {
    const name = nameOf(a);
    if (name === FADE) fades.push(a);
    else if (name && DRAW_ONS.has(name) && a.playState !== "finished") {
      const el = (a.effect as KeyframeEffect | null)?.target as Element | null | undefined;
      if (el?.closest(DRAWN_IN)) a.finish();
    }
  }
  if (clock.t0 === null) {
    const starts = fades.map((a) => a.startTime).filter((t): t is number => typeof t === "number");
    if (starts.length) clock.t0 = Math.min(...starts);
  }
  if (clock.t0 !== null) for (const a of fades) if (a.startTime !== clock.t0) a.startTime = clock.t0;
}

export function HandoffFade(): null {
  useLayoutEffect(() => {
    if (!handoffPending()) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const html = document.documentElement;
    html.setAttribute(HANDOFF_FADE_ATTR, "");
    const clock = { t0: null as number | null };
    // Now, before the first paint (getAnimations flushes style, so this frame's fades exist), then
    // every frame until the attribute goes.
    lockFrame(clock);
    const end = performance.now() + HOLD_MS;
    const tick = () => {
      lockFrame(clock);
      if (performance.now() < end && html.hasAttribute(HANDOFF_FADE_ATTR)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => html.removeAttribute(HANDOFF_FADE_ATTR), HOLD_MS);
  }, []);
  return null;
}
