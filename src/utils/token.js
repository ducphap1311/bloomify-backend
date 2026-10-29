// libs
import crypto from "node:crypto";
// config
import { refreshCookieOptions } from "../config/cookie.js";
// others
import { REFRESH_COOKIE } from "../constants/index.js";

export const generateRefreshToken = () => {
  const raw = crypto.randomBytes(40).toString("hex");
  const hash = crypto.createHash("sha256").update(raw).digest("hex");
  return { raw, hash };
};

export const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");

export const setRefreshCookie = (res, raw) =>
  res.cookie(REFRESH_COOKIE, raw, refreshCookieOptions);

export const clearRefreshCookie = (res) =>
  res.clearCookie(REFRESH_COOKIE, {
    ...refreshCookieOptions,
    maxAge: undefined,
  });

export const generateOtp = () =>
  String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
