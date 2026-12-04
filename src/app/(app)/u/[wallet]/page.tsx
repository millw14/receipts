import type { Metadata } from "next";
import { SITE_OG_IMAGE } from "@/lib/og";
import { Suspense } from "react";
import { CallerScreen } from "@/components/caller/CallerScreen";
import { LoadingSlot } from "@/components/ui/LoadingSlot";

export async function generateMetadata({ params }: PageProps<"/u/[wallet]">): Promise<Metadata> {
  const { wallet } = await params;
  const short = wallet.length > 10 ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : wallet;
  const description = `Every trade call by ${short}, rebuilt from Solana and scored on Phoenix mark candles.`;
  return {
    title: `${short} · scorecard`,
    description,
    openGraph: { title: `${short} · scorecard · Receipts`, description, images: [SITE_OG_IMAGE] },
  };
}

async function Screen({ params }: { params: PageProps<"/u/[wallet]">["params"] }) {
  const { wallet } = await params;
  return <CallerScreen wallet={wallet} />;
}

export default function CallerPage({ params }: PageProps<"/u/[wallet]">) {
  return (
    <Suspense
      fallback={
        <div className="shell pb-16 pt-8 lg:pt-12">
          <LoadingSlot variant="cards" count={3} label="Loading this scorecard" />
        </div>
      }
    >
      <Screen params={params} />
    </Suspense>
  );
}
