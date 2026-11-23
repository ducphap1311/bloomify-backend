import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ask,
  askStream,
  clearMessages,
  listMessages,
} from "../../../src/services/assistant.service.js";
import AssistantMessage from "../../../src/models/assistant-message.model.js";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";
import { getAnthropic } from "../../../src/integrations/anthropic.js";
import { searchKnowledge } from "../../../src/services/knowledge.service.js";
import {
  ServiceUnavailable,
  TooManyRequests,
} from "../../../src/errors/index.js";
import {
  ASSISTANT_CONTEXT_MESSAGES,
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_RAG_SYSTEM_PROMPT,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_SYSTEM_PROMPT,
} from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";
import { fakeStream, textReply } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", () => ({
  getAnthropic: vi.fn(),
}));

vi.mock(
  "../../../src/services/knowledge.service.js",
  async (importOriginal) => ({
    ...(await importOriginal()),
    searchKnowledge: vi.fn(),
  }),
);

const create = vi.fn();
const stream = vi.fn();

const usedToday = async (userId) =>
  (await AssistantUsage.findOne({ userId }).lean())?.count ?? 0;

const alternating = (count) =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? "user" : "assistant",
  );

const seedMessages = (userId, roles, startMs = Date.now() - 60 * 60 * 1000) =>
  AssistantMessage.collection.insertMany(
    roles.map((role, index) => ({
      userId,
      role,
      content: `Message ${index}`,
      createdAt: new Date(startMs + index * 1000),
    })),
  );

const sentMessages = () => create.mock.calls[0][0].messages;

const savedMessages = async (userId) =>
  (
    await AssistantMessage.find({ userId })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
  ).map(({ role, content }) => ({ role, content }));

beforeEach(() => {
  vi.stubEnv("ASSISTANT_MODEL", "");
  vi.stubEnv("ASSISTANT_RAG", "off");
  getAnthropic.mockReturnValue({ beta: { messages: { create, stream } } });
});

describe("ask with RAG", () => {
  const PLANS_CHUNK = {
    section: "9. Plans and pricing",
    content: "Premium costs $4.99/month.",
    score: 0.82,
  };

  beforeEach(() => {
    vi.stubEnv("ASSISTANT_RAG", "on");
  });

  it("sends only the matching sections with the question", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    create.mockResolvedValue(textReply("$4.99 per month."));

    await ask(user._id, "How much is Premium?");

    const request = create.mock.calls[0][0];
    expect(request.system[0].text).toBe(ASSISTANT_RAG_SYSTEM_PROMPT);
    expect(request.messages).toEqual([
      {
        role: "user",
        content:
          '<docs>\n<doc section="9. Plans and pricing">\nPremium costs $4.99/month.\n</doc>\n</docs>\n\nHow much is Premium?',
      },
    ]);
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "How much is Premium?" },
      { role: "assistant", content: "$4.99 per month." },
    ]);
  });

  it("searches with the previous question to follow the conversation", async () => {
    const user = await createUser();
    await AssistantMessage.collection.insertMany([
      {
        userId: user._id,
        role: "user",
        content: "How much is Premium?",
        createdAt: new Date(Date.now() - 2000),
      },
      {
        userId: user._id,
        role: "assistant",
        content: "$4.99 per month.",
        createdAt: new Date(Date.now() - 1000),
      },
    ]);
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    create.mockResolvedValue(textReply("Click Manage subscription."));

    await ask(user._id, "How do I cancel it?");

    expect(searchKnowledge).toHaveBeenCalledWith(
      "How much is Premium?\nHow do I cancel it?",
    );
  });

  it("sends empty docs when no section matches", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([]);
    create.mockResolvedValue(textReply("I am not sure."));

    await ask(user._id, "Who won the World Cup?");

    expect(sentMessages().at(-1).content).toBe(
      "<docs>\n\n</docs>\n\nWho won the World Cup?",
    );
  });

  it("falls back to the full knowledge base when the search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    searchKnowledge.mockRejectedValue(new Error("Voyage is down"));
    create.mockResolvedValue(textReply("$4.99 per month."));

    expect(await ask(user._id, "How much is Premium?")).toEqual({
      answer: "$4.99 per month.",
    });
    expect(create.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_SYSTEM_PROMPT,
    );
    expect(sentMessages()).toEqual([
      { role: "user", content: "How much is Premium?" },
    ]);
    expect(console.error).toHaveBeenCalledWith(
      "[knowledge] search failed, using the full knowledge base: Voyage is down",
    );
  });

  it("uses the matching sections for streamed answers too", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    stream.mockReturnValue(fakeStream(["$4.99 ", "per month."]));

    await askStream(user._id, "How much is Premium?", {
      onStart: () => {},
      onText: () => {},
    });

    expect(stream.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_RAG_SYSTEM_PROMPT,
    );
  });

  it("does not search when RAG is off", async () => {
    vi.stubEnv("ASSISTANT_RAG", "off");
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(searchKnowledge).not.toHaveBeenCalled();
    expect(create.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_SYSTEM_PROMPT,
    );
  });
});

