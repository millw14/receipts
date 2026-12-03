import { json, searchParams, wantsDemo } from "@/lib/server/http";
import { getMarkBars, getMarkPrice } from "@/lib/server/phoenix";
import { callerStats, rankCallers, SETTLED } from "@/lib/server/score";
import { rpcCall } from "@/lib/server/solana";
import { allCalls, getProfiles } from "@/lib/server/store";
import { viewRows } from "@/lib/server/views";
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

/** §5.8: the loader's documented mark fallback, and the value `?shot=1` pins. */
const FALLBACK_MARK = 142.31;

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
 * `featuredId` and `top5` in one database read.
 *
 * They are one source because they are one query: splitting them would read the
 * whole call table twice, and `allCalls` is the most expensive thing this route
 * does. §5.8 polls them at the same 30 s interval for the same reason.
 */
async function board(demo: boolean): Promise<{ featuredId: string | null; top5: LeaderRow[] }> {
  const rows = await allCalls(demo);
  const calls = await viewRows(rows);

  // §4.6: the newest WINNING call among the last 50 settled — not merely the
  // newest settled one, which on a bad week would feature a stopped-out call on
  // the beat whose whole argument is that the record is honest either way.
  const recent = settledNewestFirst(calls).slice(0, FEATURED_WINDOW);
  const featuredId = recent.find((c) => c.status === "target")?.id ?? null;

  const byCaller = new Map<string, CallView[]>();
  for (const c of calls) {
    const list = byCaller.get(c.caller);
    if (list) list.push(c);
    else byCaller.set(c.caller, [c]);
  }
  const profiles = await getProfiles([...byCaller.keys()]);
  const ranked = rankCallers(
    [...byCaller.entries()].map(([w, cs]) =>
      callerStats(w, cs, profiles.get(w)?.builderRegistered ?? false),
    ),
    "return",
  ).slice(0, 5);

  const top5: LeaderRow[] = ranked.map((s, i) => ({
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
  }));

  return { featuredId, top5 };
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
    const demo = wantsDemo(q);
    const [slotR, markR, boardR, ridgeR] = await Promise.allSettled([
      withTimeout(
        rpcCall<number>("getSlot", [{ commitment: "confirmed" }], {
          retries: 0,
          timeoutMs: SOURCE_TIMEOUT_MS,
        }),
        "getSlot",
      ),
      withTimeout(getMarkPrice("SOL"), "mark-price"),
      withTimeout(board(demo), "board"),
      withTimeout(ridgeSeries(), "ridge"),
    ]);

    const mark = value(markR);
    const chainSlot = value(slotR);
    const b = value(boardR);

    // The mark price carries the Solana slot it was observed at, so when the
    // RPC is down but Phoenix is up the HUD still prints a real slot instead of
    // nine em dashes. Both are "a Solana slot"; neither is invented.
    const slot = chainSlot ?? mark?.slot ?? 0;

    // `live` only when BOTH 5 s primaries answered. §5.8 rule 2 exists so that
    // a stale mark is never shown as live, and a response that fell back on one
    // of the two is exactly that case — it is not live, and the LIVE chip must
    // not claim it is.
    const source: IntroData["source"] =
      chainSlot != null && mark != null ? "live" : chainSlot == null && mark == null ? "fallback" : "cache";

    const body: IntroData = {
      slot,
      solMark: mark?.price ?? FALLBACK_MARK,
      at,
      source,
      featuredId: b?.featuredId ?? null,
      top5: b?.top5 ?? [],
      ridge: value(ridgeR) ?? [],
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
