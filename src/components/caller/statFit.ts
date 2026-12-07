import { fmtPct, fmtUsd } from "@/lib/client/format";
import type { CallerStats } from "@/lib/types";

/**
 * The six stat values as the /u grid prints them, in grid order (WIN RATE, AVG / CALL, TOTAL,
 * STREAK, BEST / WORST, COPIED VOLUME). An absent value prints as dashes at the design size, so
 * it counts as nothing here.
 */
export function statPrints(st: CallerStats): string[] {
  return [
    st.winRate == null ? "" : `${Math.round(st.winRate * 100)}%`,
    st.avgReturnPct == null ? "" : fmtPct(st.avgReturnPct),
    fmtPct(st.totalReturnPct),
    st.streak ? `W${Math.abs(st.streak)}` : "",
    st.bestReturnPct == null ? "" : fmtPct(st.bestReturnPct),
    fmtUsd(st.followersVolumeUsd, true),
  ];
}

/**
 * How many characters the /u stat grid is sized for (caller.css `--ru-n`): the LONGEST value as
 * printed, so all six cells take one size and every row's sub-lines share a line (r18 appF
 * polish). Sized per cell, a row printed 44 / 30.8 / 36.5 px side by side at 390, its sub-lines up
 * to 14 px apart. 0 (no fit, the design's 44 / 36 px) for the blank or loading statement.
 */
export function statFitChars(st: CallerStats | null, blank: boolean): number {
  if (blank || !st) return 0;
  return Math.max(0, ...statPrints(st).map((t) => t.length));
}
