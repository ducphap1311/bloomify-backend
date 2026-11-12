import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelSubscription,
  confirmCheckoutSession,
  createCheckoutSession,
  createPortalSession,
  getSubscription,
  handleWebhookEvent,
  syncFromStripeSubscription,
} from "../../../src/services/billing.service.js";
import User from "../../../src/models/user.model.js";
import Subscription from "../../../src/models/subscription.model.js";
import StripeEvent from "../../../src/models/stripe-event.model.js";
import { sendPaymentFailedEmail } from "../../../src/integrations/mailer.js";
import { CHECKOUT_SESSION_TTL_MS } from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";
import {
  nowSeconds,
  stripe,
  stripeInvalidRequest,
  stripeSub,
} from "../../helpers/stripe.js";

vi.mock("../../../src/integrations/stripe.js", async (importOriginal) => {
  const helpers = await import("../../helpers/stripe.js");

  return { ...(await importOriginal()), getStripe: () => helpers.stripe };
});

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const planOf = async (userId) => (await User.findById(userId).lean()).plan;

const subsOf = (userId) => Subscription.find({ userId }).lean();

const seedSubscriber = async (subscription = {}) => {
  const user = await createUser({
    plan: "premium",
    stripeCustomerId: `cus_${randomUUID()}`,
  });

  await Subscription.create({
    userId: user._id,
    stripeSubscriptionId: "sub_A",
    status: "active",
    cycle: "monthly",
    ...subscription,
  });

  return user;
};

const event = (type, object) => ({
  id: `evt_${randomUUID()}`,
  type,
  data: { object },
});

describe("syncFromStripeSubscription", () => {
  it("creates the subscription and upgrades the user to premium", async () => {
    const user = await createUser();
    const periodEnd = nowSeconds() + 3600;

    const result = await syncFromStripeSubscription(
      stripeSub({ id: "sub_1", userId: user._id, periodEnd }),
    );

    expect(result).toEqual({
      userId: String(user._id),
      plan: "premium",
      status: "active",
    });
    expect(await subsOf(user._id)).toMatchObject([
      {
        stripeSubscriptionId: "sub_1",
        stripePriceId: "price_monthly_test",
        cycle: "monthly",
        status: "active",
        currentPeriodEnd: new Date(periodEnd * 1000),
        canceledAt: null,
        cancelAtPeriodEnd: false,
      },
    ]);
    expect(await planOf(user._id)).toBe("premium");
  });

  it.each([
    ["month", "monthly"],
    ["year", "yearly"],
    ["week", null],
  ])("maps the %s interval to the %s cycle", async (interval, cycle) => {
    const user = await createUser();

    await syncFromStripeSubscription(stripeSub({ userId: user._id, interval }));

    expect((await subsOf(user._id))[0].cycle).toBe(cycle);
  });

  it("prefers the top-level current_period_end over the first item", async () => {
    const user = await createUser();
    const topLevel = nowSeconds() + 100;

    await syncFromStripeSubscription(
      stripeSub({
        userId: user._id,
        periodEnd: nowSeconds() + 999,
        current_period_end: topLevel,
      }),
    );

    expect((await subsOf(user._id))[0].currentPeriodEnd).toEqual(
      new Date(topLevel * 1000),
    );
  });

  it("stores a null currentPeriodEnd when Stripe gives none", async () => {
    const user = await createUser();

    await syncFromStripeSubscription(
      stripeSub({ userId: user._id, periodEnd: null }),
    );

    expect((await subsOf(user._id))[0].currentPeriodEnd).toBeNull();
  });

  it("finds the user by stripeCustomerId when metadata has no userId", async () => {
    const user = await createUser({ stripeCustomerId: "cus_known" });

    await syncFromStripeSubscription(
      stripeSub({ customer: { id: "cus_known" } }),
    );

    expect(await planOf(user._id)).toBe("premium");
  });

  it("returns null and writes nothing for an unknown customer", async () => {
    const result = await syncFromStripeSubscription(
      stripeSub({ customer: "cus_unknown" }),
    );

    expect(result).toBeNull();
    expect(await Subscription.countDocuments()).toBe(0);
  });

  it.each(["canceled", "unpaid", "incomplete_expired"])(
    "downgrades the user to free when the status is %s",
    async (status) => {
      const user = await seedSubscriber();

      await syncFromStripeSubscription(
        stripeSub({ id: "sub_A", userId: user._id, status }),
      );

      expect(await planOf(user._id)).toBe("free");
      expect((await subsOf(user._id))[0].status).toBe(status);
    },
  );

  it.each(["trialing", "past_due"])(
    "keeps the user on premium while the status is %s",
    async (status) => {
      const user = await seedSubscriber();

      await syncFromStripeSubscription(
        stripeSub({ id: "sub_A", userId: user._id, status }),
      );

      expect(await planOf(user._id)).toBe("premium");
    },
  );

  it.each([
    ["cancel_at_period_end is set", { cancel_at_period_end: true }],
    ["cancel_at is set", { cancel_at: nowSeconds() + 3600 }],
  ])("marks cancelAtPeriodEnd when %s", async (_case, fields) => {
    const user = await createUser();

    await syncFromStripeSubscription(
      stripeSub({ userId: user._id, ...fields }),
    );

    expect((await subsOf(user._id))[0].cancelAtPeriodEnd).toBe(true);
  });

  it("stores canceledAt from canceled_at", async () => {
    const user = await seedSubscriber();
    const canceledAt = nowSeconds() - 60;

    await syncFromStripeSubscription(
      stripeSub({
        id: "sub_A",
        userId: user._id,
        status: "canceled",
        canceled_at: canceledAt,
      }),
    );

    expect((await subsOf(user._id))[0].canceledAt).toEqual(
      new Date(canceledAt * 1000),
    );
  });
});

