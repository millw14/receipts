/**
 * ui/ExampleRule.tsx — the rule the example rows hang under (ERRATA 2026-12-04 22:20, "never an
 * empty first impression"). Owner `app8`.
 *
 * While the live tape holds fewer than six calls, /app's tape, /leaderboard and the intro's
 * LEADERBOARD ply print the live rows first and then the seeded demo rows; this rule sits between
 * them and says, plainly, what the rows below it are. It speaks the intro's example vocabulary
 * (`ExampleTag`, ERRATA 2026-12-04 04:30 / 18:15): the word EXAMPLE boxed in the ballpoint violet,
 * then one machine line in the label ink — DESIGN §8.0's own demo line, the one the demo note
 * prints — then a paper-dot rule to the column's edge. Every row under it is still overprinted
 * DEMO by its own component.
 *
 * The styles travel with the component (`<style href precedence>`, hoisted and deduped by React),
 * because the intro does not load the app's sheets and the ply draws this same rule.
 */
import type { CSSProperties, ReactNode } from "react";

/** The rule's words: the boxed word and DESIGN §8.0's demo line (chrome/DemoPill prints it too). */
export const EXAMPLE_RULE = {
  word: "EXAMPLE",
  line: "Seeded rows, overprinted DEMO. Not real calls.",
  /** The tag every seeded row carries (the board's `.lb-demo`, the tape's overprint). */
  demo: "DEMO",
} as const;

/*
 * Two flex levels, so the dot leader never shrinks to a stray "...." at the end of a wrapped line:
 * the word and the line (`.r-exr-m`) ask for their one-line width; where that plus the shortest
 * leader (24 px) does not fit the host, the leader wraps to a row of its own UNDER the text and
 * runs the host's full width, and only then does the line wrap inside its own box. No breakpoint:
 * the switch follows the words' real width in whatever host the rule is in (the 336 px rail, a
 * 360 phone, the ply's table, the /c header).
 */
export const EXAMPLE_RULE_CSS = `
.r-exr{display:flex;flex-wrap:wrap;align-items:flex-end;column-gap:12px;row-gap:7px;min-width:0;
  font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:11px;font-weight:400;line-height:16px;
  letter-spacing:.08em;text-transform:uppercase;color:var(--r-ink-3);font-variant-numeric:tabular-nums}
.r-exr-m{display:flex;flex:0 1 auto;align-items:flex-start;column-gap:12px;min-width:0}
.r-exr-k{flex:none;padding:1px 6px 0;color:var(--r-violet);border-radius:1px;letter-spacing:.1em;
  box-shadow:inset 0 0 0 1px currentColor}
.r-exr-t{flex:0 1 auto;min-width:0;padding-top:1px;text-wrap:pretty}
.r-exr-dots{flex:1 0 24px;height:4px;margin-bottom:6px;
  background:radial-gradient(circle,var(--r-ink-3) .85px,transparent 1.1px) 0 50%/6px 4px repeat-x;opacity:.75}
.r-exr[data-blank] .r-exr-k{color:transparent;box-shadow:none;
  background:linear-gradient(var(--r-paper-lo),var(--r-paper-lo)) 0 50%/100% 12px no-repeat}
.r-exr[data-blank] .r-exr-b{color:transparent;-webkit-box-decoration-break:clone;box-decoration-break:clone;
  background:linear-gradient(var(--r-paper-lo),var(--r-paper-lo)) 0 50%/100% 8px no-repeat}
.r-exr[data-blank] .r-exr-dots{visibility:hidden}
`;

export interface ExampleRuleProps {
  word?: string;
  line?: string;
  className?: string;
  style?: CSSProperties;
  /**
   * The rule's skeleton (a host's loading state, before it knows whether examples follow): the
   * same words, typeset and wrapped exactly as the rule, printed as blank paper bars, so the rows
   * that land under a real rule take the place the skeleton held. Hidden from screen readers and
   * from `[data-example-rule]` (it is not a rule yet).
   */
  blank?: boolean;
}

/** The rule itself, as a block. Hosts put it in a grid cell, a table cell or a list item. */
export function ExampleRule({ word = EXAMPLE_RULE.word, line = EXAMPLE_RULE.line, className, style, blank }: ExampleRuleProps): ReactNode {
  return (
    <div
      className={className ? `r-exr ${className}` : "r-exr"}
      style={style}
      data-example-rule={blank ? undefined : ""}
      data-blank={blank ? "" : undefined}
      aria-hidden={blank || undefined}
    >
      <style href="rcpt-example-rule" precedence="medium">
        {EXAMPLE_RULE_CSS}
      </style>
      <span className="r-exr-m">
        <span className="r-exr-k">{word}</span>
        <span className="r-exr-t">{blank ? <span className="r-exr-b">{line}</span> : line}</span>
      </span>
      <span className="r-exr-dots" aria-hidden="true" />
    </div>
  );
}

/**
 * Where the example segment starts in a list the API filled (`fill`): the index of the first demo
 * row, or -1 when there is no example segment to mark (no fill, or no demo row on the list).
 * Every row from there on is a demo row by construction (the API puts them after every live one);
 * the `every` check keeps a list that is not in that shape from ever getting a rule mid-way.
 */
export function exampleStart<T extends { demo?: boolean }>(rows: readonly T[], fill: boolean): number {
  if (!fill) return -1;
  const i = rows.findIndex((r) => r.demo === true);
  if (i < 0) return -1;
  return rows.slice(i).every((r) => r.demo === true) ? i : -1;
}

/**
 * A row's rank on a filled list: 1..n for the live rows, `null` for every example row. An example
 * is never ranked, so its number can never read as a place in the live order (at three live
 * callers, an example printed "3 +3.50%" under "1 +2.00%"); it prints DotoNum's absent dash in the
 * rank column instead. `ex` is `exampleStart`'s answer; -1 ranks every row.
 */
export function rankOf(i: number, ex: number): number | null {
  return ex >= 0 && i >= ex ? null : i + 1;
}

/**
 * Sort a filled list without letting the segments mix: the live rows sorted among themselves, then
 * the example rows sorted among themselves. Outside fill, one sort over everything, as before.
 */
export function sortSegments<T extends { demo?: boolean }>(rows: readonly T[], fill: boolean, cmp: (a: T, b: T) => number): T[] {
  if (!fill) return [...rows].sort(cmp);
  const live = rows.filter((r) => r.demo !== true).sort(cmp);
  const ex = rows.filter((r) => r.demo === true).sort(cmp);
  return [...live, ...ex];
}
