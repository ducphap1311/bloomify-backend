// libs
import rateLimit from "express-rate-limit";
import { StatusCodes } from "http-status-codes";
// others
import { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from "../constants/index.js";

// express-rate-limit mac dinh goi res.send(string) => Content-Type: text/html,
// FE goi res.json() se throw. Ep ve cung shape { msg } voi errorHandler.
export const createRateLimiter = ({
  windowMs = RATE_LIMIT_WINDOW_MS,
  limit = RATE_LIMIT_MAX,
  msg = "Too many requests, please try again later",
} = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    handler: (req, res) =>
      res.status(StatusCodes.TOO_MANY_REQUESTS).json({ msg }),
  });
