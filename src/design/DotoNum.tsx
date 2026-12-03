"use client";
/**
 * src/design/DotoNum.tsx — the only component that renders a numeral, anywhere
 * in the product (DESIGN v1.1 §7.13). Owner `dsys`, Wave 1a.
 *
 * WHY IT EXISTS. Doto is a dot-matrix face and its punctuation does not survive
 * at numeral sizes: at 1440 the raw face renders `142.31` as `142,31` or
 * `142+31`, `+8.00%` as `+8+00%`, a trailing period as a sub-baseline dot
 * cluster, and `%` as a shape close to `X`. A perps exchange is on the judging
 * panel and a mangled price reads as a bug. So the glyph policy is enforced in
 * one place: digits, group separators and the two signs are Doto; the decimal
 * point is a substituted `.r-dp` span drawn as exactly one Doto dot; `%`, `x`,
 * `/`, `:`, `$` and every letter are Martian Mono 500 at 0.62em.
 *
 * GROUP SEPARATORS BY SIZE (ERRATA 2026-12-03 19:11). Below 32 px the group
 * separator is U+2009 THIN SPACE, not a comma: Doto's comma is a two-dot
 * descending pair that reads as a PERIOD at 18–20 px, so the nav printed the
 * slot `477,051,720` as `477.051.720` — a wrong number on screen. At >= 32 px
 * the comma's tail is legible and the comma stays. Doto carries U+2009 itself
 * (advance 0.2000 em, measured: it does not change with the fallback stack), so
 * the gap is two dot columns. Screen readers still get the comma form.
 *
 * `splitDotoNum` is the same policy without React, for Satori OG and canvas
 * text. `DotoNum` renders its runs; nothing re-implements the split.
 *
 * React + CSS only (BUILD-PLAN §1 rule 5): the burn is a CSS transition, not gsap.
 */
import { useEffect, useState, type CSSProperties } from "react";
import "./paper.css";

export type DotoUnit = "" | "%" | "×" | "/" | "USDC" | "SOL" | "bps" | "bp";
export type DotoTone = "ink" | "ink-2" | "ink-3" | "long" | "short" | "violet" | "paper";

/** The minus sign is U+2212, never hyphen-minus (§7.13). */
export const MINUS = "−";

export interface DotoNumProps {
  /**
   * Number, a pre-formatted string of `[+-]?digits[.digits]?` (group commas
   * allowed, because this component's own output must round-trip), or `null`
   * for the ABSENT state of §7.13.
   */
  value: number | string | null;
  /**
   * ABSENT STATE ONLY: the whole-part digit count the dashes draw. Default 3,
   * so `frac={2}` alone gives `———.——` (§4.2's SSR line); the HUD slot passes
   * `absentWhole={9} group frac={0}` and gets `———,———,———` (§5.8).
   *
   * Truncated and clamped into `[1, ABSENT_WHOLE_MAX]`; a non-finite value falls
   * back to the default 3, exactly as an omitted one does.
   */
  absentWhole?: number;
  /**
   * Fraction digits, on BOTH the present and the absent path — the two must agree
   * or §8.5's null -> number burn changes meaning mid-transition. The default is
   * NOT inferred from what the number "means" — the component cannot know that —
   * it is the mechanical rule on the two inputs in `defaultFrac` below. `frac` is
   * only ever passed to override it.
   *
   * Truncated and clamped into `[0, FRAC_MAX]`; a non-finite value falls back to
   * `defaultFrac`, exactly as an omitted one does. Note that `defaultFrac` of an
   * ABSENT value is 0 and cannot be otherwise, so a field whose present form has
   * fraction digits must pass `frac` explicitly or the dash row will be narrower
   * than the number that replaces it.
   */
  frac?: number;
  /**
   * The value is a FRACTION to be printed as a percentage: multiply by 100
   * before formatting. Required on every field §5.8's data contract declares as
   * a fraction (`winRate`, `avgReturn`), because `unit="%"` alone only appends
   * the sign and would print `0.62%`. `pct` and a string `value` are mutually
   * exclusive and that combination throws — unconditionally, and above every
   * early return. `pct` with `value={null}` does NOT throw: it is ignored, like
   * `sign`, because an absent value has no magnitude to multiply and because
   * `pct` is a static prop on a field whose VALUE is what goes absent.
   */
  pct?: boolean;
  /** `'always'` prints a leading `+` on positives. Default `'auto'`. */
  sign?: "always" | "auto" | "never";
  unit?: DotoUnit;
  /** px in the app, u in the intro; resolved against `--r-u` by the caller. */
  size: number;
  tone?: DotoTone;
  /** Thousands grouping. Default true for |value| >= 10000, else false. */
  group?: boolean;
  /** Re-burn the changed digits on change (§5.6 item 3). Default true. */
  burn?: boolean;
  /**
   * Overrides the screen-reader string. Default is the formatted value + unit —
   * except in the ABSENT state, where the default is the word `unavailable` and
   * NEVER the row of dashes, which is meaningless read aloud (§7.13).
   */
  label?: string;
  className?: string;
}

