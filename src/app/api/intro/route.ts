import { demoMode, json, searchParams, type DemoMode } from "@/lib/server/http";
import { getMarkBars, getMarkPrice } from "@/lib/server/phoenix";
import { SETTLED } from "@/lib/server/score";
import { rpcCall } from "@/lib/server/solana";
import { rankedBoard } from "@/lib/server/views";
import type { CallView } from "@/lib/types";
// The frozen response contract (DESIGN §5.8). Type-only, erased at compile time
// — see the note where this file's own duplicate declarations used to be.
import type { IntroData, LeaderRow } from "@/stage/types";

/**
 * GET /api/intro — the intro's one payload (DESIGN §5.8, BUILD-PLAN §3).
 *
 * Every live number in the intro comes from here, fetched once by one hook
 * (`src/intro/useIntroData.ts`, owner `domA`). No card, tape, ply or world
 * module fetches anything of its own, which is why this route owes them all
 * seven fields on every single response, including the responses where every
 * upstream is unreachable.
 *
 * That obligation is the whole design of this file. The intro is a scrubbed
 * scroll animation: a card that renders `undefined` does not show a spinner,
 * it shows a hole in a beat the camera is already flying through. So the
 * handler cannot fail. Each source runs under its own 2 s timeout inside one
 * `Promise.allSettled`, every rejection falls back to the documented column of
 * §5.8's table, and the response is assembled from whatever survived. Four
 * dead upstreams cost one 2 s wait in total, not four, which is what keeps the
 * whole response inside its 2.5 s budget.
 *
 * It is also the only file under `src/app/api/**` any owner may touch
 * (BUILD-PLAN §1 rule 4); everything else there is frozen. It therefore reads
 * `src/lib/server/*` and writes nothing back.
 */

/** Per-source budget. Four sources race in parallel, so this is also the floor on total latency. */
const SOURCE_TIMEOUT_MS = 2_000;

/** DESIGN §5.8: `ridge` is 120 daily closes, oldest first. */
const RIDGE_DAYS = 120;

/** §4.6: the featured call is drawn from the last 50 settled, newest first. */
const FEATURED_WINDOW = 50;

/**
 * §5.8: the loader's documented mark fallback (never printed: every intro consumer prints a dash).
 * `?shot=1` pins INTRO_SHOT, the example call (src/stage/exampleCall.ts), not this.
 */
const FALLBACK_MARK = 142.31;

/**
 * How long this instance may answer `cache` with its last live mark after Phoenix stops answering.
 * Five minutes is sixty 5 s polls: it bridges a timed-out read (the 2 s cap, which a cold socket
 * or a 429 back-off can blow) without ever letting a price older than a few minutes stand in as
 * "the last live mark". Past it the answer is `fallback`, and the intro prints a dash.
 */
const CACHE_MAX_AGE_MS = 5 * 60_000;

/*
 * The response shape is the FROZEN contract's, imported, not a second copy.
 *
 * This file used to declare its own `IntroData` and `LeaderRow`. They were
 * DESIGN §5.8-correct and `src/stage/types.ts` was not, and because the two
 * declarations never met, `tsc` stayed green over a six-field disagreement
 * between the wire and the type ten owners build against — `at` was `number`
 * here and `string` there, `source` carried a `'partial'` that exists nowhere
 * in DESIGN. The duplication is what hid it, so the duplication is gone: one
 * declaration, one truth, and the next drift is a compile error.
 *
 * Importing `@/stage/*` from a route is a type-only import and erases to
 * nothing — `import type` emits no require, so no stage byte, and no `three`
 * or `gsap` byte, can reach a bundle through this line. `scripts/check-boundary.mjs`
 * proves that against the built chunks on every hand-off, and eslint's
 * STAGE_ONLY globs (`src/components/**`, `src/app/(app)/**`, `src/design/**`)
 * deliberately do not cover `src/app/api/**`: this is server-only code that is
 * never sent to a browser at all.
 *
 * The import itself sits with the others at the top of the file.
 */

/**
 * Reject at `ms` instead of waiting on a hung socket.
 *
 * The underlying helpers take their own timeouts, but they are not all the same
 * and not all of them are reachable from here: `getMarkBars` fans out to as
 * many as four chunk requests at a time, each with its own budget, so its worst
 * case is a multiple of any single socket timeout. This caps the whole source
 * regardless of how many requests it made internally.
 */
function withTimeout<T>(work: Promise<T>, label: string, ms = SOURCE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

const value = <T>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);

