"use client";

import { useEffect, useState } from "react";
import { demoOn, exitDemo } from "@/lib/client/demo";

/** Says, on every page, that seeded demo rows are being shown. Never on unless asked for. */
export function DemoPill() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(demoOn()), []);
  if (!on) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[80] flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-4 border border-stamp-red/60 bg-ink/95 py-2 pl-4 pr-2 shadow-[0_10px_40px_rgba(0,0,0,.5)] backdrop-blur">
        <span className="font-stencil text-[18px] leading-none tracking-[0.08em] text-short">DEMO DATA</span>
        <span className="hidden font-mono text-[11px] text-bone-3 sm:inline">
          Seeded rows, overprinted DEMO. Not real calls.
        </span>
        <button type="button" onClick={exitDemo} className="btn btn-sm">
          Exit demo
        </button>
      </div>
    </div>
  );
}
