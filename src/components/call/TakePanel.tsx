"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/Toast";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { buildTake, confirmTake, quoteTake } from "@/lib/client/api";
import { fmtPct, fmtPrice, fmtUsd, marketLabel, shortAddr } from "@/lib/client/format";
import { phoenixMarket, solscanTx } from "@/lib/client/links";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import type { BuildTakeRequest, BuildTakeResponse, CallView, MarketView, TakeQuote } from "@/lib/types";

const PRESETS = [10, 25, 50, 100];

type Step = BuildTakeResponse["step"];

/** Which wallet prompt this is, out of how many the copy is expected to take. */
interface Prompt {
  n: number;
  total: number;
}

function stageLabel(stage: SendStage, step: Step | null, p: Prompt): string {
  const of = p.total > 1 ? ` · ${p.n} of ${p.total}` : "";
  if (stage === "signing") {
    if (step === "onboard") return `Approve account setup${of}…`;
    if (step === "deposit") return `Approve USDC deposit${of}…`;
    if (step === "trade") return `Approve the order${of}…`;
  }
  if (stage === "sending") {
    if (step === "onboard") return "Creating your Phoenix account…";
    if (step === "deposit") return "Depositing margin on Phoenix…";
  }
  switch (stage) {
    case "building":
      return "Preparing order…";
    case "signing":
      return "Approve in your wallet…";
    case "sending":
      return "Placing order on Phoenix…";
    case "confirming":
      return "Recording your copy…";
    case "done":
      return "Copied ✓";
    case "error":
      return "Try again";
    default:
      return "Copy on Phoenix";
  }
}

