"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DotoNum, groupsFrom1000 } from "@/design/DotoNum";
import { Glyph } from "@/design/glyphs/Glyph";
import { stampRotation } from "@/design/StampMark";
import {
  directionalPct,
  fmtDuration,
  fmtHorizon,
  fmtUtc,
  fmtUtcShort,
  marketLabel,
  rewardRisk,
  shortAddr,
} from "@/lib/client/format";
import { useNow } from "@/lib/client/useApi";
import { closedFlat, levelPast } from "@/lib/flat";
import { Barcode } from "./Barcode";
import { isSettled, type ReceiptData } from "./model";
import { IntNum, PctNum, PriceNum } from "./nums";
import { siteUrl } from "@/lib/site";
import { QR } from "./QR";
import { Stamp, stampFor } from "./Stamp";
import "./receipt.css";

/**
 * receipt/Receipt.tsx — the printed thermal receipt (DESIGN §8.2). Owner `app2`.
 *
 * The hero object of the app: the feed, the call page, the order pad and the
 * OG card all show it. `--r-paper-hi` thermal stock, one print ink, a
 * dot-matrix header, dotted leaders, serrated cutter edges, and every numeral
 * through `DotoNum`. The settled stamp lands in its own dashed OUTCOME zone on
 * the full slip and replaces the status text on the compact one (§7.12), so a
 * stamp never sits on type. DEMO / SPECIMEN overprint in violet at overprint
 * strength, never red (ERRATA 2026-12-04 03:54), struck into the barcode so it
 * never lies over a number (ERRATA 2026-12-04 14:55; `BarcodeStrip`).
 *
 * Markup only: every value is computed exactly as it was before the re-skin.
 */

function Row({ k, v, strong = false, className = "" }: { k: ReactNode; v: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={`rc-row ${className}`}>
      <span className="rc-k">{k}</span>
      <span className="rc-lead" aria-hidden="true" />
      <span className="rc-v" data-strong={strong || undefined}>
        {v}
      </span>
    </div>
  );
}

/** The line under a seeded demo row's barcode, where a live slip prints its signature (app8). */
export const SEEDED_SIG_LINE = "NO SIGNATURE · SEEDED ROW";
/** A seeded demo row's entry key: the seed set it, no mark was read at a stamp (18:15). */
export const SEEDED_ENTRY_KEY = "Entry · seeded";
/** A seeded demo row's line under SCAN TO OPEN: the QR opens the page, there is nothing to verify. */
export const SEEDED_SCAN_LINE = "Seeded demo data, not on chain.";

function useOrigin() {
  // the deploy's origin (lib/site: NEXT_PUBLIC_SITE_URL, then Vercel's), never a guessed domain (HON-04)
  const [o, setO] = useState(siteUrl);
  useEffect(() => {
    const t = setTimeout(() => setO(window.location.origin), 0);
    return () => clearTimeout(t);
  }, []);
  return o;
}

function pctTo(entry: number | null, level: number | null) {
  if (entry == null || level == null || entry === 0) return null;
  return ((level - entry) / entry) * 100;
}

/** The direction, reverse-printed in its own ink (the one place, with the return, that green and red appear). */
export function SideTag({ dir }: { dir: ReceiptData["dir"] }) {
  const long = dir === "long";
  return (
    <span className="rc-side" data-dir={dir}>
      {long ? "Long" : "Short"}
      <svg viewBox="0 0 8 8" aria-hidden="true">
        <path d={long ? "M4 0.6 7.6 7.2H0.4Z" : "M4 7.4 0.4 0.8h7.2Z"} fill="currentColor" />
      </svg>
    </span>
  );
}

/**
 * The barcode, and the DEMO / SPECIMEN overprint struck INTO it.
 *
 * The overprint is violet at ~30 %, struck like a stamp (ERRATA 03:54), and it
 * never lies over a number (ERRATA 2026-12-04 14:55). It used to be centred on
 * the whole slip, which put it across TARGET and STOP on every feed card and
 * across MARK NOW and the note on the /c receipt. It now sits where the slip
 * would scan: the bars part round it, so a demo receipt reads as one that
 * does not scan, and the only thing under the stamp is blank paper. The gap's
 * half-width is `--rc-gap` (receipt.css), per size and word.
 */
export function BarcodeStrip({
  value,
  height,
  over,
  size,
  label,
  className = "",
}: {
  value: string;
  height: number;
  over: "demo" | "specimen" | null;
  size: "sm" | "md";
  /** What a screen reader hears for the mark; a receipt's own words by default. */
  label?: string;
  className?: string;
}) {
  return (
    <div className={`rc-code ${className}`} data-over={over ?? undefined} data-size={size}>
      <Barcode value={value} height={height} className="rc-barcode" />
      {over && (
        <>
          <span className="sr-only">
            {label ?? (over === "specimen" ? "Specimen: a sample receipt." : "Demo data: not a real call.")}
          </span>
          <span className="rc-over-mark" aria-hidden="true">
            {over === "specimen" ? "Specimen" : "Demo"}
          </span>
        </>
      )}
    </div>
  );
}

