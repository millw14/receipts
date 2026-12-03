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
  /** Number, or a pre-formatted string of `[+-]?digits[.digits]?`. */
  value: number | string;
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
  /** Overrides the screen-reader string. Default is the formatted value + unit. */
  label?: string;
  className?: string;
}

export interface DotoRun {
  t: "doto" | "dp" | "mono";
  s: string;
}

export type SplitOptions = Pick<DotoNumProps, "frac" | "pct" | "sign" | "unit" | "group">;

const DEV = process.env.NODE_ENV !== "production";

/** The units that are a letter run rather than a symbol run. */
const WORD_UNITS = new Set<string>(["USDC", "SOL", "bps", "bp"]);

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
export function defaultFrac(value: number | string, unit: DotoUnit = ""): number {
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
export function splitDotoNum(value: number | string, o: SplitOptions = {}): DotoRun[] {
  const unit = o.unit ?? "";
  const sign = o.sign ?? "auto";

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

  if (typeof value === "string") {
    // The sign class is authored `[-+−]`, with the hyphen FIRST: `[+-−]`
    // is a character RANGE from U+002B to U+2212 and swallows every digit, which
    // printed `7.5` as `0.5` because the `7` was eaten as the sign.
    const m = /^([-+−]?)(\d*)(?:\.(\d*))?$/.exec(value.trim());
    if (!m) throw new Error(`splitDotoNum: value string must be [+-]?digits[.digits]?, got ${JSON.stringify(value)}`);
    negative = m[1] === "-" || m[1] === MINUS;
    const whole = m[2] === "" ? "0" : m[2];
    if (o.frac === undefined) {
      // No override: the string keeps its own digits, verbatim.
      body = m[3] === undefined ? whole : `${whole}.${m[3]}`;
    } else {
      // An override re-formats through the number, so it rounds, not truncates.
      body = Math.abs(Number(value.trim().replace(MINUS, "-"))).toFixed(frac);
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

  const grouped = o.group ?? Number(whole) >= 10000;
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

  if (DEV) {
    for (const r of runs) {
      if (r.t === "doto" && /[.%]/.test(r.s)) {
        throw new Error(`splitDotoNum: a Doto run may never contain '.' or '%'. Got ${JSON.stringify(r.s)}.`);
      }
    }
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
  const cls = sign ? "r-num-doto r-num-sign" : "r-num-doto";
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
  const runs = splitDotoNum(p.value, {
    frac: p.frac,
    pct: p.pct,
    sign: p.sign,
    unit: p.unit,
    group: p.group,
  });
  const plain = joinDotoRuns(runs);
  const reading = p.label ?? plain;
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

  return (
    <span
      className={p.className ? `r-num ${p.className}` : "r-num"}
      style={style as CSSProperties}
      data-doto-wght={doto ? dotoWeight(p.size) : undefined}
      data-doto={doto ? "1" : "0"}
      data-burn={burn || roll ? (lit ? "on" : "pre") : undefined}
    >
      <span className="sr-only">{reading}</span>
      {doto ? (
        runs.map((r, i) =>
          r.t === "dp" ? (
            <span key={i} aria-hidden="true" className="r-dp" />
          ) : r.t === "mono" ? (
            <span key={i} aria-hidden="true" className="r-num-unit">
              {r.s}
            </span>
          ) : (
            <DotoRunSpan
              key={i}
              s={r.s}
              burn={burn && /\d/.test(r.s)}
              roll={roll && /\d/.test(r.s)}
              sign={r.s === MINUS || r.s === "+"}
            />
          ),
        )
      ) : (
        <span aria-hidden="true" className="r-num-mono">
          {plain}
        </span>
      )}
    </span>
  );
}

/** Whether a unit is rendered as letters rather than a symbol (§7.13's table). */
export const isWordUnit = (u: DotoUnit): boolean => WORD_UNITS.has(u);
