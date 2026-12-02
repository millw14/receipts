"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from "react";
import type { TheoremSource } from "./proof-source";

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
      {src.doc && <Line text={`/-- ${src.doc} -/`} hang={4} className="text-bone-4" />}
      <span className="block">
        <span className="text-bone-3">theorem </span>
        <span className="text-hi">{name}</span>
      </span>
      {rest.map((l, i) => (
        <Line key={i} text={l} className={l.trimStart().startsWith("{") ? "text-bone-4" : ""}>
          {i === rest.length - 1 && <span className="text-bone-3">{" := by"}</span>}
        </Line>
      ))}
      <Line text="  -- proof elided here; Lean's kernel checks it on every build" className="mt-3 text-bone-4" />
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
    <div className="grid grid-cols-1 border-y border-hair lg:grid-cols-12">
      <div role="tablist" aria-orientation="vertical" aria-label="Theorems" className="lg:col-span-5">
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
              className={`group relative grid w-full grid-cols-[22px_1fr] gap-x-3 border-b border-hair py-4 pr-4 text-left transition-colors last:border-b-0 lg:pr-8 ${
                on ? "bg-ink-2" : "hover:bg-ink-2/60"
              }`}
            >
              <span
                aria-hidden
                className={`absolute inset-y-0 left-0 w-[2px] transition-colors ${on ? "bg-hi" : "bg-transparent"}`}
              />
              <span aria-hidden className={`pl-2 pt-[1px] font-mono text-[13px] ${on ? "text-hi" : "text-bone-4"}`}>
                ∎
              </span>
              <span className="min-w-0">
                <span className={`block font-mono text-[11.5px] ${on ? "text-bone-2" : "text-bone-4 group-hover:text-bone-3"}`}>
                  {it.name}
                </span>
                <span className={`mt-1 block text-[14.5px] leading-snug ${on ? "text-bone" : "text-bone-3"}`}>{it.plain}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="min-w-0 border-t border-hair lg:col-span-7 lg:border-l lg:border-t-0">
      <div
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active}`}
        className="flex min-w-0 flex-col bg-ink-2 lg:sticky lg:top-16"
      >
        <div className="flex items-center justify-between gap-4 border-b border-hair px-5 py-3">
          <span className="truncate font-mono text-[11px] text-bone-3">
            {file.includes("/Receipts/") ? (
              <>
                <span className="hidden sm:inline">{file.slice(0, file.indexOf("/Receipts/") + 1)}</span>
                {file.slice(file.indexOf("/Receipts/") + 1)}
              </>
            ) : (
              file
            )}
            {cur.source && <span className="text-bone-4">:{cur.source.line}</span>}
          </span>
          <span className="label shrink-0">Lean 4</span>
        </div>
        <pre className="scroll-thin min-h-[300px] overflow-x-auto px-5 py-5 font-mono text-[11.5px] leading-[1.75] text-bone xl:text-[12px]">
          {cur.source ? (
            <Statement src={cur.source} />
          ) : (
            <code className="text-bone-4">{`-- ${cur.name}: source not bundled with this build`}</code>
          )}
        </pre>
        {children && <div className="border-t border-hair px-5 py-4">{children}</div>}
      </div>
      </div>
    </div>
  );
}
