export const REFRESH_COOKIE = "refreshToken";
export const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.REFRESH_COOKIE_SAMESITE,
  path: "/",
  maxAge: REFRESH_TTL_MS,
  domain: process.env.REFRESH_COOKIE_DOMAIN,
};
