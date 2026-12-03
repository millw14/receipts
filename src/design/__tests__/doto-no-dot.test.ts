/**
 * src/design/__tests__/doto-no-dot.test.ts — the §7.13 enforcement suite.
 * Owner `dsys`, Wave 1a. One of the four new suites BUILD-PLAN §1 rule 4 names.
 *
 * WHAT IT PROVES, and why each half is here.
 *
 * 1. NO DOTO CALL SITE CONTAINS `.` OR `%`. Doto renders `142.31` as `142,31`
 *    and `%` as a shape close to `X`, so a raw Doto string carrying either is a
 *    mangled number on a trading surface. Every numeral goes through `DotoNum`,
 *    which substitutes the point and sets the symbol in Martian Mono. This half
 *    parses every `.tsx` under `src/intro/**`, `src/design/**` and
 *    `src/components/**`, finds every element whose `className` or `style`
 *    mentions `doto`, `--r-ff-doto` or `r-num-doto`, and asserts that none of
 *    its literal text children — and no template literal inside it — matches
 *    /[.%]/. Expression children (`{fmtPct(x)}`) are NOT literals and are not
 *    checked here: what they evaluate to is `DotoNum`'s problem, and `DotoNum`
 *    throws in development if a Doto run ever contains either character.
 *
 * 2. `DotoNum` IS THE ONLY EXPORTER OF `r-num-doto`. Two components emitting
 *    that class is how the 18px rule and the substituted point drift apart
 *    silently, so the class name may appear in exactly one module.
 *
 * 3. THE MECHANICAL `frac` RULE IS A PURE FUNCTION. §7.13 says so explicitly,
 *    and the five-case string in BUILD-PLAN §5's accept row is reproduced here
 *    so it is checked by the gate as well as by a browser.
 *
 * It reads source text and runs no DOM, so it needs no jsdom environment.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { MINUS, defaultFrac, joinDotoRuns, splitDotoNum } from "../DotoNum";

const ROOT = process.cwd();
const SCANNED = ["src/intro", "src/design", "src/components"];

/** Any attribute text that marks an element as rendering in Doto. */
const DOTO_ATTR = /doto|--r-ff-doto|r-num-doto|font-dot/;

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // a scanned root that does not exist yet is not a failure
  }
  for (const e of entries) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".tsx")) out.push(p);
  }
  return out;
}

interface Offence {
  file: string;
  tag: string;
  text: string;
}

/**
 * A single pass over the file's characters that tracks JSX tag depth, so the
 * "literal text children" of a Doto element are exactly the text runs that are
 * not inside a `{...}` expression and not inside a nested element's attributes.
 *
 * It is a scanner, not a parser: it does not need to understand the TS around
 * the JSX, only where tags start and end and where braces open and close.
 */
function scan(file: string, src: string): Offence[] {
  const bad: Offence[] = [];
  const stack: Array<{ tag: string; doto: boolean }> = [];
  let depthDoto = 0;
  let i = 0;

  const pushText = (text: string) => {
    if (depthDoto === 0) return;
    const t = text.trim();
    if (!t) return;
    if (/[.%]/.test(t)) {
      bad.push({ file, tag: stack[stack.length - 1]?.tag ?? "?", text: t });
    }
  };

  while (i < src.length) {
    const ch = src[i];

    if (ch === "<") {
      // Closing tag?
      const close = /^<\/\s*([A-Za-z][\w.$-]*)\s*>/.exec(src.slice(i));
      if (close) {
        const top = stack.pop();
        if (top?.doto) depthDoto--;
        i += close[0].length;
        continue;
      }
      const open = /^<([A-Za-z][\w.$-]*)/.exec(src.slice(i));
      if (!open) {
        i++;
        continue;
      }
      // Find the end of the tag, skipping over braces and strings.
      let j = i + open[0].length;
      let brace = 0;
      let quote: string | null = null;
      let selfClosing = false;
      for (; j < src.length; j++) {
        const c = src[j];
        if (quote) {
          if (c === quote && src[j - 1] !== "\\") quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") {
          quote = c;
          continue;
        }
        if (c === "{") brace++;
        else if (c === "}") brace--;
        else if (c === ">" && brace === 0) {
          selfClosing = src[j - 1] === "/";
          break;
        }
      }
      const attrs = src.slice(i + open[0].length, j);
      const isDoto = DOTO_ATTR.test(attrs);
      if (isDoto) {
        // A template literal inside the attributes themselves counts too: that
        // is where a `className={`doto ${x}`}` call site would hide text.
        for (const m of attrs.matchAll(/`([^`]*)`/g)) {
          const lit = m[1].replace(/\$\{[^}]*\}/g, "");
          if (/[.%]/.test(lit) && /children|dangerously/.test(attrs)) {
            bad.push({ file, tag: open[1], text: lit });
          }
        }
      }
      if (!selfClosing) {
        stack.push({ tag: open[1], doto: isDoto });
        if (isDoto) depthDoto++;
      }
      i = j + 1;
      continue;
    }

    if (ch === "{") {
      // An expression child: skip it whole, but still check template literals
      // inside it when we are under a Doto element.
      let brace = 1;
      let j = i + 1;
      let quote: string | null = null;
      for (; j < src.length && brace > 0; j++) {
        const c = src[j];
        if (quote) {
          if (c === quote && src[j - 1] !== "\\") quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") {
          quote = c;
          continue;
        }
        if (c === "{") brace++;
        else if (c === "}") brace--;
      }
      const expr = src.slice(i, j);
      if (depthDoto > 0) {
        for (const m of expr.matchAll(/`([^`]*)`/g)) {
          const lit = m[1].replace(/\$\{[^}]*\}/g, "");
          if (/[.%]/.test(lit)) bad.push({ file, tag: stack[stack.length - 1]?.tag ?? "?", text: lit });
        }
      }
      i = j;
      continue;
    }

    // A text run up to the next '<' or '{'.
    let j = i;
    while (j < src.length && src[j] !== "<" && src[j] !== "{") j++;
    pushText(src.slice(i, j));
    i = j;
  }
  return bad;
}

