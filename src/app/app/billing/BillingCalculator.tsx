"use client";
import { useTransition } from "react";
import { PriceCalculator } from "@/components/PriceCalculator";
import { checkoutAction } from "@/app/actions/app";
import type { PricingCatalog } from "@/lib/billing/plans";

export function BillingCalculator({ locations, currency, catalog, isAgency }: { locations: number; currency: string; catalog: PricingCatalog; isAgency: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className={pending ? "pointer-events-none opacity-60" : ""}>
      <PriceCalculator catalog={catalog} isAgency={isAgency} initialLocations={Math.max(1, locations)} initialCurrency={currency} onChoose={(plan, interval, qty, cur) => start(() => checkoutAction(plan, interval, qty, cur))} />
    </div>
  );
}
