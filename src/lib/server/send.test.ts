import { generateKeyPairSigner } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { address } from "@solana/kit";
import { decodeWireTx, LIGHTHOUSE_PROGRAM, relayTx } from "./send";
import { compileV0, computeUnitPriceIx, memoIx } from "./solana";

const BH = { blockhash: "4uQeVj5tqViQh7yWWGStvkEG1Zmhx6uasJtWCJziofM", lastValidBlockHeight: 1 };

describe("relay guard", () => {
  it("decodes fee payer, programs and missing signatures", async () => {
    const payer = (await generateKeyPairSigner()).address;
    const tx = compileV0(payer, [computeUnitPriceIx(1), memoIx('RCPT1 {"take":"5h3Kx9aQ2mPz"}', payer)], BH);
    const d = decodeWireTx(tx.base64);
    expect(d.feePayer).toBe(payer);
    expect(d.hasRcptMemo).toBe(true);
    expect(d.unsigned).toEqual([payer]);
    expect(d.programs).toContain("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
  });

  it("refuses unsigned, foreign and unrelated transactions before touching the network", async () => {
    const payer = (await generateKeyPairSigner()).address;
    const unsigned = compileV0(payer, [memoIx('RCPT1 {"take":"5h3Kx9aQ2mPz"}', payer)], BH);
    await expect(relayTx(unsigned.base64)).rejects.toThrow(/not signed/);
    const plain = compileV0(payer, [memoIx("gm", payer)], BH);
    await expect(relayTx(plain.base64)).rejects.toThrow(/not a Receipts transaction/);
    await expect(relayTx("not base64!!")).rejects.toThrow();
  });

  it("passes the wallet's Lighthouse assertions and still refuses any other foreign program", async () => {
    const payer = (await generateKeyPairSigner()).address;
    const memo = memoIx('RCPT1 {"m":"SOL"}', payer);
    const lighthouse = { programAddress: address(LIGHTHOUSE_PROGRAM), accounts: [], data: new Uint8Array([1, 2, 3]) };
    // Unsigned on purpose: the signature check runs AFTER the program check, so reaching it
    // proves Lighthouse passed the allowlist without touching the network.
    const withLh = compileV0(payer, [computeUnitPriceIx(1), memo, lighthouse], BH);
    expect(decodeWireTx(withLh.base64).programs).toContain(LIGHTHOUSE_PROGRAM);
    await expect(relayTx(withLh.base64)).rejects.toThrow(/not signed/);
    // Positive control: any other unknown program is still refused by name.
    const other = (await generateKeyPairSigner()).address;
    const foreign = compileV0(payer, [memo, { programAddress: other, accounts: [], data: new Uint8Array([1]) }], BH);
    await expect(relayTx(foreign.base64)).rejects.toThrow(new RegExp(`unexpected program ${other}`));
  });
});
