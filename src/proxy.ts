import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { zCallId, zPubkey } from "@/lib/server/http";
import { getCall } from "@/lib/server/store";

/**
 * Host split: the apex serves the intro, `app.*` serves the product
 * (DESIGN §8.2, BUILD-PLAN §3).
 *
 * Next 16 renamed Middleware to Proxy; the file convention is `src/proxy.ts`,
 * beside `app`, and it exports either a default function or a named `proxy`
 * (node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md and
 * .../03-file-conventions/proxy.md). Only one proxy file is supported per
 * project, so this is the single place a host rule can live.
 *
 * The rule is one rewrite and nothing else: on a host beginning `app.`, `/`
 * renders `/app` without changing the URL. Everything else — every deeper path,
 * every host — falls through untouched, so `app.example.com/c/<id>` and
 * `example.com/c/<id>` are the same page, and the apex `/` stays the intro.
 *
 * A rewrite, not a redirect: the product lives at `/app` on both hosts, and
 * redirecting would put `/app` in the address bar of a host whose whole point
 * is that the bare domain IS the app. `NEXT_PUBLIC_INTRO_URL` is what sends the
 * nav's `#how` and `#proof` links back to the apex from here (§8.2).
 */
const RECEIPT = /^\/c\/([^/]+)\/?$/;
const SCORECARD = /^\/u\/([^/]+)\/?$/;
const RENDERING_MISSING = "x-receipts-missing";

/** Whether /c/<raw> has no receipt: a malformed id, or a well-formed one with no call. */
async function receiptMissing(raw: string): Promise<boolean> {
  let id: string;
  try {
    id = decodeURIComponent(raw);
  } catch {
    return true;
  }
  const parsed = zCallId.safeParse(id);
  if (!parsed.success) return true;
  try {
    return (await getCall(parsed.data)) === null;
  } catch {
    return false; // the store is down: let the page say so (and retry), not 404
  }
}

/** Whether /u/<raw> is not a Solana address (A11Y-23 / HON-11 / ART-10): a shape test, no store read. */
function walletMalformed(raw: string): boolean {
  try {
    return !zPubkey.safeParse(decodeURIComponent(raw)).success;
  } catch {
    return true;
  }
}

export async function proxy(request: NextRequest) {
  // /c/<id> with no receipt answers 404 (ERRATA 2026-12-04 19:45). The page already draws the
  // torn NO SUCH RECEIPT sheet with "No such receipt" metadata and noindex for an id the server
  // finds missing, but with Cache Components the prerendered shell has committed a 200 before the
  // page runs (docs: 01-app/02-guides/streaming.md, "Status codes": "To return a request-time 404,
  // use Proxy"). So the proxy asks the store first and serves the page's own render with 404.
  // Document requests only: a client navigation's RSC fetch draws the same sheet and has no status
  // to fix, and a 404 there would turn the soft navigation into a full reload. Proxy never sees
  // the RSC headers (Next strips them before it runs), so the browser's own Sec-Fetch-Dest tells
  // them apart; a client that sends none (curl, a link unfurler) is treated as a document.
  // /u/<not an address> answers 404 the same way: the page draws NO SUCH SCORECARD with noindex
  // (app10), and only the status needs the proxy.
  const receipt = RECEIPT.exec(request.nextUrl.pathname);
  const card = receipt ? null : SCORECARD.exec(request.nextUrl.pathname);
  if (receipt || card) {
    if (
      request.method !== "GET" ||
      request.headers.has(RENDERING_MISSING) ||
      (request.headers.get("sec-fetch-dest") ?? "document") !== "document" ||
      !(receipt ? await receiptMissing(receipt[1]) : walletMalformed(card![1]))
    )
      return NextResponse.next();
    const headers = new Headers(request.headers);
    headers.set(RENDERING_MISSING, "1");
    const page = await fetch(request.nextUrl, { headers, redirect: "manual", cache: "no-store" });
    const out = new Headers(page.headers);
    out.delete("content-encoding");
    out.delete("content-length");
    out.set("cache-control", "private, no-store");
    return new NextResponse(page.body, { status: 404, headers: out });
  }

  if (request.nextUrl.pathname !== "/") return NextResponse.next();

  // `x-forwarded-host` first: behind a CDN or load balancer `host` is the
  // origin's own name, and the customer-facing name is only in the forwarded
  // header. Either way the value may carry a port, which `startsWith` ignores.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  if (!host.startsWith("app.")) return NextResponse.next();

  return NextResponse.rewrite(new URL("/app", request.url));
}

export const config = {
  /**
   * Without a matcher the proxy runs on every request, static assets included,
   * so the exclusions are not an optimisation — they are what stops a host rule
   * from ever standing between the browser and a script, a stylesheet or an
   * image. Excluded: `/api`, `/_next`, `/favicon.ico`, and any path carrying a
   * file extension (the `.*\..*` branch), which covers `public/` wholesale.
   *
   * The matcher must be a statically analysable constant, so it is written out
   * here rather than composed from parts.
   *
   * The second entry brings back `/c/<id>` with a dot in it (`/c/bad.id`), which the extension
   * branch excludes: a malformed receipt id must still answer 404. It is one segment only, so
   * `/c/<id>/opengraph-image-…` never reaches the proxy.
   */
  matcher: ["/((?!api|_next|favicon\\.ico|.*\\..*).*)", "/c/:id"],
};
