import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { address, getAddressEncoder, AccountRole } from "@solana/kit";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  CLOCK_SYSVAR_ID,
  ENTRY_SIZE,
  HEADER_SIZE,
  LEDGER_CAPACITY,
  LEDGER_RENT_LAMPORTS,
  LEDGER_SEED,
  LEDGER_SIZE,
  POST_DATA_LEN,
  buildCreateLedgerIxs,
  buildPostIx,
  decodeLedger,
  decodePostData,
  e6ToPrice,
  encodePostData,
  ledgerAddress,
  ledgerSeed,
  noteSha256,
  priceToE6,
  toHex,
  type PostArgs,
} from "./ledger";

const PROGRAM = address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"); // any valid id
const CALLER = address("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM");
const opts = { programId: PROGRAM };

// A direct transcription of the Lean program's Init/Post effects on the account bytes, used to
// produce ledgers for the decoder. (The LiteSVM test checks the real program against the same layout.)
function initLedger(authority: string, clock: { slot: bigint; unixTs: bigint }): Uint8Array {
  const d = new Uint8Array(LEDGER_SIZE);
  const v = new DataView(d.buffer);
  d.set([0x52, 0x43, 0x50, 0x54, 1], 0); // "RCPT", version 1
  d.set(getAddressEncoder().encode(address(authority)), 8);
  v.setBigUint64(40, BigInt(0), true);
  v.setBigUint64(48, BigInt(LEDGER_CAPACITY), true);
  v.setBigInt64(56, clock.unixTs, true);
  v.setBigUint64(64, clock.slot, true);
  return d;
}
function post(d: Uint8Array, data: Uint8Array, clock: { slot: bigint; unixTs: bigint }) {
  const v = new DataView(d.buffer);
  const count = Number(v.getBigUint64(40, true));
  const e = HEADER_SIZE + count * ENTRY_SIZE;
  v.setBigInt64(e, clock.unixTs, true);
  v.setBigUint64(e + 8, clock.slot, true);
  d.set(data.subarray(1, 73), e + 16);
  v.setBigUint64(40, BigInt(count + 1), true);
}

describe("layout", () => {
  it("sizes and rent", () => {
    expect(LEDGER_SIZE).toBe(5704);
    expect(HEADER_SIZE + LEDGER_CAPACITY * ENTRY_SIZE).toBe(LEDGER_SIZE);
    expect(LEDGER_RENT_LAMPORTS).toBe(BigInt(29_626_560)); // `solana rent 5704 --url mainnet-beta`, Dec 2026
    expect(POST_DATA_LEN).toBe(1 + 72);
  });
});

describe("addresses", () => {
  it("ledgerAddress matches createWithSeed (sha256(base || seed || owner))", async () => {
    const got = await ledgerAddress(CALLER, opts);
    const web3 = await PublicKey.createWithSeed(new PublicKey(CALLER), LEDGER_SEED, new PublicKey(PROGRAM));
    expect(got).toBe(web3.toBase58());
    const manual = createHash("sha256")
      .update(new PublicKey(CALLER).toBytes())
      .update(LEDGER_SEED)
      .update(new PublicKey(PROGRAM).toBytes())
      .digest();
    expect(got).toBe(new PublicKey(manual).toBase58());
  });
  it("pages use distinct seeds", async () => {
    expect(ledgerSeed(0)).toBe("rcpt-ledger-v1");
    expect(ledgerSeed(3)).toBe("rcpt-ledger-v1-3");
    const a = await ledgerAddress(CALLER, opts);
    const b = await ledgerAddress(CALLER, { ...opts, page: 1 });
    expect(a).not.toBe(b);
  });
});

