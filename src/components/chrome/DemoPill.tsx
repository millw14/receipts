"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { PaperButton } from "@/design/PaperButton";
import { demoOn, exitDemo } from "@/lib/client/demo";
import "./chrome.css";

/** Demo mode is fixed for the life of the document: `?demo=` and the session flag. */
const subscribe = () => () => {};
const serverSnapshot = () => false;

/** Breathing room between the note's tape and whatever sits above it. */
const CLEARANCE = 8;

/**
 * The note's footprint, published as `--r-demo-h` on <html>: the distance from
 * the viewport's bottom edge to the top of the note's rotated box, plus
 * clearance. chrome.css lifts every bottom-sticky bar by it and reserves it
 * under the footer's last line (`.r-foot-mark`), so the note never sits on a
 * primary action or on the page's last lines. It is measured from layout (`offsetWidth`/`offsetHeight`, `bottom`,
 * `rotate`), not from `getBoundingClientRect()`, so the entry animation's
 * transform cannot under-report it on the first frame.
 */
function publishFootprint(el: HTMLElement) {
  const cs = getComputedStyle(el);
  const bottom = parseFloat(cs.bottom) || 0;
  const deg = parseFloat(cs.rotate) || 0;
  const rad = (Math.abs(deg) * Math.PI) / 180;
  const h = el.offsetHeight * Math.cos(rad) + el.offsetWidth * Math.sin(rad);
  document.documentElement.style.setProperty("--r-demo-h", `${Math.ceil(bottom + h + CLEARANCE)}px`);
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
 * no React state: it writes one CSS custom property and clears it on unmount.
 */
export function DemoPill() {
  const on = useSyncExternalStore(subscribe, demoOn, serverSnapshot);
  const note = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = note.current;
    if (!on || !el) return;
    const root = document.documentElement;
    const update = () => publishFootprint(el);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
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
