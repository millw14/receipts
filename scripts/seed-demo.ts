// DEMO DATA. Every row it writes has demo = true. Wallets and signatures are random and fake —
// these are NOT real receipts and must never be presented as such, and the app never does: every
// demo row is overprinted DEMO wherever it prints. Where they show (ERRATA 2026-12-04 22:20):
//   - no flag: only while the live tape holds fewer than 6 calls, and then AFTER every live row, on
//     /app's tape, /leaderboard and the intro's LEADERBOARD ply, under a rule that says they are
//     example data; they never count toward a live number;
//   - ?demo=1 (or SHOW_DEMO=1): demo mode, mixed in with the live rows as before;
//   - ?demo=0: never.
// The board prints five rows (the ply, /leaderboard's first five, /app's rail), so the seed writes
// five example callers (DEMO_CALLERS, ERRATA 2026-12-06 01:55): with no live caller every row is
// filled, and with live callers the examples fill the rows under them.
//
// Entries and outcomes come from REAL Phoenix mark-price history, so the scoreboard mechanics can
// be shown before any real calls exist. Each entry is the close of the real Phoenix one-minute mark
// candle of its stamp minute, and is checked to lie inside that candle with the receipt's own rule
// (`call/entryCheck`, which VerifyPanel prints), so the receipt's "Entry matches Phoenix's mark"
// check passes on demo data for the same reason it passes on a live call (ERRATA 2026-12-04 19:45).
// If any candle cannot be fetched, the seed fails loudly and writes NOTHING: no unverifiable entry,
// and on --refresh the old demo rows stay.
//
//   pnpm tsx scripts/seed-demo.ts            # adds ~18 demo calls by 5 example callers (3 stay open for a week)
//   pnpm tsx scripts/seed-demo.ts --clear    # removes all demo rows
//   pnpm tsx scripts/seed-demo.ts --refresh  # seed, then swap: the old demo rows go only once the
//                                            # new ones are verified; the open calls' week restarts
//   pnpm tsx scripts/seed-demo.ts --check    # lists the open demo calls and when each expires; exits 1
//                                            # when fewer than 2 stay open for the next 24 h (reads rows);
//                                            # says how many example callers the board has (needs 5)
//
// WHERE IT WRITES. The local PGlite dev DB (PGLITE_DATA_DIR, default .data/pglite). When
// DATABASE_URL is set it REFUSES to open that database at all (seed, --clear, --refresh AND
// --check) unless --allow-database-url is passed as well; then it uses that Postgres database,
// every row it writes flagged demo = true like the PGlite ones. --check writes no rows, but opening
// any database applies its pending schema migrations (getDb: CREATE TABLE IF NOT EXISTS, and a
// schema_migrations row per migration), so it needs the flag too.
//
//   DATABASE_URL=… pnpm tsx scripts/seed-demo.ts --refresh --allow-database-url
//   DATABASE_URL=… pnpm tsx scripts/seed-demo.ts --check --allow-database-url
//
// RUNBOOK. The open calls are what show TakePanel's order ticket and the time-left header in demo
// mode (ERRATA 2026-12-04 14:55), and they are open for 7 days from the seed (168 h is the longest
// horizon a memo allows). A database seeded earlier than that shows settled receipts only. So:
//   - run `--refresh` within 24 h of submitting, and again before each judging window (on the
//     judged Postgres deploy: with DATABASE_URL set and --allow-database-url);
//   - run `--check` as a pre-start step (`pnpm tsx scripts/seed-demo.ts --check && pnpm start`; on the
//     Postgres deploy `… --check --allow-database-url && pnpm start`), so a host whose open calls
//     have run out refuses to start instead of quietly hiding the Take flow;
//   - a seed that fails ("no Phoenix one-minute mark candle …") changed nothing: Phoenix's candle
//     API was unreachable or had a gap at a stamp minute. Re-run it a minute later;
//   - a database seeded before the board needed five example callers holds four (every run and
//     `--check` print "Example callers on the board: N"): `--refresh` rewrites it with five.
// Every seed prints the open calls' expiry and the date to refresh by.
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { entryInCandle, stampCandle, stampMinute } from "@/components/call/entryCheck";
import { closeDb, getDb, pgliteDataDir, type Db } from "@/lib/server/db";
import { encodeCallMemo, roundPrice } from "@/lib/server/memo";
import { getMarkBars, getMarketConfig } from "@/lib/server/phoenix";
import { settle, voidIfPastLevels } from "@/lib/server/score";
import { insertCall, insertTake, type NewCall, type NewTake } from "@/lib/server/store";
import type { Bar, Dir } from "@/lib/types";

