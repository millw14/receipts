/**
 * og2: the call card route answers NO SUCH RECEIPT only on a CONFIRMED miss.
 *
 * A malformed id and a lookup that answers 404 both render the not-found card
 * (200, image/png, 1200 × 630, max-age 60). Any other lookup failure — a
 * database or upstream error — must THROW, so Next answers 5xx, uncached, and
 * the unfurler retries instead of caching a real call as missing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

// The card reads `callCard` (the call and its caller only, app10 perf-06), not the full detail.
const callDetail = vi.fn();
vi.mock("@/lib/server/views", () => ({ callCard: (id: string) => callDetail(id) }));
// `connection()` needs a request scope; the route only awaits it to opt out of prerendering.
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { HttpError, notFound } = await import("@/lib/server/http");
const { default: Image } = await import("@/app/(app)/c/[id]/opengraph-image");

const params = (id: string) => ({ params: Promise.resolve({ id }) });
/** PNG width and height from the IHDR chunk. */
const pngSize = (b: Uint8Array) => {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
};

describe("/c/[id]/opengraph-image: a missing call", () => {
  beforeEach(() => { callDetail.mockReset(); });

  it("a malformed id renders the not-found card without a lookup", async () => {
    const res = await Image(params("does-not-exist"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=60");
    expect(pngSize(new Uint8Array(await res.arrayBuffer()))).toEqual([1200, 630]);
    expect(callDetail).not.toHaveBeenCalled();
  });

  it("a well-formed id the store does not have (404) renders the not-found card", async () => {
    callDetail.mockRejectedValue(notFound("Call not found"));
    const res = await Image(params("3R9t9afiDoNe"));
    expect(callDetail).toHaveBeenCalledWith("3R9t9afiDoNe");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(pngSize(new Uint8Array(await res.arrayBuffer()))).toEqual([1200, 630]);
  });

  it("any other lookup failure throws, so nothing is cached as missing", async () => {
    callDetail.mockRejectedValue(new Error("connection reset"));
    await expect(Image(params("3R9t9afiDoNe"))).rejects.toThrow("connection reset");
    callDetail.mockRejectedValue(new HttpError(502, "upstream"));
    await expect(Image(params("3R9t9afiDoNe"))).rejects.toThrow("upstream");
  });
});