function localQuote(call: CallView, mark: number | null, margin: number, lev: number, maxLev: number): TakeQuote {
  const px = mark ?? call.markPrice ?? call.entry ?? 0;
  const notional = margin * lev;
  // rough isolated-margin liquidation estimate; the server quote replaces it
  const mmr = 1 / (2 * Math.max(maxLev, 2));
  const liq = lev <= 1 && call.dir === "long" ? null : call.dir === "long" ? px * (1 - 1 / lev + mmr) : px * (1 + 1 / lev - mmr);
  return {
    market: call.market,
    dir: call.dir,
    marginUsd: margin,
    leverage: lev,
    notionalUsd: notional,
    estEntry: px,
    estLiquidation: liq != null && liq > 0 ? liq : null,
    tp: call.tp,
    sl: call.sl,
    feesUsd: notional * 0.0005,
    builder: null,
    needsOnboarding: false,
    needsDeposit: false,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * After a setup step lands, Phoenix's API can trail the chain by a few seconds and still ask for
 * the step that just finished. Rebuild until it moves past every step already done in this run,
 * and never prompt one twice: a repeated deposit would move the taker's USDC again.
 */
async function rebuildPast(args: BuildTakeRequest, done: Set<Step>): Promise<BuildTakeResponse> {
  for (let i = 0; i < 6; i++) {
    await sleep(1500);
    const b = await buildTake(args);
    if (!done.has(b.step)) return b;
  }
  throw new Error(
    done.has("deposit")
      ? "Your deposit landed, but Phoenix hasn’t credited it yet. Give it a few seconds, then try again."
      : "Your Phoenix account was created, but Phoenix hasn’t picked it up yet. Give it a few seconds, then try again.",
  );
}

function Line({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <span className="text-[13px] text-bone-3">{k}</span>
      <span className="text-right font-mono text-[12.5px] text-bone tnum">
        {v}
        {sub && <span className="ml-2 text-bone-4">{sub}</span>}
      </span>
    </div>
  );
}

export function TakePanel({
  call,
  market,
  onTaken,
}: {
  call: CallView;
  market: MarketView | undefined;
  onTaken?: () => void;
}) {
  const { publicKey } = useWallet();
  const { open: openWallet } = useWalletModal();
  const toast = useToast();
  const signAndSend = useSignAndSend();
  const maxLev = Math.max(1, Math.min(market?.maxLeverage ?? 10, 25));
  const [margin, setMargin] = useState("25");
  const [lev, setLev] = useState(Math.min(3, maxLev));
  const [quote, setQuote] = useState<TakeQuote | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [stage, setStage] = useState<SendStage>("idle");
  const [step, setStep] = useState<Step | null>(null);
  const [prompt, setPrompt] = useState<Prompt>({ n: 1, total: 1 });
  const [done, setDone] = useState<string | null>(null);
  const reqId = useRef(0);

  const marginN = Number(margin) || 0;
  const valid = marginN >= 1 && marginN <= 100_000;
  const closed = market ? !market.open : false;
  const settled = call.status !== "open";
  const busy = stage !== "idle" && stage !== "error" && stage !== "done";
  const est = useMemo(
    () => localQuote(call, market?.markPrice ?? null, marginN, lev, market?.maxLeverage ?? 10),
    [call, market, marginN, lev],
  );
  const q = quote && quote.marginUsd === marginN && quote.leverage === lev ? quote : null;
  const shown = q ?? est;

  // Live server quote from /api/takes/quote. Works before a wallet connects; with one it also
  // says whether the taker needs a Phoenix account or a USDC deposit first.
  const taker = publicKey?.toBase58() ?? null;
  useEffect(() => {
    if (!valid || settled || closed) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const r = await quoteTake({ callId: call.id, taker, marginUsd: marginN, leverage: lev });
        if (id === reqId.current) {
          setQuote(r);
          setQuoteErr(null);
        }
      } catch (e) {
        if (id === reqId.current) setQuoteErr(humanError(e));
      }
    }, 350);
    return () => clearTimeout(t);
  }, [taker, call.id, marginN, lev, valid, settled, closed]);

  async function copy() {
    if (!publicKey) {
      openWallet();
      return;
    }
    const args: BuildTakeRequest = { callId: call.id, taker: publicKey.toBase58(), marginUsd: marginN, leverage: lev };
    setStage("building");
    setStep(null);
    try {
      // The server says what comes next: "onboard" (new Phoenix account, plus the USDC deposit
      // when one is needed), "deposit" (existing account short of collateral), then "trade".
      // Each setup step is one wallet prompt; the loop ends at the order itself.
      const landed = new Set<Step>();
      let n = 1;
      let built = await buildTake(args);
      while (built.step !== "trade") {
        if (landed.has(built.step)) {
          built = await rebuildPast(args, landed);
          continue;
        }
        setQuote(built.quote);
        setStep(built.step);
        setPrompt({ n, total: n + 1 });
        await signAndSend(built.txs, setStage);
        landed.add(built.step);
        if (built.step === "onboard" && built.quote.needsDeposit) landed.add("deposit");
        n++;
        setStage("building");
        built = await buildTake(args);
      }
      setQuote(built.quote);
      setStep("trade");
      setPrompt({ n, total: n });
      const sigs = await signAndSend(built.txs, setStage);
      setStage("confirming");
      const sig = sigs[sigs.length - 1];
      await confirmTake(sig, call.id, { marginUsd: marginN, leverage: lev }).catch(() => null);
      setStage("done");
      setStep(null);
      setDone(sig);
      onTaken?.();
      toast({
        tone: "ok",
        title: `You copied ${shortAddr(call.caller)}’s ${call.dir} ${marketLabel(call.market)}`,
        body: `${fmtUsd(built.quote.notionalUsd)} position on Phoenix with target and stop attached.`,
        href: solscanTx(sig),
        hrefLabel: "View transaction",
      });
    } catch (e) {
      setStage("error");
      toast({ tone: "err", title: "Copy didn’t go through", body: humanError(e) });
    }
  }

  if (settled) {
    return (
      <div className="border border-hair p-5">
        <p className="label">
          <span className="label-idx">{"{ }"}</span>&nbsp;&nbsp;Copy this call
        </p>
        <p className="mt-3 text-[15px] text-bone-3">
          This call is settled, so it can&apos;t be copied any more. Follow{" "}
          <a href={`/u/${call.caller}`} className="text-bone underline-offset-4 hover:underline">
            {shortAddr(call.caller)}
          </a>{" "}
          for the next one.
        </p>
      </div>
    );
  }

  const liqPct = shown.estLiquidation != null && shown.estEntry ? ((shown.estLiquidation - shown.estEntry) / shown.estEntry) * 100 : null;

  return (
    <div className="xframe border border-hair-2 bg-ink-2/60">
      <span className="xm xm-tl" />
      <span className="xm xm-tr" />
      <span className="xm xm-bl" />
      <span className="xm xm-br" />
      <div className="flex items-center justify-between border-b border-hair px-5 py-3.5">
        <p className="label">
          <span className="label-idx">{"{ }"}</span>&nbsp;&nbsp;Copy this call
        </p>
        <a href={phoenixMarket(call.market)} target="_blank" rel="noreferrer" className="label hover:text-bone">
          On Phoenix ↗
        </a>
      </div>

      <div className="space-y-6 p-5">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="take-margin" className="label">
              Margin · USDC
            </label>
            <span className="font-mono text-[11px] text-bone-4">isolated</span>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-[14px] text-bone-4">$</span>
              <input
                id="take-margin"
                inputMode="decimal"
                className="field pl-7"
                value={margin}
                aria-invalid={!valid}
                onChange={(e) => setMargin(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </div>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={`btn hidden h-12 px-3 sm:inline-flex ${marginN === p ? "!border-bone !bg-bone !text-ink" : ""}`}
                onClick={() => setMargin(String(p))}
              >
                ${p}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-baseline justify-between">
            <label htmlFor="take-lev" className="label">
              Leverage
            </label>
            <span className="font-mono text-[20px] font-light leading-none text-bone tnum">{lev}×</span>
          </div>
          <input
            id="take-lev"
            type="range"
            min={1}
            max={maxLev}
            step={1}
            value={lev}
            onChange={(e) => setLev(Number(e.target.value))}
            className="w-full accent-[var(--color-hi)]"
            style={{ accentColor: "var(--color-hi)" }}
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-bone-4">
            <span>1×</span>
            <span>{maxLev}× max</span>
          </div>
        </div>

        <div className="divide-y divide-hair border-y border-hair">
          <Line
            k="Position"
            v={
              <>
                <span className={call.dir === "long" ? "text-long" : "text-short"}>{call.dir === "long" ? "LONG ▲" : "SHORT ▼"}</span>{" "}
                {fmtUsd(shown.notionalUsd)}
              </>
            }
            sub={
              q?.quantity != null
                ? `${q.quantity.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${call.market}`
                : shown.estEntry
                  ? `≈ ${(shown.notionalUsd / shown.estEntry).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${call.market}`
                  : undefined
            }
          />
          <Line k="Est. entry" v={fmtPrice(shown.estEntry)} sub={q ? "quoted" : "≈ mark"} />
          <Line
            k="Liquidation"
            v={shown.estLiquidation != null ? `≈ ${fmtPrice(shown.estLiquidation)}` : "—"}
            sub={liqPct != null ? fmtPct(liqPct, 1) : undefined}
          />
          <Line k="Target / stop" v={`${fmtPrice(call.tp)} / ${fmtPrice(call.sl)}`} sub="attached" />
          {q && q.phoenixFeeUsd != null && q.builderFeeUsd != null ? (
            <>
              <Line k="Phoenix fee" v={fmtUsd(q.phoenixFeeUsd)} sub="taker" />
              <Line
                k="Builder fee"
                v={fmtUsd(q.builderFeeUsd)}
                sub={`${q.builderFeeBps ?? 0} bps${q.builderIsCaller ? " · to the caller" : ""}`}
              />
            </>
          ) : (
            <Line k="Fees" v={fmtUsd(shown.feesUsd)} sub={q ? "taker" : "≈ estimate"} />
          )}
        </div>

        {q?.needsOnboarding ? (
          <p className="border-l-2 border-hi pl-3 text-[12.5px] leading-relaxed text-bone-2">
            First time on Phoenix: one approval creates your trader account
            {q.setupSol ? ` (≈ ${q.setupSol.toFixed(4)} SOL one-time)` : ""}
            {q.needsDeposit ? ` and moves ${fmtUsd(q.depositUsd ?? marginN)} USDC into it as margin` : ""}, then you
            approve the order.
          </p>
        ) : q?.needsDeposit ? (
          <p className="border-l-2 border-hi pl-3 text-[12.5px] leading-relaxed text-bone-2">
            Your Phoenix account is short on collateral: one approval moves {fmtUsd(q.depositUsd ?? marginN)} USDC into it
            from your wallet, then you approve the order.
          </p>
        ) : null}
        {quoteErr && <p className="text-[12.5px] text-short">{quoteErr}</p>}
        {closed && <p className="text-[12.5px] text-short">This market is closed right now, so orders can&apos;t be placed.</p>}

        {done ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <a className="btn btn-lg flex-1" href={solscanTx(done)} target="_blank" rel="noreferrer">
              View transaction ↗
            </a>
            <a className="btn btn-lg btn-hi flex-1" href={phoenixMarket(call.market)} target="_blank" rel="noreferrer">
              Manage on Phoenix ↗
            </a>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-lg btn-hi w-full"
            onClick={copy}
            disabled={!!publicKey && (!valid || busy || closed)}
          >
            {publicKey ? stageLabel(stage, step, prompt) : "Connect wallet to copy"}
            {!busy && <span aria-hidden>→</span>}
            {busy && <span className="animate-blink">▍</span>}
          </button>
        )}

        <p className="text-[11.5px] leading-relaxed text-bone-4">
          Leverage multiplies losses as well as gains. Orders go straight from your wallet to Phoenix; Receipts never
          holds funds. Phoenix isn&apos;t available to persons in the US or other restricted regions.
        </p>
      </div>
    </div>
  );
}
