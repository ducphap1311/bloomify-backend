// libs
import express, { Router } from "express";
// controllers
import {
  cancelSubscription,
  confirmCheckoutSession,
  createCheckoutSession,
  createPortalSession,
  getSubscription,
  stripeWebhook,
} from "../controllers/billing.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
// others
import { checkoutSessionBody } from "../validations/billing.validation.js";

const billingRouter = Router();

const billingLimiter = createRateLimiter({
  limit: 20,
  msg: "Too many billing requests, please try again in 15 minutes",
  keyGenerator: (req) => req.user.sub,
});

billingRouter.use(checkAuth);

billingRouter
  .route("/checkout-session")
  .post(
    billingLimiter,
    validate({ body: checkoutSessionBody }),
    createCheckoutSession,
  );
billingRouter.route("/subscription").get(getSubscription);
billingRouter.route("/checkout-session/:id").get(confirmCheckoutSession);
billingRouter
  .route("/portal-session")
  .post(billingLimiter, createPortalSession);
billingRouter.route("/cancel").post(billingLimiter, cancelSubscription);

export const billingWebhookRouter = Router();

billingWebhookRouter
  .route("/")
  .post(express.raw({ type: "application/json" }), stripeWebhook);

export default billingRouter;
