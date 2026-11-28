import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PriceCalculator } from "@/components/PriceCalculator";
import { getCatalog } from "@/lib/billing/catalog";

export default async function Pricing() {
  const t = await getTranslations();
  const catalog = await getCatalog();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-6 pb-24">
        <h1 className="h1 mb-2">{t("billing.calculator")}</h1>
        <p className="muted mb-6">{t("landing.noCard")}</p>
        <PriceCalculator catalog={catalog} />
      </main>
      <SiteFooter />
    </>
  );
}
