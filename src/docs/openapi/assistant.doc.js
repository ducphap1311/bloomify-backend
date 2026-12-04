// others
import {
  error,
  errors,
  fromZod,
  json,
  jsonBody,
  listOf,
  noContent,
} from "./helpers.js";
import { askBody } from "../../validations/assistant.validation.js";
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  ASSISTANT_RATE_LIMIT_MAX,
  ASSISTANT_TOOL_STATUS,
  ASSISTANT_TOOLS,
  PLAN_LIMIT_CODE,
  PLANS,
} from "../../constants/index.js";

const tags = ["Assistant"];

const limits = `Up to ${ASSISTANT_RATE_LIMIT_MAX} questions per minute, and ${ASSISTANT_DAILY_LIMITS[PLANS.FREE]} (Free) or ${ASSISTANT_DAILY_LIMITS[PLANS.PREMIUM]} (Premium) per day, reset at 00:00 UTC.`;

const abilities = `The assistant can also search for songs, create a playlist, add songs to or remove songs from a playlist of the user, and look at what the user recently played and liked. What it changed comes back in actions. Searching for and saving songs counts as one playlist request per question: ${ASSISTANT_PLAYLIST_DAILY_LIMITS[PLANS.FREE]} (Free) or ${ASSISTANT_PLAYLIST_DAILY_LIMITS[PLANS.PREMIUM]} (Premium) per day, reset at 00:00 UTC. Past that the question is still answered, without a new playlist.`;

const actions = {
  ...listOf("AssistantAction"),
  description: "Only when the assistant changed the user's library",
};

const askErrors = {
  429: error(
    `Too many questions. When a Free user runs out of daily questions, code is ${PLAN_LIMIT_CODE}`,
  ),
  503: error("Assistant is not configured or temporarily unavailable"),
  ...errors(400, 401),
};

const streamEvents = `Each event is "event: <name>" then "data: <JSON>":
- delta {"text"}: the next piece of the answer
- tool {"id", "name", "status"}: a tool call is ${Object.values(ASSISTANT_TOOL_STATUS).join(", ")}. name is one of ${Object.values(ASSISTANT_TOOLS).join(", ")}
- action {"type", "playlistId", "name", "songCount", "added"?}: the user's library changed. type is one of ${Object.values(ASSISTANT_ACTIONS).join(", ")}
- limit {"msg", "code"}: a Free plan limit stopped a tool, code is ${PLAN_LIMIT_CODE}. The answer still follows
- done {"answer", "actions"?}: the full answer and every action of this answer, the stream ends
- refusal {"answer", "actions"?}: replace what was shown with this answer, the stream ends
- error {"msg"}: failed midway, the stream ends. Actions already sent are not undone

Errors before the stream starts come back as normal JSON errors.`;

export const assistantPaths = {
  "/assistant/ask": {
    post: {
      tags,
      summary: "Ask Bloomify Assistant",
      description: `${limits} ${abilities}`,
      requestBody: jsonBody(fromZod(askBody)),
      responses: {
        200: json("The answer", {
          type: "object",
          properties: { answer: { type: "string" }, actions },
          required: ["answer"],
        }),
        ...askErrors,
      },
    },
  },
  "/assistant/ask/stream": {
    post: {
      tags,
      summary: "Ask Bloomify Assistant and stream the answer",
      description: `${limits} ${abilities} Swagger UI shows the stream only after it ends.`,
      requestBody: jsonBody(fromZod(askBody)),
      responses: {
        200: {
          description: streamEvents,
          content: {
            "text/event-stream": {
              schema: { type: "string" },
              example:
                'event: delta\ndata: {"text":"Hi"}\n\nevent: done\ndata: {"answer":"Hi"}\n\n',
            },
          },
        },
        ...askErrors,
      },
    },
  },
  "/assistant/messages": {
    get: {
      tags,
      summary: "List my assistant conversation",
      description: `The last ${ASSISTANT_HISTORY_LIMIT} messages, oldest first.`,
      responses: {
        200: json("Messages", {
          type: "object",
          properties: { messages: listOf("AssistantMessage") },
        }),
        ...errors(401),
      },
    },
    delete: {
      tags,
      summary: "Clear my assistant conversation",
      responses: {
        204: noContent("Cleared"),
        ...errors(401),
      },
    },
  },
};
