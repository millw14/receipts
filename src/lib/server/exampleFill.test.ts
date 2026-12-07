/**
 * The example fill (ERRATA 2026-12-04 22:20, "never an empty first impression"). app8.
 *
 * While the live tape (non-demo calls) holds fewer than FILL_BELOW (6) calls, a read with no demo
 * flag returns the live rows first and the seeded demo rows after them (`fill: true`); ?demo=0 is
 * live only, ?demo=1 (or SHOW_DEMO=1) mixes them by time as it always did. A demo row never ranks
 * or sorts with a live one, never counts toward a live number, and paging never repeats or drops
 * a row across the live/example boundary.
 *
 * Real PGlite (memory://), the real store, views and route handlers; only the network is mocked
 * (Phoenix marks, the Solana RPC, the builder flag, the background settle pass).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// PGlite boots (WASM + migrations) in the first hook: under a loaded machine (load average 26, four
// PGlite files in parallel) that took over vitest's default 10 s hook budget and failed the file's
// first test with a HookTimeoutError (r18 appF polish, scr/out/appF/p1/vitest-full-1.txt).
const PGLITE_HOOK_MS = 60_000;

vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getCachedMarks: vi.fn(async () => new Map([["SOL", 100]])),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", price: 100, slot: 5 })),
    getMarkBars: vi.fn(async () => []),
  };
});
vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return { ...real, rpcCall: vi.fn(async () => 7) };
});
vi.mock("./flight", async (orig) => {
  const real = await orig<typeof import("./flight")>();
  return { ...real, getBuilderInfo: vi.fn(async () => undefined) };
});
vi.mock("./settle", async (orig) => {
  const real = await orig<typeof import("./settle")>();
  return { ...real, refreshOpenCalls: vi.fn(async () => {}) };
});

const { closeDb, getDb } = await import("./db");
const { _truncateAll, insertCall, countLiveCalls } = await import("./store");
type NewCall = import("./store").NewCall;
const { demoMode, wantsDemo } = await import("./http");
const { DEMO_CURSOR, FILL_BELOW, callerPage, feedPage, leaderboard, rankedBoard } = await import("./views");
const { GET: callsGET } = await import("@/app/api/calls/route");
const { GET: boardGET } = await import("@/app/api/leaderboard/route");
const { GET: introGET } = await import("@/app/api/intro/route");
type WireLeaderRow = import("@/app/api/intro/route").WireLeaderRow;

const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);
const MIN = 60_000;
const w = (c: string) => c.repeat(44);
/** Three live wallets and two seeded ones; the last live wallet also has a demo row (see below). */
const LIVE = [w("L"), w("M"), w("N")];
const DEMO = [w("D"), w("E")];

let seq = 0;
function call(o: Partial<NewCall> & { caller: string; at: number }): NewCall {
  seq++;
  const id = `C${String(seq).padStart(11, "0")}`;
  const settled = o.status && o.status !== "open";
  return {
    id,
    sig: `S${seq}`.padEnd(88, "z"),
    market: "SOL",
    dir: "long",
    tp: 110,
    sl: 95,
    horizonSecs: 14400,
    note: null,
    memo: "RCPT1 {}",
    slot: 1000 + seq,
    createdAt: new Date(o.at),
    expiresAt: new Date(o.at + 14400_000),
    entry: 100,
    entrySlot: 1001 + seq,
    entrySource: "mark",
    status: "open",
    ...(settled ? { exitPrice: o.status === "target" ? 110 : 95, exitAt: new Date(o.at + 30 * MIN), settledAt: new Date(o.at + 30 * MIN) } : {}),
    ...o,
  };
}

/**
 * The seed: 5 demo calls, deliberately NEWER than every live call and with better returns, so any
 * interleave by time or by score would put a demo row first. One demo call is by a live wallet
 * (LIVE[2]); that wallet must stay on the live board alone, never repeated in the examples.
 */
