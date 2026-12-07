import type { Metadata } from "next";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { CallLoading } from "@/components/call/CallLoading";
import { CallScreen, MissingReceipt } from "@/components/call/CallScreen";
import type { CallDetail } from "@/lib/client/api";
import type { Bar } from "@/lib/types";
import { zCallId } from "@/lib/server/http";
import { MIN_LEVEL_DISTANCE_PCT } from "@/lib/server/memo";
import { getCall, type CallRow } from "@/lib/server/store";
import { callDetailParts } from "@/lib/server/views";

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

/** How long the page waits for the server's read of the receipt before it lets the client fetch instead. */
const SERVER_READ_MS = 2_500;
/**
 * How long the chart's boundary waits for Phoenix's candles before it hands the read to the client
 * (CallScreen then asks /api/calls/<id>, which finds the same read in the candle cache).
 */
const SERVER_BARS_MS = 6_000;

/**
 * How long an open receipt's checked read (its re-score and live mark, `fresh`) may take before the
 * page hands it to the client, which then asks /api/calls/<id> (the same reads, cached by then).
 */
const SERVER_FRESH_MS = 6_000;

/** The server's read: the receipt, and what streams behind it (its checked read, its chart bars). */
interface ServerRead {
  initial: CallDetail;
  /**
   * An open or pending receipt's checked read (r19): re-scored, priced at Phoenix's live mark. null
   * when the server stopped waiting (SERVER_FRESH_MS) or the read failed; the client asks itself.
   */
  fresh?: Promise<CallDetail | null>;
  /** null: the server stopped waiting (SERVER_BARS_MS); the client reads the bars itself. */
  bars: Promise<Bar[] | null>;
  /**
   * The server's clock when it read `initial` (r19): the screen's clock until its own first tick,
   * so the server's paint and the hydration render agree on the time left, the open call's status
   * and the chart's time axis, and none of them jumps when the client's clock starts.
   */
  at: number;
}

/** `p`, as JSON (the API's shape), or null once `ms` pass or if it fails. */
function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => null), new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)))]).then((v) => {
    clearTimeout(timer);
    return v == null ? null : (JSON.parse(JSON.stringify(v)) as T);
  });
}

/**
 * The receipt as /api/calls/<id> serves it, read while the page renders (app10, perf-01), so the
 * receipt is in the HTML instead of waiting for hydration and a second round trip. A read slower
 * than SERVER_READ_MS, or one that fails, is dropped: the screen then fetches it itself, as before.
 * JSON-round-tripped so the client gets exactly the API's shape.
 *
 * The chart's bars are NOT part of that wait (r18, PERF18-F3): they come as a promise the screen
 * reads inside its own Suspense boundary, so the receipt streams at once and the chart follows in
 * the same response when Phoenix answers. The first render carries `bars: []` in `initial` only as
 * the shape; CallScreen reads the promise while the shown detail is still this one.
 *
 * Nor is an open receipt's Phoenix read (r19, the PERF18-F3 follow-up): its re-score and its live
 * mark come as `fresh`, so its first paint is the row as last scored, printed with the mark still
 * reading (never "unavailable" while it is only being read), and the checked read replaces it.
 */
async function serverRead(id: string): Promise<ServerRead | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((r) => (timer = setTimeout(() => r(undefined), SERVER_READ_MS)));
  try {
    const parts = await Promise.race([callDetailParts(id).catch(() => undefined), late]);
    if (!parts) return undefined;
    const initial = JSON.parse(JSON.stringify({ ...parts.detail, bars: [] })) as CallDetail;
    const bars = within(parts.bars, SERVER_BARS_MS);
    const fresh = parts.fresh ? within(parts.fresh.then((d): CallDetail => ({ ...d, bars: [] })), SERVER_FRESH_MS) : undefined;
    return { initial, fresh, bars, at: Date.now() };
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
  const read = row === "unknown" ? undefined : await serverRead(id);
  return (
    <CallScreen
      id={id}
      initial={read?.initial}
      lateFresh={read?.fresh}
      lateBars={read?.bars}
      serverNow={read?.at}
      // the index's own level distance (an env value): the flat note and Verify cite the rule it ran (r21)
      minLevelPct={MIN_LEVEL_DISTANCE_PCT}
    />
  );
}

export default function CallPage({ params }: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<CallLoading />}>
      <Screen params={params} />
    </Suspense>
  );
}
