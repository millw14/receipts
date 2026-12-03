/**
 * The GSAP / three / lenis boundary, at build time (BUILD-PLAN §1 rule 12).
 *
 * Run after `pnpm build`. The ESLint half of this rule proves nobody wrote the
 * import; this half proves the bundler did not pull it in anyway — through a
 * barrel file, a shared client component, a re-export, or a `next/dynamic`
 * chunk hoisted into the wrong entry. Those are the leaks a lint rule cannot
 * see, and they are the ones that cost the app routes a megabyte of WebGL.
 *
 * Two passes per route, because a leak looks like either of two things:
 *   1. a chunk whose PATH names one of the three packages, and
 *   2. a chunk whose CONTENTS call one of them, which catches a bundler that
 *      inlined the library into an app chunk with an innocent name.
 *
 * Exits 1 on a leak, prints `boundary ok` otherwise.
 *
 * ---------------------------------------------------------------------------
 * DEVIATION from BUILD-PLAN §1 rule 12's listing, forced by this Next version.
 *
 * The listing reads `.next/app-build-manifest.json` and indexes `manifest.pages`
 * by route. Next 16.4.6 with Turbopack does not emit that file at all — `pnpm
 * build` in this tree produces `.next/build-manifest.json` whose `pages` holds
 * only `/_app`, and the app router's client chunks are recorded PER ROUTE in
 * two places instead:
 *
 *   .next/server/app/<route>/build-manifest.json
 *       `rootMainFiles`, `polyfillFiles`, `lowPriorityFiles` and
 *       `pagesChunkGroupBootstrapParams[<route>].otherChunks` — the runtime and
 *       bootstrap chunks.
 *   .next/server/app/<route>_client-reference-manifest.js
 *       every client module the route can reach, with its chunks. This is where
 *       a leaked 3D client component would actually appear.
 *
 * Reading only the first would miss exactly the leak this check exists to
 * catch, so both are unioned.
 *
 * `/(app)/layout` is in the plan's route list but has no manifest of its own in
 * this version: a layout's client components are folded into every page beneath
 * it. Verified against this build — `chrome/Nav`, `chrome/DemoPill` and
 * `components/Providers` all appear in each app page's client-reference
 * manifest, while the intro page's manifest contains none of them. The five
 * pages therefore cover the layout transitively, and asking for a sixth
 * manifest would fail on a correct build. The layout is asserted instead: each
 * app page must carry it, which also catches the inverse mistake of the chrome
 * silently leaving the app routes.
 * ---------------------------------------------------------------------------
 */
import { readFile } from "node:fs/promises";

/** The five app page routes. `/(app)/layout` is covered transitively — see the header. */
const APP_ROUTES = [
  "/(app)/app/page",
  "/(app)/c/[id]/page",
  "/(app)/u/[wallet]/page",
  "/(app)/new/page",
  "/(app)/leaderboard/page",
];

/** A client module every app page must reach through `(app)/layout.tsx`. */
const LAYOUT_WITNESSES = ["chrome/Nav", "chrome/DemoPill", "components/Providers"];

const BANNED = /(^|[/\\])(gsap|three|lenis)([/\\.-]|$)/;
const CALLS = ["gsap.registerPlugin", "new Lenis", "THREE.WebGLRenderer"];

const CHUNK_RE = /static\/chunks\/[A-Za-z0-9_.@[\]()-]+\.js/g;

const read = (p) => readFile(p, "utf8").catch(() => null);

/** Chunks the route's own bootstrap manifest attributes to it. */
async function bootstrapChunks(route) {
  const src = await read(`.next/server/app${route}/build-manifest.json`);
  if (src == null) return null;
  const m = JSON.parse(src);
  const boot = m.pagesChunkGroupBootstrapParams?.[route]?.otherChunks ?? [];
  return [
    ...(m.rootMainFiles ?? []),
    ...(m.polyfillFiles ?? []),
    ...(m.lowPriorityFiles ?? []),
    ...boot,
  ];
}

/** Every client chunk the route can reach, plus the raw manifest for the witness assertion. */
async function clientManifest(route) {
  const src = await read(`.next/server/app${route}_client-reference-manifest.js`);
  if (src == null) return null;
  return { chunks: [...new Set(src.match(CHUNK_RE) ?? [])], src };
}

const problems = [];
const leaks = [];
let scanned = 0;

for (const route of APP_ROUTES) {
  const [boot, client] = await Promise.all([bootstrapChunks(route), clientManifest(route)]);

  // Fail closed. A route that has vanished from the manifests would otherwise
  // make this check pass by giving it nothing to look at, which is the one
  // failure mode a boundary check must never have.
  if (boot == null) problems.push(`${route}: no .next/server/app${route}/build-manifest.json`);
  if (client == null) problems.push(`${route}: no .next/server/app${route}_client-reference-manifest.js`);
  if (boot == null || client == null) continue;

  for (const w of LAYOUT_WITNESSES) {
    if (!client.src.includes(w)) {
      problems.push(`${route}: does not reach ${w} — (app)/layout.tsx is not on this route`);
    }
  }

  for (const chunk of [...new Set([...boot, ...client.chunks])]) {
    if (BANNED.test(chunk)) {
      leaks.push(`${route} → ${chunk}`);
      continue;
    }
    const src = await read(`.next/${chunk}`);
    if (src == null) continue;
    scanned++;
    for (const call of CALLS) if (src.includes(call)) leaks.push(`${route} → ${chunk} contains ${call}`);
  }
}

if (problems.length) {
  console.error("boundary check could not run:\n" + problems.map((p) => `  ${p}`).join("\n"));
  console.error("\nRun `pnpm build` first — this check reads the built manifests, not the source.");
  process.exit(1);
}

if (leaks.length) {
  console.error("boundary leak:\n" + leaks.join("\n"));
  process.exit(1);
}

console.log(
  `boundary ok: app routes ship no gsap/three/lenis (${APP_ROUTES.length} routes, ${scanned} chunks scanned)`,
);
