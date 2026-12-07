import { PROGRAM_ID } from "@/lib/ledger";
import { getDb } from "@/lib/server/db";
import { PLATFORM_BUILDER, getBuilderInfo } from "@/lib/server/flight";
import { handle, healthError, json } from "@/lib/server/http";
import { getMarkPrice } from "@/lib/server/phoenix";
import { RPC_URL, rpcCall } from "@/lib/server/solana";

/**
 * GET /api/health → wiring status (db, RPC, Phoenix, ledger program, Flight builder). No secrets:
 * a failed check answers a code (timeout, unreachable, misconfigured, error) and its message goes
 * to the server log only (r18, H18-06; it printed an absolute data path when the DB was down).
 */
export async function GET(req: Request) {
  return handle(async () => {
    void req.url;
    const t = (what: string, p: Promise<unknown>) =>
      p
        .then((v) => ({ ok: true as const, v }))
        .catch((e: unknown) => {
          console.error(`[health] ${what}`, e);
          return { ok: false as const, error: healthError(e) };
        });
    const [db, slot, mark, builder] = await Promise.all([
      t("db", getDb().then((d) => d.kind)),
      t("rpc", rpcCall<number>("getSlot", [{ commitment: "confirmed" }], { retries: 0, timeoutMs: 5_000 })),
      t("phoenix", getMarkPrice("SOL").then((m) => m.price)),
      PLATFORM_BUILDER ? t("builder", getBuilderInfo(PLATFORM_BUILDER)) : Promise.resolve(null),
    ]);
    return json({
      db,
      rpc: { url: new URL(RPC_URL).host, slot },
      phoenix: { solMark: mark },
      ledgerProgram: PROGRAM_ID,
      platformBuilder: PLATFORM_BUILDER ? { authority: PLATFORM_BUILDER, state: builder } : null,
    });
  });
}
