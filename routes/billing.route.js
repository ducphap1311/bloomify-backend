// libs
import { Router } from "express";
// controllers
import {
  confirmCheckoutSession,
  createCheckoutSession,
  createPortalSession,
  getSubscription,
} from "../controllers/billing.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";

const billingRouter = Router();

// Mỗi lần gọi là một request sang Stripe, chặn người spam nút Upgrade.
const billingLimiter = createRateLimiter({
  limit: 20,
  msg: "Too many billing requests, please try again in 15 minutes",
});

// Webhook KHÔNG nằm trong router này: router.use chạy trước cả việc match route
// nên Stripe sẽ dính 401 trước khi tới được handler.
billingRouter.use(checkAuth);

billingRouter.route("/subscription").get(getSubscription);
billingRouter
  .route("/checkout-session")
  .post(billingLimiter, createCheckoutSession);
billingRouter.route("/checkout-session/:id").get(confirmCheckoutSession);
billingRouter
  .route("/portal-session")
  .post(billingLimiter, createPortalSession);

export default billingRouter;
