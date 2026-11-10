export const CHAT_SENDERS = { USER: "user", ADMIN: "admin" };
export const CHAT_TEXT_MAX = 1000;
export const CHAT_CLIENT_ID_MAX = 64;
export const CHAT_PAGE_SIZE = 30;
export const CHAT_PAGE_MAX = 100;
export const CHAT_CONVERSATIONS_MAX = 100;
export const CHAT_RATE_LIMIT_MAX = 30;
export const CHAT_TYPING_TTL_MS = 5 * 1000;
export const CHAT_TYPING_THROTTLE_MS = 300;
export const CHAT_NAMESPACE = "/chat";
export const CHAT_ADMIN_ROOM = "admins";

export const CHAT_ERROR_CODES = {
  INVALID_TEXT: "INVALID_TEXT",
  INVALID_CLIENT_ID: "INVALID_CLIENT_ID",
  INVALID_CURSOR: "INVALID_CURSOR",
  INVALID_MESSAGE_ID: "INVALID_MESSAGE_ID",
};