const FILES = SCANNED.flatMap((d) => walk(join(ROOT, d))).map((p) => relative(ROOT, p).split(sep).join("/"));

describe("DESIGN §7.13 — no Doto call site renders '.' or '%'", () => {
  it("scans at least the design layer", () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(FILES).toContain("src/design/DotoNum.tsx");
  });

  it("finds no literal '.' or '%' inside a Doto element", () => {
    const offences = FILES.flatMap((f) => scan(f, readFileSync(join(ROOT, f), "utf8")));
    expect(
      offences.map((o) => `${o.file}: <${o.tag}> contains ${JSON.stringify(o.text)}`),
    ).toEqual([]);
  });

  it("DotoNum is the only exporter of r-num-doto", () => {
    const owners = FILES.filter((f) => readFileSync(join(ROOT, f), "utf8").includes("r-num-doto"));
    expect(owners).toEqual(["src/design/DotoNum.tsx"]);
  });
});

describe("DESIGN §7.13 — the mechanical frac rule", () => {
  it("is a pure function of (value, unit)", () => {
    expect(defaultFrac("7.5")).toBe(1);
    expect(defaultFrac("7")).toBe(0);
    expect(defaultFrac("0.6200")).toBe(4);
    expect(defaultFrac(42, "")).toBe(0);
    expect(defaultFrac(42.5, "")).toBe(2);
    expect(defaultFrac(0.62, "%")).toBe(2);
    expect(defaultFrac(4, "bps")).toBe(2);
    expect(defaultFrac(4, "bp")).toBe(2);
    expect(defaultFrac(10, "USDC")).toBe(2);
    expect(defaultFrac(10, "SOL")).toBe(2);
    expect(defaultFrac(3, "×")).toBe(0);
    expect(defaultFrac(3.5, "×")).toBe(2);
    expect(defaultFrac(2, "/")).toBe(0);
  });

  it("reproduces BUILD-PLAN §5's five-case accept", () => {
    const got = [
      splitDotoNum(0.62, { pct: true, unit: "%" }),
      splitDotoNum(-0.041, { pct: true, unit: "%", sign: "always" }),
      splitDotoNum(42, {}),
      splitDotoNum(142.31, { unit: "USDC" }),
      splitDotoNum("7.5", {}),
    ].map((r) => joinDotoRuns(r));
    expect(got).toEqual(["62.00%", `${MINUS}4.10%`, "42", "142.31USDC", "7.5"]);
  });

  it("uses U+2212 for the minus, never hyphen-minus", () => {
    expect(MINUS).toBe("−");
    expect(joinDotoRuns(splitDotoNum(-4.1, { unit: "%" }))).not.toContain("-");
  });

  it("groups thousands at 10000 and prints the pinned slot cleanly", () => {
    expect(joinDotoRuns(splitDotoNum(312447901, {}))).toBe("312,447,901");
    expect(joinDotoRuns(splitDotoNum(9999, {}))).toBe("9999");
    expect(joinDotoRuns(splitDotoNum(142.31, {}))).toBe("142.31");
    // `0` is a REAL number: zero calls and a 0.00 % return are real values, so
    // it keeps printing `0`. §5.8's `slot: 0` sentinel is mapped by the CONSUMER
    // (`value={data.slot || null}`); the dash row itself is DotoNum's, below.
    expect(joinDotoRuns(splitDotoNum(0, {}))).toBe("0");
  });

  it("throws on pct with a string value", () => {
    expect(() => splitDotoNum("0.62", { pct: true })).toThrow(/pct is for a FRACTION/);
  });

  it("reproduces BUILD-PLAN §5's dsys accept (7), the absent state", () => {
    expect(
      [
        splitDotoNum(null, { absentWhole: 9, group: true, frac: 0 }),
        splitDotoNum(null, { frac: 2 }),
        splitDotoNum("1,234", {}),
        splitDotoNum(0, {}),
      ].map((r) => r.map((x) => x.s).join("")),
    ).toEqual(["———,———,———", "———.——", "1,234", "0"]);
  });

  it("never emits '.' or '%' inside a doto run", () => {
    for (const v of [0.62, -0.041, 42, 142.31, 312447901, 0, 1e6 + 0.5]) {
      for (const unit of ["", "%", "USDC", "×", "bps"] as const) {
        for (const run of splitDotoNum(v, { unit, pct: unit === "%" })) {
          if (run.t === "doto") expect(run.s).not.toMatch(/[.%]/);
        }
      }
    }
  });
});

