"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { NumText } from "@/components/call/NumText";
import { CallCard } from "@/components/feed/CallCard";
import { Printer } from "@/components/receipt/Printer";
import { EmptyReceipt } from "@/components/ui/EmptyReceipt";
import { ErrorVoid } from "@/components/ui/ErrorVoid";
import { couldntLoad } from "@/components/ui/errorCopy";
import { Glyph } from "@/components/ui/Glyph";
import { LoadingSlot } from "@/components/ui/LoadingSlot";
import { SectionHead } from "@/components/ui/SectionHead";
import { copyAnnouncement, useCopy } from "@/components/ui/useCopy";
import { DotoNum } from "@/design/DotoNum";
import { PaperButton } from "@/design/PaperButton";
import { PaperLink } from "@/design/PaperLink";
import { StampMark } from "@/design/StampMark";
import { fetchCaller, repairWallet, verifyWallet, type CallerDetail } from "@/lib/client/api";
import { fmtInt, fmtUsd, shortAddr } from "@/lib/client/format";
import { FLAT_STREAK_AFTER, FLAT_STREAK_SUB, fmtRet, retSign } from "@/lib/flat";
import { solscanAccount } from "@/lib/client/links";
import { useApi, useNow } from "@/lib/client/useApi";
import type { CallerStats, VerifyResponse } from "@/lib/types";
import { EarnCard } from "./EarnCard";
import { ReturnsChart } from "./ReturnsChart";
import { Statement } from "./Statement";
import { statFitChars } from "./statFit";
import { s } from "./styles";

const STAT_PX = 44;
const pctTone = (v: number | null | undefined) => (v == null || v === 0 ? "ink" : v > 0 ? "long" : "short");

/**
 * One cell of the 3 × 2 grid: a Martian 11 label over a DotoNum 44 (36 below 1240 px). The grid
 * steps all six values down together when the longest would not fit a cell (the <dl>'s `--ru-n`,
 * statFitChars), so a triple-digit total never prints into its neighbour at 360 (r18 ART18-04).
 */
function Stat({ k, sub, children }: { k: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className={s.stat}>
      <dt className="label">{k}</dt>
      <dd className={s.statVal}>{children}</dd>
      <dd className={s.statSub}>{sub ?? " "}</dd>
    </div>
  );
}

/** The affix a flat-ended record's 0 streak prints with, where a run prints W or L. */
export const FLAT_STREAK_WORD = "Flat";

/**
 * STREAK's sub-line (r21): the run's order, or what ended it. A newest flat close leaves no run
 * (core20's streak 0 with calls settled); a run that a flat close ended says so, as the board's
 * LeaderTable does (`streakEndsFlat`). The field is core20's, optional, so this reads it either way.
 */
export function streakSub(st: (CallerStats & { streakEndsFlat?: boolean }) | null | undefined): string {
  if (!st || st.settled === 0) return "most recent first";
  if (st.streak === 0) return FLAT_STREAK_SUB;
  return st.streakEndsFlat ? FLAT_STREAK_AFTER : "most recent first";
}

/** `fmtUsd(v, true)` (`$700.00`, `$1.2K`) with its numeral through DotoNum. */
function Money({ v }: { v: number | null }) {
  if (v == null) return <DotoNum value={null} frac={2} size={STAT_PX} />;
  const m = /^\$([\d,]+(?:\.\d+)?)([A-Z]?)$/.exec(fmtUsd(v, true));
  if (!m) return <NumText text={fmtUsd(v, true)} size={STAT_PX} />;
  return (
    <>
      <span className={s.affix}>$</span>
      <DotoNum value={m[1]} size={STAT_PX} />
      {m[2] && <span className={s.affix}>{m[2]}</span>}
    </>
  );
}

