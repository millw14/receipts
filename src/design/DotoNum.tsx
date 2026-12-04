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
 * text. It lives in `./dotoSplit` (no 'use client', so a server module can call
 * it) and is re-exported here. `DotoNum` renders its runs; nothing re-implements
 * the split.
 *
 * React + CSS only (BUILD-PLAN §1 rule 5): the burn is a CSS transition, not gsap.
 */
import { useEffect, useState, type CSSProperties } from "react";
import "./paper.css";
import {
  ABSENT_READING,
  DOTO_MIN_PX,
  DOTO_ROLL_BELOW_PX,
  MINUS,
  THIN_SPACE,
  dotoWeight,
  groupSeparator,
  joinDotoRuns,
  splitDotoNum,
  type DotoRun,
  type DotoUnit,
} from "./dotoSplit";

/*
 * THE PURE HALF LIVES IN `./dotoSplit` (ERRATA 2026-12-04 05:32): the split, the
 * mechanical `frac` rule, the run constants and their types carry no React and
 * no 'use client', so a server module (the Satori OG cards) can CALL them. They
 * are re-exported here by name — `export *` is not allowed across a client
 * boundary — so every existing `@/design/DotoNum` import keeps resolving.
 */
export {
  ABSENT_READING,
  ABSENT_WHOLE_DEFAULT,
  ABSENT_WHOLE_MAX,
  DASH,
  DOTO_COMMA_MIN_PX,
  DOTO_MIN_PX,
  DOTO_ROLL_BELOW_PX,
  FRAC_MAX,
  MINUS,
  THIN_SPACE,
  assertDotoText,
  defaultFrac,
  dotoWeight,
  groupSeparator,
  groupsFrom1000,
  isWordUnit,
  joinDotoRuns,
  splitDotoNum,
} from "./dotoSplit";
export type { DotoRun, DotoUnit, GroupSep, SplitOptions } from "./dotoSplit";

export type DotoTone = "ink" | "ink-2" | "ink-3" | "long" | "short" | "violet" | "paper";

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
   * it is the mechanical rule on the two inputs in `defaultFrac` (`./dotoSplit`). `frac` is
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

/** The point a NON-Doto face prints in its own glyph (Martian Mono, below 18px). */
const POINT = ".";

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

