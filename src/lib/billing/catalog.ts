// Server-side only (reads the database). Kept free of "server-only" so prisma/seed.ts can use it.
import { db } from "@/lib/db";
import { DEFAULT_CATALOG, PLAN_CODES, type PricingCatalog } from "./plans";

const KEY = "pricing";

/** Defaults overlaid with whatever the platform owner saved in /admin/pricing. */
export async function getCatalog(): Promise<PricingCatalog> {
  const row = await db.platformSetting.findUnique({ where: { key: KEY } });
  return mergeCatalog(row?.value as Partial<PricingCatalog> | undefined);
}

export function mergeCatalog(saved?: Partial<PricingCatalog> | null): PricingCatalog {
  const base = structuredClone(DEFAULT_CATALOG);
  if (!saved) return base;
  for (const code of PLAN_CODES) {
    const p = saved.plans?.[code];
    // Features and the agency-only rule stay in code; numbers come from the saved catalog.
    if (p) base.plans[code] = { ...base.plans[code], ...p, code, features: base.plans[code].features, agencyOnly: base.plans[code].agencyOnly };
  }
  if (typeof saved.annualMonthsCharged === "number") base.annualMonthsCharged = saved.annualMonthsCharged;
  if (saved.trial) base.trial = { ...base.trial, ...saved.trial };
  return base;
}

export async function saveCatalog(catalog: PricingCatalog, userId: string) {
  const value = JSON.parse(JSON.stringify(catalog));
  await db.platformSetting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedById: userId }, update: { value, updatedById: userId } });
}

export async function resetCatalog() {
  await db.platformSetting.deleteMany({ where: { key: KEY } });
}
