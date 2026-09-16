// libs
import rateLimit from "express-rate-limit";
import { StatusCodes } from "http-status-codes";
// others
import { RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from "../constants/index.js";

// express-rate-limit mặc định gọi res.send(string) => Content-Type: text/html,
// FE gọi res.json() sẽ throw. Ép về cùng shape { msg } với errorHandler.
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
