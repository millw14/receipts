/**
 * chrome/bottomBars.ts (ERRATA 2026-12-04 05:36 (3)). Owner `app1`.
 *
 * The registry of bars pinned to the viewport's bottom edge: today
 * NewCallForm's tear-off bar, tomorrow any sticky CTA. A bar stays at
 * `bottom: 0` and announces itself here; the demo note (`DemoPill`) reads the
 * registry and RISES above whichever bar is standing where it would rest. The
 * old contract was the reverse (bars lifted by `--r-demo-h` to stand on the
 * note), which left a primary action floating 104–113 px up the page with
 * content showing under it.
 *
 * No React state and no DOM queries: a module-level set and a listener list.
 * Outside demo mode nothing listens, so registering costs one `Set.add`.
 *
 *   useEffect(() => registerBottomBar(ref.current!), []);
 */

const bars = new Set<HTMLElement>();
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

/** Announce a bottom-pinned bar. Returns the function that withdraws it. */
export function registerBottomBar(el: HTMLElement): () => void {
  bars.add(el);
  emit();
  return () => {
    bars.delete(el);
    emit();
  };
}

/** The bars currently announced. Live: read it, don't keep it. */
export function bottomBars(): ReadonlySet<HTMLElement> {
  return bars;
}

/** Be told when a bar arrives or leaves. Returns the unsubscribe. */
export function onBottomBarsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * How far a note resting in the bottom `rest` px of a `vh`-tall viewport must
 * rise to clear the bars: the distance from the viewport's bottom edge to the
 * top of the highest bar that reaches into that band, else 0. A pinned bar
 * (bottom edge on the viewport's) gives its own height. A bar that has come
 * unpinned and is scrolling away keeps the note on its top edge until it has
 * left the band entirely, so the note never comes down ON it. Pure: rects in,
 * a number out.
 */
export function liftOver(rects: Iterable<{ top: number; bottom: number }>, vh: number, rest: number): number {
  let lift = 0;
  for (const r of rects) {
    if (r.bottom - r.top <= 0) continue;
    if (r.top < vh && r.bottom > vh - rest) lift = Math.max(lift, vh - r.top);
  }
  return Math.ceil(lift);
}

/**
 * Whether a change of rise glides. Only the way DOWN to rest does. Up is a
 * jump: the bar the note must clear is already painted, and a 0.35 s glide
 * carried the note across it (it covered the Stamp button for about six frames
 * at 390). A note following a bar that is scrolling never glides either, or it
 * would trail the edge it stands on. `from` is -1 before the first placement.
 */
export function glides(from: number, to: number): boolean {
  return from > 0 && to === 0;
}
