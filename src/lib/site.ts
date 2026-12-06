// The site's public origin, for everything that must name it absolutely: `metadataBase` (og:image,
// og:url, twitter:image), the share cards' printed host, and links copied or shared outside the
// page (app10, QA P1 / HON-04).
//
// Order: NEXT_PUBLIC_SITE_URL (the deploy's chosen origin), then the Vercel production domain,
// then this deployment's own Vercel URL, then the dev origin. Before this, an unset
// NEXT_PUBLIC_SITE_URL sent every unfurl of a Vercel deploy to http://localhost:3000, because
// Next falls back to VERCEL_* only when `metadataBase` is undefined, and the layout always set it.
//
// In the browser only NEXT_PUBLIC_* exist; Vercel exposes the same two system values there as
// NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL and NEXT_PUBLIC_VERCEL_URL (inlined at build), so the
// server and the client resolve one origin and a server-rendered link hydrates unchanged.
//
// On a Vercel PREVIEW (VERCEL_ENV, or NEXT_PUBLIC_VERCEL_ENV in the browser, is "preview") the
// deployment's own URL comes before the production domain: Vercel sets
// VERCEL_PROJECT_PRODUCTION_URL on previews too, so a preview's unfurls pointed at production's
// og:image and share links (app10 r1). NEXT_PUBLIC_SITE_URL still wins on every environment: it is
// the deploy's explicit choice, set per environment in Vercel's settings.
//
// Vercel sets VERCEL_PROJECT_PRODUCTION_URL and VERCEL_URL as bare hosts (no scheme), so a value
// without a scheme is read as https. Anything unparseable is skipped, never thrown: this runs in
// the root layout and in `opengraph-image` routes, where a throw is a broken page or unfurl.

export const DEV_ORIGIN = "http://localhost:3000";

export interface SiteEnv {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
  NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?: string;
  NEXT_PUBLIC_VERCEL_URL?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_VERCEL_ENV?: string;
}

/** The process's own values, each read by its literal name (Next inlines NEXT_PUBLIC_* only that way). */
export function processSiteEnv(): SiteEnv {
  return {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_URL: process.env.VERCEL_URL,
    NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL: process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    NEXT_PUBLIC_VERCEL_URL: process.env.NEXT_PUBLIC_VERCEL_URL,
    VERCEL_ENV: process.env.VERCEL_ENV,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  };
}

/** `raw` as an origin (`https://host[:port]`), or null when it is empty or not a URL. */
export function toOrigin(raw: string | undefined | null): string | null {
  const s = raw?.trim();
  if (!s) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (!url.host) return null;
    return `${url.protocol}//${url.host.toLowerCase()}`;
  } catch {
    return null;
  }
}

/**
 * The public origin, no trailing slash: the first usable of the env's three, else the dev origin.
 * On a Vercel preview the deployment's own URL is tried before the production domain.
 */
export function siteUrl(env: SiteEnv = processSiteEnv()): string {
  const production = toOrigin(env.VERCEL_PROJECT_PRODUCTION_URL ?? env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL);
  const deployment = toOrigin(env.VERCEL_URL ?? env.NEXT_PUBLIC_VERCEL_URL);
  const preview = (env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV) === "preview";
  return (
    toOrigin(env.NEXT_PUBLIC_SITE_URL) ??
    (preview ? (deployment ?? production) : (production ?? deployment)) ??
    DEV_ORIGIN
  );
}
