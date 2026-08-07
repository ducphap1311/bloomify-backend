import { REFRESH_COOKIE, REFRESH_TTL_MS } from "../constants/index.js";

export const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.REFRESH_COOKIE_SAMESITE,
  path: "/",
  maxAge: REFRESH_TTL_MS,
  domain: process.env.REFRESH_COOKIE_DOMAIN,
};

export const setRefreshCookie = (res, raw) =>
  res.cookie(REFRESH_COOKIE, raw, refreshCookieOptions);

export const clearRefreshCookie = (res) =>
  res.clearCookie(REFRESH_COOKIE, {
    ...refreshCookieOptions,
    maxAge: undefined,
  });
