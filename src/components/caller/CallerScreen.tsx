"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useState } from "react";
import { CallCard } from "@/components/feed/CallCard";
import { Glyph } from "@/components/ui/Glyph";
import { SectionHead } from "@/components/ui/SectionHead";
import { fetchCaller, repairWallet, verifyWallet, type CallerDetail } from "@/lib/client/api";
import { fmtInt, fmtPct, fmtUsd, shortAddr, signClass } from "@/lib/client/format";
import { solscanAccount } from "@/lib/client/links";
import { useApi, useNow } from "@/lib/client/useApi";
import type { VerifyResponse } from "@/lib/types";
import { EarnCard } from "./EarnCard";
import { ReturnsChart } from "./ReturnsChart";
import { Statement } from "./Statement";

function Big({ k, v, sub, tone = "" }: { k: string; v: string; sub?: string; tone?: string }) {
  return (
    <div className="border-b border-l border-hair p-5">
      <p className="label">{k}</p>
      <p className={`mt-3 text-[40px] font-light leading-none tracking-[-0.04em] ${tone || "text-bone"}`}>{v}</p>
      {sub && <p className="mt-2 font-mono text-[11px] text-bone-4">{sub}</p>}
    </div>
  );
}

function VerifyBadge({ wallet, onRepaired }: { wallet: string; onRepaired?: () => void }) {
  const [state, setState] = useState<{ busy: "verify" | "repair" | null; res: VerifyResponse | null; err: string | null }>({
    busy: null,
    res: null,
    err: null,
  });
  const run = async () => {
    setState({ busy: "verify", res: null, err: null });
    try {
      setState({ busy: null, res: await verifyWallet(wallet), err: null });
    } catch (e) {
      setState({ busy: null, res: null, err: e instanceof Error ? e.message : "Verification failed" });
    }
  };
  const repair = async () => {
    setState((s) => ({ ...s, busy: "repair", err: null }));
    try {
      const r = await repairWallet(wallet);
      setState({ busy: null, res: r.verify, err: null });
      onRepaired?.();
    } catch (e) {
      setState((s) => ({ ...s, busy: null, err: e instanceof Error ? e.message : "Couldn’t index those calls" }));
    }
  };
  const r = state.res;
  const off = r ? r.missing.length + r.extra.length + r.mismatched.length : 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-sm" onClick={run} disabled={!!state.busy}>
          {state.busy === "verify" ? "Scanning the chain…" : r ? "Re-verify" : "Verify from chain"}
        </button>
        {r && (
          <span className={`font-mono text-[12px] ${r.match ? "text-long" : "text-short"}`}>
            {r.match ? "✓" : "✕"} {fmtInt(r.onChain)} receipts on-chain · {fmtInt(r.indexed)} indexed
            {r.match ? " · nothing hidden" : ` · ${fmtInt(off)} don’t line up`}
          </span>
        )}
        {r && r.missing.length > 0 && (
          <button className="btn btn-sm" onClick={repair} disabled={!!state.busy}>
            {state.busy === "repair" ? "Indexing…" : `Index ${fmtInt(r.missing.length)} missing`}
          </button>
        )}
      </div>
      {r && (
        <p className="font-mono text-[11px] leading-relaxed text-bone-4">
          Rebuilt from {fmtInt(r.scanned)} signatures on Solana
          {r.complete ? ", the wallet’s full history" : ", the most recent ones (older history not scanned)"}.
          {r.missing.length > 0 && ` ${fmtInt(r.missing.length)} on-chain call(s) aren’t in our index yet.`}
          {r.extra.length > 0 && ` ${fmtInt(r.extra.length)} indexed call(s) weren’t found in the scan.`}
          {r.mismatched.length > 0 && ` ${fmtInt(r.mismatched.length)} differ from their on-chain memo.`}
        </p>
      )}
      {state.err && <p className="font-mono text-[12px] text-short">{state.err}</p>}
    </div>
  );
}

