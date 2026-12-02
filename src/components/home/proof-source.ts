// Reads theorem statements straight out of the Lean source at build time, so the
// Proof section always shows the code that actually ships, never a pasted copy.

import { readFile } from "node:fs/promises";
import path from "node:path";

export const LEDGER_LEAN_PATH = "programs/receipts-ledger/Receipts/Ledger.lean";

export interface TheoremSource {
  name: string;
  /** 1-based line of the `theorem` keyword */
  line: number;
  /** the docstring, markdown emphasis stripped, whitespace collapsed */
  doc: string | null;
  /** from `theorem` up to (not including) the `:=` that starts the proof */
  statement: string;
  /** the statement laid out one binder per line */
  lines: string[];
}

function extract(src: string, name: string): TheoremSource | null {
  const m = new RegExp(`(^|\\n)theorem ${name}(?=[\\s{(:])`).exec(src);
  if (!m) return null;
  const at = m.index + m[1].length;
  const rest = src.slice(at);
  const end = rest.search(/:=\s*(by\b|fun\b|\n)/);
  if (end < 0) return null;
  const statement = rest.slice(0, end).trimEnd();

  let doc: string | null = null;
  const before = src.slice(0, at);
  const close = before.lastIndexOf("-/");
  const open = close >= 0 ? before.lastIndexOf("/--", close) : -1;
  if (open >= 0 && /^\s*(set_option[^\n]*\bin\s*)?$/.test(before.slice(close + 2))) {
    doc = before
      .slice(open + 3, close)
      .replace(/\*\*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  const line = before.split("\n").length;
  return { name, line, doc, statement, lines: layoutStatement(statement) };
}

const OPEN: Record<string, string> = { "(": ")", "{": "}", "[": "]", "⦃": "⦄" };

/** One binder per line, then the conclusion, so statements read without wrapping mid-token. */
export function layoutStatement(statement: string): string[] {
  const head = /^theorem \S+/.exec(statement);
  if (!head) return statement.split("\n");
  const s = statement;
  let i = head[0].length;
  const binders: string[] = [];
  for (;;) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (!(s[i] in OPEN)) break;
    let depth = 0;
    let j = i;
    for (; j < s.length; j++) {
      if (s[j] in OPEN) depth++;
      else if (Object.values(OPEN).includes(s[j]) && --depth === 0) break;
    }
    binders.push(s.slice(i, j + 1).replace(/\s+/g, " "));
    i = j + 1;
  }
  const concl = s.slice(i).replace(/^\s*:\s*/, "").split("\n");
  const tail = concl.slice(1).filter((l) => l.trim());
  const indent = Math.min(...tail.map((l) => l.length - l.trimStart().length), Infinity);
  return [
    head[0],
    ...binders.map((b) => `    ${b}`),
    ...(tail.length ? [`    : ${concl[0].trim()}`] : splitEquation(`    : ${concl[0].trim()}`)),
    ...tail.map((l) => `      ${l.slice(Number.isFinite(indent) ? indent : 0)}`),
  ];
}

/** Break a long one-line conclusion before its top-level `=`, the way it would be set by hand. */
function splitEquation(line: string, max = 60): string[] {
  if (line.length <= max) return [line];
  let depth = 0;
  for (let k = 0; k < line.length - 2; k++) {
    const ch = line[k];
    if (ch in OPEN) depth++;
    else if (Object.values(OPEN).includes(ch)) depth--;
    else if (depth === 0 && line.startsWith(" = ", k)) {
      return [line.slice(0, k), `      ${line.slice(k + 1)}`];
    }
  }
  return [line];
}

export async function theoremSources(names: readonly string[]): Promise<Record<string, TheoremSource | null>> {
  "use cache";
  let src = "";
  try {
    src = await readFile(path.join(process.cwd(), LEDGER_LEAN_PATH), "utf8");
  } catch {
    // Source not shipped with this build: the section falls back to the plain-English list.
  }
  return Object.fromEntries(names.map((n) => [n, src ? extract(src, n) : null]));
}
