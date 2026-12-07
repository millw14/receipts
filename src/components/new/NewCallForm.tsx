"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NumText } from "@/components/call/NumText";
import { registerBottomBar } from "@/components/chrome/bottomBars";
import type { ReceiptData } from "@/components/receipt/model";
import { Printer } from "@/components/receipt/Printer";
import { Receipt } from "@/components/receipt/Receipt";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { couldntLoad } from "@/components/ui/errorCopy";
import { useToast } from "@/components/ui/Toast";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { Hand } from "@/design/Hand";
import { PaperButton } from "@/design/PaperButton";
import { StampMark } from "@/design/StampMark";
import { ApiErr, buildCall, confirmCall, fetchMarkets, type BuildCallResponse } from "@/lib/client/api";
import { fmtUtcShort, priceDecimals, rewardRisk } from "@/lib/client/format";
import { humanError, useSignAndSend, type SendStage } from "@/lib/client/tx";
import { parseDecimal } from "@/lib/client/decimal";
import { primeApi, useApi, useNow } from "@/lib/client/useApi";
import { FLAT_MIN_LEVEL_PCT, fmtRet, retSign } from "@/lib/flat";
import { LEDGER_RENT_LAMPORTS } from "@/lib/ledger";
import { HORIZONS, type Dir, type HorizonKey } from "@/lib/types";
import { LogoSquare, MarketPicker, MarketLogo, POPULAR } from "./MarketPicker";
import { s } from "./styles";

const TP_STEPS = [2, 5, 10, 20];
const SL_STEPS = [1, 2, 5, 10];
const NOTE_MAX = 140;
/** The R:R ruler runs 0 → 4 R; past that the fill just stays full. */
const RR_MAX = 4;

/** One line of the order pad: a ballpoint numeral ①–⑤, its label and hint, then the field. */
function Step({ n, title, hint, children }: { n: 1 | 2 | 3 | 4 | 5; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.step} aria-label={title}>
      <Glyph name={`num-${n}`} size={34} draw drawMs={520} className={s.num} />
      <div className={s.stepHead}>
        <p className="label">{title}</p>
        {hint && <p className={s.hint}>{hint}</p>}
      </div>
      <div className={s.stepBody}>{children}</div>
    </section>
  );
}

/**
 * On arrival, scroll the element into view if the sticky Sign & stamp bar hides it (ART-08: 8 of
 * a message's 18 px showed above the bar). html's scroll-padding-bottom (new.css) is the bar's
 * height, so "nearest" lands it above the bar; one that is already in view does not move.
 */
function useIntoView<E extends HTMLElement>() {
  const ref = useRef<E | null>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return ref;
}

/**
 * A validation message: violet ink, the ballpoint cross at its head, ONE line
 * under its field (ERRATA 2026-12-04 14:55), and the field's description
 * (`id`, pointed at by the field's `aria-describedby`). Polite, not assertive
 * (A11Y-14): a field's reason changes as the user types, and role=alert spoke
 * over every keystroke.
 */
function Msg({ id, children }: { id?: string; children: ReactNode }) {
  const ref = useIntoView<HTMLParagraphElement>();
  return (
    <p ref={ref} id={id} className={s.msg} role="status">
      <Glyph name="cross" size={13} className={s.msgIco} />
      <span>{children}</span>
    </p>
  );
}

/**
 * A hint in a message's place and type, never an error (r21): ink, the footnote mark instead of the
 * cross, and it blocks nothing. Polite, like `Msg`, and kept clear of the sticky bar the same way.
 */
function Note({ id, children }: { id?: string; children: ReactNode }) {
  const ref = useIntoView<HTMLParagraphElement>();
  return (
    <p ref={ref} id={id} className={`${s.msg} ${s.msgNote}`} role="status">
      <Glyph name="asterisk" size={13} className={s.msgIco} />
      <span>{children}</span>
    </p>
  );
}

/**
 * A level this close to the live mark may close flat (r21, ERRATA 2026-12-07 16:31): the entry locks
 * at the mark when the call lands, a little after it is signed, and the index closes a call flat at
 * 0 % when that entry has reached a level or sits under 0.25 % from it. Twice that bound gives the
 * mark room to drift while the wallet signs.
 */