const realPrice = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/**
 * The last mark this instance read live from Phoenix, and when (ERRATA 2026-12-03 19:10).
 *
 * `source` describes the SOL MARK, the one number on the page a reader could act on:
 *
 *   live      Phoenix answered on THIS request; `solMark` is that read.
 *   cache     Phoenix did not answer, but this instance read it live within CACHE_MAX_AGE_MS;
 *             `solMark` is that earlier live read, never the constant.
 *   fallback  no live read to stand on; `solMark` is §5.8's documented constant, which every
 *             intro consumer prints as a dash. The constant is NEVER labelled `cache`.
 *
 * It used to describe the two primaries together — `live` only if both answered, `cache` if one
 * did — so a dead Phoenix with a live RPC answered `cache` with 142.31 against a market near 68
 * (the art director polled it; this file's forced-fallback control reproduced it), and a cold RPC
 * with a live Phoenix answered `cache` with a fresh mark. The first printed a price no one read;
 * the second hid one that was read. The slot needs no label of its own: a non-zero slot is always
 * a real chain slot (the RPC's, or the one the mark was observed at), and `0` prints dashes.
 *
 * Module scope is per server instance, which is the honest scope: an instance only vouches for a
 * read it made itself.
 */
let lastLive: { price: number; readAt: number } | null = null;

/** Settled calls, newest first, by the same key `callerStats` sorts on. */
function settledNewestFirst(calls: CallView[]): CallView[] {
  return calls
    .filter((c) => SETTLED.has(c.status) && c.returnPct != null)
    .sort(
      (a, b) =>
        Date.parse(b.exitAt ?? b.createdAt) - Date.parse(a.exitAt ?? a.createdAt) || b.slot - a.slot,
    );
}

/**
 * A `LeaderRow` as the wire carries it to the LEADERBOARD ply (src/intro/Plies.tsx). The frozen
 * contract (`src/stage/types.ts`) is unchanged; these two flags ride along on the row:
 *
 *   demo     the caller's every call is a seeded demo row: the ply prints it with the DEMO tag.
 *   example  the row is in the example segment (ERRATA 2026-12-04 22:20): it follows every live
 *            row, and the ply prints the example rule above the first one. Only in "fill" mode.
 */
export type WireLeaderRow = LeaderRow & { demo?: true; example?: true };

/**
 * `featuredId` and `top5` in one board read (views.rankedBoard).
 *
 * They are one source because they are one query: splitting them would read the
 * whole call table twice, and `allCalls` is the most expensive thing this route
 * does. §5.8 polls them at the same 30 s interval for the same reason.
 *
 * The board is the app's: in "fill" mode (no flag) the live callers, then — while the live tape
 * holds fewer than FILL_BELOW calls — the demo callers after them, each ranked on its own rows.
 * `featuredId` is "See a live receipt" (§4.6), so it is drawn from live rows only, in every
 * mode: an example never stands in for a live receipt (r18 H18-02: under `?demo=on` the CTA
 * opened a seeded demo receipt). With no live winner it is null and the beat prints its fallback.
 */
async function board(mode: DemoMode): Promise<{ featuredId: string | null; top5: WireLeaderRow[]; fill: boolean }> {
  const { callers, fill, byCaller } = await rankedBoard("return", mode);
  const calls = [...byCaller.values()].flat().filter((c) => !c.demo);

  // §4.6: the newest WINNING call among the last 50 settled — not merely the
  // newest settled one, which on a bad week would feature a stopped-out call on
  // the beat whose whole argument is that the record is honest either way.
  const recent = settledNewestFirst(calls).slice(0, FEATURED_WINDOW);
  const featuredId = recent.find((c) => c.status === "target")?.id ?? null;

  const top5: WireLeaderRow[] = callers.slice(0, 5).map((s, i) => ({
    rank: i + 1,
    wallet: s.wallet,
    calls: s.calls,
    // `CallerStats` already carries winRate as 0..1 but avgReturnPct in
    // percent; §5.8 rule 5 says fractions stay fractions all the way to
    // `DotoNum`, so the conversion happens once, here, and never again.
    winRate: s.winRate ?? 0,
    avgReturn: (s.avgReturnPct ?? 0) / 100,
    last10: settledNewestFirst(byCaller.get(s.wallet) ?? [])
      .slice(0, 10)
      .map((c) => ((c.returnPct as number) > 0 ? "W" : "L")),
    ...(s.demo ? { demo: true as const } : {}),
    ...(s.demo && fill ? { example: true as const } : {}),
  }));

  return { featuredId, top5, fill };
}

