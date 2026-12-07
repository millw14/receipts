// Solana RPC helpers (raw JSON-RPC) and v0 transaction assembly with @solana/kit.
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getTransactionSize,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
  type Instruction,
} from "@solana/kit";
import { cached, sleep } from "./cache";

export const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
export const TX_SIZE_LIMIT = 1232;

export class RpcError extends Error {
  constructor(
    message: string,
    public status = 502,
    public data?: unknown,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

let rpcId = 0;
export async function rpcCall<T>(method: string, params: unknown[], opts: { timeoutMs?: number; retries?: number } = {}): Promise<T> {
  const retries = opts.retries ?? 2;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(RPC_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
        cache: "no-store",
      });
      if ((res.status === 429 || res.status >= 500) && attempt <= retries) {
        await sleep(500 * attempt);
        continue;
      }
      const body = (await res.json()) as { result?: T; error?: { code: number; message: string; data?: unknown } };
      if (body.error) throw new RpcError(`RPC ${method}: ${body.error.message}`, 502, body.error.data);
      return body.result as T;
    } catch (e) {
      if (e instanceof RpcError) throw e;
      if (attempt <= retries) {
        await sleep(500 * attempt);
        continue;
      }
      throw new RpcError(`RPC ${method} failed: ${(e as Error)?.message ?? e}`, 503);
    }
  }
}

// ---------------------------------------------------------------- instructions

export function computeUnitLimitIx(units: number): Instruction {
  const data = new Uint8Array(5);
  data[0] = 2;
  new DataView(data.buffer).setUint32(1, Math.max(1, Math.min(1_400_000, Math.ceil(units))), true);
  return { programAddress: address(COMPUTE_BUDGET_PROGRAM), accounts: [], data };
}

export function computeUnitPriceIx(microLamports: number): Instruction {
  const data = new Uint8Array(9);
  data[0] = 3;
  new DataView(data.buffer).setBigUint64(1, BigInt(Math.max(0, Math.floor(microLamports))), true);
  return { programAddress: address(COMPUTE_BUDGET_PROGRAM), accounts: [], data };
}

/** SPL Memo v2 with `signer` as a required signer, so the memo is provably the signer's. */
export function memoIx(text: string, signer: string): Instruction {
  return {
    programAddress: address(MEMO_PROGRAM),
    accounts: [{ address: address(signer), role: AccountRole.READONLY_SIGNER }],
    data: new TextEncoder().encode(text),
  };
}

/** Instruction shape returned by Phoenix's server-side builders (`/v1/ix/*`, register). */
export interface ApiInstruction {
  programId: string;
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: number[];
}

export function fromApiInstruction(ix: ApiInstruction): Instruction {
  return {
    programAddress: address(ix.programId),
    accounts: ix.keys.map((k) => ({
      address: address(k.pubkey),
      role: k.isSigner
        ? k.isWritable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : k.isWritable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY,
    })),
    data: Uint8Array.from(ix.data),
  };
}

// ---------------------------------------------------------------- transactions

export interface LatestBlockhash {
  blockhash: string;
  lastValidBlockHeight: number;
}

export async function getLatestBlockhash(): Promise<LatestBlockhash> {
  const r = await rpcCall<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [
    { commitment: "confirmed" },
  ]);
  return r.value;
}

export interface BuiltTx {
  base64: string;
  size: number;
}

/** Compile an unsigned v0 transaction (all signature slots empty) to base64 wire format. */
export function compileV0(feePayer: string, ixs: Instruction[], bh: LatestBlockhash): BuiltTx {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(feePayer), m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: bh.blockhash as Blockhash, lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) },
        m,
      ),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const tx = compileTransaction(msg);
  return { base64: getBase64EncodedWireTransaction(tx), size: getTransactionSize(tx) };
}

export interface SimResult {
  err: unknown;
  logs: string[];
  unitsConsumed: number | null;
  /** lamports of the requested accounts after the simulated tx */
  postLamports?: (number | null)[];
}