export const NEAR_MARK_PCT = 0.5;
/**
 * The hint, under the near level's own field and its description (r21 polish: one line under both
 * fields named neither the level nor the reason, and sat under STOP at 390 for a near TARGET).
 * Where it sits says which level; the words say why.
 */
export const NEAR_MARK_HINT = `Within ${NEAR_MARK_PCT} % of the mark. The entry locks at the mark when the call lands, so it may close flat at 0 %.`;
/** True for a typed level, already on the right side of the mark, within `NEAR_MARK_PCT` of it. */
export function nearMark(level: number | null, mark: number | null): boolean {
  return level != null && mark != null && mark > 0 && (Math.abs(level - mark) / mark) * 100 < NEAR_MARK_PCT;
}
/**
 * Under the server's level distance (buildCallTx refuses it: memo.ts `checkLevels`, 0.25 % by
 * default): an error on the field, which blocks Sign & stamp, not a hint (r21 polish: a 0.2 %
 * level got the soft hint, then the server's refusal).
 */
export const tooCloseToMark = (level: number, mark: number) => (Math.abs(level - mark) / mark) * 100 < FLAT_MIN_LEVEL_PCT;
export const TOO_CLOSE_MSG = `At least ${FLAT_MIN_LEVEL_PCT} % from the mark.`;

/** A typed exit price: a decimal comma is a decimal point ("64,5" is 64.5, never 645: WK-05). */
function num(v: string): number | null {
  const n = parseDecimal(v);
  return n != null && n > 0 ? n : null;
}

/** An exit this far from the mark is a slipped decimal, not a call: "64,500" against a 64 mark. */
const FAR_FROM_MARK = 10;
const tooFar = (v: number, mark: number) => v > mark * FAR_FROM_MARK || v < mark / FAR_FROM_MARK;

const STAGE_LABEL: Record<SendStage, string> = {
  idle: "Sign & stamp",
  building: "Building transaction…",
  signing: "Approve in your wallet…",
  sending: "Landing on Solana…",
  confirming: "Locking the entry price…",
  done: "Stamped. Printing receipt…",
  error: "Try again",
};

/** Calls are also written to the caller's on-chain ledger when the Lean program is configured. */
const LEDGER_ON = !!process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID;
/** The ledger's rent, the figure the aside prints: 29,626,560 lamports ≈ 0.0296 SOL. */
const LEDGER_RENT_SOL = Number(LEDGER_RENT_LAMPORTS) / 1e9;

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

/**
 * The live draft on the right. Its props are primitives, so `memo` re-prints the
 * receipt only when one of them changes — what the inline `useMemo` did, minus
 * the React Compiler bail-out it caused (`mark` is read through `.toFixed` later).
 */
