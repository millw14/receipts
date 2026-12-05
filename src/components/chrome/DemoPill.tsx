"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Glyph } from "@/design/glyphs/Glyph";
import { PaperButton } from "@/design/PaperButton";
import { demoOn, exitDemo } from "@/lib/client/demo";
import { bottomBars, glides, liftOver, onBottomBarsChange } from "./bottomBars";
import "./chrome.css";

/** Demo mode is fixed for the life of the document: `?demo=` and the session flag. */
const subscribeNever = () => () => {};
const serverOff = () => false;
/**
 * Demo mode proper (`?demo=1`), read without a hydration mismatch: `false` on the server and in
 * the hydrating render, the tab's real answer after. The /c screen reads it to tell a seeded row
 * met in demo mode (the note frames it) from one met as an example (the screen frames it itself).
 */
export const useDemoOn = () => useSyncExternalStore(subscribeNever, demoOn, serverOff);

/** The DESIGN §8.2 line. One string: the whole note prints it and the tab's slip prints it. */
export const DEMO_LINE = "Seeded rows, overprinted DEMO. Not real calls.";

/** Breathing room between the note's tape and whatever sits above it. */
const CLEARANCE = 8;

/** A step this long glides (chrome.css `.r-demo[data-glide="1"]`). */
const GLIDE_MS = 350;

/** The note stays whole this long, or until the page is first scrolled; then it docks. */
export const FOLD_MS = 4_000;

/* ── where the note is: whole (bottom-left) or docked (the header tab) ─────
   A module store, read by both halves through `useSyncExternalStore`: the
   note in the layout and the tab in the Nav are siblings far apart in the
   tree. Docked is remembered for the tab session (`DOCKED_KEY`), so the whole
   note prints on the FIRST load only (ERRATA 2026-12-04 14:55) and a reload
   or a new tab of the same session opens straight onto the tab. */
const DOCKED_KEY = "receipts.demo.docked";
let docked: boolean | null = null;
const dockListeners = new Set<() => void>();

function readDocked(): boolean {
  if (docked == null) {
    try {
      docked = sessionStorage.getItem(DOCKED_KEY) === "1";
    } catch {
      docked = false;
    }
  }
  return docked;
}

function dock() {
  if (readDocked()) return;
  docked = true;
  try {
    sessionStorage.setItem(DOCKED_KEY, "1");
  } catch {}
  for (const fn of dockListeners) fn();
}

function subscribeDock(fn: () => void) {
  dockListeners.add(fn);
  return () => {
    dockListeners.delete(fn);
  };
}

const useDocked = () => useSyncExternalStore(subscribeDock, readDocked, serverOff);

/**
 * The note's RESTING footprint: the distance from the viewport's bottom edge
 * to the top of its rotated box when nothing is under it, plus clearance. It
 * is what `liftOver` keeps clear of a bottom bar. Measured from layout
 * (`offsetWidth`/`offsetHeight`, `bottom`, `rotate`), not from
 * `getBoundingClientRect()`, so neither the entry animation's transform nor
 * the lift can change it. Nothing else reads it any more: the footer and the
 * /c receipt pin reserved it while the folded note lived in the corner, and
 * the docked tab lives in the header, where it costs the page nothing.
 */
function footprint(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const bottom = parseFloat(cs.bottom) || 0;
  const deg = parseFloat(cs.rotate) || 0;
  const rad = (Math.abs(deg) * Math.PI) / 180;
  const h = el.offsetHeight * Math.cos(rad) + el.offsetWidth * Math.sin(rad);
  return Math.ceil(bottom + h + CLEARANCE);
}

