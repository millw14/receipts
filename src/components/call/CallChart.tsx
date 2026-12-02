"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { directionalPct, fmtPct, fmtPrice, priceDecimals } from "@/lib/client/format";
import type { Bar, CallView } from "@/lib/types";

// Mark price since the call was stamped. One series (the mark), drawn as a
// 2px close line over a 10% high–low wash (first-touch scoring uses wicks, so
// wicks are shown). Entry / target / stop are reference rails labelled in text
// tokens with a coloured key. Crosshair + tooltip on hover and arrow keys.

const PLOT_H = 300;
const AXIS_H = 26;
const M = { l: 60, r: 104, t: 14 };

type Bucket = { t: number; o: number; h: number; l: number; c: number };

function bucketize(bars: Bar[], n: number): Bucket[] {
  if (bars.length <= n) return bars.map((b) => ({ ...b }));
  const size = Math.ceil(bars.length / n);
  const out: Bucket[] = [];
  for (let i = 0; i < bars.length; i += size) {
    const chunk = bars.slice(i, i + size);
    out.push({
      t: chunk[0].t,
      o: chunk[0].o,
      h: Math.max(...chunk.map((b) => b.h)),
      l: Math.min(...chunk.map((b) => b.l)),
      c: chunk[chunk.length - 1].c,
    });
  }
  return out;
}

function niceStep(range: number, target = 5) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
function timeLabel(ms: number, spanMs: number) {
  const d = new Date(ms);
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  if (spanMs > 36 * 3600_000) return `${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${hm}`;
  return hm;
}

