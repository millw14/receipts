/**
 * r18 appF: the fixes that are logic or a contract in source, pinned. Each has its control.
 *  - PERF18-F3  the /c receipt never waits on Phoenix's candles: callDetailParts answers while the
 *               bar read is still in flight; callDetail (the API's) still carries the bars.
 *  - ART18-01/02 no stamp lands as a slam: the receipt's stamp and /new's side stamps ink in place.
 *  - ART18-05   the chart's left margin is sized to its widest y label.
 *  - ART18-16   the ENTRY tag flips below its rail when TARGET or STOP would run along it.
 *  - A18-03     every DEMO mark in the app is the 80 % DEMO ink (5.5:1), as the intro's.
 *  - PERF18-F7  the root 404 does not prefetch the intro.
 *  - WK18-08    the button roll, tape and link swipe answer :hover only where there is a hover.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axisRoom } from "@/components/call/chartRoom";

const read = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

// ── PERF18-F3 ──────────────────────────────────────────────────────────────
const m = vi.hoisted(() => ({
  bars: null as null | (() => Promise<unknown>),
  marks: null as null | (() => Promise<Map<string, number>>),
  status: "target",
}));
vi.mock("@/lib/server/phoenix", () => ({
  getCachedMarks: () => m.marks!(),
  getMarkBars: () => m.bars!(),
  timeframeFor: () => "1m",
}));
vi.mock("@/lib/server/flight", () => ({ getBuilderInfo: async () => null }));
vi.mock("@/lib/server/settle", () => ({ freshen: async (r: unknown) => r }));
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
    toCallView: (r: typeof row & { status: string }, mark?: number) => ({ id: r.id, market: r.market, status: r.status, markPrice: mark ?? null }),
    allCalls: async () => [],
    countLiveCalls: async () => 0,
    listCalls: async () => [],
    saveBuilderFlag: async () => {},
  };
});
vi.mock("@/lib/server/score", () => ({
  callerStats: (wallet: string) => ({ wallet }),
  rankCallers: () => [],
}));

/**
 * The race tests order events by hand, never by the wall clock (r18 appF polish): the mocks above
 * answer in microtasks, so after one macrotask turn (`turn`) everything that can settle without
 * Phoenix has, under any load. A promise held by a `deferred` is Phoenix not having answered yet.
 * They raced 300 / 500 ms timers before, and a cold run under load failed 4 of them once.
 */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const turn = () => new Promise<void>((r) => setImmediate(r));
/** Whether `p` has settled, read without waiting for it. */
function watch<T>(p: Promise<T>) {
  const w = { done: false, value: undefined as T | undefined };
  void p.then((v) => {
    w.done = true;
    w.value = v;
  });
  return w;
}

describe("PERF18-F3: the receipt streams without the chart's bars", () => {
  beforeEach(() => {
    m.bars = null;
    m.marks = async () => new Map([["SOL", 61]]);
    m.status = "target";
  });

  it("callDetailParts answers while Phoenix has not (a bar read still in flight)", async () => {
    const bars = deferred<unknown[]>();
    m.bars = () => bars.promise;
    const { callDetailParts, callDetail } = await import("@/lib/server/views");
    const parts = watch(callDetailParts("abc"));
    // the control: the API's callDetail waits for the bars
    const whole = watch(callDetail("abc"));
    await turn();
    expect(parts.done).toBe(true);
    expect(parts.value!.detail).toMatchObject({ call: { id: "abc" }, timeframe: "1m", takes: [] });
    expect(parts.value!.detail).not.toHaveProperty("bars");
    expect(whole.done).toBe(false);
    bars.resolve([]);
    await turn();
    expect(whole.done).toBe(true);
  });

  it("the bars arrive on their own promise, and a failed read is no bars (never a rejection)", async () => {
    m.bars = async () => [{ t: 1, o: 1, h: 1, l: 1, c: 1 }];
    const { callDetailParts, callDetail } = await import("@/lib/server/views");
    expect(await (await callDetailParts("abc")).bars).toHaveLength(1);
    // the control: the API's callDetail still waits for, and carries, the bars
    expect((await callDetail("abc")).bars).toHaveLength(1);
    m.bars = async () => {
      throw new Error("Phoenix API unreachable");
    };
    expect(await (await callDetailParts("abc")).bars).toEqual([]);
  });

  it("a settled receipt never waits on Phoenix's stats; an open one's checked read does, for its live mark", async () => {
    m.bars = () => new Promise(() => {});
    const stats = deferred<Map<string, number>>();
    m.marks = () => stats.promise;
    const { callDetailParts } = await import("@/lib/server/views");
    const settled = watch(callDetailParts("abc"));
    await turn();
    expect(settled.done).toBe(true);
    expect(settled.value!.detail.call).toMatchObject({ status: "target", markPrice: null });
    expect(settled.value!.fresh).toBeNull();
    // r19 (amends this pin): an open receipt streams without the stats read too; its checked read
    // (`fresh`) is what waits for it, and prints the mark once it lands (src/components/r19-app19.test.ts)
    m.status = "open";
    const open = watch(callDetailParts("abc"));
    await turn();
    expect(open.done).toBe(true);
    expect(open.value!.detail.call).toMatchObject({ status: "open", markPrice: null });
    const fresh = watch(open.value!.fresh!);
    await turn();
    expect(fresh.done).toBe(false);
    stats.resolve(new Map([["SOL", 61]]));
    await turn();
    expect(fresh.done).toBe(true);
    expect(fresh.value!.call).toMatchObject({ status: "open", markPrice: 61 });
  });

  it("the page reads the parts, and CallScreen reads the streamed bars inside a Suspense boundary", () => {
    const page = read("src/app/(app)/c/[id]/page.tsx");
    expect(page).toMatch(/callDetailParts\(id\)/);
    expect(page).not.toMatch(/callDetail\(id\)/);
    expect(page).toMatch(/lateBars=\{read\?\.bars\}/);
    const screen = read("src/components/call/CallScreen.tsx");
    expect(screen).toMatch(/const b = late \? use\(late\) : bars;/);
    expect(screen.match(/<Suspense fallback=\{(chart|verify)\(null\)\}>/g)?.length).toBe(2);
  });
});

