// models
import User from "../models/user.model.js";
import Subscription from "../models/subscription.model.js";
import StripeEvent from "../models/stripe-event.model.js";
// errors
import { BadRequest, Conflict, NotFound } from "../errors/index.js";
// services
import { queueEmail } from "./email.service.js";
// others
import { getClientUrl, getStripe } from "../integrations/stripe.js";
import {
  ACTIVE_SUB_STATUSES,
  BILLING_CYCLES,
  CHECKOUT_SESSION_TTL_MS,
  EMAIL_JOBS,
  PLANS,
} from "../constants/index.js";

const idOf = (value) =>
  typeof value === "string" ? value : (value?.id ?? null);

const priceIdFor = (cycle) =>
  ({
    [BILLING_CYCLES.MONTHLY]: process.env.STRIPE_PRICE_PREMIUM_MONTHLY,
    [BILLING_CYCLES.YEARLY]: process.env.STRIPE_PRICE_PREMIUM_YEARLY,
  })[cycle] ?? null;

const cycleOf = (stripeSub) => {
  const interval = stripeSub.items?.data?.[0]?.price?.recurring?.interval;

  if (interval === "month") return BILLING_CYCLES.MONTHLY;
  if (interval === "year") return BILLING_CYCLES.YEARLY;

  return null;
};

const periodEndOf = (stripeSub) => {
  const seconds =
    stripeSub.current_period_end ??
    stripeSub.items?.data?.[0]?.current_period_end ??
    null;

  return seconds ? new Date(seconds * 1000) : null;
};

const cancelAtPeriodEndOf = (stripeSub) =>
  !!stripeSub.cancel_at_period_end || !!stripeSub.cancel_at;

const resolveUserId = async (stripeSub) => {
  const fromMetadata = stripeSub.metadata?.userId;

  if (fromMetadata) return fromMetadata;

  const user = await User.findOne({
    stripeCustomerId: idOf(stripeSub.customer),
  })
    .select("_id")
    .lean();

  return user?._id ?? null;
};

const getOrCreateCustomer = async (userId) => {
  const user = await User.findById(userId).select("email stripeCustomerId");

  if (!user) throw new NotFound("User not found");
  if (user.stripeCustomerId) return user.stripeCustomerId;

  const customer = await getStripe().customers.create(
    {
      email: user.email,
      metadata: { userId: String(user._id) },
    },
    { idempotencyKey: `customer:${user._id}` },
  );

  await User.updateOne({ _id: user._id }, { stripeCustomerId: customer.id });

  return customer.id;
};

const createCheckoutSession = async (userId, cycle) => {
  const priceId = priceIdFor(cycle);

  if (!priceId) {
    throw new BadRequest("cycle must be either monthly or yearly");
  }

  const existing = await Subscription.findOne({ userId }).lean();

  if (existing && ACTIVE_SUB_STATUSES.includes(existing.status)) {
    throw new Conflict(
      "You already have an active subscription. Manage it in the billing portal.",
    );
  }

  const customer = await getOrCreateCustomer(userId);
  const clientUrl = getClientUrl();

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: priceId, quantity: 1 }],
    client_reference_id: String(userId),
    subscription_data: { metadata: { userId: String(userId) } },
    success_url: `${clientUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${clientUrl}/billing/cancel`,
    expires_at: Math.floor((Date.now() + CHECKOUT_SESSION_TTL_MS) / 1000),
  });

  return { url: session.url };
};