export function CallChart({ call, bars, now }: { call: CallView; bars: Bar[]; now: number | null }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const settled = call.status === "target" || call.status === "stopped" || call.status === "closed";
  const t0 = new Date(call.createdAt).getTime();
  const tExp = new Date(call.expiresAt).getTime();
  const sorted = useMemo(() => [...bars].filter((b) => b.t >= t0 - 60_000).sort((a, b) => a.t - b.t), [bars, t0]);
  const plotW = w - M.l - M.r;
  const data = useMemo(() => bucketize(sorted, Math.max(40, Math.floor(plotW / 2))), [sorted, plotW]);

  const lastT = data.length ? data[data.length - 1].t + 60_000 : now ?? t0;
  const tExit = call.exitAt ? new Date(call.exitAt).getTime() : null;
  const t1 = settled
    ? Math.max(tExit ?? lastT, lastT)
    : Math.min(tExp, Math.max(lastT + Math.max((lastT - t0) * 0.35, 20 * 60_000), t0 + 30 * 60_000));
  const showExpiry = !settled && tExp <= t1 + 1;

  const levels = [call.entry, call.tp, call.sl, call.markPrice, call.exitPrice].filter((x): x is number => x != null);
  const lo = Math.min(...data.map((d) => d.l), ...levels);
  const hi = Math.max(...data.map((d) => d.h), ...levels);
  const padY = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.1;
  const y0 = lo - padY;
  const y1 = hi + padY;

  const x = (t: number) => M.l + ((t - t0) / Math.max(1, t1 - t0)) * plotW;
  const y = (v: number) => M.t + (1 - (v - y0) / (y1 - y0)) * PLOT_H;

  const step = niceStep(y1 - y0);
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(+v.toPrecision(12));
  const dp = Math.min(priceDecimals(call.entry ?? hi), Math.max(0, -Math.floor(Math.log10(step)) + 1));

  const span = t1 - t0;
  const xTicks = Array.from({ length: 5 }, (_, i) => t0 + (span * i) / 4);

  const line = data.map((d, i) => `${i ? "L" : "M"}${x(d.t + 30_000).toFixed(1)} ${y(d.c).toFixed(1)}`).join(" ");
  const band =
    data.length > 1
      ? data.map((d, i) => `${i ? "L" : "M"}${x(d.t + 30_000).toFixed(1)} ${y(d.h).toFixed(1)}`).join(" ") +
        " " +
        [...data]
          .reverse()
          .map((d) => `L${x(d.t + 30_000).toFixed(1)} ${y(d.l).toFixed(1)}`)
          .join(" ") +
        " Z"
      : "";

  const last = data[data.length - 1];
  const endPrice = settled ? call.exitPrice : call.markPrice ?? last?.c ?? null;
  const endT = settled ? tExit ?? lastT : lastT;

  // rails: [value, label, key colour, dashed]
  const rails: [number, string, string, boolean][] = [];
  if (call.tp != null) rails.push([call.tp, "TARGET", "var(--color-long)", true]);
  if (call.entry != null) rails.push([call.entry, "ENTRY", "var(--color-bone-3)", false]);
  if (call.sl != null) rails.push([call.sl, "STOP", "var(--color-short)", true]);
  // de-collide right-edge labels (min 26px apart), keep their order
  const labelY = rails.map((r) => y(r[0]));
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < labelY.length; i++) {
      if (labelY[i] - labelY[i - 1] < 26) labelY[i] = labelY[i - 1] + 26;
    }
  }

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    if (!data.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const t = t0 + (px / r.width) * (t1 - t0);
    let best = 0;
    let bd = Infinity;
    data.forEach((d, i) => {
      const dd = Math.abs(d.t + 30_000 - t);
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    });
    setHover(best);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!data.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const d = e.key === "ArrowRight" ? 1 : -1;
      setHover((h) => Math.min(data.length - 1, Math.max(0, (h ?? data.length - 1) + d * (e.shiftKey ? 10 : 1))));
    } else if (e.key === "Escape") setHover(null);
  };

  const hv = hover != null ? data[hover] : null;
  const hvRet = hv ? directionalPct(call.entry, hv.c, call.dir) : null;
  const tipLeft = hv ? Math.min(Math.max(x(hv.t + 30_000) + 12, M.l), w - M.r - 168) : 0;

  return (
    <div ref={wrapRef} className="relative w-full select-none">
      <svg
        width={w}
        height={PLOT_H + M.t + AXIS_H}
        role="img"
        aria-label={`Phoenix mark price for ${call.market} since the call. Entry ${fmtPrice(call.entry)}, ${
          settled ? `exit ${fmtPrice(call.exitPrice)}` : `now ${fmtPrice(call.markPrice)}`
        }.`}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        className="block outline-none focus-visible:outline-1 focus-visible:outline-hi"
      >
        {/* future (not yet printed) region */}
        {!settled && x(lastT) < M.l + plotW && (
          <rect x={x(lastT)} y={M.t} width={M.l + plotW - x(lastT)} height={PLOT_H} fill="var(--color-ink-3)" opacity={0.55} />
        )}

        {/* grid + y ticks */}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={M.l + plotW} y1={y(v)} y2={y(v)} stroke="var(--color-hair)" strokeWidth={1} />
            <text x={M.l - 10} y={y(v) + 3.5} textAnchor="end" className="fill-bone-4 font-mono text-[10px] tnum">
              {v.toFixed(dp)}
            </text>
          </g>
        ))}
        <line x1={M.l} x2={M.l} y1={M.t} y2={M.t + PLOT_H} stroke="var(--color-hair-2)" />

        {/* x ticks */}
        {xTicks.map((t, i) => (
          <text
            key={t}
            x={x(t)}
            y={M.t + PLOT_H + 18}
            textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}
            className="fill-bone-4 font-mono text-[10px] tnum"
          >
            {timeLabel(t, span)}
          </text>
        ))}

        {/* rails */}
        {rails.map(([v, , col, dashed]) => (
          <line
            key={`r${v}`}
            x1={M.l}
            x2={M.l + plotW}
            y1={y(v)}
            y2={y(v)}
            stroke={col}
            strokeWidth={1}
            strokeDasharray={dashed ? "4 5" : undefined}
            opacity={dashed ? 0.9 : 0.7}
          />
        ))}
        {showExpiry && (
          <g>
            <line x1={x(tExp)} x2={x(tExp)} y1={M.t} y2={M.t + PLOT_H} stroke="var(--color-bone-4)" strokeDasharray="2 4" />
            <text x={x(tExp) - 6} y={M.t + 12} textAnchor="end" className="fill-bone-3 font-mono text-[9.5px]">
              EXPIRY
            </text>
          </g>
        )}

        {/* data */}
        {band && <path d={band} fill="var(--color-bone)" opacity={0.08} />}
        {data.length > 1 && (
          <path d={line} fill="none" stroke="var(--color-bone)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        )}

        {/* end marker */}
        {endPrice != null && data.length > 0 && (
          <g>
            {!settled && (
              <circle cx={x(endT)} cy={y(endPrice)} r={9} fill="var(--color-hi)" opacity={0.18}>
                <animate attributeName="r" values="5;12;5" dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.35;0;0.35" dur="2s" repeatCount="indefinite" />
              </circle>
            )}
            <circle
              cx={x(endT)}
              cy={y(endPrice)}
              r={4.5}
              fill={settled ? (call.status === "target" ? "var(--color-long)" : call.status === "stopped" ? "var(--color-short)" : "var(--color-bone)") : "var(--color-hi)"}
              stroke="var(--color-ink-2)"
              strokeWidth={2}
            />
          </g>
        )}

        {/* right-edge labels: text tokens + coloured keys */}
        {rails.map(([v, label, col], i) => (
          <g key={`l${label}`} transform={`translate(${M.l + plotW + 10}, ${labelY[i]})`}>
            <line x1={0} x2={10} y1={-4} y2={-4} stroke={col} strokeWidth={2} />
            <text x={15} y={-1} className="fill-bone-3 font-mono text-[9px] tracking-[0.06em]">
              {label}
            </text>
            <text x={15} y={10} className="fill-bone font-mono text-[10.5px] tnum">
              {fmtPrice(v)}
            </text>
          </g>
        ))}

        {/* crosshair */}
        {hv && (
          <g pointerEvents="none">
            <line
              x1={x(hv.t + 30_000)}
              x2={x(hv.t + 30_000)}
              y1={M.t}
              y2={M.t + PLOT_H}
              stroke="var(--color-bone-3)"
              strokeWidth={1}
            />
            <circle cx={x(hv.t + 30_000)} cy={y(hv.c)} r={4} fill="var(--color-bone)" stroke="var(--color-ink-2)" strokeWidth={2} />
          </g>
        )}

        <rect
          x={M.l}
          y={M.t}
          width={plotW}
          height={PLOT_H}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          style={{ cursor: data.length ? "crosshair" : "default" }}
        />

        {data.length === 0 && (
          <text x={M.l + plotW / 2} y={M.t + PLOT_H / 2} textAnchor="middle" className="fill-bone-3 font-mono text-[11px]">
            Waiting for the first one-minute candle…
          </text>
        )}
      </svg>

      {hv && (
        <div
          className="pointer-events-none absolute top-4 z-10 w-[160px] border border-hair-2 bg-ink/95 px-3 py-2.5 backdrop-blur"
          style={{ left: tipLeft }}
          role="status"
        >
          <p className="font-mono text-[15px] text-bone tnum">{fmtPrice(hv.c)}</p>
          <p className="mt-0.5 font-mono text-[10px] text-bone-3 tnum">
            H {fmtPrice(hv.h)} · L {fmtPrice(hv.l)}
          </p>
          <div className="mt-2 flex items-center justify-between border-t border-hair pt-2">
            <span className="label">{timeLabel(hv.t, span)} UTC</span>
            <span className="font-mono text-[11px] text-bone tnum">{fmtPct(hvRet)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Table twin of the chart (accessibility + skimmability). */
export function CallChartTable({ call, bars }: { call: CallView; bars: Bar[] }) {
  const t0 = new Date(call.createdAt).getTime();
  const rows = bars.filter((b) => b.t >= t0 - 60_000).sort((a, b) => a.t - b.t);
  if (!rows.length) return null;
  const hi = Math.max(...rows.map((b) => b.h));
  const lo = Math.min(...rows.map((b) => b.l));
  const every = Math.max(1, Math.ceil(rows.length / 24));
  const sample = rows.filter((_, i) => i % every === 0 || i === rows.length - 1);
  return (
    <details className="group mt-3 border-t border-hair pt-3">
      <summary className="label cursor-pointer list-none hover:text-bone">
        <span className="inline-block transition-transform group-open:rotate-90">›</span>&nbsp;&nbsp;View as table ·{" "}
        {rows.length.toLocaleString("en-US")} one-minute candles
      </summary>
      <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 font-mono text-[11.5px] text-bone-2 sm:grid-cols-4">
        <span>High since entry</span>
        <span className="text-right text-bone tnum">{fmtPrice(hi)}</span>
        <span>Low since entry</span>
        <span className="text-right text-bone tnum">{fmtPrice(lo)}</span>
      </div>
      <div className="scroll-thin mt-3 max-h-64 overflow-y-auto">
        <table className="w-full font-mono text-[11px] text-bone-2">
          <thead>
            <tr className="text-left">
              {["Time (UTC)", "Open", "High", "Low", "Close", "vs entry"].map((h, i) => (
                <th key={h} className={`label sticky top-0 bg-ink-2 py-1.5 font-normal ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.map((b) => (
              <tr key={b.t} className="border-t border-hair">
                <td className="py-1.5">{new Date(b.t).toISOString().slice(5, 16).replace("T", " ")}</td>
                <td className="text-right tnum">{fmtPrice(b.o)}</td>
                <td className="text-right tnum">{fmtPrice(b.h)}</td>
                <td className="text-right tnum">{fmtPrice(b.l)}</td>
                <td className="text-right text-bone tnum">{fmtPrice(b.c)}</td>
                <td className="text-right tnum">{fmtPct(directionalPct(call.entry, b.c, call.dir))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