export interface DotoRun {
  t: "doto" | "dp" | "mono" | "dash";
  s: string;
}

export type SplitOptions = Pick<DotoNumProps, "frac" | "pct" | "sign" | "unit" | "group" | "absentWhole"> & {
  /**
   * The group separator. Default `","`, which is what every caller that does not
   * know its rendered size (Satori OG, canvas text, the 3D mark board) keeps.
   * `DotoNum` passes `groupSeparator(size)`.
   */
  sep?: GroupSep;
};

/** U+2009 THIN SPACE: the group separator below `DOTO_COMMA_MIN_PX`. */
export const THIN_SPACE = "\u2009";
export type GroupSep = "," | typeof THIN_SPACE;
/** ERRATA 2026-12-03 19:11: Doto's comma reads as a period below 32 px. */
export const DOTO_COMMA_MIN_PX = 32;
/** The group separator `DotoNum` prints at `size` px. */
export const groupSeparator = (size: number): GroupSep => (size >= DOTO_COMMA_MIN_PX ? "," : THIN_SPACE);
/** Both separators, for stripping a grouped string back to its digits. */
const GROUP_RE = /[,\u2009]/g;
/** The point a NON-Doto face prints in its own glyph (Martian Mono, below 18px). */
const POINT = ".";

const DEV = process.env.NODE_ENV !== "production";

/** §7.13's default whole-part dash count, so `frac={2}` alone gives `———.——`. */
export const ABSENT_WHOLE_DEFAULT = 3;
/** The absent state's character. One per absent digit, each a substituted span. */
export const DASH = "—";
/** The screen-reader string for the absent state when no `label` is given. */
export const ABSENT_READING = "unavailable";

/** The units that are a letter run rather than a symbol run. */
const WORD_UNITS = new Set<string>(["USDC", "SOL", "bps", "bp"]);

/**
 * The class every Doto digit run carries.
 *
 * It is exported, and a token this small is exported for a reason: §7.13's
 * single-owner rule is enforced by `__tests__/doto-no-dot.test.ts`, which asserts
 * that exactly ONE module under the scanned roots spells the bare token. Anything
 * that needs to SELECT the class — a dev probe's `querySelector`, an accept's
 * alias list — writes `.${DOTO_RUN_CLASS}` or imports this constant, so a second
 * bare spelling in the tree means a second EMITTER and not a mention.
 */
export const DOTO_RUN_CLASS = "r-num-doto";

/**
 * §7.13's two banned characters, in one guard that BOTH Doto renderers use.
 *
 * Doto is a dot-matrix face whose punctuation does not survive at display sizes:
 * a trailing period draws as a sub-baseline dot cluster and `%` as a shape close
 * to `X`. The policy was enforced here for numerals from the start; it was
 * UNENFORCED for Doto TEXT until 2026-12-03, because `Burn` carried no throw and
 * `doto-no-dot.test.ts` matched no `<Burn>` element. §4.3's hero title and every
 * §4.4 beat title go through `Burn`, so the largest type in the product was the
 * one place the rule could not fail. Both halves now call this.
 *
 * DEV only: a throw is an author-time instrument, and a production surface that
 * has already shipped a mangled stop is better than a production surface that
 * white-screens. `splitDotoNum`'s MALFORMED-STRING throw is a different animal
 * and stays unconditional — a malformed string has no correct rendering at all.
 */
