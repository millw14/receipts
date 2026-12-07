"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useDemoOn } from "@/components/chrome/DemoPill";
import { useToast } from "@/components/ui/Toast";
import { useNavClick } from "@/components/ui/useNavClick";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { PaperButton } from "@/design/PaperButton";
import { PaperLink } from "@/design/PaperLink";
import { StampMark } from "@/design/StampMark";
import { buildTake, confirmTake, quoteTake } from "@/lib/client/api";
import { fmtUsd, marketLabel, shortAddr } from "@/lib/client/format";
import { phoenixMarket, solscanTx } from "@/lib/client/links";
import { parseDecimal, typedDecimal } from "@/lib/client/decimal";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import type { BuildTakeRequest, BuildTakeResponse, CallView, MarketView, TakeQuote } from "@/lib/types";
import { NumText, Price, Usd } from "./NumText";
import { s } from "./styles";

const PRESETS = [10, 25, 50, 100];

/** Below this inner width (px) the copy button takes `stageLabel`'s short forms. */
const NARROW_TICKET = 380;

/** The disabled CTA of a seeded row's ticket outside demo mode (app8): one line at 360. */
export const EXAMPLE_CTA = "Example only";

type Step = BuildTakeResponse["step"];

/** Which wallet prompt this is, out of how many the copy is expected to take. */
interface Prompt {
  n: number;
  total: number;
}

/**
 * The copy button's label for each step. `short` is the narrow ticket's (under 380 px inside its
 * gutters: every phone): the button's label never wraps, and the long forms measure 316 to 372 px,
 * which would widen a 282 to 336 px ticket past its card. The short forms (22 characters at most)
 * fit 282 px.
 */