const createPortalSession = async (userId) => {
  const user = await User.findById(userId).select("stripeCustomerId").lean();

  if (!user) throw new NotFound("User not found");
  if (!user.stripeCustomerId) throw new NotFound("No billing account yet");

  const session = await getStripe().billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${getClientUrl()}/settings/billing`,
  });

  return { url: session.url };
};

const paidPaymentIntentOf = async (invoiceId) => {
  if (!invoiceId) return null;

  const { data } = await getStripe().invoicePayments.list({
    invoice: invoiceId,
    status: "paid",
    limit: 1,
  });

  return idOf(data[0]?.payment?.payment_intent);
};

const cancelDuplicateSubscription = async (stripeSub, userId, keptId) => {
  const paymentIntent = await paidPaymentIntentOf(
    idOf(stripeSub.latest_invoice),
  );

  if (paymentIntent) {
    await getStripe().refunds.create(
      { payment_intent: paymentIntent },
      { idempotencyKey: `refund-duplicate:${stripeSub.id}` },
    );
  }

  await getStripe().subscriptions.cancel(stripeSub.id);

  console.warn(
    `[billing] canceled duplicate subscription ${stripeSub.id} of user ${userId}, kept ${keptId}`,
  );
};

const applySubscription = async (userId, stripeSub) => {
  const status = stripeSub.status;
  const isActive = ACTIVE_SUB_STATUSES.includes(status);
  const existing = await Subscription.findOne({ userId }).lean();

  const hasOtherActive =
    existing &&
    existing.stripeSubscriptionId !== stripeSub.id &&
    ACTIVE_SUB_STATUSES.includes(existing.status);

  if (hasOtherActive) {
    if (isActive) {
      await cancelDuplicateSubscription(
        stripeSub,
        userId,
        existing.stripeSubscriptionId,
      );
    }

    return null;
  }

  await Subscription.findOneAndUpdate(
    {
      userId,
      $or: [
        { stripeSubscriptionId: stripeSub.id },
        { status: { $nin: ACTIVE_SUB_STATUSES } },
      ],
    },
    {
      userId,
      stripeSubscriptionId: stripeSub.id,
      stripePriceId: idOf(stripeSub.items?.data?.[0]?.price),
      cycle: cycleOf(stripeSub),
      status,
      currentPeriodEnd: periodEndOf(stripeSub),
      canceledAt: stripeSub.canceled_at
        ? new Date(stripeSub.canceled_at * 1000)
        : null,
      cancelAtPeriodEnd: cancelAtPeriodEndOf(stripeSub),
    },
    { upsert: true },
  );

  const plan = isActive ? PLANS.PREMIUM : PLANS.FREE;

  await User.updateOne({ _id: userId }, { plan });

  return { userId, plan, status };
};

const syncFromStripeSubscription = async (stripeSub) => {
  const userId = await resolveUserId(stripeSub);

  if (!userId) return null;

  try {
    return await applySubscription(userId, stripeSub);
  } catch (error) {
    if (error.code !== 11000) throw error;

    return applySubscription(userId, stripeSub);
  }
};

const getSubscription = async (userId) => {
  const [user, subscription] = await Promise.all([
    User.findById(userId).select("plan").lean(),
    Subscription.findOne({ userId }).lean(),
  ]);

  if (!user) throw new NotFound("User not found");

  const isActive = ACTIVE_SUB_STATUSES.includes(subscription?.status);

  return {
    plan: user.plan ?? PLANS.FREE,
    status: subscription?.status ?? null,
    cycle: isActive ? (subscription.cycle ?? null) : null,
    currentPeriodEnd: isActive ? (subscription.currentPeriodEnd ?? null) : null,
    canceledAt: subscription?.canceledAt ?? null,
    cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd ?? false,
  };
};

const confirmCheckoutSession = async (userId, sessionId) => {
  let session;

  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId);
  } catch (error) {
    if (error.type === "StripeInvalidRequestError") {
      throw new NotFound("Checkout session not found");
    }

    throw error;
  }

  if (session.client_reference_id !== String(userId)) {
    throw new NotFound("Checkout session not found");
  }

  const paid = session.status === "complete";

  if (paid && session.subscription) {
    const stripeSub = await getStripe().subscriptions.retrieve(
      idOf(session.subscription),
    );

    await syncFromStripeSubscription(stripeSub);
  }

  return { paid, subscription: await getSubscription(userId) };
};

const notify = async (send) => {
  try {
    await send();
  } catch (error) {
    console.error("[billing] email failed:", error.message);
  }
};

const cancelSubscription = async (userId, { immediate = false } = {}) => {
  const existing = await Subscription.findOne({ userId }).lean();

  if (!existing || !ACTIVE_SUB_STATUSES.includes(existing.status)) {
    throw new NotFound("No active subscription");
  }

  if (!immediate && existing.cancelAtPeriodEnd) {
    throw new Conflict("This subscription is already set to cancel");
  }

  let stripeSub;

  try {
    stripeSub = immediate
      ? await getStripe().subscriptions.cancel(existing.stripeSubscriptionId)
      : await getStripe().subscriptions.update(existing.stripeSubscriptionId, {
          cancel_at_period_end: true,
        });
  } catch (error) {
    if (error.type === "StripeInvalidRequestError") {
      throw new NotFound("No active subscription");
    }

    throw error;
  }

  await syncFromStripeSubscription(stripeSub);

  return getSubscription(userId);
};

const applyWebhookEvent = async (event) => {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;

      if (session.mode !== "subscription" || !session.subscription) return;

      const stripeSub = await getStripe().subscriptions.retrieve(
        idOf(session.subscription),
      );

      await syncFromStripeSubscription(stripeSub);
      return;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const stripeSub = await getStripe().subscriptions.retrieve(
        event.data.object.id,
      );

      await syncFromStripeSubscription(stripeSub);
      return;
    }

    case "invoice.payment_failed": {
      const invoice = event.data.object;

      const user = await User.findOne({
        stripeCustomerId: idOf(invoice.customer),
      })
        .select("email")
        .lean();

      if (!user) return;

      await notify(() =>
        queueEmail(EMAIL_JOBS.PAYMENT_FAILED, {
          to: user.email,
          nextAttemptAt: invoice.next_payment_attempt
            ? new Date(invoice.next_payment_attempt * 1000)
            : null,
        }),
      );

      return;
    }

    default:
      return;
  }
};

const handleWebhookEvent = async (event) => {
  try {
    await StripeEvent.create({ _id: event.id, type: event.type });
  } catch (error) {
    if (error.code === 11000) return;

    throw error;
  }

  try {
    await applyWebhookEvent(event);
  } catch (error) {
    await StripeEvent.deleteOne({ _id: event.id });

    throw error;
  }
};

export {
  cancelSubscription,
  confirmCheckoutSession,
  createCheckoutSession,
  createPortalSession,
  getOrCreateCustomer,
  getSubscription,
  handleWebhookEvent,
  syncFromStripeSubscription,
};
