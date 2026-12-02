"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { buildBuilder, builderStatus, type BuilderStatus } from "@/lib/client/api";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import { useApi } from "@/lib/client/useApi";

type Step = "onboard" | "register";

function label(stage: SendStage, step: Step | null) {
  if (stage === "building") return "Preparing…";
  if (stage === "signing") return step === "onboard" ? "Approve account setup · 1 of 2…" : "Approve registration…";
  if (stage === "sending") return step === "onboard" ? "Creating your Phoenix account…" : "Registering on Phoenix…";
  if (stage === "error") return "Try again";
  return "Register as a builder";
}

/**
 * "Earn from your calls": registers the caller's wallet as a Phoenix Flight builder, so
 * copy-trades of their calls route through it and the builder fee is paid to them.
 * Only rendered on the caller's own scorecard.
 */
export function EarnCard({ wallet, onChange }: { wallet: string; onChange?: () => void }) {
  const status = useApi<BuilderStatus>(`builder:${wallet}`, () => builderStatus(wallet), { maxAgeMs: 10_000 });
  const signAndSend = useSignAndSend();
  const toast = useToast();
  const [stage, setStage] = useState<SendStage>("idle");
  const [step, setStep] = useState<Step | null>(null);
  const busy = stage !== "idle" && stage !== "error" && stage !== "done";

  const b = status.data?.builder;
  if (status.data?.registered && b?.active) {
    return (
      <div id="earn" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-l-2 border-long pl-4">
        <p className="text-[15px] text-bone">You earn on every copy.</p>
        <p className="font-mono text-[12px] text-bone-3">
          Flight builder · {b.feeBps} bps of copied notional, paid by Phoenix
        </p>
      </div>
    );
  }
  if (!status.data) return null;

  async function register() {
    setStage("building");
    setStep(null);
    try {
      let built = await buildBuilder(wallet);
      if (built.step === "onboard") {
        setStep("onboard");
        await signAndSend(built.txs, setStage);
        setStage("building");
        built = await buildBuilder(wallet);
      }
      setStep("register");
      await signAndSend(built.txs, setStage);
      setStage("done");
      toast({
        tone: "ok",
        title: "You’re a Flight builder",
        body: `Copies of your calls now pay you ${built.feeBps} bps of their notional.`,
      });
      status.refresh();
      onChange?.();
    } catch (e) {
      setStage("error");
      toast({ tone: "err", title: "Registration didn’t go through", body: humanError(e) });
    }
  }

  return (
    <div id="earn" className="xframe scroll-mt-24 border border-hair-2 bg-ink-2/60 p-5">
      <span className="xm xm-tl" />
      <span className="xm xm-tr" />
      <span className="xm xm-bl" />
      <span className="xm xm-br" />
      <p className="label">
        <span className="label-idx">{"{E}"}</span>&nbsp;&nbsp;Earn from your calls
      </p>
      <div className="mt-4 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-end">
        <p className="max-w-[52ch] text-[14.5px] leading-relaxed text-bone-2">
          Every copy of your calls is a Phoenix order with a builder fee on it. Register this wallet as a Flight builder
          and that fee is paid to you, by Phoenix, on every copy from then on.
          <span className="mt-2 block text-[12.5px] text-bone-4">
            One-time setup: a Phoenix trader account if you don’t have one, plus network fees. Your wallet shows the
            exact cost before you approve.
          </span>
        </p>
        <button type="button" className="btn btn-hi whitespace-nowrap" onClick={register} disabled={busy}>
          {label(stage, step)}
          {busy ? <span className="animate-blink">▍</span> : <span aria-hidden>→</span>}
        </button>
      </div>
    </div>
  );
}
