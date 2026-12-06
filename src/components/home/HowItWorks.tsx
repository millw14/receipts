import { SectionHead } from "@/components/ui/SectionHead";

function MiniCandles() {
  // first-touch illustration: price path, target & stop rails, the touch marked
  const pts = [38, 41, 36, 44, 40, 47, 45, 52, 49, 57, 55, 62, 60, 66];
  const W = 280;
  const H = 96;
  const x = (i: number) => 8 + (i * (W - 16)) / (pts.length - 1);
  const y = (v: number) => H - 6 - ((v - 30) / 40) * (H - 12);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const tpY = y(62);
  const slY = y(34);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" aria-hidden="true">
      <line x1="0" x2={W} y1={tpY} y2={tpY} stroke="var(--color-long)" strokeDasharray="3 4" strokeWidth="1" />
      <line x1="0" x2={W} y1={slY} y2={slY} stroke="var(--color-short)" strokeDasharray="3 4" strokeWidth="1" />
      <path d={d} fill="none" stroke="var(--color-bone-2)" strokeWidth="1.5" />
      <circle cx={x(11)} cy={tpY} r="4" fill="var(--color-hi)" />
      <text x={x(11) - 4} y={tpY - 9} textAnchor="end" className="fill-bone-3 font-mono text-[9px]">
        FIRST TOUCH
      </text>
      <line x1={W - 52} x2={W - 44} y1={tpY + 9} y2={tpY + 9} stroke="var(--color-long)" strokeWidth="2" />
      <text x={W - 4} y={tpY + 12} textAnchor="end" className="fill-bone-3 font-mono text-[9px]">
        TARGET
      </text>
      <line x1={W - 40} x2={W - 32} y1={slY - 8} y2={slY - 8} stroke="var(--color-short)" strokeWidth="2" />
      <text x={W - 4} y={slY - 5} textAnchor="end" className="fill-bone-3 font-mono text-[9px]">
        STOP
      </text>
    </svg>
  );
}

const STEPS = [
  {
    n: "01",
    title: "Call it",
    body: "Pick a Phoenix market, a side, a target, a stop and a horizon. Sign one transaction. Your entry is Phoenix’s mark price at the slot it lands, so nobody can backdate a better fill.",
    art: (
      <pre className="overflow-hidden whitespace-pre-wrap break-all border border-hair bg-ink-2 p-3.5 font-mono text-[11px] leading-relaxed text-bone-2 [font-variation-settings:'wdth'_85]">
        <span className="text-bone-4">memo · signed by caller{"\n"}</span>
        RCPT1 {"{"}
        <span className="text-bone">&quot;m&quot;:&quot;SOL&quot;</span>,&quot;d&quot;:&quot;long&quot;,
        <span className="text-long">&quot;tp&quot;:80</span>,<span className="text-short">&quot;sl&quot;:68</span>
        ,&quot;h&quot;:86400{"}"}
      </pre>
    ),
  },
  {
    n: "02",
    title: "Share it",
    body: "Every call gets a receipt link with a live chart. Followers copy the trade on Phoenix in one tap, your target and stop attached, and a builder code pays you a cut of the fees.",
    art: (
      <div className="space-y-2">
        <div className="flex items-center justify-between border border-hair bg-ink-2 px-3.5 py-3 font-mono text-[11px] text-bone-2">
          <span className="truncate">pullreceipts.trade/c/5xKq9fA2bT1c</span>
          <span className="text-bone-4">⧉</span>
        </div>
        <div className="flex items-center justify-between bg-hi px-3.5 py-3 font-mono text-[11px] uppercase tracking-[0.06em] text-hi-ink">
          <span>Copy on Phoenix · 3× · $50</span>
          <span>→</span>
        </div>
      </div>
    ),
  },
  {
    n: "03",
    title: "Get scored",
    body: "Calls settle on Phoenix one-minute mark candles: first touch of target or stop, otherwise the close at expiry. Scorecards rebuild from the chain, so a bad call can’t quietly disappear.",
    art: (
      <div className="border border-hair bg-ink-2 px-2 py-1.5">
        <MiniCandles />
      </div>
    ),
  },
];

export function HowItWorks({ idx = "02" }: { idx?: string }) {
  return (
    <section id="how" className="shell scroll-mt-20 pt-28">
      <SectionHead idx={idx} title="How it works" right={<span>Three steps, all on-chain</span>} />
      <div className="grid border-b border-hair md:grid-cols-3">
        {STEPS.map((s, i) => (
          <div
            key={s.n}
            className={`flex flex-col gap-6 py-8 md:px-7 ${i === 0 ? "md:pl-0" : "md:border-l md:border-hair"} ${
              i === 2 ? "md:pr-0" : ""
            } ${i > 0 ? "border-t border-hair md:border-t-0" : ""}`}
          >
            <div className="flex items-baseline gap-4">
              <span className="font-mono text-[12px] text-bone-4">{s.n}</span>
              <h3 className="text-[34px] font-light leading-none tracking-[-0.035em] text-bone">{s.title}</h3>
            </div>
            <p className="max-w-[40ch] text-[15px] leading-[1.6] text-bone-3">{s.body}</p>
            <div className="mt-auto">{s.art}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
