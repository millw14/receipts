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
 * one place: digits, commas and the two signs are Doto; the decimal point is a
 * substituted `.r-dp` span of exactly one Doto dot cell; `%`, `x`, `/`, `:`, `$`
 * and every letter are Martian Mono 500 at 0.62em.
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
   */
  absentWhole?: number;
  /**
   * Fraction digits. The default is NOT inferred from what the number "means" —
   * the component cannot know that — it is the mechanical rule on the two inputs
   * in `defaultFrac` below. `frac` is only ever passed to override it.
   */
  frac?: number;
  /**
   * The value is a FRACTION to be printed as a percentage: multiply by 100
   * before formatting. Required on every field §5.8's data contract declares as
   * a fraction (`winRate`, `avgReturn`), because `unit="%"` alone only appends
   * the sign and would print `0.62%`. `pct` and a string `value` are mutually
   * exclusive and that combination throws in development.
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

export type SplitOptions = Pick<DotoNumProps, "frac" | "pct" | "sign" | "unit" | "group" | "absentWhole">;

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
    const whole = Math.max(1, Math.trunc(o.absentWhole ?? ABSENT_WHOLE_DEFAULT));
    const frac = Math.max(0, Math.trunc(o.frac ?? 0));
    const runs: DotoRun[] = [];
    for (let i = 0; i < whole; i++) {
      // Grouped exactly as a number of `whole` digits would be: a separator
      // falls before every run of three that is not the leading group.
      if (o.group && i > 0 && (whole - i) % 3 === 0) runs.push({ t: "doto", s: "," });
      runs.push({ t: "dash", s: DASH });
    }
    if (frac > 0) {
      runs.push({ t: "dp", s: "." });
      for (let i = 0; i < frac; i++) runs.push({ t: "dash", s: DASH });
    }
    if (unit) runs.push({ t: "mono", s: unit });
    return runs;
  }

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

  const frac = o.frac ?? defaultFrac(value, unit);

  let negative: boolean;
  let body: string;
  /** True when the input string already carried its group separators. */
  let hadCommas = false;

  if (typeof value === "string") {
    const raw = value.trim();
    /*
     * `'1,234'` IS THIS COMPONENT'S OWN OUTPUT AND MUST ROUND-TRIP, so the group
     * commas come off before the match. A comma is never part of the number's
     * grammar — it is a rendering of `group` — and a value that has been through
     * `joinDotoRuns` and back used to throw on its own output.
     */
    hadCommas = raw.includes(",");
    const bare = hadCommas ? raw.replace(/,/g, "") : raw;
    // The sign class is authored `[-+−]`, with the hyphen FIRST: `[+-−]`
    // is a character RANGE from U+002B to U+2212 and swallows every digit, which
    // printed `7.5` as `0.5` because the `7` was eaten as the sign.
    const m = /^([-+−]?)(\d*)(?:\.(\d*))?$/.exec(bare);
    if (!m) {
      /*
       * The malformed-string throw STAYS — it is what caught `[+-−]` being a
       * character range. But a row of em dashes is not an input at all, and the
       * message has to say so, because the unreachable absent state was reached
       * by callers passing `'———.——'` and getting this error inside render.
       */
      throw new Error(
        `splitDotoNum: value string must be [+-]?digits[.digits]?, with optional group commas. ` +
          `Got ${JSON.stringify(value)}. If there is NO number to print, pass value={null} — ` +
          `§7.13's absent state draws the dash row itself (absentWhole / frac / group), and a ` +
          `row of dashes is never an input.`,
      );
    }
    negative = m[1] === "-" || m[1] === MINUS;
    const whole = m[2] === "" ? "0" : m[2];
    if (o.frac === undefined) {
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
  const grouped = o.group ?? (hadCommas || Number(whole) >= 10000);
  if (grouped) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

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

/** One Doto run, split per character only when it has to burn or roll. */
function DotoRunSpan({
  s,
  burn,
  roll,
  sign,
}: {
  s: string;
  burn: boolean;
  roll: boolean;
  sign: boolean;
}) {
  const cls = sign ? `${DOTO_RUN_CLASS} r-num-sign` : DOTO_RUN_CLASS;
  if (!burn && !roll) {
    return (
      <span aria-hidden="true" className={cls}>
        {s}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cls}>
      {[...s].map((ch, i) =>
        roll ? (
          <span key={`${i}-${ch}`} className="r-num-roll">
            <span className="r-num-g" data-ch={ch}>
              {ch}
            </span>
          </span>
        ) : (
          <span key={`${i}-${ch}`} className="r-num-g" data-ch={ch}>
            {ch}
          </span>
        ),
      )}
    </span>
  );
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
  });
  const plain = joinDotoRuns(runs);
  /*
   * The sr-only string is `label ?? 'unavailable'` in the absent state and is
   * NEVER the row of dashes, which is meaningless read aloud (§7.13). Consumers
   * pass `label="Solana slot unavailable"`.
   */
  const reading = absent ? (p.label ?? ABSENT_READING) : (p.label ?? plain);
  const doto = p.size >= DOTO_MIN_PX;
  const burn = (p.burn ?? true) && doto && p.size >= DOTO_ROLL_BELOW_PX;
  const roll = (p.burn ?? true) && doto && p.size < DOTO_ROLL_BELOW_PX;

  /*
   * The pre-burn pass. The spans render with `data-burn="pre"` (--r-preheat at
   * wght 120) and the attribute flips on the next frame, so the CSS transition
   * in `paper.css` runs the 0.4s burn. Keyed on the printed string, so a live
   * tick re-burns only after the digits actually changed — the first paint and
   * every change burn, a re-render with the same value does not.
   *
   * `litText` is the string that has already been given its pre-burn frame, and
   * `lit` is DERIVED from it rather than latched by a ref the effect writes. A
   * ref latch loses the burn outright under StrictMode's mount -> unmount ->
   * mount: the first pass records the string and its rAF is cancelled by the
   * cleanup, then the second pass sees its own record and returns early, so
   * `lit` never becomes true. Measured before this change: `data-burn` read
   * `"pre"` on every `.r-num` on /dev/type, forever.
   */
  const [litText, setLitText] = useState<string | null>(null);
  const lit = litText === plain;
  useEffect(() => {
    if (!burn && !roll) return;
    if (litText === plain) return;
    const id = requestAnimationFrame(() => setLitText(plain));
    return () => cancelAnimationFrame(id);
  }, [plain, burn, roll, litText]);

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

  return (
    <span
      className={cls}
      style={style as CSSProperties}
      data-doto-wght={doto ? dotoWeight(p.size) : undefined}
      data-doto={doto ? "1" : "0"}
      data-absent={absent ? "1" : undefined}
      data-burn={burn || roll ? (lit ? "on" : "pre") : undefined}
    >
      <span className="sr-only">{reading}</span>
      {collapseToMono ? (
        <span aria-hidden="true" className="r-num-mono">
          {plain}
        </span>
      ) : (
        runs.map((r, i) =>
          r.t === "dp" ? (
            <span key={i} aria-hidden="true" className="r-dp" />
          ) : r.t === "dash" ? (
            <span key={i} aria-hidden="true" className="r-num-dash" />
          ) : r.t === "mono" ? (
            <span key={i} aria-hidden="true" className="r-num-unit">
              {r.s}
            </span>
          ) : doto ? (
            <DotoRunSpan
              key={i}
              s={r.s}
              burn={burn && /\d/.test(r.s)}
              roll={roll && /\d/.test(r.s)}
              sign={r.s === MINUS || r.s === "+"}
            />
          ) : (
            // Absent, below 18px: the separators are Martian, the dashes stay boxes.
            <span key={i} aria-hidden="true" className="r-num-mono">
              {r.s}
            </span>
          ),
        )
      )}
    </span>
  );
}

/** Whether a unit is rendered as letters rather than a symbol (§7.13's table). */
export const isWordUnit = (u: DotoUnit): boolean => WORD_UNITS.has(u);