const H = 3600_000;
const MIN = 60_000;

/** The flag that lets the seed write to the database DATABASE_URL names. */
export const ALLOW_DATABASE_URL = "--allow-database-url";

/**
 * How many example callers the seed writes (ERRATA 2026-12-06 01:55, "A full judged board"). The
 * LEADERBOARD ply, /leaderboard and /app's board rail print five rows; with no live caller every
 * one of them is an example caller, so the seed writes at least five, or the board's 5-row reserve
 * leaves a blank row of paper under the last one.
 */
export const DEMO_CALLERS = 5;

/**
 * The demo calls. `who` is the example caller (0 .. DEMO_CALLERS − 1) who made it: every caller
 * has at least two calls that settle by the plan alone (`hoursAgo` past `horizonH`), on markets
 * other than NVDA too, so each prints a record of its own and no caller drops off the board if a
 * market is unlisted. The ids follow the row's place in this list (the pseudo-random sequence is
 * drawn row by row), so new rows are appended and `who` may change without changing an id.
 */
export const PLAN: { who: number; market: string; dir: Dir; hoursAgo: number; horizonH: number; tpPct: number; slPct: number; note: string }[] = [
  { who: 0, market: "SOL", dir: "long", hoursAgo: 70, horizonH: 24, tpPct: 4, slPct: 2.5, note: "Demo: reclaiming the range high" },
  { who: 1, market: "BTC", dir: "short", hoursAgo: 66, horizonH: 24, tpPct: 2.5, slPct: 1.5, note: "Demo: failed breakout" },
  { who: 2, market: "ETH", dir: "long", hoursAgo: 52, horizonH: 4, tpPct: 1.5, slPct: 1, note: "Demo: funding reset" },
  { who: 3, market: "SOL", dir: "short", hoursAgo: 48, horizonH: 24, tpPct: 3, slPct: 2, note: "Demo: rejection at weekly level" },
  { who: 4, market: "NVDA", dir: "long", hoursAgo: 40, horizonH: 24, tpPct: 2, slPct: 1.5, note: "Demo: earnings drift" },
  { who: 3, market: "BTC", dir: "long", hoursAgo: 30, horizonH: 4, tpPct: 1, slPct: 0.8, note: "Demo: bid stacked below" },
  { who: 2, market: "ETH", dir: "short", hoursAgo: 26, horizonH: 24, tpPct: 2.5, slPct: 2, note: "Demo: ETH/BTC weakness" },
  { who: 0, market: "SOL", dir: "long", hoursAgo: 20, horizonH: 4, tpPct: 1.2, slPct: 1, note: "Demo: momentum continuation" },
  { who: 1, market: "BTC", dir: "short", hoursAgo: 14, horizonH: 24, tpPct: 2, slPct: 1.5, note: "Demo: lower high" },
  { who: 0, market: "SOL", dir: "long", hoursAgo: 8, horizonH: 24, tpPct: 3, slPct: 2, note: "Demo: higher low holding" },
  { who: 2, market: "ETH", dir: "long", hoursAgo: 3, horizonH: 24, tpPct: 2.5, slPct: 1.5, note: "Demo: squeeze setup" },
  { who: 3, market: "BTC", dir: "long", hoursAgo: 1, horizonH: 4, tpPct: 1, slPct: 0.7, note: "Demo: range bid" },
  // Still OPEN days after the seed runs (ERRATA 2026-12-04 14:55), so demo mode shows a live
  // call's order ticket and time left, not only settled receipts. 7D horizons, and exits 16–30 %
  // away so an ordinary week touches none of them. Appended last, so every id above keeps the
  // fake signature it had (the sequence is seeded). Re-run with --refresh to restart the week.
  { who: 0, market: "SOL", dir: "long", hoursAgo: 2, horizonH: 168, tpPct: 30, slPct: 20, note: "Demo: weekly range reclaim, room to run" },
  { who: 2, market: "ETH", dir: "long", hoursAgo: 6, horizonH: 168, tpPct: 26, slPct: 18, note: "Demo: base built above the old high" },
  { who: 1, market: "BTC", dir: "short", hoursAgo: 4, horizonH: 168, tpPct: 22, slPct: 16, note: "Demo: distribution under the high" },
  // The fifth caller's record and the second caller's (ERRATA 2026-12-06 01:55), settled by the
  // plan alone. Appended after the open calls, so every id above keeps its signature.
  { who: 1, market: "BTC", dir: "short", hoursAgo: 44, horizonH: 4, tpPct: 1.5, slPct: 1, note: "Demo: funding too hot" },
  { who: 4, market: "SOL", dir: "short", hoursAgo: 58, horizonH: 24, tpPct: 2.5, slPct: 2, note: "Demo: fading the overnight pump" },
  { who: 4, market: "ETH", dir: "long", hoursAgo: 34, horizonH: 4, tpPct: 1.2, slPct: 1, note: "Demo: sweep of the Asia low" },
];

