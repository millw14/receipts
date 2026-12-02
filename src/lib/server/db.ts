// Storage: Postgres when DATABASE_URL is set (postgres.js), otherwise an embedded
// PGlite database at .data/pglite (local dev; set PGLITE_DATA_DIR=memory:// for tests).
// Schema migrations are idempotent and run once per process on first use.
import { mkdirSync } from "node:fs";
import path from "node:path";

export interface Db {
  kind: "postgres" | "pglite";
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
CREATE TABLE IF NOT EXISTS calls (
  id            TEXT PRIMARY KEY,               -- first 12 chars of sig
  sig           TEXT NOT NULL UNIQUE,           -- receipt tx signature
  caller        TEXT NOT NULL,
  market        TEXT NOT NULL,
  dir           TEXT NOT NULL CHECK (dir IN ('long','short')),
  tp            DOUBLE PRECISION,
  sl            DOUBLE PRECISION,
  horizon_secs  INTEGER NOT NULL,
  note          TEXT,
  memo          TEXT NOT NULL,                  -- exact on-chain memo
  slot          BIGINT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL,           -- block time of the receipt
  expires_at    TIMESTAMPTZ NOT NULL,
  entry         DOUBLE PRECISION,
  entry_slot    BIGINT,                         -- Phoenix slot of the entry mark (>= slot)
  entry_source  TEXT,                           -- 'mark' | 'bar' (late confirmation) | 'demo'
  status        TEXT NOT NULL DEFAULT 'pending',
  exit_price    DOUBLE PRECISION,
  exit_at       TIMESTAMPTZ,
  return_pct    DOUBLE PRECISION,
  settled_at    TIMESTAMPTZ,
  checked_at    TIMESTAMPTZ,
  ledger        TEXT,                           -- on-chain ledger reference when the Lean ledger is enabled
  demo          BOOLEAN NOT NULL DEFAULT FALSE,
  indexed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS calls_created_idx ON calls (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS calls_caller_idx ON calls (caller, created_at DESC);
CREATE INDEX IF NOT EXISTS calls_status_idx ON calls (status);

CREATE TABLE IF NOT EXISTS takes (
  sig             TEXT PRIMARY KEY,             -- order tx signature (carries the RCPT1 take memo)
  call_id         TEXT NOT NULL REFERENCES calls(id),
  taker           TEXT NOT NULL,
  margin_usd      DOUBLE PRECISION NOT NULL,
  leverage        DOUBLE PRECISION NOT NULL,
  notional_usd    DOUBLE PRECISION NOT NULL,
  notional_source TEXT NOT NULL,                -- 'flight' (fee log on-chain) | 'reported'
  builder         TEXT,
  slot            BIGINT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL,
  demo            BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS takes_call_idx ON takes (call_id, created_at DESC);
CREATE INDEX IF NOT EXISTS takes_taker_idx ON takes (taker);

CREATE TABLE IF NOT EXISTS profiles (
  wallet             TEXT PRIMARY KEY,
  builder_registered BOOLEAN NOT NULL DEFAULT FALSE,
  builder_fee_bps    INTEGER,
  builder_checked_at TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);`,
  },
  {
    // incremental settlement: bars before this instant were already scanned with no TP/SL touch
    version: 2,
    sql: `ALTER TABLE calls ADD COLUMN IF NOT EXISTS scanned_until TIMESTAMPTZ;`,
  },
];

async function migrate(db: Db) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());`);
  const done = new Set((await db.query<{ version: number }>(`SELECT version FROM schema_migrations`)).map((r) => Number(r.version)));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await db.exec(m.sql);
    await db.query(`INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING`, [m.version]);
  }
}

async function openPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: Number(process.env.DATABASE_POOL_MAX ?? 5), idle_timeout: 20, prepare: false, onnotice: () => {} });
  return {
    kind: "postgres",
    query: async <T>(text: string, params: unknown[] = []) => (await sql.unsafe(text, params as never[])) as unknown as T[],
    exec: async (text: string) => {
      await sql.unsafe(text);
    },
    close: () => sql.end({ timeout: 5 }),
  };
}

export function pgliteDataDir(): string {
  return process.env.PGLITE_DATA_DIR || path.join(process.cwd(), ".data", "pglite");
}

async function openPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = pgliteDataDir();
  if (!dir.startsWith("memory://") && !dir.startsWith("idb://")) mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  return {
    kind: "pglite",
    query: async <T>(text: string, params: unknown[] = []) => (await db.query<T>(text, params)).rows,
    exec: async (text: string) => {
      await db.exec(text);
    },
    close: () => db.close(),
  };
}

const g = globalThis as unknown as { __rcptDb?: Promise<Db> };

/** The process-wide database handle (migrated). */
export function getDb(): Promise<Db> {
  if (!g.__rcptDb) {
    g.__rcptDb = (async () => {
      const url = process.env.DATABASE_URL;
      const db = url ? await openPostgres(url) : await openPglite();
      await migrate(db);
      return db;
    })().catch((e) => {
      g.__rcptDb = undefined;
      throw e;
    });
  }
  return g.__rcptDb;
}

/** For scripts/tests: close and forget the handle. */
export async function closeDb() {
  const p = g.__rcptDb;
  g.__rcptDb = undefined;
  if (p) await (await p).close();
}
