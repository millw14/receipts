// DEMO DATA for local development ONLY. Every row it writes has demo = true and is hidden from
// the API unless ?demo=1 (or SHOW_DEMO=1). Wallets and signatures are random and fake — these are
// NOT real receipts and must never be presented as such.
//
// Entries and outcomes are scored against REAL Phoenix mark-price history, so the scoreboard
// mechanics can be shown before any real calls exist.
//
//   pnpm tsx scripts/seed-demo.ts            # adds ~15 demo calls to the local PGlite DB (3 stay open for a week)
//   pnpm tsx scripts/seed-demo.ts --clear    # removes all demo rows
//   pnpm tsx scripts/seed-demo.ts --refresh  # --clear, then seed: the open calls' week starts again now
//   pnpm tsx scripts/seed-demo.ts --check    # lists the open demo calls and when each expires; exits 1
//                                            # when fewer than 2 stay open for the next 24 h
//
// RUNBOOK. The open calls are what show TakePanel's order ticket and the time-left header in demo
// mode (ERRATA 2026-12-04 14:55), and they are open for 7 days from the seed (168 h is the longest
// horizon a memo allows). A database seeded earlier than that shows settled receipts only. So:
//   - run `--refresh` within 24 h of submitting, and again before each judging window;
//   - run `--check` as a pre-start step (`pnpm tsx scripts/seed-demo.ts --check && pnpm start`), so a
//     host whose open calls have run out refuses to start instead of quietly hiding the Take flow.
// Every seed prints the open calls' expiry and the date to refresh by.
//
// Refuses to run against DATABASE_URL (remote/production Postgres).
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { closeDb, getDb, pgliteDataDir } from "@/lib/server/db";
import { encodeCallMemo, roundPrice } from "@/lib/server/memo";
import { getMarkBars, getMarketConfig } from "@/lib/server/phoenix";
import { settle, voidIfPastLevels } from "@/lib/server/score";
import { insertCall, insertTake } from "@/lib/server/store";
import type { Dir } from "@/lib/types";

if (process.env.DATABASE_URL) {
  console.error("seed-demo only writes to the local PGlite dev DB. Unset DATABASE_URL to run it.");
  process.exit(1);
}

const H = 3600_000;
const MIN = 60_000;

// deterministic pseudo-random so reruns look alike
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const fakeSig = () => bs58.encode(Uint8Array.from({ length: 64 }, () => Math.floor(rand() * 256)));