/** Open demo calls must outlive this window for the Take flow to show (the `--check` bar). */
const CHECK_WINDOW_H = 24;
/** At least this many open demo calls (ERRATA 2026-12-04 14:55). */
const MIN_OPEN = 2;

const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
const span = (ms: number) => {
  if (ms <= 0) return "expired";
  const h = Math.floor(ms / H);
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
};

/** A seed that cannot verify an entry: it writes nothing and exits 1 with this message. */
export class SeedError extends Error {}

/** What the seed reads and writes, injectable so the write path can be tested with the DB mocked. */
export interface SeedDeps {
  getDb: () => Promise<Pick<Db, "kind" | "query">>;
  closeDb: () => Promise<void>;
  getMarketConfig: (symbol: string) => Promise<{ symbol: string } | null>;
  getMarkBars: (symbol: string, fromMs: number, toMs: number, tf: "1m") => Promise<Bar[]>;
  insertCall: (c: NewCall) => Promise<boolean>;
  insertTake: (t: NewTake) => Promise<boolean>;
  now: () => number;
  wallet: () => string;
  log: (line: string) => void;
  error: (line: string) => void;
}

export const realDeps: SeedDeps = {
  getDb,
  closeDb,
  getMarketConfig,
  getMarkBars,
  insertCall,
  insertTake,
  now: () => Date.now(),
  wallet: () => Keypair.generate().publicKey.toBase58(),
  log: (line) => console.log(line),
  error: (line) => console.error(line),
};

/**
 * Whether this run may open the database it would use. PGlite always; a DATABASE_URL database only
 * with `--allow-database-url`, for every mode: opening one applies its pending schema migrations,
 * so even `--check` writes to it. Never prints the URL itself.
 */
export function databaseGuard(env: Record<string, string | undefined>, argv: readonly string[]): { ok: true } | { ok: false; message: string } {
  if (!env.DATABASE_URL || argv.includes(ALLOW_DATABASE_URL)) return { ok: true };
  return {
    ok: false,
    message:
      `seed-demo refuses to open the DATABASE_URL database without ${ALLOW_DATABASE_URL} ` +
      `(opening it applies pending schema migrations, even for --check). ` +
      `Unset DATABASE_URL to use the local PGlite dev DB, or pass ${ALLOW_DATABASE_URL} to use that database (every row it writes is flagged demo = true).`,
  };
}

export interface DemoRow {
  call: NewCall;
  takes: NewTake[];
  line: string;
}

/**
 * Builds every demo row from real Phoenix one-minute mark candles and checks each entry against
 * its stamp minute's candle. Throws `SeedError` on the first candle it cannot fetch or confirm, so
 * nothing is written. Draws its pseudo-random numbers in the same order as every earlier seed, so
 * the ids stay stable.
 */
