import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG, availablePlans, monthlyCents, quote, recommendPlan } from "./plans";
import { toLocalMinor, formatMoney } from "./currency";

describe("pricing", () => {
  it("prices Solo flat", () => {
    expect(monthlyCents("SOLO", 1)).toBe(1900);
  });
  it("applies the Growth minimum", () => {
    expect(monthlyCents("GROWTH", 1)).toBe(2400);
    expect(monthlyCents("GROWTH", 10)).toBe(12000);
  });
  it("prices Agency with graduated bands", () => {
    expect(monthlyCents("AGENCY", 60)).toBe(49 * 900 + 11 * 700);
    expect(monthlyCents("AGENCY", 250)).toBe(49 * 900 + 150 * 700 + 51 * 500);
    expect(monthlyCents("AGENCY", 5)).toBe(10 * 900); // minimum 10
  });
  it("gives 2 months free on annual", () => {
    const q = quote("GROWTH", 10, "YEAR");
    expect(q.periodCentsUsd).toBe(120000);
    expect(q.annualSavingsCentsUsd).toBe(24000);
  });
  it("flags quantities over the plan limit", () => {
    expect(quote("SOLO", 2).withinLimits).toBe(false);
    expect(quote("GROWTH", 60).withinLimits).toBe(true);
  });
  it("keeps the Agency plan for agencies", () => {
    expect(availablePlans(false)).toEqual(["SOLO", "GROWTH"]);
    expect(availablePlans(true)).toEqual(["SOLO", "GROWTH", "AGENCY"]);
  });
  it("recommends the cheapest plan the workspace may choose", () => {
    expect(recommendPlan(1)).toBe("SOLO");
    expect(recommendPlan(5)).toBe("GROWTH");
    expect(recommendPlan(20)).toBe("GROWTH");
    expect(recommendPlan(120)).toBe("GROWTH");
    expect(recommendPlan(5, true)).toBe("GROWTH");
    expect(recommendPlan(20, true)).toBe("AGENCY");
  });
  it("uses an edited catalog", () => {
    const catalog = structuredClone(DEFAULT_CATALOG);
    catalog.plans.GROWTH.bands = [{ upTo: null, unitCents: 1500 }];
    catalog.annualMonthsCharged = 11;
    expect(monthlyCents("GROWTH", 10, catalog)).toBe(15000);
    expect(quote("GROWTH", 10, "YEAR", catalog).periodCentsUsd).toBe(165000);
    expect(monthlyCents("GROWTH", 10)).toBe(12000);
  });
  it("converts to local price points", () => {
    expect(toLocalMinor(1200, "USD")).toBe(1200);
    expect(toLocalMinor(1200, "EGP")).toBe(57500); // 576 EGP rounded to 575
    expect(toLocalMinor(1200, "JPY")).toBe(1800);
    expect(formatMoney(1200, "USD", "en")).toBe("$12");
  });
});