const PLAN: { market: string; dir: Dir; hoursAgo: number; horizonH: number; tpPct: number; slPct: number; note: string }[] = [
  { market: "SOL", dir: "long", hoursAgo: 70, horizonH: 24, tpPct: 4, slPct: 2.5, note: "Demo: reclaiming the range high" },
  { market: "BTC", dir: "short", hoursAgo: 66, horizonH: 24, tpPct: 2.5, slPct: 1.5, note: "Demo: failed breakout" },
  { market: "ETH", dir: "long", hoursAgo: 52, horizonH: 4, tpPct: 1.5, slPct: 1, note: "Demo: funding reset" },
  { market: "SOL", dir: "short", hoursAgo: 48, horizonH: 24, tpPct: 3, slPct: 2, note: "Demo: rejection at weekly level" },
  { market: "NVDA", dir: "long", hoursAgo: 40, horizonH: 24, tpPct: 2, slPct: 1.5, note: "Demo: earnings drift" },
  { market: "BTC", dir: "long", hoursAgo: 30, horizonH: 4, tpPct: 1, slPct: 0.8, note: "Demo: bid stacked below" },
  { market: "ETH", dir: "short", hoursAgo: 26, horizonH: 24, tpPct: 2.5, slPct: 2, note: "Demo: ETH/BTC weakness" },
  { market: "SOL", dir: "long", hoursAgo: 20, horizonH: 4, tpPct: 1.2, slPct: 1, note: "Demo: momentum continuation" },
  { market: "BTC", dir: "short", hoursAgo: 14, horizonH: 24, tpPct: 2, slPct: 1.5, note: "Demo: lower high" },
  { market: "SOL", dir: "long", hoursAgo: 8, horizonH: 24, tpPct: 3, slPct: 2, note: "Demo: higher low holding" },
  { market: "ETH", dir: "long", hoursAgo: 3, horizonH: 24, tpPct: 2.5, slPct: 1.5, note: "Demo: squeeze setup" },
  { market: "BTC", dir: "long", hoursAgo: 1, horizonH: 4, tpPct: 1, slPct: 0.7, note: "Demo: range bid" },
  // Still OPEN days after the seed runs (ERRATA 2026-12-04 14:55), so demo mode shows a live
  // call's order ticket and time left, not only settled receipts. 7D horizons, and exits 16–30 %
  // away so an ordinary week touches none of them. Appended last, so every id above keeps the
  // fake signature it had (the sequence is seeded). Re-run with --clear first to restart the week.
  { market: "SOL", dir: "long", hoursAgo: 2, horizonH: 168, tpPct: 30, slPct: 20, note: "Demo: weekly range reclaim, room to run" },
  { market: "ETH", dir: "long", hoursAgo: 6, horizonH: 168, tpPct: 26, slPct: 18, note: "Demo: base built above the old high" },
  { market: "BTC", dir: "short", hoursAgo: 4, horizonH: 168, tpPct: 22, slPct: 16, note: "Demo: distribution under the high" },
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

/**
 * Prints every open demo call and when it expires, and says when to refresh. Returns how many
 * stay open for the next `CHECK_WINDOW_H` hours.
 */
async function reportOpen(db: Awaited<ReturnType<typeof getDb>>): Promise<number> {
  const now = Date.now();
  const rows = await db.query<{ id: string; market: string; dir: string; expires_at: string | Date }>(
    "SELECT id, market, dir, expires_at FROM calls WHERE demo AND status IN ('open','pending') ORDER BY expires_at ASC",
  );
  const open = rows
    .map((r) => ({ ...r, exp: new Date(r.expires_at).getTime() }))
    .filter((r) => r.exp > now);
  console.log(`\nOpen demo calls (they show the order ticket on /c/<id>?demo=1): ${open.length}`);
  for (const r of open) console.log(`  ${r.id}  ${r.market.padEnd(5)} ${r.dir.padEnd(5)} expires ${utc(r.exp)}  (${span(r.exp - now)})`);
  const lasting = open.filter((r) => r.exp - now > CHECK_WINDOW_H * H).length;
  if (open.length >= MIN_OPEN) {
    // The Take flow shows while MIN_OPEN calls are open: the second-to-last expiry is the cliff.
    const cliff = open[open.length - MIN_OPEN].exp;
    console.log(`Refresh (--refresh) before ${utc(cliff - CHECK_WINDOW_H * H)}; after ${utc(cliff)} fewer than ${MIN_OPEN} stay open.`);
  } else {
    console.log(`Fewer than ${MIN_OPEN} demo calls are open: run --refresh to restart the week.`);
  }
  return lasting;
}

async function main() {
  const db = await getDb();
  console.log(`DB: ${db.kind} at ${pgliteDataDir()}`);
  if (process.argv.includes("--check")) {
    const lasting = await reportOpen(db);
    if (lasting < MIN_OPEN) {
      console.error(`CHECK FAILED: ${lasting} open demo call(s) outlive the next ${CHECK_WINDOW_H} h; need ${MIN_OPEN}. Run --refresh.`);
      process.exitCode = 1;
    }
    return;
  }
  if (process.argv.includes("--clear") || process.argv.includes("--refresh")) {
    await db.query("DELETE FROM takes WHERE demo");
    await db.query("DELETE FROM calls WHERE demo");
    console.log("Removed all demo rows.");
    if (!process.argv.includes("--refresh")) return;
  }
  const callers = Array.from({ length: 4 }, () => Keypair.generate().publicKey.toBase58());
  const followers = Array.from({ length: 6 }, () => Keypair.generate().publicKey.toBase58());
  const now = Date.now();
  let n = 0;
  for (const [i, p] of PLAN.entries()) {
    const m = await getMarketConfig(p.market);
    if (!m) {
      console.log(`skip ${p.market}: not listed`);
      continue;
    }
    const createdMs = Math.floor((now - p.hoursAgo * H) / MIN) * MIN + 17_000; // mid-minute, like a real receipt
    const expiresMs = createdMs + p.horizonH * H;
    const bars = await getMarkBars(m.symbol, createdMs - 2 * MIN, Math.min(now, expiresMs) + MIN, "1m");
    const entryBar = bars.find((b) => b.t === Math.floor(createdMs / MIN) * MIN);
    if (!entryBar) {
      console.log(`skip ${m.symbol}: no mark history at ${new Date(createdMs).toISOString()}`);
      continue;
    }
    const entry = entryBar.c;
    const up = (pct: number) => roundPrice(entry * (1 + pct / 100));
    const dn = (pct: number) => roundPrice(entry * (1 - pct / 100));
    const tp = p.dir === "long" ? up(p.tpPct) : dn(p.tpPct);
    const sl = p.dir === "long" ? dn(p.slPct) : up(p.slPct);
    const s = voidIfPastLevels(p.dir, entry, tp, sl)
      ? { status: "closed" as const, exitPrice: entry, exitAtMs: createdMs, returnPct: 0, final: true }
      : settle({ dir: p.dir, entry, tp, sl, startMs: createdMs, expiresMs }, bars, now);
    const sig = fakeSig();
    const caller = callers[i % callers.length];
    const memo = encodeCallMemo({ market: m.symbol, dir: p.dir, tp, sl, horizonSecs: p.horizonH * 3600, note: p.note });
    await insertCall({
      id: sig.slice(0, 12),
      sig,
      caller,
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
      settledAt: s.final ? new Date() : null,
      demo: true,
    });
    const takes = Math.floor(rand() * 4);
    for (let k = 0; k < takes; k++) {
      const margin = [10, 25, 50, 100][Math.floor(rand() * 4)];
      const lev = [2, 3, 5][Math.floor(rand() * 3)];
      await insertTake({
        sig: fakeSig(),
        callId: sig.slice(0, 12),
        taker: followers[Math.floor(rand() * followers.length)],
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
    n++;
    console.log(`demo ${m.symbol.padEnd(5)} ${p.dir.padEnd(5)} entry ${entry} → ${s.final ? `${s.status} ${s.returnPct}%` : "open"} (${takes} takes)`);
  }
  console.log(`\nSeeded ${n} DEMO calls (demo=true). View them with ?demo=1 or SHOW_DEMO=1.`);
  await reportOpen(db);
}

main()
  .then(() => closeDb())
  .then(() => process.exit(process.exitCode ?? 0))
  .catch(async (e) => {
    console.error("FAILED:", (e as Error)?.message ?? e);
    await closeDb().catch(() => {});
    process.exit(1);
  });
