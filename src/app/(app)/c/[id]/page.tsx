import type { Metadata } from "next";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { CallLoading } from "@/components/call/CallLoading";
import { CallScreen, MissingReceipt } from "@/components/call/CallScreen";
import type { CallDetail } from "@/lib/client/api";
import { zCallId } from "@/lib/server/http";
import { getCall, type CallRow } from "@/lib/server/store";
import { callDetail } from "@/lib/server/views";

/**
 * Whether the server KNOWS there is no such receipt (ERRATA 2026-12-04 19:45): an id that cannot
 * be a call id, or a lookup that finds no row. A database that cannot answer is not a miss: the
 * page renders as usual and the client's own fetch says what went wrong, so a live receipt is
 * never served as NO SUCH RECEIPT. One lookup per request, shared by the metadata and the page.
 */
const lookup = cache(async (id: string): Promise<CallRow | null | "unknown"> => {
  const parsed = zCallId.safeParse(id);
  if (!parsed.success) return null;
  await connection();
  try {
    return await getCall(parsed.data);
  } catch {
    return "unknown";
  }
});

/** How long the page waits for the server's read before it lets the client fetch instead. */
const SERVER_READ_MS = 2_500;

/**
 * The receipt as /api/calls/<id> serves it, read while the page renders (app10, perf-01), so the
 * receipt is in the HTML instead of waiting for hydration and a second round trip. A read slower
 * than SERVER_READ_MS, or one that fails, is dropped: the screen then fetches it itself, as before.
 * JSON-round-tripped so the client gets exactly the API's shape.
 */
async function serverDetail(id: string): Promise<CallDetail | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((r) => (timer = setTimeout(() => r(undefined), SERVER_READ_MS)));
  try {
    const d = await Promise.race([callDetail(id).catch(() => undefined), late]);
    return d ? (JSON.parse(JSON.stringify(d)) as CallDetail) : undefined;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const { id } = await params;
  // A dead link unfurls as what it is: the title agrees with the NO SUCH RECEIPT card, and no
  // search engine keeps it.
  const row = await lookup(id);
  if (row === null) {
    return {
      title: "No such receipt",
      description: "No receipt has this number. Receipts are trade calls stamped on Solana at Phoenix’s mark price.",
      openGraph: { title: "No such receipt · Receipts", type: "website" },
      twitter: { card: "summary_large_image" },
      robots: { index: false },
    };
  }
  // A seeded demo row unfurls as what it is (HON-07): no "stamped on Solana" for a row that never was.
  if (row !== "unknown" && row.demo) {
    return {
      title: `Example receipt ${id} · demo data`,
      description: "A seeded example receipt. Not a real call, not on chain.",
      openGraph: { title: `Example receipt ${id} · demo data · Receipts`, type: "article" },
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
  const row = await lookup(id);
  if (row === null) return <MissingReceipt id={id} />;
  return <CallScreen id={id} initial={row === "unknown" ? undefined : await serverDetail(id)} />;
}

export default function CallPage({ params }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<CallLoading />}>
      <Screen params={params} />
    </Suspense>
  );
}
