"use client";

import { useEffect, useRef, useState } from "react";
import { fmtPct, marketLabel } from "@/lib/client/format";
import type { CallView } from "@/lib/types";

// One column per settled call, oldest → newest, growing up (win) or down
// (loss) from a zero baseline. Polarity is carried by position as well as
// colour, so colour is never the only channel.

const H = 200;
const AXIS = 22;

export function ReturnsChart({ calls }: { calls: CallView[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = calls
    .filter((c) => c.returnPct != null && (c.status === "target" || c.status === "stopped" || c.status === "closed"))
    .sort((a, b) => (a.exitAt ?? a.createdAt).localeCompare(b.exitAt ?? b.createdAt));

  if (rows.length === 0) {
    return (
      <div ref={ref} className="flex h-[120px] items-center justify-center border border-dashed border-hair-2">
        <p className="text-[13.5px] text-bone-3">Settled calls will chart here, wins up and losses down.</p>
      </div>
    );
  }

  const maxAbs = Math.max(1, ...rows.map((c) => Math.abs(c.returnPct!)));
  const L = 44;
  const R = 8;
  const plotW = w - L - R;
  const slot = plotW / rows.length;
  const barW = Math.max(2, Math.min(24, slot - 2));
  const mid = H / 2;
  const scale = (H / 2 - 10) / maxAbs;
  const tick = maxAbs >= 20 ? 10 : maxAbs >= 8 ? 5 : maxAbs >= 4 ? 2 : 1;
  const ticks: number[] = [];
  for (let v = -Math.floor(maxAbs / tick) * tick; v <= maxAbs; v += tick) ticks.push(v);

  const hv = hover != null ? rows[hover] : null;

  return (
    <div ref={ref} className="relative">
      <svg width={w} height={H + AXIS} role="img" aria-label={`Returns of ${rows.length} settled calls`}>
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={L}
              x2={w - R}
              y1={mid - v * scale}
              y2={mid - v * scale}
              stroke={v === 0 ? "var(--color-bone-4)" : "var(--color-hair)"}
            />
            <text x={L - 8} y={mid - v * scale + 3.5} textAnchor="end" className="fill-bone-4 font-mono text-[10px] tnum">
              {v > 0 ? "+" : ""}
              {v}%
            </text>
          </g>
        ))}
        {rows.map((c, i) => {
          const v = c.returnPct!;
          const h = Math.max(1.5, Math.abs(v) * scale);
          const x = L + i * slot + (slot - barW) / 2;
          const up = v >= 0;
          const r = Math.min(4, barW / 2, h);
          // rounded data-end, square at the baseline
          const d = up
            ? `M${x} ${mid} V${mid - h + r} Q${x} ${mid - h} ${x + r} ${mid - h} H${x + barW - r} Q${x + barW} ${mid - h} ${x + barW} ${mid - h + r} V${mid} Z`
            : `M${x} ${mid} V${mid + h - r} Q${x} ${mid + h} ${x + r} ${mid + h} H${x + barW - r} Q${x + barW} ${mid + h} ${x + barW} ${mid + h - r} V${mid} Z`;
          return (
            <g key={c.id}>
              <path
                d={d}
                fill={up ? "var(--color-long)" : "var(--color-short)"}
                opacity={hover == null || hover === i ? 1 : 0.45}
              />
              <rect
                x={L + i * slot}
                y={0}
                width={slot}
                height={H}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${marketLabel(c.market)} ${c.dir}: ${fmtPct(v)}`}
                className="outline-none"
              />
            </g>
          );
        })}
        <text x={L} y={H + 16} className="fill-bone-4 font-mono text-[10px]">
          OLDEST
        </text>
        <text x={w - R} y={H + 16} textAnchor="end" className="fill-bone-4 font-mono text-[10px]">
          NEWEST
        </text>
      </svg>
      {hv && hover != null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-[170px] border border-hair-2 bg-ink/95 px-3 py-2.5"
          style={{ left: Math.min(Math.max(L + hover * slot + slot / 2 - 85, 0), w - 170) }}
        >
          <p className="font-mono text-[15px] text-bone tnum">{fmtPct(hv.returnPct)}</p>
          <p className="mt-1 font-mono text-[10.5px] text-bone-3">
            {hv.dir === "long" ? "LONG ▲" : "SHORT ▼"} {marketLabel(hv.market)}
          </p>
          <p className="label mt-1.5">{hv.status === "target" ? "Target hit" : hv.status === "stopped" ? "Stopped" : "Expired"}</p>
        </div>
      )}
    </div>
  );
}
