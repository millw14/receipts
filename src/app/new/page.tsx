import type { Metadata } from "next";
import { Suspense } from "react";
import { NewCallForm } from "@/components/new/NewCallForm";

export const metadata: Metadata = {
  title: "Post a call",
  description: "Stamp a trade call on Solana at Phoenix's mark price. One signature, no funds move.",
};

export default function NewCallPage() {
  return (
    <div className="shell pt-12 lg:pt-16">
      <div className="mb-12 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="label">
            <span className="label-idx">{"{N}"}</span>&nbsp;&nbsp;New call
          </p>
          <h1 className="mt-5 text-[clamp(44px,6vw,88px)] font-light leading-[0.9] tracking-[-0.05em] text-bone">
            Put it on the record<span className="text-hi">.</span>
          </h1>
        </div>
        <p className="self-end text-[15.5px] leading-relaxed text-bone-3 lg:col-span-5">
          One signature stamps your call on Solana. Your entry is Phoenix&apos;s mark price at the moment it lands, and
          the clock starts. You can&apos;t edit it, and you can&apos;t delete it.
        </p>
      </div>
      <Suspense fallback={<div className="h-[900px] animate-pulse border-t border-hair" />}>
        <NewCallForm />
      </Suspense>
    </div>
  );
}