/** What a seeded demo wallet's statement prints where a real one offers "Verify from chain". */
export const SEEDED_WALLET_LINE =
  "Seeded demo wallet. The demo seed wrote its calls straight into this site’s database, so there is nothing on chain to verify.";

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
  // before the first scan the tally is not checked yet, not unavailable
  const n = (v: number | undefined) => (
    <DotoNum value={v ?? null} absentWhole={2} size={12} label={v == null ? "not verified yet" : undefined} />
  );
  return (
    <div className={s.verify}>
      <div className={s.verifyRow}>
        <PaperButton
          label={state.busy === "verify" ? "Scanning the chain…" : r ? "Re-verify" : "Verify from chain"}
          icon={state.busy === "verify" ? "clock" : "search"}
          scale="app"
          onClick={run}
          disabled={!!state.busy}
        />
        {r && r.missing.length > 0 && (
          <PaperButton
            label={state.busy === "repair" ? "Indexing…" : `Index ${fmtInt(r.missing.length)} missing`}
            icon="download"
            variant="secondary"
            scale="app"
            onClick={repair}
            disabled={!!state.busy}
          />
        )}
      </div>
      <div className={s.verifyRow}>
        <p className={s.printed} aria-live="polite">
          <span>
            On chain <b>{n(r?.onChain)}</b>
          </span>
          <span>
            Indexed <b>{n(r?.indexed)}</b>
          </span>
          <span>
            Missing <b>{n(r?.missing.length)}</b>
          </span>
          <span>
            Extra <b>{n(r?.extra.length)}</b>
          </span>
          <span>
            Mismatch <b>{n(r?.mismatched.length)}</b>
          </span>
        </p>
        {r && (
          <StampMark
            label={r.match ? "Complete" : "Incomplete"}
            tone={r.match ? "long" : "short"}
            size="sm"
            seed={wallet}
            className={s.verifyStamp}
          />
        )}
      </div>
      {r && (
        <p className={s.scan}>
          <NumText
            text={`Rebuilt from ${fmtInt(r.scanned)} signatures on Solana${
              r.complete ? ", the wallet’s full history" : ", the most recent ones (older history not scanned)"
            }.${r.missing.length > 0 ? ` ${fmtInt(r.missing.length)} on-chain call(s) aren’t in our index yet.` : ""}${
              r.extra.length > 0 ? ` ${fmtInt(r.extra.length)} indexed call(s) weren’t found in the scan.` : ""
            }${r.mismatched.length > 0 ? ` ${fmtInt(r.mismatched.length)} differ from their on-chain memo.` : ""}`}
            size={11}
          />
        </p>
      )}
      {state.err && (
        <p className={s.err} role="alert">
          {state.err}
        </p>
      )}
    </div>
  );
}

/**
 * The scorecard the page draws for a path that is not a Solana address (app10, A11Y-23 / perf-04):
 * drawn by the server, in the first paint, with no request to the API and nothing to poll.
 */
export function MissingScorecard() {
  return (
    <div className="shell pt-8 lg:pt-12">
      <ScorecardTop mine={false} />
      <ErrorVoid notFound words="No such scorecard" message={NOT_AN_ADDRESS} />
    </div>
  );
}

const NOT_AN_ADDRESS =
  "That isn’t a Solana wallet address, so there’s no record to print. Check the link, or find a caller on the leaderboard.";

/** The id row: `{U}` and the way to the board. One line at 360 (329 px of 328 with a 16 px gap). */
function ScorecardTop({ mine }: { mine: boolean }) {
  return (
    <div className="mb-10 flex items-center justify-between gap-3 sm:gap-4">
      <p className="label min-w-0">
        <span className="label-idx" aria-hidden="true">
          {"{U}"}
        </span>
        &nbsp;&nbsp;{mine ? "Your scorecard" : "Caller scorecard"}
      </p>
      <Link href="/leaderboard" className="label r-hit shrink-0 whitespace-nowrap hover:text-bone">
        Leaderboard →
      </Link>
    </div>
  );
}