export function CallerScreen({ wallet }: { wallet: string }) {
  const { publicKey } = useWallet();
  const mine = publicKey?.toBase58() === wallet;
  const detail = useApi<CallerDetail>(`caller:${wallet}`, () => fetchCaller(wallet), { refreshMs: 30_000 });
  const now = useNow(30_000);
  const [copied, setCopied] = useState(false);

  const s = detail.data?.stats ?? null;
  const calls = detail.data?.calls ?? [];

  return (
    <div className="shell pb-10 pt-8 lg:pt-12">
      <div className="mb-10 flex items-center justify-between gap-4">
        <p className="label">
          <span className="label-idx">{"{U}"}</span>&nbsp;&nbsp;{mine ? "Your scorecard" : "Caller scorecard"}
        </p>
        <Link href="/leaderboard" className="label hover:text-bone">
          Leaderboard →
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="order-2 lg:order-1 lg:col-span-5">
          <div className="lg:sticky lg:top-[84px]">
            <div className="flex justify-center px-4 pb-12">
              <div className="paper-shadow">
                <Statement wallet={wallet} stats={s} calls={calls} />
              </div>
            </div>
          </div>
        </div>

        <div className="order-1 min-w-0 space-y-14 lg:order-2 lg:col-span-7">
          <header>
            <div className="flex items-center gap-5">
              <Glyph seed={wallet} size={64} />
              <div className="min-w-0">
                <h1 className="truncate font-mono text-[clamp(22px,3vw,34px)] tracking-[-0.02em] text-bone">
                  {shortAddr(wallet, 6)}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {s?.demo && (
                    <span
                      className="border border-short/60 px-1.5 pb-px pt-0.5 font-stencil text-[12px] leading-none tracking-[0.08em] text-short"
                      title="Seeded demo wallet. Not a real caller."
                    >
                      DEMO
                    </span>
                  )}
                  <button
                    className="label hover:text-bone"
                    onClick={async () => {
                      await navigator.clipboard.writeText(wallet);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1200);
                    }}
                  >
                    {copied ? "Copied ✓" : "Copy address"}
                  </button>
                  <span className="label">·</span>
                  <a className="label hover:text-bone" href={solscanAccount(wallet)} target="_blank" rel="noreferrer">
                    Solscan ↗
                  </a>
                  {s?.builderRegistered && (
                    <>
                      <span className="label">·</span>
                      <span className="label text-bone-2">Earns builder fees on copies</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-6">
              <VerifyBadge wallet={wallet} onRepaired={detail.refresh} />
            </div>
            {mine && (
              <div className="mt-8">
                <EarnCard wallet={wallet} onChange={detail.refresh} />
              </div>
            )}
          </header>

          {detail.error && !detail.data ? (
            <p className="text-bone-3">Couldn&apos;t load this caller: {detail.error.message}</p>
          ) : (
            <>
              <section className="grid grid-cols-2 border-r border-t border-hair sm:grid-cols-3">
                <Big
                  k="Win rate"
                  v={s?.winRate != null ? `${Math.round(s.winRate * 100)}%` : "—"}
                  sub={s ? `${fmtInt(s.wins)} of ${fmtInt(s.settled)} settled` : undefined}
                />
                <Big k="Avg / call" v={fmtPct(s?.avgReturnPct)} tone={signClass(s?.avgReturnPct)} sub="unlevered" />
                <Big k="Total" v={fmtPct(s?.totalReturnPct)} tone={signClass(s?.totalReturnPct)} sub="sum of settled" />
                <Big
                  k="Streak"
                  v={s?.streak ? `${s.streak > 0 ? "W" : "L"}${Math.abs(s.streak)}` : "—"}
                  tone={s?.streak ? (s.streak > 0 ? "text-long" : "text-short") : ""}
                  sub="most recent first"
                />
                <Big k="Best / worst" v={fmtPct(s?.bestReturnPct, 1)} sub={`worst ${fmtPct(s?.worstReturnPct, 1)}`} />
                <Big k="Copied volume" v={fmtUsd(s?.followersVolumeUsd, true)} sub={s ? `${fmtInt(s.takes)} copies` : undefined} />
              </section>

              <section>
                <SectionHead idx="R" title="Every settled call" right={<span>wins up · losses down</span>} />
                <div className="mt-6">
                  <ReturnsChart calls={calls} />
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <section className="pt-16">
        <SectionHead idx="C" title={`Receipts · ${fmtInt(calls.length)}`} />
        {calls.length === 0 && !detail.loading ? (
          <div className="mt-8 flex flex-col items-start gap-4 border border-dashed border-hair-2 p-8">
            <p className="text-[20px] font-light text-bone">No calls on record{mine ? " yet" : ""}.</p>
            {mine && (
              <Link href="/new" className="btn btn-hi">
                Post your first call →
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {calls.map((c) => (
              <CallCard key={c.id} call={c} now={now} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
