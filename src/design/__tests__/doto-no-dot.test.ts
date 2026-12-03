/**
 * src/design/__tests__/doto-no-dot.test.ts — the §7.13 enforcement suite.
 * Owner `dsys`, Wave 1a. One of the four new suites BUILD-PLAN §1 rule 4 names.
 *
 * WHAT IT PROVES, and why each half is here.
 *
 * 1. NO DOTO CALL SITE CONTAINS `.` OR `%`. Doto renders `142.31` as `142,31`
 *    and `%` as a shape close to `X`, and draws a trailing period as a
 *    sub-baseline dot cluster, so a raw Doto string carrying either is a mangled
 *    number — or a mangled headline — on a trading surface. Every numeral goes
 *    through `DotoNum`, which substitutes the point and sets the symbol in
 *    Martian Mono; every title composes its own stop as a `.r-dp` span
 *    (DESIGN §4.4). This half parses every `.tsx` under `src/intro/**`,
 *    `src/design/**`, `src/components/**` and `src/app/**`, finds every element
 *    that is Doto — by an attribute naming the face, OR by being a `<Burn>`,
 *    whose children are Doto glyphs by construction — and asserts that none of
 *    its literal text children, and no template literal inside it, matches
 *    /[.%]/. Expression children (`{fmtPct(x)}`) are NOT literals and are not
 *    checked here: what they evaluate to is `DotoNum`'s problem, and both
 *    `DotoNum` and `Burn` throw in development through the same guard
 *    (`assertDotoText`) if Doto is ever handed either character.
 *
 *    BOTH of those widenings landed 2026-12-03 under a ruling, and either alone
 *    leaves the half vacuous: the `<Burn>` call sites are all under `src/app`,
 *    and nothing in a `<Burn>`'s attributes names the face.
 *
 * 2. `DotoNum` IS THE ONLY EMITTER OF `r-num-doto`. Two components writing that
 *    class is how the 18px rule and the substituted point drift apart silently,
 *    so exactly one module may spell the bare token. A `.r-num-doto` with its
 *    leading dot is a selector, not an emission, and does not count — see
 *    `EMITS_DOTO_CLASS`.
 *
 * 3. THE MECHANICAL `frac` RULE IS A PURE FUNCTION. §7.13 says so explicitly,
 *    and the five-case string in BUILD-PLAN §5's accept row is reproduced here
 *    so it is checked by the gate as well as by a browser.
 *
 * It reads source text and runs no DOM, so it needs no jsdom environment.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MINUS, assertDotoText, defaultFrac, joinDotoRuns, splitDotoNum } from "../DotoNum";

const ROOT = process.cwd();
/**
 * `src/app` ADDED 2026-12-03 (RULED). It was missing, and with `DOTO_ATTR` as it
 * stood that made this whole suite vacuous for the product's largest type: the
 * only `<Burn>` call sites in the tree are under `src/app`, the hero title and
 * the beat titles are `<Burn>` call sites, and so §7.13's opening sentence — Doto
 * draws a trailing period as a sub-baseline dot cluster — could not fail anywhere
 * it mattered. Both halves of this file scan all four roots.
 */
const SCANNED = ["src/intro", "src/design", "src/components", "src/app"];

/**
 * What marks an element as rendering in Doto. Matched against the tag NAME
 * followed by its attribute text, so both kinds of hit are reachable:
 *
 *   - an attribute that names the face: `className="… doto …"`, `--r-ff-doto`,
 *     `r-num-doto`, `font-dot`;
 *   - the NAME of a component whose children ARE Doto glyphs. `Burn` is the only
 *     one (ADDED 2026-12-03, RULED) — nothing in its attributes names the face,
 *     which is precisely why `<Burn size={132}>Call it.</Burn>` sailed through.
 *
 * `\bBurn\b` is case-sensitive on purpose. The `burn` PROP (`burn={false}`) and
 * the `.r-burn` / `.r-num-g` classes are lower case and must not make an element
 * Doto, and `BURN_DUR_S` is upper case and must not either.
 */
const DOTO_ATTR = /\bBurn\b|doto|--r-ff-doto|r-num-doto|font-dot/;

