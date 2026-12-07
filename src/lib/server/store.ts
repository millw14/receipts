// Index storage (calls, takes, profiles). Every SQL statement in the app lives here.
// Works on both postgres.js and PGlite: params are cast explicitly, and numeric/bigint/date
// columns are normalised in the mappers (drivers disagree on BIGINT and COUNT types).
import type { CallStatus, CallView, Dir, TakeView } from "@/lib/types";
import { getDb } from "./db";
import { returnPct } from "./score";

export interface CallRow {
  id: string;
  sig: string;
  caller: string;
  market: string;
  dir: Dir;
  tp: number | null;
  sl: number | null;
  horizonSecs: number;
  note: string | null;
  memo: string;
  slot: number;
  createdAt: Date;
  expiresAt: Date;
  entry: number | null;
  entrySlot: number | null;
  entrySource: string | null;
  status: CallStatus;
  exitPrice: number | null;
  exitAt: Date | null;
  returnPct: number | null;
  settledAt: Date | null;
  checkedAt: Date | null;
  scannedUntil: Date | null;
  ledger: string | null;
  demo: boolean;
  /** follower takes (taker ≠ caller) */
  takes: number;
  takersVolumeUsd: number;
}

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = typeof v === "bigint" ? Number(v) : Number(v);
  return Number.isFinite(n) ? n : null;
};
const date = (v: unknown): Date | null => (v == null ? null : v instanceof Date ? v : new Date(String(v)));

function mapCall(r: Record<string, unknown>): CallRow {
  return {
    id: String(r.id),
    sig: String(r.sig),
    caller: String(r.caller),
    market: String(r.market),
    dir: r.dir as Dir,
    tp: num(r.tp),
    sl: num(r.sl),
    horizonSecs: num(r.horizon_secs) ?? 0,
    note: (r.note as string | null) ?? null,
    memo: String(r.memo),
    slot: num(r.slot) ?? 0,
    createdAt: date(r.created_at)!,
    expiresAt: date(r.expires_at)!,
    entry: num(r.entry),
    entrySlot: num(r.entry_slot),
    entrySource: (r.entry_source as string | null) ?? null,
    status: r.status as CallStatus,
    exitPrice: num(r.exit_price),
    exitAt: date(r.exit_at),
    returnPct: num(r.return_pct),
    settledAt: date(r.settled_at),
    checkedAt: date(r.checked_at),
    scannedUntil: date(r.scanned_until),
    ledger: (r.ledger as string | null) ?? null,
    demo: r.demo === true || r.demo === "t",
    takes: num(r.takes) ?? 0,
    takersVolumeUsd: num(r.takers_volume) ?? 0,
  };
}

/**
 * Public view of a call. Open calls get a live mark and live unlevered return when a mark
 * is supplied; settled calls report their final result.
 */
export function toCallView(r: CallRow, mark?: number | null): CallView {
  const live = r.status === "open" && r.entry != null && mark != null && mark > 0;
  return {
    id: r.id,
    sig: r.sig,
    caller: r.caller,
    market: r.market,
    dir: r.dir,
    entry: r.entry,
    entrySlot: r.entrySlot,
    tp: r.tp,
    sl: r.sl,
    horizonSecs: r.horizonSecs,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    slot: r.slot,
    expiresAt: r.expiresAt.toISOString(),
    status: r.status,
    exitPrice: r.exitPrice,
    exitAt: r.exitAt?.toISOString() ?? null,
    returnPct: live ? returnPct(r.dir, r.entry!, mark!) : r.returnPct,
    markPrice: r.status === "open" || r.status === "pending" ? (mark ?? null) : null,
    takes: r.takes,
    takersVolumeUsd: Math.round(r.takersVolumeUsd * 100) / 100,
    ...(r.demo ? { demo: true } : {}),
  };
}

// Follower aggregates: self-takes (taker = caller) don't count toward a caller's following.
const CALL_SELECT = `
SELECT c.*, COALESCE(t.n, 0) AS takes, COALESCE(t.vol, 0) AS takers_volume
FROM calls c
LEFT JOIN (
  SELECT tk.call_id, COUNT(*) AS n, SUM(tk.notional_usd) AS vol
  FROM takes tk JOIN calls cc ON cc.id = tk.call_id
  WHERE tk.taker <> cc.caller
  GROUP BY tk.call_id
) t ON t.call_id = c.id`;

