// Register the platform as a Phoenix Flight builder (fees from routed copy-trades go to its
// Phoenix trader account) and optionally set its onboarder signer.
//
// DRY-RUN BY DEFAULT: prints the plan, the SOL required, and simulates each tx on mainnet.
// Only `--send` signs (with .keys/builder.json) and broadcasts.
//
//   pnpm tsx scripts/flight-register.ts [--authority <pubkey>] [--fee 5] [--onboarder <pubkey>|--onboarder-key]
//   pnpm tsx scripts/flight-register.ts --send [--fee 5]          # real mainnet transactions
//
// Steps: (1) Phoenix trader account for the builder authority (Phoenix no-referral onboarding,
// co-signed + sent by Phoenix's API) → (2) Flight RegisterBuilder(feeBps) [+ SetOnboarderSigner].
import { flight } from "@ellipsis-labs/rise";
import { Keypair, VersionedTransaction } from "@solana/web3.js";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildRegisterBuilderIx, buildSetOnboarderSignerIx, getBuilderInfo, getFlightFeeCapBps } from "@/lib/server/flight";
import { phx } from "@/lib/server/phoenix";
import {
  compileV0,
  computeUnitLimitIx,
  computeUnitPriceIx,
  confirmSignature,
  getBalanceLamports,
  getLatestBlockhash,
  priorityFee,
  rpcCall,
  sendRawBase64,
  simulate,
} from "@/lib/server/solana";
import { buildRegisterTx, ONBOARD_MAX_POSITIONS, traderStateOrNull } from "@/lib/server/take";

const args = process.argv.slice(2);
const flag = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEND = args.includes("--send");
const feeBps = Number(flag("fee") ?? process.env.PLATFORM_BUILDER_FEE_BPS ?? 5);

function loadKey(name: string): Keypair | null {
  const file = path.join(process.cwd(), ".keys", `${name}.json`);
  if (!existsSync(file)) return null;
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8")) as number[]));
}

function sign(base64: string, kp: Keypair): string {
  const tx = VersionedTransaction.deserialize(Buffer.from(base64, "base64"));
  tx.sign([kp]);
  return Buffer.from(tx.serialize()).toString("base64");
}

const sol = (lamports: number) => (lamports / 1e9).toFixed(6);

