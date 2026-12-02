// End-to-end check of src/lib/ledger.ts against the deployed ledger program on a real validator:
// create + init + post in ONE transaction (the shape the app sends), a second post, decodeLedger,
// the getProgramAccounts filters, and the program's main rejections (simulated).
//
//   solana-test-validator --reset                       # another terminal
//   solana airdrop 10 <deployer> --url localhost
//   solana program deploy build/receipts_ledger.so --program-id .keys/program.json \
//     --keypair .keys/deployer.json --url localhost       # from programs/receipts-ledger
//   npx tsx programs/receipts-ledger/scripts/e2e.ts     # from the app root
//
// Other clusters: e2e.ts <RPC URL> <funded payer keypair.json> [program id]. Localhost airdrops to a
// fresh payer instead.
import { readFileSync } from "node:fs";
import {
  AccountRole,
  addSignersToTransactionMessage,
  address,
  airdropFactory,
  appendTransactionMessageInstructions,
  assertIsSendableTransaction,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from "@solana/kit";
import {
  LEDGER_SIZE,
  buildCreateLedgerIxs,
  buildPostIx,
  decodeLedger,
  initIx,
  ledgerFilters,
  noteSha256,
  postIx,
  priceToE6,
  type PostArgs,
} from "../../../src/lib/ledger";

const [rpcUrl = "http://127.0.0.1:8899", payerPath, programArg] = process.argv.slice(2);
const PROGRAM = address(programArg ?? "RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG");
const opts = { programId: PROGRAM };
const wsUrl = rpcUrl.replace(/^http/, "ws").replace(/:8899\b/, ":8900");
const rpc = createSolanaRpc(rpcUrl);
const rpcSubscriptions = createSolanaRpcSubscriptions(wsUrl);
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "bigint" ? Number(v) : v));
function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`  ok    ${what}`);
}

async function signed(payer: KeyPairSigner, ixs: readonly Instruction[], cosigners: KeyPairSigner[] = []) {
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
    (m) => addSignersToTransactionMessage(cosigners, m),
  );
  return signTransactionMessageWithSigners(msg);
}

async function send(payer: KeyPairSigner, ixs: readonly Instruction[]): Promise<{ sig: Signature; slot: bigint; blockTime: bigint | null; cu: bigint }> {
  const tx = await signed(payer, ixs);
  assertIsSendableTransaction(tx);
  assertIsTransactionWithBlockhashLifetime(tx);
  await sendAndConfirm(tx, { commitment: "confirmed" });
  const sig = getSignatureFromTransaction(tx);
  const t = await rpc.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0, encoding: "json" }).send();
  if (!t) throw new Error(`transaction ${sig} not found`);
  return { sig, slot: t.slot, blockTime: t.blockTime, cu: t.meta?.computeUnitsConsumed ?? BigInt(0) };
}

/** Simulates and returns the transaction error as JSON ("null" when it would succeed). */
async function simulateErr(payer: KeyPairSigner, ixs: readonly Instruction[], cosigners: KeyPairSigner[] = []): Promise<string> {
  const tx = await signed(payer, ixs, cosigners);
  const { value } = await rpc
    .simulateTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", commitment: "confirmed" })
    .send();
  return json(value.err);
}

async function fetchLedger(ledger: Address) {
  const { value } = await rpc.getAccountInfo(ledger, { encoding: "base64", commitment: "confirmed" }).send();
  if (!value) throw new Error(`no account at ${ledger}`);
  return { owner: value.owner, lamports: value.lamports, data: Buffer.from(value.data[0], "base64") };
}

