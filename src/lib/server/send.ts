// Relay for wallet-signed transactions (POST /api/send).
// Only relays transactions that belong to Receipts flows (RCPT1 memo, Phoenix, Flight).
// Onboarding txs still missing Phoenix's onboarder signature go to Phoenix's send-register-ixs,
// which co-signs and lands them; everything else is broadcast via our RPC and rebroadcast every ~2 s
// for a fixed 45 s window (solana.ts confirmSignature), not until the blockhash expires. A tx still
// unconfirmed when the window closes answers 504 with its signature, though it may yet land.
import { getBase58Decoder, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { PROGRAM_ID } from "@/lib/ledger";
import type { SendResponse } from "@/lib/types";
import { EMBER_PROGRAM, FLIGHT_PROGRAM, PHOENIX_PROGRAM } from "./flight";
import { badRequest, HttpError } from "./http";
import { MEMO_PREFIX } from "./memo";
import { phx } from "./phoenix";
import { COMPUTE_BUDGET_PROGRAM, confirmSignature, MEMO_PROGRAM, RpcError, rpcCall, sendRawBase64 } from "./solana";
import { ONBOARD_MAX_POSITIONS } from "./take";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PEnBqCXEpPxuEb";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
/**
 * Lighthouse, the assertion program Phantom and Solflare add to a transaction when they sign
 * it (it checks account state after the other instructions and fails the transaction if it
 * changed unexpectedly; it moves nothing). Without it in the list, a call signed in Solflare
 * was refused here with "unexpected program L2TExM…" (2026-12-07).
 */
export const LIGHTHOUSE_PROGRAM = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";

export interface DecodedTx {
  feePayer: string;
  sig: string;
  programs: string[];
  /** signer addresses whose signature slot is still empty */
  unsigned: string[];
  hasRcptMemo: boolean;
}

export function decodeWireTx(base64: string): DecodedTx {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(getBase64Encoder().encode(base64));
  } catch {
    throw badRequest("tx must be base64");
  }
  let tx: ReturnType<ReturnType<typeof getTransactionDecoder>["decode"]>;
  let msg: ReturnType<ReturnType<typeof getCompiledTransactionMessageDecoder>["decode"]>;
  try {
    tx = getTransactionDecoder().decode(bytes);
    msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  } catch {
    throw badRequest("Not a valid Solana transaction");
  }
  if (!("instructions" in msg)) throw badRequest("Unsupported transaction version");
  const keys = msg.staticAccounts.map(String);
  const feePayer = keys[0];
  const sigs = tx.signatures as Record<string, Uint8Array | null>;
  const isEmpty = (s: Uint8Array | null | undefined) => !s || s.every((b) => b === 0);
  const unsigned = Object.entries(sigs)
    .filter(([, s]) => isEmpty(s))
    .map(([k]) => k);
  const feeSig = sigs[feePayer];
  const sig = feeSig && !isEmpty(feeSig) ? getBase58Decoder().decode(feeSig) : "";
  const programs: string[] = [];
  let hasRcptMemo = false;
  for (const ix of msg.instructions) {
    const pid = keys[ix.programAddressIndex];
    if (!pid) continue;
    programs.push(pid);
    if (pid === MEMO_PROGRAM && ix.data) {
      const text = new TextDecoder().decode(ix.data as Uint8Array);
      if (text.startsWith(MEMO_PREFIX)) hasRcptMemo = true;
    }
  }
  return { feePayer, sig, programs, unsigned, hasRcptMemo };
}

const ALLOWED = new Set([
  COMPUTE_BUDGET_PROGRAM,
  MEMO_PROGRAM,
  PHOENIX_PROGRAM,
  FLIGHT_PROGRAM,
  EMBER_PROGRAM,
  SYSTEM_PROGRAM,
  TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  ATA_PROGRAM,
  LIGHTHOUSE_PROGRAM,
  ...(PROGRAM_ID ? [PROGRAM_ID as string] : []),
]);

