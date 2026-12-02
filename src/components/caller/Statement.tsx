"use client";

import { Barcode } from "@/components/receipt/Barcode";
import { fmtPct, fmtUsd, shortAddr } from "@/lib/client/format";
import type { CallView, CallerStats } from "@/lib/types";

const STATUS: Record<CallView["status"], string> = {
  pending: "PEND",
  open: "OPEN",
  target: "TGT",
  stopped: "STOP",
  closed: "EXP",
};

const d = (iso: string) => {
  const x = new Date(iso);
  return `${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
};

/** A caller's whole record, printed as one long thermal statement. */
export function Statement({ wallet, stats, calls }: { wallet: string; stats: CallerStats | null; calls: CallView[] }) {
  const rows = [...calls].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const first = rows[rows.length - 1]?.createdAt;
  const last = rows[0]?.createdAt;
  return (
    <div className="paper w-[360px] max-w-full px-[22px]">
      {stats?.demo && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
          <span
            className="-rotate-[28deg] select-none border-[3px] border-stamp-red/30 px-3 font-stencil text-[64px] leading-none tracking-[0.08em] text-stamp-red/30 mix-blend-multiply"
            aria-label="Demo data. Not a real caller."
          >
            DEMO
          </span>
        </div>
      )}
      <div className="text-center">
        <div className="text-[15px] font-bold tracking-[0.34em]">RECEIPTS</div>
        <div className="r-muted text-[9.5px] tracking-[0.18em]">STATEMENT OF CALLS</div>
      </div>
      <div className="r-dbl" />
      <div className="r-row">
        <span>WALLET</span>
        <span className="r-lead" />
        <span>{shortAddr(wallet, 6)}</span>
      </div>
      <div className="r-row">
        <span>PERIOD</span>
        <span className="r-lead" />
        <span>{first ? `${d(first)} → ${d(last!)}` : "—"}</span>
      </div>
      <div className="r-dash" />
      <div className="grid grid-cols-[42px_1fr_20px_64px_36px] gap-x-2 text-[9.5px] tracking-[0.1em] r-faint">
        <span>DATE</span>
        <span>MKT</span>
        <span>SD</span>
        <span className="text-right">RETURN</span>
        <span className="text-right">ST</span>
      </div>
      <div className="mt-1 space-y-[2px]">
        {rows.length === 0 && <div className="py-3 text-center r-muted">NO CALLS ON RECORD</div>}
        {rows.slice(0, 40).map((c) => (
          <a
            key={c.id}
            href={`/c/${c.id}`}
            className="grid grid-cols-[42px_1fr_20px_64px_36px] gap-x-2 hover:bg-type/[0.06]"
          >
            <span className="r-muted">{d(c.createdAt)}</span>
            <span className="truncate font-bold">{c.market}</span>
            <span>{c.dir === "long" ? "L" : "S"}</span>
            <span className="text-right">{fmtPct(c.returnPct, 1)}</span>
            <span className="text-right r-muted">{STATUS[c.status]}</span>
          </a>
        ))}
        {rows.length > 40 && <div className="pt-1 text-center r-faint">+ {rows.length - 40} EARLIER CALLS</div>}
      </div>
      <div className="r-dash" />
      {stats && (
        <>
          <div className="r-row">
            <span>CALLS / SETTLED</span>
            <span className="r-lead" />
            <span>
              {stats.calls} / {stats.settled}
            </span>
          </div>
          <div className="r-row">
            <span>WIN RATE</span>
            <span className="r-lead" />
            <span>{stats.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`}</span>
          </div>
          <div className="r-row">
            <span>FOLLOWER VOLUME</span>
            <span className="r-lead" />
            <span>{fmtUsd(stats.followersVolumeUsd, true)}</span>
          </div>
          <div className="mt-3 r-faint text-[9.5px] tracking-[0.14em]">TOTAL · UNLEVERED · SETTLED</div>
          <div className="font-dot text-[44px] font-extrabold leading-[0.95] tracking-[-0.03em]">
            <span className={stats.totalReturnPct > 0 ? "hl px-1.5" : ""}>{fmtPct(stats.totalReturnPct)}</span>
          </div>
        </>
      )}
      <div className="r-dbl" />
      <Barcode value={wallet} height={30} />
      <div className="mt-3 text-center text-[9.5px] tracking-[0.16em] r-muted">
        {stats?.demo ? (
          <>
            SEEDED DEMO DATA
            <br />
            <span className="r-faint">NOT REAL CALLS · NOT ON CHAIN</span>
          </>
        ) : (
          <>
            REBUILT FROM THE CHAIN
            <br />
            <span className="r-faint">NOTHING OMITTED · NOTHING EDITED</span>
          </>
        )}
      </div>
    </div>
  );
}
