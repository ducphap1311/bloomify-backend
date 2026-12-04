// others
import { error, listOf, ref } from "./helpers.js";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_ROLES,
  BILLING_CYCLES,
  CHAT_SENDERS,
  PLANS,
  REFRESH_COOKIE,
  USER_ROLES,
} from "../../constants/index.js";

const id = { type: "string", example: "6650f1c2a1b2c3d4e5f60718" };
const dateTime = { type: "string", format: "date-time" };
const nullableDateTime = { type: ["string", "null"], format: "date-time" };

const object = (properties, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
});

const extend = (name, properties) => ({
  allOf: [ref(name), object(properties)],
});

const schemas = {
  Error: object(
    {
      msg: { type: "string", example: "Invalid credentials" },
      code: {
        type: "string",
        description: "Only on some errors, so the client can react to them",
        example: "PLAN_LIMIT_REACHED",
      },
      errors: {
        type: "object",
        description: "Only on validation errors: one message per field",
        additionalProperties: { type: "string" },
        example: { email: "Email is required" },
      },
    },
    ["msg"],
  ),
  User: object({
    _id: id,
    email: { type: "string", format: "email" },
    username: { type: "string" },
    avatarUrl: { type: ["string", "null"] },
    plan: { type: "string", enum: Object.values(PLANS) },
    role: { type: "string", enum: Object.values(USER_ROLES) },
    googleLinked: { type: "boolean" },
    hasPassword: { type: "boolean" },
    createdAt: dateTime,
  }),
  Track: object(
    {
      videoId: { type: "string", example: "dQw4w9WgXcQ" },
      title: { type: "string" },
      author: { type: "string" },
      thumbnail: { type: "string" },
      duration: { type: "string", example: "3:33" },
    },
    ["videoId", "title", "author", "thumbnail", "duration"],
  ),
  SearchResult: {
    allOf: [
      ref("Track"),
      object(
        {
          _id: {
            ...id,
            description: "Only when the song is already saved in Bloomify",
          },
          isLiked: { type: "boolean" },
        },
        ["isLiked"],
      ),
    ],
  },
  PlaylistSearchResult: extend("SearchResult", {
    isInPlaylist: { type: "boolean" },
  }),
  Song: {
    allOf: [
      object({ _id: id }),
      ref("Track"),
      object({ createdAt: dateTime, updatedAt: dateTime }),
    ],
  },
  LikedSong: extend("Song", {
    likedAt: dateTime,
    isLiked: { type: "boolean", const: true },
  }),
  Playlist: object({
    _id: id,
    name: { type: "string", maxLength: 100 },
    description: { type: "string", maxLength: 300 },
    ownerId: id,
    createdAt: dateTime,
    updatedAt: dateTime,
  }),
  PlaylistSummary: extend("Playlist", {
    songCount: { type: "integer" },
  }),
  PlaylistSong: extend("Song", {
    position: { type: "integer" },
    isLiked: { type: "boolean" },
  }),
  PlaylistDetails: extend("Playlist", {
    songs: listOf("PlaylistSong"),
    songCount: {
      type: "integer",
      description: "All songs in the playlist, even when q filters songs",
    },
  }),
  HistorySong: extend("Song", {
    playedAt: dateTime,
    playCount: { type: "integer" },
    isLiked: { type: "boolean" },
  }),
  HistoryPage: object({
    total: { type: "integer" },
    page: { type: "integer" },
    limit: { type: "integer" },
    hasMore: { type: "boolean" },
    songs: listOf("HistorySong"),
  }),
  Subscription: object({
    plan: { type: "string", enum: Object.values(PLANS) },
    status: {
      type: ["string", "null"],
      description: "Stripe subscription status, null if never subscribed",
      example: "active",
    },
    cycle: {
      type: ["string", "null"],
      enum: [...Object.values(BILLING_CYCLES), null],
    },
    currentPeriodEnd: nullableDateTime,
    canceledAt: nullableDateTime,
    cancelAtPeriodEnd: { type: "boolean" },
  }),
  ChatMessage: object(
    {
      _id: id,
      userId: id,
      sender: { type: "string", enum: Object.values(CHAT_SENDERS) },
      text: { type: "string" },
      createdAt: dateTime,
      readAt: nullableDateTime,
      clientId: {
        type: "string",
        description: "Only on messages sent by the user",
      },
    },
    ["_id", "userId", "sender", "text", "createdAt", "readAt"],
  ),
  ChatPage: object({
    messages: {
      ...listOf("ChatMessage"),
      description: "Oldest first",
    },
    hasMore: { type: "boolean" },
  }),
  ConversationSummary: object({
    userId: id,
    user: object({
      _id: id,
      username: { type: "string" },
      email: { type: "string", format: "email" },
      avatarUrl: { type: ["string", "null"] },
    }),
    lastMessage: ref("ChatMessage"),
    unreadCount: { type: "integer" },
  }),
  AssistantAction: object(
    {
      type: { type: "string", enum: Object.values(ASSISTANT_ACTIONS) },
      playlistId: id,
      name: { type: "string", example: "Rainy Day Chill" },
      songCount: {
        type: "integer",
        description: "Songs in the playlist after the action",
      },
      added: {
        type: "integer",
        description: `Only on ${ASSISTANT_ACTIONS.SONGS_ADDED}: how many songs were added`,
      },
      removed: {
        type: "integer",
        description: `Only on ${ASSISTANT_ACTIONS.SONGS_REMOVED}: how many songs were removed`,
      },
    },
    ["type", "playlistId", "name", "songCount"],
  ),
  AssistantMessage: object(
    {
      _id: id,
      role: { type: "string", enum: Object.values(ASSISTANT_ROLES) },
      content: { type: "string" },
      createdAt: dateTime,
      actions: {
        ...listOf("AssistantAction"),
        description:
          "Only on assistant messages that changed the user's library",
      },
    },
    ["_id", "role", "content", "createdAt"],
  ),
};

const responses = {
  BadRequest: error("Invalid input"),
  Unauthorized: error("Missing, invalid or expired access token"),
  Forbidden: error("Not allowed"),
  NotFound: error("Not found"),
  Conflict: error("Conflicts with the current state"),
  TooManyRequests: {
    ...error("Rate limit reached"),
    headers: {
      "Retry-After": {
        description: "Seconds to wait before trying again",
        schema: { type: "integer" },
      },
    },
  },
  ServiceUnavailable: error("A third-party service is unavailable"),
};

const securitySchemes = {
  bearerAuth: {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description:
      "The accessToken returned by sign-in, Google sign-in or refresh",
  },
  refreshCookie: {
    type: "apiKey",
    in: "cookie",
    name: REFRESH_COOKIE,
    description: "httpOnly cookie set by sign-in, sent by the browser itself",
  },
};

export const components = { schemas, responses, securitySchemes };
