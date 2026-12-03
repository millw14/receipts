"use client";

import { useSyncExternalStore } from "react";
import { PaperButton } from "@/design/PaperButton";
import { demoOn, exitDemo } from "@/lib/client/demo";
import "./chrome.css";

/** Demo mode is fixed for the life of the document: `?demo=` and the session flag. */
const subscribe = () => () => {};
const serverSnapshot = () => false;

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
 * renders into static HTML and hydrates in on the client.
 */
export function DemoPill() {
  const on = useSyncExternalStore(subscribe, demoOn, serverSnapshot);
  if (!on) return null;
  return (
    <aside className="r-demo" aria-label="Demo mode">
      <p className="r-demo-title">DEMO DATA</p>
      <p className="r-demo-line">Seeded rows, overprinted DEMO. Not real calls.</p>
      <PaperButton label="Exit demo" icon="close" variant="ghost" scale="app" onClick={exitDemo} />
    </aside>
  );
}