describe("duplicate subscription guard", () => {
  it("refunds the paid invoice and cancels a second active subscription", async () => {
    const user = await seedSubscriber();
    stripe.invoicePayments.list.mockResolvedValueOnce({
      data: [{ payment: { payment_intent: { id: "pi_B" } } }],
    });

    const result = await syncFromStripeSubscription(
      stripeSub({
        id: "sub_B",
        userId: user._id,
        latest_invoice: { id: "in_B" },
      }),
    );

    expect(result).toBeNull();
    expect(stripe.invoicePayments.list).toHaveBeenCalledWith({
      invoice: "in_B",
      status: "paid",
      limit: 1,
    });
    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: "pi_B" },
      { idempotencyKey: "refund-duplicate:sub_B" },
    );
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_B");
    expect(await subsOf(user._id)).toMatchObject([
      { stripeSubscriptionId: "sub_A", status: "active" },
    ]);
    expect(await planOf(user._id)).toBe("premium");
  });

  it("cancels the duplicate without a refund when no invoice is paid", async () => {
    const user = await seedSubscriber();

    await syncFromStripeSubscription(
      stripeSub({ id: "sub_B", userId: user._id }),
    );

    expect(stripe.refunds.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_B");
  });

  it("skips the invoice lookup when the duplicate has no latest invoice", async () => {
    const user = await seedSubscriber();

    await syncFromStripeSubscription(
      stripeSub({ id: "sub_B", userId: user._id, latest_invoice: null }),
    );

    expect(stripe.invoicePayments.list).not.toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_B");
  });

  it("ignores the canceled event of the duplicate and keeps the user on premium", async () => {
    const user = await seedSubscriber();

    const result = await syncFromStripeSubscription(
      stripeSub({ id: "sub_B", userId: user._id, status: "canceled" }),
    );

    expect(result).toBeNull();
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(await subsOf(user._id)).toMatchObject([
      { stripeSubscriptionId: "sub_A", status: "active" },
    ]);
    expect(await planOf(user._id)).toBe("premium");
  });

  it("replaces a subscription that is no longer active", async () => {
    const user = await seedSubscriber({ status: "canceled" });
    await User.updateOne({ _id: user._id }, { plan: "free" });

    await syncFromStripeSubscription(
      stripeSub({ id: "sub_B", userId: user._id, interval: "year" }),
    );

    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(await subsOf(user._id)).toMatchObject([
      { stripeSubscriptionId: "sub_B", status: "active", cycle: "yearly" },
    ]);
    expect(await planOf(user._id)).toBe("premium");
  });

  it("updates the same subscription in place when its interval changes", async () => {
    const user = await seedSubscriber();

    await syncFromStripeSubscription(
      stripeSub({ id: "sub_A", userId: user._id, interval: "year" }),
    );

    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(await subsOf(user._id)).toMatchObject([
      { stripeSubscriptionId: "sub_A", cycle: "yearly" },
    ]);
  });

  it("keeps exactly one subscription when two arrive at the same time", async () => {
    const user = await createUser();

    const results = await Promise.all([
      syncFromStripeSubscription(stripeSub({ id: "sub_X", userId: user._id })),
      syncFromStripeSubscription(stripeSub({ id: "sub_Y", userId: user._id })),
    ]);

    const subs = await subsOf(user._id);
    const kept = subs[0].stripeSubscriptionId;

    expect(subs).toHaveLength(1);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith(
      kept === "sub_X" ? "sub_Y" : "sub_X",
    );
    expect(await planOf(user._id)).toBe("premium");
  });
});

