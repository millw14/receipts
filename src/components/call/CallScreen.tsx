"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { fromCall } from "@/components/receipt/model";
import { Printer } from "@/components/receipt/Printer";
import { Receipt } from "@/components/receipt/Receipt";
import { Glyph } from "@/components/ui/Glyph";
import { SectionHead } from "@/components/ui/SectionHead";
import { fetchCall, fetchMarkets, type CallDetail } from "@/lib/client/api";
import {
  fmtDuration,
  fmtHorizon,
  fmtInt,
  fmtPct,
  fmtPrice,
  fmtUsd,
  marketLabel,
  shortAddr,
  signClass,
  timeAgo,
} from "@/lib/client/format";
import { siteOrigin, xIntent } from "@/lib/client/links";
import { useApi, useNow } from "@/lib/client/useApi";
import type { CallView } from "@/lib/types";
import { CallChart, CallChartTable } from "./CallChart";
import { TakePanel } from "./TakePanel";
import { VerifyPanel } from "./VerifyPanel";

function statusWord(c: CallView, left: number | null) {
  switch (c.status) {
    case "pending":
      return "Pricing";
    case "open":
      return left != null && left <= 0 ? "Settling" : "Live";
    case "target":
      return "Target hit";
    case "stopped":
      return "Stopped out";
    case "closed":
      return "Expired";
  }
}

function shareText(c: CallView) {
  const side = c.dir === "long" ? "LONG" : "SHORT";
  const levels = [c.tp != null ? `target ${fmtPrice(c.tp)}` : null, c.sl != null ? `stop ${fmtPrice(c.sl)}` : null]
    .filter(Boolean)
    .join(" / ");
  if (c.status === "target" || c.status === "stopped" || c.status === "closed") {
    const how = c.status === "target" ? "target hit" : c.status === "stopped" ? "stopped out" : "closed at expiry";
    return `Called ${side} $${c.market} at ${fmtPrice(c.entry)}: ${how}, ${fmtPct(c.returnPct)}. The receipt:`;
  }
  return `${side} $${c.market} at ${fmtPrice(c.entry)}${levels ? `, ${levels}` : ""}, ${fmtHorizon(c.horizonSecs)}. On the record:`;
}

function ShareRow({ call }: { call: CallView }) {
  const [copied, setCopied] = useState(false);
  const url = `${siteOrigin()}/c/${call.id}`;
  return (
    <div className="flex flex-wrap gap-2">
      <button
        className="btn btn-sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}
      >
        {copied ? "Link copied ✓" : "Copy link"}
      </button>
      <a className="btn btn-sm" href={xIntent(shareText(call), url)} target="_blank" rel="noreferrer">
        Post on X ↗
      </a>
      <a className="btn btn-sm" href={`/c/${call.id}/opengraph-image`} target="_blank" rel="noreferrer">
        Receipt image ↗
      </a>
    </div>
  );
}

function Stat({ k, v, sub, big = false, tone = "" }: { k: string; v: string; sub?: string; big?: boolean; tone?: string }) {
  return (
    <div className="border-l border-hair pl-4 first:border-l-0 first:pl-0">
      <p className="label">{k}</p>
      <p className={`mt-2 font-light leading-none tracking-[-0.03em] ${big ? "text-[38px]" : "text-[26px]"} ${tone || "text-bone"}`}>
        {v}
      </p>
      {sub && <p className="mt-1.5 font-mono text-[11px] text-bone-4">{sub}</p>}
    </div>
  );
}

