/**
 * Typed decimals, from any keypad (app10, WK-05 / WK-06).
 *
 * In comma-decimal regions (Germany, France, Spain, Italy, Brazil, …) the iPhone's decimal keypad
 * offers only ",", so "64,5" is how half a dollar past 64 is typed there. Read as a thousands
 * separator it became 645: a +943 % target that /new accepted without a word, and a margin field
 * that dropped the comma and read "10,5" as 105.
 *
 * The rule, in order:
 *  - spaces, NBSPs, apostrophes and underscores are grouping and go;
 *  - with both "," and ".", the LAST one is the decimal point and the other is grouping
 *    ("1,234.5" and "1.234,5" are both 1234.5);
 *  - one "," followed by exactly three digits is grouping ("90,000" is ninety thousand, as an
 *    en-US keyboard types BTC); any other single "," is the decimal point ("64,5", "0,0412");
 *  - more than one of the same mark is grouping ("1,000,000", "1.000.000").
 * The one ambiguous shape, a comma before exactly three digits, is read the en-US way; /new's
 * range check catches the other reading ("64,500" for a 64 mark is 1,000× the mark).
 */
export function normDecimal(raw: string): string {
  const t = raw.replace(/[\s '’_]/g, "");
  const lastComma = t.lastIndexOf(",");
  const lastDot = t.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    return lastComma > lastDot ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  }
  if (lastComma >= 0) {
    const commas = t.split(",").length - 1;
    if (commas > 1) return t.replace(/,/g, "");
    return /^\d*,\d{3}$/.test(t) && !/^0*,/.test(t) ? t.replace(",", "") : t.replace(",", ".");
  }
  if (lastDot >= 0 && t.split(".").length - 1 > 1) return t.replace(/\./g, "");
  return t;
}

/** A typed decimal as a number: null for empty or unreadable input. */
export function parseDecimal(raw: string): number | null {
  const t = normDecimal(raw);
  if (!t || !/^\d*\.?\d*$/.test(t) || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * What a money field keeps as the user types: digits and the two marks a keypad types between
 * them ("," "."), nothing else ("$25" keeps "25"). The text stays as typed and is READ through
 * `parseDecimal`, so the margin field follows /new's rules (app10 r1): "10,5" is 10.5, never 105
 * (WK-06), and "1,000", a comma before exactly three digits, is one thousand. It used to turn the
 * first "," into the point as it was typed, so an en-US "1,000" became "1.000", $1.
 */
export function typedDecimal(raw: string): string {
  return raw.replace(/[^0-9.,]/g, "");
}