export function assertDotoText(text: string, where: string): void {
  if (!DEV || !/[.%]/.test(text)) return;
  throw new Error(
    `${where}: Doto may never render '.' or '%' (DESIGN §7.13). Got ${JSON.stringify(text)}. ` +
      `Substitute instead: a decimal point OR a sentence stop is a ` +
      `<span className="r-dp" aria-hidden="true" /> — one Doto dot cell, sitting ON the ` +
      `baseline — and '%' is Martian Mono 500 at 0.62em. A NUMBER goes through <DotoNum>, ` +
      `which does both for you. A TITLE composes its own stop, which is what DESIGN §4.4 ` +
      `means by "the comma is a Doto glyph; the final period is a .r-dp span, never a Doto ` +
      `glyph": write <Burn>Call it</Burn><span className="r-dp" aria-hidden="true" />.`,
  );
}

/**
 * The widest dash row and the widest fraction the component will draw.
 *
 * Both are bounds on a LOOP and on `toFixed`, not taste: §5.8's widest field is
 * the 9-digit slot and `toFixed` accepts 0–100, so these are generous by an order
 * of magnitude in the direction a caller might plausibly mean, and finite in the
 * direction that killed the process. A number over the bound is clamped, not
 * refused: an over-wide dash row is a cosmetic wrong, and the burn it sits in
 * (§8.5) is worth more than a crash.
 */
export const ABSENT_WHOLE_MAX = 64;
export const FRAC_MAX = 20;

/** Truncate toward zero, then clamp into `[lo, hi]`. Finite in, finite out. */
const clampInt = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.trunc(n)));

/**
 * THE MECHANICAL `frac` RULE (§7.13), as a pure function of (value, unit).
 *
 * In order, first match wins:
 *   1. `value` is a string -> the digits already after its '.', or 0 if none.
 *      A string carries its own digits: that is what makes `splitDotoNum('7.5')`
 *      print `7.5` and not `7.50`.
 *   2. unit is '%' | 'bps' | 'bp'                              -> 2
 *   3. unit is 'USDC' | 'SOL'                                  -> 2
 *   4. unit is '' and the value is NOT an integer               -> 2
 *   5. unit is '' | 'x' | '/' and the value IS an integer       -> 0
 *   6. anything left ('x' or '/' with a non-integer)            -> 2
 *
 * Rules 3 and 4 are §7.13's one line "'USDC' or 'SOL' or '' with a non-integer
 * value -> 2" split in two, because money always shows its minor unit: `10 USDC`
 * is printed `10.00USDC` and an integer price is not a different kind of price.
 * The rule is unit-tested as a pure function in `__tests__/doto-no-dot.test.ts`.
 */
export function defaultFrac(value: number | string | null, unit: DotoUnit = ""): number {
  // The absent state has no value to infer from, so the dash count after the
  // point defaults to 0 and `frac` is the only way to ask for one (§7.13).
  if (value === null) return 0;
  if (typeof value === "string") {
    const dot = value.indexOf(".");
    return dot === -1 ? 0 : value.length - dot - 1;
  }
  if (unit === "%" || unit === "bps" || unit === "bp") return 2;
  if (unit === "USDC" || unit === "SOL") return 2;
  // '' | 'x' | '/': 0 on an integer, 2 otherwise.
  return Number.isInteger(value) ? 0 : 2;
}

/**
 * The glyph policy of §7.13, with no React. Satori OG and canvas text call this
 * and render the `dp` run as a square of side 0.16em with its bottom on the
 * baseline; nothing draws a raw Doto string containing `.` or `%`.
 *
 * The runs carry NO spacing characters: the 0.08em space before a symbol unit
 * and the 0.06em bearing after a sign are CSS, so `runs.map(r => r.s).join('')`
 * is the bare printed string and is comparable byte for byte.
 */
