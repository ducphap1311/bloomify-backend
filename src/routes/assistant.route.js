// libs
import { Router } from "express";
// controllers
import {
  ask,
  clearMessages,
  getMessages,
} from "../controllers/assistant.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
// services
import { getUserPlan } from "../services/plan.service.js";
// others
import { askBody } from "../validations/assistant.validation.js";
import {
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_DAILY_LIMIT_TIMEZONE,
  ASSISTANT_DAILY_LIMIT_WINDOW_MS,
  ASSISTANT_RATE_LIMIT_MAX,
  ASSISTANT_RATE_LIMIT_WINDOW_MS,
  PLAN_LIMIT_CODE,
  PLANS,
} from "../constants/index.js";

const assistantRouter = Router();

const askLimiter = createRateLimiter({
  windowMs: ASSISTANT_RATE_LIMIT_WINDOW_MS,
  limit: ASSISTANT_RATE_LIMIT_MAX,
  keyGenerator: (req) => req.user.sub,
  msg: "Too many questions, please slow down",
});

const loadPlan = async (req, res, next) => {
  req.plan = await getUserPlan(req.user.sub);
  next();
};

const dailyLimitBody = (req) => {
  const limit = ASSISTANT_DAILY_LIMITS[req.plan];

  if (req.plan !== PLANS.FREE) {
    return {
      msg: `You have reached the limit of ${limit} questions per day, please try again tomorrow`,
    };
  }

  return {
    msg: `You have used your ${limit} free questions for today. Upgrade to Premium to ask up to ${ASSISTANT_DAILY_LIMITS[PLANS.PREMIUM]} questions per day`,
    code: PLAN_LIMIT_CODE,
  };
};

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: ASSISTANT_DAILY_LIMIT_TIMEZONE,
  }).format(new Date());

const dailyAskLimiter = createRateLimiter({
  windowMs: ASSISTANT_DAILY_LIMIT_WINDOW_MS,
  limit: (req) => ASSISTANT_DAILY_LIMITS[req.plan],
  keyGenerator: (req) => `${req.user.sub}:${today()}`,
  skipFailedRequests: true,
  headers: false,
  body: dailyLimitBody,
});

assistantRouter.use(checkAuth);

assistantRouter
  .route("/ask")
  .post(
    askLimiter,
    loadPlan,
    dailyAskLimiter,
    validate({ body: askBody }),
    ask,
  );
assistantRouter.route("/messages").get(getMessages).delete(clearMessages);

export default assistantRouter;
