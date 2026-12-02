"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import type { ReceiptData } from "@/components/receipt/model";
import { Receipt } from "@/components/receipt/Receipt";
import { useToast } from "@/components/ui/Toast";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { ApiErr, buildCall, confirmCall, fetchMarkets, type BuildCallResponse } from "@/lib/client/api";
import { fmtPct, fmtUtcShort, priceDecimals, rewardRisk } from "@/lib/client/format";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import { primeApi, useApi, useNow } from "@/lib/client/useApi";
import { HORIZONS, type Dir, type HorizonKey } from "@/lib/types";
import { MarketLogo, MarketPicker, POPULAR } from "./MarketPicker";

const TP_STEPS = [2, 5, 10, 20];
const SL_STEPS = [1, 2, 5, 10];
const NOTE_MAX = 140;

function Section({ idx, title, hint, children }: { idx: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-4 border-b border-hair py-7 xl:grid-cols-[180px_1fr] xl:gap-8">
      <div>
        <p className="label">
          <span className="label-idx">{`{${idx}}`}</span>&nbsp;&nbsp;{title}
        </p>
        {hint && <p className="mt-2 max-w-[26ch] text-[12.5px] leading-relaxed text-bone-4">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function num(s: string): number | null {
  const t = s.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const STAGE_LABEL: Record<SendStage, string> = {
  idle: "Stamp it on Solana",
  building: "Building transaction…",
  signing: "Approve in your wallet…",
  sending: "Landing on Solana…",
  confirming: "Locking the entry price…",
  done: "Stamped. Printing receipt…",
  error: "Try again",
};

/** Calls are also written to the caller's on-chain ledger when the Lean program is configured. */
const LEDGER_ON = !!process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID;

async function confirmWithRetry(sig: string) {
  let last: unknown;
  for (let i = 0; i < 5; i++) {
    try {
      return await confirmCall(sig);
    } catch (e) {
      last = e;
      if (e instanceof ApiErr && e.status < 500 && e.status !== 404 && e.status !== 409) throw e;
      await new Promise((r) => setTimeout(r, 1200 + i * 800));
    }
  }
  throw last;
}

export function NewCallForm() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { publicKey } = useWallet();
  const { open: openWallet } = useWalletModal();
  const signAndSend = useSignAndSend();
  const now = useNow(15_000);

  const markets = useApi("markets", fetchMarkets, { refreshMs: 10_000 });
  const [symbol, setSymbol] = useState(() => (params.get("market") ?? "SOL").toUpperCase());
  const [dir, setDir] = useState<Dir>(() => (params.get("dir") === "short" ? "short" : "long"));
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const [horizon, setHorizon] = useState<HorizonKey>("24h");
  const [note, setNote] = useState("");
  const [stage, setStage] = useState<SendStage>("idle");
  const [pending, setPending] = useState<BuildCallResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const market = markets.data?.find((m) => m.symbol.toUpperCase() === symbol);
  const mark = market?.markPrice ?? null;
  const dp = mark ? priceDecimals(mark) : 2;
  const tpN = num(tp);
  const slN = num(sl);
  const up = dir === "long" ? 1 : -1;

  const tpErr =
    tp && tpN == null
      ? "Enter a positive price."
      : tpN != null && mark != null && (tpN - mark) * up <= 0
        ? `Target must be ${dir === "long" ? "above" : "below"} the mark (${mark.toFixed(dp)}).`
        : null;
  const slErr =
    sl && slN == null
      ? "Enter a positive price."
      : slN != null && mark != null && (mark - slN) * up <= 0
        ? `Stop must be ${dir === "long" ? "below" : "above"} the mark (${mark.toFixed(dp)}).`
        : null;
  const noteErr = note.length > NOTE_MAX ? `Keep it under ${NOTE_MAX} characters.` : null;
  const closed = market && !market.open;
  const busy = stage !== "idle" && stage !== "error";
  const canSubmit = !!market && !closed && !tpErr && !slErr && !noteErr && !busy;

  const setFromPct = (which: "tp" | "sl", pct: number) => {
    if (mark == null) return;
    const sign = which === "tp" ? up : -up;
    const v = mark * (1 + (sign * pct) / 100);
    (which === "tp" ? setTp : setSl)(v.toFixed(dp));
  };

  const switchDir = (d: Dir) => {
    if (d === dir) return;
    setDir(d);
    // mirror the exits so they stay on the correct sides of the mark
    setTp(sl);
    setSl(tp);
  };

  const pctOf = (v: number | null) => (v != null && mark ? ((v - mark) / mark) * 100 : null);
  const rr = rewardRisk(mark, tpN, slN);

  const draft: ReceiptData = useMemo(
    () => ({
      id: null,
      sig: null,
      caller: publicKey?.toBase58() ?? null,
      market: symbol,
      dir,
      entry: mark,
      entryIsLive: true,
      tp: tpN,
      sl: slN,
      horizonSecs: HORIZONS[horizon],
      note: note.trim() || null,
      createdAt: null,
      slot: null,
      expiresAt: null,
      status: "draft",
      exitPrice: null,
      exitAt: null,
      returnPct: null,
      markPrice: mark,
      takes: 0,
      takersVolumeUsd: 0,
    }),
    [publicKey, symbol, dir, mark, tpN, slN, horizon, note],
  );

  async function send(built: BuildCallResponse) {
    try {
      const sigs = await signAndSend(built.txs, setStage);
      setStage("confirming");
      const call = await confirmWithRetry(sigs[sigs.length - 1]);
      setStage("done");
      primeApi(`call:${call.id}`, { call, caller: null, takes: [], bars: [] });
      router.push(`/c/${call.id}?fresh=1`);
    } catch (e) {
      setErr(humanError(e));
      setStage("error");
      toast({ tone: "err", title: "Call not stamped", body: humanError(e) });
    }
  }

  async function stamp() {
    if (!publicKey) {
      openWallet();
      return;
    }
    if (!canSubmit) return;
    setErr(null);
    setPending(null);
    setStage("building");
    let built: BuildCallResponse;
    try {
      built = await buildCall({
        caller: publicKey.toBase58(),
        market: symbol,
        dir,
        tp: tpN,
        sl: slN,
        horizon,
        note: note.trim() || null,
      });
    } catch (e) {
      setErr(humanError(e));
      setStage("error");
      toast({ tone: "err", title: "Call not stamped", body: humanError(e) });
      return;
    }
    // First call with the ledger on: say what the rent is before the wallet asks.
    if (built.rentSol > 0) {
      setPending(built);
      setStage("idle");
      return;
    }
    await send(built);
  }

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
      <div className="lg:col-span-7">
        <div className="border-t border-hair">
          <Section idx="01" title="Market" hint="Any of Phoenix's perpetual markets: crypto, stocks, commodities, FX.">
            <MarketPicker
              markets={markets.data}
              value={symbol}
              onChange={(s) => {
                setSymbol(s.toUpperCase());
                setTp("");
                setSl("");
              }}
            />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {POPULAR.map((s) => {
                const m = markets.data?.find((x) => x.symbol.toUpperCase() === s);
                if (markets.data && !m) return null;
                return (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    aria-pressed={symbol === s}
                    onClick={() => {
                      if (symbol !== s) {
                        setSymbol(s);
                        setTp("");
                        setSl("");
                      }
                    }}
                  >
                    {m && <MarketLogo m={m} size={13} />}
                    {s}
                  </button>
                );
              })}
            </div>
            {closed && (
              <p className="mt-3 text-[13px] text-short">
                This market is closed right now (outside trading hours). Pick another, or come back when it opens.
              </p>
            )}
          </Section>

          <Section idx="02" title="Side">
            <div className="grid grid-cols-2 gap-2">
              {(["long", "short"] as const).map((d) => {
                const on = dir === d;
                const col = d === "long" ? "long" : "short";
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => switchDir(d)}
                    aria-pressed={on}
                    className={`group relative flex h-[76px] items-center justify-between border px-5 text-left transition-all ${
                      on
                        ? col === "long"
                          ? "border-long bg-long/[0.07]"
                          : "border-short bg-short/[0.07]"
                        : "border-hair-2 hover:border-bone-4 hover:bg-ink-2"
                    }`}
                  >
                    <span>
                      <span
                        className={`block text-[26px] font-light leading-none tracking-[-0.03em] ${
                          on ? (col === "long" ? "text-long" : "text-short") : "text-bone-2"
                        }`}
                      >
                        {d === "long" ? "Long" : "Short"}
                      </span>
                      <span className="label mt-1.5 block">{d === "long" ? "Price goes up" : "Price goes down"}</span>
                    </span>
                    <span
                      className={`text-[22px] ${on ? (col === "long" ? "text-long" : "text-short") : "text-bone-4"}`}
                      aria-hidden="true"
                    >
                      {d === "long" ? "▲" : "▼"}
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section
            idx="03"
            title="Exits"
            hint="Scored on Phoenix 1-minute mark candles. First touch wins; if both hit in one minute, the stop counts."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              {(
                [
                  ["tp", "Target", tp, setTp, tpErr, TP_STEPS, "text-long"],
                  ["sl", "Stop", sl, setSl, slErr, SL_STEPS, "text-short"],
                ] as const
              ).map(([key, label, val, set, error, steps, tone]) => {
                const p = pctOf(num(val));
                return (
                  <div key={key}>
                    <div className="mb-2 flex items-baseline justify-between">
                      <label htmlFor={`f-${key}`} className="label">
                        {label}
                      </label>
                      <span className={`font-mono text-[11px] tnum ${p == null ? "text-bone-4" : tone}`}>
                        {p == null ? "optional" : fmtPct(p)}
                      </span>
                    </div>
                    <input
                      id={`f-${key}`}
                      inputMode="decimal"
                      autoComplete="off"
                      className="field"
                      placeholder={mark ? (mark * (1 + ((key === "tp" ? up : -up) * steps[1]) / 100)).toFixed(dp) : "0.00"}
                      value={val}
                      aria-invalid={!!error}
                      onChange={(e) => set(e.target.value.replace(/[^0-9.,]/g, ""))}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {steps.map((s) => (
                        <button key={s} type="button" className="chip h-6 px-2 text-[9.5px]" onClick={() => setFromPct(key, s)}>
                          {key === "tp" ? (up > 0 ? "+" : "−") : up > 0 ? "−" : "+"}
                          {s}%
                        </button>
                      ))}
                      {val && (
                        <button type="button" className="chip h-6 px-2 text-[9.5px]" onClick={() => set("")}>
                          Clear
                        </button>
                      )}
                    </div>
                    {error && <p className="mt-2 text-[12.5px] text-short">{error}</p>}
                  </div>
                );
              })}
            </div>
            <div className="mt-5 flex items-center gap-4 border-t border-hair pt-4">
              <span className="label">Reward : risk</span>
              <span className="font-mono text-[14px] text-bone tnum">{rr != null ? `${rr.toFixed(2)} R` : "—"}</span>
              {rr != null && (
                <span className="relative h-[5px] flex-1 bg-ink-4">
                  <span
                    className="absolute inset-y-0 left-0 bg-bone-2"
                    style={{ width: `${Math.min(100, (rr / 4) * 100)}%` }}
                  />
                </span>
              )}
            </div>
          </Section>

          <Section idx="04" title="Horizon" hint="If neither exit is touched, the call closes at the mark when time runs out.">
            <div className="grid grid-cols-4 gap-2">
              {(Object.keys(HORIZONS) as HorizonKey[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`btn h-12 ${horizon === h ? "!border-bone !bg-bone !text-ink" : ""}`}
                  aria-pressed={horizon === h}
                  onClick={() => setHorizon(h)}
                >
                  {h.toUpperCase()}
                </button>
              ))}
            </div>
            <p className="mt-3 font-mono text-[11px] text-bone-3">
              Expires ≈ {now ? fmtUtcShort(new Date(now + HORIZONS[horizon] * 1000).toISOString()) : "—"}
            </p>
          </Section>

          <Section idx="05" title="Note" hint="Optional. Your thesis, printed on the receipt.">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={NOTE_MAX + 20}
              placeholder="Why this trade, in one breath."
              className="field h-auto resize-none py-3 font-sans text-[15px] leading-relaxed [font-variant-numeric:normal]"
              aria-invalid={!!noteErr}
            />
            <div className="mt-2 flex justify-between font-mono text-[11px]">
              <span className="text-short">{noteErr}</span>
              <span className={note.length > NOTE_MAX ? "text-short" : "text-bone-4"}>
                {note.length}/{NOTE_MAX}
              </span>
            </div>
          </Section>
        </div>

        <div className="sticky bottom-0 z-20 -mx-4 mt-8 border-t border-hair bg-ink/90 px-4 py-4 backdrop-blur-xl sm:mx-0 sm:border sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              {market && <MarketLogo m={market} size={26} />}
              <div className="leading-tight">
                <p className="font-mono text-[13px] text-bone">
                  <span className={dir === "long" ? "text-long" : "text-short"}>{dir === "long" ? "LONG" : "SHORT"}</span>{" "}
                  {symbol}-PERP · {horizon.toUpperCase()}
                </p>
                <p className="mt-1 text-[12px] text-bone-4">
                  {LEDGER_ON
                    ? "One signature · fee under $0.01 · first call opens your on-chain ledger"
                    : "One signature · network fee under $0.01 · no funds move"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={stamp}
              disabled={!!publicKey && !canSubmit}
              className="btn btn-lg btn-hi min-w-[270px]"
            >
              {publicKey ? STAGE_LABEL[stage] : "Connect wallet to stamp"}
              {!busy && <span aria-hidden>→</span>}
              {busy && <span className="animate-blink">▍</span>}
            </button>
          </div>
          <AnimatePresence>
            {pending && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-4 grid gap-4 border-t border-hair pt-4 sm:grid-cols-[1fr_auto] sm:items-center">
                  <p className="text-[13px] leading-relaxed text-bone-2">
                    Your first call also opens your on-chain ledger, the account every call you make is appended to.
                    It holds <span className="font-mono text-bone">{pending.rentSol.toFixed(4)} SOL</span> of rent,
                    locked for good: the program has no instruction to close it, which is what keeps your record from
                    being wiped. Network fee ≈ <span className="font-mono text-bone">{pending.feeSol.toFixed(6)} SOL</span>.
                  </p>
                  <div className="flex gap-2">
                    <button type="button" className="btn" onClick={() => setPending(null)}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-hi whitespace-nowrap"
                      onClick={() => {
                        const b = pending;
                        setPending(null);
                        void send(b);
                      }}
                    >
                      Open ledger &amp; stamp →
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
            {err && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-3 text-[13px] text-short"
                role="alert"
              >
                {err}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>

      <aside className="lg:col-span-5">
        <div className="lg:sticky lg:top-[84px]">
          <div className="mb-4 flex items-center justify-between">
            <span className="label">
              <span className="label-idx">{"{ }"}</span>&nbsp;&nbsp;Live preview
            </span>
            <span className="label">Entry locks on confirm</span>
          </div>
          <div className="flex justify-center rounded-none border border-hair bg-ink-2/60 px-4 py-10 [background-image:radial-gradient(var(--color-hair)_1px,transparent_1px)] [background-size:18px_18px]">
            <div className="paper-shadow">
              <Receipt data={draft} />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
