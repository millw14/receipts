"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import type { TheoremSource } from "./proof-source";
import "./proof.css";

/**
 * home/ProofExplorer.tsx (DESIGN §8.2). Owner `app3`. Re-skinned to paper: the
 * theorem list is a column of receipt line items, the source sits on a
 * `--r-paper-lo` carbon in Martian Mono, comments and the `file:line` number in
 * `--r-ink-3` (never `--r-ink-4`, which is non-text only, §9.4), the theorem name
 * in the ballpoint violet. Tokens only; the tab logic is unchanged.
 */

export interface ProofItem {
  name: string;
  plain: string;
  source: TheoremSource | null;
}

/** A source line that soft-wraps with a hanging indent, the way a code editor does. */
function Line({ text, hang = 2, className = "", children }: { text: string; hang?: number; className?: string; children?: ReactNode }) {
  const lead = text.length - text.trimStart().length;
  return (
    <span
      className={`block whitespace-pre-wrap break-words ${className}`}
      style={{ paddingLeft: `${lead + hang}ch`, textIndent: `-${hang}ch` }}
    >
      {text.trimStart()}
      {children}
    </span>
  );
}

/** Lean, lightly lit: the theorem's name in the accent, implicit `{…}` binders dimmed. */
function Statement({ src }: { src: TheoremSource }) {
  const [head, ...rest] = src.lines;
  const name = head.replace(/^theorem /, "");
  return (
    <code>
      {src.doc && <Line text={`/-- ${src.doc} -/`} hang={4} className="px-quiet" />}
      <span className="block">
        <span className="px-kw">theorem </span>
        <span className="px-name">{name}</span>
      </span>
      {rest.map((l, i) => (
        <Line key={i} text={l} className={l.trimStart().startsWith("{") ? "px-quiet" : ""}>
          {i === rest.length - 1 && <span className="px-kw">{" := by"}</span>}
        </Line>
      ))}
      <Line text="  -- proof elided here; Lean's kernel checks it on every build" className="px-quiet px-elided" />
    </code>
  );
}

export function ProofExplorer({ items, file, children }: { items: ProofItem[]; file: string; children?: ReactNode }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const cur = items[active];

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? (i + 1) % items.length
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? (i - 1 + items.length) % items.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="px">
      <div role="tablist" aria-orientation="vertical" aria-label="Theorems" className="px-list">
        {items.map((it, i) => {
          const on = i === active;
          return (
            <button
              key={it.name}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              id={`${base}-tab-${i}`}
              role="tab"
              type="button"
              aria-selected={on}
              aria-controls={`${base}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => onKey(e, i)}
              className="px-tab"
            >
              <span aria-hidden className="px-qed">
                ∎
              </span>
              <span className="min-w-0">
                <span className="px-tab-name">{it.name}</span>
                <span className="px-tab-plain">{it.plain}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="px-side">
      <div
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active}`}
        className="px-panel"
      >
        <div className="px-hd">
          <span className="px-file">
            {file.includes("/Receipts/") ? (
              <>
                <span className="hidden sm:inline">{file.slice(0, file.indexOf("/Receipts/") + 1)}</span>
                {file.slice(file.indexOf("/Receipts/") + 1)}
              </>
            ) : (
              file
            )}
            {cur.source && <span className="px-line">:{cur.source.line}</span>}
          </span>
          <span className="label shrink-0">Lean 4</span>
        </div>
        <pre className="px-src scroll-thin">
          {cur.source ? (
            <Statement src={cur.source} />
          ) : (
            <code className="px-quiet">{`-- ${cur.name}: source not bundled with this build`}</code>
          )}
        </pre>
        {children && <div className="px-foot">{children}</div>}
      </div>
      </div>
    </div>
  );
}