export function stageLabel(stage: SendStage, step: Step | null, p: Prompt, short = false): string {
  const of = p.total > 1 ? ` · ${p.n} of ${p.total}` : "";
  const ofs = p.total > 1 ? ` · ${p.n}/${p.total}` : "";
  if (stage === "signing") {
    if (step === "onboard") return short ? `Approve setup${ofs}…` : `Approve account setup${of}…`;
    if (step === "deposit") return short ? `Approve deposit${ofs}…` : `Approve USDC deposit${of}…`;
    if (step === "trade") return short ? `Approve order${ofs}…` : `Approve the order${of}…`;
  }
  if (stage === "sending") {
    if (step === "onboard") return short ? "Creating account…" : "Creating your Phoenix account…";
    if (step === "deposit") return short ? "Depositing margin…" : "Depositing margin on Phoenix…";
  }
  switch (stage) {
    case "building":
      return "Preparing order…";
    case "signing":
      return short ? "Approve in wallet…" : "Approve in your wallet…";
    case "sending":
      return short ? "Placing order…" : "Placing order on Phoenix…";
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
  // Phoenix's mark or nothing: the call's stored entry is not a mark and never prints as "≈ mark"
  // (HON-06). With no mark the ticket prints dashes and the liquidation is unknown.
  const px = mark ?? call.markPrice ?? null;
  const notional = margin * lev;
  // rough isolated-margin liquidation estimate; the server quote replaces it
  const mmr = 1 / (2 * Math.max(maxLev, 2));
  const liq =
    px == null || (lev <= 1 && call.dir === "long") ? null : call.dir === "long" ? px * (1 - 1 / lev + mmr) : px * (1 + 1 / lev - mmr);
  return {
    market: call.market,
    dir: call.dir,
    marginUsd: margin,
    leverage: lev,
    notionalUsd: notional,
    estEntry: px ?? 0,
    estLiquidation: liq != null && liq > 0 ? liq : null,
    tp: call.tp,
    sl: call.sl,
    feesUsd: notional * 0.0005,
    builder: null,
    needsOnboarding: false,
    needsDeposit: false,
  };
}

/**
 * What the Est. entry line stands on (r19): a quote's price, else Phoenix's mark ("≈ mark"); with
 * neither, `reading` while the receipt's own mark is still being read (its first paint, before the
 * checked read lands), else `none`. Only `none` says "no Phoenix mark": that is a claim about
 * Phoenix, never printed while the mark is merely on its way.
 */
export type EntryBasis = "quoted" | "mark" | "reading" | "none";
export function entryBasis(quoted: boolean, mark: number | null | undefined, reading: boolean): EntryBasis {
  if (quoted) return "quoted";
  if (mark != null && Number.isFinite(mark)) return "mark";
  return reading ? "reading" : "none";
}
/** The line under the Est. entry figure, by its basis. */
export const ENTRY_SUB: Record<EntryBasis, string> = {
  quoted: "quoted",
  mark: "≈ mark",
  reading: "reading Phoenix mark…",
  none: "no Phoenix mark",
};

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

/**
 * One line of the dashed summary: key, dotted leader, value.
 *
 * `wrap` lets a two-part value break between its parts (each `Part` stays whole) instead of
 * running past the ticket: `pair` is TARGET / STOP, which breaks at " / " whenever it does not
 * fit and always below 400 px, the stop under the target with its slash leading so the digits
 * stay flush right (ERRATA 2026-12-05 09:15); `soft` breaks only when the value does not fit.
 */
function Line({
  k,
  v,
  sub,
  mark,
  wrap,
}: {
  k: string;
  v: ReactNode;
  sub?: ReactNode;
  mark?: "builder";
  wrap?: "pair" | "soft";
}) {
  return (
    <div className={s.sumRow}>
      <dt className={s.sumKey} data-key={mark}>
        {k}
      </dt>
      <span className="r-lead" aria-hidden="true" />
      <dd className={s.sumVal}>
        <span className={s.sumMain} data-wrap={wrap}>
          {v}
        </span>
        {sub && <span className={s.sumSub}>{sub}</span>}
      </dd>
    </div>
  );
}

/**
 * The leverage ruler's labelled ticks, derived from the market's max leverage:
 * five or six labels whatever the range (BTC's 40× labels every 10, the FX
 * markets' 100× every 25).
 */
function majorTicks(maxLev: number): number[] {
  if (maxLev <= 1) return [1];
  const step = maxLev <= 6 ? 1 : maxLev <= 12 ? 2 : maxLev <= 30 ? 5 : maxLev <= 60 ? 10 : 25;
  const out = [1];
  for (let v = step; v < maxLev; v += step) {
    if (v > 1 && maxLev - v >= step * 0.5) out.push(v);
  }
  out.push(maxLev);
  return out;
}

export function TakePanel({
  call,
  market,
  onTaken,
  markReading = false,
  pastHorizon = false,
}: {
  call: CallView;
  market: MarketView | undefined;
  onTaken?: () => void;
  /**
   * The receipt's live mark is still being read (CallScreen's first paint of an open call, r19):
   * the ticket prints its entry as reading, never "no Phoenix mark", and asks for no quote until
   * the checked read says the call is still open and what Phoenix's mark is.
   */
  markReading?: boolean;
  /**
   * The call's horizon has passed on the screen's clock but it is not re-scored yet (r19 polish):
   * the server refuses a take past expiry, so the ticket asks for no quote and, with no copy under
   * way, closes as a settled one does while the final candle is awaited.
   */
  pastHorizon?: boolean;
}) {
  const { publicKey } = useWallet();
  const { open: openWallet } = useWalletModal();
  const toast = useToast();
  const signAndSend = useSignAndSend();
  const toCaller = useNavClick(`/u/${call.caller}`);
  // A seeded demo row is a walk-through in EVERY mode (app10, HON-01): the ticket prices a copy and
  // stops where a wallet would be asked (ERRATA 2026-12-04 14:55 "Demo shows the Take flow"), with
  // no wallet prompt and no order. Demo mode used to switch this off and hand a judge a live
  // mainnet order on a fabricated call; the server now refuses to build or record one as well
  // (lib/server/take.ts `assertPlaceable`).
  const inDemoMode = useDemoOn();
  const example = call.demo === true;
  // The ruler runs to the market's own max (DESIGN §8: "range up to market.maxLeverage"): a
  // hidden 25× cap printed "25× MAX" on BTC, whose Phoenix max is 40×. The server still checks
  // the size tier (a large copy can allow less), and its reason shows as the quote's notice.
  // With no market read, the ruler still needs a range; its "× max" prints a dash, not a guess (HON-06).
  const levKnown = market?.maxLeverage != null;
  const maxLev = Math.max(1, Math.floor(market?.maxLeverage ?? 10));
  const [margin, setMargin] = useState("25");
  const [lev, setLev] = useState(Math.min(3, maxLev));
  // the leverage ruler's input and the press on its hit area (WK18-10; see levAt below)
  const levInput = useRef<HTMLInputElement>(null);
  const press = useRef<{ id: number; x: number; y: number; touch: boolean; drag: boolean } | null>(null);
  const [quote, setQuote] = useState<TakeQuote | null>(null);
  // A failed quote's reason, kept with the inputs it was asked for: a new margin, leverage or
  // wallet asks afresh, so the old failure no longer speaks for the ticket (the stub reads
  // "Quoting…" again, not the failed quote's fallback line).
  const [quoteErr, setQuoteErr] = useState<{ key: string; msg: string } | null>(null);
  const [stage, setStage] = useState<SendStage>("idle");
  const [step, setStep] = useState<Step | null>(null);
  const [prompt, setPrompt] = useState<Prompt>({ n: 1, total: 1 });
  const [done, setDone] = useState<string | null>(null);
  const reqId = useRef(0);
  // The ticket's own inner width decides the button's label form (`stageLabel`'s `short`).
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < NARROW_TICKET));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The field keeps what was typed; this is its reading (decimal.ts: "10,5" is 10.5, "1,000" is 1000).
  const marginN = parseDecimal(margin) ?? 0;
  const valid = marginN >= 1 && marginN <= 100_000;
  // The reason an invalid margin gives, one line under the field (ERRATA 2026-12-04 14:55).
  const marginMsg = valid
    ? null
    : marginN > 100_000
      ? "Margin tops out at $100,000 a copy."
      : margin.trim() === ""
        ? "Enter a margin of $1 or more."
        : "Margin starts at $1.";
  const closed = market ? !market.open : false;
  const settled = call.status !== "open";
  const busy = stage !== "idle" && stage !== "error" && stage !== "done";
  const est = useMemo(
    () => localQuote(call, market?.markPrice ?? null, marginN, lev, market?.maxLeverage ?? 10),
    [call, market, marginN, lev],
  );
  const q = quote && quote.marginUsd === marginN && quote.leverage === lev ? quote : null;
  const shown = q ?? est;
  // No quote and no Phoenix mark: the estimate has no price to stand on, so it prints dashes, over
  // "reading Phoenix mark…" while the receipt's mark is on its way, else "no Phoenix mark" (r19).
  const basis = entryBasis(!!q, market?.markPrice ?? call.markPrice, markReading);
  const markless = basis === "none";
  const priceless = basis === "none" || basis === "reading";

  // Live server quote from /api/takes/quote. Works before a wallet connects; with one it also
  // says whether the taker needs a Phoenix account or a USDC deposit first.
  const taker = publicKey?.toBase58() ?? null;
  const quoteKey = `${call.id}|${taker ?? ""}|${marginN}|${lev}`;
  const quoteErrMsg = quoteErr?.key === quoteKey ? quoteErr.msg : null;
  useEffect(() => {
    // no quote while the mark is read: the checked read may find the call settled (a horizon that
    // passed before it was re-scored), and the server would refuse the quote (r19); nor once the
    // horizon has passed, which the server refuses too ("This call has expired")
    if (!valid || settled || closed || markReading || pastHorizon) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      // the request starts: an earlier failure no longer describes it
      setQuoteErr(null);
      try {
        const r = await quoteTake({ callId: call.id, taker, marginUsd: marginN, leverage: lev });
        if (id === reqId.current) setQuote(r);
      } catch (e) {
        if (id === reqId.current) setQuoteErr({ key: quoteKey, msg: humanError(e) });
      }
    }, 350);
    return () => clearTimeout(t);
  }, [taker, call.id, marginN, lev, valid, settled, closed, markReading, pastHorizon, quoteKey]);

  async function copy() {
    // An example ticket never submits (its button is disabled; this is the belt to that brace).
    if (example) return;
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

  // base58 is case-sensitive: the ticket stub keeps the id's own case (ART-03)
  const ticketNo = call.id.slice(0, 4);

  // past the horizon and nothing under way: closed for copying, though the call is not stamped yet
  const awaiting = !settled && pastHorizon && stage === "idle";
  if (settled || awaiting) {
    return (
      <div className={s.ticketWrap}>
        <div className={s.ticket} data-closed="1">
          <div className={s.ticketHead}>
            <span className={s.ticketTitle}>Copy order · ticket <span className="normal-case">{ticketNo}</span></span>
            <span className="label">Closed</span>
          </div>
          <div className="perf" />
          <p className="px-5 pb-5 pt-4 text-[15px] leading-[22px] text-r-ink-2">
            {awaiting
              ? "This call’s horizon has passed, so it can’t be copied any more. It settles on the final candle. "
              : "This call is settled, so it can’t be copied any more. "}
            Follow{" "}
            <PaperLink href={`/u/${call.caller}`} onClick={toCaller} className="r-hit">
              {shortAddr(call.caller)}
            </PaperLink>{" "}
            for the next one.
          </p>
        </div>
      </div>
    );
  }

  const liqPct = shown.estLiquidation != null && shown.estEntry ? ((shown.estLiquidation - shown.estEntry) / shown.estEntry) * 100 : null;
  const pos = (v: number) => (maxLev > 1 ? ((v - 1) / (maxLev - 1)) * 100 : 0);
  // The ruler's own hit area (r18, WK18-10): a press anywhere on the drawn scale or its labels
  // sets the leverage under the finger, by the same mapping the drawn thumb uses, and a drag
  // follows it. iOS never jumped its native slider to a tapped point, so a tap on "10×" did
  // nothing, and the native thumb sat ~14 px inside the drawn one at the ends. The range input
  // stays the control for the keyboard and VoiceOver, and takes focus on a press.
  // A touch sets it on a tap (on lift) or once it is plainly a sideways drag, so a vertical swipe
  // that starts on the ruler scrolls the page and changes nothing.
  const levAt = (e: ReactPointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = r.width > 0 ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : 0;
    return Math.round(1 + f * (maxLev - 1));
  };
  const onRulerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const touch = e.pointerType !== "mouse";
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, touch, drag: !touch };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (!touch) {
      e.preventDefault();
      levInput.current?.focus({ preventScroll: true });
      setLev(levAt(e));
    }
  };
  const onRulerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.drag) {
      const dx = Math.abs(e.clientX - p.x);
      if (dx < 6 || dx < Math.abs(e.clientY - p.y)) return;
      p.drag = true;
      levInput.current?.focus({ preventScroll: true });
    }
    setLev(levAt(e));
  };
  const onRulerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId || !p.touch || p.drag) return;
    levInput.current?.focus({ preventScroll: true });
    setLev(levAt(e));
  };
  const majors = majorTicks(maxLev);
  const long = call.dir === "long";

  // The wallet prompts this copy will take, from the quote: setup first (when needed), then the order.
  const steps: { key: Step; label: string }[] = [];
  if (q?.needsOnboarding) steps.push({ key: "onboard", label: "Approve account setup" });
  else if (q?.needsDeposit) steps.push({ key: "deposit", label: "Approve USDC deposit" });
  steps.push({ key: "trade", label: "Approve the order" });

  // The stub's builder line (ERRATA 2026-12-04 19:45). Who earns the builder fee, and at how many
  // bps, is the call's and the platform's, not the size's: the LAST quote's line stays true while
  // the margin or leverage changes, so it holds until the next quote lands. It says it is quoting
  // only while a quote is actually on its way; an invalid margin, a closed market or a failed quote
  // asks for none, and then a ticket that never had a quote prints the plain line.
  const lineQ = q ?? quote;
  const bps = lineQ?.builderFeeBps ?? 0;
  const stubText = lineQ
    ? lineQ.builderIsCaller
      ? `Caller earns ${bps} bps on this copy`
      : lineQ.builder
        ? `Builder fee ${bps} bps on this copy`
        : "No builder fee on this copy"
    : valid && !closed && !quoteErrMsg
      ? "Quoting the builder fee…"
      : "Builder fee on the quote";

  return (
    <div className={s.ticketWrap}>
      <div className={s.underply} aria-hidden="true" />
      <div className={s.ticket}>
        <div className={s.ticketHead}>
          <span className={s.ticketTitle}>Copy order · ticket <span className="normal-case">{ticketNo}</span></span>
          <PaperLink href={phoenixMarket(call.market)} external className="r-hit">
            On Phoenix
          </PaperLink>
        </div>
        <div className="perf" />

        <div ref={bodyRef} className={s.ticketBody}>
          <div className={s.ticketGrid}>
            {/* the order: margin and leverage */}
            <div className="grid content-start gap-7">
              <div>
                <div className="mb-2 flex items-baseline justify-between">
                  <label htmlFor="take-margin" className="label">
                    Margin · USDC
                  </label>
                  <span className="label">isolated</span>
                </div>
                <div className={s.moneyField}>
                  <span className={s.dollar}>$</span>
                  <input
                    id="take-margin"
                    inputMode="decimal"
                    className="field"
                    value={margin}
                    aria-invalid={!valid}
                    aria-describedby={marginMsg ? "take-margin-msg" : undefined}
                    onChange={(e) => setMargin(typedDecimal(e.target.value))}
                  />
                </div>
                {marginMsg && (
                  // The ✕ leads the reason, as on /new: never in the well, where a clear button lives.
                  <p id="take-margin-msg" className={s.fieldMsg} role="alert">
                    <Glyph name="cross" size={13} className={s.fieldMsgIco} />
                    <NumText text={marginMsg} size={12.5} />
                  </p>
                )}
                <div className={s.stubs}>
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="chip"
                      aria-pressed={marginN === p}
                      onClick={() => setMargin(String(p))}
                    >
                      <NumText text={`$${p}`} size={11} />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-end justify-between">
                  <label htmlFor="take-lev" className="label">
                    Leverage
                  </label>
                  <span className="flex items-baseline gap-3">
                    <span className="label">
                      <NumText text={levKnown ? `${maxLev}× max` : "— max"} size={11} />
                    </span>
                    <DotoNum value={lev} frac={0} unit="×" size={40} tone="violet" className={s.levBig} />
                  </span>
                </div>
                <div className={s.ruler} style={{ ["--tick" as string]: `${maxLev > 1 ? 100 / (maxLev - 1) : 100}%` }}>
                  <div className={s.rulerTrack} aria-hidden="true" />
                  <div className={s.rulerFill} style={{ width: `${pos(lev)}%` }} aria-hidden="true" />
                  {majors.map((m) => (
                    <span key={`t${m}`} className={s.rulerMajor} style={{ left: `${pos(m)}%` }} aria-hidden="true" />
                  ))}
                  {majors.map((m, i) => (
                    <span
                      key={`l${m}`}
                      className={s.rulerLab}
                      data-edge={i === 0 ? "start" : i === majors.length - 1 ? "end" : undefined}
                      style={{ left: `${pos(m)}%` }}
                      aria-hidden="true"
                    >
                      <DotoNum value={m} frac={0} unit="×" size={18} tone={m === lev ? "violet" : "ink-3"} burn={false} />
                    </span>
                  ))}
                  <span className={s.rulerThumb} style={{ left: `${pos(lev)}%` }} aria-hidden="true" />
                  <input
                    ref={levInput}
                    id="take-lev"
                    type="range"
                    min={1}
                    max={maxLev}
                    step={1}
                    value={lev}
                    onChange={(e) => setLev(Number(e.target.value))}
                    className={s.rulerInput}
                  />
                  <span className={s.rulerFocus} aria-hidden="true" />
                  <span
                    className={s.rulerHit}
                    aria-hidden="true"
                    onPointerDown={onRulerDown}
                    onPointerMove={onRulerMove}
                    onPointerUp={onRulerUp}
                    onPointerCancel={() => {
                      press.current = null;
                    }}
                  />
                </div>
              </div>
            </div>

            {/* the dashed summary */}
            <dl className={s.summary}>
              <Line
                k="Position"
                wrap="soft"
                v={
                  <>
                    <span className={`${s.sumPart} ${long ? "text-r-long" : "text-r-short"}`}>{long ? "LONG ▲" : "SHORT ▼"}</span>{" "}
                    <span className={s.sumPart}>
                      <Usd v={shown.notionalUsd} size={13} />
                    </span>
                  </>
                }
                sub={
                  q?.quantity != null ? (
                    <NumText text={`${q.quantity.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${call.market}`} size={11} />
                  ) : shown.estEntry ? (
                    <NumText
                      text={`≈ ${(shown.notionalUsd / shown.estEntry).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${call.market}`}
                      size={11}
                    />
                  ) : basis === "reading" ? (
                    // the size's line holds its place while the mark is read, so nothing under it
                    // moves when the mark lands; Est. entry says what is being read
                    <span aria-hidden="true">≈ — {call.market}</span>
                  ) : undefined
                }
              />
              <Line
                k="Est. entry"
                v={<Price v={priceless ? null : shown.estEntry} size={13} burn={false} label={basis === "reading" ? "reading" : undefined} />}
                sub={ENTRY_SUB[basis]}
              />
              <Line
                k="Liquidation"
                v={shown.estLiquidation != null ? <>≈ <Price v={shown.estLiquidation} size={13} burn={false} /></> : "—"}
                sub={
                  liqPct != null ? (
                    <DotoNum value={liqPct} frac={1} sign="always" unit="%" size={11} tone="ink-3" burn={false} />
                  ) : undefined
                }
              />
              <Line
                k="Target / stop"
                wrap="pair"
                v={
                  <>
                    <span className={s.sumPart}>
                      <Price v={call.tp} size={13} burn={false} />
                    </span>{" "}
                    <span className={s.sumPart}>
                      <span className={s.sumSlash}>/{" "}</span>
                      <Price v={call.sl} size={13} burn={false} />
                    </span>
                  </>
                }
                sub="attached"
              />
              {q && q.phoenixFeeUsd != null && q.builderFeeUsd != null ? (
                <>
                  <Line k="Phoenix fee" v={<Usd v={q.phoenixFeeUsd} size={13} />} sub="taker" />
                  <Line
                    k="Builder fee"
                    mark="builder"
                    v={<Usd v={q.builderFeeUsd} size={13} />}
                    sub={<NumText text={`${q.builderFeeBps ?? 0} bps${q.builderIsCaller ? " · to the caller" : ""}`} size={11} />}
                  />
                </>
              ) : (
                <>
                  <Line k="Fees" v={markless ? "—" : <Usd v={shown.feesUsd} size={13} />} sub={q ? "taker" : "≈ estimate"} />
                  {/* No amount without a quote for this size; who earns the fee and at how many bps is
                      the stub's line, from the same last quote, so the ticket says it once (app7). */}
                  <Line
                    k="Builder fee"
                    mark="builder"
                    v="—"
                    sub={
                      lineQ ? (
                        <NumText text={`${lineQ.builderFeeBps ?? 0} bps${lineQ.builderIsCaller ? " · to the caller" : ""}`} size={11} />
                      ) : (
                        "on the quote"
                      )
                    }
                  />
                </>
              )}
            </dl>
          </div>

          {q?.needsOnboarding ? (
            <p className={s.notice}>
              <Glyph name="asterisk" size={14} className={s.noticeIco} />
              <span>
                <NumText
                  text={`First time on Phoenix: one approval creates your trader account${
                    q.setupSol ? ` (≈ ${q.setupSol.toFixed(4)} SOL one-time)` : ""
                  }${q.needsDeposit ? ` and moves ${fmtUsd(q.depositUsd ?? marginN)} USDC into it as margin` : ""}, then you approve the order.`}
                  size={13}
                />
              </span>
            </p>
          ) : q?.needsDeposit ? (
            <p className={s.notice}>
              <Glyph name="asterisk" size={14} className={s.noticeIco} />
              <span>
                <NumText
                  text={`Your Phoenix account is short on collateral: one approval moves ${fmtUsd(
                    q.depositUsd ?? marginN,
                  )} USDC into it from your wallet, then you approve the order.`}
                  size={13}
                />
              </span>
            </p>
          ) : null}

          {publicKey && steps.length > 1 && (
            <ol className={s.setup} aria-label="Wallet approvals">
              {steps.map((st, i) => {
                const ticked = stage === "done" || (busy && prompt.n > i + 1);
                return (
                  <li key={st.key} className={s.setupBox}>
                    <Glyph name={`num-${i + 1}` as "num-1"} size={20} className={s.setupIco} />
                    <span>{st.label}</span>
                    {ticked ? <Glyph name="tick" size={18} draw drawMs={420} className={s.setupIco} /> : <span />}
                  </li>
                );
              })}
            </ol>
          )}

          {quoteErrMsg && (
            <p className={s.notice} data-tone="warn" role="alert">
              <Glyph name="cross" size={14} className={s.noticeIco} />
              <span>{quoteErrMsg}</span>
            </p>
          )}
          {closed && (
            <p className={s.notice} data-tone="warn">
              <Glyph name="clock" size={14} className={s.noticeIco} />
              <span>This market is closed right now, so orders can’t be placed.</span>
            </p>
          )}

          {example && (
            <p className={s.notice} data-tone="example">
              <Glyph name="asterisk" size={14} className={s.noticeIco} />
              <span>
                {inDemoMode
                  ? "A seeded example, not a real call: this ticket prices a copy and stops where your wallet would be asked. No order is placed. Leave demo mode to copy a live call."
                  : "A seeded example, not a real call: this ticket shows how a copy is priced, but it can’t place one. Copy a live call from the tape."}
              </span>
            </p>
          )}

          {done ? (
            <div className={s.cta}>
              <StampMark label="Copied" tone="violet" size="sm" seed={done} className={s.ctaStamp} />
              <PaperButton label="View transaction" variant="secondary" scale="app" href={solscanTx(done)} external />
              <PaperButton label="Manage on Phoenix" scale="app" href={phoenixMarket(call.market)} external />
            </div>
          ) : (
            <div className={s.cta}>
              {example ? (
                // Short on purpose: a PaperButton label never wraps, and the longer "Example only ·
                // can’t be copied" (363 px) pushed the ticket past a 390 phone. The notice above
                // already says it can’t place a copy.
                <PaperButton label={EXAMPLE_CTA} icon="close" scale="app" disabled />
              ) : (
                <PaperButton
                  label={publicKey ? stageLabel(stage, step, prompt, narrow) : "Connect wallet to copy"}
                  icon={!publicKey ? "wallet" : busy ? "clock" : "copy"}
                  scale="app"
                  onClick={copy}
                  // no market read, no copy: nothing to price it against (HON-06)
                  disabled={!market || (!!publicKey && (!valid || busy || closed))}
                />
              )}
            </div>
          )}

          <p className={s.fine}>
            Leverage multiplies losses as well as gains. Orders go straight from your wallet to Phoenix; Receipts never
            holds funds. Phoenix isn’t available to persons in the US or other restricted regions.
          </p>
        </div>

        <div className="perf" />
        <div className={s.stub}>
          <span className={s.stubText}>
            <Glyph name="stamp" size={14} className={s.stubIco} />
            <NumText text={stubText} size={11} />
          </span>
        </div>
      </div>
    </div>
  );
}
