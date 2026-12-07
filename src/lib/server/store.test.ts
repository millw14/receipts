import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "./db";
import {
  _truncateAll,
  callsByCaller,
  getCall,
  getProfiles,
  insertCall,
  insertTake,
  listCalls,
  markChecked,
  openCallsDue,
  saveBuilderFlag,
  saveSettlement,
  toCallView,
  type NewCall,
} from "./store";

// PGlite boots (WASM + migrations) in the first hook: under a loaded machine (load average 26, four
// PGlite files in parallel) that took over vitest's default 10 s hook budget and failed the file's
// first test with a HookTimeoutError (r18 appF polish, scr/out/appF/p1/vitest-full-1.txt).
const PGLITE_HOOK_MS = 60_000;

const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);
const call = (i: number, o: Partial<NewCall> = {}): NewCall => ({
  id: `Call${String(i).padStart(8, "x")}`.slice(0, 12),
  sig: `Sig${i}`.padEnd(88, "z"),
  caller: "CaLLer1111111111111111111111111111111111111",
  market: "SOL",
  dir: "long",
  tp: 110,
  sl: 95,
  horizonSecs: 14400,
  note: null,
  memo: "RCPT1 {}",
  slot: 1000 + i,
  createdAt: new Date(T0 + i * 60_000),
  expiresAt: new Date(T0 + i * 60_000 + 14400_000),
  entry: 100,
  entrySlot: 1001 + i,
  entrySource: "mark",
  status: "open",
  ...o,
});

describe("store (PGlite)", () => {
  beforeEach(async () => {
    await getDb();
    await _truncateAll();
  }, PGLITE_HOOK_MS);
  afterAll(() => closeDb());

  it("inserts idempotently and maps rows", async () => {
    expect(await insertCall(call(1))).toBe(true);
    expect(await insertCall(call(1))).toBe(false);
    const r = (await getCall(call(1).id))!;
    expect(r).toMatchObject({ market: "SOL", dir: "long", tp: 110, sl: 95, slot: 1001, entry: 100, entrySlot: 1002, status: "open", takes: 0 });
    expect(r.createdAt.getTime()).toBe(T0 + 60_000);
    const v = toCallView(r, 105);
    expect(v.returnPct).toBe(5);
    expect(v.markPrice).toBe(105);
  });

  it("paginates newest first and hides demo rows", async () => {
    for (let i = 1; i <= 5; i++) await insertCall(call(i));
    await insertCall(call(6, { demo: true }));
    const p1 = await listCalls({ limit: 2 });
    expect(p1.rows.map((r) => r.slot)).toEqual([1005, 1004]);
    const p2 = await listCalls({ limit: 2, cursor: p1.nextCursor });
    expect(p2.rows.map((r) => r.slot)).toEqual([1003, 1002]);
    const p3 = await listCalls({ limit: 2, cursor: p2.nextCursor });
    expect(p3.rows.map((r) => r.slot)).toEqual([1001]);
    expect(p3.nextCursor).toBeNull();
    expect((await listCalls({ limit: 10, demo: true })).rows[0].demo).toBe(true);
  });

  it("aggregates follower takes, ignoring self-copies", async () => {
    const c = call(1);
    await insertCall(c);
    const take = (sig: string, taker: string, notional: number) =>
      insertTake({ sig, callId: c.id, taker, marginUsd: 10, leverage: 5, notionalUsd: notional, notionalSource: "reported", builder: null, slot: 5, createdAt: new Date() });
    await take("t1", "Follower1111111111111111111111111111111111", 50);
    await take("t2", "Follower2222222222222222222222222222222222", 70.5);
    await take("t3", c.caller, 1000);
    expect(await take("t1", "Follower1111111111111111111111111111111111", 50)).toBe(false);
    const r = (await getCall(c.id))!;
    expect(r.takes).toBe(2);
    expect(r.takersVolumeUsd).toBe(120.5);
  });

  it("settles once and tracks scan progress", async () => {
    await insertCall(call(1));
    expect((await openCallsDue(10, 60_000)).length).toBe(1);
    await markChecked(call(1).id, new Date(T0 + 30 * 60_000));
    expect((await openCallsDue(10, 60_000)).length).toBe(0);
    expect((await getCall(call(1).id))!.scannedUntil?.getTime()).toBe(T0 + 30 * 60_000);
    await saveSettlement(call(1).id, { status: "target", exitPrice: 110, exitAt: new Date(T0 + 3600_000), returnPct: 10 });
    await saveSettlement(call(1).id, { status: "stopped", exitPrice: 95, exitAt: new Date(T0), returnPct: -5 }); // ignored
    expect(await getCall(call(1).id)).toMatchObject({ status: "target", exitPrice: 110, returnPct: 10 });
    expect((await callsByCaller(call(1).caller)).length).toBe(1);
  });

  it("stores builder flags", async () => {
    await saveBuilderFlag("W1", true, 5);
    await saveBuilderFlag("W1", false, null);
    expect((await getProfiles(["W1", "W2"])).get("W1")).toMatchObject({ builderRegistered: false, builderFeeBps: null });
  });
});
