// ERRATA 2026-12-04 19:45, demo data: the seed's guard, its write path with the DB mocked, and its
// entry check. Nothing here opens a database or reaches Phoenix: every dependency is injected.
import { describe, expect, it, vi } from "vitest";
import { entryInCandle, stampCandle } from "@/components/call/entryCheck";
import type { NewCall, NewTake } from "@/lib/server/store";
import type { Bar } from "@/lib/types";
import { ALLOW_DATABASE_URL, PLAN, databaseGuard, runSeed, type SeedDeps } from "./seed-demo";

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
    wallet: () => `Wallet${String(++w).padStart(38, "1")}`,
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
