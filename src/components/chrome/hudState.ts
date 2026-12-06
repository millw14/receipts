// The app header's HUD (SLOT · SOL) as it may be printed, given how old its last answer is
// (app10, HON-05). Pure, so the rule is tested without a browser.
import { isFresh } from "@/lib/client/useApi";

/** What the strip prints. `mark` is only ever a number some `live` answer carried. */
export interface HudData {
  slot: number | null;
  mark: number | null;
  state: "live" | "stale" | "absent";
}

/** The HUD polls every 5 s. */
export const HUD_POLL_MS = 5_000;
/** After this long without a successful answer the held values go: dashes, not old numbers. */
export const HUD_DROP_MS = 60_000;

export const HUD_ABSENT: HudData = { slot: null, mark: null, state: "absent" };

/**
 * DESIGN §5.8 rule 2, on the client side too: a stale mark is never shown as live. The route's own
 * `cache` answer already printed STALE; a browser that cannot reach the route at all (offline, a
 * 5xx) used to keep the last LIVE answer, LED lit, for as long as the tab stayed open (measured:
 * 40 s, 9 failed polls, still LIVE). Now one failed poll, or an answer older than two polls, turns
 * the strip STALE (the held values in ink-3, no LED); a minute without an answer prints dashes.
 */
export function hudView(
  r: { data?: HudData; error?: unknown; okAt?: number },
  now: number | null,
): HudData {
  const d = r.data;
  if (!d) return HUD_ABSENT;
  if (now == null || isFresh(r, now, HUD_POLL_MS)) return d;
  const age = r.okAt != null ? now - r.okAt : Infinity;
  if (age > HUD_DROP_MS) return HUD_ABSENT;
  if (d.slot == null && d.mark == null) return HUD_ABSENT;
  return { slot: d.slot, mark: d.mark, state: "stale" };
}