describe("DESIGN §7.13 — the absent state (value={null})", () => {
  it("draws one `dash` run per absent digit, with the group commas as their own runs", () => {
    const runs = splitDotoNum(null, { absentWhole: 9, group: true, frac: 0 });
    expect(runs.filter((r) => r.t === "dash")).toHaveLength(9);
    // A comma can never sit INSIDE a dash run: a dash run is drawn as a box.
    expect(runs.filter((r) => r.t === "doto").map((r) => r.s)).toEqual([",", ","]);
    expect(runs.every((r) => r.t !== "dash" || r.s === "—")).toBe(true);
    // `joinDotoRuns` still spells the printed string byte for byte.
    expect(joinDotoRuns(runs)).toBe("———,———,———");
  });

  it("defaults absentWhole to 3, so frac:2 alone is §4.2's SSR line", () => {
    expect(joinDotoRuns(splitDotoNum(null, { frac: 2 }))).toBe("———.——");
    expect(joinDotoRuns(splitDotoNum(null, {}))).toBe("———");
    expect(splitDotoNum(null, { frac: 2 }).filter((r) => r.t === "dp")).toHaveLength(1);
  });

  it("ignores sign and pct, and still prints the unit", () => {
    expect(joinDotoRuns(splitDotoNum(null, { sign: "always" }))).toBe("———");
    expect(joinDotoRuns(splitDotoNum(null, { pct: true, unit: "%" }))).toBe("———%");
    expect(joinDotoRuns(splitDotoNum(null, { frac: 2, unit: "USDC" }))).toBe("———.——USDC");
  });

  it("round-trips its own comma-grouped output instead of throwing on it", () => {
    for (const n of [1234, 312447901, 9999, 1000000]) {
      const once = joinDotoRuns(splitDotoNum(n, { group: true }));
      expect(joinDotoRuns(splitDotoNum(once, {}))).toBe(once);
    }
    expect(joinDotoRuns(splitDotoNum("1,234", {}))).toBe("1,234");
    expect(joinDotoRuns(splitDotoNum("-1,234.50", {}))).toBe("−1,234.50");
  });

  it("still throws on a malformed string, and says to pass null", () => {
    // The throw that caught `[+-−]` being a character RANGE stays.
    expect(() => splitDotoNum("12a4", {})).toThrow(/value string must be/);
    // A row of em dashes is not an input at all, and the message says so.
    expect(() => splitDotoNum("———,———,———", {})).toThrow(/value=\{null\}/);
    expect(() => splitDotoNum("———.——", {})).toThrow(/absent state/);
  });

  it("defaultFrac of null is 0 — there is no value to infer from", () => {
    expect(defaultFrac(null)).toBe(0);
    expect(defaultFrac(null, "%")).toBe(0);
  });
});
