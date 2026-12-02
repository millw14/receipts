"use client";

import Link from "next/link";
import { fromCall } from "@/components/receipt/model";
import { Receipt } from "@/components/receipt/Receipt";
import { Glyph } from "@/components/ui/Glyph";
import { shortAddr, timeAgo } from "@/lib/client/format";
import type { CallView } from "@/lib/types";

function tilt(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 17) - 8) / 10; // −0.8° … +0.8°
}

export function CallCard({ call, now }: { call: CallView; now: number | null }) {
  return (
    <article className="group relative">
      <Link
        href={`/c/${call.id}`}
        className="block outline-none"
        aria-label={`${call.dir} ${call.market} call by ${shortAddr(call.caller)}`}
      >
        <div
          className="paper-shadow rotate-(--tilt) transition-[rotate,translate] duration-500 ease-[cubic-bezier(.16,1,.3,1)] group-hover:-translate-y-1.5 group-hover:rotate-0 group-focus-visible:-translate-y-1.5"
          style={{ ["--tilt" as string]: `${tilt(call.id)}deg` }}
        >
          <Receipt data={fromCall(call)} variant="compact" />
        </div>
      </Link>
      <div className="mt-3 flex items-center justify-between gap-2 px-0.5">
        <Link href={`/u/${call.caller}`} className="flex min-w-0 items-center gap-2 hover:text-bone">
          <Glyph seed={call.caller} size={18} />
          <span className="mono truncate text-[11px] text-bone-2 tnum">{shortAddr(call.caller)}</span>
        </Link>
        <span className="label shrink-0">{now ? timeAgo(call.createdAt, now) : ""}</span>
      </div>
    </article>
  );
}

export function CallCardSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-[218px] bg-ink-3" />
      <div className="mt-3 h-4 w-2/3 bg-ink-3" />
    </div>
  );
}