export async function planDemo(deps: SeedDeps): Promise<DemoRow[]> {
  // deterministic pseudo-random so reruns look alike
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const fakeSig = () => bs58.encode(Uint8Array.from({ length: 64 }, () => Math.floor(rand() * 256)));

  const callers = Array.from({ length: DEMO_CALLERS }, () => deps.wallet());
  const followers = Array.from({ length: 6 }, () => deps.wallet());
  const now = deps.now();
  const rows: DemoRow[] = [];
  for (const [i, p] of PLAN.entries()) {
    const m = await deps.getMarketConfig(p.market);
    if (!m) {
      deps.log(`skip ${p.market}: not listed on Phoenix (no row written for it)`);
      continue;
    }
    const createdMs = Math.floor((now - p.hoursAgo * H) / MIN) * MIN + 17_000; // mid-minute, like a real receipt
    const expiresMs = createdMs + p.horizonH * H;
    const at = new Date(stampMinute(createdMs)).toISOString().slice(0, 16).replace("T", " ");
    let bars: Bar[];
    try {
      bars = await deps.getMarkBars(m.symbol, createdMs - 2 * MIN, Math.min(now, expiresMs) + MIN, "1m");
    } catch (e) {
      throw new SeedError(`no Phoenix one-minute mark candle for ${m.symbol} at ${at} UTC: the candle API failed (${(e as Error)?.message ?? e})`);
    }
    const candle = stampCandle(bars, createdMs);
    if (!candle) throw new SeedError(`no Phoenix one-minute mark candle for ${m.symbol} at ${at} UTC: Phoenix returned none for that minute`);
    const entry = candle.c;
    if (!entryInCandle(entry, candle)) {
      throw new SeedError(`${m.symbol} entry ${entry} lies outside its ${at} UTC candle (${candle.l}–${candle.h})`);
    }
    const up = (pct: number) => roundPrice(entry * (1 + pct / 100));
    const dn = (pct: number) => roundPrice(entry * (1 - pct / 100));
    const tp = p.dir === "long" ? up(p.tpPct) : dn(p.tpPct);
    const sl = p.dir === "long" ? dn(p.slPct) : up(p.slPct);
    const s = voidIfPastLevels(p.dir, entry, tp, sl)
      ? { status: "closed" as const, exitPrice: entry, exitAtMs: createdMs, returnPct: 0, final: true }
      : settle({ dir: p.dir, entry, tp, sl, startMs: createdMs, expiresMs }, bars, now);
    const sig = fakeSig();
    const memo = encodeCallMemo({ market: m.symbol, dir: p.dir, tp, sl, horizonSecs: p.horizonH * 3600, note: p.note });
    const call: NewCall = {
      id: sig.slice(0, 12),
      sig,
      caller: callers[p.who],
      market: m.symbol,
      dir: p.dir,
      tp,
      sl,
      horizonSecs: p.horizonH * 3600,
      note: p.note,
      memo,
      slot: 380_000_000 + i,
      createdAt: new Date(createdMs),
      expiresAt: new Date(expiresMs),
      entry,
      entrySlot: null,
      entrySource: "demo",
      status: s.final ? s.status : "open",
      exitPrice: s.final ? s.exitPrice : null,
      exitAt: s.final && s.exitAtMs != null ? new Date(s.exitAtMs) : null,
      returnPct: s.final ? s.returnPct : null,
      settledAt: s.final ? new Date(now) : null,
      demo: true,
    };
    const takes: NewTake[] = [];
    const n = Math.floor(rand() * 4); // at most 3, under the 6 followers, so every take finds its own
    const onCall = new Set<number>();
    for (let k = 0; k < n; k++) {
      const margin = [10, 25, 50, 100][Math.floor(rand() * 4)];
      const lev = [2, 3, 5][Math.floor(rand() * 3)];
      const takeSig = fakeSig();
      // The same draws in the same order as every earlier seed (so every id holds), but a follower
      // already on this call moves to the next one who is not: COPIED BY never lists a wallet twice.
      let f = Math.floor(rand() * followers.length);
      while (onCall.has(f)) f = (f + 1) % followers.length;
      onCall.add(f);
      takes.push({
        sig: takeSig,
        callId: call.id,
        taker: followers[f],
        marginUsd: margin,
        leverage: lev,
        notionalUsd: margin * lev,
        notionalSource: "reported",
        builder: null,
        slot: 380_000_100 + i * 10 + k,
        createdAt: new Date(createdMs + (k + 1) * 5 * MIN),
        demo: true,
      });
    }
    const verdict = s.final ? `${s.status} ${s.returnPct}%` : "open";
    rows.push({
      call,
      takes,
      line: `demo ${m.symbol.padEnd(5)} ${p.dir.padEnd(5)} caller ${p.who + 1}  entry ${entry} inside ${at} UTC candle ${candle.l}–${candle.h} → ${verdict} (${n} takes)`,
    });
  }
  return rows;
}

/**
 * Prints every open demo call and when it expires, and says when to refresh. Returns how many
 * stay open for the next `CHECK_WINDOW_H` hours.
 */