async function seedDemo() {
  const at = T0 + 10 * 60 * MIN;
  await insertCall(call({ caller: DEMO[0], at: at + 1 * MIN, demo: true, status: "target", returnPct: 9 }));
  await insertCall(call({ caller: DEMO[0], at: at + 2 * MIN, demo: true, status: "target", returnPct: 8 }));
  await insertCall(call({ caller: DEMO[1], at: at + 3 * MIN, demo: true, status: "target", returnPct: 7 }));
  await insertCall(call({ caller: DEMO[1], at: at + 4 * MIN, demo: true, status: "open" }));
  await insertCall(call({ caller: LIVE[2], at: at + 5 * MIN, demo: true, status: "target", returnPct: 30 }));
}
const DEMO_N = 5;

/** n live calls, older than every demo call; the first is a winner (featured), the rest mixed. */
async function seedLive(n: number) {
  for (let i = 0; i < n; i++) {
    const status = i === 0 ? "target" : i % 3 === 1 ? "stopped" : i % 3 === 2 ? "open" : "target";
    const returnPct = status === "target" ? 1 + i / 10 : status === "stopped" ? -1 : undefined;
    await insertCall(call({ caller: LIVE[i % LIVE.length], at: T0 + i * MIN, status, ...(returnPct != null ? { returnPct } : {}) }));
  }
}

/** Every row of the tape in one mode, page by page; the ids in order, and the page count. */
async function pageAll(mode: "fill" | "off" | "on", limit: number) {
  const ids: string[] = [];
  const demo: boolean[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const p = await feedPage({ limit, cursor }, mode);
    for (const c of p.calls) {
      ids.push(c.id);
      demo.push(c.demo === true);
    }
    cursor = p.nextCursor;
    if (++pages > 100) throw new Error("runaway paging");
  } while (cursor);
  return { ids, demo, pages };
}

beforeEach(async () => {
  await getDb();
  await _truncateAll();
  seq = 0;
}, PGLITE_HOOK_MS);
afterAll(() => closeDb());

describe("demoMode: the three ways a read treats demo rows", () => {
  const prev = process.env.SHOW_DEMO;
  afterEach(() => {
    if (prev === undefined) delete process.env.SHOW_DEMO;
    else process.env.SHOW_DEMO = prev;
  });

  it("no flag is fill; ?demo=0 is off; ?demo=1 is on; SHOW_DEMO=1 wins over ?demo=0", () => {
    delete process.env.SHOW_DEMO;
    expect(demoMode({})).toBe("fill");
    expect(demoMode({ demo: "0" })).toBe("off");
    expect(demoMode({ demo: "false" })).toBe("off");
    expect(demoMode({ demo: "1" })).toBe("on");
    expect(demoMode({ demo: "true" })).toBe("on");
    expect(demoMode({ demo: "maybe" })).toBe("fill");
    expect(wantsDemo({})).toBe(false);
    process.env.SHOW_DEMO = "1";
    expect(demoMode({})).toBe("on");
    expect(demoMode({ demo: "0" })).toBe("on");
    expect(FILL_BELOW).toBe(6);
  });
});

