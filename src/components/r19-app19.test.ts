/**
 * r19 app19: the punch items that are logic or a contract in source, pinned. Each has its control.
 *  - PERF18-F3 follow-up  an OPEN receipt streams before Phoenix answers: callDetailParts answers
 *                         while the re-score and the stats read are both in flight; its checked
 *                         read (`fresh`) carries the re-scored row and the live mark; the API's
 *                         callDetail still waits for, and serves, the checked read.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

const m = vi.hoisted(() => ({
  marks: null as null | (() => Promise<Map<string, number>>),
  freshen: null as null | ((r: { status: string }) => Promise<unknown>),
  status: "open",
}));
vi.mock("@/lib/server/phoenix", () => ({
  getCachedMarks: () => m.marks!(),
  getMarkBars: () => new Promise(() => {}),
  timeframeFor: () => "1m",
}));
vi.mock("@/lib/server/flight", () => ({ getBuilderInfo: async () => null }));
vi.mock("@/lib/server/settle", () => ({ freshen: (r: { status: string }) => m.freshen!(r) }));
vi.mock("@/lib/server/store", () => {
  const row = {
    id: "abc",
    market: "SOL",
    caller: "W",
    demo: false,
    createdAt: new Date("2026-12-07T00:00:00Z"),
    expiresAt: new Date("2026-12-08T00:00:00Z"),
  };
  return {
    getCall: async () => ({ ...row, status: m.status }),
    callsByCaller: async () => [row],
    takesForCall: async () => [],
    getProfiles: async () => new Map(),
    toCallView: (r: typeof row & { status: string }, mark?: number) => ({
      id: r.id,
      market: r.market,
      status: r.status,
      markPrice: r.status === "open" || r.status === "pending" ? (mark ?? null) : null,
    }),
    allCalls: async () => [],
    countLiveCalls: async () => 0,
    listCalls: async () => [],
    saveBuilderFlag: async () => {},
  };
});
vi.mock("@/lib/server/score", () => ({
  callerStats: (wallet: string, views: { status: string }[]) => ({ wallet, statuses: views.map((v) => v.status) }),
  rankCallers: () => [],
}));

/** As r18-appF.test.ts: events ordered by hand (a deferred is Phoenix not having answered), never by the clock. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((r, j) => ((resolve = r), (reject = j)));
  return { promise, resolve, reject };
}
const turn = () => new Promise<void>((r) => setImmediate(r));
function watch<T>(p: Promise<T>) {
  const w = { done: false, failed: false, value: undefined as T | undefined };
  void p.then(
    (v) => {
      w.done = true;
      w.value = v;
    },
    () => {
      w.done = true;
      w.failed = true;
    },
  );
  return w;
}

describe("PERF18-F3 follow-up: an open receipt's first paint never waits on Phoenix", () => {
  beforeEach(() => {
    m.marks = async () => new Map([["SOL", 61]]);
    m.freshen = async (r) => r;
    m.status = "open";
  });

  it("callDetailParts answers while the re-score AND the stats read are in flight; the mark is not stood in for", async () => {
    const stats = deferred<Map<string, number>>();
    const rescore = deferred<unknown>();
    m.marks = () => stats.promise;
    m.freshen = () => rescore.promise;
    const { callDetailParts } = await import("@/lib/server/views");
    const parts = watch(callDetailParts("abc"));
    await turn();
    expect(parts.done).toBe(true);
    // the row as last scored, and no mark: null, which the screen prints as "reading" while `fresh` runs
    expect(parts.value!.detail.call).toMatchObject({ status: "open", markPrice: null });
    expect(parts.value!.fresh).not.toBeNull();
    const fresh = watch(parts.value!.fresh!);
    await turn();
    expect(fresh.done).toBe(false);
    // the control: the checked read waits for BOTH Phoenix reads
    rescore.resolve({ id: "abc", market: "SOL", caller: "W", demo: false, status: "open" });
    await turn();
    expect(fresh.done).toBe(false);
    stats.resolve(new Map([["SOL", 61.5]]));
    await turn();
    expect(fresh.done).toBe(true);
    expect(fresh.value!.call).toMatchObject({ status: "open", markPrice: 61.5 });
  });

  it("a re-score that settles the call: the checked read prints the settled row (no mark), stats included", async () => {
    m.freshen = async (r) => ({ ...r, status: "target" });
    const { callDetailParts } = await import("@/lib/server/views");
    const parts = await callDetailParts("abc");
    expect(parts.detail.call).toMatchObject({ status: "open" });
    const fresh = await parts.fresh!;
    expect(fresh.call).toMatchObject({ status: "target", markPrice: null });
    // the caller's stats are re-read from the settled view, not the stale open one
    expect(fresh.caller).toMatchObject({ statuses: ["target"] });
  });

  it("the API's callDetail still waits for the checked read and serves it (the client's poll is unchanged)", async () => {
    const stats = deferred<Map<string, number>>();
    m.marks = () => stats.promise;
    const { callDetail } = await import("@/lib/server/views");
    // callDetail also waits for the bars, which never answer in this file: race its detail half
    const { callDetailParts } = await import("@/lib/server/views");
    const parts = await callDetailParts("abc");
    const whole = watch(callDetail("abc"));
    await turn();
    expect(whole.done).toBe(false);
    stats.resolve(new Map([["SOL", 62]]));
    expect((await parts.fresh!).call).toMatchObject({ markPrice: 62 });
  });

  it("a settled receipt has no checked read: its first read is final and never waits", async () => {
    m.status = "stopped";
    m.marks = () => new Promise(() => {});
    m.freshen = () => new Promise(() => {});
    const { callDetailParts } = await import("@/lib/server/views");
    const parts = watch(callDetailParts("abc"));
    await turn();
    expect(parts.done).toBe(true);
    expect(parts.value!.fresh).toBeNull();
    expect(parts.value!.detail.call).toMatchObject({ status: "stopped", markPrice: null });
  });

  it("a failed re-score rejects `fresh` without an unhandled rejection; the page turns it into null", async () => {
    const rescore = deferred<unknown>();
    m.freshen = () => rescore.promise;
    const seen: unknown[] = [];
    const onUnhandled = (e: unknown) => seen.push(e);
    process.on("unhandledRejection", onUnhandled);
    try {
      const { callDetailParts } = await import("@/lib/server/views");
      const parts = await callDetailParts("abc");
      rescore.reject(new Error("db down"));
      await turn();
      await turn();
      expect(seen).toEqual([]);
      await expect(parts.fresh!).rejects.toThrow("db down");
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
    const page = read("src/app/(app)/c/[id]/page.tsx");
    expect(page).toMatch(/Promise\.race\(\[p\.catch\(\(\) => null\)/);
  });
});

describe("PERF18-F3 follow-up: the screen says the mark is being read, never 'unavailable' while it is", () => {
  const screen = read("src/components/call/CallScreen.tsx");
  const page = read("src/app/(app)/c/[id]/page.tsx");

  it("the page streams the checked read beside the bars", () => {
    expect(page).toMatch(/lateFresh=\{read\?\.fresh\}/);
    expect(page).toMatch(/lateBars=\{read\?\.bars\}/);
    expect(page).toMatch(/parts\.fresh \? within\(/);
  });

  it("CallScreen reads it inside its own Suspense boundary and shows it over the first read", () => {
    expect(screen).toMatch(/const d = use\(late\);/);
    expect(screen).toMatch(/<Suspense fallback=\{null\}>\s*<Fresh late=\{lateFresh\}/);
    expect(screen).toMatch(/const data = first && served \? served : detail\.data;/);
  });

  it("'reading Phoenix mark…' only while reading; 'Phoenix mark unavailable' stays for a mark Phoenix did not give", () => {
    const reading = screen.indexOf('"reading Phoenix mark…"');
    const unavailable = screen.indexOf('"Phoenix mark unavailable"');
    expect(reading).toBeGreaterThan(0);
    expect(unavailable).toBeGreaterThan(reading);
    expect(screen.slice(reading - 200, reading)).toMatch(/call\.markPrice == null && reading \?/);
    // no live dot before the mark has been read once
    expect(screen).toMatch(/const live = !markReading && /);
  });
});

// ── the ENTRY tag's narrow fallback ─────────────────────────────────────────
describe("entryTagPlace's narrow fallback: the word alone where the whole tag only fits over the ring", async () => {
  const { ENTRY_TAG_SHORT_CHARS, entryTagBox, entryTagPlace, ringBox } = await import("@/components/call/CallChart");
  const hit = (a: { l: number; r: number; t: number; b: number }, c: typeof a) => a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
  // 2CuKa3zdwjes at 360 on r19's first seed, as measured on b9bb1f6 (tagall.mjs, page px less the
  // chart's 16 px offset): a 164 px plot from 54, the tag 8 px in and above its rail, 'ENTRY 43,774.00'
  // (15 chars), the ring a 178 px tall ellipse round the first candle and across the rail
  const o = { entryY: 200, top: 16, bottom: 316, rails: [104, 290], x: 62, right: 218, chars: 15 };
  const ring = ringBox({ x: 72.5, y: 155, rx: 10, ry: 83.2 });

  it("the control: r18's steps find no place for the whole tag (both sides on the ring, no room past it)", () => {
    expect(hit(entryTagBox(62, 200, false, 15), ring)).toBe(true);
    expect(hit(entryTagBox(62, 200, true, 15), ring)).toBe(true);
    expect(entryTagBox(ring.r + 6, 200, false, 15).r).toBeGreaterThan(218 + 6);
  });

  it("prints ENTRY alone, past the ring, clear of it and inside the plot", () => {
    const p = entryTagPlace({ ...o, ring });
    expect(p).toMatchObject({ x: ring.r + 6, short: true });
    const box = entryTagBox(p.x, 200, p.below, ENTRY_TAG_SHORT_CHARS);
    expect(hit(box, ring)).toBe(false);
    expect(box.r).toBeLessThanOrEqual(218 + 6);
  });

  it("the whole tag is never cut where it fits: no ring, or room past it, keeps the price", () => {
    expect(entryTagPlace({ ...o, ring: null })).toEqual({ below: false, x: 62 });
    expect(entryTagPlace({ ...o, right: 400, ring })).toEqual({ below: false, x: ring.r + 6 });
  });

  it("is what the chart prints: the word alone drops the price and the suffix, and the return chit reads its box", () => {
    const src = read("src/components/call/CallChart.tsx");
    expect(src).toMatch(/const entryTagChars = entryTagShort \? ENTRY_TAG_SHORT_CHARS : entryChars;/);
    expect(src).toMatch(/\{!entryTagShort && \(\s*<>\s*\{" "\}\s*<Price v=\{call\.entry\}/);
    expect(src).toMatch(/\{!narrow && !entryTagShort && call\.demo && " · SEEDED"\}/);
  });
});

// ── /new's POPULAR row at 360 and 320 ───────────────────────────────────────
describe("/new's POPULAR chips never leave one alone on a line (r19)", () => {
  it("below the width POPULAR and three chips need, the key takes its own line and the six break 3 + 3", () => {
    const css = read("src/components/new/new.css");
    const m = css.match(/@container \(max-width: (\d+)\.98px\) \{\s*\.rn-popularKey \{\s*flex-basis: 100%;/);
    expect(m).not.toBeNull();
    const keyPlusThree = 60 + 6 + 6 + 3 * 71 + 2 * 6; // the key, its margin, a gap, SOL BTC ETH (measured)
    expect(keyPlusThree).toBe(297);
    expect(Number(m![1]) + 1).toBe(keyPlusThree);
    // the controls: 360's field (296) is under it and broke 2 + 3 + 1 on b9bb1f6; 390's (326) is not,
    // and keeps its 3 + 3 with the key inline; the wider three (NVDA TSLA HYPE, 249) fit 320's 256
    expect(296).toBeLessThan(keyPlusThree);
    expect(326).toBeGreaterThanOrEqual(keyPlusThree);
    expect(3 * 79 + 2 * 6).toBeLessThanOrEqual(256);
  });
});

// ── the open receipt's early first paint: nothing in it claims or moves ─────────
describe("the figures row before hydration measures it: laid out by the stylesheet as Figures would", async () => {
  const { figsFourRule } = await import("@/components/call/CallScreen");
  const screen = read("src/components/call/CallScreen.tsx");
  const css = read("src/components/call/call.css");
  // Figures' own rule, as it reads once measured
  const jsCols = (w: number, em: number) => ((w / 4 - 32) / em >= 44 ? 4 : 2);
  const four = (em: number) => Number(/min-width: ([\d.]+)px/.exec(figsFourRule(em))![1]);

  it("four across from exactly the width at which Figures prints four across (ETH 1,455.50 and SOL 62.53)", () => {
    for (const em of [4.49, 3.29, 2.4]) {
      const t = four(em);
      expect(jsCols(t, em)).toBe(4);
      expect(jsCols(t - 0.5, em)).toBe(2);
    }
    // the control: at 1440 the right column (795 px) is under ETH's threshold, so two by two, as measured
    expect(jsCols(795, 4.49)).toBe(2);
    expect(795).toBeLessThan(four(4.49));
  });

  it("the stylesheet's size is Figures' size: (row / cols − 32) / em, 18–56 px, over DotoNum's own --r-fs", () => {
    expect(css).toMatch(/\.rc-figs\[data-cols="0"\] \.rc-figVal \.r-num \{\s*--r-fs: clamp\(18px, \(50cqw - 32px\) \/ var\(--fig-em\), 56px\) !important;/);
    expect(figsFourRule(4.49)).toContain("--r-fs:clamp(18px, (25cqw - 32px) / var(--fig-em), 56px) !important");
    expect(css).toMatch(/\.rc-figsBox \{\s*container: rc-figs \/ inline-size;/);
    expect(figsFourRule(4.49)).toMatch(/^@container rc-figs \(min-width: /);
    // two by two by default: the 2-column rules cover the unmeasured row
    for (const rule of [":nth-child(3)::before", ":nth-child(n + 3)", ":nth-child(odd)"]) {
      expect(css).toContain(`.rc-figs[data-cols="0"] .rc-fig${rule}`);
    }
  });

  it("only while unmeasured: data-cols 0, no inline --cols, the rule rendered beside the row", () => {
    expect(screen).toMatch(/const measured = w > 0;/);
    expect(screen).toMatch(/\{!measured && <style>\{figsFourRule\(em\)\}<\/style>\}/);
    expect(screen).toMatch(/data-cols=\{measured \? cols : 0\}/);
    expect(screen).toMatch(/\["--cols" as string\]: measured \? cols : undefined/);
  });

  it("TIME LEFT before the clock is known prints the open call's line, never 'awaiting final candle'", () => {
    const i = screen.indexOf('"awaiting final candle"');
    expect(i).toBeGreaterThan(0);
    expect(screen.slice(i - 400, i)).toMatch(/\) : left == null \|\| left > 0 \? \(/);
  });
});

describe("the no-candles note prints mid-plot but never on the ENTRY tag (noteTopFor)", async () => {
  const { noteTopFor, entryTagBox } = await import("@/components/call/CallChart");
  const clear = (top: number, box: { t: number; b: number }, y: number) =>
    top >= Math.max(box.b, y + 2) + 8 || top + 16 <= Math.min(box.t, y - 2) - 8;

  it("the control: with the rail through the middle, mid-plot is on the tag", () => {
    const tag = entryTagBox(62, 170, false, 23);
    const mid = 16 + 300 / 2 - 8;
    expect(clear(mid, tag, 170)).toBe(false);
    const top = noteTopFor({ top: 16, height: 300, entryY: 170, tag });
    expect(clear(top, tag, 170)).toBe(true);
    expect(top).toBeGreaterThanOrEqual(16);
    expect(top + 16).toBeLessThanOrEqual(316);
  });

  it("keeps the middle when the tag is elsewhere, or when there is no entry rail", () => {
    const mid = 16 + 150 - 8;
    expect(noteTopFor({ top: 16, height: 300, entryY: 280, tag: entryTagBox(62, 280, false, 23) })).toBe(mid);
    expect(noteTopFor({ top: 16, height: 300, entryY: null, tag: null })).toBe(mid);
  });

  it("is what the chart prints", () => {
    const chart = read("src/components/call/CallChart.tsx");
    expect(chart).toMatch(/const noteTop = noteTopFor\(/);
    expect(chart).toMatch(/style=\{\{ left: M\.l, width: plotW, top: noteTop, textAlign: "center" \}\}/);
  });
});
