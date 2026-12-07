"use client";

import { useState } from "react";
import { NumText } from "@/components/call/NumText";
import { useToast } from "@/components/ui/Toast";
import { PaperButton } from "@/design/PaperButton";
import { StampMark } from "@/design/StampMark";
import { buildBuilder, builderStatus, type BuilderStatus } from "@/lib/client/api";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import { useApi } from "@/lib/client/useApi";
import { s } from "./styles";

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
 * Only rendered on the caller's own scorecard, on its header row right of the
 * BUILDER stamp slot (DESIGN §8.2): a ticket whose perforated stub carries the
 * action, and whose stub becomes the landed BUILDER stamp once registered.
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
      <div id="earn" className={s.earn}>
        <div className={s.earnBody}>
          <p className={s.earnTitle}>You earn on every copy.</p>
          <p className={s.earnSmall}>
            {/* "paid by the copier" is bound (no-break spaces): at 1440 the line wrapped and left
                "copier" alone on line 2; now it breaks at the comma. */}
            <NumText text={`Flight builder · ${b.feeBps} bps of copied notional, paid\u00a0by\u00a0the\u00a0copier`} size={12} />
          </p>
        </div>
        <div className={s.earnStub}>
          <StampMark label="Builder" tone="violet" size="sm" seed={wallet} />
        </div>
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
    <div id="earn" className={`${s.earn} scroll-mt-24`}>
      <div className={s.earnBody}>
        <p className="label">
          <span className="label-idx">{"{E}"}</span>&nbsp;&nbsp;Earn from your calls
        </p>
        <p className={s.earnText}>
          Every copy of your calls is a Phoenix order. Register this wallet as a Flight builder and from then on each
          copier pays you a builder fee, on top of Phoenix’s taker fee, into your Phoenix trader account.
        </p>
        <p className={s.earnSmall}>
          One-time setup: a Phoenix trader account if you don’t have one, plus network fees. Your wallet shows the exact
          cost before you approve.
        </p>
      </div>
      <div className={s.earnStub}>
        <PaperButton label={label(stage, step)} icon={busy ? "clock" : "stamp"} scale="app" onClick={register} disabled={busy} />
      </div>
    </div>
  );
}