// ── ART18-01 / ART18-02 ────────────────────────────────────────────────────
describe("no stamp slams (ERRATA 2026-12-06 21:36)", () => {
  it("the receipt's stamp inks in place: no scale, no overshoot, a clip wipe on the ink ease", async () => {
    const src = read("src/components/receipt/Stamp.tsx");
    expect(src).not.toMatch(/scale/);
    expect(src).not.toMatch(/EASE\.slam/);
    expect(src).toMatch(/initial=\{\{ clipPath: STAMP_INK\.from \}\}/);
    expect(src).toMatch(/ease: EASE\.ink/);
    const { STAMP_INK } = await import("@/components/receipt/Stamp");
    expect(STAMP_INK.duration).toBeLessThanOrEqual(0.3);
    expect(STAMP_INK.from).toMatch(/^inset\(/);
  });
  it("/new's side stamps: no rn-slam, no rn-jolt; the ink runs only on a reader's switch", () => {
    const css = read("src/components/new/new.css");
    expect(css).not.toMatch(/rn-slam|rn-jolt/);
    expect(css).toMatch(/\.rn-side\[data-ink\] \.rn-sideStamp \{\s*animation: rn-ink 0\.24s var\(--r-ease-ink\) backwards;/);
    // never on the page's first frame: the attribute is set by the click, not by the pressed state
    expect(css).not.toMatch(/\.rn-side\[aria-pressed="true"\] \.rn-sideStamp \{\s*animation/);
    const form = read("src/components/new/NewCallForm.tsx");
    expect(form).toMatch(/const \[inked, setInked\] = useState\(false\);/);
    expect(form).toMatch(/data-ink=\{inked && on \? "" : undefined\}/);
  });
});

// ── ART18-05 ───────────────────────────────────────────────────────────────
describe("axisRoom: the chart's left margin fits its widest y label", () => {
  it("the design's 54 / 64 for the seeded markets (SOL, ETH, BTC's 5 digits)", () => {
    expect(axisRoom(["60.50", "61.00", "61.50"], true)).toBe(54);
    expect(axisRoom(["60.50", "61.00", "61.50"], false)).toBe(64);
    expect(axisRoom(["3,400", "3,450"].map((t) => t.replace(",", "")), true)).toBe(54);
    expect(axisRoom(["46800", "46850"], true)).toBe(54);
  });
  it("room for a sub-cent market's '0.00200' and a 7-digit price (the controls overflowed 54)", () => {
    // the label's right edge is 8 px from the plot; its text must start at x >= 0
    const need = (t: string) => 8 + t.length * 7.8;
    expect(axisRoom(["0.00200", "0.00250"], true)).toBeGreaterThanOrEqual(need("0.00200"));
    expect(need("0.00200")).toBeGreaterThan(54);
    expect(axisRoom(["1234000", "1235000"], true)).toBeGreaterThanOrEqual(need("1234000") + 2 * 3.9);
    expect(axisRoom(["1e+21"], true)).toBeLessThanOrEqual(120);
    expect(axisRoom([], true)).toBe(54);
  });
  it("is what the chart uses, ticks computed first", () => {
    expect(read("src/components/call/CallChart.tsx")).toMatch(/l: axisRoom\(\s*ticks\.map\(\(v\) => v\.toFixed\(dp\)\),\s*narrow,\s*\)/);
  });
});

// ── ART18-16 ───────────────────────────────────────────────────────────────
describe("entryTagSide: the ENTRY tag stays off the TARGET and STOP rails", async () => {
  const { entryTagBox, entryTagSide } = await import("@/components/call/CallChart");
  const at = (entryY: number, rails: number[]) =>
    entryTagSide({ entryY, top: 16, bottom: 296, rails, box: (below) => entryTagBox(72, entryY, below, 20) });
  it("above by default (the control: no rail near)", () => {
    expect(at(150, [60, 250])).toBe("above");
  });
  it("below when a rail runs along the tag above (65GWEMELfW4F: STOP on the tag's top edge)", () => {
    const top = entryTagBox(72, 150, false, 20).t;
    expect(at(150, [top - 0.1, 260])).toBe("below");
    expect(at(150, [top + 8, 260])).toBe("below");
  });
  it("stays above when below is no better, and goes below near the plot's top as before", () => {
    const top = entryTagBox(72, 150, false, 20).t;
    const under = entryTagBox(72, 150, true, 20);
    expect(at(150, [top, (under.t + under.b) / 2])).toBe("above");
    expect(at(30, [])).toBe("below");
  });
});

// ── A18-03 ─────────────────────────────────────────────────────────────────
describe("A18-03: one DEMO ink, legible", () => {
  it("every DEMO mark is violet at 80 %, as the intro's .r-ply-demo", () => {
    expect(read("src/components/leaderboard/board.css")).toMatch(/\.lb-demo \{[^}]*color: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\);/);
    expect(read("src/components/leaderboard/board.css")).toMatch(/--lb-over: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\);/);
    expect(read("src/components/feed/feed.css")).toMatch(/\.fl-demo \{[^}]*color: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\);/);
    expect(read("src/components/receipt/receipt.css")).toMatch(/--rc-over: color-mix\(in srgb, var\(--r-violet\) 80%, transparent\);/);
    expect(read("src/intro/Plies.tsx")).toMatch(/\.r-ply-demo\{[^}]*color-mix\(in srgb,var\(--r-violet\) 80%,transparent\)/);
  });
});

