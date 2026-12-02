"use client";

import Link from "next/link";
import { useState } from "react";
import { SectionHead } from "@/components/ui/SectionHead";
import { fetchFeed } from "@/lib/client/api";
import { useApi, useNow } from "@/lib/client/useApi";
import type { CallView } from "@/lib/types";
import { CallCard, CallCardSkeleton } from "./CallCard";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "settled", label: "Settled" },
  { key: "winners", label: "Winners" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

function pass(c: CallView, f: FilterKey) {
  switch (f) {
    case "live":
      return c.status === "open" || c.status === "pending";
    case "settled":
      return c.status === "target" || c.status === "stopped" || c.status === "closed";
    case "winners":
      return (c.returnPct ?? 0) > 0;
    default:
      return true;
  }
}

export function Tape({ idx = "01", caller, title = "The tape" }: { idx?: string; caller?: string; title?: string }) {
  const key = caller ? `feed:${caller}` : "feed:latest";
  const { data, error, loading } = useApi(key, () => fetchFeed({ limit: 24, caller }), { refreshMs: 20_000 });
  const [f, setF] = useState<FilterKey>("all");
  const now = useNow(30_000);
  const calls = (data?.calls ?? []).filter((c) => pass(c, f));

  return (
    <section id="tape" className="shell scroll-mt-20 pt-16">
      <SectionHead
        idx={idx}
        title={title}
        right={
          <>
            <span className="live-dot text-long" />
            <span>Updates live</span>
          </>
        }
      />
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {FILTERS.map((x) => (
          <button key={x.key} className="chip" aria-pressed={f === x.key} onClick={() => setF(x.key)}>
            {x.label}
          </button>
        ))}
      </div>

      {error && !data ? (
        <p className="mt-10 text-[14px] text-bone-3">Couldn&apos;t load the tape: {error.message}</p>
      ) : loading ? (
        <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <CallCardSkeleton key={i} />
          ))}
        </div>
      ) : calls.length === 0 ? (
        <div className="mt-8 flex flex-col items-start gap-5 border border-dashed border-hair-2 p-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[22px] font-light tracking-[-0.02em] text-bone">
              {f === "all" ? "The tape is empty." : "Nothing here yet."}
            </p>
            <p className="mt-1 text-[14px] text-bone-3">
              {f === "all" ? "Every receipt starts with one call. Make it yours." : "Try another filter."}
            </p>
          </div>
          {f === "all" && (
            <Link href="/new" className="btn btn-hi">
              Post the first call →
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {calls.map((c) => (
            <CallCard key={c.id} call={c} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}
