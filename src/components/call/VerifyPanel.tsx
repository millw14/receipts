"use client";

import type { ReactNode } from "react";
import { useNavClick } from "@/components/ui/useNavClick";
import { DotoNum } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { PaperLink } from "@/design/PaperLink";
import { fmtUtc, horizonWords } from "@/lib/client/format";
import { explorerTx, solscanTx } from "@/lib/client/links";
import type { Bar, CallView } from "@/lib/types";
import { NumText, Price } from "./NumText";
import { s } from "./styles";

// "Don't trust, verify" (DESIGN §8.2 `call/VerifyPanel`): four checks stacked on
// one vertical rule — the receipt spike, in 2D. A passing check has its tick
// written on in --r-violet; a mismatch is a --r-graphite cross; a check still
// waiting on data is an empty ring.

function Check({ ok, title, children }: { ok: boolean | null; title: string; children: ReactNode }) {
  const k = ok == null ? "-" : ok ? "1" : "0";
  const word = ok == null ? "pending" : ok ? "passes" : "fails";
  return (
    <li className={s.check}>
      <span className={s.hole} data-ok={k} aria-label={word} role="img">
        {ok == null ? (
          <Glyph name="ring" size={14} />
        ) : ok ? (
          <Glyph name="tick" size={18} draw drawMs={520} />
        ) : (
          <Glyph name="cross" size={16} />
        )}
      </span>
      <div className={s.checkCard}>
        <div className={s.checkHead}>
          <p className={s.checkTitle}>{title}</p>
          <span className={s.checkState} data-ok={k} aria-hidden="true">
            {word}
          </span>
        </div>
        <div className={s.checkBody}>{children}</div>
      </div>
    </li>
  );
}

const minute = (ms: number) => Math.floor(ms / 60_000) * 60_000;
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** A price inside a sentence: Martian 12.5, ink. */
function P({ v }: { v: number | null | undefined }) {
  return (
    <span className={s.mono}>
      <Price v={v} size={12.5} burn={false} />
    </span>
  );
}

export function VerifyPanel({ call, bars }: { call: CallView; bars: Bar[] }) {
  const toCaller = useNavClick(`/u/${call.caller}`);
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
    <ol className={s.spike}>
      <Check ok={!!call.sig} title="Signed by the caller, on Solana">
        The receipt is a transaction signed by <span className={s.mono}>{call.caller.slice(0, 8)}…</span> at slot{" "}
        <span className={s.mono}>
          <DotoNum value={call.slot} group size={12.5} burn={false} />
        </span>
        , <NumText text={fmtUtc(call.createdAt)} size={12.5} className="whitespace-nowrap" />.{" "}
        <span className="inline-flex flex-wrap gap-x-3">
          <PaperLink href={solscanTx(call.sig)} external>
            Solscan
          </PaperLink>
          <PaperLink href={explorerTx(call.sig)} external>
            Explorer
          </PaperLink>
        </span>
      </Check>
      <Check ok={entryInBar} title="Entry matches Phoenix’s mark at that minute">
        {call.entry == null ? (
          "Entry is still being priced."
        ) : entryBar ? (
          <>
            Entry <P v={call.entry} />
            {call.entrySlot ? (
              <>
                {" "}
                read at Phoenix slot{" "}
                <span className={s.mono}>
                  <DotoNum value={call.entrySlot} group size={12.5} burn={false} />
                </span>
              </>
            ) : null}{" "}
            {/* the sentence follows the verdict: a failed check printed "sits inside" beside FAILS */}
            {entryInBar ? "sits inside" : "falls outside"} the <NumText text={hhmm(entryBar.t)} size={12.5} /> UTC
            one-minute mark candle (low <P v={entryBar.l} />, high <P v={entryBar.h} />
            ).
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
            Neither exit was touched; closed at <P v={call.exitPrice} /> at expiry (
            <NumText text={fmtUtc(call.exitAt)} size={12.5} className="whitespace-nowrap" />
            ).
          </>
        ) : touch ? (
          <>
            The <NumText text={hhmm(touch.bar.t)} size={12.5} /> UTC candle (high <P v={touch.bar.h} />, low{" "}
            <P v={touch.bar.l} />) is the first to reach the {touch.kind} at <P v={touch.level} />.
          </>
        ) : (
          "Candle data for the touch isn’t loaded yet."
        )}
      </Check>
      <Check ok={true} title="Can’t be edited or deleted">
        Receipts only reads the chain. Every call by this wallet is rebuilt from its own transaction history on the{" "}
        <PaperLink href={`/u/${call.caller}`} onClick={toCaller}>
          caller’s scorecard
        </PaperLink>
        , so a losing call can’t quietly vanish.
      </Check>
    </ol>
  );
}
