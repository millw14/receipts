import type { Metadata } from "next";
import { Suspense } from "react";
import { NewCallForm } from "@/components/new/NewCallForm";
import { NewCallLoading } from "@/components/new/NewCallLoading";
import { s } from "@/components/new/styles";
import { SectionHead } from "@/components/ui/SectionHead";
import { Hand } from "@/design/Hand";
import { SITE_OG_IMAGE } from "@/lib/og";

const description = "Stamp a trade call on Solana at Phoenix’s mark price. One signature, no funds move.";
/** Its own og:title and og:description too (HON-15), not the root's. */
export const metadata: Metadata = {
  title: "Post a call",
  description,
  openGraph: { title: "Post a call · Receipts", description, images: [SITE_OG_IMAGE] },
};

export default function NewCallPage() {
  return (
    <div className="shell pt-10 lg:pt-14">
      <header className={s.head}>
        <SectionHead as="h1" idx="N" title="Put it on the record." />
        <div className={s.headRow}>
          <p className={s.lede}>
            One signature stamps your call on Solana. Your entry is Phoenix’s mark price at the moment it lands, and
            the clock starts. You can’t edit it, and you can’t delete it.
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
