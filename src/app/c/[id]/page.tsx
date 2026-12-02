import type { Metadata } from "next";
import { Suspense } from "react";
import { CallScreen } from "@/components/call/CallScreen";

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Receipt ${id}`,
    description: "A trade call stamped on Solana at Phoenix's mark price. Verify it, or copy it on Phoenix in one tap.",
    openGraph: { title: `Receipt ${id} · Receipts`, type: "article" },
    twitter: { card: "summary_large_image" },
  };
}

async function Screen({ params }: { params: PageProps<"/c/[id]">["params"] }) {
  const { id } = await params;
  return <CallScreen id={id} />;
}

export default function CallPage({ params }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<div className="shell h-[80vh]" />}>
      <Screen params={params} />
    </Suspense>
  );
}