export function splitDotoNum(value: number | string | null, o: SplitOptions = {}): DotoRun[] {
  const unit = o.unit ?? "";
  const sign = o.sign ?? "auto";
  const sep: GroupSep = o.sep ?? ",";

  /*
   * THE PCT GUARD SITS ABOVE EVERY EARLY RETURN (RULED 2026-12-03).
   *
   * It used to sit below the absent block, so whether it could be reached at all
   * depended on the order of two unrelated branches. Order is not a contract.
   *
   * It does NOT fire on `value={null}`, and that is deliberate rather than an
   * oversight. §4.12's leaderboard cell is
   * `<DotoNum pct unit="%" frac={2} value={row.winRate ?? null} />`: `pct` is a
   * STATIC prop describing the FIELD, and the value is the thing that goes
   * absent. Throwing here would crash the leaderboard on exactly the data state
   * the absent state was added to render. §7.13's absent-state table puts `sign`
   * in the same class — ignored, because an absent value has no sign — and `pct`
   * follows it, because an absent value has no magnitude to multiply. A STRING
   * is different: a string had to be typed by a caller, and it carries its own
   * digits, so `pct` on one is a statement about the value that is false.
   */
  if (o.pct && typeof value === "string") {
    /*
     * A string value keeps its own digits, so multiplying it by 100 is a caller
     * bug and silently printing `0.62%` is the failure this throw prevents: a
     * win rate shown as 0.62 % instead of 62 % is a wrong number on a trading
     * surface, not a formatting nit. Fractions stay fractions all the way to
     * here (§5.8 rule 5) and only this component converts them.
     */
    throw new Error(
      `splitDotoNum: pct is for a FRACTION, and a string value keeps its own digits. ` +
        `Got value=${JSON.stringify(value)} with pct:true. Pass the number ${Number(value)} ` +
        `(or drop pct and pass the already-multiplied string).`,
    );
  }

  /*
   * COERCE ONCE, AND USE IT ON BOTH BRANCHES (RULED 2026-12-03).
   *
   * The two numeric options used to be read separately by the two branches, with
   * different arithmetic, and the disagreement was the defect — not the raw
   * inputs. Measured on the version before this commit:
   *
   *   absentWhole: Infinity  -> the dash loop never terminates. It does NOT
   *                            raise 'Invalid array length': the array grows
   *                            until the heap dies. Measured under vitest: a
   *                            FATAL out-of-memory at 4 GB and SIGABRT, i.e. the
   *                            renderer process, not a React error boundary.
   *   frac: Infinity         -> the same loop, the same death.
   *   absentWhole: NaN       -> `Math.max(1, NaN)` is NaN, `0 < NaN` is false,
   *                            so the row renders as the EMPTY STRING: no
   *                            dashes, no throw, silently nothing where a number
   *                            belongs. The `value={0}` bug in another costume.
   *   frac: -1               -> clamped to 0 on the absent path and NOT on the
   *                            present path, so the SAME props drew a tidy
   *                            `———` while the data was absent and threw a
   *                            RangeError out of `toFixed` the moment the real
   *                            number landed. That transition IS §8.5's
   *                            null -> number burn, which is the whole reason
   *                            the absent state exists, so the asymmetry put the
   *                            failure precisely where it could not be seen in
   *                            advance.
   *
   * Hence: one expression per option, above both branches, with the fallback
   * being the DOCUMENTED default rather than a second rule. A non-finite option
   * is not a value at all and falls back exactly as an omitted one does, which
   * is why `Number.isFinite` and not a clamp of NaN (clamping NaN yields NaN).
   * `defaultFrac(null, unit)` is 0, so the absent path keeps §7.13's "defaults
   * to 0 when there is no value to infer from" without a branch of its own.
   */
  const absentWhole = Number.isFinite(o.absentWhole)
    ? clampInt(o.absentWhole as number, 1, ABSENT_WHOLE_MAX)
    : ABSENT_WHOLE_DEFAULT;
  const frac = Number.isFinite(o.frac) ? clampInt(o.frac as number, 0, FRAC_MAX) : defaultFrac(value, unit);
  /*
   * An OVERRIDE is a finite `frac`, not merely a present one. `frac: NaN` must
   * behave as an omitted `frac` on the string path too, or `'7.5'` would be
   * re-formatted through `Number` by an option that carried no number.
   */
  const fracOverridden = Number.isFinite(o.frac);

  /*
   * THE ABSENT STATE (§7.13, added 2026-12-03). `value={null}` and nothing else.
   *
   * `value={0}` must keep printing `0` — zero calls and a 0.00 % return are real
   * numbers — so the state cannot be reached by a sentinel. A consumer maps
   * §5.8's own sentinel at the call site: `value={data.slot || null}`.
   *
   * One run per absent digit, and the GROUP COMMAS ARE THEIR OWN RUNS: a comma
   * cannot sit inside a dash run, because a dash run is drawn as a substituted
   * 0.60 x 0.08 em box and not as text. Keeping them separate is what lets
   * `joinDotoRuns` still spell the printed string byte for byte, which is what
   * Satori OG and canvas text (call sites 2 and 3) rely on.
   *
   * `sign` and `pct` are ignored: an absent value has no sign and no magnitude.
   * `unit` is still printed, in Martian, unchanged.
   */
  if (value === null) {
    const whole = absentWhole;
    const runs: DotoRun[] = [];
    for (let i = 0; i < whole; i++) {
      // Grouped exactly as a number of `whole` digits would be: a separator
      // falls before every run of three that is not the leading group.
      if (o.group && i > 0 && (whole - i) % 3 === 0) runs.push({ t: "doto", s: sep });
      runs.push({ t: "dash", s: DASH });
    }
    if (frac > 0) {
      runs.push({ t: "dp", s: "." });
      for (let i = 0; i < frac; i++) runs.push({ t: "dash", s: DASH });
    }
    if (unit) runs.push({ t: "mono", s: unit });
    return runs;
  }

  let negative: boolean;
  let body: string;
  /** True when the input string already carried its group separators. */
  let hadGroups = false;

  if (typeof value === "string") {
    const raw = value.trim();
    /*
     * `'1,234'` IS THIS COMPONENT'S OWN OUTPUT AND MUST ROUND-TRIP, so the group
     * separators come off before the match — the comma AND the thin space, since
     * either may be what `joinDotoRuns` spelled. A separator is never part of the
     * number's grammar — it is a rendering of `group` — and a value that has been
     * through `joinDotoRuns` and back used to throw on its own output.
     */
    hadGroups = /[,\u2009]/.test(raw);
    const bare = hadGroups ? raw.replace(GROUP_RE, "") : raw;
    // The sign class is authored `[-+−]`, with the hyphen FIRST: `[+-−]`
    // is a character RANGE from U+002B to U+2212 and swallows every digit, which
    // printed `7.5` as `0.5` because the `7` was eaten as the sign.
    const m = /^([-+−]?)(\d*)(?:\.(\d*))?$/.exec(bare);
    /*
     * The malformed-string throw STAYS — it is what caught `[+-−]` being a
     * character range. But a row of em dashes is not an input at all, and the
     * message has to say so, because the unreachable absent state was reached
     * by callers passing `'———.——'` and getting this error inside render.
     *
     * A MATCH WITH NO DIGIT IS MALFORMED TOO (RULED 2026-12-03, and this is the
     * decision the ruling asked for). `(\d*)` is happy to match nothing, so
     * `''`, `'-'`, `'+'`, `'−'` and `'.'` all matched and all printed `0` — a
     * real number where the data holds none, which is the `value={0}` bug in
     * another costume and is a PRICE on this surface.
     *
     * It throws rather than falling back to the absent state, because the absent
     * state is MEANT: §7.13's table gives it `absentWhole` / `frac` / `group`,
     * and a caller that reached `''` chose none of them — it leaked a formatting
     * accident. Drawing three dashes would hide the caller's bug and then shift
     * the row's width when the real number landed. Nothing conforming can reach
     * it: §5.8's documented idiom is `value={data.slot || null}` and `''` is
     * falsy, so it maps to `null` before it arrives.
     */
    if (!m || (m[2] === "" && (m[3] ?? "") === "")) {
      throw new Error(
        `splitDotoNum: value string must be [+-]?digits[.digits]?, with optional group commas, ` +
          `and must carry at least one digit. Got ${JSON.stringify(value)}. If there is NO ` +
          `number to print, pass value={null} — §7.13's absent state draws the dash row itself ` +
          `(absentWhole / frac / group), and neither a row of dashes nor an empty string is an input.`,
      );
    }
    negative = m[1] === "-" || m[1] === MINUS;
    const whole = m[2] === "" ? "0" : m[2];
    if (!fracOverridden) {
      // No override: the string keeps its own digits, verbatim.
      body = m[3] === undefined ? whole : `${whole}.${m[3]}`;
    } else {
      // An override re-formats through the number, so it rounds, not truncates.
      body = Math.abs(Number(bare.replace(MINUS, "-"))).toFixed(frac);
    }
  } else {
    const n = o.pct ? value * 100 : value;
    if (!Number.isFinite(n)) throw new Error(`splitDotoNum: value must be finite, got ${String(value)}`);
    negative = n < 0;
    body = Math.abs(n).toFixed(frac);
  }

  const dot = body.indexOf(".");
  let whole = dot === -1 ? body : body.slice(0, dot);
  const dec = dot === -1 ? "" : body.slice(dot + 1);

  /*
   * A string that arrived already grouped stays grouped, whatever its magnitude:
   * that is the round-trip. `'1,234'` is 1234, which is under the 10000 default,
   * so inferring from the magnitude alone would print `1234` and break it.
   */
  const grouped = o.group ?? (hadGroups || Number(whole) >= 10000);
  if (grouped) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

  const runs: DotoRun[] = [];
  if (negative && sign !== "never") runs.push({ t: "doto", s: MINUS });
  else if (!negative && sign === "always") runs.push({ t: "doto", s: "+" });

  runs.push({ t: "doto", s: whole });
  if (dec) {
    runs.push({ t: "dp", s: "." });
    runs.push({ t: "doto", s: dec });
  }
  if (unit) runs.push({ t: "mono", s: unit });

  for (const r of runs) {
    if (r.t === "doto") assertDotoText(r.s, "splitDotoNum: a Doto run");
  }
  return runs;
}

