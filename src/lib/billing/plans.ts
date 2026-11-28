// Plans and pricing. All prices are USD cents per managed location per month.
// DEFAULT_CATALOG holds the defaults; the platform owner can override prices, limits and the trial
// from /admin/pricing (stored in the database, loaded with getCatalog() in ./catalog.ts).
// Every function takes the catalog as its last argument and falls back to the defaults.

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
  /** Only workspaces marked as agencies can choose this plan. */
  agencyOnly?: boolean;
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

export const PLAN_CODES: PlanCode[] = ["SOLO", "GROWTH", "AGENCY"];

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
    maxLocations: null,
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
    agencyOnly: true,
    features: [...GROWTH_FEATURES, "white_label", "client_workspaces", "priority_support"],
  },
};

/** Annual billing = 12 months for the price of 10. */
export const ANNUAL_MONTHS_CHARGED = 10;

export interface TrialSettings {
  days: number;
  plan: PlanCode;
  maxLocations: number;
  cardRequired: boolean;
  reminderDays: number[];
  dataRetentionDaysAfterExpiry: number;
}

export const TRIAL: TrialSettings = {
  days: 14,
  plan: "GROWTH",
  maxLocations: 10,
  cardRequired: false,
  reminderDays: [7, 11, 13],
  dataRetentionDaysAfterExpiry: 30,
};

export interface PricingCatalog {
  plans: Record<PlanCode, Plan>;
  annualMonthsCharged: number;
  trial: TrialSettings;
}

export const DEFAULT_CATALOG: PricingCatalog = { plans: PLANS, annualMonthsCharged: ANNUAL_MONTHS_CHARGED, trial: TRIAL };

export function planHasFeature(plan: PlanCode, feature: Feature, catalog: PricingCatalog = DEFAULT_CATALOG): boolean {
  return catalog.plans[plan].features.includes(feature);
}

/** Plans a workspace may choose: agency-only plans need an agency workspace. */
export function availablePlans(isAgency: boolean, catalog: PricingCatalog = DEFAULT_CATALOG): PlanCode[] {
  return PLAN_CODES.filter((c) => isAgency || !catalog.plans[c].agencyOnly);
}

/** Cheapest plan this workspace may choose that allows this many locations. */
export function recommendPlan(locations: number, isAgency = false, catalog: PricingCatalog = DEFAULT_CATALOG): PlanCode {
  const options = availablePlans(isAgency, catalog)
    .map((code) => ({ code, q: quote(code, locations, "MONTH", catalog) }))
    .filter((o) => o.q.withinLimits);
  if (!options.length) return isAgency ? "AGENCY" : "GROWTH";
  // Prefer the plan whose minimum fits without padding; then the cheapest.
  options.sort((a, b) => {
    const padA = locations < catalog.plans[a.code].minLocations ? 1 : 0;
    const padB = locations < catalog.plans[b.code].minLocations ? 1 : 0;
    return padA - padB || a.q.monthlyCentsUsd - b.q.monthlyCentsUsd;
  });
  return options[0].code;
}

/** Graduated pricing: each band's locations are priced at that band's rate. */
export function monthlyCents(planCode: PlanCode, locations: number, catalog: PricingCatalog = DEFAULT_CATALOG): number {
  const plan = catalog.plans[planCode];
  if (plan.flatCents !== undefined && plan.flatCents !== null) return plan.flatCents;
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

export function quote(plan: PlanCode, locations: number, interval: Interval = "MONTH", catalog: PricingCatalog = DEFAULT_CATALOG): Quote {
  const p = catalog.plans[plan];
  const flat = p.flatCents !== undefined && p.flatCents !== null;
  const billable = Math.max(locations, p.minLocations);
  const monthly = monthlyCents(plan, locations, catalog);
  const period = interval === "YEAR" ? monthly * catalog.annualMonthsCharged : monthly;
  const withinLimits = p.maxLocations === null || locations <= p.maxLocations;
  return {
    plan,
    interval,
    locations,
    billableLocations: flat ? 1 : billable,
    monthlyCentsUsd: monthly,
    periodCentsUsd: period,
    annualSavingsCentsUsd: interval === "YEAR" ? monthly * (12 - catalog.annualMonthsCharged) : 0,
    effectivePerLocationCentsUsd: Math.round(monthly / Math.max(1, flat ? 1 : billable)),
    withinLimits,
  };
}
