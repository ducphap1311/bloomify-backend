import { randomUUID } from "node:crypto";
import Stripe from "stripe";
import { vi } from "vitest";

export const WEBHOOK_SECRET = "whsec_test_dummy";

export const stripe = {
  webhooks: new Stripe("sk_test_dummy").webhooks,
  customers: {
    create: vi.fn(async () => ({ id: `cus_${randomUUID()}` })),
  },
  checkout: {
    sessions: {
      create: vi.fn(async () => ({ url: "https://checkout.stripe.test/s" })),
      retrieve: vi.fn(),
    },
  },
  billingPortal: {
    sessions: {
      create: vi.fn(async () => ({ url: "https://billing.stripe.test/p" })),
    },
  },
  subscriptions: {
    retrieve: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(async (id) => ({ id, status: "canceled" })),
  },
  invoicePayments: {
    list: vi.fn(async () => ({ data: [] })),
  },
  refunds: {
    create: vi.fn(async () => ({ id: "re_test" })),
  },
};

export const nowSeconds = () => Math.floor(Date.now() / 1000);

export const stripeSub = ({
  id = `sub_${randomUUID()}`,
  userId,
  customer = "cus_test",
  status = "active",
  interval = "month",
  price = "price_monthly_test",
  periodEnd = nowSeconds() + 30 * 24 * 60 * 60,
  ...rest
} = {}) => ({
  id,
  object: "subscription",
  customer,
  status,
  metadata: userId ? { userId: String(userId) } : {},
  items: {
    data: [
      {
        price: { id: price, recurring: { interval } },
        current_period_end: periodEnd,
      },
    ],
  },
  cancel_at_period_end: false,
  cancel_at: null,
  canceled_at: null,
  latest_invoice: `in_${randomUUID()}`,
  ...rest,
});

export const signedWebhook = (event, secret = WEBHOOK_SECRET) => {
  const payload = JSON.stringify(event);

  return {
    payload,
    signature: stripe.webhooks.generateTestHeaderString({ payload, secret }),
  };
};

export const stripeInvalidRequest = () =>
  Object.assign(new Error("No such resource"), {
    type: "StripeInvalidRequestError",
  });
