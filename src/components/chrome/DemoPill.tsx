"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { PaperButton } from "@/design/PaperButton";
import { demoOn, exitDemo } from "@/lib/client/demo";
import { bottomBars, liftOver, onBottomBarsChange } from "./bottomBars";
import "./chrome.css";

/** Demo mode is fixed for the life of the document: `?demo=` and the session flag. */
const subscribe = () => () => {};
const serverSnapshot = () => false;

/** Breathing room between the note's tape and whatever sits above it. */
const CLEARANCE = 8;

/** A step this long glides (chrome.css `.r-demo[data-glide="1"]`). */
const GLIDE_MS = 350;

/**
 * The note's RESTING footprint, published as `--r-demo-h` on <html>: the
 * distance from the viewport's bottom edge to the top of the note's rotated
 * box when nothing is under it, plus clearance. chrome.css reserves it under
 * the footer's last line (`.r-foot-mark`) so the note never sits on the page's
 * last lines. It is measured from layout (`offsetWidth`/`offsetHeight`,
 * `bottom`, `rotate`), not from `getBoundingClientRect()`, so neither the entry
 * animation's transform nor the lift below can change it.
 */
function publishFootprint(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const bottom = parseFloat(cs.bottom) || 0;
  const deg = parseFloat(cs.rotate) || 0;
  const rad = (Math.abs(deg) * Math.PI) / 180;
  const h = el.offsetHeight * Math.cos(rad) + el.offsetWidth * Math.sin(rad);
  const rest = Math.ceil(bottom + h + CLEARANCE);
  document.documentElement.style.setProperty("--r-demo-h", `${rest}px`);
  return rest;
}

/**
 * chrome/DemoPill.tsx (DESIGN §8.2). Owner `app1`.
 *
 * Says, on every page, that seeded demo rows are being shown — never on unless
 * asked for. A `--r-canary` sticky note, rot −2°, bottom-left, `--r-sh-1`,
 * taped on; it keeps the working `Exit demo` button (as a ghost PaperButton)
 * and the line "Seeded rows, overprinted DEMO. Not real calls."
 *
 * Read through `useSyncExternalStore` rather than set in an effect: the old
 * `useEffect(() => setOn(demoOn()))` was the `react-hooks/set-state-in-effect`
 * error in the lint baseline. The server snapshot is `false`, so the note never
 * renders into static HTML and hydrates in on the client. The effect below sets
 * no React state: it writes CSS custom properties and clears them on unmount.
 *
 * It never covers a primary action (ERRATA 2026-12-04 05:36 (3)): a bar pinned
 * to the viewport's bottom edge announces itself through `chrome/bottomBars`
 * and the note RISES above it. `--r-demo-lift` (on the note) is the rise:
 * the bar's height while it is pinned, 0 once it has scrolled clear. Arriving
 * and leaving glide; following a bar as it scrolls does not, or the note would
 * trail behind the edge it is standing on.
 */
export function DemoPill() {
  const on = useSyncExternalStore(subscribe, demoOn, serverSnapshot);
  const note = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = note.current;
    if (!on || !el) return;
    const root = document.documentElement;
    let rest = publishFootprint(el);
    let lift = -1; // unset: the first value is placed, not glided to
    let glideUntil = 0;
    let frame = 0;

    const place = () => {
      frame = 0;
      const rects: DOMRect[] = [];
      for (const bar of bottomBars()) rects.push(bar.getBoundingClientRect());
      const next = liftOver(rects, window.innerHeight, rest);
      if (next === lift) return;
      const now = performance.now();
      if (lift !== -1 && (lift === 0 || next === 0)) glideUntil = now + GLIDE_MS;
      el.dataset.glide = now < glideUntil ? "1" : "0";
      el.style.setProperty("--r-demo-lift", `${next}px`);
      lift = next;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const measure = () => {
      rest = publishFootprint(el);
      schedule();
    };

    // The bars are watched for size, the page for scroll, the registry for
    // arrivals; all three only ever ask for one `place` per frame.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const watched = new Set<HTMLElement>();
    const watchBars = () => {
      for (const bar of bottomBars()) {
        if (!watched.has(bar)) {
          watched.add(bar);
          ro.observe(bar);
        }
      }
      for (const bar of watched) {
        if (!bottomBars().has(bar)) {
          watched.delete(bar);
          ro.unobserve(bar);
        }
      }
      schedule();
    };
    const offBars = onBottomBarsChange(watchBars);
    watchBars();
    place();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      offBars();
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      root.style.removeProperty("--r-demo-h");
    };
  }, [on]);

  if (!on) return null;
  return (
    <aside ref={note} className="r-demo" aria-label="Demo mode">
      <p className="r-demo-title">DEMO DATA</p>
      <p className="r-demo-line">Seeded rows, overprinted DEMO. Not real calls.</p>
      <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" onClick={exitDemo} />
    </aside>
  );
}