export function CallScreen({ id }: { id: string }) {
  const params = useSearchParams();
  const fresh = params.get("fresh") === "1";
  const detail = useApi<CallDetail>(`call:${id}`, () => fetchCall(id), { refreshMs: 15_000, maxAgeMs: 2_000 });
  const markets = useApi("markets", fetchMarkets, { refreshMs: 30_000 });
  const now = useNow(1000);

  if (detail.error && !detail.data) {
    const notFound = /not.?found|404/i.test(detail.error.message);
    return (
      <div className="shell py-24">
        <p className="label">
          <span className="label-idx">{"{?}"}</span>&nbsp;&nbsp;Receipt {id}
        </p>
        <h1 className="mt-5 text-[48px] font-light tracking-[-0.04em] text-bone">
          {notFound ? "No receipt with that number." : "Couldn’t load this receipt."}
        </h1>
        <p className="mt-3 text-bone-3">{notFound ? "Check the link, or browse the tape." : detail.error.message}</p>
        <Link href="/" className="btn mt-8">
          ← The tape
        </Link>
      </div>
    );
  }

  if (!detail.data) {
    return (
      <div className="shell grid grid-cols-1 gap-10 py-14 lg:grid-cols-12">
        <div className="h-[760px] animate-pulse bg-ink-2 lg:col-span-5" />
        <div className="space-y-4 lg:col-span-7">
          <div className="h-16 w-2/3 animate-pulse bg-ink-2" />
          <div className="h-[340px] animate-pulse bg-ink-2" />
        </div>
      </div>
    );
  }

  const { call, caller, takes, bars } = detail.data;
  const market = markets.data?.find((m) => m.symbol.toUpperCase() === call.market.toUpperCase());
  const left = now != null ? new Date(call.expiresAt).getTime() - now : null;
  const settled = call.status === "target" || call.status === "stopped" || call.status === "closed";
  const word = statusWord(call, left);
  const dirTone = call.dir === "long" ? "text-long" : "text-short";

  return (
    <div className="shell pb-10 pt-8 lg:pt-12">
      <div className="mb-8 flex items-center justify-between gap-4">
        <p className="label">
          <span className="label-idx">{"{R}"}</span>&nbsp;&nbsp;Receipt {call.id}
        </p>
        <Link href="/" className="label hover:text-bone">
          ← The tape
        </Link>
      </div>

      {fresh && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.6, duration: 0.5 }}
          className="mb-10 flex flex-col gap-4 border border-hi/40 bg-hi/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="text-[20px] font-light tracking-[-0.02em] text-bone">Stamped. Your call is on the record.</p>
            <p className="mt-1 text-[13.5px] text-bone-3">Share the link: anyone can verify it and copy it on Phoenix.</p>
          </div>
          <ShareRow call={call} />
        </motion.div>
      )}

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
        {/* the receipt */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-[84px]">
            {fresh ? (
              <Printer printKey={call.id} duration={2.1}>
                <Receipt data={fromCall(call)} stampDelay={2.35} />
              </Printer>
            ) : (
              <div className="flex justify-center px-4 pb-12">
                <div className="paper-shadow">
                  <Receipt data={fromCall(call)} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* the story */}
        <div className="min-w-0 space-y-14 lg:col-span-7">
          <header>
            <h1 className="text-[clamp(48px,6.2vw,96px)] font-light leading-[0.88] tracking-[-0.05em] text-bone">
              <span className={dirTone}>{call.dir === "long" ? "Long" : "Short"}</span> {call.market}
              <span className="text-bone-4">-PERP</span>
            </h1>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href={`/u/${call.caller}`} className="group flex items-center gap-2.5">
                <Glyph seed={call.caller} size={30} />
                <span>
                  <span className="block font-mono text-[13px] text-bone group-hover:text-hi">{shortAddr(call.caller, 5)}</span>
                  <span className="block text-[12px] text-bone-4">
                    {caller
                      ? `${fmtInt(caller.calls)} calls · ${caller.winRate != null ? `${Math.round(caller.winRate * 100)}% win rate` : "no settled calls yet"}`
                      : "caller"}
                  </span>
                </span>
              </Link>
              <span className="h-8 w-px bg-hair" />
              <span className="label">Called {now ? timeAgo(call.createdAt, now) : ""}</span>
              <span className="label">{fmtHorizon(call.horizonSecs)} horizon</span>
              {!fresh && (
                <span className="ml-auto">
                  <ShareRow call={call} />
                </span>
              )}
            </div>
            {call.note && (
              <blockquote className="mt-8 max-w-[60ch] border-l-2 border-bone-4 pl-5 text-[19px] font-light leading-relaxed tracking-[-0.01em] text-bone-2">
                “{call.note}”
              </blockquote>
            )}
          </header>

          <section>
            <div className="grid grid-cols-2 gap-y-6 border-y border-hair py-6 sm:grid-cols-4">
              <Stat
                k="Status"
                v={word}
                sub={
                  settled
                    ? `settled ${call.exitAt ? timeAgo(call.exitAt, now ?? Date.now()) : ""}`
                    : left != null && left > 0
                      ? `${fmtDuration(left)} left`
                      : "awaiting final candle"
                }
                tone={call.status === "target" ? "text-long" : call.status === "stopped" ? "text-short" : ""}
              />
              <Stat k="Entry · mark" v={fmtPrice(call.entry)} sub={call.entrySlot ? `slot ${fmtInt(call.entrySlot)}` : undefined} />
              <Stat
                k={settled ? "Exit" : "Mark now"}
                v={fmtPrice(settled ? call.exitPrice : call.markPrice)}
                sub={settled ? "final" : "Phoenix mark, live"}
              />
              <Stat k="Return" v={fmtPct(call.returnPct)} sub="unlevered" tone={signClass(call.returnPct)} />
            </div>
            <div className="mt-6">
              <CallChart call={call} bars={bars} now={now} />
              <CallChartTable call={call} bars={bars} />
            </div>
          </section>

          <section id="copy">
            <TakePanel call={call} market={market} onTaken={detail.refresh} />
          </section>

          <section>
            <SectionHead
              idx="T"
              title="Copied by"
              right={
                <span>
                  {fmtInt(call.takes)} traders · {fmtUsd(call.takersVolumeUsd, true)}
                </span>
              }
            />
            {takes.length === 0 ? (
              <p className="py-6 text-[14px] text-bone-3">
                {settled ? "Nobody copied this one." : "No copies yet. The first one shows up here."}
              </p>
            ) : (
              <ul className="divide-y divide-hair">
                {takes.slice(0, 20).map((t) => (
                  <li key={t.sig} className="flex items-center gap-3 py-3">
                    <Glyph seed={t.taker} size={22} />
                    <Link href={`/u/${t.taker}`} className="font-mono text-[12px] text-bone-2 hover:text-bone">
                      {shortAddr(t.taker)}
                    </Link>
                    <span className="ml-auto font-mono text-[12px] text-bone tnum">{fmtUsd(t.notionalUsd)}</span>
                    <span className="w-16 text-right font-mono text-[11px] text-bone-4 tnum">{t.leverage}×</span>
                    <span className="label w-20 text-right">{now ? timeAgo(t.createdAt, now) : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <SectionHead idx="V" title="Don’t trust, verify" right={<span>4 checks</span>} />
            <VerifyPanel call={call} bars={bars} />
          </section>
        </div>
      </div>
    </div>
  );
}
