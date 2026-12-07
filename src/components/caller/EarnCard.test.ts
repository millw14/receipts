/**
 * EarnCard tells the truth about the builder fee (ERRATA 2026-12-07 15:19, r20 core20): the copier
 * pays it on top of Phoenix's taker fee (takeMath.takerFees adds the two), and it lands in the
 * caller's Phoenix trader account (BuilderView.traderKey). It never said "paid by Phoenix" honestly.
 *
 * EarnCard rendered to static markup in node, both states, its reads and wallet hooks stubbed.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { takerFees } from "@/lib/server/takeMath";

const h = vi.hoisted(() => ({ status: null as unknown }));
vi.mock("@/lib/client/useApi", () => ({
  useApi: () => ({ data: h.status, error: undefined, loading: false, refresh: () => {} }),
}));
vi.mock("@/lib/client/tx", () => ({ useSignAndSend: () => async () => [], humanError: (e: unknown) => String(e) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => () => {} }));
const { EarnCard } = await import("./EarnCard");

const W = "Ca11er1111111111111111111111111111111111111";
const render = () =>
  renderToStaticMarkup(createElement(EarnCard, { wallet: W }))
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, " ");

describe("EarnCard's builder-fee copy", () => {
  it("unregistered: the copier pays the fee on top of Phoenix's taker fee, into the caller's Phoenix trader account", () => {
    h.status = { wallet: W, registered: false, builder: null };
    const text = render();
    expect(text).toContain("each copier pays you a builder fee, on top of Phoenix's taker fee, into your Phoenix trader account");
    expect(text).not.toMatch(/by Phoenix/);
  });

  it("registered: the fee line names the copier as the payer", () => {
    h.status = { wallet: W, registered: true, builder: { feeBps: 5, traderKey: "T", active: true } };
    const text = render();
    expect(text).toContain("5 bps of copied notional, paid by the copier");
    expect(text).not.toMatch(/by Phoenix/);
  });

  it("registered: 'paid by the copier' never wraps apart, so 'copier' is not left alone on line 2 at 1440", () => {
    h.status = { wallet: W, registered: true, builder: { feeBps: 5, traderKey: "T", active: true } };
    const raw = renderToStaticMarkup(createElement(EarnCard, { wallet: W })).replace(/<[^>]+>/g, "");
    expect(raw).toContain("notional, paid\u00a0by\u00a0the\u00a0copier");
  });

  it("the arithmetic it describes: the builder fee is added to Phoenix's fee, both charged to the copier's ticket", () => {
    const f = takerFees(10_000, 0.00035, 1, 5);
    expect(f).toEqual({ phoenixFeeUsd: 3.5, builderFeeUsd: 5, feesUsd: 8.5 });
  });
});
