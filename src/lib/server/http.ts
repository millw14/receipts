// Shared helpers for route handlers: JSON responses, typed errors, zod parsing.
import bs58 from "bs58";
import { after } from "next/server";
import { z } from "zod";

/** Error with an HTTP status; thrown anywhere in server code, rendered by `handle`. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg);
export const notFound = (msg: string) => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);

export function json(data: unknown, init?: { status?: number; maxAge?: number; swr?: number }) {
  const headers: Record<string, string> = { "content-type": "application/json; charset=utf-8" };
  if (init?.maxAge) {
    headers["cache-control"] = `public, max-age=0, s-maxage=${init.maxAge}, stale-while-revalidate=${init.swr ?? init.maxAge * 4}`;
  } else {
    headers["cache-control"] = "no-store";
  }
  return new Response(JSON.stringify(data), { status: init?.status ?? 200, headers });
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
  // Upstream (Phoenix / RPC) errors carry a status of their own; never leak stack traces.
  const status = (e as { status?: number })?.status;
  const message = e instanceof Error ? e.message : String(e);
  if (typeof status === "number" && status >= 400 && status < 500) {
    return json({ error: message }, { status: status === 404 ? 404 : 422 });
  }
  console.error("[api]", e);
  // The raw message stays in the log: it can carry a host path or a connection string, and it was
  // printed inside the page's VOID slip (HON-09). The page says what failed, not how.
  return json({ error: "A service behind this page didn’t answer" }, { status: 502 });
}

/** What /api/health says about a failed check: a code, never the error's own words. */
export type HealthError = "timeout" | "unreachable" | "misconfigured" | "error";

/**
 * A failed health check, as a code (r18, H18-06). The raw message can carry a host path, a
 * connection string or a user name (it printed the PGlite data directory's absolute path), so it
 * goes to the log only, as `errorResponse` does with every other route's (HON-09).
 */
export function healthError(e: unknown): HealthError {
  const err = e as { name?: unknown; code?: unknown; status?: unknown; message?: unknown } | null | undefined;
  const name = typeof err?.name === "string" ? err.name : "";
  const code = typeof err?.code === "string" ? err.code : "";
  const msg = typeof err?.message === "string" ? err.message : String(e);
  if (name === "TimeoutError" || name === "AbortError" || code === "ETIMEDOUT" || /timed? ?out/i.test(msg)) return "timeout";
  if (
    ["ENOENT", "EEXIST", "EACCES", "EPERM", "ENOTDIR", "EISDIR", "ERR_INVALID_URL"].includes(code) ||
    /EEXIST|ENOENT|EACCES|ENOTDIR|invalid url|password authentication|does not exist|not set/i.test(msg)
  ) {
    return "misconfigured";
  }
  if (
    err?.status === 503 ||
    ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH"].includes(code) ||
    /unreachable|ECONNREFUSED|ENOTFOUND|fetch failed|network/i.test(msg)
  ) {
    return "unreachable";
  }
  return "error";
}

/** Wrap a handler body: any thrown error becomes a JSON `{error}` response. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Run work after the response is sent (Next `after`). Outside a request scope (scripts,
 * tests) it simply runs detached. Errors are logged, never thrown.
 */
export function background(fn: () => Promise<unknown>) {
  const run = () => fn().catch((e) => console.warn("[background]", (e as Error)?.message ?? e));
  try {
    after(run);
  } catch {
    void run();
  }
}

/**
 * How a read treats the seeded demo rows (ERRATA 2026-12-04 22:20, "never an empty first impression").
 *
 *   on    ?demo=1 or SHOW_DEMO=1: demo rows mixed in by time with the live ones, as before.
 *   off   ?demo=0: live rows only; an empty tape is an empty tape.
 *   fill  no flag: the live rows, then — only while the live tape holds fewer than FILL_BELOW
 *         calls (views.ts) — the demo rows after every live one, under a rule saying they are
 *         example data. A demo row never ranks, sorts or counts with a live one.
 *
 * SHOW_DEMO=1 wins over ?demo=0, as it always has: it is the deploy's own switch.
 */
export type DemoMode = "on" | "off" | "fill";

export function demoMode(q: Record<string, string>): DemoMode {
  if (q.demo === "1" || q.demo === "true" || process.env.SHOW_DEMO === "1") return "on";
  if (q.demo === "0" || q.demo === "false") return "off";
  return "fill";
}

/** Demo rows mixed in with the live ones: ?demo=1 or SHOW_DEMO=1 (see `demoMode`). */
export function wantsDemo(q: Record<string, string>): boolean {
  return demoMode(q) === "on";
}

function zodMessage(err: z.ZodError): string {
  const first = err.issues[0];
  if (!first) return "Invalid request";
  const path = first.path.length ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
}

export function parse<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw badRequest(zodMessage(r.error));
  return r.data;
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Body must be JSON");
  }
  return parse(schema, body);
}

export function searchParams(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  new URL(req.url).searchParams.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

// ---- shared field schemas ----

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;
const b58len = (s: string) => {
  try {
    return bs58.decode(s).length;
  } catch {
    return -1;
  }
};
export const zPubkey = z
  .string()
  .trim()
  .regex(BASE58, "must be a base58 address")
  .min(32, "must be a base58 address")
  .max(44, "must be a base58 address")
  .refine((s) => b58len(s) === 32, "must be a 32-byte base58 address");
export const zSig = z
  .string()
  .trim()
  .regex(BASE58, "must be a base58 signature")
  .min(64)
  .max(90)
  .refine((s) => b58len(s) === 64, "must be a 64-byte base58 signature");
export const zCallId = z.string().trim().regex(BASE58, "invalid call id").min(8).max(16);
export const zSymbol = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9._-]+$/, "invalid market symbol");
