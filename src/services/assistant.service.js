// libs
import Anthropic from "@anthropic-ai/sdk";
// models
import AssistantMessage from "../models/assistant-message.model.js";
// errors
import { ServiceUnavailable } from "../errors/index.js";
// others
import { getAnthropic } from "../integrations/anthropic.js";
import {
  ASSISTANT_CONTEXT_MESSAGES,
  ASSISTANT_DEFAULT_MODEL,
  ASSISTANT_EFFORT,
  ASSISTANT_FALLBACK_BETA,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_MAX_TOKENS,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_ROLES,
  ASSISTANT_SYSTEM_PROMPT,
} from "../constants/index.js";

const UNAVAILABLE_MSG = "Assistant is temporarily unavailable, try later";

const NEWEST_FIRST = { createdAt: -1, _id: -1 };

const assistantModel = () =>
  process.env.ASSISTANT_MODEL?.trim() || ASSISTANT_DEFAULT_MODEL;

const toMessage = (doc) => ({
  _id: String(doc._id),
  role: doc.role,
  content: doc.content,
  createdAt: doc.createdAt.toISOString(),
});

const recentMessages = async (userId, limit) => {
  const rows = await AssistantMessage.find({ userId })
    .sort(NEWEST_FIRST)
    .limit(limit)
    .lean();

  return rows.reverse();
};

const toContext = (rows) => {
  const start = rows.findIndex((row) => row.role === ASSISTANT_ROLES.USER);

  if (start === -1) return [];

  return rows.slice(start).map(({ role, content }) => ({ role, content }));
};

const callClaude = async (messages) => {
  try {
    return await getAnthropic().beta.messages.create({
      model: assistantModel(),
      max_tokens: ASSISTANT_MAX_TOKENS,
      betas: [ASSISTANT_FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: ASSISTANT_EFFORT },
      system: [
        {
          type: "text",
          text: ASSISTANT_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages,
    });
  } catch (error) {
    if (!(error instanceof Anthropic.APIError)) throw error;

    console.error(
      `Claude API error ${error.status ?? "network"}: ${error.message}`,
    );

    throw new ServiceUnavailable(UNAVAILABLE_MSG);
  }
};

const textOf = (response) =>
  response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

const ask = async (userId, question) => {
  const history = toContext(
    await recentMessages(userId, ASSISTANT_CONTEXT_MESSAGES),
  );

  const response = await callClaude([
    ...history,
    { role: ASSISTANT_ROLES.USER, content: question },
  ]);

  if (response.stop_reason === "refusal") {
    return { answer: ASSISTANT_REFUSAL_ANSWER };
  }

  const answer = textOf(response);

  if (!answer) throw new ServiceUnavailable(UNAVAILABLE_MSG);

  await AssistantMessage.insertMany([
    { userId, role: ASSISTANT_ROLES.USER, content: question },
    { userId, role: ASSISTANT_ROLES.ASSISTANT, content: answer },
  ]);

  return { answer };
};

const listMessages = async (userId) => {
  const rows = await recentMessages(userId, ASSISTANT_HISTORY_LIMIT);

  return { messages: rows.map(toMessage) };
};

const clearMessages = async (userId) => {
  await AssistantMessage.deleteMany({ userId });
};

export { ask, clearMessages, listMessages };
