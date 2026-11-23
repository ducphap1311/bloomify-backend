// libs
import Anthropic from "@anthropic-ai/sdk";
// services
import { consumeQuestion, refundQuestion } from "./assistant-usage.service.js";
import { isRagEnabled, searchKnowledge } from "./knowledge.service.js";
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
  ASSISTANT_RAG_SYSTEM_PROMPT,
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

const knowledgeFor = async (history, question) => {
  if (!isRagEnabled()) return null;

  const previous = history.findLast(
    (message) => message.role === ASSISTANT_ROLES.USER,
  )?.content;

  try {
    return await searchKnowledge(
      [previous, question].filter(Boolean).join("\n"),
    );
  } catch (error) {
    console.error(
      `[knowledge] search failed, using the full knowledge base: ${error.message}`,
    );

    return null;
  }
};

const withDocs = (chunks, question) => {
  const docs = chunks
    .map(
      ({ section, content }) =>
        `<doc section="${section}">\n${content}\n</doc>`,
    )
    .join("\n");

  return `<docs>\n${docs}\n</docs>\n\n${question}`;
};

const buildRequest = async (userId, question) => {
  const history = toContext(
    await recentMessages(userId, ASSISTANT_CONTEXT_MESSAGES),
  );
  const knowledge = await knowledgeFor(history, question);

  return {
    model: assistantModel(),
    max_tokens: ASSISTANT_MAX_TOKENS,
    betas: [ASSISTANT_FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: ASSISTANT_EFFORT },
    system: [
      {
        type: "text",
        text: knowledge ? ASSISTANT_RAG_SYSTEM_PROMPT : ASSISTANT_SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      ...history,
      {
        role: ASSISTANT_ROLES.USER,
        content: knowledge ? withDocs(knowledge, question) : question,
      },
    ],
  };
};

const toServiceError = (error) => {
  if (!(error instanceof Anthropic.APIError)) return error;

  console.error(
    `Claude API error ${error.status ?? "network"}: ${error.message}`,
  );

  return new ServiceUnavailable(UNAVAILABLE_MSG);
};

const textOf = (response) =>
  response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();

const saveAnswer = async (userId, question, response) => {
  if (response.stop_reason === "refusal") {
    return { answer: ASSISTANT_REFUSAL_ANSWER, refused: true };
  }

  const answer = textOf(response);

  if (!answer) throw new ServiceUnavailable(UNAVAILABLE_MSG);

  await AssistantMessage.insertMany([
    { userId, role: ASSISTANT_ROLES.USER, content: question },
    { userId, role: ASSISTANT_ROLES.ASSISTANT, content: answer },
  ]);

  return { answer, refused: false };
};

const withQuota = async (userId, run, signal) => {
  const day = await consumeQuestion(userId);

  try {
    return await run();
  } catch (error) {
    if (signal?.aborted) throw error;

    await refundQuestion(userId, day);
    throw toServiceError(error);
  }
};

const ask = async (userId, question) => {
  const { answer } = await withQuota(userId, async () => {
    const client = getAnthropic();
    const request = await buildRequest(userId, question);
    const response = await client.beta.messages.create(request);

    return saveAnswer(userId, question, response);
  });

  return { answer };
};

const askStream = (userId, question, { onStart, onText, signal }) =>
  withQuota(
    userId,
    async () => {
      const client = getAnthropic();
      const request = await buildRequest(userId, question);

      onStart();

      const stream = client.beta.messages.stream(request, { signal });
      stream.on("text", onText);

      return saveAnswer(userId, question, await stream.finalMessage());
    },
    signal,
  );

const listMessages = async (userId) => {
  const rows = await recentMessages(userId, ASSISTANT_HISTORY_LIMIT);

  return { messages: rows.map(toMessage) };
};

const clearMessages = async (userId) => {
  await AssistantMessage.deleteMany({ userId });
};

export { ask, askStream, clearMessages, listMessages };
