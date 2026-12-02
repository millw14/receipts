import { describe, expect, it } from "vitest";
import { ceilCents, estLiquidation, floorToLots, maintenanceFraction, maxLeverageFor, priceTick, roundToTick, takerFees, triggersFor, vwap } from "./takeMath";

const SOL = {
  tickSize: 100,
  baseLotsDecimals: 2,
  takerFee: 0.00035,
  leverageTiers: [
    { maxLeverage: 25, maxSizeBaseLots: 32164684 },
    { maxLeverage: 1, maxSizeBaseLots: 32164685 },
  ],
  riskFactors: { maintenance: 50, maintenanceBps: 5000 },
};

describe("take maths", () => {
  it("derives the USD tick from Phoenix raw units", () => {
    expect(priceTick(SOL)).toBe(0.01);
    expect(priceTick({ tickSize: 100, baseLotsDecimals: 4 })).toBe(1); // BTC
    expect(roundToTick(123.456, 0.01, "down")).toBe(123.45);
    expect(roundToTick(123.451, 0.01, "up")).toBe(123.46);
    expect(roundToTick(123.455, 0.01)).toBe(123.46);
  });

  it("floors size to base lots and picks the leverage tier", () => {
    expect(floorToLots(0.129999, 2)).toBe(0.12);
    expect(floorToLots(0.13, 2)).toBe(0.13);
    expect(maxLeverageFor(SOL, 10)).toBe(25);
    expect(maxLeverageFor(SOL, 400_000)).toBe(1);
  });

  it("walks the book for an average fill", () => {
    const asks: [number, number][] = [
      [100, 1],
      [101, 1],
      [103, 10],
    ];
    expect(vwap(asks, 1)).toMatchObject({ avg: 100, filled: 1 });
    expect(vwap(asks, 2)!.avg).toBeCloseTo(100.5);
    expect(vwap(asks, 3)!.avg).toBeCloseTo(101.333333);
    expect(vwap([], 1)).toBeNull();
    expect(vwap(asks, 20)!.filled).toBe(12);
  });

  it("adds Phoenix and builder fees", () => {
    expect(takerFees(1000, 0.00035, 1, 5)).toEqual({ phoenixFeeUsd: 0.35, builderFeeUsd: 0.5, feesUsd: 0.85 });
    expect(takerFees(1000, 0.00035, 0.5, 0).feesUsd).toBe(0.175);
    expect(ceilCents(1.231)).toBe(1.24);
    expect(ceilCents(1.23)).toBe(1.23);
  });

  it("places TP/SL triggers on the right side for longs and shorts", () => {
    expect(triggersFor("long", 110, 95, 0.01, 1)).toEqual({
      greaterTrigger: { side: "sell", triggerPrice: 110, executionPrice: 108.9 },
      lessTrigger: { side: "sell", triggerPrice: 95, executionPrice: 94.05 },
    });
    expect(triggersFor("short", 90, 105, 0.01, 1)).toEqual({
      greaterTrigger: { side: "buy", triggerPrice: 105, executionPrice: 106.05 },
      lessTrigger: { side: "buy", triggerPrice: 90, executionPrice: 90.9 },
    });
    expect(triggersFor("long", null, null, 0.01)).toEqual({});
    expect(triggersFor("short", 90, null, 0.01)).toEqual({ lessTrigger: { side: "buy", triggerPrice: 90, executionPrice: 90.9 } });
  });

  it("estimates isolated liquidation prices", () => {
    const mm = maintenanceFraction(SOL, 1); // 50% of 1/25 = 2%
    expect(mm).toBeCloseTo(0.02);
    expect(estLiquidation("long", 100, 5, mm)).toBeCloseTo((100 * 0.8) / 0.98, 4);
    expect(estLiquidation("short", 100, 5, mm)).toBeCloseTo((100 * 1.2) / 1.02, 4);
    expect(estLiquidation("long", 100, 1, mm)).toBeNull();
  });
});
