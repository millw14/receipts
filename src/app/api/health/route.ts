import { PROGRAM_ID } from "@/lib/ledger";
import { getDb } from "@/lib/server/db";
import { PLATFORM_BUILDER, getBuilderInfo } from "@/lib/server/flight";
import { handle, json } from "@/lib/server/http";
import { getMarkPrice } from "@/lib/server/phoenix";
import { RPC_URL, rpcCall } from "@/lib/server/solana";

/** GET /api/health → wiring status (db, RPC, Phoenix, ledger program, Flight builder). No secrets. */
export async function GET(req: Request) {
  return handle(async () => {
    void req.url;
    const t = (p: Promise<unknown>) => p.then((v) => ({ ok: true as const, v })).catch((e: Error) => ({ ok: false as const, error: e.message }));
    const [db, slot, mark, builder] = await Promise.all([
      t(getDb().then((d) => d.kind)),
      t(rpcCall<number>("getSlot", [{ commitment: "confirmed" }], { retries: 0, timeoutMs: 5_000 })),
      t(getMarkPrice("SOL").then((m) => m.price)),
      PLATFORM_BUILDER ? t(getBuilderInfo(PLATFORM_BUILDER)) : Promise.resolve(null),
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
