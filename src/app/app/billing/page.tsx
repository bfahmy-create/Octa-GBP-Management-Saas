import { getTranslations, getLocale } from "next-intl/server";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { quote } from "@/lib/billing/plans";
import { getCatalog } from "@/lib/billing/catalog";
import { formatMoney, toLocalMinor } from "@/lib/billing/currency";
import { BillingCalculator } from "./BillingCalculator";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ activated?: string }> }) {
  const ctx = await requirePermission("billing.manage");
  const t = await getTranslations("billing");
  const locale = await getLocale();
  const { activated } = await searchParams;
  const [sub, managed, catalog] = await Promise.all([
    db.subscription.findUniqueOrThrow({ where: { workspaceId: ctx.workspace.id } }),
    db.location.count({ where: { workspaceId: ctx.workspace.id, managed: true } }),
    getCatalog(),
  ]);
  const q = quote(sub.plan, Math.max(1, managed), sub.interval, catalog);
  const money = (c: number) => formatMoney(toLocalMinor(c, sub.currency), sub.currency, locale);

  return (
    <div className="space-y-6">
      <h1 className="h1">{t("title")}</h1>
      {activated && <p className="rounded-md bg-emerald-50 p-3 text-emerald-800">{t("activated", { plan: t(`plan_${sub.plan}`) })}</p>}
      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="muted">{t("current")}</p>
          <p className="text-xl font-semibold">
            {sub.status === "TRIALING" ? `${t("trial")} (${t(`plan_${sub.plan}`)})` : t(`plan_${sub.plan}`)} <span className="badge bg-slate-100">{sub.status}</span>
          </p>
          {sub.status === "TRIALING" && sub.trialEndsAt && <p className="muted">{t("trialEnds", { date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(sub.trialEndsAt) })}</p>}
          <p className="muted">{t("managedNow", { count: managed })}</p>
        </div>
        <div className="text-end">
          <p className="text-2xl font-bold">{money(q.periodCentsUsd)}</p>
          <p className="muted">{sub.interval === "YEAR" ? t("yearly") : t("monthly")} · {sub.currency}</p>
        </div>
      </section>
      <h2 className="h2">{t("calculator")}</h2>
      <BillingCalculator locations={managed} currency={sub.currency} catalog={catalog} isAgency={ctx.workspace.isAgency} />
    </div>
  );
}