async function main() {
  const builderKey = loadKey("builder");
  const authority = flag("authority") ?? builderKey?.publicKey.toBase58();
  if (!authority) throw new Error("No builder key: run `pnpm tsx scripts/gen-keys.ts` or pass --authority <pubkey> for a dry run");
  if (SEND && (!builderKey || builderKey.publicKey.toBase58() !== authority)) throw new Error("--send needs .keys/builder.json matching the authority");
  const onboarder = flag("onboarder") ?? (args.includes("--onboarder-key") ? loadKey("onboarder")?.publicKey.toBase58() : undefined);

  console.log(`Flight builder registration ${SEND ? "(SENDING)" : "(dry run — nothing is signed or sent)"}`);
  console.log(`  authority  ${authority}\n  fee        ${feeBps} bps${onboarder ? `\n  onboarder  ${onboarder}` : ""}`);

  const cap = await getFlightFeeCapBps();
  console.log(`  Flight fee cap: ${cap ?? "?"} bps`);
  if (cap != null && feeBps > cap) throw new Error(`fee ${feeBps} bps exceeds the Flight cap ${cap} bps`);

  const existing = await getBuilderInfo(authority);
  if (existing?.active) {
    console.log(`\nAlready registered: ${existing.feeBps} bps, fee collector ${existing.traderKey}. Set PHOENIX_BUILDER_AUTHORITY=${authority}`);
    return;
  }

  const balance = await getBalanceLamports(authority);
  const builderStateSize = (flight.getBuilderStateDecoder() as unknown as { fixedSize?: number }).fixedSize ?? 256;
  const builderRent = await rpcCall<number>("getMinimumBalanceForRentExemption", [builderStateSize]);
  let needed = builderRent + 20_000;

  // (1) Phoenix trader account (fee collector)
  const trader = await traderStateOrNull(authority);
  console.log(`\n[1] Phoenix trader account: ${trader.exists ? "exists" : `missing → onboarding (maxPositions ${ONBOARD_MAX_POSITIONS})`}`);
  if (!trader.exists) {
    const reg = await buildRegisterTx(authority).catch((e: Error) => ({ error: e.message }) as const);
    if ("error" in reg) {
      console.log(`    simulation: FAILED — ${reg.error}`);
      needed += 30_000_000;
    } else {
      console.log(`    tx ${Buffer.from(reg.tx, "base64").length} B · simulated ok · cost ${reg.costSol.toFixed(6)} SOL · trader PDA ${reg.traderPda}`);
      needed += Math.round(reg.costSol * 1e9);
      if (SEND) {
        const r = await phx<{ signature: string }>("/v1/exchange/send-register-ixs", {
          method: "POST",
          retries: 0,
          body: { transaction: sign(reg.tx, builderKey!), traderAuthority: authority, txFeePayer: authority, maxPositions: ONBOARD_MAX_POSITIONS, traderPdaIndex: 0, traderSubaccountIndex: 0 },
        });
        const c = await confirmSignature(r.signature, { timeoutMs: 60_000 });
        console.log(`    SENT ${r.signature} → ${c.confirmed ? "confirmed" : `not confirmed (${JSON.stringify(c.err)})`}`);
        if (!c.confirmed) return;
      }
    }
  }

  // (2) RegisterBuilder (+ SetOnboarderSigner)
  const ixs = [await buildRegisterBuilderIx(authority, feeBps)];
  if (onboarder) ixs.push(await buildSetOnboarderSignerIx(authority, onboarder));
  const [bh, fee] = await Promise.all([getLatestBlockhash(), priorityFee([authority])]);
  const draft = compileV0(authority, [computeUnitLimitIx(200_000), computeUnitPriceIx(fee), ...ixs], bh);
  const sim = await simulate(draft.base64, { accounts: [authority] });
  console.log(`\n[2] RegisterBuilder${onboarder ? " + SetOnboarderSigner" : ""}: tx ${draft.size} B`);
  if (sim.err) {
    console.log(`    simulation: ${trader.exists ? "FAILED" : "fails until step 1 lands (expected)"} — ${JSON.stringify(sim.err)}`);
    for (const l of sim.logs.slice(-4)) console.log(`      ${l}`);
  } else {
    const post = sim.postLamports?.[0];
    console.log(`    simulated ok · ${sim.unitsConsumed} CU · cost ${post != null ? sol(balance - post) : "?"} SOL`);
  }

  console.log(`\nSOL: wallet has ${sol(balance)}, needs ≈ ${sol(needed)} (builder state rent ${sol(builderRent)} for ${builderStateSize} B + trader account + fees)`);
  if (balance < needed) console.log(`→ fund ${authority} with at least ${sol(needed - balance)} SOL before --send`);

  if (!SEND) {
    console.log("\nDry run only. Re-run with --send to sign with .keys/builder.json and broadcast.");
    return;
  }
  if (sim.err) throw new Error("RegisterBuilder simulation failed; not sending");
  const units = Math.ceil((sim.unitsConsumed ?? 50_000) * 1.3);
  const tx = compileV0(authority, [computeUnitLimitIx(units), computeUnitPriceIx(fee), ...ixs], bh);
  const signed = sign(tx.base64, builderKey!);
  const sig = await sendRawBase64(signed, false);
  const c = await confirmSignature(sig, { rebroadcast: signed, timeoutMs: 60_000 });
  console.log(`SENT ${sig} → ${c.confirmed ? "confirmed" : `not confirmed (${JSON.stringify(c.err)})`}`);
  if (c.confirmed) console.log(`\nSet PHOENIX_BUILDER_AUTHORITY=${authority}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("FAILED:", (e as Error)?.message ?? e);
    process.exit(1);
  });
