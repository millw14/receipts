// Client for the Receipts on-chain ledger program (programs/receipts-ledger).
//
// The program is written in Lean 4, compiled to sBPF v3 with lean-svm, and its handlers carry
// machine-checked proofs (see programs/receipts-ledger/README.md). One ledger account per caller
// holds up to LEDGER_CAPACITY calls. `Post` stamps each call with the Clock sysvar's slot and
// unix timestamp; no instruction edits or deletes an entry, and the account can't be closed.
//
// Byte layout (all integers little-endian). Source of truth: programs/receipts-ledger/Receipts/Ledger.lean.
//
//   Ledger account (LEDGER_SIZE = 5704 bytes, owned by the program)
//     [0..4)    magic "RCPT"        [4] version = 1        [5..8) zero
//     [8..40)   authority pubkey (the caller who signed Init)
//     [40..48)  count u64           [48..56) capacity u64 (= 64)
//     [56..64)  created unix_timestamp i64   [64..72) created slot u64   (Clock sysvar at Init)
//     [72..)    entries, ENTRY_SIZE = 88 bytes each:
//       [0..8)   unix_timestamp i64 (Clock sysvar at Post)   [8..16) slot u64 (Clock sysvar at Post)
//       [16..32) market, ASCII, zero-padded                   [32] dir (0 long, 1 short)  [33..36) zero
//       [36..40) horizon_secs u32   [40..48) tp_e6 u64 (0 = none)   [48..56) sl_e6 u64 (0 = none)
//       [56..88) sha256 of the note, UTF-8 (all zero = no note)
//
//   Instructions (first data byte is the opcode). Accounts for both:
//     [0] ledger (writable)  [1] authority (signer)  [2] Clock sysvar
//     0 Init  data: [0]
//     1 Post  data: [1] market[16] dir u8, 3 zero bytes, horizon_secs u32, tp_e6 u64, sl_e6 u64,
//                   note_sha256[32]   (73 bytes; bytes 1..73 are copied verbatim into entry[16..88))
//
// Dependency-light on purpose: only @solana/kit address/instruction primitives.
// (No bigint literals: tsconfig targets ES2017.)

import {
  AccountRole,
  address,
  createAddressWithSeed,
  getAddressDecoder,
  getAddressEncoder,
  type Address,
  type Base58EncodedBytes,
  type GetProgramAccountsDatasizeFilter,
  type GetProgramAccountsMemcmpFilter,
  type Instruction,
} from "@solana/kit";
import type { Dir } from "./types";

// ---------------------------------------------------------------------------------------------
// Constants (must match Receipts/Ledger.lean)

export const SYSTEM_PROGRAM_ID = address("11111111111111111111111111111111");
export const CLOCK_SYSVAR_ID = address("SysvarC1ock11111111111111111111111111111111");

/** Seed for createAccountWithSeed(base = caller, owner = program). Page n > 0 appends `-n`. */
export const LEDGER_SEED = "rcpt-ledger-v1";
export const LEDGER_MAGIC = "RCPT";
export const LEDGER_VERSION = 1;
export const HEADER_SIZE = 72;
export const ENTRY_SIZE = 88;
export const LEDGER_CAPACITY = 64;
export const LEDGER_SIZE = HEADER_SIZE + LEDGER_CAPACITY * ENTRY_SIZE; // 5704
export const MARKET_LEN = 16;
export const POST_DATA_LEN = 73;

export const IX_INIT = 0;
export const IX_POST = 1;

/** Byte offsets inside the ledger account. */
export const HEADER_OFFSETS = {
  magic: 0,
  version: 4,
  authority: 8,
  count: 40,
  capacity: 48,
  createdUnixTimestamp: 56,
  createdSlot: 64,
} as const;

/** Byte offsets inside one entry. */
export const ENTRY_OFFSETS = {
  unixTimestamp: 0,
  slot: 8,
  market: 16,
  dir: 32,
  horizonSecs: 36,
  tpE6: 40,
  slE6: 48,
  noteSha256: 56,
} as const;

/** Custom program errors (`custom program error: 0x1` etc.). Standard ProgramErrors are used too:
 *  MissingRequiredSignature (authority didn't sign), IllegalOwner (ledger not owned by the program),
 *  InvalidAccountData (wrong size / not writable / duplicate account), AccountAlreadyInitialized,
 *  UninitializedAccount, UnsupportedSysvar (account [2] is not the Clock sysvar),
 *  InvalidInstructionData. */
