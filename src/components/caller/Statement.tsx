"use client";

import { NumText } from "@/components/call/NumText";
import { BarcodeStrip } from "@/components/receipt/Receipt";
import { DotoNum } from "@/design/DotoNum";
import { fmtUsd, marketLabel, shortAddr } from "@/lib/client/format";
import { closedFlat, FLAT_HOW, fmtRet, retSign } from "@/lib/flat";
import type { CallView, CallerStats } from "@/lib/types";
import { s } from "./styles";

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

const STATUS_WORDS: Record<CallView["status"], string> = {
  pending: "pending",
  open: "open",
  target: "hit target",
  stopped: "stopped out",
  closed: "expired",
};

/** A call closed flat at entry (lib/flat.ts) prints FLAT, never EXP (ERRATA 2026-12-07 16:31). */
export const FLAT_CODE = "FLAT";
type Row = Pick<CallView, "status" | "createdAt" | "exitAt">;
export const statusCode = (c: Row) => (closedFlat(c) ? FLAT_CODE : STATUS[c.status]);
const statusWords = (c: Row) => (closedFlat(c) ? FLAT_HOW : STATUS_WORDS[c.status]);

/**
 * A statement line's accessible name (r18, A18-16): the same facts as its print, in words. Its
 * visible columns read glyph group by glyph group ("12 - 05 ETH L +1.2% TGT").
 */
export function statementRowLabel(
  c: Pick<CallView, "createdAt" | "market" | "dir" | "returnPct" | "status"> & { exitAt?: string | null },
): string {
  const day = new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const ret = c.returnPct != null && Number.isFinite(c.returnPct) ? `, ${fmtRet(c.returnPct)}` : "";
  return `${day}: ${marketLabel(c.market)} ${c.dir === "long" ? "long" : "short"}${ret}, ${statusWords({ ...c, exitAt: c.exitAt ?? null })}`;
}

