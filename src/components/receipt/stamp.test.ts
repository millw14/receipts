/**
 * receipt/stamp.test.ts — the legacy stamp tones land on StampMark's inks.
 * Owner `app2` (BUILD-PLAN app2: "`stampFor` maps red→short, green→long,
 * blue→violet, black→void (vitest snapshot)").
 *
 * `stampFor` still speaks the four legacy tones; `STAMP_TONE` is the one place
 * a legacy tone becomes a StampMark ink. The snapshot pins both halves for
 * every status a receipt can carry, so a remap or a copy change fails here.
 */
import { describe, expect, it } from "vitest";
import type { ReceiptData } from "./model";
import { STAMP_TONE, stampFor } from "./Stamp";

const BASE: ReceiptData = {
  id: "3k5SjiRkDPmc",
  sig: null,
  caller: null,
  market: "SOL",
  dir: "long",
  entry: 150,
  tp: 160,
  sl: 145,
  horizonSecs: 86_400,
  note: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  slot: 312_000_123,
  expiresAt: null,
  status: "open",
  exitPrice: null,
  exitAt: null,
  returnPct: null,
  markPrice: null,
  takes: 0,
  takersVolumeUsd: 0,
};

const CASES: [ReceiptData["status"], number | null][] = [
  ["target", 6.6667],
  ["stopped", -3.3333],
  ["closed", 0.42],
  ["open", null],
  ["pending", null],
  ["draft", null],
];

describe("receipt stamps (DESIGN §8.2)", () => {
  it("maps red→short, green→long, blue→violet, black→void", () => {
    expect(STAMP_TONE).toEqual({ red: "short", green: "long", blue: "violet", black: "void" });
  });

  it("stampFor, through STAMP_TONE, for every status", () => {
    const out = Object.fromEntries(
      CASES.map(([status, returnPct]) => {
        const spec = stampFor({ ...BASE, status, returnPct });
        return [status, spec && { ...spec, ink: STAMP_TONE[spec.tone] }];
      }),
    );
    expect(out).toMatchSnapshot();
  });

  it("an open receipt with no slot says solana", () => {
    expect(stampFor({ ...BASE, slot: null })).toEqual({ text: "On record", sub: "solana", tone: "blue" });
  });

  it("an open seeded demo row is never 'On record': it says seeded, not on chain (app8)", () => {
    expect(stampFor({ ...BASE, demo: true })).toEqual({ text: "Seeded demo", sub: "not on chain", tone: "blue" });
    // settled demo rows keep their outcome stamp: the outcome is scored from Phoenix candles
    expect(stampFor({ ...BASE, demo: true, status: "target", returnPct: 6.6667 })?.text).toBe("Target hit");
  });
});