export const LEDGER_ERRORS: Record<number, string> = {
  1: "LedgerFull: this ledger already holds 64 calls; post to the next page",
  2: "NotAuthority: the signer is not this ledger's authority",
  3: "InvalidCall: market empty, dir not 0/1, padding not zero, or horizon 0",
};

/** Rent-exempt minimum for one ledger page on mainnet-beta, checked Dec 2026 with `solana rent 5704`:
 *  (128 + 5704) bytes × 5080 lamports = 29_626_560 lamports ≈ 0.0296 SOL. Devnet charges about half
 *  (15_017_400). Rent parameters can change, so when you have an RPC prefer
 *  getMinimumBalanceForRentExemption(BigInt(LEDGER_SIZE)) and pass it as `lamports`. Overpaying is
 *  harmless (the surplus stays in the ledger account); underpaying makes the create instruction fail. */
export const LEDGER_RENT_LAMPORTS = BigInt((128 + LEDGER_SIZE) * 5080); // 29_626_560 ≈ 0.0296 SOL

const ZERO = BigInt(0);
const U64_MAX = BigInt("18446744073709551615");
const U32_MAX = 0xffffffff;

// ---------------------------------------------------------------------------------------------
// Program id

/** Program id from NEXT_PUBLIC_RECEIPTS_PROGRAM_ID, or null when unset. */
export const PROGRAM_ID: Address | null = process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID
  ? address(process.env.NEXT_PUBLIC_RECEIPTS_PROGRAM_ID)
  : null;

export function programId(override?: Address): Address {
  const id = override ?? PROGRAM_ID;
  if (!id) throw new Error("NEXT_PUBLIC_RECEIPTS_PROGRAM_ID is not set");
  return id;
}

// ---------------------------------------------------------------------------------------------
// Addresses

export function ledgerSeed(page = 0): string {
  if (!Number.isInteger(page) || page < 0) throw new Error(`bad ledger page ${page}`);
  return page === 0 ? LEDGER_SEED : `${LEDGER_SEED}-${page}`;
}

export interface LedgerOpts {
  /** Ledger page: each holds LEDGER_CAPACITY calls; page 0 is the default. */
  page?: number;
  /** Override PROGRAM_ID (tests, devnet vs mainnet). */
  programId?: Address;
}

/** The caller's ledger address: createWithSeed(base = caller, seed, owner = program). */
export function ledgerAddress(caller: Address, opts: LedgerOpts = {}): Promise<Address> {
  return createAddressWithSeed({
    baseAddress: caller,
    programAddress: programId(opts.programId),
    seed: ledgerSeed(opts.page ?? 0),
  });
}

/** getProgramAccounts filters for every ledger whose authority is `authority` (all pages, and any
 *  ledger created at a non-standard address — the program doesn't care where a ledger lives). */
