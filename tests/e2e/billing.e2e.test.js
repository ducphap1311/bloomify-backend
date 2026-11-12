import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sendPaymentFailedEmail } from "../../src/integrations/mailer.js";
import { FREE_LIMITS, PLAN_LIMIT_CODE } from "../../src/constants/index.js";
import { startServer } from "../helpers/server.js";
import {
  nowSeconds,
  signedWebhook,
  stripe,
  stripeSub,
} from "../helpers/stripe.js";

vi.mock("../../src/integrations/stripe.js", async (importOriginal) => {
  const helpers = await import("../helpers/stripe.js");

  return { ...(await importOriginal()), getStripe: () => helpers.stripe };
});

vi.mock("../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

let server;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

const register = async () => {
  const email = `buyer-${randomUUID()}@test.com`;
  await request(server.url)
    .post("/api/v1/auth/sign-up")
    .send({ username: "buyer", email, password: "Passw0rd!" });
  const signIn = await request(server.url)
    .post("/api/v1/auth/sign-in")
    .send({ email, password: "Passw0rd!" });
  const auth = `Bearer ${signIn.body.accessToken}`;
  const me = await request(server.url)
    .get("/api/v1/users/me")
    .set("Authorization", auth);

  const as = (method, path, body) =>
    request(server.url)[method](path).set("Authorization", auth).send(body);

  return { email, userId: me.body.user._id, as };
};

const stripeSends = (type, object) => {
  const { payload, signature } = signedWebhook({
    id: `evt_${randomUUID()}`,
    type,
    data: { object },
  });

  return request(server.url)
    .post("/api/v1/billing/webhook")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", signature)
    .send(payload);
};

const planOf = async (as) =>
  (await as("get", "/api/v1/billing/subscription")).body.subscription;

describe("upgrade journey", () => {
  it("upgrades a free user, survives a failed payment and returns to free after canceling", async () => {
    const { email, userId, as } = await register();

    for (let i = 0; i < FREE_LIMITS.PLAYLISTS; i += 1) {
      expect(
        (await as("post", "/api/v1/playlists", { name: `P${i}` })).status,
      ).toBe(201);
    }
    const blocked = await as("post", "/api/v1/playlists", { name: "Sixth" });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe(PLAN_LIMIT_CODE);

    const checkout = await as("post", "/api/v1/billing/checkout-session", {
      cycle: "monthly",
    });
    expect(checkout.status).toBe(201);

    const { id: customerId } =
      await stripe.customers.create.mock.results[0].value;
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: customerId,
        client_reference_id: userId,
        subscription_data: { metadata: { userId } },
      }),
    );

    const subscription = stripeSub({
      id: "sub_paid",
      userId,
      customer: customerId,
    });
    stripe.subscriptions.retrieve.mockResolvedValue(subscription);

    const completed = await stripeSends("checkout.session.completed", {
      mode: "subscription",
      subscription: "sub_paid",
      client_reference_id: userId,
    });
    expect(completed.status).toBe(200);

    stripe.checkout.sessions.retrieve.mockResolvedValue({
      client_reference_id: userId,
      status: "complete",
      subscription: "sub_paid",
    });
    const success = await as("get", "/api/v1/billing/checkout-session/cs_1");
    expect(success.body).toMatchObject({
      paid: true,
      subscription: { plan: "premium", status: "active", cycle: "monthly" },
    });

    expect(
      (await as("post", "/api/v1/playlists", { name: "Sixth" })).status,
    ).toBe(201);
    expect(
      (
        await as("post", "/api/v1/billing/checkout-session", {
          cycle: "yearly",
        })
      ).status,
    ).toBe(409);

    stripe.subscriptions.retrieve.mockResolvedValue({
      ...subscription,
      status: "past_due",
    });
    const nextAttempt = nowSeconds() + 24 * 60 * 60;
    expect(
      (
        await stripeSends("invoice.payment_failed", {
          customer: customerId,
          next_payment_attempt: nextAttempt,
        })
      ).status,
    ).toBe(200);
    expect(
      (await stripeSends("customer.subscription.updated", { id: "sub_paid" }))
        .status,
    ).toBe(200);
    expect(sendPaymentFailedEmail).toHaveBeenCalledWith(email, {
      nextAttemptAt: new Date(nextAttempt * 1000),
    });
    expect(await planOf(as)).toMatchObject({
      plan: "premium",
      status: "past_due",
    });

    stripe.subscriptions.update.mockResolvedValue({
      ...subscription,
      cancel_at_period_end: true,
    });
    const cancel = await as("post", "/api/v1/billing/cancel");
    expect(cancel.body.subscription).toMatchObject({
      plan: "premium",
      cancelAtPeriodEnd: true,
    });

    stripe.subscriptions.retrieve.mockResolvedValue({
      ...subscription,
      status: "canceled",
      canceled_at: nowSeconds(),
    });
    expect(
      (await stripeSends("customer.subscription.deleted", { id: "sub_paid" }))
        .status,
    ).toBe(200);
    expect(await planOf(as)).toMatchObject({
      plan: "free",
      status: "canceled",
    });
    expect(
      (await as("post", "/api/v1/playlists", { name: "Seventh" })).status,
    ).toBe(403);
  });

  it("refunds and cancels a second subscription paid from another tab", async () => {
    const { userId, as } = await register();

    const tabA = await as("post", "/api/v1/billing/checkout-session", {
      cycle: "monthly",
    });
    const tabB = await as("post", "/api/v1/billing/checkout-session", {
      cycle: "yearly",
    });
    expect([tabA.status, tabB.status]).toEqual([201, 201]);

    const first = stripeSub({ id: "sub_first", userId });
    const second = stripeSub({
      id: "sub_second",
      userId,
      interval: "year",
      latest_invoice: "in_second",
    });
    stripe.subscriptions.retrieve.mockImplementation(async (id) =>
      id === "sub_first" ? first : second,
    );
    stripe.invoicePayments.list.mockResolvedValue({
      data: [{ payment: { payment_intent: "pi_second" } }],
    });

    await stripeSends("checkout.session.completed", {
      mode: "subscription",
      subscription: "sub_first",
    });
    await stripeSends("checkout.session.completed", {
      mode: "subscription",
      subscription: "sub_second",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      { payment_intent: "pi_second" },
      { idempotencyKey: "refund-duplicate:sub_second" },
    );
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_second");

    stripe.subscriptions.retrieve.mockImplementation(async (id) =>
      id === "sub_first" ? first : { ...second, status: "canceled" },
    );
    expect(
      (
        await stripeSends("customer.subscription.deleted", {
          id: "sub_second",
        })
      ).status,
    ).toBe(200);

    expect(await planOf(as)).toMatchObject({
      plan: "premium",
      status: "active",
      cycle: "monthly",
    });
  });
});
