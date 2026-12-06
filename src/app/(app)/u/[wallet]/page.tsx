import type { Metadata } from "next";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { SITE_OG_IMAGE } from "@/lib/og";
import { CallerScreen, MissingScorecard } from "@/components/caller/CallerScreen";
import { LoadingSlot } from "@/components/ui/LoadingSlot";
import { zPubkey } from "@/lib/server/http";
import { callsByCaller } from "@/lib/server/store";

/**
 * What the server knows about /u/<wallet> before the page renders (app10, A11Y-23 / HON-11 /
 * ART-10): "invalid" for a path that is not a Solana address (the API's own zPubkey test), "seeded"
 * for a wallet whose every row is a seeded demo row, "live" otherwise, and "unknown" when the store
 * cannot answer (the page then says nothing about the record it could not read). One read per
 * request, shared by the metadata and the page.
 */
const kindOf = cache(async (raw: string): Promise<"invalid" | "seeded" | "live" | "unknown"> => {
  const parsed = zPubkey.safeParse(raw);
  if (!parsed.success) return "invalid";
  await connection();
  try {
    const rows = await callsByCaller(parsed.data, true);
    return rows.length > 0 && rows.every((r) => r.demo) ? "seeded" : "live";
  } catch {
    return "unknown";
  }
});

export async function generateMetadata({ params }: PageProps<"/u/[wallet]">): Promise<Metadata> {
  const { wallet } = await params;
  const kind = await kindOf(wallet);
  if (kind === "invalid") {
    // the title agrees with the NO SUCH SCORECARD void, and no search engine keeps it
    return {
      title: "No such scorecard",
      description: "That isn’t a Solana wallet address, so there’s no record to print.",
      openGraph: { title: "No such scorecard · Receipts", images: [SITE_OG_IMAGE] },
      robots: { index: false },
    };
  }
  const short = wallet.length > 10 ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : wallet;
  if (kind === "seeded") {
    // a seeded wallet's record was never on Solana: its unfurl says what the page says (HON-07)
    const description = `Seeded example scorecard for ${short}. Demo data: not real calls, not on chain.`;
    return {
      title: `${short} · example scorecard`,
      description,
      openGraph: { title: `${short} · example scorecard · Receipts`, description, images: [SITE_OG_IMAGE] },
      robots: { index: false },
    };
  }
  const description = `Every trade call by ${short}, rebuilt from Solana and scored on Phoenix mark candles.`;
  return {
    title: `${short} · scorecard`,
    description,
    openGraph: { title: `${short} · scorecard · Receipts`, description, images: [SITE_OG_IMAGE] },
  };
}

/**
 * A path that is not an address gets its NO SUCH SCORECARD void from the server, in the first
 * paint, with no request to the API (it used to print a blank scorecard with a Solscan link and a
 * Verify button, then swap to the void and poll the 400 every 30 s). The HTTP 404 itself needs
 * Proxy, as /c's does (c/[id]/page.tsx): that change is a request outside this lane.
 */
async function Screen({ params }: { params: PageProps<"/u/[wallet]">["params"] }) {
  const { wallet } = await params;
  if ((await kindOf(wallet)) === "invalid") return <MissingScorecard />;
  return <CallerScreen wallet={wallet} />;
}

export default function CallerPage({ params }: PageProps<"/u/[wallet]">) {
  return (
    <Suspense
      fallback={
        <div className="shell pt-8 lg:pt-12">
          <LoadingSlot variant="cards" count={3} label="Loading this scorecard" />
        </div>
      }
    >
      <Screen params={params} />
    </Suspense>
  );
}