async function main() {
  console.log(`rpc ${rpcUrl}, program ${PROGRAM}`);
  const programAcct = await rpc.getAccountInfo(PROGRAM, { encoding: "base64" }).send();
  if (!programAcct.value?.executable) throw new Error(`program ${PROGRAM} is not deployed on ${rpcUrl}`);

  let caller: KeyPairSigner;
  if (payerPath) {
    caller = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(payerPath, "utf8"))));
  } else {
    caller = await generateKeyPairSigner();
    const airdrop = airdropFactory({ rpc, rpcSubscriptions });
    await airdrop({ commitment: "confirmed", recipientAddress: caller.address, lamports: lamports(BigInt(2_000_000_000)) });
  }
  const attacker = await generateKeyPairSigner();
  const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(LEDGER_SIZE)).send();
  console.log(`caller ${caller.address}; rent for ${LEDGER_SIZE} B = ${rent} lamports`);

  // 1. create + init + post, one transaction
  const first: PostArgs = {
    market: "SOL",
    dir: "long",
    tpE6: priceToE6(250),
    slE6: priceToE6(190.5),
    horizonSecs: 86_400,
    noteSha256: await noteSha256("reclaim of 200, invalid under 190"),
  };
  const { ledger, ixs } = await buildCreateLedgerIxs(caller.address, { ...opts, lamports: rent });
  const t1 = await send(caller, [...ixs, await buildPostIx(caller.address, first, opts)]);
  console.log(`ledger ${ledger}\ncreate+init+post ${t1.sig} (slot ${t1.slot}, ${t1.cu} CUs for the whole tx)`);
  let acct = await fetchLedger(ledger);
  check(acct.owner === PROGRAM && acct.data.length === LEDGER_SIZE && acct.lamports === rent, "ledger account: owner, size, rent");
  let l = decodeLedger(acct.data);
  check(l.authority === caller.address && l.count === 1 && l.capacity === 64, "header: authority = caller, count 1, capacity 64");
  check(l.createdSlot === t1.slot && BigInt(l.createdUnixTimestamp) === t1.blockTime, "header: created slot/time = the tx's slot and block time");
  const e0 = l.entries[0];
  check(
    e0.market === "SOL" && e0.dir === "long" && e0.horizonSecs === 86_400 && e0.tpE6 === priceToE6(250) && e0.slE6 === priceToE6(190.5),
    "entry 0: market, dir, horizon, tp, sl",
  );
  check(Buffer.from(e0.noteSha256).equals(Buffer.from((await noteSha256("reclaim of 200, invalid under 190"))!)), "entry 0: note hash");
  check(e0.slot === t1.slot && BigInt(e0.unixTimestamp) === t1.blockTime, "entry 0: stamped with the Clock (tx slot, block time)");

  // 2. a second post, alone
  const t2 = await send(caller, [await buildPostIx(caller.address, { market: "BTC", dir: "short", horizonSecs: 3600 }, opts)]);
  console.log(`post ${t2.sig} (slot ${t2.slot}, ${t2.cu} CUs)`);
  acct = await fetchLedger(ledger);
  const before = l;
  l = decodeLedger(acct.data);
  check(l.count === 2 && l.entries[1].market === "BTC" && l.entries[1].dir === "short" && l.entries[1].tpE6 === BigInt(0), "entry 1 appended");
  check(json(l.entries[0]) === json(before.entries[0]) && l.createdSlot === before.createdSlot, "entry 0 and header unchanged");
  check(l.entries[1].slot === t2.slot && t2.slot > t1.slot, "entry 1: later slot");

  // 3. getProgramAccounts with ledgerFilters finds it
  const found = await rpc
    .getProgramAccounts(PROGRAM, { encoding: "base64", commitment: "confirmed", filters: ledgerFilters(caller.address) })
    .send();
  check(found.length === 1 && found[0].pubkey === ledger, "getProgramAccounts(ledgerFilters(caller)) -> this ledger");

  // 4. rejections (simulated)
  const call: PostArgs = { market: "ETH", dir: "long", horizonSecs: 60 };
  let err = await simulateErr(caller, [postIx(ledger, attacker.address, call, opts)], [attacker]);
  check(err.includes('{"Custom":2}'), `attacker signs a post to caller's ledger -> ${err}`);
  err = await simulateErr(caller, [initIx(ledger, caller.address, opts)]);
  check(err.includes("AccountAlreadyInitialized"), `re-init -> ${err}`);
  const fakeClock = postIx(ledger, caller.address, call, opts);
  err = await simulateErr(caller, [
    { ...fakeClock, accounts: [fakeClock.accounts![0], fakeClock.accounts![1], { address: attacker.address, role: AccountRole.READONLY }] },
  ]);
  check(err.includes("UnsupportedSysvar"), `fake Clock account -> ${err}`);
  const unsigned = postIx(ledger, caller.address, call, opts);
  err = await simulateErr(caller, [
    { ...unsigned, accounts: [unsigned.accounts![0], { address: attacker.address, role: AccountRole.READONLY }, unsigned.accounts![2]] },
  ]);
  check(err.includes("MissingRequiredSignature"), `authority not a signer -> ${err}`);
  acct = await fetchLedger(ledger);
  check(json(decodeLedger(acct.data)) === json(l), "ledger unchanged by the rejected transactions");

  console.log(`\nall end-to-end checks passed (create+init+post tx ${t1.cu} CUs, post tx ${t2.cu} CUs)`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
