// Plans and pricing. All prices are USD cents per managed location per month.
// Change numbers here only; the calculator, pricing page and limits read from this file.

export type PlanCode = "SOLO" | "GROWTH" | "AGENCY";
export type Interval = "MONTH" | "YEAR";

export interface PriceBand {
  /** Inclusive upper bound of locations priced at this rate; null = no upper bound. */
  upTo: number | null;
  unitCents: number;
}

export interface Plan {
  code: PlanCode;
  /** Flat monthly price instead of per-location bands (Solo). */
  flatCents?: number;
  bands: PriceBand[];
  minLocations: number;
  maxLocations: number | null;
  aiRepliesPerMonth: number | null; // null = unlimited (fair use)
  features: Feature[];
}

export type Feature =
  | "inbox"
  | "manual_reply"
  | "bulk_posts"
  | "profile_score"
  | "ai_reply"
  | "auto_reply"
  | "keywords"
  | "guardian"
  | "roles"
  | "reports"
  | "white_label"
  | "client_workspaces"
  | "priority_support";

const CORE: Feature[] = ["inbox", "manual_reply", "bulk_posts", "profile_score", "ai_reply"];
const GROWTH_FEATURES: Feature[] = [...CORE, "auto_reply", "keywords", "guardian", "roles", "reports"];

export const PLANS: Record<PlanCode, Plan> = {
  SOLO: {
    code: "SOLO",
    flatCents: 1900,
    bands: [{ upTo: 1, unitCents: 1900 }],
    minLocations: 1,
    maxLocations: 1,
    aiRepliesPerMonth: 50,
    features: CORE,
  },
  GROWTH: {
    code: "GROWTH",
    bands: [{ upTo: null, unitCents: 1200 }],
    minLocations: 2,
    maxLocations: 49,
    aiRepliesPerMonth: null,
    features: GROWTH_FEATURES,
  },
  AGENCY: {
    code: "AGENCY",
    bands: [
      { upTo: 49, unitCents: 900 },
      { upTo: 199, unitCents: 700 },
      { upTo: null, unitCents: 500 },
    ],
    minLocations: 10,
    maxLocations: null,
    aiRepliesPerMonth: null,
    features: [...GROWTH_FEATURES, "white_label", "client_workspaces", "priority_support"],
  },
};

/** Annual billing = 12 months for the price of 10. */
export const ANNUAL_MONTHS_CHARGED = 10;

export const TRIAL = {
  days: 14,
  plan: "GROWTH" as PlanCode,
  maxLocations: 10,
  cardRequired: false,
  reminderDays: [7, 11, 13],
  dataRetentionDaysAfterExpiry: 30,
};

export function planHasFeature(plan: PlanCode, feature: Feature): boolean {
  return PLANS[plan].features.includes(feature);
}

/** Cheapest plan that allows this many locations. */
export function recommendPlan(locations: number): PlanCode {
  if (locations <= 1) return "SOLO";
  if (locations < PLANS.AGENCY.minLocations) return "GROWTH";
  const growth = monthlyCents("GROWTH", Math.min(locations, 49));
  const agency = monthlyCents("AGENCY", locations);
  return locations > 49 || agency <= growth ? "AGENCY" : "GROWTH";
}

/** Graduated pricing: each band's locations are priced at that band's rate. */
export function monthlyCents(planCode: PlanCode, locations: number): number {
  const plan = PLANS[planCode];
  if (plan.flatCents !== undefined) return plan.flatCents;
  const qty = Math.max(locations, plan.minLocations);
  let remaining = qty;
  let previousCap = 0;
  let total = 0;
  for (const band of plan.bands) {
    const cap = band.upTo ?? Infinity;
    const inBand = Math.min(remaining, cap - previousCap);
    if (inBand <= 0) break;
    total += inBand * band.unitCents;
    remaining -= inBand;
    previousCap = cap;
  }
  return total;
}

export interface Quote {
  plan: PlanCode;
  interval: Interval;
  locations: number;
  billableLocations: number;
  monthlyCentsUsd: number;
  /** Amount charged per billing period, in USD cents. */
  periodCentsUsd: number;
  /** Savings vs paying monthly for a year, USD cents (0 for monthly). */
  annualSavingsCentsUsd: number;
  effectivePerLocationCentsUsd: number;
  withinLimits: boolean;
}

export function quote(plan: PlanCode, locations: number, interval: Interval = "MONTH"): Quote {
  const p = PLANS[plan];
  const billable = Math.max(locations, p.minLocations);
  const monthly = monthlyCents(plan, locations);
  const period = interval === "YEAR" ? monthly * ANNUAL_MONTHS_CHARGED : monthly;
  const withinLimits = p.maxLocations === null || locations <= p.maxLocations;
  return {
    plan,
    interval,
    locations,
    billableLocations: p.flatCents !== undefined ? 1 : billable,
    monthlyCentsUsd: monthly,
    periodCentsUsd: period,
    annualSavingsCentsUsd: interval === "YEAR" ? monthly * (12 - ANNUAL_MONTHS_CHARGED) : 0,
    effectivePerLocationCentsUsd: Math.round(monthly / Math.max(1, p.flatCents !== undefined ? 1 : billable)),
    withinLimits,
  };
}