describe("handleWebhookEvent", () => {
  it("processes the same event id only once", async () => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    const evt = event("customer.subscription.created", { id: sub.id });
    stripe.subscriptions.retrieve.mockResolvedValue(sub);

    await handleWebhookEvent(evt);
    await handleWebhookEvent(evt);

    expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
    expect(await StripeEvent.countDocuments({ _id: evt.id })).toBe(1);
  });

  it("forgets a failed event so that the retry is processed", async () => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    const evt = event("customer.subscription.created", { id: sub.id });
    stripe.subscriptions.retrieve
      .mockRejectedValueOnce(new Error("Stripe is down"))
      .mockResolvedValueOnce(sub);

    await expect(handleWebhookEvent(evt)).rejects.toThrow("Stripe is down");
    expect(await StripeEvent.exists({ _id: evt.id })).toBeNull();

    await handleWebhookEvent(evt);

    expect(await StripeEvent.exists({ _id: evt.id })).not.toBeNull();
    expect(await planOf(user._id)).toBe("premium");
  });

  it.each([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
  ])("re-fetches the subscription by id on %s", async (type) => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    stripe.subscriptions.retrieve.mockResolvedValue(sub);

    await handleWebhookEvent(event(type, { id: sub.id }));

    expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith(sub.id);
  });

  it("trusts the re-fetched subscription over the event payload", async () => {
    const user = await seedSubscriber();
    stripe.subscriptions.retrieve.mockResolvedValue(
      stripeSub({ id: "sub_A", userId: user._id, status: "canceled" }),
    );

    await handleWebhookEvent(
      event("customer.subscription.updated", { id: "sub_A", status: "active" }),
    );

    expect(await planOf(user._id)).toBe("free");
  });

  it("ignores a checkout session that is not a subscription", async () => {
    const evt = event("checkout.session.completed", {
      mode: "payment",
      subscription: null,
    });

    await handleWebhookEvent(evt);

    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(await StripeEvent.exists({ _id: evt.id })).not.toBeNull();
  });

  it("syncs the subscription of a completed checkout session", async () => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    stripe.subscriptions.retrieve.mockResolvedValue(sub);

    await handleWebhookEvent(
      event("checkout.session.completed", {
        mode: "subscription",
        subscription: { id: sub.id },
      }),
    );

    expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith(sub.id);
    expect(await planOf(user._id)).toBe("premium");
  });

  it("emails the user when an invoice payment fails", async () => {
    const user = await createUser({ stripeCustomerId: "cus_fail" });
    const nextAttempt = nowSeconds() + 3600;

    await handleWebhookEvent(
      event("invoice.payment_failed", {
        customer: "cus_fail",
        next_payment_attempt: nextAttempt,
      }),
    );

    expect(sendPaymentFailedEmail).toHaveBeenCalledWith(user.email, {
      nextAttemptAt: new Date(nextAttempt * 1000),
    });
  });

  it("sends a null nextAttemptAt when Stripe will not retry", async () => {
    const user = await createUser({ stripeCustomerId: "cus_fail" });

    await handleWebhookEvent(
      event("invoice.payment_failed", {
        customer: { id: "cus_fail" },
        next_payment_attempt: null,
      }),
    );

    expect(sendPaymentFailedEmail).toHaveBeenCalledWith(user.email, {
      nextAttemptAt: null,
    });
  });

  it("still records the event when the email cannot be sent", async () => {
    await createUser({ stripeCustomerId: "cus_fail" });
    sendPaymentFailedEmail.mockRejectedValueOnce(new Error("SMTP down"));
    const evt = event("invoice.payment_failed", { customer: "cus_fail" });

    await expect(handleWebhookEvent(evt)).resolves.toBeUndefined();

    expect(await StripeEvent.exists({ _id: evt.id })).not.toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("does not email anyone for an unknown customer", async () => {
    await handleWebhookEvent(
      event("invoice.payment_failed", { customer: "cus_unknown" }),
    );

    expect(sendPaymentFailedEmail).not.toHaveBeenCalled();
  });

  it("records an unhandled event type without doing anything", async () => {
    const evt = event("customer.created", { id: "cus_new" });

    await handleWebhookEvent(evt);

    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(await StripeEvent.findById(evt.id).lean()).toMatchObject({
      type: "customer.created",
    });
  });
});

