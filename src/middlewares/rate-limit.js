// libs
import rateLimit from "express-rate-limit";
import { StatusCodes } from "http-status-codes";
// others
import { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from "../constants/index.js";

export const createRateLimiter = ({
  windowMs = RATE_LIMIT_WINDOW_MS,
  limit = RATE_LIMIT_MAX,
  msg = "Too many requests, please try again later",
  body,
  keyGenerator,
  skipSuccessfulRequests = false,
  skipFailedRequests = false,
  headers = true,
} = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: headers,
    legacyHeaders: headers,
    skipSuccessfulRequests,
    skipFailedRequests,
    ...(keyGenerator && { keyGenerator }),
    handler: (req, res) =>
      res
        .status(StatusCodes.TOO_MANY_REQUESTS)
        .json(body ? body(req) : { msg }),
  });

export const searchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user.sub,
  msg: "Too many searches, please slow down",
});
