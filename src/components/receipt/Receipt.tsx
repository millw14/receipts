"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  directionalPct,
  fmtDuration,
  fmtHorizon,
  fmtInt,
  fmtPct,
  fmtPrice,
  fmtUsd,
  fmtUtc,
  fmtUtcShort,
  marketLabel,
  rewardRisk,
  shortAddr,
} from "@/lib/client/format";
import { useNow } from "@/lib/client/useApi";
import { Barcode } from "./Barcode";
import { isSettled, type ReceiptData } from "./model";
import { QR } from "./QR";
import { Stamp, stampFor } from "./Stamp";

function Row({ k, v, strong = false, className = "" }: { k: ReactNode; v: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={`r-row ${className}`}>
      <span className="shrink-0">{k}</span>
      <span className="r-lead" />
      <span className={`shrink-0 text-right ${strong ? "font-bold" : ""}`}>{v}</span>
    </div>
  );
}

function useOrigin() {
  const [o, setO] = useState(process.env.NEXT_PUBLIC_SITE_URL ?? "https://receipts.trade");
  useEffect(() => {
    const t = setTimeout(() => setO(window.location.origin), 0);
    return () => clearTimeout(t);
  }, []);
  return o;
}

function PaperLogo() {
  return (
    <svg width="20" height="25" viewBox="0 0 16 20" aria-hidden="true" className="mx-auto">
      <path
        d="M1.5 1h13v16.2l-1.62 1.3-1.63-1.3-1.62 1.3L8 17.2l-1.63 1.3-1.62-1.3-1.63 1.3-1.62-1.3z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M4.2 5.2h7.6M4.2 8.2h7.6M4.2 11.2h4.6" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function pctTo(entry: number | null, level: number | null) {
  if (entry == null || level == null || entry === 0) return null;
  return ((level - entry) / entry) * 100;
}

export function Receipt({
  data: r,
  variant = "full",
  stampDelay = null,
  className = "",
}: {
  data: ReceiptData;
  variant?: "full" | "compact";
  /** seconds until the stamp lands (animated); null = already stamped */
  stampDelay?: number | null;
  className?: string;
}) {
  const now = useNow(1000);
  const origin = useOrigin();
  const settled = isSettled(r.status);
  const draft = r.status === "draft";
  const pending = r.status === "pending";
  const stamp = stampFor(r);
  const ret =
    r.returnPct ?? (settled ? directionalPct(r.entry, r.exitPrice, r.dir) : directionalPct(r.entry, r.markPrice, r.dir));
  const rr = rewardRisk(r.entry, r.tp, r.sl);
  const left = r.expiresAt && now != null ? new Date(r.expiresAt).getTime() - now : null;
  const url = r.id ? `${origin.replace(/\/$/, "")}/c/${r.id}` : origin;

  if (variant === "compact") {
    return (
      <div className={`paper px-4 text-[11px] ${className}`} style={{ ["--tooth" as string]: "8px" }}>
        {(r.specimen || r.demo) && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
            <span
              className="-rotate-[24deg] select-none border-2 border-stamp-red/30 px-2 font-stencil text-[40px] leading-none tracking-[0.08em] text-stamp-red/30 mix-blend-multiply"
              aria-label={r.specimen ? "Specimen — sample receipt" : "Demo data — not a real call"}
            >
              {r.specimen ? "SPECIMEN" : "DEMO"}
            </span>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-2 r-muted text-[9.5px] tracking-[0.12em]">
          <span>RCPT {r.id ?? "DRAFT"}</span>
          <span>{fmtUtcShort(r.createdAt)}</span>
        </div>
        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div className="text-[19px] font-extrabold leading-none tracking-[0.01em]" style={{ fontVariationSettings: '"wdth" 75' }}>
            {marketLabel(r.market)}
          </div>
          <span className="bg-type px-1.5 py-[1px] text-[10px] font-bold tracking-[0.16em] text-paper">
            {r.dir === "long" ? "LONG ▲" : "SHORT ▼"}
          </span>
        </div>
        <div className="r-dash !my-2.5" />
        <div className="grid grid-cols-3 gap-1 text-[10px] leading-tight">
          <div>
            <div className="r-faint">ENTRY</div>
            <div className="font-bold">{pending ? "…" : fmtPrice(r.entry)}</div>
          </div>
          <div>
            <div className="r-faint">TARGET</div>
            <div>{fmtPrice(r.tp)}</div>
          </div>
          <div>
            <div className="r-faint">STOP</div>
            <div>{fmtPrice(r.sl)}</div>
          </div>
        </div>
        <div className="r-dash !my-2.5" />
        <div className="relative flex items-end justify-between gap-2">
          <div>
            <div className="r-faint text-[9px] tracking-[0.12em]">{settled ? "FINAL" : "LIVE"} · UNLEVERED</div>
            <div className="font-dot text-[30px] font-extrabold leading-none tracking-[-0.03em]">
              <span className={ret != null && ret > 0 ? "hl px-1" : ""}>{fmtPct(ret)}</span>
            </div>
          </div>
          <div className="text-right text-[9.5px] leading-tight r-muted">
            <div>{fmtHorizon(r.horizonSecs)} CALL</div>
            <div>
              {settled
                ? r.status === "target"
                  ? "HIT TARGET"
                  : r.status === "stopped"
                    ? "HIT STOP"
                    : "EXPIRED"
                : left != null
                  ? left > 0
                    ? `${fmtDuration(left)} LEFT`
                    : "SETTLING"
                  : " "}
            </div>
          </div>
          {settled && stamp && (
            <div className="absolute -top-9 right-0">
              <Stamp spec={{ ...stamp, sub: undefined }} size={17} rotate={-11} delay={stampDelay} />
            </div>
          )}
        </div>
        <Barcode value={r.sig ?? r.id ?? ""} height={16} className="mt-3 opacity-90" />
      </div>
    );
  }

  return (
    <div className={`paper w-[360px] max-w-full px-[22px] ${className}`}>
      {/* overprints */}
      {(r.specimen || r.demo) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
          <span
            className="-rotate-[28deg] select-none border-[3px] border-stamp-red/30 px-3 font-stencil text-[64px] leading-none tracking-[0.08em] text-stamp-red/30 mix-blend-multiply"
            aria-label={r.specimen ? "Specimen — sample receipt" : "Demo data — not a real call"}
          >
            {r.specimen ? "SPECIMEN" : "DEMO"}
          </span>
        </div>
      )}
      {draft && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
          <span className="-rotate-[28deg] select-none font-stencil text-[92px] leading-none tracking-[0.1em] text-type/[0.07]">
            DRAFT
          </span>
        </div>
      )}

      {/* header */}
      <div className="pt-1 text-center">
        <PaperLogo />
        <div className="mt-2 text-[15px] font-bold tracking-[0.34em]">RECEIPTS</div>
        <div className="r-muted text-[9.5px] tracking-[0.18em]">TRADE CALL · STAMPED ON SOLANA</div>
        <div className="r-faint text-[9.5px] tracking-[0.14em]">PRICED BY PHOENIX PERPS</div>
      </div>
      <div className="r-dbl" />

      <Row k="CALL NO." v={r.id ?? "— — — —"} strong />
      <Row k="DATE" v={draft ? "NOT YET STAMPED" : fmtUtc(r.createdAt)} />
      <Row k="SLOT" v={r.slot ? fmtInt(r.slot) : "—"} />
      <Row k="CALLER" v={shortAddr(r.caller, 5)} />

      <div className="r-dash" />

      <div className="py-1 text-center">
        <div className="text-[28px] font-extrabold leading-none tracking-[0.01em]" style={{ fontVariationSettings: '"wdth" 75' }}>
          {marketLabel(r.market)}
        </div>
        <div className="mt-2 inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.2em]">
          <span className="bg-type px-2 py-[2px] text-paper">{r.dir === "long" ? "LONG ▲" : "SHORT ▼"}</span>
          <span>{fmtHorizon(r.horizonSecs)} HORIZON</span>
        </div>
      </div>

      <div className="r-dash" />

      <Row
        k={draft ? "ENTRY ≈ LIVE MARK" : "ENTRY @ MARK"}
        v={
          pending ? (
            <span>
              PRICING<span className="animate-blink">_</span>
            </span>
          ) : (
            fmtPrice(r.entry)
          )
        }
        strong
      />
      <Row
        k="TARGET"
        v={
          r.tp == null ? (
            "NONE"
          ) : (
            <>
              {fmtPrice(r.tp)} <span className="r-faint">({fmtPct(pctTo(r.entry, r.tp), 1)})</span>
            </>
          )
        }
      />
      <Row
        k="STOP"
        v={
          r.sl == null ? (
            "NONE"
          ) : (
            <>
              {fmtPrice(r.sl)} <span className="r-faint">({fmtPct(pctTo(r.entry, r.sl), 1)})</span>
            </>
          )
        }
      />
      {rr != null && <Row k="REWARD : RISK" v={`${rr.toFixed(2)} R`} />}
      <Row k="EXPIRES" v={r.expiresAt ? fmtUtcShort(r.expiresAt) : `+${fmtHorizon(r.horizonSecs)} AFTER STAMP`} />

      {r.note && (
        <>
          <div className="r-dash" />
          <div className="r-faint text-[9.5px] tracking-[0.14em]">NOTE FROM CALLER</div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[11.5px] leading-[1.55]">“{r.note}”</p>
        </>
      )}

      {!draft && (
        <>
          <div className="r-dash" />
          <div className="relative">
            {settled ? (
              <Row k="EXIT" v={fmtPrice(r.exitPrice)} strong />
            ) : (
              <Row k="MARK NOW" v={pending ? "—" : fmtPrice(r.markPrice)} />
            )}
            {settled && r.exitAt && <Row k="SETTLED" v={fmtUtcShort(r.exitAt)} />}
            {!settled && !pending && (
              <Row k="TIME LEFT" v={left == null ? "…" : left > 0 ? fmtDuration(left) : "SETTLING"} />
            )}
            <div className="mt-3 r-faint text-[9.5px] tracking-[0.14em]">
              RETURN · UNLEVERED · {settled ? "FINAL" : "LIVE"}
            </div>
            <div className="mt-1 font-dot text-[46px] font-extrabold leading-[0.95] tracking-[-0.03em]">
              <span className={ret != null && ret > 0 ? "hl px-1.5" : ""}>{pending ? "…" : fmtPct(ret)}</span>
            </div>

            {stamp && !pending && (
              <div className={`absolute ${settled ? "-right-1 bottom-1" : "right-0 bottom-0.5"}`}>
                <Stamp spec={stamp} size={settled ? 26 : 19} rotate={settled ? -10 : -7} delay={stampDelay} />
              </div>
            )}
          </div>

          {(r.takes > 0 || r.takersVolumeUsd > 0) && (
            <>
              <div className="r-dash" />
              <Row k="COPIED BY" v={`${fmtInt(r.takes)} TRADER${r.takes === 1 ? "" : "S"}`} />
              <Row k="FOLLOWER VOLUME" v={fmtUsd(r.takersVolumeUsd, true)} />
            </>
          )}
        </>
      )}

      <div className="r-dbl" />

      {draft ? (
        <div className="py-2 text-center text-[10px] leading-relaxed tracking-[0.12em] r-muted">
          SIGN TO STAMP THIS CALL.
          <br />
          ENTRY LOCKS AT THE PHOENIX MARK
          <br />
          WHEN YOUR TRANSACTION CONFIRMS.
        </div>
      ) : (
        <>
          <Barcode value={r.sig ?? r.id ?? ""} height={38} />
          <div className="mt-1.5 break-all text-center text-[8.5px] leading-snug tracking-[0.04em] r-muted">
            {r.sig ?? "SIGNATURE PENDING"}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <QR value={url} size={70} className="shrink-0" />
            <div className="text-[10px] leading-[1.5] tracking-[0.08em]">
              <div className="font-bold">SCAN TO VERIFY</div>
              <div className="r-muted break-all">{url.replace(/^https?:\/\//, "")}</div>
              <div className="r-faint mt-1">CHECK IT ON SOLANA, NOT ON OUR WORD.</div>
            </div>
          </div>
        </>
      )}

      <div className="mt-4 pb-1 text-center text-[9.5px] tracking-[0.16em] r-muted">
        NO EDITS · NO DELETES · NFA
        <br />
        <span className="r-faint">* * * THANK YOU * * *</span>
      </div>
    </div>
  );
}