describe("createCheckoutSession", () => {
  it("rejects an unknown cycle without calling Stripe", async () => {
    const user = await createUser();

    await expect(
      createCheckoutSession(user._id, "weekly"),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "cycle must be either monthly or yearly",
    });
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("rejects a user who already has an active subscription", async () => {
    const user = await seedSubscriber({ status: "past_due" });

    await expect(
      createCheckoutSession(user._id, "monthly"),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(stripe.customers.create).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("allows a new checkout after the previous subscription ended", async () => {
    const user = await seedSubscriber({ status: "canceled" });

    await expect(createCheckoutSession(user._id, "monthly")).resolves.toEqual({
      url: "https://checkout.stripe.test/s",
    });
  });

  it("creates the Stripe customer once and reuses it", async () => {
    const user = await createUser();

    await createCheckoutSession(user._id, "monthly");
    await createCheckoutSession(user._id, "yearly");

    const { stripeCustomerId } = await User.findById(user._id).lean();

    expect(stripe.customers.create).toHaveBeenCalledTimes(1);
    expect(stripe.customers.create).toHaveBeenCalledWith(
      { email: user.email, metadata: { userId: String(user._id) } },
      { idempotencyKey: `customer:${user._id}` },
    );
    expect(stripeCustomerId).toMatch(/^cus_/);
    expect(stripe.checkout.sessions.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ customer: stripeCustomerId }),
    );
  });

  it("builds the session for the chosen cycle with a short expiry", async () => {
    const user = await createUser({ stripeCustomerId: "cus_existing" });
    const before = Date.now();

    await createCheckoutSession(user._id, "yearly");

    const after = Date.now();
    const [params] = stripe.checkout.sessions.create.mock.calls[0];

    expect(params).toMatchObject({
      mode: "subscription",
      customer: "cus_existing",
      line_items: [{ price: "price_yearly_test", quantity: 1 }],
      client_reference_id: String(user._id),
      subscription_data: { metadata: { userId: String(user._id) } },
      success_url:
        "http://localhost:3000/billing/success?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "http://localhost:3000/billing/cancel",
    });
    expect(params.expires_at).toBeGreaterThanOrEqual(
      Math.floor((before + CHECKOUT_SESSION_TTL_MS) / 1000),
    );
    expect(params.expires_at).toBeLessThanOrEqual(
      Math.floor((after + CHECKOUT_SESSION_TTL_MS) / 1000),
    );
  });

  it("drops the trailing slash of CLIENT_URL", async () => {
    vi.stubEnv("CLIENT_URL", "https://app.test/");
    const user = await createUser();

    await createCheckoutSession(user._id, "monthly");

    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        cancel_url: "https://app.test/billing/cancel",
      }),
    );
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      createCheckoutSession(new User()._id, "monthly"),
    ).rejects.toMatchObject({ statusCode: 404, message: "User not found" });
  });
});

describe("createPortalSession", () => {
  it("opens the portal for the user's Stripe customer", async () => {
    const user = await createUser({ stripeCustomerId: "cus_portal" });

    await expect(createPortalSession(user._id)).resolves.toEqual({
      url: "https://billing.stripe.test/p",
    });
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: "cus_portal",
      return_url: "http://localhost:3000/settings/billing",
    });
  });

  it("reports NotFound when the user has never checked out", async () => {
    const user = await createUser();

    await expect(createPortalSession(user._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "No billing account yet",
    });
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(createPortalSession(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "User not found",
    });
  });
});

