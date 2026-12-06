// og/host.ts — the site's host as the share cards print it (DESIGN §8.3). Owner `og2`.
//
// The cards print a bare host — `receipts.example`, `receipts.example/c/<id>` —
// never a protocol and never a trailing slash. `new URL(env).host` alone throws
// on a value written without its scheme (`receipts.example`), and a thrown
// error in an `opengraph-image` route is a broken unfurl, so a scheme-less value
// is read as https and anything unparseable falls back to the dev host.

import { siteUrl } from "@/lib/site";

const DEV_HOST = "localhost:3000";

/**
 * The site's public origin reduced to its host: lower case, port kept, nothing else. With no
 * argument it is `siteUrl()`'s origin: NEXT_PUBLIC_SITE_URL, else the Vercel production domain,
 * else the deployment's Vercel URL, else the dev host (app10).
 */
export function siteHost(raw: string | undefined = siteUrl()): string {
  const s = raw?.trim();
  if (!s) return DEV_HOST;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return url.host.toLowerCase() || DEV_HOST;
  } catch {
    return DEV_HOST;
  }
}