describe.each([0, 1, 5, 6, 7])("with %i live calls and the demo seed", (n) => {
  beforeEach(async () => {
    await seedDemo();
    await seedLive(n);
  }, PGLITE_HOOK_MS);
  const fills = n < FILL_BELOW;

  it("the live count never includes a demo row", async () => {
    expect(await countLiveCalls()).toBe(n);
  });

  it(`/app's tape (no flag): ${fills ? "the live rows, then every demo row" : "the live rows only"}`, async () => {
    const p = await feedPage({ limit: 24 }, "fill");
    expect(p.fill).toBe(fills);
    const demo = p.calls.map((c) => c.demo === true);
    expect(demo.filter((d) => !d)).toHaveLength(n);
    expect(demo.filter(Boolean)).toHaveLength(fills ? DEMO_N : 0);
    // every live row before every demo row, though the demo rows are newer
    const firstDemo = demo.indexOf(true);
    if (firstDemo >= 0) expect(demo.slice(firstDemo).every(Boolean)).toBe(true);
    if (fills) expect(firstDemo).toBe(n);
    // each segment newest first
    const t = (i: number) => Date.parse(p.calls[i].createdAt);
    for (let i = 1; i < p.calls.length; i++) if (demo[i] === demo[i - 1]) expect(t(i)).toBeLessThanOrEqual(t(i - 1));
    expect(p.nextCursor).toBeNull();
  });

  it("?demo=0: live rows only, no fill; ?demo=1: everything by time, no fill", async () => {
    const off = await feedPage({ limit: 24 }, "off");
    expect(off.fill).toBe(false);
    expect(off.calls.every((c) => !c.demo)).toBe(true);
    expect(off.calls).toHaveLength(n);
    const on = await feedPage({ limit: 24 }, "on");
    expect(on.fill).toBe(false);
    expect(on.calls).toHaveLength(n + DEMO_N);
    // demo mode as before: newest first across both, so the (newer) demo rows lead
    expect(on.calls[0].demo).toBe(true);
  });

  it("the route handlers carry the flag: /api/calls and /api/leaderboard", async () => {
    const res = async (r: Response) => (await r.json()) as { calls?: { demo?: boolean }[]; callers?: { demo?: boolean }[]; fill: boolean };
    const plain = await res(await callsGET(new Request("http://x/api/calls?limit=24")));
    const off = await res(await callsGET(new Request("http://x/api/calls?limit=24&demo=0")));
    const on = await res(await callsGET(new Request("http://x/api/calls?limit=24&demo=1")));
    expect(plain.fill).toBe(fills);
    expect(plain.calls).toHaveLength(n + (fills ? DEMO_N : 0));
    expect([off.fill, off.calls!.length, off.calls!.some((c) => c.demo)]).toEqual([false, n, false]);
    expect([on.fill, on.calls!.length]).toEqual([false, n + DEMO_N]);
    const bPlain = await res(await boardGET(new Request("http://x/api/leaderboard?limit=50")));
    const bOff = await res(await boardGET(new Request("http://x/api/leaderboard?limit=50&demo=0")));
    expect(bPlain.fill).toBe(fills);
    expect(bOff.fill).toBe(false);
    expect(bOff.callers!.some((c) => c.demo)).toBe(false);
  });

  it("/leaderboard: every live caller above every example caller, each ranked on its own rows", async () => {
    const fill = await leaderboard("return", 50, "fill");
    const off = await leaderboard("return", 50, "off");
    expect(fill.fill).toBe(fills);
    expect(off.fill).toBe(false);
    const liveN = off.callers.length;
    // the live part of the filled board IS the live-only board: same callers, order and numbers
    expect(fill.callers.slice(0, liveN)).toEqual(off.callers);
    const rest = fill.callers.slice(liveN);
    expect(rest.every((s) => s.demo === true)).toBe(true);
    // LIVE[2] has a live row from n = 3 on; below that its one demo row makes it a seeded wallet
    const seeded = n < 3 ? [...DEMO, LIVE[2]] : DEMO;
    expect(rest.map((s) => s.wallet).sort()).toEqual(fills ? [...seeded].sort() : []);
    // a live wallet with a demo row is never repeated among the examples
    expect(rest.some((s) => off.callers.some((l) => l.wallet === s.wallet))).toBe(false);
    // the counts on live callers are live counts
    expect(off.callers.reduce((a, s) => a + s.calls, 0)).toBe(n);
    // ?demo=1 is demo mode as before: the demo rows count, so LIVE[2]'s +30 % demo winner ranks it
    const on = await leaderboard("return", 50, "on");
    expect(on.fill).toBe(false);
    expect(on.callers.reduce((a, s) => a + s.calls, 0)).toBe(n + DEMO_N);
  });

  it("a live caller's page counts live rows only; a seeded wallet's page keeps its DEMO rows", async () => {
    if (n > 0) {
      const live = await callerPage(LIVE[0], "fill");
      expect(live.calls.every((c) => !c.demo)).toBe(true);
      expect(live.stats.demo).toBeUndefined();
    }
    if (n >= 3) {
      // LIVE[2] has live rows and one demo row: the fill page shows the live ones only
      const mixed = await callerPage(LIVE[2], "fill");
      expect(mixed.calls.some((c) => c.demo)).toBe(false);
      expect((await callerPage(LIVE[2], "on")).calls.some((c) => c.demo)).toBe(true);
    }
    const seeded = await callerPage(DEMO[0], "fill");
    expect(seeded.calls).toHaveLength(2);
    expect(seeded.calls.every((c) => c.demo)).toBe(true);
    expect(seeded.stats.demo).toBe(true);
    expect((await callerPage(DEMO[0], "off")).calls).toHaveLength(0);
  });

  it("the intro's board: live rows first, examples flagged, the featured receipt is live", async () => {
    const body = async (q = "") => (await (await introGET(new Request(`http://x/api/intro${q}`))).json()) as { top5: WireLeaderRow[]; featuredId: string | null };
    const plain = await body();
    const live = plain.top5.filter((r) => !r.demo);
    const ex = plain.top5.filter((r) => r.demo);
    expect(plain.top5.slice(0, live.length)).toEqual(live);
    expect(plain.top5.map((r) => r.rank)).toEqual(plain.top5.map((_, i) => i + 1));
    if (fills) {
      expect(ex.length).toBe(Math.min(n < 3 ? DEMO.length + 1 : DEMO.length, 5 - live.length));
      expect(ex.every((r) => r.example === true)).toBe(true);
    } else {
      expect(ex).toHaveLength(0);
    }
    expect(plain.top5.some((r) => r.example && !r.demo)).toBe(false);
    // "See a live receipt": the newest live winner (seedLive's winners are i = 0, 3, 6), never one of
    // the newer, better demo winners
    const newestWin = [6, 3, 0].find((i) => i < n);
    expect(plain.featuredId).toBe(newestWin == null ? null : `C${String(DEMO_N + 1 + newestWin).padStart(11, "0")}`);
    // ?demo=0: no demo row at all; ?demo=1: demo rows ranked in, never marked as examples
    const off = await body("?demo=0");
    expect(off.top5.some((r) => r.demo)).toBe(false);
    const on = await body("?demo=1");
    expect(on.top5.some((r) => r.example)).toBe(false);
    expect(on.top5.some((r) => r.demo)).toBe(true);
    // r18 H18-02: "See a live receipt" is a live winner in demo mode too, never a seeded one,
    // even though demo rows rank on the board there
    expect(on.featuredId).toBe(plain.featuredId);
  });

  it("the /app HUD's poll (?hud=1) skips the board and the ridge, and still answers all seven fields", async () => {
    const res = await introGET(new Request("http://x/api/intro?hud=1"));
    const hud = (await res.json()) as Record<string, unknown>;
    // the frozen seven, plus `fill` beside them (app9's intro-fill patch, ERRATA 2026-12-05 15:40):
    // null here, because the board read was skipped, so the ply cannot take top5 [] as empty
    expect(Object.keys(hud).sort()).toEqual(["at", "featuredId", "fill", "ridge", "slot", "solMark", "source", "top5"]);
    expect(hud).toMatchObject({ slot: 7, solMark: 100, source: "live", featuredId: null, top5: [], ridge: [], fill: null });
    // the control: the same database answers a board without the flag
    const full = (await (await introGET(new Request("http://x/api/intro"))).json()) as { top5: unknown[] };
    expect(full.top5.length).toBeGreaterThan(0);
  });
});

