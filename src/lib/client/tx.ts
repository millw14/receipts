"use client";

import { VersionedTransaction } from "@solana/web3.js";
import { useWallet } from "@solana/wallet-adapter-react";
import { useCallback } from "react";
import { relay } from "./api";

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export type SendStage = "idle" | "building" | "signing" | "sending" | "confirming" | "done" | "error";

/**
 * Sign server-built transactions with the connected wallet (one prompt for
 * all of them when the wallet supports it) and relay them in order through
 * /api/send, which waits for confirmation. Returns the signatures.
 */
export function useSignAndSend() {
  const { publicKey, signTransaction, signAllTransactions } = useWallet();

  return useCallback(
    async (txsB64: string[], onStage?: (s: SendStage) => void): Promise<string[]> => {
      if (!publicKey) throw new Error("Connect a wallet first");
      if (!signTransaction) throw new Error("This wallet can’t sign transactions");
      const txs = txsB64.map((t) => VersionedTransaction.deserialize(b64ToBytes(t)));
      onStage?.("signing");
      const signed =
        txs.length > 1 && signAllTransactions
          ? await signAllTransactions(txs)
          : await Promise.all(txs.map((t) => signTransaction(t)));
      onStage?.("sending");
      const sigs: string[] = [];
      for (const tx of signed) sigs.push(await relay(bytesToB64(tx.serialize())));
      return sigs;
    },
    [publicKey, signTransaction, signAllTransactions],
  );
}

/** Wallet errors are noisy; turn them into one short human sentence. */
export function humanError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? "Something went wrong");
  if (/reject|denied|cancel|declined/i.test(msg)) return "You declined the request in your wallet.";
  if (/insufficient|0x1\b|lamports/i.test(msg)) return "Not enough SOL for fees in this wallet.";
  if (/blockhash|expired/i.test(msg)) return "The transaction expired before it landed. Try again.";
  return msg.length > 160 ? msg.slice(0, 157) + "…" : msg;
}