/** The plain string the runs spell, for the screen-reader line and `aria-label`. */
export const joinDotoRuns = (runs: readonly DotoRun[]): string => runs.map((r) => r.s).join("");

/** Doto's weight by size (§5.3), applied to the rendered weight and the burn target. */
export function dotoWeight(size: number): 850 | 820 | 760 {
  if (size >= 64) return 760;
  if (size >= 32) return 820;
  return 850;
}

/** §7.13's 18px rule: below it the whole string is Martian Mono 500, tabular. */
export const DOTO_MIN_PX = 18;
/** §5.6 item 3: below 24px the burn is too subtle, so changed digits roll. */
export const DOTO_ROLL_BELOW_PX = 24;

const TONE_VAR: Record<DotoTone, string> = {
  ink: "var(--r-ink)",
  "ink-2": "var(--r-ink-2)",
  "ink-3": "var(--r-ink-3)",
  long: "var(--r-long)",
  short: "var(--r-short)",
  violet: "var(--r-violet)",
  paper: "var(--r-paper-hi)",
};

/**
 * WHICH DIGIT IS WHICH ACROSS A CHANGE. A run's digits are matched to the previous
 * value's by place, not by index: the whole part from its units digit leftward,
 * the fraction from the point rightward. So `999 -> 1,000` lines the units up,
 * and only the positions whose digit actually changed roll or burn (§5.6 item 3:
 * "live ticks re-burn ONLY the changed digits").
 */