/**
 * Half 2's instrument: does this file EMIT the class, or merely NAME it?
 *
 * A bare `r-num-doto` is a class being written onto an element. A `.r-num-doto`
 * with the leading dot is a SELECTOR — a dev probe's `querySelector`, an accept's
 * alias list, a sentence in a docblock — and it selects what `DotoNum` emitted
 * rather than emitting a second copy. Measuring mentions instead of owners is not
 * a harmless over-count: widening `SCANNED` to `src/app` without this
 * distinction fails on `dev/_views/dsys.tsx`, whose every reference is a
 * selector, and the pressure then falls on the root list rather than on the
 * invariant. `DotoNum` exports `DOTO_RUN_CLASS` so that a module needing the
 * token imports it instead of spelling it, which makes "exactly one bare
 * spelling" a structural fact rather than a lucky one.
 */
const EMITS_DOTO_CLASS = /(^|[^.\w-])r-num-doto\b/;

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
 * §7.13's two banned characters, as the only regex that decides an offence.
 */
const BANNED = /[.%]/;

/**
 * THE INSTRUMENT, REWRITTEN 2026-12-03 ON THE TYPESCRIPT AST.
 *
 * It used to be a hand-rolled character scanner that tracked JSX tag depth and
 * treated every `{` as a JSX expression to skip. In a real file the FIRST `{` it
 * meets is the component's own function body, so it skipped the body whole and
 * never saw a single tag. Measured on the shipped v1.1 scanner over this tree:
 * `dsys.tsx` (29 307 chars) `0` tags and `0` text runs, `DotoNum.tsx` `0` and
 * `0`, `components/ui/Glyph.tsx` `0` and `0`; even
 * `export default function Hero(){ return (<h1 className="r-ff-doto">…</h1>); }`
 * gives `0` and `0`. It only ever reported an offence on a BARE JSX fragment
 * with no enclosing brace — which is to say, on nothing in the product. That is
 * a THIRD hole, under the two the 12-03 ruling names, and the widest of the
 * three: half 1 was vacuous for every call site in the tree, not only for
 * `<Burn>` and not only under `src/app`.
 *
 * `typescript` is already a direct devDependency (it is the first of the five
 * gates), so parsing is cheaper than a scanner AND exact: tag depth, attribute
 * boundaries, expression children, template spans and TS generics like
 * `Record<string, string>` — which the scanner read as an unclosed `<string>`
 * tag — are the parser's problem, not ours.
 *
 * WHAT COUNTS AS AN OFFENCE, unchanged in intent from v1.1:
 *   - a `JsxText` run anywhere inside a Doto element (font-family inherits, so a
 *     nested span renders in Doto too);
 *   - a string-literal child, `<Burn>{"Call it."}</Burn>`, which v1.1 did not
 *     reach even in principle;
 *   - the fixed parts of a template literal inside a Doto element's children,
 *     with `${…}` spans removed — what an expression evaluates to is `DotoNum`'s
 *     and `Burn`'s problem, and both throw on it in development;
 *   - a text-bearing ATTRIBUTE of a Doto element (`children`,
 *     `dangerouslySetInnerHTML`), by literal or by template.
 * An attribute that is not text-bearing is never rendered text, so a `.` in a
 * `className` or a `style` is not an offence — that was v1.1's
 * `/children|dangerously/` guard and it was right.
 */
