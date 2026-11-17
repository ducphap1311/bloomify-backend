// libs
import { Router } from "express";
// controllers
import {
  ask,
  askStream,
  clearMessages,
  getMessages,
} from "../controllers/assistant.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
// others
import { askBody } from "../validations/assistant.validation.js";
import {
  ASSISTANT_RATE_LIMIT_MAX,
  ASSISTANT_RATE_LIMIT_WINDOW_MS,
} from "../constants/index.js";

const assistantRouter = Router();

const askLimiter = createRateLimiter({
  windowMs: ASSISTANT_RATE_LIMIT_WINDOW_MS,
  limit: ASSISTANT_RATE_LIMIT_MAX,
  keyGenerator: (req) => req.user.sub,
  msg: "Too many questions, please slow down",
});

assistantRouter.use(checkAuth);

assistantRouter
  .route("/ask")
  .post(askLimiter, validate({ body: askBody }), ask);
assistantRouter
  .route("/ask/stream")
  .post(askLimiter, validate({ body: askBody }), askStream);
assistantRouter.route("/messages").get(getMessages).delete(clearMessages);

export default assistantRouter;
