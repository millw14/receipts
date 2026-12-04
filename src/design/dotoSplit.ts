/**
 * src/design/dotoSplit.ts — the PURE half of DotoNum (DESIGN v1.1 §7.13).
 * Owner `dsys`. Moved out of DotoNum.tsx on ERRATA 2026-12-04 05:32.
 *
 * NO 'use client', NO React, NO CSS import — on purpose. `DotoNum.tsx` is a
 * client module, so everything it exports reaches a server module as a CLIENT
 * REFERENCE: calling `splitDotoNum` from the OG route threw "Attempted to call
 * splitDotoNum() from the server". The glyph policy is plain string arithmetic
 * and has to be callable from both sides of the boundary, so it lives here and
 * `DotoNum.tsx` re-exports every name below. Client code keeps importing from
 * `@/design/DotoNum`; SERVER code (Satori OG, route handlers) imports from
 * `@/design/dotoSplit` directly.
 *
 * What stays in DotoNum.tsx: the component, its props, the burn/roll state and
 * `DOTO_RUN_CLASS` — the bare class token has exactly one emitter, and
 * `__tests__/doto-no-dot.test.ts` asserts that it is DotoNum.tsx.
 */

export type DotoUnit = "" | "%" | "×" | "/" | "USDC" | "SOL" | "bps" | "bp";

/** The minus sign is U+2212, never hyphen-minus (§7.13). */
export const MINUS = "−";

export interface DotoRun {
  t: "doto" | "dp" | "mono" | "dash";
  s: string;
}

/**
 * The options of the split. The six shared with `DotoNumProps` carry the same
 * meaning and are documented there, prop by prop; `DotoNum` passes its own
 * through unchanged, so the two cannot drift without tsc failing that call.
 */
export interface SplitOptions {
  /** Fraction digits; default `defaultFrac(value, unit)`. Clamped into `[0, FRAC_MAX]`. */
  frac?: number;
  /** The value is a FRACTION to print as a percentage (x 100). Throws on a string value. */
  pct?: boolean;
  /** `'always'` prints a leading `+` on positives. Default `'auto'`. */
  sign?: "always" | "auto" | "never";
  unit?: DotoUnit;
  /** Thousands grouping. Default true for |value| >= 10000, else false. */
  group?: boolean;
  /** ABSENT STATE ONLY: the whole-part dash count. Default `ABSENT_WHOLE_DEFAULT`. */
  absentWhole?: number;
  /**
   * The group separator. Default `","`, which is what every caller that does not
   * know its rendered size (canvas text, the 3D mark board) keeps. `DotoNum` and
   * the OG cards pass `groupSeparator(size)`.
   */
  sep?: GroupSep;
}

/** U+2009 THIN SPACE: the group separator below `DOTO_COMMA_MIN_PX`. */
export const THIN_SPACE = "\u2009";
export type GroupSep = "," | typeof THIN_SPACE;
/** ERRATA 2026-12-03 19:11: Doto's comma reads as a period below 32 px. */
export const DOTO_COMMA_MIN_PX = 32;
/** The group separator `DotoNum` prints at `size` px. */
export const groupSeparator = (size: number): GroupSep => (size >= DOTO_COMMA_MIN_PX ? "," : THIN_SPACE);
/** Both separators, for stripping a grouped string back to its digits. */
const GROUP_RE = /[,\u2009]/g;

/**
 * `|n|` at `frac` decimals, with no sign and no grouping, ROUNDED THE WAY THE
 * TEXT IS: `fmtPrice` / `fmtPct` / `fmtInt` are `Intl.NumberFormat('en-US')`,
 * which rounds half away from zero on the number's shortest decimal spelling,
 * while `toFixed` rounds the exact binary double. The two disagree whenever the
 * double sits just under a half: 99999.995 is 99999.99499999… in binary, so
 * `toFixed(2)` drew `99999.99` in Doto beside text that read `100,000.00`, and
 * the OG card printed a different stop from the page it unfurls. Every split
 * and every grouping decision rounds here, so web, OG and text agree digit for
 * digit (og2, 2026-12-04).
 */
const FIXED = new Map<number, Intl.NumberFormat>();
export function fixedDigits(n: number, frac: number): string {
  let f = FIXED.get(frac);
  if (!f) {
    f = new Intl.NumberFormat("en-US", { minimumFractionDigits: frac, maximumFractionDigits: frac, useGrouping: false });
    FIXED.set(frac, f);
  }
  return f.format(Math.abs(n));
}

/**
 * Whether a price, a volume or a count groups its thousands: from 1,000 up, like
 * `en-US` (`fmtPrice`, `fmtInt`), and decided on the value AS IT PRINTS — the
 * rounded value, through the same `fixedDigits` the split uses. The callers used
 * to test the raw value, so 999.995 at two decimals rounded up to four digits
 * after the test had said "three": it printed `1000.00` where 1000 prints
 * `1,000.00`. Pass the result as `group`; `frac` is the same `frac` the number
 * is split with.
 */
export function groupsFrom1000(value: number, frac: number): boolean {
  if (!Number.isFinite(value)) return false;
  const digits = Number.isFinite(frac) ? Math.max(0, Math.min(FRAC_MAX, Math.round(frac))) : 0;
  return Number(fixedDigits(value, digits)) >= 1000;
}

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
 * and render the `dp` run as ONE Doto dot — a square the size of a rendered Doto
 * dot at that size (ERRATA 2026-12-03 18:57), not the 0.16em pitch — with its
 * bottom on the baseline; nothing draws a raw Doto string containing `.` or `%`.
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
      body = fixedDigits(Number(bare.replace(MINUS, "-")), frac);
    }
  } else {
    const n = o.pct ? value * 100 : value;
    if (!Number.isFinite(n)) throw new Error(`splitDotoNum: value must be finite, got ${String(value)}`);
    negative = n < 0;
    body = fixedDigits(n, frac);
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

/** Whether a unit is rendered as letters rather than a symbol (§7.13's table). */
export const isWordUnit = (u: DotoUnit): boolean => WORD_UNITS.has(u);
