// ERRATA 2026-12-04 19:45, demo data: the seed's guard, its write path with the DB mocked, and its
// entry check. Nothing here reaches Phoenix: every seed dependency is injected. Only the last block
// ("a full judged board", ERRATA 2026-12-06 01:55) opens a database: an in-memory PGlite
// (vitest.config's PGLITE_DATA_DIR=memory://), read back through the app's own board code with the
// network mocked, as src/lib/server/exampleFill.test.ts does.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { entryInCandle, stampCandle } from "@/components/call/entryCheck";
import type { NewCall, NewTake } from "@/lib/server/store";
import type { Bar } from "@/lib/types";
import { GET as introGET, type WireLeaderRow } from "@/app/api/intro/route";
import { GET as boardGET } from "@/app/api/leaderboard/route";
import { closeDb, getDb } from "@/lib/server/db";
import { _truncateAll, countLiveCalls, insertCall, insertTake } from "@/lib/server/store";
import { leaderboard, rankedBoard } from "@/lib/server/views";
import { ALLOW_DATABASE_URL, DEMO_CALLERS, PLAN, databaseGuard, runSeed, type SeedDeps } from "./seed-demo";

// The board's read path prices rows with Phoenix marks and asks Solana and Flight for the slot and
// the builder flag; none of that is the seed's, so it is answered here and never leaves the process.
vi.mock("@/lib/server/phoenix", async (orig) => {
  const real = await orig<typeof import("@/lib/server/phoenix")>();
  return {
    ...real,
    getCachedMarks: vi.fn(async () => new Map([["SOL", 100]])),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", price: 100, slot: 5 })),
    getMarkBars: vi.fn(async () => []),
  };
});
vi.mock("@/lib/server/solana", async (orig) => {
  const real = await orig<typeof import("@/lib/server/solana")>();
  return { ...real, rpcCall: vi.fn(async () => 7) };
});
vi.mock("@/lib/server/flight", async (orig) => {
  const real = await orig<typeof import("@/lib/server/flight")>();
  return { ...real, getBuilderInfo: vi.fn(async () => undefined) };
});
vi.mock("@/lib/server/settle", async (orig) => {
  const real = await orig<typeof import("@/lib/server/settle")>();
  return { ...real, refreshOpenCalls: vi.fn(async () => {}) };
});

const NOW = Date.UTC(2026, 11, 4, 19, 56, 30);
const PG_ENV = { DATABASE_URL: "postgres://seed-test.invalid/db" };

/** A flat-ish one-minute series that covers every minute the seed asks for. */
function bars(fromMs: number, toMs: number): Bar[] {
  const out: Bar[] = [];
  for (let t = Math.floor(fromMs / 60_000) * 60_000; t < toMs; t += 60_000) {
    const mid = 100 + Math.sin(t / 3.6e6);
    out.push({ t, o: mid, h: mid + 0.2, l: mid - 0.2, c: mid + 0.05 });
  }
  return out;
}

function deps(over: Partial<SeedDeps> = {}) {
  const calls: NewCall[] = [];
  const takes: NewTake[] = [];
  const queries: string[] = [];
  const lines: string[] = [];
  const errors: string[] = [];
  let w = 0;
  const d: SeedDeps = {
    getDb: vi.fn(async () => ({
      kind: "postgres" as const,
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        return [] as never[];
      }),
    })),
    closeDb: vi.fn(async () => {}),
    getMarketConfig: vi.fn(async (symbol: string) => ({ symbol })),
    getMarkBars: vi.fn(async (_s: string, from: number, to: number) => bars(from, to)),
    insertCall: vi.fn(async (c: NewCall) => {
      calls.push(c);
      return true;
    }),
    insertTake: vi.fn(async (t: NewTake) => {
      takes.push(t);
      return true;
    }),
    now: () => NOW,
    // padded with a letter no counter prints, so every wallet is its own (a "1" pad made the 1st and the 11th the same)
    wallet: () => `Wallet${String(++w).padStart(38, "z")}`,
    log: (l) => lines.push(l),
    error: (l) => errors.push(l),
    ...over,
  };
  return { d, calls, takes, queries, lines, errors };
}