describe("instructions", () => {
  it("create + init: system CreateAccountWithSeed bytes match web3.js", async () => {
    const { ledger, ixs } = await buildCreateLedgerIxs(CALLER, { ...opts, lamports: BigInt(123_456) });
    expect(ixs).toHaveLength(2);
    const ref = SystemProgram.createAccountWithSeed({
      fromPubkey: new PublicKey(CALLER),
      newAccountPubkey: new PublicKey(ledger),
      basePubkey: new PublicKey(CALLER),
      seed: LEDGER_SEED,
      lamports: 123_456,
      space: LEDGER_SIZE,
      programId: new PublicKey(PROGRAM),
    });
    expect(toHex(ixs[0].data as Uint8Array)).toBe(toHex(new Uint8Array(ref.data)));
    expect(ixs[0].accounts?.map((a) => a.address)).toEqual(ref.keys.map((k) => k.pubkey.toBase58()));
    expect(ixs[0].accounts?.[0].role).toBe(AccountRole.WRITABLE_SIGNER);

    const init = ixs[1];
    expect(init.programAddress).toBe(PROGRAM);
    expect(Array.from(init.data as Uint8Array)).toEqual([0]);
    expect(init.accounts).toEqual([
      { address: ledger, role: AccountRole.WRITABLE },
      { address: CALLER, role: AccountRole.READONLY_SIGNER },
      { address: CLOCK_SYSVAR_ID, role: AccountRole.READONLY },
    ]);
  });

  it("post data layout", async () => {
    const note = await noteSha256("breakout above 200, invalidated below 180");
    const call: PostArgs = {
      market: "SOL",
      dir: "short",
      tpE6: priceToE6(180.5),
      slE6: priceToE6(212.25),
      horizonSecs: 86_400,
      noteSha256: note,
    };
    const ix = await buildPostIx(CALLER, call, opts);
    const d = ix.data as Uint8Array;
    expect(d.length).toBe(73);
    expect(d[0]).toBe(1);
    expect(Array.from(d.subarray(1, 17))).toEqual([0x53, 0x4f, 0x4c, ...new Array(13).fill(0)]);
    expect(Array.from(d.subarray(17, 25))).toEqual([1, 0, 0, 0, 0x80, 0x51, 0x01, 0x00]); // dir, pad, 86400
    const v = new DataView(d.buffer);
    expect(v.getBigUint64(25, true)).toBe(BigInt(180_500_000));
    expect(v.getBigUint64(33, true)).toBe(BigInt(212_250_000));
    expect(toHex(d.subarray(41, 73))).toBe(
      createHash("sha256").update("breakout above 200, invalidated below 180").digest("hex"),
    );
    expect(ix.accounts?.[0].address).toBe(await ledgerAddress(CALLER, opts));
    expect(decodePostData(d)).toMatchObject({ market: "SOL", dir: "short", horizonSecs: 86_400 });
  });

  it("rejects what the program would reject", () => {
    const ok: PostArgs = { market: "BTC", dir: "long", horizonSecs: 3600 };
    expect(() => encodePostData({ ...ok, market: "" })).toThrow();
    expect(() => encodePostData({ ...ok, market: "A".repeat(17) })).toThrow();
    expect(() => encodePostData({ ...ok, horizonSecs: 0 })).toThrow();
    expect(() => encodePostData({ ...ok, dir: "up" as never })).toThrow();
    expect(() => encodePostData({ ...ok, noteSha256: new Uint8Array(31) })).toThrow();
    expect(encodePostData({ ...ok, market: "A".repeat(16) }).length).toBe(73);
  });
});

describe("decodeLedger", () => {
  it("decodes header and entries in order", async () => {
    const d = initLedger(CALLER, { slot: BigInt(1000), unixTs: BigInt(1_764_000_000) });
    const calls: PostArgs[] = [
      { market: "SOL", dir: "long", tpE6: priceToE6(250), slE6: priceToE6(190), horizonSecs: 4 * 3600 },
      { market: "NVDA", dir: "short", horizonSecs: 7 * 86400, noteSha256: await noteSha256("earnings") },
      { market: "XAU-PERP-LONGEST", dir: "long", horizonSecs: 1 },
    ];
    calls.forEach((c, i) =>
      post(d, encodePostData(c), { slot: BigInt(2000 + i), unixTs: BigInt(1_764_000_400 + i) }),
    );
    const l = decodeLedger(d);
    expect(l.authority).toBe(CALLER);
    expect(l.count).toBe(3);
    expect(l.capacity).toBe(64);
    expect(l.createdSlot).toBe(BigInt(1000));
    expect(l.createdUnixTimestamp).toBe(1_764_000_000);
    expect(l.entries.map((e) => [e.index, e.market, e.dir, e.horizonSecs, Number(e.slot), e.unixTimestamp])).toEqual([
      [0, "SOL", "long", 14400, 2000, 1_764_000_400],
      [1, "NVDA", "short", 604800, 2001, 1_764_000_401],
      [2, "XAU-PERP-LONGEST", "long", 1, 2002, 1_764_000_402],
    ]);
    expect(e6ToPrice(l.entries[0].tpE6)).toBe(250);
    expect(e6ToPrice(l.entries[1].tpE6)).toBeNull();
    expect(toHex(l.entries[1].noteSha256)).toBe(createHash("sha256").update("earnings").digest("hex"));
  });

  it("rejects uninitialized accounts", () => {
    expect(() => decodeLedger(new Uint8Array(LEDGER_SIZE))).toThrow(/magic/);
    expect(() => decodeLedger(new Uint8Array(10))).toThrow();
  });
});
