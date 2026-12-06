import { fmtPrice } from "@/lib/client/format";

/** The 11 px price's advance, rounded up so a 7-digit label still clears the card (ART-04). */
const ADV = 8;
/** The label's 4 px offset from the plot, its 18 px rail key and 8 px of air. */
const CHROME = 4 + 18 + 8;

/**
 * The chart's right margin: room for the widest TARGET / STOP price beside the plot, never under
 * the design's 82 (narrow) / 110 px and never over 140. A fixed 82 put a 5-digit BTC label 4 px
 * past the card at 360-1024 and a 7-digit one about 22 px onto the page.
 */
export function railRoom(levels: readonly (number | null | undefined)[], narrow: boolean): number {
  const chars = Math.max(0, ...levels.filter((v): v is number => v != null && Number.isFinite(v)).map((v) => fmtPrice(v).length));
  return Math.min(140, Math.max(narrow ? 82 : 110, CHROME + chars * ADV));
}
