"use client";

import { Printer } from "@/components/receipt/Printer";
import { DotoNum } from "@/design/DotoNum";
import { s } from "./styles";

/**
 * The call page's loading state (DESIGN §8.4 `/c/[id]`): on the left the
 * printer feeding a blank receipt (2.2 s); on the right the 7-column shell —
 * the side tag, the market line, the numbers row with every figure in
 * DotoNum's absent dashes, the chart sheet and the order ticket — as blanks.
 */

function Blank() {
  return (
    <div className={s.blank} aria-hidden="true">
      <div className="flex justify-between text-[11px] tracking-[0.12em] text-r-ink-3">
        <span>RECEIPTS</span>
        <span>No. ———</span>
      </div>
      <div className="r-dbl" />
      <span className={s.skel} style={{ width: "46%", height: 22 }} />
      <span className={s.skel} style={{ width: "30%", marginTop: 10 }} />
      <div className="r-dash" />
      {[62, 54, 70, 48, 58].map((w, i) => (
        <div key={i} className="flex items-center gap-3 py-[7px]">
          <span className={s.skel} style={{ width: `${w * 0.45}%` }} />
          <span className="r-lead" />
          <span className={s.skel} style={{ width: "22%" }} />
        </div>
      ))}
      <div className="r-dash" />
      <span className={s.skel} style={{ width: "38%", height: 40, marginTop: 6 }} />
      <span className={s.skel} style={{ width: "64%", marginTop: 12 }} />
      <div className="r-dash" />
      <div className="mt-4 flex gap-[3px]">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className="h-[22px] bg-r-paper-lo" style={{ width: i % 3 ? 3 : 5 }} />
        ))}
      </div>
    </div>
  );
}

export function CallLoading({ id }: { id?: string }) {
  return (
    <div className="shell pt-8 lg:pt-12" role="status" aria-live="polite" data-state="loading">
      <span className="sr-only">Loading receipt…</span>
      <div className="mb-8 flex items-center justify-between gap-3 sm:gap-4" aria-hidden="true">
        <p className="label min-w-0 [overflow-wrap:anywhere]">
          <span className="label-idx">{"{R}"}</span>&nbsp;&nbsp;<span className="max-[399.98px]:hidden">Receipt </span>
          {id ?? "———"}
        </p>
        <span className="label shrink-0 whitespace-nowrap">← The tape</span>
      </div>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-10" aria-hidden="true">
        <div className="min-w-0 lg:col-span-5">
          <Printer printKey="blank" duration={2.2}>
            <Blank />
          </Printer>
        </div>
        <div className="min-w-0 space-y-8 lg:col-span-7">
          <div className="flex items-center gap-5">
            <span className={s.skel} style={{ width: 92, height: 34 }} />
            <span className={s.skel} style={{ width: 120 }} />
            <span className={s.skel} style={{ width: 90 }} />
          </div>
          <span className={s.skel} style={{ width: "58%", height: 64 }} />
          <div className="flex items-center gap-3">
            <span className="seal h-[30px] w-[30px]" />
            <span className={s.skel} style={{ width: 160 }} />
          </div>
          <dl className={s.figs} data-cols={4} style={{ ["--cols" as string]: 4 }}>
            {["Entry · mark", "Mark now", "Return", "Time left"].map((k) => (
              <div key={k} className={s.fig}>
                <dt className="label">{k}</dt>
                <dd className={s.figVal}>
                  <DotoNum value={null} absentWhole={2} frac={k === "Time left" ? 0 : 2} size={32} />
                </dd>
                <dd className={s.figSub}>&nbsp;</dd>
              </div>
            ))}
          </dl>
          <div className={s.sheet} style={{ height: 380 }}>
            <div className={s.sheetHead}>
              <span className="label">Phoenix mark · one-minute candles</span>
            </div>
          </div>
          <div className={s.ticketWrap}>
            <div className={s.underply} />
            <div className={s.ticket} style={{ height: 300 }}>
              <div className={s.ticketHead}>
                <span className={s.ticketTitle}>Copy order · ticket ————</span>
              </div>
              <div className="perf" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