/**
 * chrome/DemoPill.tsx (DESIGN §8.2, ERRATA 2026-12-04 14:55). Owner `app6`.
 *
 * Says, on every page, that seeded demo rows are being shown — never on unless
 * asked for. Two halves, one state:
 *
 * `DemoPill` (the app layout) is the WHOLE note: a `--r-canary` sticky note,
 * rot −2°, bottom-left, `--r-sh-1`, taped on, with the title, the line
 * "Seeded rows, overprinted DEMO. Not real calls." and the ghost `Exit demo`
 * PaperButton. It prints on the session's first load and stays whole for
 * `FOLD_MS` or until the first scroll (a pointer or focus on it holds it
 * open), then it DOCKS: it leaves the corner and `DemoTab` takes over.
 *
 * `DemoTab` (the Nav strip) is the docked form: a small violet DEMO DATA tab
 * hanging from the header's top edge beside the HUD, inside the strip's own
 * box, so it never lies over the page (the corner note covered the /c RETURN
 * numeral at 1440 and the /new market chips at 390). It carries the rest of
 * the note on a slip that drops from it on a tap, a hover or keyboard focus:
 * the line and `Exit demo`. The line also stays the tab's description for a
 * screen reader, so it is never out of the accessibility tree.
 *
 * Read through `useSyncExternalStore` rather than set in an effect (the old
 * `react-hooks/set-state-in-effect` lint error). The server snapshot is
 * `false`, so neither half renders into static HTML; both hydrate in on the
 * client.
 *
 * While whole, the note never covers a primary action (ERRATA 2026-12-04 05:36
 * (3)): a bar pinned to the viewport's bottom edge announces itself through
 * `chrome/bottomBars` and the note RISES above it. `--r-demo-lift` (on the
 * note) is the rise: the bar's height while it is pinned, 0 once it has
 * scrolled clear. It JUMPS up, in the frame the bar registers, and glides only
 * back down to rest (`glides`).
 */
export function DemoPill() {
  const on = useDemoOn();
  const isDocked = useDocked();
  const note = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = note.current;
    if (!on || isDocked || !el) return;
    let rest = footprint(el);
    let lift = -1; // unset: the first value is placed, not glided to
    let glideUntil = 0;
    let frame = 0;

    const place = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      const rects: DOMRect[] = [];
      for (const bar of bottomBars()) rects.push(bar.getBoundingClientRect());
      const next = liftOver(rects, window.innerHeight, rest);
      if (next === lift) return;
      const now = performance.now();
      if (glides(lift, next)) glideUntil = now + GLIDE_MS;
      else if (next > lift) glideUntil = 0;
      el.dataset.glide = now < glideUntil ? "1" : "0";
      el.style.setProperty("--r-demo-lift", `${next}px`);
      lift = next;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const measure = () => {
      rest = footprint(el);
      schedule();
    };

    // The timer does not pull the note out from under a reader: a pointer on
    // it or focus in it holds it whole until they leave. A scroll docks it
    // at once (they have moved on).
    const held = () => el.matches(":hover, :focus-within");
    const dockWhenFree = () => {
      if (!held()) return dock();
      const release = () => {
        if (held()) return;
        el.removeEventListener("pointerleave", release);
        el.removeEventListener("focusout", release);
        window.setTimeout(() => (held() ? undefined : dock()), 0);
      };
      el.addEventListener("pointerleave", release);
      el.addEventListener("focusout", release);
    };
    const dockOnScroll = () => {
      if (window.scrollY > 0) dock();
    };
    const foldTimer = window.setTimeout(dockWhenFree, FOLD_MS);
    window.addEventListener("scroll", dockOnScroll, { passive: true });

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
      // Placed NOW, not on the next frame: a bar registers from a layout
      // effect, before its first paint, so the note is already clear of it in
      // the frame the bar appears.
      place();
    };
    const offBars = onBottomBarsChange(watchBars);
    watchBars();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(foldTimer);
      offBars();
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("scroll", dockOnScroll);
    };
  }, [on, isDocked]);

  // Out of demo mode the session forgets the dock, so a later `?demo=1` in the
  // same tab prints the whole note again. `demoOn()` itself, not `on`: during
  // hydration `on` is the server's `false` even in demo mode.
  useEffect(() => {
    if (demoOn()) return;
    docked = null;
    try {
      sessionStorage.removeItem(DOCKED_KEY);
    } catch {}
  }, []);

  // Docked from an earlier load of this session: the tab is all there is.
  const [printedWhole] = useState(() => typeof window !== "undefined" && !readDocked());
  if (!on || (isDocked && !printedWhole)) return null;
  return (
    <aside
      ref={note}
      className="r-demo"
      aria-label="Demo mode"
      data-docked={isDocked ? "1" : undefined}
      inert={isDocked || undefined}
    >
      <p className="r-demo-title">DEMO DATA</p>
      <p className="r-demo-line">{DEMO_LINE}</p>
      <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" onClick={exitDemo} />
    </aside>
  );
}