function scan(file: string, src: string): Offence[] {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bad: Offence[] = [];

  const nameOf = (el: ts.JsxOpeningLikeElement) => el.tagName.getText(sf);
  const isDoto = (el: ts.JsxOpeningLikeElement) => DOTO_ATTR.test(`${nameOf(el)} ${el.attributes.getText(sf)}`);

  const flag = (tag: string, text: string) => {
    const t = text.trim();
    if (t && BANNED.test(t)) bad.push({ file, tag, text: t });
  };

  /** The fixed parts of a template literal: everything outside its `${…}` spans. */
  const litParts = (n: ts.Node): string[] => {
    if (ts.isNoSubstitutionTemplateLiteral(n)) return [n.text];
    if (ts.isTemplateExpression(n)) return [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
    return [];
  };

  /** `children=` / `dangerouslySetInnerHTML=` on a Doto element: rendered text. */
  const textAttrs = (el: ts.JsxOpeningLikeElement, tag: string) => {
    for (const a of el.attributes.properties) {
      if (!ts.isJsxAttribute(a) || !a.initializer) continue;
      if (!/^(children|dangerouslySetInnerHTML)$/.test(a.name.getText(sf))) continue;
      const init: ts.Node = ts.isJsxExpression(a.initializer) ? (a.initializer.expression ?? a.initializer) : a.initializer;
      if (ts.isStringLiteral(init)) flag(tag, init.text);
      for (const p of litParts(init)) flag(tag, p);
    }
  };

  /**
   * `dotoTag` is the innermost enclosing Doto element's name, or null. An
   * element's ATTRIBUTES are visited with the OUTER tag, never its own: the
   * attributes are not children and are not rendered text, while a Doto element
   * nested inside an attribute expression must still be found.
   */
  const visit = (n: ts.Node, dotoTag: string | null): void => {
    const el = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
    if (el) {
      const own = isDoto(el) ? nameOf(el) : null;
      if (own) textAttrs(el, own);
      for (const a of el.attributes.properties) visit(a, dotoTag);
      if (ts.isJsxElement(n)) for (const c of n.children) visit(c, own ?? dotoTag);
      return;
    }
    if (dotoTag !== null) {
      if (ts.isJsxText(n)) flag(dotoTag, n.text);
      else if (ts.isStringLiteral(n) && n.parent && ts.isJsxExpression(n.parent)) flag(dotoTag, n.text);
      for (const p of litParts(n)) flag(dotoTag, p);
    }
    n.forEachChild((c) => visit(c, dotoTag));
  };

  visit(sf, null);
  return bad;
}

/** Every Doto element the parse found, so "it scanned nothing" can never pass. */
function countDotoElements(file: string, src: string): number {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let n = 0;
  const visit = (node: ts.Node) => {
    const el = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
    if (el && DOTO_ATTR.test(`${el.tagName.getText(sf)} ${el.attributes.getText(sf)}`)) n++;
    node.forEachChild(visit);
  };
  visit(sf);
  return n;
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

  it("actually reaches JSX — the instrument is not vacuous", () => {
    /*
     * THE GUARD THE v1.1 SUITE DID NOT HAVE, and the one that would have caught
     * all three holes at once. Its scanner reported `0` Doto elements and `0`
     * text runs in every file in the tree, so "no offences" meant "nothing was
     * looked at" and read identically to a pass. An assertion that the scan FINDS
     * Doto elements is the only thing that distinguishes the two.
     *
     * The count is a floor, not a pin: the hero `<Burn>`, the beat-title `<Burn>`
     * and the HUD `<Burn>` on the specimen page are three, and more call sites
     * land in Wave 2 (`Hero`, `BeatCard`, `IntroFooter`, the loader header).
     */
    const total = FILES.reduce((n, f) => n + countDotoElements(f, readFileSync(join(ROOT, f), "utf8")), 0);
    expect(total).toBeGreaterThanOrEqual(3);
    // And it reaches them in the file that holds them, not only in aggregate.
    const specimen = "src/app/(dev)/dev/_views/dsys.tsx";
    expect(countDotoElements(specimen, readFileSync(join(ROOT, specimen), "utf8"))).toBeGreaterThanOrEqual(3);
    // The exact shape v1.1 could not see: a call site inside a function body.
    expect(
      scan("probe.tsx", `export default function Hero(){\n  return (<Burn size={132}>Call it.</Burn>);\n}\n`),
    ).toHaveLength(1);
    // And a TS generic is not a tag — the scanner read `Record<string, string>`
    // as an unclosed `<string>` element and corrupted its own tag stack.
    expect(scan("probe.tsx", `const m: Record<string, string> = { a: "0.5%" };`)).toEqual([]);
  });

  it("scans src/app, where every <Burn> call site lives", () => {
    // The root whose absence made this suite vacuous for the hero title.
    expect(FILES.some((f) => f.startsWith("src/app/"))).toBe(true);
    expect(FILES).toContain("src/app/(dev)/dev/_views/dsys.tsx");
  });

  it("treats <Burn> as a Doto element, by component name", () => {
    // A direct test of the matcher, so the widening cannot be silently undone:
    // nothing in `<Burn size={132}>`'s attributes names the face.
    const offences = scan("probe.tsx", `<Burn size={132}>Call it.</Burn>`);
    expect(offences).toHaveLength(1);
    expect(offences[0].tag).toBe("Burn");
    // ... and the lower-case prop and class must NOT make an element Doto.
    expect(scan("probe.tsx", `<div className="r-burn" data-burn="on">Call it.</div>`)).toEqual([]);
    expect(scan("probe.tsx", `<Hand burn={false}>0.62 of them</Hand>`)).toEqual([]);
  });

  it("DotoNum is the only emitter of r-num-doto", () => {
    const owners = FILES.filter((f) => EMITS_DOTO_CLASS.test(readFileSync(join(ROOT, f), "utf8")));
    expect(owners).toEqual(["src/design/DotoNum.tsx"]);
  });

  it("counts a bare class as an emission and a selector as a mention", () => {
    // The distinction half 2 now rests on, pinned so it cannot rot into
    // `.includes()` again.
    expect(EMITS_DOTO_CLASS.test(`const cls = "r-num-doto r-num-sign";`)).toBe(true);
    expect(EMITS_DOTO_CLASS.test(`<span className="r-num-doto">`)).toBe(true);
    expect(EMITS_DOTO_CLASS.test(`document.querySelector(".r-num-doto")`)).toBe(false);
    expect(EMITS_DOTO_CLASS.test(`/* the .r-num-doto baseline delta */`)).toBe(false);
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

/**
 * RULED 2026-12-03 — the absent/present coercion. `absentWhole` and `frac` are
 * coerced ONCE at the top of `splitDotoNum` and the result is used by BOTH
 * branches, because the branches disagreeing is the §8.5 failure: a value that
 * renders a tidy `———` while the data is absent and THROWS the moment the real
 * number lands is worse than one that fails at once.
 *
 * Measured on the shipped v1.1 before this commit:
 *   absentWhole: Infinity -> RangeError 'Invalid array length' inside render
 *   frac: Infinity        -> RangeError 'Invalid array length' inside render
 *   absentWhole: NaN      -> '' — no dashes, no throw, silently nothing
 *   frac: -1              -> '———' absent, RangeError on toFixed when present
 */
describe("DESIGN §7.13 — absent and present agree on their options", () => {
  it("survives a non-finite absentWhole or frac instead of throwing in render", () => {
    // Infinity used to build an array of length Infinity.
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: Infinity }))).toBe("———");
    expect(joinDotoRuns(splitDotoNum(null, { frac: Infinity }))).toBe("———");
    // NaN used to render the empty string: nothing at all where a number goes.
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: NaN }))).toBe("———");
    expect(joinDotoRuns(splitDotoNum(null, { frac: NaN }))).toBe("———");
    // A non-finite option is NOT a value: it falls back to the documented
    // default, exactly as an omitted option does.
    expect(joinDotoRuns(splitDotoNum(142.31, { frac: Infinity }))).toBe("142.31");
    expect(joinDotoRuns(splitDotoNum(142.31, { frac: NaN }))).toBe("142.31");
  });

  it("clamps absentWhole to [1, 64] and frac to [0, 20], on both branches", () => {
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: 0 }))).toBe("—");
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: -5 }))).toBe("—");
    expect(splitDotoNum(null, { absentWhole: 1e9 }).filter((r) => r.t === "dash")).toHaveLength(64);
    expect(joinDotoRuns(splitDotoNum(null, { absentWhole: 2.9 }))).toBe("——");
    // The asymmetry that was the real defect: a negative `frac` was clamped on
    // the absent path and not on the present one, so the SAME props rendered
    // `———` while absent and threw on toFixed the moment the number landed —
    // §8.5's null -> number burn, the transition the absent state exists for.
    expect(joinDotoRuns(splitDotoNum(null, { frac: -1 }))).toBe("———");
    expect(joinDotoRuns(splitDotoNum(142.31, { frac: -1 }))).toBe("142");
    // 20 is `toFixed`'s practical ceiling here; the digits past the 2nd are the
    // double's own, so the assertion is on the COUNT, not on the tail.
    const wide = splitDotoNum(142.31, { frac: 1e9 });
    expect(wide.filter((r) => r.t === "dp")).toHaveLength(1);
    expect(wide[wide.length - 1].s).toHaveLength(20);
  });

  it("holds the §8.5 burn: the same props never render absent and throw present", () => {
    // The property, stated as a property rather than as four examples. Every
    // option a caller can author must either work on BOTH branches or fail on
    // both, because a static prop list is shared by the null frame and the
    // number frame.
    const hostile = [
      { absentWhole: Infinity },
      { absentWhole: NaN },
      { absentWhole: 0 },
      { absentWhole: -5 },
      { frac: Infinity },
      { frac: NaN },
      { frac: -1 },
      { frac: 1e9 },
      { frac: 2.7 },
    ];
    for (const o of hostile) {
      const absent = () => joinDotoRuns(splitDotoNum(null, o));
      const present = () => joinDotoRuns(splitDotoNum(142.31, o));
      expect(absent, JSON.stringify(o)).not.toThrow();
      expect(present, JSON.stringify(o)).not.toThrow();
    }
  });

  it("rejects a digitless string instead of printing a silent 0", () => {
    /*
     * DECIDED (RULED 12-03 asked for a decision and for the case either way):
     * a digitless string THROWS, it is not treated as absent.
     *
     * `''` returned `'0'` — `(\d*)` is happy to match nothing and the empty
     * whole part was defaulted to `"0"`. So did `'-'`, `'+'`, `'−'` and `'.'`.
     * That is the `value={0}` bug in a second costume: a real number printed
     * where the data holds none, on a surface where `0` is a price.
     *
     * Why throw rather than treat it as absent: the absent state is MEANT, and
     * it needs `absentWhole` / `frac` / `group` to be meant with it (§7.13's
     * table). A caller who reaches `''` has not chosen the absent state, it has
     * leaked a formatting accident, and silently drawing three dashes would hide
     * the bug at the cost of a wrong-width row mid-burn. §5.8's documented
     * idiom — `value={data.slot || null}` — already maps `''` to `null`,
     * because `''` is falsy, so no conforming call site can reach this throw.
     */
    for (const s of ["", "-", "+", "−", ".", "-.", "+."]) {
      expect(() => splitDotoNum(s, {}), JSON.stringify(s)).toThrow(/at least one digit/);
      // And the message still names the fix, as the ruling requires.
      expect(() => splitDotoNum(s, {})).toThrow(/value=\{null\}/);
    }
    // A leading-dot fraction is NOT digitless and keeps working.
    expect(joinDotoRuns(splitDotoNum(".5", {}))).toBe("0.5");
    expect(joinDotoRuns(splitDotoNum("-.5", {}))).toBe("−0.5");
  });

  it("keeps the pct guard above every early return", () => {
    // It used to sit BELOW the absent early-return, so its reachability depended
    // on the order of two unrelated blocks.
    expect(() => splitDotoNum("0.62", { pct: true })).toThrow(/pct is for a FRACTION/);
    expect(() => splitDotoNum("0.62", { pct: true, unit: "%" })).toThrow(/pct is for a FRACTION/);
    /*
     * `pct` with `value={null}` does NOT throw, and that is deliberate — see
     * `splitDotoNum`'s own note. §4.12's leaderboard cell is
     * `<DotoNum pct unit="%" frac={2} value={row.winRate ?? null} />`: `pct` is
     * a STATIC prop and the value is what goes absent, so throwing here would
     * crash the leaderboard on exactly the data state the absent state was added
     * to render. §7.13's absent-state table says `sign` is ignored and the unit
     * still prints; `pct` is in the same class, since an absent value has no
     * magnitude to multiply.
     */
    expect(joinDotoRuns(splitDotoNum(null, { pct: true, unit: "%", frac: 2 }))).toBe("———.——%");
  });
});

/**
 * `assertDotoText` — the one guard both Doto renderers use (RULED 12-03).
 */
describe("DESIGN §7.13 — assertDotoText guards Doto TEXT as well as numerals", () => {
  it("throws on '.' and on '%', and names the substitution", () => {
    expect(() => assertDotoText("Call it.", "Burn")).toThrow(/Doto may never render/);
    expect(() => assertDotoText("up 8%", "Burn")).toThrow(/Doto may never render/);
    // The message has to say what to write instead, or it is just a refusal.
    expect(() => assertDotoText("Call it.", "Burn")).toThrow(/r-dp/);
    expect(() => assertDotoText("Call it.", "Burn")).toThrow(/Martian Mono/);
    // It names its caller, so a title's throw is not read as a numeral's.
    expect(() => assertDotoText("Call it.", "Burn")).toThrow(/^Burn:/);
  });

  it("passes the glyphs §7.13's table lists as clean", () => {
    // §4.3's hero title and the separators a number is allowed to carry.
    for (const s of ["Receipts,", "Call it", "312,447,901", "−4", "+8", "SLOT MARK UTC", ""]) {
      expect(() => assertDotoText(s, "Burn"), JSON.stringify(s)).not.toThrow();
    }
  });
});