/** Pull a readable reason out of a preflight failure. */
function preflightMessage(e: RpcError): string {
  const data = e.data as { logs?: string[]; err?: unknown } | undefined;
  const logs = data?.logs ?? [];
  const line = [...logs].reverse().find((l) => /Error|error|failed|insufficient/i.test(l) && !/consumed/.test(l));
  if (/AccountNotFound|InsufficientFundsForFee/.test(JSON.stringify(data?.err ?? e.message))) return "Not enough SOL in the wallet for network fees";
  if (/Blockhash not found|BlockhashNotFound/i.test(e.message)) return "The transaction expired before it was sent — please try again";
  return (line ?? e.message).replace(/^Program log: /, "").replace(/^RPC sendTransaction: /, "").slice(0, 240);
}

async function alreadyLanded(sig: string): Promise<{ landed: boolean; err: unknown }> {
  const r = await rpcCall<{ value: ({ confirmationStatus: string | null; err: unknown } | null)[] }>("getSignatureStatuses", [
    [sig],
    { searchTransactionHistory: true },
  ]).catch(() => null);
  const st = r?.value?.[0];
  return { landed: !!st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized"), err: st?.err ?? null };
}

export async function relayTx(base64: string): Promise<SendResponse> {
  const d = decodeWireTx(base64);
  if (!d.feePayer) throw badRequest("Transaction has no fee payer");
  const foreign = d.programs.filter((p) => !ALLOWED.has(p));
  if (foreign.length) throw badRequest(`Refusing to relay: unexpected program ${foreign[0]}`);
  const ours = d.hasRcptMemo || d.programs.includes(PHOENIX_PROGRAM) || d.programs.includes(FLIGHT_PROGRAM);
  if (!ours) throw badRequest("Refusing to relay: not a Receipts transaction");
  if (d.unsigned.includes(d.feePayer)) throw badRequest("Transaction is not signed by its fee payer");

  if (d.unsigned.length) {
    // Phoenix onboarding: the onboarder's signature is added by Phoenix's API, which also sends it.
    if (!d.programs.includes(PHOENIX_PROGRAM)) throw badRequest("Transaction is missing signatures");
    const r = await phx<{ signature: string }>("/v1/exchange/send-register-ixs", {
      method: "POST",
      retries: 0,
      timeoutMs: 30_000,
      body: {
        transaction: base64,
        traderAuthority: d.feePayer,
        txFeePayer: d.feePayer,
        maxPositions: ONBOARD_MAX_POSITIONS,
        traderPdaIndex: 0,
        traderSubaccountIndex: 0,
      },
    });
    const c = await confirmSignature(r.signature, { timeoutMs: 45_000 });
    if (c.err) throw new HttpError(422, `Onboarding failed on-chain: ${JSON.stringify(c.err).slice(0, 160)}`);
    if (!c.confirmed) throw new HttpError(504, "Onboarding sent but not confirmed yet — check again in a moment");
    return { sig: r.signature, confirmed: true, via: "phoenix" };
  }

  try {
    await sendRawBase64(base64, false);
  } catch (e) {
    if (!(e instanceof RpcError)) throw e;
    // A retry of something that already landed is a success, not an error.
    const prior = await alreadyLanded(d.sig);
    if (prior.landed && !prior.err) return { sig: d.sig, confirmed: true, via: "rpc" };
    throw new HttpError(422, preflightMessage(e));
  }
  const c = await confirmSignature(d.sig, { rebroadcast: base64, timeoutMs: 45_000 });
  if (c.err) throw new HttpError(422, `Transaction failed: ${JSON.stringify(c.err).slice(0, 160)}`);
  if (!c.confirmed) throw new HttpError(504, `Sent but not confirmed within 45 s (signature ${d.sig})`);
  return { sig: d.sig, confirmed: true, via: "rpc" };
}
