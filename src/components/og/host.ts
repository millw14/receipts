// og/host.ts — the site's host as the share cards print it (DESIGN §8.3). Owner `og2`.
//
// The cards print a bare host — `receipts.example`, `receipts.example/c/<id>` —
// never a protocol and never a trailing slash. `new URL(env).host` alone throws
// on a value written without its scheme (`receipts.example`), and a thrown
// error in an `opengraph-image` route is a broken unfurl, so a scheme-less value
// is read as https and anything unparseable falls back to the dev host.

const DEV_HOST = "localhost:3000";

/** `NEXT_PUBLIC_SITE_URL` reduced to its host: lower case, port kept, nothing else. */
export function siteHost(raw: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  const s = raw?.trim();
  if (!s) return DEV_HOST;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    return url.host.toLowerCase() || DEV_HOST;
  } catch {
    return DEV_HOST;
  }
}