export async function simulate(base64: string, opts: { accounts?: string[] } = {}): Promise<SimResult> {
  const cfg: Record<string, unknown> = {
    encoding: "base64",
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
  };
  if (opts.accounts?.length) cfg.accounts = { encoding: "base64", addresses: opts.accounts };
  const r = await rpcCall<{
    value: { err: unknown; logs: string[] | null; unitsConsumed?: number; accounts?: ({ lamports: number } | null)[] | null };
  }>("simulateTransaction", [base64, cfg], { timeoutMs: 20_000 });
  return {
    err: r.value.err,
    logs: r.value.logs ?? [],
    unitsConsumed: r.value.unitsConsumed ?? null,
    postLamports: r.value.accounts?.map((a) => (a ? a.lamports : null)),
  };
}

/** Human summary of a failed simulation: the last program error line from the logs. */
export function describeSimError(sim: SimResult): string {
  const err = JSON.stringify(sim.err);
  if (/AccountNotFound/.test(err)) return "Wallet has no SOL yet — fund it with a little SOL for network fees";
  if (/InsufficientFundsForFee|InsufficientFundsForRent/.test(err)) return "Not enough SOL in the wallet for fees/rent";
  const line = [...sim.logs].reverse().find((l) => /Error|error|failed|insufficient/i.test(l) && !/^Program \w+ (consumed|success)/.test(l));
  return line ? line.replace(/^Program log: /, "").slice(0, 240) : `Simulation failed: ${err.slice(0, 200)}`;
}

/** Recent priority fee level (µlamports/CU) for the given writable accounts, clamped. */
export async function priorityFee(accounts: string[] = []): Promise<number> {
  const min = Number(process.env.PRIORITY_FEE_MIN ?? 20_000);
  const max = Number(process.env.PRIORITY_FEE_MAX ?? 400_000);
  try {
    const r = await rpcCall<{ slot: number; prioritizationFee: number }[]>(
      "getRecentPrioritizationFees",
      [accounts.slice(0, 128)],
      { timeoutMs: 5_000, retries: 0 },
    );
    const fees = r.map((x) => x.prioritizationFee).sort((a, b) => a - b);
    const p75 = fees.length ? fees[Math.floor(fees.length * 0.75)] : 0;
    return Math.max(min, Math.min(max, p75));
  } catch {
    return min;
  }
}

export async function getBalanceLamports(pubkey: string): Promise<number> {
  const r = await rpcCall<{ value: number }>("getBalance", [pubkey, { commitment: "confirmed" }]);
  return r.value;
}

/** Rent-exempt minimum for `space` bytes on the configured cluster (cached 1 h). */
export function getMinimumBalanceForRentExemption(space: number): Promise<bigint> {
  return cached(`rent:${space}`, 3_600_000, async () => BigInt(await rpcCall<number>("getMinimumBalanceForRentExemption", [space])));
}

export async function getTokenBalance(owner: string, mint: string): Promise<number> {
  const r = await rpcCall<{
    value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[];
  }>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
  return r.value.reduce((a, v) => a + (v.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
}

export interface AccountData {
  lamports: number;
  owner: string;
  data: Uint8Array;
}

/** getMultipleAccounts (base64), ≤100 per call. Missing accounts come back as null. */
export async function getAccounts(addresses: string[]): Promise<(AccountData | null)[]> {
  const out: (AccountData | null)[] = [];
  for (let i = 0; i < addresses.length; i += 100) {
    const r = await rpcCall<{ value: ({ lamports: number; owner: string; data: [string, string] } | null)[] }>("getMultipleAccounts", [
      addresses.slice(i, i + 100),
      { encoding: "base64", commitment: "confirmed" },
    ]);
    for (const a of r.value) out.push(a ? { lamports: a.lamports, owner: a.owner, data: Uint8Array.from(Buffer.from(a.data[0], "base64")) } : null);
  }
  return out;
}

// ---------------------------------------------------------------- reading txs

export interface ParsedTx {
  slot: number;
  blockTime: number | null;
  err: unknown;
  feePayer: string;
  signers: string[];
  /** program ids of top-level instructions */
  programs: string[];
  /** SPL memo strings from top-level instructions, with their signer accounts */
  memos: { text: string; signers: string[] }[];
  /** top-level instructions (accounts as base58; data base58 for non-parsed programs) */
  ixs: { programId: string; accounts: string[]; data: string | null }[];
  logs: string[];
}

interface JsonParsedTx {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown; logMessages: string[] | null } | null;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean; writable: boolean }[];
      instructions: { programId: string; program?: string; parsed?: unknown; accounts?: string[]; data?: string }[];
    };
  };
}