describe("seed-demo: where it may write", () => {
  it("refuses a DATABASE_URL database without the flag, before opening anything", async () => {
    expect(databaseGuard(PG_ENV, [])).toMatchObject({ ok: false });
    expect(databaseGuard(PG_ENV, ["--refresh"])).toMatchObject({ ok: false });
    const { d, errors } = deps();
    expect(await runSeed([], PG_ENV, d)).toBe(1);
    expect(d.getDb).not.toHaveBeenCalled();
    expect(d.insertCall).not.toHaveBeenCalled();
    expect(errors.join("\n")).toContain(ALLOW_DATABASE_URL);
    expect(errors.join("\n")).not.toContain(PG_ENV.DATABASE_URL);
  });

  it("refuses --check on a DATABASE_URL database without the flag too: opening it migrates", async () => {
    expect(databaseGuard(PG_ENV, ["--check"])).toMatchObject({ ok: false });
    const { d, errors } = deps();
    expect(await runSeed(["--check"], PG_ENV, d)).toBe(1);
    expect(d.getDb).not.toHaveBeenCalled();
    expect(errors.join("\n")).toMatch(/refuses to open the DATABASE_URL database without --allow-database-url/);
    expect(errors.join("\n")).not.toContain(PG_ENV.DATABASE_URL);
  });

  it("allows PGlite in every mode, and DATABASE_URL with --allow-database-url", () => {
    expect(databaseGuard({}, [])).toEqual({ ok: true });
    expect(databaseGuard({}, ["--check"])).toEqual({ ok: true });
    expect(databaseGuard(PG_ENV, [ALLOW_DATABASE_URL])).toEqual({ ok: true });
    expect(databaseGuard(PG_ENV, ["--check", ALLOW_DATABASE_URL])).toEqual({ ok: true });
  });

  it("with the flag it writes every planned row to that database, each one flagged demo", async () => {
    const { d, calls, takes, lines } = deps();
    expect(await runSeed(["--refresh", ALLOW_DATABASE_URL], PG_ENV, d)).toBe(0);
    expect(calls).toHaveLength(PLAN.length);
    expect(calls.every((c) => c.demo === true)).toBe(true);
    expect(takes.length).toBeGreaterThan(0);
    expect(takes.every((t) => t.demo === true)).toBe(true);
    expect(lines[0]).toBe("DB: postgres at DATABASE_URL (every row flagged demo = true)");
    // at least two calls stay open for the week (ERRATA 2026-12-04 14:55)
    expect(calls.filter((c) => c.status === "open").length).toBeGreaterThanOrEqual(2);
  });

  it("--check reads only, and fails a host whose open demo calls run out within a day", async () => {
    const open = (id: string, hours: number) => ({ id, market: "SOL", dir: "long", expires_at: new Date(NOW + hours * 3_600_000) });
    const run = async (rows: ReturnType<typeof open>[]) => {
      const { d, queries, errors } = deps({
        getDb: vi.fn(async () => ({
          kind: "postgres" as const,
          query: vi.fn(async (sql: string) => {
            queries.push(sql);
            return rows as never[];
          }),
        })),
      });
      const code = await runSeed(["--check", ALLOW_DATABASE_URL], PG_ENV, d);
      expect(queries.every((q) => q.startsWith("SELECT"))).toBe(true);
      expect(d.insertCall).not.toHaveBeenCalled();
      return { code, errors };
    };
    expect((await run([open("a", 30), open("b", 50)])).code).toBe(0);
    const short = await run([open("a", 30), open("b", 5)]);
    expect(short.code).toBe(1);
    expect(short.errors.join("\n")).toMatch(/CHECK FAILED: 1 open demo call\(s\) outlive the next 24 h; need 2\. Run --refresh\./);
  });
});

