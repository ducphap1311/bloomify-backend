import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import User from "../../../src/models/user.model.js";
import Subscription from "../../../src/models/subscription.model.js";
import StripeEvent from "../../../src/models/stripe-event.model.js";
import { bearer, createUser } from "../../helpers/factories.js";
import { signedWebhook, stripe, stripeSub } from "../../helpers/stripe.js";

vi.mock("../../../src/integrations/stripe.js", async (importOriginal) => {
  const helpers = await import("../../helpers/stripe.js");

  return { ...(await importOriginal()), getStripe: () => helpers.stripe };
});

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const event = (type, object) => ({
  id: `evt_${randomUUID()}`,
  type,
  data: { object },
});

const postWebhook = (payload, signature) => {
  const req = request(app)
    .post("/api/v1/billing/webhook")
    .set("Content-Type", "application/json");

  return signature
    ? req.set("Stripe-Signature", signature).send(payload)
    : req.send(payload);
};

const planOf = async (userId) => (await User.findById(userId).lean()).plan;

describe("POST /billing/webhook", () => {
  it("accepts a correctly signed event without a user token", async () => {
    const user = await createUser();
    const sub = stripeSub({ userId: user._id });
    stripe.subscriptions.retrieve.mockResolvedValue(sub);
    const { payload, signature } = signedWebhook(
      event("customer.subscription.created", { id: sub.id }),
    );

    const res = await postWebhook(payload, signature);

    expect(res.status).toBe(200);
    expect(await planOf(user._id)).toBe("premium");
  });

  it("rejects a request without a signature", async () => {
    const { payload } = signedWebhook(event("customer.subscription.created"));

    const res = await postWebhook(payload);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "Invalid Stripe signature" });
    expect(await StripeEvent.countDocuments()).toBe(0);
  });

  it("rejects a payload signed with another secret", async () => {
    const { payload, signature } = signedWebhook(
      event("customer.subscription.created", { id: "sub_1" }),
      "whsec_attacker",
    );

    const res = await postWebhook(payload, signature);

    expect(res.status).toBe(400);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it("rejects a payload that was changed after signing", async () => {
    const { payload, signature } = signedWebhook(
      event("customer.subscription.created", { id: "sub_1" }),
    );

    const res = await postWebhook(payload.replace("sub_1", "sub_2"), signature);

    expect(res.status).toBe(400);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it("responds 500 so that Stripe retries when processing fails", async () => {
    stripe.subscriptions.retrieve.mockRejectedValue(new Error("Stripe down"));
    const { payload, signature } = signedWebhook(
      event("customer.subscription.updated", { id: "sub_1" }),
    );

    const res = await postWebhook(payload, signature);

    expect(res.status).toBe(500);
    expect(await StripeEvent.countDocuments()).toBe(0);
  });
});

describe("billing routes", () => {
  it("creates a checkout session for a valid cycle", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/billing/checkout-session")
      .set("Authorization", bearer(user))
      .send({ cycle: "monthly" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ url: "https://checkout.stripe.test/s" });
  });

  it("rejects an unknown cycle before calling Stripe", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/billing/checkout-session")
      .set("Authorization", bearer(user))
      .send({ cycle: "weekly" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "cycle must be either monthly or yearly",
      errors: { cycle: "cycle must be either monthly or yearly" },
    });
    expect(stripe.customers.create).not.toHaveBeenCalled();
  });

  it("returns the subscription of the signed-in user", async () => {
    const user = await createUser();

    const res = await request(app)
      .get("/api/v1/billing/subscription")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(200);
    expect(res.body.subscription).toMatchObject({
      plan: "free",
      status: null,
    });
  });

  it("passes the session id from the URL to Stripe", async () => {
    const user = await createUser();
    stripe.checkout.sessions.retrieve.mockResolvedValue({
      client_reference_id: String(user._id),
      status: "open",
    });

    const res = await request(app)
      .get("/api/v1/billing/checkout-session/cs_test_123")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ paid: false });
    expect(stripe.checkout.sessions.retrieve).toHaveBeenCalledWith(
      "cs_test_123",
    );
  });

  it("only cancels immediately when immediate is the boolean true", async () => {
    const user = await createUser({ plan: "premium" });
    await Subscription.create({
      userId: user._id,
      stripeSubscriptionId: "sub_A",
      status: "active",
    });
    stripe.subscriptions.update.mockResolvedValue(
      stripeSub({ id: "sub_A", userId: user._id, cancel_at_period_end: true }),
    );

    const res = await request(app)
      .post("/api/v1/billing/cancel")
      .set("Authorization", bearer(user))
      .send({ immediate: "true" });

    expect(res.status).toBe(200);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    expect(res.body.subscription.cancelAtPeriodEnd).toBe(true);
  });

  it("reports 404 when there is nothing to cancel", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/billing/cancel")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ msg: "No active subscription" });
  });
});