type RunRole = "whole" | "frac";
type RoleMap = Partial<Record<RunRole, string>>;

/** The digit runs of a split, keyed by place. The absent state has none: `{}`. */
function roleMap(runs: readonly DotoRun[]): RoleMap {
  const out: RoleMap = {};
  let afterPoint = false;
  for (const r of runs) {
    if (r.t === "dp") afterPoint = true;
    else if (r.t === "doto" && /\d/.test(r.s)) out[afterPoint ? "frac" : "whole"] = r.s;
  }
  return out;
}

/**
 * One Doto run, split per character only when it has to burn or roll.
 *
 * `prev` is the same place's digits in the previous value: `null` when there is
 * no previous value (first paint — everything burns or rolls in), `""` when the
 * previous value had no digits there (the absent state).
 *
 * THE ODOMETER (ERRATA 2026-12-03 19:11). Each changed digit is one wheel: the
 * new digit is the `.r-num-g` and the outgoing one is its `::after`, parked one
 * `--r-roll-pitch` below it and read from `data-prev`. ONE transform moves both,
 * so the outgoing digit rolls out exactly as the new one rolls in — they cannot
 * drift apart, and a consumer that cancels the transform (HudTape's in-place
 * interpolation tick) leaves the new digit in place and the old one parked out of
 * sight below the window. As first built there was no outgoing digit at all: the
 * old one vanished and the new one dropped into an empty slot.
 *
 * Group separators do not roll and are not wrapped in a window: only a digit
 * changes, and a separator in a clip window was exactly what lost its tail.
 */