/** 120 daily closes, oldest first, raw USD (§1.5, §5.8). */
async function ridgeSeries(): Promise<number[]> {
  const to = Date.now();
  const bars = await getMarkBars("SOL", to - RIDGE_DAYS * 86_400_000, to, "1d");
  return bars.map((b) => b.c);
}

/**
 * The fallback column of §5.8's table, whole.
 *
 * `ridge` falls back to `[]` rather than to the seeded series: the seeded
 * 120-point ridge lives in `src/stage/kit/horizon.ts` (owner `kitC`), which is
 * client-side WebGL code this server route must not import, and shipping a
 * second copy of those 120 numbers here would be two sources for one constant.
 * An empty array is the unambiguous "no live series" sentinel, and
 * `useIntroData` substitutes the seeded one. `ridge.length === 0` is the test.
 */
function fallback(at: string): IntroData {
  return {
    slot: 0,
    solMark: FALLBACK_MARK,
    at,
    source: "fallback",
    featuredId: null,
    top5: [],
    ridge: [],
  };
}

export async function GET(req: Request) {
  const at = new Date().toISOString();
  const q = searchParams(req);

  // §5.8 rule 4 and §1 rule 7: under `?shot=1` every field takes the fallback
  // column and no fetch is issued at all, so an acceptance still is
  // byte-comparable between runs and between machines.
  if (q.shot != null) return json(fallback(at), { maxAge: 5, swr: 25 });

  try {
    const mode = demoMode(q);
    // `?hud=1`: the /app header's HUD, which polls every 5 s and prints only the slot and the SOL
    // mark. It skips the board (since the example fill, a COUNT and two full call reads ranked
    // twice) and the 120-day ridge; the answer still carries all seven fields, `top5: []` and
    // `ridge: []` being their documented "unknown". The intro's own poll never sends it.
    const hud = q.hud != null;
    const [slotR, markR, boardR, ridgeR] = await Promise.allSettled([
      withTimeout(
        rpcCall<number>("getSlot", [{ commitment: "confirmed" }], {
          retries: 0,
          timeoutMs: SOURCE_TIMEOUT_MS,
        }),
        "getSlot",
      ),
      withTimeout(getMarkPrice("SOL"), "mark-price"),
      hud ? Promise.resolve(null) : withTimeout(board(mode), "board"),
      hud ? Promise.resolve(null) : withTimeout(ridgeSeries(), "ridge"),
    ]);

    const read = value(markR);
    const mark = read && realPrice(read.price) ? read : null;
    const chainSlot = value(slotR);
    const b = value(boardR);
    const now = Date.now();

    // The mark price carries the Solana slot it was observed at, so when the
    // RPC is down but Phoenix is up the HUD still prints a real slot instead of
    // nine em dashes. Both are "a Solana slot"; neither is invented.
    const slot = chainSlot ?? (mark && mark.slot > 0 ? mark.slot : 0);

    // `source` is the mark's provenance (see `lastLive`): a fresh read, this
    // instance's last fresh read, or nothing — and only "nothing" carries the
    // constant.
    if (mark) lastLive = { price: mark.price, readAt: now };
    const held = !mark && lastLive && now - lastLive.readAt <= CACHE_MAX_AGE_MS ? lastLive : null;
    const source: IntroData["source"] = mark ? "live" : held ? "cache" : "fallback";
    const solMark = mark ? mark.price : held ? held.price : FALLBACK_MARK;

    // `fill` (beside the frozen seven): whether the example fill was due on this read, or `null`
    // when the board read failed or was skipped (`?hud=1`), so the LEADERBOARD ply can tell an
    // empty board from a failed one (ERRATA 2026-12-05 09:15; src/intro/useIntroData.ts).
    const body: IntroData & { fill: boolean | null } = {
      slot,
      solMark,
      at,
      source,
      featuredId: b?.featuredId ?? null,
      top5: b?.top5 ?? [],
      ridge: value(ridgeR) ?? [],
      fill: b ? b.fill : null,
    };
    return json(body, { maxAge: 5, swr: 25 });
  } catch (e) {
    // Unreachable by design — every source is already settled individually —
    // but a 502 here would blank every live number in the intro at once, so the
    // last resort is still seven valid fields.
    console.error("[api/intro]", e);
    return json(fallback(at), { maxAge: 5, swr: 25 });
  }
}
