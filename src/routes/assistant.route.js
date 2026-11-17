// libs
import { Router } from "express";
// controllers
import { ask } from "../controllers/assistant.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
// others
import { askBody } from "../validations/assistant.validation.js";
import { ASSISTANT_RATE_LIMIT_MAX } from "../constants/index.js";

const assistantRouter = Router();

const askLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: ASSISTANT_RATE_LIMIT_MAX,
  keyGenerator: (req) => req.user.sub,
  msg: "Too many questions, please slow down",
});

assistantRouter.use(checkAuth);

assistantRouter
  .route("/ask")
  .post(askLimiter, validate({ body: askBody }), ask);

export default assistantRouter;
