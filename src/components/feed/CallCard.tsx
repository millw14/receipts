"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { fromCall, isSettled } from "@/components/receipt/model";
import { IntNum, PctNum, PriceNum } from "@/components/receipt/nums";
import { Receipt, SideTag } from "@/components/receipt/Receipt";
import { Stamp, stampFor } from "@/components/receipt/Stamp";
import { Glyph } from "@/components/ui/Glyph";
import { stampRotation } from "@/design/StampMark";
import { directionalPct, marketLabel, shortAddr, timeAgo } from "@/lib/client/format";
import type { CallView } from "@/lib/types";
import "./feed.css";

/**
 * feed/CallCard.tsx (DESIGN §8.2). Owner `app3`.
 *
 * `CallCard` — the compact receipt, rotated ±0.8° from the id hash, `--r-sh-2`
 * (the slip's own drop shadow), and the carbon-slip hover: a `--r-carbon`
 * under-ply that slides 4 px out in 0.2 s on `pen`. `CallRow` — the Ledger
 * view's 44 px row: time · caller · market · side tag · entry · now/exit · PnL
 * (DotoNum, stamp ink) · mini stamp · copies. Both open `/c/{id}` and the
 * caller's seal opens `/u/{wallet}`, as before.
 */

function tilt(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 17) - 8) / 10; // −0.8° … +0.8°
}

export function CallCard({ call, now }: { call: CallView; now: number | null }) {
  return (
    <article className="cc">
      {/* No aria-label: the printed slip names the link, so a screen reader hears what the eye
          reads, DEMO, the stamp and the return included (A11Y-03, WCAG 2.5.3 Label in Name). */}
      <Link href={`/c/${call.id}`} className="cc-link">
        <div className="cc-paper" style={{ "--cc-tilt": `${tilt(call.id)}deg` } as CSSProperties}>
          <span className="cc-ply" aria-hidden="true" />
          <Receipt data={fromCall(call)} variant="compact" />
        </div>
      </Link>
      <div className="cc-foot">
        <Link href={`/u/${call.caller}`} className="cc-who r-hit">
          <Glyph seed={call.caller} size={18} />
          <span>{shortAddr(call.caller)}</span>
        </Link>
        <span className="label shrink-0">{now ? timeAgo(call.createdAt, now) : ""}</span>
      </div>
    </article>
  );
}

/** The Ledger view's row. The market link covers the row; the caller link sits above it. */
export function CallRow({ call: c, now }: { call: CallView; now: number | null }) {
  const settled = isSettled(c.status);
  const at = settled ? c.exitPrice : c.markPrice;
  // The same number the card prints: the API's return, else the receipt's own fallback.
  const ret = c.returnPct ?? directionalPct(c.entry, at, c.dir);
  const stamp = stampFor(fromCall(c));
  return (
    <tr className="fl-row" data-status={c.status}>
      <td className="fl-time">{now ? timeAgo(c.createdAt, now) : ""}</td>
      <td>
        <Link href={`/u/${c.caller}`} className="fl-who r-hit">
          <Glyph seed={c.caller} size={18} />
          <span>{shortAddr(c.caller)}</span>
        </Link>
        {/* DEMO rides with the caller, in the row's first view: below 768 the ledger scrolls
            sideways under its pinned PnL, and the market column is already out of sight (app8). */}
        {c.demo && (
          <>
            <span className="fl-demo" aria-hidden="true">
              DEMO
            </span>
            <span className="sr-only">Demo data: not a real call.</span>
          </>
        )}
      </td>
      <td>
        <Link
          href={`/c/${c.id}`}
          className="fl-mkt"
          // starts with the words it shows (WCAG 2.5.3), then says whose call it is (A11Y-03)
          aria-label={`${marketLabel(c.market)} · ${c.dir} call by ${shortAddr(c.caller)}`}
        >
          <span className="fl-doto-mkt">{marketLabel(c.market)}</span>
        </Link>
      </td>
      <td>
        <SideTag dir={c.dir} />
      </td>
      <td data-num>
        <PriceNum p={c.entry} size={12} />
      </td>
      <td data-num>
        <PriceNum p={at} size={12} />
      </td>
      <td data-num className="fl-pnl">
        <PctNum x={ret} size={18} />
      </td>
      <td>
        {stamp ? (
          <span className="fl-stamp">
            <Stamp spec={{ ...stamp, sub: undefined }} size={11} rotate={stampRotation(c.id) / 2} />
          </span>
        ) : (
          <span className="fl-pending">{c.status === "pending" ? "Pending" : c.status}</span>
        )}
      </td>
      <td data-num>
        <IntNum n={c.takes} />
      </td>
    </tr>
  );
}

/** A blank slip the size of a compact receipt (kept for any caller that still mounts it). */
export function CallCardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="r-skel-card" style={{ height: 218 }}>
        <span className="r-skel-bar" data-w="m" />
        <span className="r-skel-bar" data-w="s" />
        <span className="r-skel-rule" />
        <span className="r-skel-bar" data-h="big" />
        <span className="r-skel-bar" data-w="l" />
      </div>
      <div className="mt-4 h-2 w-2/3 bg-r-paper-lo" />
    </div>
  );
}
