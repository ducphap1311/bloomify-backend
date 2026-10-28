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
export const AVATAR_CONTENT_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
export const PRESIGNED_UPLOAD_TTL_SECONDS = 5 * 60;

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const RATE_LIMIT_MAX = 10;

export const PLANS = { FREE: "free", PREMIUM: "premium" };

export const PLAN_LIMIT_CODE = "PLAN_LIMIT_REACHED";

export const PASSWORD_NOT_SET_CODE = "PASSWORD_NOT_SET";
export const PASSWORD_ALREADY_SET_CODE = "PASSWORD_ALREADY_SET";
export const INVALID_PASSWORD_CODE = "INVALID_PASSWORD";

export const FREE_LIMITS = {
  PLAYLISTS: 5,
  SONGS_PER_PLAYLIST: 50,
  LIKED_SONGS: 100,
  HISTORY_ENTRIES: 50,
};

export const BILLING_CYCLES = { MONTHLY: "monthly", YEARLY: "yearly" };

export const ACTIVE_SUB_STATUSES = ["active", "trialing", "past_due"];

export const STRIPE_EVENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const CHECKOUT_SESSION_TTL_MS = 30 * 60 * 1000;

export const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(",") ?? [
  "http://localhost:3000",
];

export const USER_ROLES = { USER: "user", ADMIN: "admin" };

export const CHAT_SENDERS = { USER: "user", ADMIN: "admin" };
export const CHAT_TEXT_MAX = 1000;
export const CHAT_CLIENT_ID_MAX = 64;
export const CHAT_PAGE_SIZE = 30;
export const CHAT_PAGE_MAX = 100;
export const CHAT_CONVERSATIONS_MAX = 100;
export const CHAT_RATE_LIMIT_MAX = 30;
export const CHAT_TYPING_TTL_MS = 5 * 1000;
export const CHAT_NAMESPACE = "/chat";
export const CHAT_ADMIN_ROOM = "admins";

export const CHAT_ERROR_CODES = {
  INVALID_TEXT: "INVALID_TEXT",
  INVALID_CLIENT_ID: "INVALID_CLIENT_ID",
  INVALID_CURSOR: "INVALID_CURSOR",
  INVALID_MESSAGE_ID: "INVALID_MESSAGE_ID",
};