/** getTransaction (jsonParsed, v0-aware). Returns null when the RPC doesn't have it (yet). */
export async function getParsedTx(sig: string, commitment: "confirmed" | "finalized" = "confirmed"): Promise<ParsedTx | null> {
  const r = await rpcCall<JsonParsedTx | null>("getTransaction", [
    sig,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment },
  ]);
  if (!r) return null;
  const keys = r.transaction.message.accountKeys;
  const memos: ParsedTx["memos"] = [];
  for (const ix of r.transaction.message.instructions) {
    if (ix.programId !== MEMO_PROGRAM) continue;
    // jsonParsed renders spl-memo data as a plain string
    const text = typeof ix.parsed === "string" ? ix.parsed : null;
    if (text != null) memos.push({ text, signers: ix.accounts ?? [] });
  }
  // Memo ixs parsed by some RPCs omit `accounts`; fall back to tx signers.
  const signers = keys.filter((k) => k.signer).map((k) => k.pubkey);
  for (const m of memos) if (!m.signers.length) m.signers = signers;
  return {
    slot: r.slot,
    blockTime: r.blockTime,
    err: r.meta?.err ?? null,
    feePayer: keys[0]?.pubkey,
    signers,
    programs: r.transaction.message.instructions.map((i) => i.programId),
    memos,
    ixs: r.transaction.message.instructions.map((i) => ({ programId: i.programId, accounts: i.accounts ?? [], data: i.data ?? null })),
    logs: r.meta?.logMessages ?? [],
  };
}

/** Poll for a transaction for up to `timeoutMs` (RPC nodes lag a little behind confirmation). */
export async function waitForParsedTx(sig: string, timeoutMs = 20_000): Promise<ParsedTx | null> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const tx = await getParsedTx(sig);
    if (tx || Date.now() > end) return tx;
    await sleep(1200);
  }
}

export interface SignatureInfo {
  signature: string;
  slot: number;
  err: unknown;
  memo: string | null;
  blockTime: number | null;
}

export async function getSignaturesForAddress(addr: string, opts: { before?: string; limit?: number } = {}): Promise<SignatureInfo[]> {
  return rpcCall<SignatureInfo[]>("getSignaturesForAddress", [
    addr,
    { limit: Math.min(1000, opts.limit ?? 1000), before: opts.before, commitment: "confirmed" },
  ]);
}

// ---------------------------------------------------------------- sending

export async function sendRawBase64(base64: string, skipPreflight = false): Promise<string> {
  return rpcCall<string>(
    "sendTransaction",
    [base64, { encoding: "base64", skipPreflight, preflightCommitment: "confirmed", maxRetries: 0 }],
    { retries: 0, timeoutMs: 20_000 },
  );
}

/**
 * Wait until `sig` is confirmed, re-broadcasting the signed tx every ~2 s, for at most
 * `timeoutMs` (45 s by default; the blockhash may outlive it). Returns {confirmed:false} on timeout.
 */
export async function confirmSignature(
  sig: string,
  opts: { rebroadcast?: string; timeoutMs?: number } = {},
): Promise<{ confirmed: boolean; err: unknown }> {
  const end = Date.now() + (opts.timeoutMs ?? 45_000);
  let lastSend = Date.now();
  while (Date.now() < end) {
    const r = await rpcCall<{ value: ({ confirmationStatus: string | null; err: unknown } | null)[] }>(
      "getSignatureStatuses",
      [[sig], { searchTransactionHistory: false }],
    ).catch(() => null);
    const st = r?.value?.[0];
    if (st) {
      if (st.err) return { confirmed: false, err: st.err };
      if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") return { confirmed: true, err: null };
    }
    if (opts.rebroadcast && Date.now() - lastSend > 2_000) {
      lastSend = Date.now();
      await sendRawBase64(opts.rebroadcast, true).catch(() => {});
    }
    await sleep(800);
  }
  return { confirmed: false, err: null };
}

export function isTooLarge(tx: BuiltTx) {
  return tx.size > TX_SIZE_LIMIT;
}