// ── ART18-13, A18-10 ───────────────────────────────────────────────────────
describe("layout thresholds that were measured", () => {
  it("ART18-13: POPULAR takes its own line only where the six chips fit on one (480 px), never 5 + 1", () => {
    const css = read("src/components/new/new.css");
    const m = css.match(/@container \(min-width: (\d+)px\) and \(max-width: 559\.98px\) \{\s*\.rn-popularKey \{\s*flex-basis: 100%;/);
    expect(m).not.toBeNull();
    const six = 3 * 71 + 3 * 79 + 5 * 6; // the chips at 1440 (measured) and their 6 px gaps
    expect(six).toBe(480);
    expect(Number(m![1])).toBe(six);
    // the control: 1024's 444 px field is under the threshold, so the key stays inline there (4 + 2)
    expect(444).toBeLessThan(Number(m![1]));
  });
  it("A18-10: a take row at 320 closes its gaps to 6 px and lets the age column size to its text", () => {
    const css = read("src/components/call/call.css");
    expect(css).toMatch(/@media \(max-width: 359\.98px\) \{\s*\.rc-takeRow \{\s*gap: 6px;\s*\}\s*\.rc-takeAge \{\s*width: auto;/);
  });
});

// ── A18-13 ─────────────────────────────────────────────────────────────────
describe("A18-13: the receipt card's alt is true for a dead link too", () => {
  it("names both cards, and still makes no on-chain claim (HON-07)", () => {
    const og = read("src/app/(app)/c/[id]/opengraph-image.tsx");
    const alt = og.match(/export const alt = "([^"]+)";/)![1];
    expect(alt).toMatch(/NO SUCH RECEIPT/);
    expect(alt).toMatch(/market, side, levels and return/);
    expect(alt).not.toMatch(/Solana|on chain|stamped/i);
  });
});

// ── PERF18-F7, WK18-08 ─────────────────────────────────────────────────────
describe("the 404 and the hover gates", () => {
  it("PERF18-F7: both of the root 404's links home opt out of prefetch", () => {
    const nf = read("src/app/not-found.tsx");
    expect(nf.match(/href="\/"\s*prefetch=\{false\}/g)?.length).toBe(2);
  });
  it("WK18-08: .btn and .r-link hover rules sit inside (hover: hover) and (pointer: fine)", () => {
    const css = read("src/design/paper.css");
    const outside = css.replace(/@media \(hover: hover\) and \(pointer: fine\) \{[^@]*?\n\}/g, "");
    expect(outside).not.toMatch(/\.btn:hover \.btn-(roll|tape)|\.btn\[data-variant="secondary"\]:hover|\.r-link:hover/);
    expect(css.match(/@media \(hover: hover\) and \(pointer: fine\)/g)?.length).toBe(5);
    // the forced states (dev specimens) and the press stay unconditional
    expect(outside).toMatch(/\.btn\[data-force~="hover"\] \.btn-roll/);
    expect(outside).toMatch(/\.btn:active,/);
  });
});
