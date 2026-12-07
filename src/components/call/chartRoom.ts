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

/** The y axis's 11 px Doto advance (a digit or a point), and a 1000s group gap's. */
const AXIS_ADV = 7.8;
const AXIS_GAP = 0.5 * AXIS_ADV;
/** The label's 8 px padding to the plot, and 3 px of air at the card's edge. */
const AXIS_CHROME = 8 + 3;

/**
 * The chart's left margin: room for the widest y-axis label (`v.toFixed(dp)`, grouped in 1000s
 * from 1000 up), never under the design's 54 (narrow) / 64 px and never over 120 (r18, ART18-05).
 * A fixed margin hung a sub-cent market's '0.00200' (PUMP, kBONK, kPEPE, MON) 8 px off the card at
 * 360-1024, and a 7-digit price 12 px.
 */
export function axisRoom(labels: readonly string[], narrow: boolean): number {
  const width = (t: string) => {
    const int = t.replace(/^[−-]/, "").split(".")[0].length;
    return t.length * AXIS_ADV + Math.max(0, Math.floor((int - 1) / 3)) * AXIS_GAP;
  };
  const widest = Math.max(0, ...labels.map(width));
  return Math.min(120, Math.max(narrow ? 54 : 64, Math.ceil(AXIS_CHROME + widest)));
}
