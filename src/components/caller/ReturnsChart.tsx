"use client";

import { useCallback, useEffect, useId, useState, type KeyboardEvent } from "react";
import { NumText } from "@/components/call/NumText";
import { CHART_KEYSHORTCUTS, chartKeyStep } from "@/components/ui/chartKeys";
import { DotoNum } from "@/design/DotoNum";
import { marketLabel } from "@/lib/client/format";
import { closedFlat, FLAT_HOW, FLAT_WORD, fmtRet, retSign } from "@/lib/flat";
import type { CallView } from "@/lib/types";
import { s } from "./styles";

// The record as a barcode strip (DESIGN §8.2 `caller/ReturnsChart`): one 3 px bar
// per settled call at a 6 px pitch, oldest → newest, wins up in --r-long and
// losses down in --r-short from a 1.5 px --r-violet baseline. Polarity is carried
// by position as well as ink, so colour is never the only channel. The rest of
// the strip is unprinted: a dot at every pitch the record has not reached yet.
// Past the strip's capacity only the most recent calls that fit are printed
// (ERRATA 2026-12-04 05:36 (7)), and the caption says how many of how many.

const H = 180;
const PITCH = 6;
const BAR = 3;
const L = 52;
const R = 8;
/** Below this printed width, OLDEST and NEWEST cannot both sit under the bars. */
const BRACKET_MIN = 150;
/** The least room between two axis labels, in px (11 px type on a 14 px line, plus air). */
const TICK_GAP = 18;
const NICE = [1, 2, 5, 10, 20, 25, 50];

/**
 * The axis step for a record whose largest return is `maxAbs` %, chosen from the room (r18,
 * ART18-06): each half of the plot holds at most floor((H/2 − 8) / TICK_GAP) labels, so labels
 * stay TICK_GAP px apart however large a return is. It was capped at 10 %, and a ±99.99 % record
 * printed 19 labels over each other in 180 px.
 */
export function returnTick(maxAbs: number, h = H): number {
  const per = Math.max(1, Math.floor((h / 2 - 8) / TICK_GAP));
  const raw = Math.max(maxAbs, 1) / per;
  for (let mag = 1; ; mag *= 10) for (const n of NICE) if (n * mag >= raw) return n * mag;
}

/** The sentence a bar reads as, for the live readout and nothing else. */
const barWords = (c: CallView) =>
  `${marketLabel(c.market)} ${c.dir}, ${fmtRet(c.returnPct)}, ${
    c.status === "target" ? "target hit" : c.status === "stopped" ? "stopped out" : closedFlat(c) ? FLAT_HOW : "expired"
  }`;

/** The slip's status word for a bar (the stamp's words, ERRATA 2026-12-07 16:31: a flat close is never "Expired"). */
const barStatus = (c: CallView) =>
  c.status === "target" ? "Target hit" : c.status === "stopped" ? "Stopped" : closedFlat(c) ? FLAT_WORD : "Expired";