/** A caller's whole record, printed as one long thermal statement. */
export function Statement({
  wallet,
  stats,
  calls,
  loading = false,
}: {
  wallet: string;
  stats: CallerStats | null;
  calls: CallView[];
  /**
   * The record has not arrived: the statement prints dashes and PRINTING…, and makes no claim
   * about its source either way (ART-02). "Not loaded" used to read as "a real wallet with no
   * calls": NO CALLS ON RECORD over REBUILT FROM THE CHAIN, on a seeded wallet's page.
   */
  loading?: boolean;
}) {
  const rows = [...calls].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const first = rows[rows.length - 1]?.createdAt;
  const last = rows[0]?.createdAt;
  // the empty (and still-loading) statement prints every figure as dashes (DESIGN §8.4)
  const st = stats && stats.calls > 0 ? stats : null;
  return (
    <div className="paper w-[360px] max-w-full px-[22px]">
      <div className="text-center">
        <div className="text-[15px] font-bold tracking-[0.34em]">RECEIPTS</div>
        <div className={`r-faint ${s.stHead}`}>STATEMENT OF CALLS</div>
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
        <span>{first ? <NumText text={`${d(first)} → ${d(last!)}`} size={11.5} /> : "—"}</span>
      </div>
      <div className="r-dash" />
      <div className={`${s.cols} r-faint text-[11px] tracking-[0.08em]`}>
        <span>DATE</span>
        <span>MKT</span>
        <span>SD</span>
        <span className="text-right">RETURN</span>
        <span className="text-right">ST</span>
      </div>
      <div className="mt-1">
        {rows.length === 0 && <div className="py-3 text-center r-faint">{loading ? "PRINTING…" : "NO CALLS ON RECORD"}</div>}
        {rows.slice(0, 40).map((c) => (
          <a key={c.id} href={`/c/${c.id}`} className={`${s.cols} ${s.line}`}>
            {/* the line in words is its name (A18-16); the printed columns are for the eye. Content,
                not an aria-label, so the name is never at odds with the line's own text (axe
                label-content-name-mismatch). sr-only is absolute: it takes no grid cell. */}
            <span className="sr-only">{statementRowLabel(c)}</span>
            <span className="r-faint" aria-hidden="true">
              <NumText text={d(c.createdAt)} size={11.5} />
            </span>
            <span className="truncate font-bold" aria-hidden="true">
              {c.market}
            </span>
            <span aria-hidden="true">{c.dir === "long" ? "L" : "S"}</span>
            <span className="text-right" aria-hidden="true">
              {/* two decimals, as every return on the receipt, the board and this page (r18, ART18-08) */}
              <DotoNum value={c.returnPct ?? null} frac={2} absentWhole={1} sign={retSign(c.returnPct)} unit="%" size={11.5} tone="ink" burn={false} />
            </span>
            <span className="text-right r-faint" aria-hidden="true">
              {statusCode(c)}
            </span>
          </a>
        ))}
        {rows.length > 40 && (
          <div className="pt-1 text-center r-faint">
            <NumText text={`+ ${rows.length - 40} EARLIER CALLS`} size={11.5} />
          </div>
        )}
      </div>
      <div className="r-dash" />
      {/* "4 · 3 SETTLED", the board's notation for the same fact ("4 / 3" read as a score; r18
          ART18-11 on /leaderboard, this slip in the appF polish) */}
      <div className="r-row">
        <span>CALLS</span>
        <span className="r-lead" />
        <span>
          <DotoNum value={st ? st.calls : null} absentWhole={1} size={11.5} burn={false} />
          <span className="r-faint">
            {" · "}
            <DotoNum value={st ? st.settled : null} absentWhole={1} size={11.5} burn={false} /> SETTLED
          </span>
        </span>
      </div>
      <div className="r-row">
        <span>WIN RATE</span>
        <span className="r-lead" />
        <span>
          <DotoNum value={st?.winRate ?? null} pct frac={0} absentWhole={2} unit="%" size={11.5} burn={false} />
        </span>
      </div>
      <div className="r-row">
        <span>FOLLOWER VOLUME</span>
        <span className="r-lead" />
        <span>{st ? <NumText text={fmtUsd(st.followersVolumeUsd, true)} size={11.5} /> : "—"}</span>
      </div>
      <div className="mt-3 r-faint text-[11px] tracking-[0.12em]">TOTAL · UNLEVERED · SETTLED</div>
      <div className="mt-1 leading-none">
        <span className={st && st.totalReturnPct > 0 ? "hl px-1.5" : ""}>
          <DotoNum
            value={st ? st.totalReturnPct : null}
            frac={2}
            absentWhole={1}
            sign={retSign(st?.totalReturnPct)}
            unit="%"
            size={44}
            tone={!st || st.totalReturnPct === 0 ? "ink" : st.totalReturnPct > 0 ? "long" : "short"}
            label={st ? fmtRet(st.totalReturnPct) : undefined}
          />
        </span>
      </div>
      <div className="r-dbl" />
      {/* DEMO is struck into the barcode, where it lies over no figure (ERRATA 2026-12-04 14:55). */}
      <BarcodeStrip
        value={wallet}
        height={30}
        over={stats?.demo ? "demo" : null}
        size="md"
        label="Demo data. Not a real caller."
      />
      <div className="mt-3 text-center text-[11px] tracking-[0.14em] r-faint">
        {loading ? (
          // the footer's two lines are held, blank, so the slip does not jump when they print
          <span aria-hidden="true">
            &nbsp;
            <br />
            &nbsp;
          </span>
        ) : stats?.demo ? (
          <>
            SEEDED DEMO DATA
            <br />
            NOT REAL CALLS · NOT ON CHAIN
          </>
        ) : (
          <>
            REBUILT FROM THE CHAIN
            <br />
            NOTHING OMITTED · NOTHING EDITED
          </>
        )}
      </div>
    </div>
  );
}
