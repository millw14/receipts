/**
 * The keys of the two chart strips, one map for both (r18 appF polish, A18-07 / A18-08): the
 * receipt's price chart (call/CallChart) and the caller's returns strip (caller/ReturnsChart). The
 * strip on /u took Home, End and Escape and the chart on /c took the arrows only, so the same
 * gesture did different things a page apart.
 *
 *   ArrowLeft / ArrowRight  one step (`jump` steps with Shift on the price chart, which has
 *                           hundreds of candles); from nothing held, Left takes the last and
 *                           Right stays on it
 *   Home / End              the first, the last
 *   Escape                  lets go
 */
export const CHART_KEYSHORTCUTS = "ArrowLeft ArrowRight Home End Escape";

/**
 * The index held after `key`, from `held` (null: none) over `n` points. `undefined` when the key
 * is not the chart's (the event goes on as it was); `null` lets go.
 */
export function chartKeyStep(key: string, held: number | null, n: number, jump = 1): number | null | undefined {
  if (key === "Escape") return null;
  if (n <= 0) return undefined;
  const last = n - 1;
  switch (key) {
    case "ArrowRight":
      return Math.min(last, (held ?? last) + jump);
    case "ArrowLeft":
      return Math.max(0, (held ?? last + 1) - jump);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return undefined;
  }
}
