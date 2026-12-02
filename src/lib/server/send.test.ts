import { generateKeyPairSigner } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { decodeWireTx, relayTx } from "./send";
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
});