describe("seed-demo: every entry is checked against its stamp minute's one-minute candle", () => {
  it("each written entry lies inside the candle VerifyPanel reads for it", async () => {
    const { d, calls } = deps();
    await runSeed([], {}, d);
    for (const c of calls) {
      const series = bars(c.createdAt.getTime() - 120_000, c.createdAt.getTime() + 120_000);
      const candle = stampCandle(series, c.createdAt.getTime());
      expect(candle).not.toBeNull();
      expect(entryInCandle(c.entry!, candle!)).toBe(true);
      // and the stamp sits mid-minute, like a real receipt
      expect(c.createdAt.getTime() % 60_000).toBe(17_000);
    }
  });

  it("fails loudly and writes nothing when a candle cannot be fetched", async () => {
    const { d, errors, queries } = deps({
      getMarkBars: vi.fn(async (s: string, from: number, to: number) => {
        if (s === "NVDA") throw new Error("Phoenix 503");
        return bars(from, to);
      }),
    });
    expect(await runSeed(["--refresh"], {}, d)).toBe(1);
    expect(d.insertCall).not.toHaveBeenCalled();
    expect(queries.some((q) => q.startsWith("DELETE"))).toBe(false); // --refresh kept the old rows
    expect(errors.join("\n")).toMatch(/SEED FAILED, nothing written: no Phoenix one-minute mark candle for NVDA at .* UTC/);
  });

  it("fails when Phoenix has no candle for the stamp minute (a gap), never falling back to another one", async () => {
    const { d, errors } = deps({
      getMarkBars: vi.fn(async (s: string, from: number, to: number) =>
        bars(from, to).filter((b) => !(s === "ETH" && b.t === Math.floor((from + 120_000) / 60_000) * 60_000)),
      ),
    });
    expect(await runSeed([], {}, d)).toBe(1);
    expect(d.insertCall).not.toHaveBeenCalled();
    expect(errors.join("\n")).toMatch(/no Phoenix one-minute mark candle for ETH .* returned none for that minute/);
  });
});

// ---------------------------------------------------------------- a full judged board

/**
 * ERRATA 2026-12-06 01:55, "A full judged board": the LEADERBOARD ply, /leaderboard's first five and
 * /app's rail print five rows, and with no live caller every one of them is an example caller, so
 * the seed writes at least five. Four (the seed before this) left a blank row of paper under the
 * last example at every width (+40 px at 1440, +71 at 390).
 */
