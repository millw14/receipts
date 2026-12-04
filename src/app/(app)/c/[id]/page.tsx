import type { Metadata } from "next";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { CallLoading } from "@/components/call/CallLoading";
import { CallScreen, MissingReceipt } from "@/components/call/CallScreen";
import { zCallId } from "@/lib/server/http";
import { getCall } from "@/lib/server/store";

/**
 * Whether the server KNOWS there is no such receipt (ERRATA 2026-12-04 19:45): an id that cannot
 * be a call id, or a lookup that finds no row. A database that cannot answer is not a miss: the
 * page renders as usual and the client's own fetch says what went wrong, so a live receipt is
 * never served as NO SUCH RECEIPT. One lookup per request, shared by the metadata and the page.
 */
const missing = cache(async (id: string): Promise<boolean> => {
  const parsed = zCallId.safeParse(id);
  if (!parsed.success) return true;
  await connection();
  try {
    return (await getCall(parsed.data)) === null;
  } catch {
    return false;
  }
});

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const { id } = await params;
  // A dead link unfurls as what it is: the title agrees with the NO SUCH RECEIPT card, and no
  // search engine keeps it.
  if (await missing(id)) {
    return {
      title: "No such receipt",
      description: "No receipt has this number. Receipts are trade calls stamped on Solana at Phoenix’s mark price.",
      openGraph: { title: "No such receipt · Receipts", type: "website" },
      twitter: { card: "summary_large_image" },
      robots: { index: false },
    };
  }
  return {
    title: `Receipt ${id}`,
    description: "A trade call stamped on Solana at Phoenix’s mark price. Verify it, or copy it on Phoenix in one tap.",
    openGraph: { title: `Receipt ${id} · Receipts`, type: "article" },
    twitter: { card: "summary_large_image" },
  };
}

/**
 * The torn NO SUCH RECEIPT sheet is drawn here, by the server, for an id it found missing, so the
 * client never asks the API about it. Not through `notFound()`: with Cache Components the
 * prerendered shell has already committed a 200 by the time this runs, so `notFound()` could not
 * change the status (docs: 01-app/02-guides/streaming.md, "Status codes"), and thrown inside this
 * streamed boundary it made React give the boundary up to the client (production error #419, twice
 * per load, measured on /c/does-not-exist and /c/111111111111). The HTTP 404 needs Proxy, which
 * runs before the page renders.
 */
async function Screen({ params }: { params: PageProps<"/c/[id]">["params"] }) {
  const { id } = await params;
  if (await missing(id)) return <MissingReceipt id={id} />;
  return <CallScreen id={id} />;
}

export default function CallPage({ params }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<CallLoading />}>
      <Screen params={params} />
    </Suspense>
  );
}