describe("confirmCheckoutSession", () => {
  it("reports NotFound when Stripe does not know the session", async () => {
    const user = await createUser();
    stripe.checkout.sessions.retrieve.mockRejectedValue(stripeInvalidRequest());

    await expect(
      confirmCheckoutSession(user._id, "cs_missing"),
    ).rejects.toMatchObject({
      statusCode: 404,
      message: "Checkout session not found",
    });
  });

  it("rethrows other Stripe errors", async () => {
    const user = await createUser();
    stripe.checkout.sessions.retrieve.mockRejectedValue(new Error("timeout"));

    await expect(confirmCheckoutSession(user._id, "cs_1")).rejects.toThrow(
      "timeout",
    );
  });

  it("hides a session that belongs to another user", async () => {
    const user = await createUser();
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      client_reference_id: String(new User()._id),
      status: "complete",
      subscription: "sub_other",
    });

    await expect(
      confirmCheckoutSession(user._id, "cs_other"),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it("syncs a completed session and reports it as paid", async () => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      client_reference_id: String(user._id),
      status: "complete",
      subscription: sub.id,
    });
    stripe.subscriptions.retrieve.mockResolvedValue(sub);

    const result = await confirmCheckoutSession(user._id, "cs_paid");

    expect(stripe.subscriptions.retrieve).toHaveBeenCalledWith(sub.id);
    expect(result).toMatchObject({
      paid: true,
      subscription: { plan: "premium", status: "active", cycle: "monthly" },
    });
  });

  it("does not sync a session that is still open", async () => {
    const user = await createUser();
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      client_reference_id: String(user._id),
      status: "open",
      subscription: null,
    });

    const result = await confirmCheckoutSession(user._id, "cs_open");

    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      paid: false,
      subscription: { plan: "free", status: null },
    });
  });
});

describe("cancelSubscription", () => {
  it("reports NotFound when the user has no subscription", async () => {
    const user = await createUser();

    await expect(cancelSubscription(user._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "No active subscription",
    });
  });

  it("reports NotFound when the subscription has already ended", async () => {
    const user = await seedSubscriber({ status: "canceled" });

    await expect(cancelSubscription(user._id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("rejects a second cancel at period end", async () => {
    const user = await seedSubscriber({ cancelAtPeriodEnd: true });

    await expect(cancelSubscription(user._id)).rejects.toMatchObject({
      statusCode: 409,
      message: "This subscription is already set to cancel",
    });
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("schedules the cancel at period end and keeps premium", async () => {
    const user = await seedSubscriber();
    stripe.subscriptions.update.mockResolvedValue(
      stripeSub({ id: "sub_A", userId: user._id, cancel_at_period_end: true }),
    );

    const result = await cancelSubscription(user._id);

    expect(stripe.subscriptions.update).toHaveBeenCalledWith("sub_A", {
      cancel_at_period_end: true,
    });
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      plan: "premium",
      status: "active",
      cancelAtPeriodEnd: true,
    });
  });

  it("cancels immediately even when a cancel is already scheduled", async () => {
    const user = await seedSubscriber({ cancelAtPeriodEnd: true });
    stripe.subscriptions.cancel.mockResolvedValue(
      stripeSub({ id: "sub_A", userId: user._id, status: "canceled" }),
    );

    const result = await cancelSubscription(user._id, { immediate: true });

    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_A");
    expect(result).toMatchObject({
      plan: "free",
      status: "canceled",
      cycle: null,
    });
  });

  it("reports NotFound when Stripe no longer has the subscription", async () => {
    const user = await seedSubscriber();
    stripe.subscriptions.update.mockRejectedValue(stripeInvalidRequest());

    await expect(cancelSubscription(user._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "No active subscription",
    });
  });
});

describe("getSubscription", () => {
  it("describes a user who has never subscribed", async () => {
    const user = await createUser();

    await expect(getSubscription(user._id)).resolves.toEqual({
      plan: "free",
      status: null,
      cycle: null,
      currentPeriodEnd: null,
      canceledAt: null,
      cancelAtPeriodEnd: false,
    });
  });

  it("shows the cycle and period end of an active subscription", async () => {
    const periodEnd = new Date(Date.now() + 3600_000);
    const user = await seedSubscriber({ currentPeriodEnd: periodEnd });

    await expect(getSubscription(user._id)).resolves.toMatchObject({
      plan: "premium",
      status: "active",
      cycle: "monthly",
      currentPeriodEnd: periodEnd,
    });
  });

  it("hides the cycle and period end once the subscription has ended", async () => {
    const canceledAt = new Date();
    const user = await seedSubscriber({
      status: "canceled",
      currentPeriodEnd: new Date(),
      canceledAt,
    });

    await expect(getSubscription(user._id)).resolves.toMatchObject({
      status: "canceled",
      cycle: null,
      currentPeriodEnd: null,
      canceledAt,
    });
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(getSubscription(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
