// Pluggable payment layer. Billing code only talks to PaymentProvider; a gateway
// (Stripe, Paddle, Paymob, ...) is one new class registered in getPaymentProvider().

import type { Interval, PlanCode } from "./plans";

export interface CheckoutRequest {
  workspaceId: string;
  customerEmail: string;
  plan: PlanCode;
  interval: Interval;
  locations: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutResult {
  /** URL to redirect the customer to (hosted checkout), or null when no redirect is needed. */
  redirectUrl: string | null;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  /** true when the subscription is already active (e.g. manual provider). */
  activated: boolean;
}

export type WebhookEvent =
  | { type: "subscription.activated"; workspaceId: string; providerSubscriptionId: string; currentPeriodEnd: Date }
  | { type: "subscription.renewed"; workspaceId: string; currentPeriodEnd: Date }
  | { type: "subscription.past_due"; workspaceId: string }
  | { type: "subscription.canceled"; workspaceId: string }
  | { type: "ignored" };

export interface PaymentProvider {
  readonly id: string;
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>;
  /** Called when the number of managed locations changes (prorated by the gateway). */
  updateQuantity(providerSubscriptionId: string, locations: number): Promise<void>;
  cancel(providerSubscriptionId: string): Promise<void>;
  /** Verify signature and translate a gateway webhook into a WebhookEvent. */
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent>;
}

/** Activates immediately with no charge. For development, demos and invoiced enterprise deals. */
export class ManualPaymentProvider implements PaymentProvider {
  readonly id = "manual";
  async createCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
    return {
      redirectUrl: req.successUrl,
      providerCustomerId: `manual_${req.workspaceId}`,
      providerSubscriptionId: `manual_sub_${req.workspaceId}`,
      activated: true,
    };
  }
  async updateQuantity(): Promise<void> {}
  async cancel(): Promise<void> {}
  async parseWebhook(): Promise<WebhookEvent> {
    return { type: "ignored" };
  }
}

export function getPaymentProvider(): PaymentProvider {
  const id = process.env.PAYMENT_PROVIDER ?? "manual";
  switch (id) {
    case "manual":
      return new ManualPaymentProvider();
    default:
      throw new Error(
        `Payment provider "${id}" is not implemented yet. Add a class implementing PaymentProvider in src/lib/billing/payments.ts.`,
      );
  }
}