async function reportOpen(db: Pick<Db, "query">, deps: SeedDeps): Promise<number> {
  const now = deps.now();
  const rows = await db.query<{ id: string; market: string; dir: string; expires_at: string | Date }>(
    "SELECT id, market, dir, expires_at FROM calls WHERE demo AND status IN ('open','pending') ORDER BY expires_at ASC",
  );
  const open = rows.map((r) => ({ ...r, exp: new Date(r.expires_at).getTime() })).filter((r) => r.exp > now);
  deps.log(`\nOpen demo calls (they show the order ticket on /c/<id>): ${open.length}`);
  for (const r of open) deps.log(`  ${r.id}  ${r.market.padEnd(5)} ${r.dir.padEnd(5)} expires ${utc(r.exp)}  (${span(r.exp - now)})`);
  const lasting = open.filter((r) => r.exp - now > CHECK_WINDOW_H * H).length;
  if (open.length >= MIN_OPEN) {
    // The Take flow shows while MIN_OPEN calls are open: the second-to-last expiry is the cliff.
    const cliff = open[open.length - MIN_OPEN].exp;
    deps.log(`Refresh (--refresh) before ${utc(cliff - CHECK_WINDOW_H * H)}; after ${utc(cliff)} fewer than ${MIN_OPEN} stay open.`);
  } else {
    deps.log(`Fewer than ${MIN_OPEN} demo calls are open: run --refresh to restart the week.`);
  }
  return lasting;
}

/**
 * Prints how many example callers the board can show (ERRATA 2026-12-06 01:55): fewer than
 * DEMO_CALLERS leaves a blank row under the examples when no live caller exists. A notice, not a
 * failure: a thin board is not a reason to keep the app from starting. Returns the count.
 */
async function reportCallers(db: Pick<Db, "query">, deps: SeedDeps): Promise<number> {
  const [r] = await db.query<{ n: number | string | null }>("SELECT COUNT(DISTINCT caller)::int AS n FROM calls WHERE demo");
  const n = Number(r?.n ?? 0) || 0;
  deps.log(
    n >= DEMO_CALLERS
      ? `Example callers on the board: ${n} (it prints ${DEMO_CALLERS} rows).`
      : `Example callers on the board: ${n}, fewer than the ${DEMO_CALLERS} rows it prints: run --refresh.`,
  );
  return n;
}

/** The whole run. Returns the exit code; never calls process.exit itself. */
export async function runSeed(argv: readonly string[], env: Record<string, string | undefined>, deps: SeedDeps = realDeps): Promise<number> {
  const guard = databaseGuard(env, argv);
  if (!guard.ok) {
    deps.error(guard.message);
    return 1;
  }
  try {
    const db = await deps.getDb();
    deps.log(db.kind === "postgres" ? "DB: postgres at DATABASE_URL (every row flagged demo = true)" : `DB: ${db.kind} at ${pgliteDataDir()}`);
    if (argv.includes("--check")) {
      const lasting = await reportOpen(db, deps);
      await reportCallers(db, deps);
      if (lasting < MIN_OPEN) {
        deps.error(`CHECK FAILED: ${lasting} open demo call(s) outlive the next ${CHECK_WINDOW_H} h; need ${MIN_OPEN}. Run --refresh.`);
        return 1;
      }
      return 0;
    }
    const clearOnly = argv.includes("--clear") && !argv.includes("--refresh");
    // Plan (and verify) before deleting anything: a failed candle leaves the old rows in place.
    const rows = clearOnly ? [] : await planDemo(deps);
    if (clearOnly || argv.includes("--refresh")) {
      await db.query("DELETE FROM takes WHERE demo");
      await db.query("DELETE FROM calls WHERE demo");
      deps.log("Removed all demo rows.");
      if (clearOnly) return 0;
    }
    for (const r of rows) {
      await deps.insertCall({ ...r.call, demo: true });
      for (const t of r.takes) await deps.insertTake({ ...t, demo: true });
      deps.log(r.line);
    }
    deps.log(`\nSeeded ${rows.length} DEMO calls (demo=true) by ${new Set(rows.map((r) => r.call.caller)).size} example callers, each entry inside its stamp minute's Phoenix one-minute candle. They print as examples after the live rows while the live tape holds fewer than 6 calls; ?demo=1 or SHOW_DEMO=1 mixes them in, ?demo=0 hides them.`);
    await reportOpen(db, deps);
    await reportCallers(db, deps);
    return 0;
  } catch (e) {
    deps.error(e instanceof SeedError ? `SEED FAILED, nothing written: ${e.message}` : `FAILED: ${(e as Error)?.message ?? e}`);
    return 1;
  } finally {
    await deps.closeDb().catch(() => {});
  }
}

// Run only as a script (`pnpm tsx scripts/seed-demo.ts`), not when a test imports it.
if (/seed-demo\.[cm]?[jt]s$/.test(process.argv[1] ?? "")) {
  runSeed(process.argv.slice(2), process.env).then((code) => process.exit(code));
}