describe("seed-demo: five example callers (the plan)", () => {
  const H = 3_600_000;

  it("names DEMO_CALLERS (at least 5) callers, and every one of them makes a call", () => {
    expect(DEMO_CALLERS).toBeGreaterThanOrEqual(5);
    expect(PLAN.every((p) => Number.isInteger(p.who) && p.who >= 0 && p.who < DEMO_CALLERS)).toBe(true);
    expect([...new Set(PLAN.map((p) => p.who))].sort((a, b) => a - b)).toEqual(Array.from({ length: DEMO_CALLERS }, (_, i) => i));
  });

  it("gives every caller two calls that settle by the plan alone, off NVDA, so each prints a record whatever the market did", () => {
    for (let who = 0; who < DEMO_CALLERS; who++) {
      // expired at least an hour before the seed runs: settled from the candles, never left open
      const settles = PLAN.filter((p) => p.who === who && p.market !== "NVDA" && p.hoursAgo - p.horizonH >= 1);
      expect(settles.length, `caller ${who + 1}`).toBeGreaterThanOrEqual(2);
    }
  });

  it("writes five distinct wallets, each with at least two settled calls, and keeps every earlier id", async () => {
    const { d, calls, lines } = deps();
    expect(await runSeed([], {}, d)).toBe(0);
    const wallets = [...new Set(calls.map((c) => c.caller))];
    expect(wallets).toHaveLength(DEMO_CALLERS);
    for (const w of wallets) expect(calls.filter((c) => c.caller === w && c.status !== "open").length).toBeGreaterThanOrEqual(2);
    expect(lines.join("\n")).toContain(`by ${DEMO_CALLERS} example callers`);
    // New rows are appended, so the pseudo-random ids of the earlier ones hold: the three week-long
    // open calls keep the ids that src/components/call/{seededRow,ticketFit}.test.ts pin.
    expect(calls.filter((c) => c.horizonSecs === 168 * 3600).map((c) => c.id)).toEqual(["4g3qZ7svWpyN", "TnvipXiGQSJy", "3oNPzejQhwTu"]);
    // and the earlier rows' outcomes are still in their places (the 2 open-for-a-week checks above)
    expect(calls.filter((c) => c.status === "open" && c.expiresAt.getTime() - NOW > 24 * H).length).toBeGreaterThanOrEqual(2);
  });

  it("keeps five callers with records when Phoenix does not list NVDA (its row is skipped)", async () => {
    const { d, calls } = deps({ getMarketConfig: vi.fn(async (s: string) => (s === "NVDA" ? null : { symbol: s })) });
    expect(await runSeed([], {}, d)).toBe(0);
    expect(calls.some((c) => c.market === "NVDA")).toBe(false);
    const wallets = [...new Set(calls.map((c) => c.caller))];
    expect(wallets).toHaveLength(DEMO_CALLERS);
    for (const w of wallets) expect(calls.filter((c) => c.caller === w && c.status !== "open").length).toBeGreaterThanOrEqual(2);
  });

  it("never lists one wallet twice under a call's COPIED BY: every take on a call is a different follower", async () => {
    const { d, calls, takes } = deps();
    expect(await runSeed([], {}, d)).toBe(0);
    const byCall = new Map<string, string[]>();
    for (const t of takes) byCall.set(t.callId, [...(byCall.get(t.callId) ?? []), t.taker]);
    expect(byCall.size).toBeGreaterThan(0);
    for (const [id, takers] of byCall) expect(new Set(takers).size, `call ${id}: ${takers.join(", ")}`).toBe(takers.length);
    // and every taker is one of the six example followers, never a caller (a caller never copies itself)
    const callers = new Set(calls.map((c) => c.caller));
    expect(new Set(takes.map((t) => t.taker)).size).toBeLessThanOrEqual(6);
    expect(takes.some((t) => callers.has(t.taker))).toBe(false);
  });

  it("--check says how many example callers the board has, and still passes on its open calls alone", async () => {
    const run = async (callers: number) => {
      const open = (id: string, hours: number) => ({ id, market: "SOL", dir: "long", expires_at: new Date(NOW + hours * H) });
      const { d, lines, errors } = deps({
        getDb: vi.fn(async () => ({
          kind: "pglite" as const,
          query: vi.fn(async (sql: string) => (sql.includes("COUNT(DISTINCT caller)") ? [{ n: callers }] : [open("a", 30), open("b", 50)]) as never[]),
        })),
      });
      return { code: await runSeed(["--check"], {}, d), out: lines.join("\n"), errors };
    };
    const full = await run(5);
    expect(full.code).toBe(0);
    expect(full.out).toContain("Example callers on the board: 5 (it prints 5 rows).");
    const thin = await run(4);
    expect(thin.code).toBe(0); // a notice, not a failure: the Take flow's bar is the open calls
    expect(thin.out).toContain("Example callers on the board: 4, fewer than the 5 rows it prints: run --refresh.");
    expect(thin.errors).toEqual([]);
  });
});

