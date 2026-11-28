"use client";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { availablePlans, quote, recommendPlan, type Interval, type PlanCode, type PricingCatalog } from "@/lib/billing/plans";
import { CURRENCIES, formatMoney, toLocalMinor } from "@/lib/billing/currency";

export function PriceCalculator({
  initialLocations = 5,
  initialCurrency = "USD",
  onChoose,
  ctaHref = "/signup",
  catalog,
  isAgency,
}: {
  catalog: PricingCatalog;
  /** Known for a signed-in workspace; undefined on the public pricing page, which shows a toggle. */
  isAgency?: boolean;
  initialLocations?: number;
  initialCurrency?: string;
  onChoose?: (plan: PlanCode, interval: Interval, locations: number, currency: string) => void;
  ctaHref?: string;
}) {
  const t = useTranslations("billing");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [locations, setLocations] = useState(initialLocations);
  const [interval, setInterval] = useState<Interval>("MONTH");
  const [currency, setCurrency] = useState(initialCurrency);
  const [agencyView, setAgencyView] = useState(isAgency ?? false);
  const agency = isAgency ?? agencyView;
  const plans = availablePlans(agency, catalog);
  const recommended = useMemo(() => recommendPlan(locations, agency, catalog), [locations, agency, catalog]);
  const money = (usdCents: number) => formatMoney(toLocalMinor(usdCents, currency), currency, locale);

  return (
    <div className="space-y-6">
      {isAgency === undefined && (
        <div className="flex w-fit rounded-lg border border-slate-300 p-1 text-sm">
          {[false, true].map((a) => (
            <button key={String(a)} type="button" onClick={() => setAgencyView(a)} className={`rounded-md px-3 py-1.5 ${agencyView === a ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
              {a ? t("audienceAgency") : t("audienceBusiness")}
            </button>
          ))}
        </div>
      )}
      <div className="card flex flex-wrap items-end gap-6">
        <div className="min-w-60 flex-1">
          <label className="label" htmlFor="locs">{t("howMany")}: <b>{locations}</b></label>
          <input id="locs" type="range" min={1} max={300} value={locations} onChange={(e) => setLocations(Number(e.target.value))} className="w-full accent-indigo-600" />
          <input type="number" min={1} max={5000} value={locations} onChange={(e) => setLocations(Math.max(1, Number(e.target.value) || 1))} className="input mt-2 w-28" />
        </div>
        <div className="flex rounded-lg border border-slate-300 p-1 text-sm">
          {(["MONTH", "YEAR"] as Interval[]).map((i) => (
            <button key={i} type="button" onClick={() => setInterval(i)} className={`rounded-md px-3 py-1.5 ${interval === i ? "bg-indigo-600 text-white" : "text-slate-600"}`}>
              {i === "MONTH" ? t("monthly") : t("yearly")}
            </button>
          ))}
        </div>
        <select className="input w-28" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">
          {Object.keys(CURRENCIES).map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div className={`grid gap-4 ${plans.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {plans.map((code) => {
          const plan = catalog.plans[code];
          const q = quote(code, locations, interval, catalog);
          const isRec = code === recommended;
          return (
            <div key={code} className={`card relative flex flex-col ${isRec ? "border-indigo-500 ring-2 ring-indigo-100" : ""} ${!q.withinLimits ? "opacity-60" : ""}`}>
              {isRec && <span className="badge absolute -top-3 start-4 bg-indigo-600 text-white">{t("recommended")}</span>}
              <h3 className="h2">{t(`plan_${code}`)}</h3>
              <p className="muted">{t(`planDesc_${code}`)}</p>
              {plan.agencyOnly && <p className="badge mt-1 w-fit bg-amber-50 text-amber-800">{t("agencyOnly")}</p>}
              <p className="mt-4 text-3xl font-bold">{money(q.monthlyCentsUsd)}<span className="text-base font-normal text-slate-500">{tc("perMonth")}</span></p>
              <p className="muted">{t("perLoc", { price: money(q.effectivePerLocationCentsUsd) })}</p>
              {interval === "YEAR" && (
                <p className="mt-1 text-sm text-emerald-700">{t("billedYearly", { price: money(q.periodCentsUsd) })} · {t("save", { price: money(q.annualSavingsCentsUsd) })}</p>
              )}
              {locations < plan.minLocations && <p className="muted">{t("minLocations", { count: plan.minLocations })}</p>}
              {!q.withinLimits && <p className="mt-1 text-sm text-amber-700">{t("overLimit")}</p>}
              <ul className="mt-4 flex-1 space-y-1 text-sm">
                {plan.features.map((f) => <li key={f}>✓ {t(`feature.${f}`)}</li>)}
              </ul>
              {onChoose ? (
                <button type="button" disabled={!q.withinLimits} className={isRec ? "btn-primary mt-4" : "btn-secondary mt-4"} onClick={() => onChoose(code, interval, locations, currency)}>
                  {t("choose", { plan: t(`plan_${code}`) })}
                </button>
              ) : (
                <Link href={ctaHref} className={isRec ? "btn-primary mt-4" : "btn-secondary mt-4"}>{t("choose", { plan: t(`plan_${code}`) })}</Link>
              )}
            </div>
          );
        })}
      </div>
      <p className="muted">{t("paymentNote")}</p>
    </div>
  );
}
