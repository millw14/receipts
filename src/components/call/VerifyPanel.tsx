"use client";

import type { ReactNode } from "react";
import { fmtInt, fmtPrice, fmtUtc, horizonWords } from "@/lib/client/format";
import { explorerTx, solscanTx } from "@/lib/client/links";
import type { Bar, CallView } from "@/lib/types";

function Check({ ok, title, children }: { ok: boolean | null; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[22px_1fr] gap-3 border-b border-hair py-4 last:border-b-0">
      <span
        className={`mt-0.5 flex h-[18px] w-[18px] items-center justify-center font-mono text-[11px] ${
          ok == null ? "border border-hair-2 text-bone-4" : ok ? "bg-long text-ink" : "bg-short text-ink"
        }`}
        aria-label={ok == null ? "pending" : ok ? "passes" : "fails"}
      >
        {ok == null ? "·" : ok ? "✓" : "✕"}
      </span>
      <div className="min-w-0">
        <p className="text-[14px] text-bone">{title}</p>
        <div className="mt-1 text-[12.5px] leading-relaxed text-bone-3">{children}</div>
      </div>
    </li>
  );
}

const minute = (ms: number) => Math.floor(ms / 60_000) * 60_000;
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

export function VerifyPanel({ call, bars }: { call: CallView; bars: Bar[] }) {
  const t0 = new Date(call.createdAt).getTime();
  const sorted = [...bars].sort((a, b) => a.t - b.t);
  const entryBar = sorted.find((b) => b.t === minute(t0)) ?? sorted.find((b) => b.t >= minute(t0)) ?? null;
  const entryInBar =
    call.entry != null && entryBar ? call.entry >= entryBar.l - 1e-9 && call.entry <= entryBar.h + 1e-9 : null;

  let touch: { bar: Bar; level: number; kind: "target" | "stop" } | null = null;
  if (call.status === "target" || call.status === "stopped") {
    const up = call.dir === "long";
    for (const b of sorted) {
      if (b.t < minute(t0)) continue;
      const hitTp = call.tp != null && (up ? b.h >= call.tp : b.l <= call.tp);
      const hitSl = call.sl != null && (up ? b.l <= call.sl : b.h >= call.sl);
      if (hitSl) {
        touch = { bar: b, level: call.sl!, kind: "stop" };
        break;
      }
      if (hitTp) {
        touch = { bar: b, level: call.tp!, kind: "target" };
        break;
      }
    }
  }
  const touchMatches = touch ? touch.kind === call.status.replace("stopped", "stop") : null;

  return (
    <div>
      <ul>
        <Check ok={!!call.sig} title="Signed by the caller, on Solana">
          The receipt is a transaction signed by{" "}
          <span className="font-mono text-bone-2">{call.caller.slice(0, 8)}…</span> at slot{" "}
          <span className="font-mono text-bone-2 tnum">{fmtInt(call.slot)}</span>, {fmtUtc(call.createdAt)}.{" "}
          <a className="text-bone underline-offset-4 hover:underline" href={solscanTx(call.sig)} target="_blank" rel="noreferrer">
            Solscan ↗
          </a>{" "}
          ·{" "}
          <a className="text-bone underline-offset-4 hover:underline" href={explorerTx(call.sig)} target="_blank" rel="noreferrer">
            Explorer ↗
          </a>
        </Check>
        <Check ok={entryInBar} title="Entry matches Phoenix's mark at that minute">
          {call.entry == null ? (
            "Entry is still being priced."
          ) : entryBar ? (
            <>
              Entry <span className="font-mono text-bone-2 tnum">{fmtPrice(call.entry)}</span>
              {call.entrySlot ? (
                <>
                  {" "}
                  read at Phoenix slot <span className="font-mono text-bone-2 tnum">{fmtInt(call.entrySlot)}</span>
                </>
              ) : null}{" "}
              sits inside the {hhmm(entryBar.t)} UTC one-minute mark candle (low{" "}
              <span className="font-mono text-bone-2 tnum">{fmtPrice(entryBar.l)}</span>, high{" "}
              <span className="font-mono text-bone-2 tnum">{fmtPrice(entryBar.h)}</span>).
            </>
          ) : (
            "Waiting for the first one-minute candle to close."
          )}
        </Check>
        <Check
          ok={call.status === "open" || call.status === "pending" ? null : call.status === "closed" ? true : touchMatches}
          title={
            call.status === "open"
              ? `Scoring: first touch within ${horizonWords(call.horizonSecs)}`
              : call.status === "closed"
                ? "Closed at expiry"
                : `${call.status === "target" ? "Target" : "Stop"} touched first`
          }
        >
          {call.status === "open" || call.status === "pending" ? (
            <>
              Settles on Phoenix one-minute mark candles: the first candle whose wick reaches the target or the stop
              decides it (both in one candle counts as the stop). Otherwise it closes at the mark when time runs out.
            </>
          ) : call.status === "closed" ? (
            <>
              Neither exit was touched; closed at <span className="font-mono text-bone-2 tnum">{fmtPrice(call.exitPrice)}</span>{" "}
              at expiry ({fmtUtc(call.exitAt)}).
            </>
          ) : touch ? (
            <>
              The {hhmm(touch.bar.t)} UTC candle (high <span className="font-mono text-bone-2 tnum">{fmtPrice(touch.bar.h)}</span>,
              low <span className="font-mono text-bone-2 tnum">{fmtPrice(touch.bar.l)}</span>) is the first to reach the{" "}
              {touch.kind} at <span className="font-mono text-bone-2 tnum">{fmtPrice(touch.level)}</span>.
            </>
          ) : (
            "Candle data for the touch isn't loaded yet."
          )}
        </Check>
        <Check ok={true} title="Can't be edited or deleted">
          Receipts only reads the chain. Every call by this wallet is rebuilt from its own transaction history on the{" "}
          <a href={`/u/${call.caller}`} className="text-bone underline-offset-4 hover:underline">
            caller&apos;s scorecard
          </a>
          , so a losing call can&apos;t quietly vanish.
        </Check>
      </ul>
    </div>
  );
}