/**
 * The docked note: the header's DEMO DATA tab (chrome.css `.r-demo-tab`).
 * Mounted by `Nav` between the links and the HUD; renders nothing outside
 * demo mode, and stays invisible (it holds its place, so nothing in the strip
 * moves) until the whole note docks, when it unrolls down from the strip's
 * top edge.
 *
 * The tab CARRIES Exit demo (ERRATA 2026-12-04 14:55). On a desktop strip
 * (≥ 1240 px) a second, shorter fold hangs beside the violet ribbon, `✕ EXIT`
 * in violet on paper: one click, always in sight. The ribbon itself is a
 * disclosure (a button with `aria-expanded`, a caret under DATA that turns
 * when it opens): the slip under it holds the line and, on a phone strip,
 * where there is no room for the fold, `Exit demo`. The slip shows while the
 * pointer is on the ribbon (hover devices), while keyboard focus is on the
 * ribbon or in the slip, and after a tap, until a tap elsewhere or Escape.
 */
export function DemoTab() {
  const on = useDemoOn();
  const isDocked = useDocked();
  const [open, setOpen] = useState(false);
  // Escape folds the slip however it came down (ERRATA 2026-12-04 19:45, WCAG 1.4.13): a tap
  // (`open`), the pointer on the ribbon or the slip, or keyboard focus on them. Hover and focus
  // are CSS states, so Escape sets `dismissed`, which outranks both, and leaves the pointer and
  // the focus where they are. It lifts once neither the pointer nor focus is on the tab any more
  // (moving the mouse away from a focused ribbon keeps it folded), or when the slip is asked for
  // afresh: the mouse comes back onto the tab, focus arrives from outside, or the ribbon is pressed.
  const [dismissed, setDismissed] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const ribbon = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    const el = box.current;
    if (!on || !isDocked || !el) return;
    const slip = el.querySelector<HTMLElement>(".r-demo-slip");
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !slip || getComputedStyle(slip).visibility !== "visible") return;
      // Focus in the slip would be left on a hidden element: it steps back to the ribbon.
      if (slip.contains(document.activeElement)) ribbon.current?.focus({ preventScroll: true });
      setOpen(false);
      setDismissed(true);
    };
    const outside = (n: EventTarget | null) => !el.contains(n as Node | null);
    const leave = () => {
      if (outside(document.activeElement)) setDismissed(false);
    };
    const focusOut = (e: FocusEvent) => {
      if (outside(e.relatedTarget) && !el.matches(":hover")) setDismissed(false);
    };
    const enter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") setDismissed(false);
    };
    const focusIn = (e: FocusEvent) => {
      if (outside(e.relatedTarget)) setDismissed(false);
    };
    document.addEventListener("keydown", esc);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("focusout", focusOut);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("focusin", focusIn);
    return () => {
      document.removeEventListener("keydown", esc);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("focusout", focusOut);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("focusin", focusIn);
    };
  }, [on, isDocked]);

  if (!on) return null;
  return (
    <div
      ref={box}
      className="r-demo-tab"
      data-docked={isDocked ? "1" : "0"}
      data-open={open ? "1" : undefined}
      data-dismissed={dismissed ? "1" : undefined}
      inert={!isDocked || undefined}
    >
      <span className="r-demo-tab-clip">
        <button
          ref={ribbon}
          type="button"
          className="r-demo-tab-btn"
          aria-expanded={open}
          aria-controls="r-demo-slip"
          aria-describedby="r-demo-slip-line"
          onClick={() => {
            // A press that folds it also outranks the hover it was pressed under.
            setDismissed(open);
            setOpen(!open);
          }}
        >
          <span className="r-demo-tab-word">Demo</span>
          <span className="r-demo-tab-word">Data</span>
          <span className="r-demo-tab-caret" aria-hidden="true" />
        </button>
      </span>
      <span className="r-demo-tab-clip" data-fold="exit">
        <button type="button" className="r-demo-tab-exit" aria-label="Exit demo" onClick={exitDemo}>
          <span className="r-demo-tab-exit-in" aria-hidden="true" />
          <Glyph name="close" size={11} className="r-demo-tab-x" />
          <span className="r-demo-tab-word">Exit</span>
        </button>
      </span>
      <div id="r-demo-slip" className="r-demo-slip" role="group" aria-label="Demo mode">
        <p id="r-demo-slip-line" className="r-demo-slip-line">
          {DEMO_LINE}
        </p>
        <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" onClick={exitDemo} />
      </div>
    </div>
  );
}
