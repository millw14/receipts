/**
 * call/shareImage.ts — where a receipt's share image is served, and (at the
 * foot) what a call id looks like. Owner `app4`.
 *
 * The image is the metadata route `src/app/(app)/c/[id]/opengraph-image.tsx`.
 * Next serves a metadata file that sits inside a ROUTE GROUP under a suffixed
 * name, so two groups can each have one: `opengraph-image-<suffix>`, the suffix
 * being the first six base-36 digits of djb2 over the file's parent path, group
 * segment included (`next/dist/lib/metadata/get-metadata-route.js`,
 * `getMetadataRouteSuffix`). The share row linked the unsuffixed
 * `/c/<id>/opengraph-image`, which stopped existing when the page moved into
 * `(app)`: "Receipt image" opened a 404 (measured: 404 text/html there, 200
 * image/png at the suffixed path, the URL the page's own og:image tag carries).
 *
 * The suffix is computed, not pasted, from the one constant below.
 * `chrome/appfx-polish-1204.test.ts` checks that the file is still at that path
 * and that this hash is Next's own, so a move or an upgrade fails a test rather
 * than a visitor's click. Pure: no React, no CSS.
 */

/** The image file's parent directory under `src/app`, exactly as on disk. */
export const CALL_IMAGE_PARENT = "/(app)/c/[id]";

/** djb2, 32-bit, as `next/dist/shared/lib/hash` computes it. */
function djb2(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) hash = ((hash << 5) + hash + str.charCodeAt(i)) & 0xffffffff;
  return hash >>> 0;
}

export const CALL_IMAGE_SUFFIX = djb2(CALL_IMAGE_PARENT).toString(36).slice(0, 6);

/** `/c/<id>/opengraph-image-<suffix>`: the 1200 × 630 receipt card for a call. */
export const callImagePath = (id: string): string => `/c/${encodeURIComponent(id)}/opengraph-image-${CALL_IMAGE_SUFFIX}`;

/**
 * A call id's shape: 8 to 16 base58 characters, the API's own rule (`zCallId`
 * in `lib/server/http.ts`, which trims first; `chrome/appfx-polish-1204.test.ts`
 * holds the two together). An id that cannot be one is not asked for:
 * `/c/does-not-exist` used to fetch, get the API's 400 and log it to the
 * console before drawing the same NO SUCH RECEIPT it draws now without the
 * round trip.
 */
export const CALL_ID = /^[1-9A-HJ-NP-Za-km-z]{8,16}$/;
export const isCallId = (id: string): boolean => CALL_ID.test(id.trim());
