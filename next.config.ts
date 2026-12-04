import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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

export default nextConfig;