export function ledgerFilters(authority: Address): [GetProgramAccountsDatasizeFilter, GetProgramAccountsMemcmpFilter] {
  return [
    { dataSize: BigInt(LEDGER_SIZE) },
    {
      memcmp: {
        offset: BigInt(HEADER_OFFSETS.authority),
        bytes: authority as string as Base58EncodedBytes, // an address is its own base58 encoding
        encoding: "base58",
      },
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Instructions

function ledgerAccounts(ledger: Address, caller: Address) {
  return [
    { address: ledger, role: AccountRole.WRITABLE },
    { address: caller, role: AccountRole.READONLY_SIGNER },
    { address: CLOCK_SYSVAR_ID, role: AccountRole.READONLY },
  ] as const;
}

/** SystemProgram::CreateAccountWithSeed with base = funder = `caller`. */
export function createAccountWithSeedIx(args: {
  caller: Address;
  newAccount: Address;
  seed: string;
  lamports: bigint;
  space: number;
  owner: Address;
}): Instruction {
  const seed = new TextEncoder().encode(args.seed);
  if (seed.length > 32) throw new Error("seed longer than 32 bytes");
  const enc = getAddressEncoder();
  const data = new Uint8Array(4 + 32 + 8 + seed.length + 8 + 8 + 32);
  const v = new DataView(data.buffer);
  let o = 0;
  v.setUint32(o, 3, true); o += 4; // SystemInstruction::CreateAccountWithSeed
  data.set(enc.encode(args.caller), o); o += 32; // base
  v.setBigUint64(o, BigInt(seed.length), true); o += 8; // seed: bincode String
  data.set(seed, o); o += seed.length;
  v.setBigUint64(o, args.lamports, true); o += 8;
  v.setBigUint64(o, BigInt(args.space), true); o += 8;
  data.set(enc.encode(args.owner), o);
  return {
    programAddress: SYSTEM_PROGRAM_ID,
    accounts: [
      { address: args.caller, role: AccountRole.WRITABLE_SIGNER }, // funder and base
      { address: args.newAccount, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

export function initIx(ledger: Address, caller: Address, opts: LedgerOpts = {}): Instruction {
  return {
    programAddress: programId(opts.programId),
    accounts: ledgerAccounts(ledger, caller),
    data: new Uint8Array([IX_INIT]),
  };
}

/** Create + Init in one transaction (both signed by the caller, who pays the rent). */
export async function buildCreateLedgerIxs(
  caller: Address,
  opts: LedgerOpts & { lamports?: bigint } = {},
): Promise<{ ledger: Address; ixs: Instruction[] }> {
  const pid = programId(opts.programId);
  const ledger = await ledgerAddress(caller, { ...opts, programId: pid });
  return {
    ledger,
    ixs: [
      createAccountWithSeedIx({
        caller,
        newAccount: ledger,
        seed: ledgerSeed(opts.page ?? 0),
        lamports: opts.lamports ?? LEDGER_RENT_LAMPORTS,
        space: LEDGER_SIZE,
        owner: pid,
      }),
      initIx(ledger, caller, { programId: pid }),
    ],
  };
}

export interface PostArgs {
  /** Phoenix symbol, ASCII, 1..16 bytes (e.g. "SOL"). */
  market: string;
  dir: Dir;
  /** Take-profit price × 1e6; 0 or null = none. See priceToE6. */
  tpE6?: bigint | null;
  /** Stop-loss price × 1e6; 0 or null = none. */
  slE6?: bigint | null;
  horizonSecs: number;
  /** sha256 of the note's UTF-8 bytes (see noteSha256); null = no note. */
  noteSha256?: Uint8Array | null;
}

/** The 73-byte Post instruction data. Throws on anything the program would reject. */
export function encodePostData(call: PostArgs): Uint8Array {
  const market = new TextEncoder().encode(call.market);
  if (market.length < 1 || market.length > MARKET_LEN || market.some((b) => b < 0x21 || b > 0x7e)) {
    throw new Error(`market must be 1..${MARKET_LEN} printable ASCII bytes`);
  }
  if (call.dir !== "long" && call.dir !== "short") throw new Error("dir must be long or short");
  if (!Number.isInteger(call.horizonSecs) || call.horizonSecs < 1 || call.horizonSecs > U32_MAX) {
    throw new Error("horizonSecs must be an integer in 1..2^32-1");
  }
  const tp = call.tpE6 ?? ZERO;
  const sl = call.slE6 ?? ZERO;
  for (const [k, x] of [["tpE6", tp], ["slE6", sl]] as const) {
    if (x < ZERO || x > U64_MAX) throw new Error(`${k} out of u64 range`);
  }
  const note = call.noteSha256 ?? new Uint8Array(32);
  if (note.length !== 32) throw new Error("noteSha256 must be 32 bytes");

  const data = new Uint8Array(POST_DATA_LEN);
  const v = new DataView(data.buffer);
  data[0] = IX_POST;
  data.set(market, 1); // [1..17), zero-padded
  data[17] = call.dir === "long" ? 0 : 1; // [18..21) stay zero
  v.setUint32(21, call.horizonSecs, true);
  v.setBigUint64(25, tp, true);
  v.setBigUint64(33, sl, true);
  data.set(note, 41);
  return data;
}

/** Post one call to a known ledger address (sync). */
export function postIx(ledger: Address, caller: Address, call: PostArgs, opts: LedgerOpts = {}): Instruction {
  return {
    programAddress: programId(opts.programId),
    accounts: ledgerAccounts(ledger, caller),
    data: encodePostData(call),
  };
}

/** Post one call to the caller's ledger (page 0 unless opts.page). */
export async function buildPostIx(caller: Address, call: PostArgs, opts: LedgerOpts = {}): Promise<Instruction> {
  const ledger = await ledgerAddress(caller, opts);
  return postIx(ledger, caller, call, opts);
}

// ---------------------------------------------------------------------------------------------
// Decoding

export interface LedgerEntry {
  index: number;
  /** Clock sysvar unix_timestamp (seconds) when the call was posted. */
  unixTimestamp: number;
  /** Clock sysvar slot when the call was posted. */
  slot: bigint;
  market: string;
  dir: Dir;
  horizonSecs: number;
  /** 0n = none */
  tpE6: bigint;
  /** 0n = none */
  slE6: bigint;
  /** all-zero = no note */
  noteSha256: Uint8Array;
}

export interface Ledger {
  version: number;
  authority: Address;
  count: number;
  capacity: number;
  createdUnixTimestamp: number;
  createdSlot: bigint;
  entries: LedgerEntry[];
}

function readMarket(bytes: Uint8Array): string {
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return new TextDecoder().decode(bytes.subarray(0, end));
}

/** Decode the call fields shared by an entry's bytes [16..88) and Post data bytes [1..73). */
function decodeCallFields(b: Uint8Array, o: number) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    market: readMarket(b.subarray(o, o + MARKET_LEN)),
    dir: (b[o + 16] === 0 ? "long" : "short") as Dir,
    horizonSecs: v.getUint32(o + 20, true),
    tpE6: v.getBigUint64(o + 24, true),
    slE6: v.getBigUint64(o + 32, true),
    noteSha256: b.slice(o + 40, o + 72),
  };
}

export function decodeEntry(data: Uint8Array, index: number): LedgerEntry {
  const o = HEADER_SIZE + index * ENTRY_SIZE;
  if (data.length < o + ENTRY_SIZE) throw new Error(`ledger too short for entry ${index}`);
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    index,
    unixTimestamp: Number(v.getBigInt64(o + ENTRY_OFFSETS.unixTimestamp, true)),
    slot: v.getBigUint64(o + ENTRY_OFFSETS.slot, true),
    ...decodeCallFields(data, o + ENTRY_OFFSETS.market),
  };
}

/** Decode a ledger account's data. Throws if it isn't an initialized v1 ledger. */
export function decodeLedger(data: Uint8Array): Ledger {
  if (data.length < HEADER_SIZE) throw new Error("not a ledger: too short");
  const magic = new TextDecoder().decode(data.subarray(0, 4));
  if (magic !== LEDGER_MAGIC) throw new Error("not a ledger: bad magic (uninitialized?)");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const version = data[HEADER_OFFSETS.version];
  if (version !== LEDGER_VERSION) throw new Error(`unsupported ledger version ${version}`);
  const count = Number(v.getBigUint64(HEADER_OFFSETS.count, true));
  const capacity = Number(v.getBigUint64(HEADER_OFFSETS.capacity, true));
  const n = Math.min(count, capacity, Math.floor((data.length - HEADER_SIZE) / ENTRY_SIZE));
  const entries: LedgerEntry[] = [];
  for (let i = 0; i < n; i++) entries.push(decodeEntry(data, i));
  return {
    version,
    authority: getAddressDecoder().decode(data.subarray(HEADER_OFFSETS.authority, HEADER_OFFSETS.authority + 32)),
    count,
    capacity,
    createdUnixTimestamp: Number(v.getBigInt64(HEADER_OFFSETS.createdUnixTimestamp, true)),
    createdSlot: v.getBigUint64(HEADER_OFFSETS.createdSlot, true),
    entries,
  };
}

/** Decode Post instruction data (e.g. from a transaction you are indexing). Null if it isn't one. */
export function decodePostData(data: Uint8Array) {
  if (data.length < POST_DATA_LEN || data[0] !== IX_POST) return null;
  return decodeCallFields(data, 1);
}

// ---------------------------------------------------------------------------------------------
// Helpers

/** Price → integer micro-units (6 decimals), rounded. null/0 → 0n (none). */
export function priceToE6(price: number | null | undefined): bigint {
  if (price == null || price === 0) return ZERO;
  if (!Number.isFinite(price) || price < 0) throw new Error(`bad price ${price}`);
  return BigInt(Math.round(price * 1e6));
}

/** Integer micro-units → price; 0n → null (none). */
export function e6ToPrice(x: bigint): number | null {
  return x === ZERO ? null : Number(x) / 1e6;
}

/** sha256 of the note's UTF-8 bytes; null for an empty note. Publish the note itself off-chain
 *  (or in a Memo in the same transaction) so anyone can check it against the ledger. */
export async function noteSha256(note: string | null | undefined): Promise<Uint8Array | null> {
  if (!note) return null;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(note));
  return new Uint8Array(digest);
}

export function isZeroHash(h: Uint8Array): boolean {
  return h.every((b) => b === 0);
}

export function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
