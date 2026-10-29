// libs
import { StatusCodes } from "http-status-codes";
// services
import * as billingService from "../services/billing.service.js";
// integrations
import { getStripe } from "../integrations/stripe.js";

export const createCheckoutSession = async (req, res) => {
  const { cycle } = req.body;

  const { url } = await billingService.createCheckoutSession(
    req.user.sub,
    cycle,
  );

  res.status(StatusCodes.CREATED).json({ url });
};

export const createPortalSession = async (req, res) => {
  const { url } = await billingService.createPortalSession(req.user.sub);

  res.status(StatusCodes.CREATED).json({ url });
};

export const confirmCheckoutSession = async (req, res) => {
  const { paid, subscription } = await billingService.confirmCheckoutSession(
    req.user.sub,
    req.params.id,
  );

  res.status(StatusCodes.OK).json({ paid, subscription });
};

export const getSubscription = async (req, res) => {
  const subscription = await billingService.getSubscription(req.user.sub);

  res.status(StatusCodes.OK).json({ subscription });
};

export const stripeWebhook = async (req, res) => {
  const stripe = getStripe();

  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return res
      .status(StatusCodes.BAD_REQUEST)
      .json({ msg: "Invalid Stripe signature" });
  }

  await billingService.handleWebhookEvent(event);

  res.sendStatus(StatusCodes.OK);
};

export const cancelSubscription = async (req, res) => {
  const subscription = await billingService.cancelSubscription(req.user.sub, {
    immediate: req.body?.immediate === true,
  });

  res.status(StatusCodes.OK).json({ subscription });
};
