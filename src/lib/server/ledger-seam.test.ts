// Lean ledger seam in buildCallTx (ledger ON): rent comes from the RPC, a page address someone
// pre-funded is skipped, and a caller with no usable page still gets a memo-only call.
// No network: Solana RPC and Phoenix are mocked.
import { address, getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountData } from "./solana";

const PID = "RcptW1Tk6aMFHApMzxrRFG1zncd5gWDsPGcgQ9meBuG";
const W = "So11111111111111111111111111111111111111112";
const SYSTEM = "11111111111111111111111111111111";
const RENT = BigInt(40_590_720); // local-validator rent for one page: must flow through, not the mainnet constant
vi.stubEnv("NEXT_PUBLIC_RECEIPTS_PROGRAM_ID", PID);

let pages: (AccountData | null)[] = [];
vi.mock("./solana", async (orig) => {
  const real = await orig<typeof import("./solana")>();
  return {
    ...real,
    getAccounts: vi.fn(async (a: string[]) => a.map((_, i) => pages[i] ?? null)),
    getMinimumBalanceForRentExemption: vi.fn(async () => RENT),
    getLatestBlockhash: vi.fn(async () => ({ blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", lastValidBlockHeight: 1 })),
    priorityFee: vi.fn(async () => 20_000),
    simulate: vi.fn(async () => ({ err: null, logs: [], unitsConsumed: 60_000 })),
  };
});
vi.mock("./phoenix", async (orig) => {
  const real = await orig<typeof import("./phoenix")>();
  return {
    ...real,
    getMarketConfig: vi.fn(async () => ({ symbol: "SOL", marketStatus: "active" })),
    getMarkPrice: vi.fn(async () => ({ symbol: "SOL", price: 100, slot: 1 })),
  };
});

const { buildCallTx } = await import("./receipts");
const { ledgerAddress, PROGRAM_ID } = await import("@/lib/ledger");

const griefed: AccountData = { lamports: 890_880, owner: SYSTEM, data: new Uint8Array(0) };
const req = { caller: W, market: "SOL", dir: "long" as const, tp: 110, sl: 95, horizon: "24h" as const, note: "seam" };

function programsAndCreate(base64: string) {
  const tx = getTransactionDecoder().decode(new Uint8Array(Buffer.from(base64, "base64")));
  const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
  if (!("instructions" in msg)) throw new Error("v1 message");
  const keys = msg.staticAccounts.map(String);
  const programs = msg.instructions.map((ix) => keys[ix.programAddressIndex]);
  const create = msg.instructions.find((ix) => keys[ix.programAddressIndex] === SYSTEM && ix.data?.[0] === 3);
  let seed: string | null = null;
  let lamports: bigint | null = null;
  if (create?.data) {
    const d = create.data as Uint8Array;
    const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    const len = Number(v.getBigUint64(36, true));
    seed = new TextDecoder().decode(d.subarray(44, 44 + len));
    lamports = v.getBigUint64(44 + len, true);
  }
  return { programs, seed, lamports };
}

describe("ledger seam (ledger on)", () => {
  beforeEach(() => {
    pages = [];
  });

  it("is enabled by NEXT_PUBLIC_RECEIPTS_PROGRAM_ID", () => {
    expect(PROGRAM_ID).toBe(PID);
  });

  it("creates page 0 with the cluster's rent and posts to it", async () => {
    const r = await buildCallTx(req);
    expect(r.ledger).toBe(await ledgerAddress(address(W), { page: 0 }));
    expect(r.rentSol).toBeCloseTo(0.04059072, 9);
    const t = programsAndCreate(r.txs[0]);
    expect(t.seed).toBe("rcpt-ledger-v1");
    expect(t.lamports).toBe(RENT);
    expect(t.programs.filter((p) => p === PID)).toHaveLength(2); // init + post
  });

  it("skips a page address someone pre-funded and uses the next page", async () => {
    pages = [griefed];
    const r = await buildCallTx(req);
    expect(r.ledger).toBe(await ledgerAddress(address(W), { page: 1 }));
    expect(programsAndCreate(r.txs[0]).seed).toBe("rcpt-ledger-v1-1");
  });

  it("falls back to a memo-only call when no page is usable", async () => {
    pages = [griefed, griefed, griefed, griefed];
    const r = await buildCallTx(req);
    expect(r).toMatchObject({ ledger: null, rentSol: 0 });
    const t = programsAndCreate(r.txs[0]);
    expect(t.programs).not.toContain(PID);
    expect(t.programs).toContain("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
  });
});