const DraftReceipt = memo(function DraftReceipt({
  caller,
  symbol,
  dir,
  mark,
  tp,
  sl,
  horizon,
  note,
}: {
  caller: string | null;
  symbol: string;
  dir: Dir;
  mark: number | null;
  tp: number | null;
  sl: number | null;
  horizon: HorizonKey;
  note: string;
}) {
  const draft: ReceiptData = {
    id: null,
    sig: null,
    caller,
    market: symbol,
    dir,
    entry: mark,
    entryIsLive: true,
    tp,
    sl,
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
  };
  return <Receipt data={draft} />;
});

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
  // display only: the slot the call landed in, for the ON RECORD stamp
  const [landedSlot, setLandedSlot] = useState<number | null>(null);

  const market = markets.data?.find((m) => m.symbol.toUpperCase() === symbol);
  const mark = market?.markPrice ?? null;
  const dp = mark ? priceDecimals(mark) : 2;
  const tpN = num(tp);
  const slN = num(sl);
  const up = dir === "long" ? 1 : -1;
  const callerKey = publicKey?.toBase58() ?? null;

  const tpErr =
    tp && tpN == null
      ? "Enter a positive price."
      : tpN != null && mark != null && tooFar(tpN, mark)
        ? `Over ${FAR_FROM_MARK}× from the mark: check the decimal point.`
        : tpN != null && mark != null && (tpN - mark) * up <= 0
        ? // One line under a 191 px field (the narrowest, at 1280): the mark's
          // figure stays in the field head's percentage, not in the reason.
          `Must be ${dir === "long" ? "above" : "below"} the mark.`
        : tpN != null && mark != null && tooCloseToMark(tpN, mark)
          ? TOO_CLOSE_MSG
          : null;
  const slErr =
    sl && slN == null
      ? "Enter a positive price."
      : slN != null && mark != null && tooFar(slN, mark)
        ? `Over ${FAR_FROM_MARK}× from the mark: check the decimal point.`
        : slN != null && mark != null && (mark - slN) * up <= 0
        ? `Must be ${dir === "long" ? "below" : "above"} the mark.`
        : slN != null && mark != null && tooCloseToMark(slN, mark)
          ? TOO_CLOSE_MSG
          : null;
  const noteErr = note.length > NOTE_MAX ? `Keep it under ${NOTE_MAX} characters.` : null;
  // a level the mark may cross while the call is signed (0.25 to 0.5 % from it): said under that
  // level's own field, not an error; under 0.25 % the field's error says it can't be placed
  const nearTp = !tpErr && nearMark(tpN, mark);
  const nearSl = !slErr && nearMark(slN, mark);
  const closed = market && !market.open;
  const busy = stage !== "idle" && stage !== "error";
  const canSubmit = !!market && !closed && !tpErr && !slErr && !noteErr && !busy;

  const setFromPct = (which: "tp" | "sl", pct: number) => {
    if (mark == null) return;
    const sign = which === "tp" ? up : -up;
    const v = mark * (1 + (sign * pct) / 100);
    (which === "tp" ? setTp : setSl)(v.toFixed(dp));
  };

  // set by the reader's first switch: the chosen face inks in place from then on, never on load (ART18-02)
  const [inked, setInked] = useState(false);
  const switchDir = (d: Dir) => {
    if (d === dir) return;
    setInked(true);
    setDir(d);
    // mirror the exits so they stay on the correct sides of the mark
    setTp(sl);
    setSl(tp);
  };

  const pctOf = (v: number | null) => (v != null && mark ? ((v - mark) / mark) * 100 : null);
  const rr = rewardRisk(mark, tpN, slN);

  async function send(built: BuildCallResponse) {
    try {
      const sigs = await signAndSend(built.txs, setStage);
      setStage("confirming");
      const call = await confirmWithRetry(sigs[sigs.length - 1]);
      setLandedSlot(call.slot);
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

  // The tear-off bar is sticky at the bottom; its live height goes on <html> as
  // --rn-tear-h, which new.css turns into scroll padding so keyboard focus is
  // never left under the bar (WCAG 2.4.11). It also announces itself to the
  // chrome, so the demo note rises above it instead of sitting on the CTA
  // (ERRATA 2026-12-04 05:36 (3)). A LAYOUT effect: the bar is announced before
  // its first paint, so the note has already jumped clear in the frame the bar
  // appears (from a passive effect it crossed the bar for a few frames first).
  const tearRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = tearRef.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() =>
      root.style.setProperty("--rn-tear-h", `${Math.ceil(el.getBoundingClientRect().height)}px`),
    );
    ro.observe(el);
    const withdraw = registerBottomBar(el);
    return () => {
      withdraw();
      ro.disconnect();
      root.style.removeProperty("--rn-tear-h");
    };
  }, []);

  const marketsDown = !!markets.error && !markets.data;

  return (
    <div className={s.grid}>
      <div className="min-w-0">
        <div className={s.pad}>
          <div className={s.padBind} aria-hidden="true" />
          <div className={s.padPerf} aria-hidden="true" />
          <div className={s.padHead}>
            <span className="label">Order pad · new call</span>
            <span className="label">Unsigned draft</span>
          </div>

          <Step n={1} title="Market" hint="Any of Phoenix’s perpetual markets: crypto, stocks, commodities, FX.">
            {marketsDown ? (
              <ErrorVoid message={couldntLoad("Phoenix’s markets", markets.error!.message)} onRetry={markets.refresh} />
            ) : (
              <>
                <MarketPicker
                  markets={markets.data}
                  value={symbol}
                  onChange={(sym) => {
                    setSymbol(sym.toUpperCase());
                    setTp("");
                    setSl("");
                  }}
                />
                <div className={s.popular}>
                  <span className={`label ${s.popularKey}`}>Popular</span>
                  {POPULAR.map((p) => {
                    const m = markets.data?.find((x) => x.symbol.toUpperCase() === p);
                    if (markets.data && !m) return null;
                    return (
                      <button
                        key={p}
                        type="button"
                        className="chip"
                        aria-pressed={symbol === p}
                        onClick={() => {
                          if (symbol !== p) {
                            setSymbol(p);
                            setTp("");
                            setSl("");
                          }
                        }}
                      >
                        {/* The logo's square is held while the markets load, so the chips don't grow and rewrap (perf-09). */}
                        {m ? (
                          <MarketLogo m={m} size={13} />
                        ) : (
                          <span aria-hidden="true" className="inline-block shrink-0" style={{ width: 13, height: 13 }} />
                        )}
                        {p}
                      </button>
                    );
                  })}
                </div>
                {closed && (
                  <p className={s.msg}>
                    <Glyph name="clock" size={13} className={s.msgIco} />
                    <span>
                      This market is closed right now (outside trading hours). Pick another, or come back when it opens.
                    </span>
                  </p>
                )}
              </>
            )}
          </Step>

          <Step n={2} title="Side">
            <div className={s.sides}>
              {(["long", "short"] as const).map((d) => {
                const on = dir === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => switchDir(d)}
                    aria-pressed={on}
                    data-dir={d}
                    data-ink={inked && on ? "" : undefined}
                    className={s.side}
                  >
                    <StampMark
                      label={d === "long" ? "Long" : "Short"}
                      tone={on ? d : "void"}
                      className={s.sideStamp}
                    />
                    <span className={s.sideSub}>
                      <span className={s.sideTri} aria-hidden="true">
                        {d === "long" ? "▲" : "▼"}
                      </span>
                      {d === "long" ? "Price goes up" : "Price goes down"}
                    </span>
                  </button>
                );
              })}
            </div>
          </Step>

          <Step
            n={3}
            title="Exits"
            hint="Scored on Phoenix 1-minute mark candles. First touch wins; if both hit in one minute, the stop counts."
          >
            <div className={s.exits}>
              {(
                [
                  ["tp", "Target", tp, setTp, tpErr, TP_STEPS, "long", nearTp],
                  ["sl", "Stop", sl, setSl, slErr, SL_STEPS, "short", nearSl],
                ] as const
              ).map(([key, label, val, set, error, steps, tone, close]) => {
                const p = pctOf(num(val));
                return (
                  <div key={key}>
                    <div className={s.exitHead}>
                      <label htmlFor={`f-${key}`} className="label">
                        {label}
                      </label>
                      {p == null ? (
                        <span className={s.optWord}>optional</span>
                      ) : (
                        <DotoNum
                          value={p}
                          frac={2}
                          sign={retSign(p)}
                          unit="%"
                          size={11}
                          burn={false}
                          tone={error ? "violet" : tone}
                          label={fmtRet(p)}
                        />
                      )}
                    </div>
                    <input
                      id={`f-${key}`}
                      inputMode="decimal"
                      autoComplete="off"
                      className={`field ${s.exitField}`}
                      // A hint, not a value: "e.g." and the note's italic, so it never reads as a typed
                      // exit beside a preview that says TARGET NONE (app10 r1).
                      placeholder={mark ? `e.g. ${(mark * (1 + ((key === "tp" ? up : -up) * steps[1]) / 100)).toFixed(dp)}` : "a price"}
                      value={val}
                      aria-invalid={!!error}
                      aria-describedby={error ? `f-${key}-msg` : close ? `f-${key}-near` : undefined}
                      onChange={(e) => set(e.target.value.replace(/[^0-9.,]/g, ""))}
                    />
                    {/* The reason sits right under its well, above the % chips, so it reads
                        as the field's and not the chips' (it printed 78 px down at 1440). */}
                    {error && (
                      <Msg id={`f-${key}-msg`}>
                        <NumText text={error} size={12.5} />
                      </Msg>
                    )}
                    {close && (
                      <Note id={`f-${key}-near`}>
                        <NumText text={NEAR_MARK_HINT} size={12.5} />
                      </Note>
                    )}
                    <div className={s.steps}>
                      {steps.map((st) => (
                        <button key={st} type="button" className="chip" onClick={() => setFromPct(key, st)}>
                          <NumText
                            text={`${key === "tp" ? (up > 0 ? "+" : "−") : up > 0 ? "−" : "+"}${st}%`}
                            size={11}
                          />
                        </button>
                      ))}
                      {val && (
                        <button type="button" className="chip" onClick={() => set("")}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={s.rr}>
              <span className="label">Reward : risk</span>
              <span className={s.rrVal}>
                <DotoNum value={rr} frac={2} absentWhole={1} size={28} burn={false} label={rr != null ? `${rr.toFixed(2)} R` : undefined} />
                <span className={s.rrUnit}>R</span>
              </span>
              <span className={s.rrScale} aria-hidden="true">
                <span className={s.rrTrack} />
                {rr != null && <span className={s.rrFill} style={{ width: `${Math.min(100, (rr / RR_MAX) * 100)}%` }} />}
                {Array.from({ length: RR_MAX + 1 }, (_, i) => (
                  <span key={i}>
                    <span className={s.rrTick} style={{ left: `calc(${(i / RR_MAX) * 100}% - ${i === RR_MAX ? 1 : 0}px)` }} />
                    <span
                      className={s.rrLab}
                      style={{ left: `${(i / RR_MAX) * 100}%`, translate: i === 0 ? "0 0" : i === RR_MAX ? "-100% 0" : undefined }}
                    >
                      {/* 11 px, the type floor (§9.4): at 10 the ruler's labels sat under it (r18) */}
                      <NumText text={`${i}R`} size={11} />
                    </span>
                  </span>
                ))}
              </span>
            </div>
          </Step>

          <Step n={4} title="Horizon" hint="If neither exit is touched, the call closes at the mark when time runs out.">
            <div className={s.horizons}>
              {(Object.keys(HORIZONS) as HorizonKey[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`chip ${s.inherit}`}
                  aria-pressed={horizon === h}
                  onClick={() => setHorizon(h)}
                >
                  <NumText text={h.toUpperCase()} size={20} />
                </button>
              ))}
            </div>
            <p className={s.expires}>
              {now ? <NumText text={`Expires ≈ ${fmtUtcShort(new Date(now + HORIZONS[horizon] * 1000).toISOString())}`} size={11} /> : "Expires ≈ —"}
            </p>
          </Step>

          <Step n={5} title="Note" hint="Optional. Your thesis, printed on the receipt.">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              // Chrome scrolls a focused textarea only as far as its caret line;
              // bring the whole field clear of the sticky tear-off bar
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
              rows={3}
              maxLength={NOTE_MAX + 20}
              placeholder="Why this trade, in one breath."
              className={s.note}
              aria-invalid={!!noteErr}
              aria-describedby={noteErr ? "f-note-msg" : undefined}
              aria-label="Note"
            />
            <div className={s.noteFoot} data-over={note.length > NOTE_MAX ? "1" : undefined}>
              <span className={`${s.count} ${s.inherit}`}>
                <DotoNum value={note.length} frac={0} size={11} burn={false} tone="ink-3" />/
                <DotoNum value={NOTE_MAX} frac={0} size={11} burn={false} tone="ink-3" />
              </span>
            </div>
            {noteErr && (
              <Msg id="f-note-msg">
                <NumText text={noteErr} size={12.5} />
              </Msg>
            )}
          </Step>
        </div>

        <div ref={tearRef} className={s.tear}>
          <div className={s.tearRow}>
            <div className={s.sum}>
              {market ? <LogoSquare m={market} /> : null}
              <div className="min-w-0">
                <p className={s.sumLine}>
                  <b data-dir={dir}>{dir === "long" ? "LONG ▲" : "SHORT ▼"}</b> {symbol}-PERP ·{" "}
                  <NumText text={horizon.toUpperCase()} size={13} />
                </p>
                <p className={s.sumSub}>
                  <NumText
                    text={
                      LEDGER_ON
                        ? "One signature · fee under $0.01 · first call opens your on-chain ledger"
                        : "One signature · network fee under $0.01 · no funds move"
                    }
                    size={12}
                  />
                </p>
              </div>
            </div>
            {stage === "done" ? (
              <StampMark
                label="On record"
                tone="violet"
                size="sm"
                className={s.onRecord}
                sub={landedSlot != null ? <NumText text={`Slot ${landedSlot}`} size={9} /> : undefined}
              />
            ) : (
              <PaperButton
                label={publicKey ? STAGE_LABEL[stage] : "Connect wallet to stamp"}
                icon={busy ? "clock" : publicKey ? "stamp" : "wallet"}
                scale="app"
                onClick={stamp}
                disabled={!!publicKey && !canSubmit}
              />
            )}
          </div>
          <AnimatePresence>
            {pending && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className={s.rentPanel}>
                  <p className={s.rentText}>
                    Your first call also opens your on-chain ledger, the account every call you make is appended to. It
                    holds{" "}
                    <b>
                      <DotoNum value={pending.rentSol} frac={4} size={13} burn={false} label={`${pending.rentSol.toFixed(4)} SOL`} /> SOL
                    </b>{" "}
                    of rent, locked for good: the program has no instruction to close it, which is what keeps your record
                    from being wiped. Network fee ≈{" "}
                    <b>
                      <DotoNum value={pending.feeSol} frac={6} size={13} burn={false} label={`${pending.feeSol.toFixed(6)} SOL`} /> SOL
                    </b>
                    .
                  </p>
                  <div className={s.rentBtns}>
                    <PaperButton label="Cancel" variant="ghost" icon="close" scale="app" onClick={() => setPending(null)} />
                    <PaperButton
                      label="Open ledger & stamp"
                      icon="stamp"
                      scale="app"
                      onClick={() => {
                        const b = pending;
                        setPending(null);
                        void send(b);
                      }}
                    />
                  </div>
                </div>
              </motion.div>
            )}
            {err && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className={s.err}
                role="alert"
              >
                <Glyph name="cross" size={14} className={s.msgIco} />
                <span>{err}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* named, with its index mark hidden: a landmark list read a nameless "complementary" and
          then "left brace right brace" (r18, A18-11) */}
      <aside className="min-w-0" aria-label="Live preview">
        <div className={s.asideCol}>
          <div className={s.asideHead}>
            <span className="label">
              <span className="label-idx" aria-hidden="true">{"{ }"}</span>&nbsp;&nbsp;Live preview
            </span>
            <span className="label">Entry locks on confirm</span>
          </div>
          {LEDGER_ON && (
            <div className={s.rent}>
              <Glyph name="asterisk" size={16} className={s.rentIco} />
              <Hand voice="caller">first call opens your ledger:</Hand>
              <p className={s.rentFig}>
                <span className="whitespace-nowrap">
                  ≈ <DotoNum value={LEDGER_RENT_SOL} frac={4} size={18} burn={false} tone="violet" label={`${LEDGER_RENT_SOL.toFixed(4)} SOL`} />{" "}
                  SOL rent,
                </span>{" "}
                <span className="whitespace-nowrap">locked for good</span>
              </p>
            </div>
          )}
          <Printer printKey="draft" duration={1.6}>
            <DraftReceipt
              caller={callerKey}
              symbol={symbol}
              dir={dir}
              mark={mark}
              tp={tpN}
              sl={slN}
              horizon={horizon}
              note={note}
            />
          </Printer>
        </div>
      </aside>
    </div>
  );
}