export function ReturnsChart({ calls, loading = false }: { calls: CallView[]; loading?: boolean }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const hintId = useId();
  // measured as the strip attaches (in the commit), so the first paint is
  // already at the column's width; the observer follows it after that
  const ref = useCallback((node: HTMLDivElement | null) => {
    setEl(node);
    if (node) setW(Math.max(280, Math.round(node.getBoundingClientRect().width)));
  }, []);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  const rows = calls
    .filter((c) => c.returnPct != null && (c.status === "target" || c.status === "stopped" || c.status === "closed"))
    .sort((a, b) => (a.exitAt ?? a.createdAt).localeCompare(b.exitAt ?? b.createdAt));

  if (rows.length === 0 && loading) {
    // still fetching: the bare unprinted strip, no claim about the record yet
    return (
      <div ref={ref} className={s.barsEmpty} role="status" aria-busy="true">
        <span className="sr-only">Loading settled calls…</span>
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div ref={ref} className={s.barsEmpty}>
        <p>Settled calls will chart here, wins up and losses down.</p>
      </div>
    );
  }

  const maxAbs = Math.max(1, ...rows.map((c) => Math.abs(c.returnPct!)));
  const plotW = w - L - R;
  const capacity = Math.max(1, Math.floor(plotW / PITCH));
  // past capacity, the oldest calls scroll off the left of the strip
  const shown = rows.slice(-capacity);
  const clipped = rows.length - shown.length;
  const mid = H / 2;
  const scale = (H / 2 - 8) / maxAbs;
  const tick = returnTick(maxAbs);
  const ticks: number[] = [];
  for (let v = -Math.floor(maxAbs / tick) * tick; v <= maxAbs; v += tick) if (v !== 0) ticks.push(v);
  const xAt = (i: number) => L + i * PITCH + (PITCH - BAR) / 2;
  const hv = hover != null ? shown[hover] : null;
  const lastX = xAt(shown.length - 1) + BAR;
  // One tab stop for the whole strip (r18, A18-08): every bar was its own, dozens of stops for an
  // active caller. The arrows walk the bars (Home / End to the ends, Esc lets go), and the slip and
  // the readout below follow; the statement beside the chart carries the same rows.
  // The same keys as the receipt's price chart on /c (ui/chartKeys).
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const next = chartKeyStep(e.key, hover, shown.length);
    if (next === undefined) return;
    if (next !== null) e.preventDefault();
    setHover(next);
  };

  return (
    <div ref={ref} className={s.bars}>
      <svg
        width={w}
        height={H}
        // a group, not an img: an img's children are presentational, and this one is a control
        role="group"
        aria-roledescription="chart"
        aria-label={
          clipped > 0
            ? `Returns of the last ${shown.length} of ${rows.length} settled calls`
            : `Returns of ${rows.length} settled calls`
        }
        aria-describedby={hintId}
        aria-keyshortcuts={CHART_KEYSHORTCUTS}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        className={`block ${s.barsSvg}`}
      >
        {ticks.map((v) => (
          <line key={v} x1={L} x2={w - R} y1={mid - v * scale} y2={mid - v * scale} stroke="var(--r-dot)" strokeDasharray="1 4" />
        ))}
        {/* the unprinted rest of the strip */}
        {Array.from({ length: Math.max(0, capacity - shown.length) }, (_, k) => (
          <rect key={`u${k}`} x={xAt(shown.length + k)} y={mid - 1.5} width={3} height={3} fill="var(--r-dot)" />
        ))}
        {shown.map((c, i) => {
          const v = c.returnPct!;
          const h = Math.max(2, Math.abs(v) * scale);
          const up = v >= 0;
          return (
            <g key={c.id} opacity={hover == null || hover === i ? 1 : 0.4}>
              {v === 0 ? (
                // a flat call is neither a win nor a loss: an ink tick across the line, not a green
                // 2 px bar above it (ERRATA 2026-12-07 16:31)
                <rect x={xAt(i)} y={mid - 3} width={BAR} height={6} fill="var(--r-ink)" />
              ) : (
                <rect x={xAt(i)} y={up ? mid - h : mid} width={BAR} height={h} fill={up ? "var(--r-long)" : "var(--r-short)"} />
              )}
              <rect
                x={L + i * PITCH}
                y={0}
                width={PITCH}
                height={H}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              />
            </g>
          );
        })}
        <line x1={L} x2={L + shown.length * PITCH} y1={mid} y2={mid} stroke="var(--r-violet)" strokeWidth={1.5} />
        <line x1={L} x2={L} y1={4} y2={H - 4} stroke="var(--r-ink)" strokeWidth={1} />
      </svg>
      {ticks.map((v) => (
        <span key={`t${v}`} className={s.axis} style={{ left: L, top: mid - v * scale }} aria-hidden="true">
          <DotoNum value={v} frac={0} sign="always" unit="%" size={11} tone="ink-3" burn={false} />
        </span>
      ))}
      <span className={s.axis} style={{ left: L, top: mid }} aria-hidden="true">
        <DotoNum value={0} frac={0} unit="%" size={11} tone="violet" burn={false} />
      </span>
      {lastX - L >= BRACKET_MIN ? (
        // the caption brackets the printed bars only, never the unprinted dots
        <div className={s.barsFoot} style={{ paddingLeft: L, width: lastX }}>
          {clipped > 0 ? <NumText text={`LAST ${shown.length} OF ${rows.length}`} size={11} /> : <span>OLDEST</span>}
          <span>NEWEST</span>
        </div>
      ) : (
        <div className={s.barsFoot} style={{ paddingLeft: L }}>
          <NumText
            text={rows.length === 1 ? "1 SETTLED" : `${rows.length} SETTLED · OLDEST → NEWEST`}
            size={11}
          />
        </div>
      )}
      <span id={hintId} className="sr-only">
        Left and right arrows step through the calls, oldest to newest, Home and End go to the first
        and the last, Escape lets go; each one is read out below.
      </span>
      {/* mounted from the first frame, so a reader announces the first step too (a status region
          inserted with its text already in it often is not) */}
      <span className="sr-only" role="status">
        {hv ? barWords(hv) : ""}
      </span>
      {hv && hover != null && (
        <div className={s.slip} style={{ left: Math.min(Math.max(xAt(hover) - 88, 0), w - 176) }}>
          <DotoNum
            value={hv.returnPct ?? null}
            frac={2}
            sign={retSign(hv.returnPct)}
            unit="%"
            size={20}
            burn={false}
            tone={hv.returnPct === 0 ? "ink" : hv.returnPct! > 0 ? "long" : "short"}
          />
          <p className="mt-1">
            {hv.dir === "long" ? "LONG ▲" : "SHORT ▼"} {marketLabel(hv.market)}
          </p>
          <p className="label mt-1.5">{barStatus(hv)}</p>
        </div>
      )}
    </div>
  );
}