function DotoRunSpan({
  s,
  burn,
  roll,
  sign,
  prev,
  fromEnd,
}: {
  s: string;
  burn: boolean;
  roll: boolean;
  sign: boolean;
  prev: string | null;
  fromEnd: boolean;
}) {
  const cls = sign ? `${DOTO_RUN_CLASS} r-num-sign` : DOTO_RUN_CLASS;
  if (!burn && !roll) {
    return (
      <span aria-hidden="true" className={cls}>
        {s}
      </span>
    );
  }
  const chars = [...s];
  const was = prev === null ? null : [...prev];
  return (
    <span aria-hidden="true" className={cls}>
      {chars.map((ch, i) => {
        const place = fromEnd ? chars.length - 1 - i : i;
        const before = was === null ? undefined : fromEnd ? was[was.length - 1 - place] : was[place];
        const fresh = was === null || before !== ch;
        const key = `${place}-${ch}`;
        const digit = /\d/.test(ch);
        if (roll && !digit) {
          return (
            <span key={key} className="r-num-sep">
              {ch}
            </span>
          );
        }
        if (roll) {
          const out = fresh && before !== undefined && /\d/.test(before) ? before : undefined;
          return (
            <span key={key} className="r-num-roll">
              <span className="r-num-g" data-ch={ch} data-fresh={fresh ? "1" : undefined} data-prev={out}>
                {ch}
              </span>
            </span>
          );
        }
        return (
          <span key={key} className="r-num-g" data-ch={ch} data-fresh={fresh ? "1" : undefined}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}

/** What a burn/roll has already been given its pre-frame for, and what came before it. */
interface LitState {
  /** The printed string that has had its pre-burn frame. */
  text: string | null;
  /** That string's digit runs. */
  roles: RoleMap | null;
  /** The digit runs of the value BEFORE it: what the lit digits rolled out of. */
  was: RoleMap | null;
}

/**
 * Output DOM (§7.13): one readable string for assistive technology, and the
 * split runs hidden from it.
 *
 * ```html
 * <span class="r-num" style="--r-fs:20px">
 *   <span class="sr-only">142.31</span>
 *   <span aria-hidden="true" class="r-num-doto">142</span><span aria-hidden="true" class="r-dp"></span><span aria-hidden="true" class="r-num-doto">31</span>
 * </span>
 * ```
 */
export function DotoNum(p: DotoNumProps) {
  const absent = p.value === null;
  const runs = splitDotoNum(p.value, {
    frac: p.frac,
    pct: p.pct,
    sign: p.sign,
    unit: p.unit,
    group: p.group,
    absentWhole: p.absentWhole,
    sep: groupSeparator(p.size),
  });
  const plain = joinDotoRuns(runs);
  /*
   * The sr-only string is `label ?? 'unavailable'` in the absent state and is
   * NEVER the row of dashes, which is meaningless read aloud (§7.13). Consumers
   * pass `label="Solana slot unavailable"`. A thin-space group separator is a
   * rendering, so the reading takes the comma: `477,051,720` is one number to a
   * screen reader and `477 051 720` is three.
   */
  const reading = absent ? (p.label ?? ABSENT_READING) : (p.label ?? plain.replaceAll(THIN_SPACE, ","));
  const doto = p.size >= DOTO_MIN_PX;
  const burn = (p.burn ?? true) && doto && p.size >= DOTO_ROLL_BELOW_PX;
  const roll = (p.burn ?? true) && doto && p.size < DOTO_ROLL_BELOW_PX;

  /*
   * The pre-burn pass. The spans render with `data-burn="pre"` (--r-preheat at
   * wght 120, or one roll pitch up) and the attribute flips on the next frame,
   * so the CSS transition in `paper.css` runs. Keyed on the printed string, so a
   * live tick re-burns only after the digits actually changed — the first paint
   * and every change burn, a re-render with the same value does not.
   *
   * `lit.text` is the string that has already been given its pre-burn frame, and
   * `lit` is DERIVED from it rather than latched by a ref the effect writes. A
   * ref latch loses the burn outright under StrictMode's mount -> unmount ->
   * mount: the first pass records the string and its rAF is cancelled by the
   * cleanup, then the second pass sees its own record and returns early, so
   * `lit` never becomes true. Measured before that change: `data-burn` read
   * `"pre"` on every `.r-num` on /dev/type, forever.
   *
   * WHAT CHANGED is read against the last LIT value, never against the previous
   * render: before the flip that is `lit.roles`, after it `lit.was` — the same
   * value either way, so a digit's `data-fresh` / `data-prev` do not move across
   * the flip and the outgoing digit stays the same digit for the whole roll.
   */
  const [lit, setLit] = useState<LitState>({ text: null, roles: null, was: null });
  const isLit = lit.text === plain;
  const before = isLit ? lit.was : lit.roles;
  const rolesKey = JSON.stringify(roleMap(runs));
  useEffect(() => {
    if (!burn && !roll) return;
    if (lit.text === plain) return;
    const id = requestAnimationFrame(() =>
      setLit((l) => ({ text: plain, roles: JSON.parse(rolesKey) as RoleMap, was: l.roles })),
    );
    return () => cancelAnimationFrame(id);
  }, [plain, burn, roll, lit.text, rolesKey]);

  const style: Record<string, string> = {
    "--r-fs": `${p.size}px`,
    "--r-num-tone": TONE_VAR[p.tone ?? "ink"],
  };

  /*
   * The sub-18px path collapses the whole string into one Martian run — but only
   * when there IS a string. The absent state always renders its runs, because
   * §7.13's dash is never a Doto glyph AND never a Martian glyph: it is a
   * substituted box at both sizes, so collapsing it would print a real em dash
   * whose advance is not the digit advance.
   */
  const collapseToMono = !doto && !absent;
  const cls = [absent ? "r-num r-num-absent" : "r-num", p.className].filter(Boolean).join(" ");

  let afterPoint = false;
  return (
    <span
      className={cls}
      style={style as CSSProperties}
      data-doto-wght={doto ? dotoWeight(p.size) : undefined}
      data-doto={doto ? "1" : "0"}
      data-absent={absent ? "1" : undefined}
      data-burn={burn || roll ? (isLit ? "on" : "pre") : undefined}
    >
      <span className="sr-only">{reading}</span>
      {collapseToMono ? (
        <span aria-hidden="true" className="r-num-mono">
          {plain}
        </span>
      ) : (
        runs.map((r, i) => {
          if (r.t === "dp") {
            afterPoint = true;
            // `.r-dp` is one DOTO dot and is drawn only beside Doto (ERRATA
            // 2026-12-03 18:57). Below 18px the separators are Martian, so the
            // point is Martian's own period, as it is in the collapsed string.
            if (!doto) {
              return (
                <span key={i} aria-hidden="true" className="r-num-mono">
                  {POINT}
                </span>
              );
            }
            return <span key={i} aria-hidden="true" className="r-dp" />;
          }
          if (r.t === "dash") return <span key={i} aria-hidden="true" className="r-num-dash" />;
          if (r.t === "mono") {
            return (
              <span key={i} aria-hidden="true" className="r-num-unit">
                {r.s}
              </span>
            );
          }
          if (!doto) {
            // Absent, below 18px: the separators are Martian, the dashes stay boxes.
            return (
              <span key={i} aria-hidden="true" className="r-num-mono">
                {r.s}
              </span>
            );
          }
          const hasDigit = /\d/.test(r.s);
          const place: RunRole = afterPoint ? "frac" : "whole";
          return (
            <DotoRunSpan
              key={i}
              s={r.s}
              burn={burn && hasDigit}
              roll={roll && hasDigit}
              sign={r.s === MINUS || r.s === "+"}
              prev={before === null ? null : (before[place] ?? "")}
              fromEnd={!afterPoint}
            />
          );
        })
      )}
    </span>
  );
}

/** Whether a unit is rendered as letters rather than a symbol (§7.13's table). */
export const isWordUnit = (u: DotoUnit): boolean => WORD_UNITS.has(u);
