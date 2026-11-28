import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG, monthlyCents } from "./plans";
import { parsePricingForm } from "./pricingForm";
import { mergeCatalog } from "./catalog";

function formFrom(overrides: Record<string, string> = {}) {
  const f = new FormData();
  const base: Record<string, string> = {
    "SOLO.flat": "19", "SOLO.min": "1", "SOLO.max": "1", "SOLO.ai": "50",
    "GROWTH.band.0.price": "12", "GROWTH.min": "2", "GROWTH.max": "", "GROWTH.ai": "",
    "AGENCY.band.0.upTo": "49", "AGENCY.band.0.price": "9", "AGENCY.band.1.upTo": "199", "AGENCY.band.1.price": "7",
    "AGENCY.band.2.price": "5", "AGENCY.min": "10", "AGENCY.max": "", "AGENCY.ai": "",
    annualMonthsCharged: "10", "trial.days": "14", "trial.plan": "GROWTH", "trial.maxLocations": "10",
  };
  for (const [k, v] of Object.entries({ ...base, ...overrides })) f.set(k, v);
  return f;
}

describe("admin pricing form", () => {
  it("round-trips the defaults", () => {
    const c = parsePricingForm(formFrom(), DEFAULT_CATALOG);
    expect(c.plans.AGENCY.bands).toEqual(DEFAULT_CATALOG.plans.AGENCY.bands);
    expect(c.plans.GROWTH.maxLocations).toBeNull();
    expect(c.trial.days).toBe(14);
  });
  it("applies new prices and trial length", () => {
    const c = parsePricingForm(formFrom({ "GROWTH.band.0.price": "14.5", "trial.days": "21", "SOLO.flat": "25" }), DEFAULT_CATALOG);
    expect(monthlyCents("GROWTH", 10, c)).toBe(14500);
    expect(monthlyCents("SOLO", 1, c)).toBe(2500);
    expect(c.trial.days).toBe(21);
  });
  it("rejects decreasing band limits", () => {
    expect(() => parsePricingForm(formFrom({ "AGENCY.band.1.upTo": "30" }), DEFAULT_CATALOG)).toThrow(/increase/);
  });
  it("keeps features and agency-only rule from code when merging saved data", () => {
    const merged = mergeCatalog({ plans: { ...DEFAULT_CATALOG.plans, AGENCY: { ...DEFAULT_CATALOG.plans.AGENCY, agencyOnly: false, features: [] } } });
    expect(merged.plans.AGENCY.agencyOnly).toBe(true);
    expect(merged.plans.AGENCY.features.length).toBeGreaterThan(0);
  });
});
