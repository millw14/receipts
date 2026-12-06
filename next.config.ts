import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

/*
 * The site URL, checked at BUILD time. The share cards print the host on the
 * receipt (`og/ReceiptCard`), the root layout builds `metadataBase` from it and
 * the share row copies links with it; every one of them falls back to
 * `http://localhost:3000` when NEXT_PUBLIC_SITE_URL is unset, and a card that
 * says `localhost:3000/c/…` in someone's feed cannot be taken back once a
 * crawler has cached it. So a production build says so, once, in the build log.
 * A warning, not an error: a local `next build` (the boundary gate) has no
 * public URL and must keep passing.
 */
function warnIfSiteUrlIsLocal() {
  if (process.env.RECEIPTS_SITE_URL_WARNED) return;
  // src/lib/site.ts's order (app10, HON-04): NEXT_PUBLIC_SITE_URL, then Vercel's production domain,
  // then the deployment's own URL. On Vercel an unset NEXT_PUBLIC_SITE_URL is no longer localhost.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const raw = process.env.NEXT_PUBLIC_SITE_URL || (vercel ? `https://${vercel}` : undefined);
  let host = "";
  try {
    host = raw ? new URL(raw).hostname : "";
  } catch {
    host = "";
  }
  const local = !host || host === "localhost" || host === "[::1]" || /^127\./.test(host) || host.endsWith(".localhost");
  if (!local) return;
  process.env.RECEIPTS_SITE_URL_WARNED = "1";
  console.warn(
    `\n ⚠ NEXT_PUBLIC_SITE_URL ${raw ? `resolves to "${raw}"` : "is not set (and no VERCEL_PROJECT_PRODUCTION_URL or VERCEL_URL)"}: share cards, copied links and og: tags in this build ` +
      `will say ${host || "localhost:3000"}. Set it to the public origin (https://…) in the deploy environment before building.\n`,
  );
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  /*
   * PGlite loads its wasm and data files with `new URL("./pglite.data", import.meta.url)`. Bundled
   * into a page (the /c/[id] page's own store lookup), Turbopack rewrites that URL to a relative
   * one with no protocol, and PGlite's `fs.readFile` rejects it ("Received an instance of URL"):
   * a page that was the first to open the local database could not open it (measured: 4 of 4
   * cold /c/<missing> loads under next start and next dev). Route handlers were unaffected. Left
   * to Node's own require, the package finds its files in node_modules. Postgres (DATABASE_URL)
   * never loads PGlite.
   */
  serverExternalPackages: ["@electric-sql/pglite"],
  devIndicators: false,
  turbopack: {
    /*
     * CSS modules (ERRATA 2026-12-04 05:35). A glob without a `/` matches on
     * the file name, so `*.css` also matches `x.module.css`, and Turbopack runs
     * EVERY matching rule, in order. With only the `*.css` rule a CSS module
     * came out typed as plain CSS: it compiled, but its default export was
     * empty (`styles.probe` was `undefined`, measured) and none of its rules
     * reached the page. Putting a `*.module.css` rule first was not enough on
     * its own (measured: still `undefined`), because the `*.css` rule ran
     * after it and retyped the file. So:
     *   1. `*.module.css` sits FIRST, with the same Tailwind loader, and keeps
     *      the module type (`@apply` and `--spacing()` work inside a module);
     *   2. `*.css` excludes module files by path.
     * Keep both halves.
     */
    rules: {
      "*.module.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.module.css",
      },
      "*.css": {
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/*
 * `next typegen` loads this file in the BUILD phase as well (it must see the
 * config a build would), but it builds nothing, so the warning there was noise
 * on every type check. `next dev` loads it in the development phase. The only
 * command that warns is `next build`.
 */
const typegen = () => process.argv.slice(2).includes("typegen");

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !typegen()) warnIfSiteUrlIsLocal();
  return nextConfig;
}
