import { PLAN_CODES, type PlanCode, type PriceBand, type PricingCatalog } from "./plans";

const dollarsToCents = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? "").trim()) * 100);
const optInt = (v: FormDataEntryValue | null): number | null => {
  const s = String(v ?? "").trim();
  return s === "" ? null : Math.max(0, Math.floor(Number(s)));
};

/** Parses the /admin/pricing form into a catalog. Throws with a readable message when something is off. */
export function parsePricingForm(form: FormData, current: PricingCatalog): PricingCatalog {
  const next = structuredClone(current);
  for (const code of PLAN_CODES) {
    const plan = next.plans[code];
    if (plan.flatCents !== undefined && plan.flatCents !== null) {
      const flat = dollarsToCents(form.get(`${code}.flat`));
      if (!Number.isFinite(flat) || flat < 0) throw new Error(`${code}: price must be a number`);
      plan.flatCents = flat;
      plan.bands = [{ upTo: plan.maxLocations ?? 1, unitCents: flat }];
    } else {
      const bands: PriceBand[] = [];
      for (let i = 0; i < 6; i++) {
        const price = String(form.get(`${code}.band.${i}.price`) ?? "").trim();
        if (!price) continue;
        const unitCents = dollarsToCents(price);
        if (!Number.isFinite(unitCents) || unitCents < 0) throw new Error(`${code}: band ${i + 1} price must be a number`);
        bands.push({ upTo: optInt(form.get(`${code}.band.${i}.upTo`)), unitCents });
      }
      if (!bands.length) throw new Error(`${code}: add at least one price`);
      bands.forEach((b, i) => {
        if (i < bands.length - 1 && b.upTo === null) throw new Error(`${code}: only the last band can be "and above"`);
        if (i > 0 && b.upTo !== null && b.upTo <= (bands[i - 1].upTo ?? 0)) throw new Error(`${code}: band limits must increase`);
      });
      bands[bands.length - 1].upTo = null; // the last band always covers everything above
      plan.bands = bands;
    }
    plan.minLocations = Math.max(1, optInt(form.get(`${code}.min`)) ?? 1);
    plan.maxLocations = optInt(form.get(`${code}.max`));
    if (plan.maxLocations !== null && plan.maxLocations < plan.minLocations) throw new Error(`${code}: maximum locations is below the minimum`);
    plan.aiRepliesPerMonth = optInt(form.get(`${code}.ai`));
  }
  const annual = optInt(form.get("annualMonthsCharged"));
  if (annual === null || annual < 1 || annual > 12) throw new Error("Annual billing must charge between 1 and 12 months");
  next.annualMonthsCharged = annual;
  const days = optInt(form.get("trial.days"));
  if (days === null || days < 0 || days > 90) throw new Error("Trial length must be 0 to 90 days");
  next.trial.days = days;
  next.trial.maxLocations = Math.max(1, optInt(form.get("trial.maxLocations")) ?? next.trial.maxLocations);
  const trialPlan = String(form.get("trial.plan") ?? next.trial.plan) as PlanCode;
  if (PLAN_CODES.includes(trialPlan)) next.trial.plan = trialPlan;
  return next;
}

