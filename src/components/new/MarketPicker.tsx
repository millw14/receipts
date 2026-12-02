"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fmtPct, fmtPrice } from "@/lib/client/format";
import type { MarketView } from "@/lib/types";

const CLASSES = [
  { key: "all", label: "All" },
  { key: "crypto", label: "Crypto" },
  { key: "equities", label: "Stocks" },
  { key: "commodities", label: "Commodities" },
  { key: "fx", label: "FX" },
] as const;
type ClassKey = (typeof CLASSES)[number]["key"];

export const POPULAR = ["SOL", "BTC", "ETH", "NVDA", "TSLA", "HYPE"];

export function MarketLogo({ m, size = 22 }: { m: Pick<MarketView, "logoUri" | "symbol">; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!m.logoUri || broken) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-ink-4 font-mono text-[9px] text-bone-3"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        {m.symbol.slice(0, 1)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={m.logoUri}
      alt=""
      width={size}
      height={size}
      onError={() => setBroken(true)}
      className="shrink-0 rounded-full bg-ink-4"
      style={{ width: size, height: size }}
    />
  );
}

export function MarketPicker({
  markets,
  value,
  onChange,
}: {
  markets: MarketView[] | undefined;
  value: string;
  onChange: (symbol: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cls, setCls] = useState<ClassKey>("all");
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const current = markets?.find((m) => m.symbol.toUpperCase() === value.toUpperCase());

  const list = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return (markets ?? [])
      .filter((m) => cls === "all" || m.assetClass === cls)
      .filter((m) => !qq || m.symbol.toLowerCase().includes(qq) || m.name.toLowerCase().includes(qq))
      .sort((a, b) => {
        const pa = POPULAR.indexOf(a.symbol.toUpperCase());
        const pb = POPULAR.indexOf(b.symbol.toUpperCase());
        if (pa !== pb) return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
        return a.symbol.localeCompare(b.symbol);
      });
  }, [markets, q, cls]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const choose = (s: string) => {
    onChange(s);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group flex h-[64px] w-full items-center gap-3.5 border border-hair-2 px-4 text-left transition-colors hover:border-bone-4 hover:bg-ink-2"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {current ? <MarketLogo m={current} size={30} /> : <span className="h-[30px] w-[30px] rounded-full bg-ink-4" />}
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[15px] tracking-[0.02em] text-bone">
            {current?.symbol ?? value}
            <span className="text-bone-4">-PERP</span>
          </span>
          <span className="block truncate text-[12.5px] text-bone-3">
            {current ? `${current.name} · up to ${current.maxLeverage}×` : "Loading markets…"}
            {current && !current.open && <span className="text-short"> · market closed</span>}
          </span>
        </span>
        <span className="text-right">
          <span className="block font-mono text-[15px] text-bone tnum">{fmtPrice(current?.markPrice)}</span>
          <span
            className={`block font-mono text-[11px] tnum ${
              current?.change24hPct == null ? "text-bone-4" : current.change24hPct >= 0 ? "text-long" : "text-short"
            }`}
          >
            {fmtPct(current?.change24hPct)} 24h
          </span>
        </span>
        <span className="label ml-2 transition-transform group-aria-expanded:rotate-180">▾</span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 border border-hair-2 bg-ink-2 shadow-2xl shadow-black/70">
          <div className="border-b border-hair p-2">
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setCursor(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setCursor((c) => Math.min(c + 1, list.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setCursor((c) => Math.max(c - 1, 0));
                } else if (e.key === "Enter" && list[cursor]) {
                  e.preventDefault();
                  choose(list[cursor].symbol);
                } else if (e.key === "Escape") {
                  setOpen(false);
                }
              }}
              placeholder={`Search ${markets?.length ?? ""} Phoenix markets`}
              className="field h-10 border-transparent bg-ink-3 text-[13px] focus:border-hair-2"
              aria-label="Search markets"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CLASSES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="chip h-6 px-2 text-[9.5px]"
                  aria-pressed={cls === c.key}
                  onClick={() => {
                    setCls(c.key);
                    setCursor(0);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <ul ref={listRef} role="listbox" className="scroll-thin max-h-[340px] overflow-y-auto py-1">
            {list.length === 0 && <li className="px-4 py-6 text-[13px] text-bone-3">No market matches “{q}”.</li>}
            {list.map((m, i) => (
              <li key={m.symbol} data-i={i} role="option" aria-selected={m.symbol === current?.symbol}>
                <button
                  type="button"
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => choose(m.symbol)}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left ${
                    i === cursor ? "bg-ink-4" : ""
                  } ${m.open ? "" : "opacity-55"}`}
                >
                  <MarketLogo m={m} size={22} />
                  <span className="w-20 shrink-0 font-mono text-[12.5px] text-bone">{m.symbol}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-bone-3">
                    {m.name}
                    {!m.open && " · closed"}
                  </span>
                  <span className="font-mono text-[12px] text-bone-2 tnum">{fmtPrice(m.markPrice)}</span>
                  <span
                    className={`w-16 text-right font-mono text-[11px] tnum ${
                      m.change24hPct == null ? "text-bone-4" : m.change24hPct >= 0 ? "text-long" : "text-short"
                    }`}
                  >
                    {fmtPct(m.change24hPct, 1)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