describe("seed-demo: the seeded board as the app reads it (PGlite, the app's own board code)", () => {
  const H = 3_600_000;
  const LIVE = (i: number) => `LiveCaller${i}`.padEnd(44, "1");

  /** The seed, written by the real store into the in-memory PGlite; the candles are the flat series. */
  async function seed(over: Partial<SeedDeps> = {}) {
    const { d, errors } = deps({ getDb: () => getDb(), closeDb: async () => {}, insertCall, insertTake, ...over });
    expect(await runSeed([], {}, d)).toBe(0);
    expect(errors).toEqual([]);
  }

  /** n live callers, one settled call each, older than every demo call. */
  async function live(n: number) {
    for (let i = 0; i < n; i++) {
      const at = NOW - (80 + i) * H;
      await insertCall({
        id: `Live${i}`.padEnd(12, "0"),
        sig: `LiveSig${i}`.padEnd(88, "z"),
        caller: LIVE(i),
        market: "SOL",
        dir: "long",
        tp: 104,
        sl: 98,
        horizonSecs: 4 * 3600,
        note: null,
        memo: "RCPT1 {}",
        slot: 9_000 + i,
        createdAt: new Date(at),
        expiresAt: new Date(at + 4 * H),
        entry: 100,
        entrySlot: 9_001 + i,
        entrySource: "mark",
        status: "target",
        exitPrice: 104,
        exitAt: new Date(at + H),
        returnPct: 4,
        settledAt: new Date(at + H),
        demo: false,
      });
    }
  }

  beforeEach(async () => {
    await getDb();
    await _truncateAll();
  });
  afterAll(() => closeDb());

  describe.each([0, 1, 3])("with %i live callers", (n) => {
    beforeEach(async () => {
      await seed();
      await live(n);
    });

    it("the board's five rows are full: the live callers first, then example callers to the fifth", async () => {
      expect(await countLiveCalls()).toBe(n); // an example never counts toward a live number
      const board = await leaderboard("return", 5, "fill");
      expect(board.fill).toBe(true);
      expect(board.callers).toHaveLength(5);
      expect(board.callers.slice(0, n).map((s) => s.wallet)).toEqual(Array.from({ length: n }, (_, i) => LIVE(i)));
      expect(board.callers.slice(0, n).some((s) => s.demo)).toBe(false);
      expect(board.callers.slice(n).every((s) => s.demo === true)).toBe(true);
      // the whole example segment is the seed's five callers, each with a record of its own
      const all = await rankedBoard("return", "fill");
      const examples = all.callers.filter((s) => s.demo);
      expect(examples).toHaveLength(DEMO_CALLERS);
      for (const s of examples) expect(s.settled).toBeGreaterThanOrEqual(2);
    });

    it("?demo=0 never shows an example: the live callers alone", async () => {
      const off = await leaderboard("return", 5, "off");
      expect(off.fill).toBe(false);
      expect(off.callers.map((s) => s.wallet)).toEqual(Array.from({ length: n }, (_, i) => LIVE(i)));
    });

    it("the intro's LEADERBOARD ply gets five rows: live ranked, then examples flagged DEMO and EXAMPLE", async () => {
      const get = async (q = "") => (await (await introGET(new Request(`http://x/api/intro${q}`))).json()) as { top5: WireLeaderRow[]; fill: boolean };
      const plain = await get();
      expect(plain.fill).toBe(true);
      expect(plain.top5).toHaveLength(5);
      expect(plain.top5.slice(0, n).every((r) => !r.demo && !r.example)).toBe(true);
      expect(plain.top5.slice(n).every((r) => r.demo === true && r.example === true)).toBe(true);
      for (const r of plain.top5.slice(n)) expect(r.last10.length).toBeGreaterThanOrEqual(2);
      const off = await get("?demo=0");
      expect(off.top5).toHaveLength(n);
      expect(off.top5.some((r) => r.demo || r.example)).toBe(false);
    });

    it("/leaderboard and /app's rail (GET /api/leaderboard?limit=5) get five callers; ?demo=0 the live ones", async () => {
      const get = async (q: string) => (await (await boardGET(new Request(`http://x/api/leaderboard?${q}`))).json()) as { callers: { demo?: boolean }[]; fill: boolean };
      const rail = await get("limit=5");
      expect([rail.fill, rail.callers.length, rail.callers.filter((c) => c.demo).length]).toEqual([true, 5, 5 - n]);
      const off = await get("limit=5&demo=0");
      expect([off.fill, off.callers.length, off.callers.some((c) => c.demo)]).toEqual([false, n, false]);
    });
  });

  it("five example callers even when Phoenix does not list NVDA", async () => {
    await seed({ getMarketConfig: vi.fn(async (s: string) => (s === "NVDA" ? null : { symbol: s })) });
    const board = await leaderboard("return", 5, "fill");
    expect(board.callers).toHaveLength(5);
    expect(board.callers.every((s) => s.demo === true && s.settled >= 2)).toBe(true);
  });
});
