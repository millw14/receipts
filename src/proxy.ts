import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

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
export function proxy(request: NextRequest) {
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
   */
  matcher: ["/((?!api|_next|favicon\\.ico|.*\\..*).*)"],
};