// ---------------------------------------------------------------- calls

export interface NewCall {
  id: string;
  sig: string;
  caller: string;
  market: string;
  dir: Dir;
  tp: number | null;
  sl: number | null;
  horizonSecs: number;
  note: string | null;
  memo: string;
  slot: number;
  createdAt: Date;
  expiresAt: Date;
  entry: number | null;
  entrySlot: number | null;
  entrySource: string | null;
  status: CallStatus;
  exitPrice?: number | null;
  exitAt?: Date | null;
  returnPct?: number | null;
  settledAt?: Date | null;
  ledger?: string | null;
  demo?: boolean;
}

/** Insert a call; a no-op if the signature is already indexed. Returns true when inserted. */
export async function insertCall(c: NewCall): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query(
    `INSERT INTO calls (id, sig, caller, market, dir, tp, sl, horizon_secs, note, memo, slot, created_at, expires_at,
       entry, entry_slot, entry_source, status, exit_price, exit_at, return_pct, settled_at, ledger, demo)
     VALUES ($1, $2, $3, $4, $5, $6::double precision, $7::double precision, $8::integer, $9, $10, $11::bigint,
       $12::timestamptz, $13::timestamptz, $14::double precision, $15::bigint, $16, $17, $18::double precision,
       $19::timestamptz, $20::double precision, $21::timestamptz, $22, $23::boolean)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [
      c.id,
      c.sig,
      c.caller,
      c.market,
      c.dir,
      c.tp,
      c.sl,
      c.horizonSecs,
      c.note,
      c.memo,
      c.slot,
      c.createdAt.toISOString(),
      c.expiresAt.toISOString(),
      c.entry,
      c.entrySlot,
      c.entrySource,
      c.status,
      c.exitPrice ?? null,
      c.exitAt?.toISOString() ?? null,
      c.returnPct ?? null,
      c.settledAt?.toISOString() ?? null,
      c.ledger ?? null,
      c.demo ?? false,
    ],
  );
  return rows.length > 0;
}

export async function getCall(id: string): Promise<CallRow | null> {
  const db = await getDb();
  const rows = await db.query(`${CALL_SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ? mapCall(rows[0]) : null;
}

export async function getCallBySig(sig: string): Promise<CallRow | null> {
  const db = await getDb();
  const rows = await db.query(`${CALL_SELECT} WHERE c.sig = $1`, [sig]);
  return rows[0] ? mapCall(rows[0]) : null;
}

export function encodeCursor(r: Pick<CallRow, "createdAt" | "id">): string {
  return Buffer.from(`${r.createdAt.getTime()}:${r.id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { ms: number; id: string } | null {
  try {
    const [ms, id] = Buffer.from(cursor, "base64url").toString("utf8").split(":");
    const n = Number(ms);
    return Number.isFinite(n) && id ? { ms: n, id } : null;
  } catch {
    return null;
  }
}

/**
 * Which rows a read sees: `false` live only (the default), `true` live and demo together,
 * `"only"` the seeded demo rows alone (the example segment that follows a thin live tape).
 */
export type DemoRows = boolean | "only";

const demoWhere = (demo: DemoRows | undefined): string | null =>
  demo === "only" ? "c.demo" : demo ? null : "NOT c.demo";

export interface ListCallsQuery {
  caller?: string;
  market?: string;
  status?: "open" | "settled";
  limit: number;
  cursor?: string | null;
  demo?: DemoRows;
}

/** Newest first, keyset-paginated on (created_at, id). */
export async function listCalls(q: ListCallsQuery): Promise<{ rows: CallRow[]; nextCursor: string | null }> {
  const db = await getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const dw = demoWhere(q.demo);
  if (dw) where.push(dw);
  if (q.caller) where.push(`c.caller = ${p(q.caller)}`);
  if (q.market) where.push(`upper(c.market) = upper(${p(q.market)})`);
  if (q.status === "open") where.push("c.status IN ('open','pending')");
  if (q.status === "settled") where.push("c.status IN ('target','stopped','closed')");
  const cur = q.cursor ? decodeCursor(q.cursor) : null;
  if (cur) where.push(`(c.created_at, c.id) < (to_timestamp(${p(cur.ms)}::double precision / 1000.0), ${p(cur.id)})`);
  const limit = Math.max(1, Math.min(100, q.limit));
  const sql = `${CALL_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY c.created_at DESC, c.id DESC LIMIT ${limit + 1}`;
  const rows = (await db.query(sql, params)).map(mapCall);
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  return { rows: page, nextCursor: more ? encodeCursor(page[page.length - 1]) : null };
}

/** Every call by one wallet (for stats), newest first. */
export async function callsByCaller(wallet: string, demo = false): Promise<CallRow[]> {
  const db = await getDb();
  const rows = await db.query(
    `${CALL_SELECT} WHERE c.caller = $1 ${demo ? "" : "AND NOT c.demo"} ORDER BY c.created_at DESC, c.id DESC LIMIT 5000`,
    [wallet],
  );
  return rows.map(mapCall);
}

/** All calls (leaderboard aggregation). Fine at hackathon scale; capped. */
export async function allCalls(demo: DemoRows = false, max = 20_000): Promise<CallRow[]> {
  const db = await getDb();
  const dw = demoWhere(demo);
  const rows = await db.query(`${CALL_SELECT} ${dw ? `WHERE ${dw}` : ""} ORDER BY c.created_at DESC LIMIT ${max}`);
  return rows.map(mapCall);
}

/** How many calls the LIVE tape holds (every status; demo rows never count). */
export async function countLiveCalls(): Promise<number> {
  const db = await getDb();
  const rows = await db.query(`SELECT COUNT(*) AS n FROM calls WHERE NOT demo`);
  return num(rows[0]?.n) ?? 0;
}

/** Open calls not checked in the last `minAgeMs` (oldest check first). Real calls only. */
export async function openCallsDue(limit: number, minAgeMs: number): Promise<CallRow[]> {
  const db = await getDb();
  const rows = await db.query(
    `${CALL_SELECT}
     WHERE c.status = 'open' AND NOT c.demo
       AND (c.checked_at IS NULL OR c.checked_at < now() - ($1::double precision * interval '1 millisecond'))
     ORDER BY c.checked_at ASC NULLS FIRST, c.created_at ASC
     LIMIT ${Math.max(1, Math.min(500, limit))}`,
    [minAgeMs],
  );
  return rows.map(mapCall);
}

export async function pendingCalls(limit: number): Promise<CallRow[]> {
  const db = await getDb();
  const rows = await db.query(
    `${CALL_SELECT} WHERE c.status = 'pending' AND NOT c.demo ORDER BY c.created_at ASC LIMIT ${Math.max(1, Math.min(200, limit))}`,
  );
  return rows.map(mapCall);
}

/**
 * Lock a pending call's entry. `flat` is the index guard's verdict on that entry (score.ts
 * `flatReason`), decided by the caller and required here so no path can price a call without it:
 * false opens the call for scoring; true closes it in the SAME statement, flat at 0 % (exit = entry,
 * at its block time), a settled non-win, so no scorer ever sees it open. Only a pending row
 * changes; a call already priced or settled is never rewritten.
 */
export async function setEntry(id: string, entry: number, entrySlot: number | null, source: string, flat: boolean): Promise<void> {
  const db = await getDb();
  await db.query(
    flat
      ? `UPDATE calls SET entry = $2::double precision, entry_slot = $3::bigint, entry_source = $4, status = 'closed',
           exit_price = $2::double precision, exit_at = created_at, return_pct = 0, settled_at = now(), checked_at = now()
         WHERE id = $1 AND status = 'pending'`
      : `UPDATE calls SET entry = $2::double precision, entry_slot = $3::bigint, entry_source = $4, status = 'open'
         WHERE id = $1 AND status = 'pending'`,
    [id, entry, entrySlot, source],
  );
}

export interface FinalResult {
  status: "target" | "stopped" | "closed";
  exitPrice: number | null;
  exitAt: Date | null;
  returnPct: number | null;
}

/** Persist a final settlement. Settled rows are never rewritten. */
export async function saveSettlement(id: string, s: FinalResult): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE calls SET status = $2, exit_price = $3::double precision, exit_at = $4::timestamptz,
       return_pct = $5::double precision, settled_at = now(), checked_at = now()
     WHERE id = $1 AND status IN ('open','pending')`,
    [id, s.status, s.exitPrice, s.exitAt?.toISOString() ?? null, s.returnPct],
  );
}

export async function markChecked(id: string, scannedUntil: Date | null): Promise<void> {
  const db = await getDb();
  await db.query(
    `UPDATE calls SET checked_at = now(),
       scanned_until = CASE WHEN $2::timestamptz IS NULL THEN scanned_until
                            ELSE GREATEST(COALESCE(scanned_until, $2::timestamptz), $2::timestamptz) END
     WHERE id = $1`,
    [id, scannedUntil?.toISOString() ?? null],
  );
}

// ---------------------------------------------------------------- takes

export interface NewTake {
  sig: string;
  callId: string;
  taker: string;
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  notionalSource: "flight" | "reported";
  builder: string | null;
  slot: number;
  createdAt: Date;
  demo?: boolean;
}

function mapTake(r: Record<string, unknown>): TakeView {
  return {
    sig: String(r.sig),
    callId: String(r.call_id),
    taker: String(r.taker),
    marginUsd: num(r.margin_usd) ?? 0,
    leverage: num(r.leverage) ?? 0,
    notionalUsd: num(r.notional_usd) ?? 0,
    createdAt: date(r.created_at)!.toISOString(),
  };
}

export async function insertTake(t: NewTake): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query(
    `INSERT INTO takes (sig, call_id, taker, margin_usd, leverage, notional_usd, notional_source, builder, slot, created_at, demo)
     VALUES ($1, $2, $3, $4::double precision, $5::double precision, $6::double precision, $7, $8, $9::bigint, $10::timestamptz, $11::boolean)
     ON CONFLICT DO NOTHING RETURNING sig`,
    [t.sig, t.callId, t.taker, t.marginUsd, t.leverage, t.notionalUsd, t.notionalSource, t.builder, t.slot, t.createdAt.toISOString(), t.demo ?? false],
  );
  return rows.length > 0;
}

export async function getTake(sig: string): Promise<TakeView | null> {
  const db = await getDb();
  const rows = await db.query(`SELECT * FROM takes WHERE sig = $1`, [sig]);
  return rows[0] ? mapTake(rows[0]) : null;
}

export async function takesForCall(callId: string, limit = 100): Promise<TakeView[]> {
  const db = await getDb();
  const rows = await db.query(`SELECT * FROM takes WHERE call_id = $1 ORDER BY created_at DESC LIMIT ${Math.max(1, Math.min(500, limit))}`, [
    callId,
  ]);
  return rows.map(mapTake);
}

// ---------------------------------------------------------------- profiles (builder flags)

export interface Profile {
  wallet: string;
  builderRegistered: boolean;
  builderFeeBps: number | null;
  builderCheckedAt: Date | null;
}

export async function getProfiles(wallets: string[]): Promise<Map<string, Profile>> {
  const out = new Map<string, Profile>();
  if (!wallets.length) return out;
  const db = await getDb();
  const rows = await db.query(`SELECT * FROM profiles WHERE wallet = ANY($1::text[])`, [wallets]);
  for (const r of rows) {
    out.set(String(r.wallet), {
      wallet: String(r.wallet),
      builderRegistered: r.builder_registered === true || r.builder_registered === "t",
      builderFeeBps: num(r.builder_fee_bps),
      builderCheckedAt: date(r.builder_checked_at),
    });
  }
  return out;
}

export async function saveBuilderFlag(wallet: string, registered: boolean, feeBps: number | null): Promise<void> {
  const db = await getDb();
  await db.query(
    `INSERT INTO profiles (wallet, builder_registered, builder_fee_bps, builder_checked_at)
     VALUES ($1, $2::boolean, $3::integer, now())
     ON CONFLICT (wallet) DO UPDATE SET builder_registered = EXCLUDED.builder_registered,
       builder_fee_bps = EXCLUDED.builder_fee_bps, builder_checked_at = now()`,
    [wallet, registered, feeBps],
  );
}

/** Test/dev helper: wipe the index (never exposed over HTTP). */
export async function _truncateAll(): Promise<void> {
  const db = await getDb();
  await db.exec(`TRUNCATE takes, calls, profiles`);
}
