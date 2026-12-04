// libs
import Anthropic from "@anthropic-ai/sdk";
// services
import {
  ASSISTANT_TOOL_DEFINITIONS,
  createToolbox,
} from "./assistant-tools.service.js";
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
  ASSISTANT_DEFAULT_EFFORT,
  ASSISTANT_DEFAULT_MODEL,
  ASSISTANT_FALLBACK_BETA,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_MAX_TOKENS,
  ASSISTANT_RAG_SYSTEM_PROMPT,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_ROLES,
  ASSISTANT_SYSTEM_PROMPT,
  ASSISTANT_TOOL_MAX_ROUNDS,
} from "../constants/index.js";

const UNAVAILABLE_MSG = "Assistant is temporarily unavailable, try later";

const NEWEST_FIRST = { createdAt: -1, _id: -1 };

const assistantModel = () =>
  process.env.ASSISTANT_MODEL?.trim() || ASSISTANT_DEFAULT_MODEL;

const assistantEffort = () =>
  process.env.ASSISTANT_EFFORT?.trim() || ASSISTANT_DEFAULT_EFFORT;

const withActions = (actions) => (actions?.length ? { actions } : {});

const toMessage = (doc) => ({
  _id: String(doc._id),
  role: doc.role,
  content: doc.content,
  createdAt: doc.createdAt.toISOString(),
  ...withActions(
    doc.actions?.map((action) => ({
      ...action,
      playlistId: String(action.playlistId),
    })),
  ),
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
    output_config: { effort: assistantEffort() },
    tools: ASSISTANT_TOOL_DEFINITIONS,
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

const toolUsesOf = (response) =>
  response.content.filter((block) => block.type === "tool_use");

const converse = async (request, send, toolbox, signal) => {
  const texts = [];
  let messages = request.messages;

  for (let round = 0; ; round += 1) {
    const canUseTools = round < ASSISTANT_TOOL_MAX_ROUNDS;
    const response = await send({
      ...request,
      messages,
      ...(!canUseTools && { tool_choice: { type: "none" } }),
    });

    const toolUses =
      canUseTools && response.stop_reason === "tool_use"
        ? toolUsesOf(response)
        : [];

    texts.push(textOf(response));

    if (!toolUses.length) {
      return { response, answer: texts.filter(Boolean).join("\n\n") };
    }

    signal?.throwIfAborted();

    messages = [
      ...messages,
      { role: ASSISTANT_ROLES.ASSISTANT, content: response.content },
      { role: ASSISTANT_ROLES.USER, content: await toolbox.run(toolUses) },
    ];
  }
};

const saveAnswer = async (userId, question, { response, answer }, actions) => {
  if (response.stop_reason === "refusal") {
    return {
      answer: ASSISTANT_REFUSAL_ANSWER,
      refused: true,
      ...withActions(actions),
    };
  }

  if (!answer) throw new ServiceUnavailable(UNAVAILABLE_MSG);

  await AssistantMessage.insertMany([
    { userId, role: ASSISTANT_ROLES.USER, content: question },
    {
      userId,
      role: ASSISTANT_ROLES.ASSISTANT,
      content: answer,
      ...withActions(actions),
    },
  ]);

  return { answer, refused: false, ...withActions(actions) };
};

const withQuota = async (
  userId,
  run,
  { signal, onTool, onAction, onLimit } = {},
) => {
  const day = await consumeQuestion(userId);
  const actions = [];
  const toolbox = createToolbox(userId, {
    onTool,
    onLimit,
    onAction: (action) => {
      actions.push(action);
      onAction?.(action);
    },
  });

  try {
    return await run(toolbox, actions);
  } catch (error) {
    if (signal?.aborted) throw error;

    if (!actions.length) {
      await refundQuestion(userId, day);
      await toolbox.releasePlaylistRequest({ force: true });
    }

    throw toServiceError(error);
  }
};

const answerWith = async (userId, question, send, toolbox, actions, signal) => {
  const request = await buildRequest(userId, question);
  const reply = await converse(request, send, toolbox, signal);

  await toolbox.releasePlaylistRequest();

  return saveAnswer(userId, question, reply, actions);
};

const ask = async (userId, question) => {
  const { answer, actions } = await withQuota(userId, (toolbox, performed) => {
    const client = getAnthropic();

    return answerWith(
      userId,
      question,
      (params) => client.beta.messages.create(params),
      toolbox,
      performed,
    );
  });

  return { answer, ...withActions(actions) };
};

const askStream = (
  userId,
  question,
  { onStart, onText, onTool, onAction, onLimit, signal },
) =>
  withQuota(
    userId,
    (toolbox, performed) => {
      const client = getAnthropic();
      let hasStarted = false;
      let hasText = false;

      const send = (params) => {
        if (!hasStarted) onStart();

        hasStarted = true;

        const stream = client.beta.messages.stream(params, { signal });
        let isFirstText = true;

        stream.on("text", (text) => {
          if (isFirstText && hasText) onText("\n\n");

          isFirstText = false;
          hasText = true;
          onText(text);
        });

        return stream.finalMessage();
      };

      return answerWith(userId, question, send, toolbox, performed, signal);
    },
    { signal, onTool, onAction, onLimit },
  );

const listMessages = async (userId) => {
  const rows = await recentMessages(userId, ASSISTANT_HISTORY_LIMIT);

  return { messages: rows.map(toMessage) };
};

const clearMessages = async (userId) => {
  await AssistantMessage.deleteMany({ userId });
};

export { ask, askStream, clearMessages, listMessages };
