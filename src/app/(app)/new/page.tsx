import type { Metadata } from "next";
import { Suspense } from "react";
import { NewCallForm } from "@/components/new/NewCallForm";
import { NewCallLoading } from "@/components/new/NewCallLoading";
import { s } from "@/components/new/styles";
import { SectionHead } from "@/components/ui/SectionHead";
import { Hand } from "@/design/Hand";

export const metadata: Metadata = {
  title: "Post a call",
  description: "Stamp a trade call on Solana at Phoenix's mark price. One signature, no funds move.",
};

export default function NewCallPage() {
  return (
    <div className="shell pb-0 pt-10 sm:pb-16 lg:pt-14">
      <header className={s.head}>
        <SectionHead idx="N" title="Put it on the record." />
        <div className={s.headRow}>
          <p className={s.lede}>
            One signature stamps your call on Solana. Your entry is Phoenix&apos;s mark price at the moment it lands, and
            the clock starts. You can&apos;t edit it, and you can&apos;t delete it.
          </p>
          <Hand voice="caller" className={s.asideHand}>
            one signature. no take-backs.
          </Hand>
        </div>
      </header>
      <Suspense fallback={<NewCallLoading />}>
        <NewCallForm />
      </Suspense>
    </div>
  );
}
