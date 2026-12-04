/**
 * ui/errorCopy.ts — the one sentence pattern for a failed load. Owner `app1`.
 *
 * `ErrorVoid`'s callers each wrote their own, and two voices reached the page:
 * "Couldn't load the tape: rate limited" (straight apostrophe, a colon, the raw
 * detail) on /app, /leaderboard and /u, and "Couldn’t load this receipt. …"
 * (typographic apostrophe, a full stop) on /c and /new. One pattern now:
 *
 *   Couldn’t load {what}. {Detail sentence.}
 *
 * The apostrophe is U+2019; the detail is the API's or the browser's own words,
 * given a capital and a full stop when it has none so it reads as a sentence
 * rather than as a log line. Pure, so it is tested without a DOM.
 */
export function couldntLoad(what: string, detail?: string | null): string {
  const d = (detail ?? "").trim();
  if (!d) return `Couldn’t load ${what}.`;
  const sentence = d.charAt(0).toUpperCase() + d.slice(1);
  return `Couldn’t load ${what}. ${/[.!?…]$/.test(sentence) ? sentence : `${sentence}.`}`;
}
