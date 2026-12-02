// Mainnet dry-runs of every transaction Receipts builds. Builds exactly what the API would
// return, then simulates it (sigVerify: false, replaceRecentBlockhash: true). NEVER signs, NEVER sends.
//
//   pnpm tsx scripts/simulate.ts call     --wallet <pubkey with SOL> [--market SOL] [--dir long]
//   pnpm tsx scripts/simulate.ts take     --taker <Phoenix trader> [--market SOL] [--dir long] [--margin 5] [--lev 3] [--builder <authority>|auto]
//   pnpm tsx scripts/simulate.ts register --wallet <pubkey without a Phoenix account>
//   pnpm tsx scripts/simulate.ts builder  --wallet <Phoenix trader>       (caller → Flight builder)
//   pnpm tsx scripts/simulate.ts builders                                  (list active Flight builders)
import { flight } from "@ellipsis-labs/rise";
import { buildBuilderTx } from "@/lib/server/builders";
import { FLIGHT_PROGRAM, getBuilderInfo } from "@/lib/server/flight";
import { checkLevels } from "@/lib/server/memo";
import { getMarkPrice } from "@/lib/server/phoenix";
import { buildCallTx } from "@/lib/server/receipts";
import { decodeWireTx } from "@/lib/server/send";
import { rpcCall, simulate } from "@/lib/server/solana";
import { buildRegisterTx, buildTakeFor } from "@/lib/server/take";

const [cmd, ...rest] = process.argv.slice(2);
const flag = (k: string, d?: string) => {
  const i = rest.indexOf(`--${k}`);
  return i >= 0 ? rest[i + 1] : d;
};

async function report(label: string, base64: string, opts: { simulate?: boolean } = {}) {
  const d = decodeWireTx(base64);
  const size = Buffer.from(base64, "base64").length;
  console.log(`\n[${label}] ${size} bytes · fee payer ${d.feePayer} · signers ${d.unsigned.length} · programs ${[...new Set(d.programs)].join(", ")}`);
  if (opts.simulate === false) return;
  const sim = await simulate(base64);
  console.log(`  simulation: ${sim.err ? `ERROR ${JSON.stringify(sim.err)}` : "ok"} · ${sim.unitsConsumed ?? "?"} CU`);
  const interesting = sim.logs.filter((l) => /Memo|RCPT1|Flight|fee|trade amount|Error|error|failed|Instruction: /i.test(l));
  for (const l of interesting.slice(0, 14)) console.log(`   ${l.slice(0, 160)}`);
}

async function findBuilders(): Promise<{ authority: string; feeBps: number; active: boolean }[]> {
  const accts = await rpcCall<{ pubkey: string; account: { data: [string, string] } }[]>(
    "getProgramAccounts",
    [FLIGHT_PROGRAM, { encoding: "base64", commitment: "confirmed" }],
    { timeoutMs: 30_000 },
  );
  const out: { authority: string; feeBps: number; active: boolean }[] = [];
  for (const a of accts) {
    try {
      const s = flight.decodeBuilderState(Buffer.from(a.account.data[0], "base64"));
      out.push({ authority: s.authorityKey, feeBps: Number(s.feeBps), active: s.isActive });
    } catch {
      /* not a BuilderState */
    }
  }
  return out;
}

async function main() {
  if (cmd === "call") {
    const wallet = flag("wallet");
    if (!wallet) throw new Error("--wallet required");
    const market = flag("market", "SOL")!;
    const dir = (flag("dir", "long") as "long" | "short") ?? "long";
    const mark = (await getMarkPrice(market)).price;
    const tp = dir === "long" ? mark * 1.04 : mark * 0.96;
    const sl = dir === "long" ? mark * 0.97 : mark * 1.03;
    console.log(`mark ${mark} → ${dir} tp ${tp.toFixed(4)} sl ${sl.toFixed(4)} (${checkLevels(dir, mark, tp, sl).ok ? "valid" : "invalid"})`);
    const r = await buildCallTx({ caller: wallet, market, dir, tp, sl, horizon: "24h", note: "simulated — never sent" });
    console.log("memo:", r.memo, "\nfeeSol:", r.feeSol, "rentSol:", r.rentSol, "ledger:", r.ledger);
    await report("call", r.txs[0]);
    return;
  }
  if (cmd === "take") {
    const taker = flag("taker");
    if (!taker) throw new Error("--taker required");
    const market = flag("market", "SOL")!;
    const dir = (flag("dir", "long") as "long" | "short") ?? "long";
    let caller = flag("builder") ?? "11111111111111111111111111111111";
    if (caller === "auto") {
      const b = (await findBuilders()).find((x) => x.active);
      if (!b) throw new Error("no active Flight builder found");
      caller = b.authority;
    }
    const mark = (await getMarkPrice(market)).price;
    const call = {
      id: "SimuLaTe1234",
      caller,
      market,
      dir,
      tp: dir === "long" ? mark * 1.05 : mark * 0.95,
      sl: dir === "long" ? mark * 0.96 : mark * 1.04,
    };
    const r = await buildTakeFor(call, taker, Number(flag("margin", "5")), Number(flag("lev", "3")));
    console.log("step:", r.step, "\nquote:", JSON.stringify(r.quote, null, 1));
    for (const [i, tx] of r.txs.entries()) {
      // onboard = [register, deposit?]: the deposit can only be simulated once the account exists
      const label = r.step === "onboard" ? (i === 0 ? "register" : "deposit (after register)") : r.step;
      await report(label, tx, { simulate: !(r.step === "onboard" && i > 0) });
    }
    return;
  }
  if (cmd === "register") {
    const wallet = flag("wallet");
    if (!wallet) throw new Error("--wallet required");
    const r = await buildRegisterTx(wallet);
    console.log("trader PDA", r.traderPda, "onboarder", r.onboarder, "cost SOL", r.costSol);
    await report("register", r.tx);
    return;
  }
  if (cmd === "builder") {
    const wallet = flag("wallet");
    if (!wallet) throw new Error("--wallet required");
    console.log("current:", await getBuilderInfo(wallet));
    const r = await buildBuilderTx(wallet, Number(flag("fee", "5")));
    console.log("step", r.step, "feeBps", r.feeBps, "cap", r.feeCapBps, "costSol", r.costSol);
    await report(r.step, r.txs[0]);
    return;
  }
  if (cmd === "builders") {
    for (const b of await findBuilders()) console.log(b.authority, `${b.feeBps} bps`, b.active ? "active" : "inactive");
    return;
  }
  console.log("usage: simulate.ts call|take|register|builder|builders [flags]");
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("FAILED:", (e as Error)?.message ?? e);
    process.exit(1);
  });