const overOf = (r: ReceiptData) => (r.specimen ? "specimen" : r.demo ? "demo" : null);

export function Receipt({
  data: r,
  variant = "full",
  stampDelay = null,
  className = "",
  markReading = false,
  serverNow,
}: {
  data: ReceiptData;
  variant?: "full" | "compact";
  /**
   * An open receipt whose live mark is still being read (the /c page's first paint, r19): its MARK
   * NOW and RETURN print the dashes, and a screen reader hears "reading", never "none" or
   * "unavailable" (which would be a claim about Phoenix).
   */
  markReading?: boolean;
  /**
   * The server's clock when it read this call (the /c page, r19 polish): TIME LEFT prints from it
   * until this browser's clock ticks, so a past-horizon receipt reads SETTLING from the first paint
   * instead of "…". Omitted everywhere else (home hero, feed, /new), which keep the "…".
   */
  serverNow?: number;
  /** seconds until the stamp lands (animated); null = already stamped */
  stampDelay?: number | null;
  className?: string;
}) {
  const now = useNow(1000);
  const origin = useOrigin();
  const settled = isSettled(r.status);
  const draft = r.status === "draft";
  const pending = r.status === "pending";
  const stamp = stampFor(r);
  const ret =
    r.returnPct ?? (settled ? directionalPct(r.entry, r.exitPrice, r.dir) : directionalPct(r.entry, r.markPrice, r.dir));
  const rr = rewardRisk(r.entry, r.tp, r.sl);
  // a level at or past the entry, on its wrong side (a flat close's usual cause): one leg points the
  // wrong way, so there is no reward : risk to print, only that (r21 polish: it printed 0.08 R)
  const past = levelPast(r) != null;
  const clock = now ?? serverNow ?? null;
  const left = r.expiresAt && clock != null ? new Date(r.expiresAt).getTime() - clock : null;
  const url = r.id ? `${origin.replace(/\/$/, "")}/c/${r.id}` : origin;
  // §7.12: the same receipt always stamps at the same angle.
  const angle = stampRotation(r.id ?? undefined);
  // A seeded demo row is OPEN, never "live", and takes no highlighter: the pen marks a reader's
  // emphasis on live activity, and nothing about a seeded row is live (app8, ERRATA 2026-12-04 22:20).
  const hl = !r.demo && ret != null && ret > 0 ? "hl" : "";
  const openWord = r.demo ? "Open" : "Live";

  if (variant === "compact") {
    const status = settled
      ? r.status === "target"
        ? "HIT TARGET"
        : r.status === "stopped"
          ? "HIT STOP"
          : closedFlat(r)
            ? "FLAT AT ENTRY"
            : "EXPIRED"
      : left != null
        ? left > 0
          ? `${fmtDuration(left)} LEFT`
          : "SETTLING"
        : " ";
    return (
      <div className={`rc rc--compact ${className}`} data-variant="compact" data-status={r.status}>
        <div className="rc-c-top">
          <span>
            RCPT <span className="rc-id">{r.id ?? "DRAFT"}</span>
          </span>
          <span>{fmtUtcShort(r.createdAt)}</span>
        </div>
        <div className="rc-c-mkt">
          <span className="rc-doto-cmkt">{marketLabel(r.market)}</span>
          <span className="rc-c-tags">
            <span>{fmtHorizon(r.horizonSecs)}</span>
            <SideTag dir={r.dir} />
          </span>
        </div>
        <div className="rc-rule" aria-hidden="true" />
        <div className="rc-c-lv">
          <div>
            <span className="rc-label">Entry</span>
            <span style={{ fontWeight: 600 }}>{pending ? "…" : <PriceNum p={r.entry} size={12} />}</span>
          </div>
          <div>
            <span className="rc-label">Target</span>
            <PriceNum p={r.tp} size={12} />
          </div>
          <div>
            <span className="rc-label">Stop</span>
            <PriceNum p={r.sl} size={12} />
          </div>
        </div>
        <div className="rc-rule" aria-hidden="true" />
        <div className="rc-c-ret">
          <div>
            <span className="rc-label">{settled ? "Final" : openWord} · unlevered</span>
            <span className="rc-big">
              <span className={hl}>
                <PctNum x={ret} size={30} />
              </span>
            </span>
          </div>
          {settled && stamp ? (
            // §7.12: on a settled feed card the stamp REPLACES the status text.
            <span className="rc-c-stamp">
              {/* The stamp is the picture of the status; the sr-only line is its one reading (A11Y-16). */}
              <span className="block" aria-hidden="true">
                <Stamp spec={{ ...stamp, sub: undefined }} size={17} rotate={angle} delay={stampDelay} />
              </span>
              <span className="sr-only">{status}</span>
            </span>
          ) : (
            <div className="rc-c-status">
              <div>{fmtHorizon(r.horizonSecs)} call</div>
              <div>{status}</div>
            </div>
          )}
        </div>
        <BarcodeStrip value={r.sig ?? r.id ?? ""} height={16} over={overOf(r)} size="sm" className="rc-c-barcode" />
      </div>
    );
  }

  return (
    <div className={`rc rc--full ${className}`} data-variant="full" data-status={r.status}>
      {draft && (
        <div className="rc-over" aria-hidden="true">
          <span className="rc-over-draft" />
        </div>
      )}

      {/* header: the house glyph over a dot-matrix wordmark */}
      <header className="rc-head">
        <span className="rc-logo" aria-hidden="true">
          <Glyph name="logo" size={22} />
        </span>
        <div className="rc-brand-wrap">
          <span className="rc-doto-brand">RECEIPTS</span>
        </div>
        {/* Two unbreakable halves: where the slip is narrow (the /c column at
            1024, a 360 phone) the line breaks after the dot, never before a
            one-word "SOLANA". */}
        {r.demo ? (
          // A seeded demo row makes no chain claim anywhere on the slip (app8): the seed wrote it
          // straight into this site's database, as /c's checks and /u's statement say. Two set
          // lines, as /u's statement prints it: no slip width leaves a dot hanging at a line end.
          <div className="rc-sub">
            <span className="rc-nowrap">Trade call ·</span> <span className="rc-nowrap">seeded demo</span>
            <br />
            <span className="rc-nowrap">not on chain</span>
          </div>
        ) : (
          <div className="rc-sub">
            <span className="rc-nowrap">Trade call ·</span> <span className="rc-nowrap">stamped on Solana</span>
          </div>
        )}
        {/* A seeded entry was chosen by the seed inside a Phoenix candle, never read at a stamp:
            its slip names no pricing source (ERRATA 2026-12-04 18:15, 2026-12-05 09:15). */}
        {r.demo ? null : <div className="rc-sub">Priced by Phoenix perps</div>}
      </header>
      <div className="rc-rule rc-rule--dbl" aria-hidden="true" />

      <Row k="Call no." v={r.id ?? "— — — —"} strong />
      <Row k="Date" v={draft ? "NOT YET STAMPED" : fmtUtc(r.createdAt)} />
      {/* a seeded row's slot is the seed's own counter, not a Solana slot: the absent dash */}
      <Row k="Slot" v={r.slot && !r.demo ? <IntNum n={r.slot} /> : "—"} />
      <Row k="Caller" v={shortAddr(r.caller, 5)} />

      <div className="rc-rule" aria-hidden="true" />

      <div className="rc-market">
        <div className="rc-doto-mkt">{marketLabel(r.market)}</div>
        <div className="rc-meta">
          <SideTag dir={r.dir} />
          <span>{fmtHorizon(r.horizonSecs)} horizon</span>
        </div>
      </div>

      <div className="rc-rule" aria-hidden="true" />

      <Row
        k={draft ? "Entry ≈ live mark" : r.demo ? SEEDED_ENTRY_KEY : "Entry @ mark"}
        v={
          pending ? (
            <span>
              PRICING<span className="animate-blink">_</span>
            </span>
          ) : (
            <PriceNum p={r.entry} />
          )
        }
        strong
      />
      <Row
        k="Target"
        v={
          r.tp == null ? (
            "NONE"
          ) : (
            <>
              <PriceNum p={r.tp} />
              <span className="rc-aside">
                (<PctNum x={pctTo(r.entry, r.tp)} frac={1} tone="ink-3" />)
              </span>
            </>
          )
        }
      />
      <Row
        k="Stop"
        v={
          r.sl == null ? (
            "NONE"
          ) : (
            <>
              <PriceNum p={r.sl} />
              <span className="rc-aside">
                (<PctNum x={pctTo(r.entry, r.sl)} frac={1} tone="ink-3" />)
              </span>
            </>
          )
        }
      />
      {past ? (
        <Row
          k="Reward : risk"
          v={
            <>
              <span aria-hidden="true">—</span>
              <span className="rc-aside">levels past entry</span>
            </>
          }
        />
      ) : (
        rr != null && (
          <Row
            k="Reward : risk"
            v={
              <>
                <DotoNum value={rr} frac={2} size={12} /> R
              </>
            }
          />
        )
      )}
      <Row k="Expires" v={r.expiresAt ? fmtUtcShort(r.expiresAt) : `+${fmtHorizon(r.horizonSecs)} AFTER STAMP`} />

      {r.note && (
        <>
          <div className="rc-rule" aria-hidden="true" />
          <div className="rc-label">Note from caller</div>
          <p className="rc-note">“{r.note}”</p>
        </>
      )}

      {!draft && (
        <>
          <div className="rc-rule" aria-hidden="true" />
          {settled ? (
            <Row k="Exit" v={<PriceNum p={r.exitPrice} />} strong />
          ) : (
            <Row k="Mark now" v={pending ? "—" : <PriceNum p={r.markPrice} label={markReading ? "reading Phoenix mark" : undefined} />} />
          )}
          {settled && r.exitAt && <Row k="Settled" v={fmtUtcShort(r.exitAt)} />}
          {!settled && !pending && (
            <Row k="Time left" v={left == null ? "…" : left > 0 ? fmtDuration(left) : "SETTLING"} />
          )}

          <div className="rc-return">
            <div className="rc-label">Return · unlevered · {settled ? "final" : openWord.toLowerCase()}</div>
            <span className="rc-big">
              {pending ? (
                <DotoNum value={null} absentWhole={1} frac={2} unit="%" size={44} label="pricing" />
              ) : (
                <span className={hl}>
                  <PctNum x={ret} size={44} label={markReading ? "reading" : undefined} />
                </span>
              )}
            </span>
          </div>

          {/* §7.12: the OUTCOME zone, reserved so the stamp never lands on type */}
          <div className="rc-zone">
            <span className="rc-zone-cap" aria-hidden="true">
              {settled ? "Outcome" : "Status"}
            </span>
            {stamp && !pending ? (
              // 22 px in both states: the `sm` form's speckle-sm mask keeps the
              // letters whole, where the full mask ate a 28 px stamp to noise
              // (checker, ERRATA 2026-12-03 19:00 polish round).
              <Stamp spec={stamp} size={22} rotate={angle} delay={stampDelay} />
            ) : (
              <span className="rc-zone-wait">Awaiting the mark</span>
            )}
          </div>

          {(r.takes > 0 || r.takersVolumeUsd > 0) && (
            <>
              <div className="rc-rule" aria-hidden="true" />
              <Row
                k="Copied by"
                v={
                  <>
                    <IntNum n={r.takes} /> TRADER{r.takes === 1 ? "" : "S"}
                  </>
                }
              />
              <Row
                k="Follower volume"
                v={
                  <>
                    ${/* the same `$470.00` fmtUsd printed, the digits through DotoNum */}
                    <DotoNum value={r.takersVolumeUsd} frac={2} group={groupsFrom1000(r.takersVolumeUsd, 2)} size={12} />
                  </>
                }
              />
            </>
          )}
        </>
      )}

      <div className="rc-rule rc-rule--dbl" aria-hidden="true" />

      {draft ? (
        <div className="rc-draft-foot">
          Sign to stamp this call.
          <br />
          Entry locks at the Phoenix mark
          <br />
          when your transaction confirms.
        </div>
      ) : (
        <>
          <BarcodeStrip value={r.sig ?? r.id ?? ""} height={38} over={overOf(r)} size="md" />
          <div className="rc-sig">{r.demo ? SEEDED_SIG_LINE : (r.sig ?? "SIGNATURE PENDING")}</div>
          <div className="rc-verify">
            <QR value={url} size={72} className="shrink-0" />
            <div className="rc-verify-t">
              <strong>{r.demo ? "SCAN TO OPEN" : "SCAN TO VERIFY"}</strong>
              {/* The id never breaks (ART-17): the line may break only before it, at <wbr>. */}
              <div className="rc-url">
                {r.id ? (
                  <>
                    {origin.replace(/^https?:\/\//, "").replace(/\/$/, "")}/c/
                    <wbr />
                    <span className="rc-url-id">{r.id}</span>
                  </>
                ) : (
                  url.replace(/^https?:\/\//, "")
                )}
              </div>
              <div
                className="rc-label"
                // balanced, so the seeded line never leaves "CHAIN." alone on its second line
                style={{ marginTop: 4, letterSpacing: "0.06em", textWrap: r.demo ? "balance" : undefined }}
              >
                {r.demo ? SEEDED_SCAN_LINE : "Check it on Solana, not on our word."}
              </div>
            </div>
          </div>
        </>
      )}

      <div className="rc-small">
        No edits · no deletes · NFA
        <span>* * * thank you * * *</span>
      </div>
    </div>
  );
}
