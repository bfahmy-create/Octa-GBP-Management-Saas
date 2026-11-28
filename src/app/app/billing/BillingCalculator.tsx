"use client";
import { useTransition } from "react";
import { PriceCalculator } from "@/components/PriceCalculator";
import { checkoutAction } from "@/app/actions/app";

export function BillingCalculator({ locations, currency }: { locations: number; currency: string }) {
  const [pending, start] = useTransition();
  return (
    <div className={pending ? "pointer-events-none opacity-60" : ""}>
      <PriceCalculator initialLocations={Math.max(1, locations)} initialCurrency={currency} onChoose={(plan, interval, qty, cur) => start(() => checkoutAction(plan, interval, qty, cur))} />
    </div>
  );
}
