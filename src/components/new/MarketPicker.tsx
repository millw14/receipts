"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { fmtPrice, priceDecimals } from "@/lib/client/format";
import { fmtRet, retSign } from "@/lib/flat";
import type { MarketView } from "@/lib/types";
import { s } from "./styles";

const CLASSES = [
  { key: "all", label: "All" },
  { key: "crypto", label: "Crypto" },
  { key: "equities", label: "Stocks" },
  { key: "commodities", label: "Commodities" },
  { key: "fx", label: "FX" },
] as const;
type ClassKey = (typeof CLASSES)[number]["key"];

export const POPULAR = ["SOL", "BTC", "ETH", "NVDA", "TSLA", "HYPE"];

/**
 * Popular marks that carry their own ground: a filled disc with the mark set in white inside it
 * (TSLA's roundel and its T). Brightened onto a pressed (ink) chip, the disc and the T both went
 * light and the T read at 2.1:1 inside it, so a grounded mark prints reversed there instead:
 * disc in paper, T in the chip's own ink (new.css `.rn-logo[data-ground]`; app10 r2). The other
 * five are marks on a clear ground and keep the light print.
 */
export const GROUNDED = new Set(["TSLA"]);

/** The market's mark, bare. Below 32 px the chips and stubs set it inline. */
export function MarketLogo({ m, size = 22 }: { m: Pick<MarketView, "logoUri" | "symbol">; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!m.logoUri || broken) {
    return (
      <span className={s.logoNone} style={{ width: size, height: size }} aria-hidden="true">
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
      className={s.logo}
      data-ground={GROUNDED.has(m.symbol.toUpperCase()) || undefined}
      style={{ width: size, height: size }}
    />
  );
}

/** DESIGN §8.2: `MarketLogo` inside a 32 px `--r-paper-lo` square at 20 px. */
export function LogoSquare({ m, lg = false }: { m: Pick<MarketView, "logoUri" | "symbol">; lg?: boolean }) {
  return (
    <span className={s.logoSq} data-size={lg ? "lg" : undefined}>
      <MarketLogo m={m} size={lg ? 26 : 20} />
    </span>
  );
}

function PctTone({ v, size }: { v: number | null | undefined; size: number }) {
  return (
    <DotoNum
      value={v ?? null}
      frac={size >= 18 ? 2 : 1}
      absentWhole={1}
      sign={retSign(v)}
      unit="%"
      size={size}
      burn={false}
      tone={v == null ? "ink-3" : v === 0 ? "ink" : v > 0 ? "long" : "short"}
      label={fmtRet(v ?? null, 1)}
    />
  );
}

/**
 * The market field of the order pad: a ruled index card that opens into a drawer
 * of index cards — search on top under one ballpoint heading rule, the asset
 * classes as chips, and one ruled line per market.
 */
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
    // A fine pointer gets the search focused; a touch screen does not, so opening the drawer does
    // not throw the keyboard over the list it opened to show (WK-04).
    const fine = window.matchMedia("(pointer: fine)").matches;
    const t = fine ? setTimeout(() => inputRef.current?.focus(), 10) : undefined;
    // pointerdown, not mousedown: iOS sends a tap's mouse events only to clickable nodes, so a tap
    // on the page around the drawer never closed it (WK-12)
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const choose = (sym: string) => {
    onChange(sym);
    setOpen(false);
    setQ("");
  };

  // Still loading: a blank index card where the market will print.
  if (!markets && !current) {
    return (
      <div className={s.blankCard} role="status">
        <span className={s.skel} data-w="sq" />
        <span className="grid gap-2">
          <span className={s.skel} style={{ width: 96 }} />
          <span className={s.skel} style={{ width: "62%" }} />
        </span>
        <span className="grid justify-items-end gap-2">
          <span className={s.skel} style={{ width: 72 }} />
          <span className={s.skel} style={{ width: 44 }} />
        </span>
        <span className="sr-only">Loading markets…</span>
      </div>
    );
  }

  return (
    <div ref={boxRef} className={s.pick}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={s.pickBtn}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {current ? <LogoSquare m={current} lg /> : <span className={s.skel} data-w="sq" />}
        <span className="min-w-0">
          <span className={s.sym}>
            {current?.symbol ?? value}
            <span className={s.perp}>-PERP</span>
          </span>
          <span className={s.name}>
            {current ? (
              <>
                {current.name} · up to <DotoNum value={current.maxLeverage} frac={0} size={12.5} burn={false} tone="ink-3" />×
              </>
            ) : (
              "Loading markets…"
            )}
            {current && !current.open && <span className={s.closedWord}> · market closed</span>}
          </span>
        </span>
        <span className={s.px}>
          <DotoNum
            value={current?.markPrice ?? null}
            frac={current?.markPrice != null ? priceDecimals(current.markPrice) : 2}
            group
            size={20}
            burn={false}
            label={fmtPrice(current?.markPrice)}
          />
          <span className={s.pxSub}>
            <PctTone v={current?.change24hPct} size={11} /> 24h
          </span>
        </span>
        <Glyph name="chevron-d" size={16} className={s.chev} />
      </button>

      {open && (
        <div className={s.drawer}>
          <div className={s.drawerHead}>
            <div className={s.search}>
              <Glyph name="search" size={15} className={s.searchIco} />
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
                className="field"
                aria-label="Search markets"
              />
            </div>
            <div className={s.classes}>
              {CLASSES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className="chip"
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
          <ul ref={listRef} role="listbox" className={`scroll-thin ${s.list}`}>
            {list.length === 0 && <li className={s.none}>No market matches “{q}”.</li>}
            {list.map((m, i) => (
              <li key={m.symbol} data-i={i} role="option" aria-selected={m.symbol === current?.symbol}>
                <button
                  type="button"
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => choose(m.symbol)}
                  className={s.opt}
                  data-cursor={i === cursor ? "1" : undefined}
                  data-closed={m.open ? undefined : "1"}
                >
                  <LogoSquare m={m} />
                  <span className={s.optSym}>{m.symbol}</span>
                  <span className={s.optName}>
                    {m.name}
                    {!m.open && " · closed"}
                  </span>
                  <span className={s.optPx}>
                    <DotoNum
                      value={m.markPrice ?? null}
                      frac={m.markPrice != null ? priceDecimals(m.markPrice) : 2}
                      group
                      size={12}
                      burn={false}
                      label={fmtPrice(m.markPrice)}
                    />
                  </span>
                  <span className={s.optPct}>
                    <PctTone v={m.change24hPct} size={11} />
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