describe("cursor paging across the live / example boundary", () => {
  it.each([
    [0, 1],
    [0, 3],
    [1, 1],
    [1, 2],
    [3, 1],
    [3, 2],
    [3, 3],
    [3, 4],
    [3, 8],
    [5, 1],
    [5, 2],
    [5, 5],
    [5, 6],
    [5, 7],
    [5, 24],
  ])("%i live, limit %i: every row exactly once, live then examples", async (n, limit) => {
    await seedDemo();
    await seedLive(n);
    const whole = await feedPage({ limit: 100 }, "fill");
    const { ids, demo, pages } = await pageAll("fill", limit);
    expect(ids).toEqual(whole.calls.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(n + DEMO_N);
    expect(demo.indexOf(true)).toBe(n);
    expect(pages).toBe(Math.ceil((n + DEMO_N) / limit));
  });

  it("a page the live rows fill exactly hands over to the examples with a bare segment cursor", async () => {
    await seedDemo();
    await seedLive(3);
    const p1 = await feedPage({ limit: 3 }, "fill");
    expect(p1.calls.every((c) => !c.demo)).toBe(true);
    expect(p1.nextCursor).toBe(DEMO_CURSOR);
    const p2 = await feedPage({ limit: 3, cursor: p1.nextCursor }, "fill");
    expect(p2.calls.every((c) => c.demo)).toBe(true);
    expect(p2.nextCursor?.startsWith(DEMO_CURSOR)).toBe(true);
  });

  it("?demo=0 and ?demo=1 page as before; an example cursor outside fill ends the read", async () => {
    await seedDemo();
    await seedLive(4);
    const off = await pageAll("off", 3);
    expect(off.ids).toHaveLength(4);
    expect(off.demo.some(Boolean)).toBe(false);
    const on = await pageAll("on", 2);
    expect(on.ids).toHaveLength(4 + DEMO_N);
    expect(new Set(on.ids).size).toBe(4 + DEMO_N);
    expect(await feedPage({ limit: 3, cursor: `${DEMO_CURSOR}` }, "off")).toEqual({ calls: [], nextCursor: null, fill: false });
    expect((await feedPage({ limit: 3, cursor: `${DEMO_CURSOR}` }, "on")).calls).toHaveLength(0);
  });

  it("a reader already below the rule keeps the examples when the tape reaches six mid-read", async () => {
    await seedDemo();
    await seedLive(5);
    const p1 = await feedPage({ limit: 6 }, "fill");
    expect(p1.calls.filter((c) => c.demo)).toHaveLength(1);
    await insertCall(call({ caller: LIVE[0], at: T0 - 60 * MIN }));
    expect(await countLiveCalls()).toBe(6);
    const p2 = await feedPage({ limit: 6, cursor: p1.nextCursor }, "fill");
    expect(p2.calls.every((c) => c.demo)).toBe(true);
    expect(p2.calls).toHaveLength(DEMO_N - 1);
    // a fresh read now shows the live rows only
    expect((await feedPage({ limit: 24 }, "fill")).fill).toBe(false);
  });

  it("filters apply to both segments", async () => {
    await seedDemo();
    await seedLive(4);
    const settled = await feedPage({ limit: 24, status: "settled" }, "fill");
    expect(settled.calls.every((c) => c.status !== "open")).toBe(true);
    const d = settled.calls.map((c) => c.demo === true);
    expect(d.indexOf(true)).toBe(d.filter((x) => !x).length);
    const mine = await feedPage({ limit: 24, caller: DEMO[1] }, "fill");
    expect(mine.calls.map((c) => c.caller)).toEqual([DEMO[1], DEMO[1]]);
  });
});

describe("rankedBoard: the rows each caller was ranked on", () => {
  it("maps example callers to their demo rows and live callers to their live rows", async () => {
    await seedDemo();
    await seedLive(3);
    const b = await rankedBoard("return", "fill");
    expect(b.fill).toBe(true);
    for (const s of b.callers) {
      const rows = b.byCaller.get(s.wallet) ?? [];
      expect(rows.length).toBe(s.calls);
      expect(rows.every((c) => (c.demo === true) === (s.demo === true))).toBe(true);
    }
  });
});
