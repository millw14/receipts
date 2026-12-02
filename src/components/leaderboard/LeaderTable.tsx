"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Glyph } from "@/components/ui/Glyph";
import { fetchLeaderboard } from "@/lib/client/api";
import { fmtInt, fmtPct, fmtUsd, shortAddr, signClass } from "@/lib/client/format";
import { useApi } from "@/lib/client/useApi";
import type { CallerStats } from "@/lib/types";

const SORTS = [
  { key: "total", label: "Total return", get: (s: CallerStats) => s.totalReturnPct },
  { key: "win", label: "Win rate", get: (s: CallerStats) => s.winRate ?? -1 },
  { key: "avg", label: "Avg / call", get: (s: CallerStats) => s.avgReturnPct ?? -1e9 },
  { key: "volume", label: "Copied volume", get: (s: CallerStats) => s.followersVolumeUsd },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

function WinBar({ rate }: { rate: number | null }) {
  if (rate == null) return <span className="text-bone-4">—</span>;
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative h-[5px] w-16 bg-ink-4">
        <span className="absolute inset-y-0 left-0 bg-bone-2" style={{ width: `${Math.round(rate * 100)}%` }} />
      </span>
      <span className="tnum">{Math.round(rate * 100)}%</span>
    </span>
  );
}

function Streak({ n }: { n: number }) {
  if (!n) return <span className="text-bone-4">—</span>;
  const win = n > 0;
  return (
    <span className={`tnum ${win ? "text-long" : "text-short"}`}>
      {win ? "W" : "L"}
      {Math.abs(n)}
    </span>
  );
}

export function LeaderTable({ limit, showSorts = true, minSettled = 0 }: { limit?: number; showSorts?: boolean; minSettled?: number }) {
  const { data, error, loading } = useApi("leaderboard", fetchLeaderboard, { refreshMs: 60_000 });
  const [sort, setSort] = useState<SortKey>("total");
  const rows = useMemo(() => {
    const get = SORTS.find((s) => s.key === sort)!.get;
    const xs = (data ?? []).filter((s) => s.settled >= minSettled);
    return [...xs].sort((a, b) => get(b) - get(a)).slice(0, limit ?? xs.length);
  }, [data, sort, limit, minSettled]);

  return (
    <div>
      {showSorts && (
        <div className="mb-5 flex flex-wrap gap-2">
          {SORTS.map((s) => (
            <button key={s.key} className="chip" aria-pressed={sort === s.key} onClick={() => setSort(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-hair">
              {["#", "Caller", "Calls", "Win rate", "Avg / call", "Total", "Best", "Streak", "Copied vol."].map((h, i) => (
                <th key={h} className={`label py-3 font-normal ${i >= 2 ? "text-right" : ""} ${i === 0 ? "w-14" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="mono text-[12.5px] text-bone-2">
            {loading &&
              Array.from({ length: limit ?? 6 }, (_, i) => (
                <tr key={i} className="border-b border-hair">
                  <td colSpan={9} className="py-4">
                    <div className="h-4 w-full animate-pulse bg-ink-3" />
                  </td>
                </tr>
              ))}
            {error && !data && (
              <tr>
                <td colSpan={9} className="py-8 text-bone-3">
                  Couldn&apos;t load the leaderboard: {error.message}
                </td>
              </tr>
            )}
            {!loading && !error && rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-10 font-sans text-[15px] text-bone-3">
                  No ranked callers yet. Settle a few calls and your name goes here.
                </td>
              </tr>
            )}
            {rows.map((s, i) => (
              <tr key={s.wallet} className="group border-b border-hair transition-colors hover:bg-ink-2">
                <td className="py-3.5 align-middle">
                  <span className="font-sans text-[26px] font-light leading-none tracking-[-0.04em] text-bone-3 group-hover:text-bone">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </td>
                <td className="py-3.5">
                  <Link href={`/u/${s.wallet}`} className="flex items-center gap-3 text-bone hover:text-hi">
                    <Glyph seed={s.wallet} size={26} />
                    <span className="tnum">{shortAddr(s.wallet, 5)}</span>
                    {s.demo && (
                      <span
                        className="border border-short/60 px-1.5 pb-px pt-0.5 font-stencil text-[11px] leading-none tracking-[0.08em] text-short"
                        title="Seeded demo wallet. Not a real caller."
                      >
                        DEMO
                      </span>
                    )}
                    {s.builderRegistered && (
                      <span className="border border-hair-2 px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.08em] text-bone-3">
                        Earns fees
                      </span>
                    )}
                  </Link>
                </td>
                <td className="py-3.5 text-right tnum">
                  {fmtInt(s.calls)}
                  <span className="text-bone-4"> / {fmtInt(s.settled)}</span>
                </td>
                <td className="py-3.5 text-right">
                  <WinBar rate={s.winRate} />
                </td>
                <td className={`py-3.5 text-right tnum ${signClass(s.avgReturnPct)}`}>{fmtPct(s.avgReturnPct)}</td>
                <td className={`py-3.5 text-right tnum ${signClass(s.totalReturnPct)}`}>{fmtPct(s.totalReturnPct)}</td>
                <td className="py-3.5 text-right tnum text-bone-3">{fmtPct(s.bestReturnPct)}</td>
                <td className="py-3.5 text-right">
                  <Streak n={s.streak} />
                </td>
                <td className="py-3.5 text-right tnum">{fmtUsd(s.followersVolumeUsd, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
