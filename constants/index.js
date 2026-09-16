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
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;

export const HISTORY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const HISTORY_PAGE_SIZE = 25;
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const RATE_LIMIT_MAX = 10;

export const PLANS = { FREE: "free", PREMIUM: "premium" };

export const PLAN_LIMIT_CODE = "PLAN_LIMIT_REACHED";

export const FREE_LIMITS = {
  PLAYLISTS: 5,
  SONGS_PER_PLAYLIST: 50,
  LIKED_SONGS: 100,
  HISTORY_ENTRIES: 50,
};

export const BILLING_CYCLES = { MONTHLY: "monthly", YEARLY: "yearly" };

export const ACTIVE_SUB_STATUSES = ["active", "trialing", "past_due"];

export const STRIPE_EVENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