export function CallerScreen({ wallet }: { wallet: string }) {
  const { publicKey } = useWallet();
  const mine = publicKey?.toBase58() === wallet;
  const detail = useApi<CallerDetail>(`caller:${wallet}`, () => fetchCaller(wallet), { refreshMs: 30_000 });
  const now = useNow(30_000);
  const [copyState, copy] = useCopy(1200);
  const loading = !detail.data;

  const st = detail.data?.stats ?? null;
  const calls = detail.data?.calls ?? [];
  // The empty statement prints every stat as `—` (DESIGN §8.4); so does the statement still loading.
  const blank = !st || st.calls === 0;
  // the grid's one value size: its longest value as printed (caller.css --ru-n)
  const statN = statFitChars(st, blank);

  const top = <ScorecardTop mine={mine} />;

  if (detail.error && !detail.data) {
    const notFound = /base58|address/i.test(detail.error.message);
    return (
      <div className="shell pt-8 lg:pt-12">
        {top}
        {notFound ? (
          <ErrorVoid notFound words="No such scorecard" message={NOT_AN_ADDRESS} />
        ) : (
          <ErrorVoid message={couldntLoad("this caller", detail.error.message)} onRetry={detail.refresh} />
        )}
      </div>
    );
  }

  return (
    <div className="shell pt-8 lg:pt-12">
      {top}

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10">
        {/* The folder (h1, Copy address, chart) comes first in the DOM, so a phone reads and tabs it in
            the order it shows. At lg it is the left column and the printed statement rides beside it
            on the right, as /new's draft receipt does: with the statement moved left by `order`, Tab
            ran the right column, then the left one's lines, then down (app10 r1). */}
        <div className="min-w-0 space-y-14 lg:col-span-7">
          <section className={s.folder} aria-label="Statement">
            <span className={s.tab} aria-hidden="true">
              Statement of calls
            </span>
            <header className={s.head}>
              <div className={s.who}>
                <Glyph seed={wallet} size={64} />
                <div className="min-w-0">
                  <h1 className={s.addr}>{shortAddr(wallet, 6)}</h1>
                  <div className={s.meta}>
                    {st?.demo && (
                      <span className={s.demo} title="Seeded demo wallet. Not a real caller.">
                        DEMO
                      </span>
                    )}
                    <button type="button" className={`label r-hit ${s.metaBtn}`} onClick={() => void copy(wallet)}>
                      {copyState === "copied" ? "Copied ✓" : copyState === "failed" ? "Couldn’t copy" : "Copy address"}
                    </button>
                    {/* said once, politely, after a copy (A11Y-04): empty from the first paint */}
                    <span className="sr-only" aria-live="polite">
                      {copyAnnouncement(copyState, "Address", `The address is ${wallet}`)}
                    </span>
                    {/* A seeded wallet has no account on chain to look up (app9 polish); a wallet
                        still loading makes no claim either way (ART-02). */}
                    {st && !st.demo && (
                      <span className="label">
                        <PaperLink href={solscanAccount(wallet)} external className="r-hit">
                          Solscan
                        </PaperLink>
                      </span>
                    )}
                    {st?.builderRegistered && <span className="label text-r-ink-2">Earns builder fees on copies</span>}
                  </div>
                </div>
              </div>
              {(st?.builderRegistered || mine) && (
                // the owner's ticket takes the head's second line, left-aligned in both its states,
                // and stacks by its own width (caller.css `.ru-earnBox`, r21)
                <div className={s.slot} data-earn={mine ? "" : undefined}>
                  {st?.builderRegistered && (
                    <StampMark label="Builder" tone="violet" size="sm" seed={wallet} className={s.builderStamp} />
                  )}
                  {mine && (
                    <div className={s.earnBox}>
                      <EarnCard wallet={wallet} onChange={detail.refresh} />
                    </div>
                  )}
                </div>
              )}
            </header>
            <div className={s.rule} />
            {!st ? (
              // the record is still on its way: the line's place is held, and no source is named
              <div className={s.verify} aria-hidden="true">
                <p className={s.scan}>&nbsp;</p>
              </div>
            ) : st.demo ? (
              // Every call here is a seeded demo row: none was ever sent to Solana, so a scan of the
              // chain would only report them missing (app9 polish; VerifyPanel says the same per row).
              <div className={s.verify}>
                <p className={s.scan}>{SEEDED_WALLET_LINE}</p>
              </div>
            ) : (
              <VerifyBadge wallet={wallet} onRepaired={detail.refresh} />
            )}
            <div className={s.rule} />
            <dl className={s.stats} style={statN ? ({ "--ru-n": statN } as CSSProperties) : undefined}>
              <Stat
                k="Win rate"
                sub={st && !blank ? <NumText text={`${fmtInt(st.wins)} of ${fmtInt(st.settled)} settled`} size={11} /> : undefined}
              >
                <DotoNum value={blank ? null : (st?.winRate ?? null)} pct frac={0} absentWhole={2} unit="%" size={STAT_PX} />
              </Stat>
              <Stat k="Avg / call" sub="unlevered">
                <DotoNum
                  value={blank ? null : (st?.avgReturnPct ?? null)}
                  frac={2}
                  absentWhole={1}
                  sign={retSign(st?.avgReturnPct)}
                  unit="%"
                  size={STAT_PX}
                  tone={pctTone(st?.avgReturnPct)}
                />
              </Stat>
              <Stat k="Total" sub="sum of settled">
                <DotoNum
                  value={blank ? null : (st?.totalReturnPct ?? null)}
                  frac={2}
                  absentWhole={1}
                  sign={retSign(st?.totalReturnPct)}
                  unit="%"
                  size={STAT_PX}
                  tone={pctTone(st?.totalReturnPct)}
                />
              </Stat>
              <Stat k="Streak" sub={streakSub(blank ? null : st)}>
                {!blank && st?.streak ? (
                  <>
                    <span className={s.affix}>{st.streak > 0 ? "W" : "L"}</span>
                    <DotoNum value={Math.abs(st.streak)} size={STAT_PX} tone={st.streak > 0 ? "long" : "short"} />
                  </>
                ) : !blank && st && st.settled > 0 ? (
                  // settled calls and no run: the newest closed flat at entry (core20, a flat is
                  // neither a win nor a loss), so a known 0 in ink, never the dashes that say
                  // "unavailable" (r21, the board's words)
                  <>
                    <span className={s.affix}>{FLAT_STREAK_WORD}</span>
                    <DotoNum value={0} size={STAT_PX} tone="ink" label={`no run, the ${FLAT_STREAK_SUB}`} />
                  </>
                ) : (
                  <DotoNum value={null} absentWhole={2} size={STAT_PX} />
                )}
              </Stat>
              <Stat
                k="Best / worst"
                sub={
                  !blank && st ? (
                    <NumText text={`worst ${fmtRet(st.worstReturnPct, 2)}`} size={11} />
                  ) : (
                    "worst —"
                  )
                }
              >
                {/* two decimals for every return on the page, as the receipt and the board (r18, ART18-08) */}
                <DotoNum
                  value={blank ? null : (st?.bestReturnPct ?? null)}
                  frac={2}
                  absentWhole={1}
                  sign={retSign(st?.bestReturnPct)}
                  unit="%"
                  size={STAT_PX}
                  tone={pctTone(st?.bestReturnPct)}
                />
              </Stat>
              <Stat
                k="Copied volume"
                sub={st && !blank ? <NumText text={`${fmtInt(st.takes)} copies`} size={11} /> : undefined}
              >
                <Money v={blank ? null : (st?.followersVolumeUsd ?? null)} />
              </Stat>
            </dl>
          </section>

          <section>
            <SectionHead idx="R" title="Every settled call" right={<span>wins up · losses down</span>} />
            <div className="mt-6">
              <ReturnsChart calls={calls} loading={!detail.data} />
            </div>
          </section>
        </div>

        <div className="min-w-0 lg:col-span-5">
          <div className="lg:sticky lg:top-[84px]">
            <Printer printKey={wallet} duration={1.6} delay={0.1}>
              <Statement wallet={wallet} stats={st} calls={calls} loading={loading} />
            </Printer>
          </div>
        </div>
      </div>

      <section className="pt-16">
        <SectionHead idx="C" title={detail.data ? `Receipts · ${fmtInt(calls.length)}` : "Receipts"} />
        {!detail.data ? (
          <LoadingSlot variant="cards" count={4} label="Loading this caller’s receipts" className="mt-8" />
        ) : calls.length === 0 ? (
          <EmptyReceipt
            className="mt-8"
            line="This wallet hasn’t called anything yet."
            head="Statement · no entries"
            cta={mine ? { label: "Post your first call", href: "/new", icon: "stamp" } : undefined}
          />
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
