// others
import {
  error,
  errors,
  json,
  jsonBody,
  listOf,
  noContent,
  pathParam,
  ref,
} from "./helpers.js";
import {
  CHAT_CLIENT_ID_MAX,
  CHAT_CONVERSATIONS_MAX,
  CHAT_ERROR_CODES,
  CHAT_PAGE_MAX,
  CHAT_PAGE_SIZE,
  CHAT_RATE_LIMIT_MAX,
  CHAT_TEXT_MAX,
} from "../../constants/index.js";

const userTags = ["Chat"];
const adminTags = ["Chat (admin)"];
const userId = pathParam("userId", "_id of the user who owns the conversation");

const pageParams = [
  {
    name: "before",
    in: "query",
    required: false,
    description: "_id of the oldest message you have, to load older ones",
    schema: { type: "string" },
  },
  {
    name: "limit",
    in: "query",
    required: false,
    description: `Defaults to ${CHAT_PAGE_SIZE}, max ${CHAT_PAGE_MAX}`,
    schema: { type: "integer" },
  },
];

const messagePage = json("Messages", ref("ChatPage"));

const invalidCursor = error(
  `before is not a message of this conversation (code ${CHAT_ERROR_CODES.INVALID_CURSOR})`,
);

const text = { type: "string", minLength: 1, maxLength: CHAT_TEXT_MAX };

const readBody = jsonBody({
  type: "object",
  properties: {
    lastMessageId: {
      type: "string",
      description: "Messages up to this one are marked as read",
    },
  },
  required: ["lastMessageId"],
});

const invalidMessageId = error(
  `lastMessageId is not a message of this conversation (code ${CHAT_ERROR_CODES.INVALID_MESSAGE_ID})`,
);

export const chatPaths = {
  "/chat/conversation": {
    get: {
      tags: userTags,
      summary: "Get my support conversation status",
      responses: {
        200: json("Status", {
          type: "object",
          properties: {
            unreadCount: { type: "integer" },
            isAdminOnline: { type: "boolean" },
          },
        }),
        ...errors(401),
      },
    },
  },
  "/chat/messages": {
    get: {
      tags: userTags,
      summary: "List my messages with support",
      parameters: pageParams,
      responses: {
        200: messagePage,
        400: invalidCursor,
        ...errors(401),
      },
    },
    post: {
      tags: userTags,
      summary: "Send a message to support",
      description: `clientId is a unique id made by the client. Sending the same clientId again returns the first message with 200 instead of creating a copy. Limit: ${CHAT_RATE_LIMIT_MAX} messages per minute.`,
      requestBody: jsonBody({
        type: "object",
        properties: {
          text,
          clientId: { type: "string", maxLength: CHAT_CLIENT_ID_MAX },
        },
        required: ["text", "clientId"],
      }),
      responses: {
        201: json("Sent", ref("ChatMessage")),
        200: json("Already sent with this clientId", ref("ChatMessage")),
        400: error(
          `Invalid text or clientId (code ${CHAT_ERROR_CODES.INVALID_TEXT} or ${CHAT_ERROR_CODES.INVALID_CLIENT_ID})`,
        ),
        ...errors(401, 429),
      },
    },
  },
  "/chat/read": {
    post: {
      tags: userTags,
      summary: "Mark support messages as read",
      requestBody: readBody,
      responses: {
        204: noContent("Marked as read"),
        400: invalidMessageId,
        ...errors(401),
      },
    },
  },
  "/chat/admin/conversations": {
    get: {
      tags: adminTags,
      summary: "List conversations",
      description: `Latest activity first, up to ${CHAT_CONVERSATIONS_MAX}.`,
      responses: {
        200: json("Conversations", {
          type: "object",
          properties: { conversations: listOf("ConversationSummary") },
        }),
        ...errors(401, 403),
      },
    },
  },
  "/chat/admin/conversations/{userId}/messages": {
    get: {
      tags: adminTags,
      summary: "List the messages of a user",
      parameters: [userId, ...pageParams],
      responses: {
        200: messagePage,
        400: invalidCursor,
        ...errors(401, 403, 404),
      },
    },
    post: {
      tags: adminTags,
      summary: "Reply to a user",
      description: "Also marks the user's messages as read.",
      parameters: [userId],
      requestBody: jsonBody({
        type: "object",
        properties: { text },
        required: ["text"],
      }),
      responses: {
        201: json("Sent", ref("ChatMessage")),
        400: error(`Invalid text (code ${CHAT_ERROR_CODES.INVALID_TEXT})`),
        ...errors(401, 403, 404),
      },
    },
  },
  "/chat/admin/conversations/{userId}/read": {
    post: {
      tags: adminTags,
      summary: "Mark a user's messages as read",
      parameters: [userId],
      requestBody: readBody,
      responses: {
        204: noContent("Marked as read"),
        400: invalidMessageId,
        ...errors(401, 403, 404),
      },
    },
  },
};