describe("ask", () => {
  it("sends the question with the model, cached system prompt and fallbacks", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Premium has no limits."));

    await ask(user._id, "What is Premium?");

    expect(create).toHaveBeenCalledWith({
      model: "claude-sonnet-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [
        {
          type: "text",
          text: ASSISTANT_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: "What is Premium?" }],
    });
  });

  it("uses the model from ASSISTANT_MODEL when it is set", async () => {
    vi.stubEnv("ASSISTANT_MODEL", " claude-haiku-5-5 ");
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-haiku-5-5" }),
    );
  });

  it("saves the question and the answer", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Premium has no limits."));

    const reply = await ask(user._id, "What is Premium?");

    expect(reply).toEqual({ answer: "Premium has no limits." });
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "What is Premium?" },
      { role: "assistant", content: "Premium has no limits." },
    ]);
  });

  it("sends the latest messages as context, oldest first", async () => {
    const user = await createUser();
    await seedMessages(user._id, alternating(ASSISTANT_CONTEXT_MESSAGES + 2));
    create.mockResolvedValue(textReply("Sure."));

    await ask(user._id, "And the yearly plan?");

    const messages = sentMessages();
    expect(messages).toHaveLength(ASSISTANT_CONTEXT_MESSAGES + 1);
    expect(messages[0]).toEqual({ role: "user", content: "Message 2" });
    expect(messages.at(-2)).toEqual({
      role: "assistant",
      content: `Message ${ASSISTANT_CONTEXT_MESSAGES + 1}`,
    });
    expect(messages.at(-1)).toEqual({
      role: "user",
      content: "And the yearly plan?",
    });
  });

  it("starts the context with a user message", async () => {
    const user = await createUser();
    await seedMessages(user._id, ["assistant", "user", "assistant"]);
    create.mockResolvedValue(textReply("Sure."));

    await ask(user._id, "Next question");

    expect(sentMessages()).toEqual([
      { role: "user", content: "Message 1" },
      { role: "assistant", content: "Message 2" },
      { role: "user", content: "Next question" },
    ]);
  });

  it("never sends the messages of another user", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(other._id, alternating(4));
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(sentMessages()).toEqual([{ role: "user", content: "Hello" }]);
  });

  it("returns the text blocks joined and skips other blocks", async () => {
    const user = await createUser();
    create.mockResolvedValue(
      textReply("", {
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "Premium " },
          { type: "text", text: "has no limits. " },
        ],
      }),
    );

    expect(await ask(user._id, "What is Premium?")).toEqual({
      answer: "Premium has no limits.",
    });
  });

  it("returns a polite answer and saves nothing when the model refuses", async () => {
    const user = await createUser();
    create.mockResolvedValue(
      textReply("", { stop_reason: "refusal", content: [] }),
    );

    expect(await ask(user._id, "Something unsafe")).toEqual({
      answer: ASSISTANT_REFUSAL_ANSWER,
    });
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("throws ServiceUnavailable and saves nothing when the reply has no text", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("   "));

    await expect(ask(user._id, "Hello")).rejects.toThrow(ServiceUnavailable);
    expect(await AssistantMessage.countDocuments()).toBe(0);
  });

  it.each([
    [
      "a rate limit error",
      () =>
        new Anthropic.RateLimitError(
          429,
          { type: "error" },
          "rate limited",
          new Headers(),
        ),
    ],
    [
      "a connection error",
      () => new Anthropic.APIConnectionError({ message: "offline" }),
    ],
  ])(
    "maps %s to ServiceUnavailable and saves nothing",
    async (_label, makeError) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const user = await createUser();
      create.mockRejectedValue(makeError());

      await expect(ask(user._id, "Hello")).rejects.toThrow(
        "Assistant is temporarily unavailable, try later",
      );
      expect(console.error).toHaveBeenCalledOnce();
      expect(await AssistantMessage.countDocuments()).toBe(0);
      expect(await usedToday(user._id)).toBe(0);
    },
  );

  it("counts each answered question toward the daily limit", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");
    await ask(user._id, "Hello again");

    expect(await usedToday(user._id)).toBe(2);
  });

  it("refuses a question over the daily limit without calling Claude", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: new Date().toISOString().slice(0, 10),
      count: ASSISTANT_DAILY_LIMITS.free,
    });

    await expect(ask(user._id, "Hello")).rejects.toThrow(TooManyRequests);
    expect(create).not.toHaveBeenCalled();
  });

  it("rethrows errors that do not come from the Claude API", async () => {
    const user = await createUser();
    const error = new ServiceUnavailable("Assistant is not configured");
    getAnthropic.mockImplementation(() => {
      throw error;
    });

    await expect(ask(user._id, "Hello")).rejects.toBe(error);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("askStream", () => {
  const streamAsk = (userId, question, signal) => {
    const events = [];
    const result = askStream(userId, question, {
      signal,
      onStart: () => events.push("start"),
      onText: (text) => events.push(text),
    });

    return { events, result };
  };

  it("streams the text, then saves and returns the answer", async () => {
    const user = await createUser();
    const signal = new AbortController().signal;
    stream.mockReturnValue(fakeStream(["Premium ", "has no limits."]));

    const { events, result } = streamAsk(user._id, "What is Premium?", signal);

    expect(await result).toEqual({
      answer: "Premium has no limits.",
      refused: false,
    });
    expect(events).toEqual(["start", "Premium ", "has no limits."]);
    expect(stream).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: "user", content: "What is Premium?" }],
      }),
      { signal },
    );
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "What is Premium?" },
      { role: "assistant", content: "Premium has no limits." },
    ]);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("reports a refusal without saving it", async () => {
    const user = await createUser();
    stream.mockReturnValue(
      fakeStream(["Partial"], {
        reply: textReply("Partial", { stop_reason: "refusal" }),
      }),
    );

    const { result } = streamAsk(user._id, "Something unsafe");

    expect(await result).toEqual({
      answer: ASSISTANT_REFUSAL_ANSWER,
      refused: true,
    });
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("gives the question back when the stream fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    stream.mockReturnValue(
      fakeStream(["Partial"], {
        error: new Anthropic.APIConnectionError({ message: "offline" }),
      }),
    );

    const { result } = streamAsk(user._id, "Hello");

    await expect(result).rejects.toThrow(ServiceUnavailable);
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(0);
  });

  it("keeps the question counted when the user leaves mid-stream", async () => {
    const user = await createUser();
    const abort = new AbortController();
    const error = new Anthropic.APIUserAbortError();
    stream.mockReturnValue(fakeStream(["Partial"], { error }));
    abort.abort();

    const { result } = streamAsk(user._id, "Hello", abort.signal);

    await expect(result).rejects.toBe(error);
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("checks the daily limit before the stream starts", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: new Date().toISOString().slice(0, 10),
      count: ASSISTANT_DAILY_LIMITS.free,
    });

    const { events, result } = streamAsk(user._id, "Hello");

    await expect(result).rejects.toThrow(TooManyRequests);
    expect(events).toEqual([]);
    expect(stream).not.toHaveBeenCalled();
  });
});

describe("listMessages", () => {
  it("returns an empty list for a user without history", async () => {
    const user = await createUser();

    expect(await listMessages(user._id)).toEqual({ messages: [] });
  });

  it("returns the latest messages of the user, oldest first", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(user._id, alternating(ASSISTANT_HISTORY_LIMIT + 2));
    await seedMessages(other._id, alternating(2));

    const { messages } = await listMessages(user._id);

    expect(messages).toHaveLength(ASSISTANT_HISTORY_LIMIT);
    expect(messages[0]).toEqual({
      _id: expect.any(String),
      role: "user",
      content: "Message 2",
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(messages.at(-1).content).toBe(
      `Message ${ASSISTANT_HISTORY_LIMIT + 1}`,
    );
  });
});

describe("clearMessages", () => {
  it("deletes only the messages of the user", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(user._id, alternating(4));
    await seedMessages(other._id, alternating(2));

    await clearMessages(user._id);

    expect(await AssistantMessage.countDocuments({ userId: user._id })).toBe(0);
    expect(await AssistantMessage.countDocuments({ userId: other._id })).toBe(
      2,
    );
  });
});
