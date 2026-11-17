import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ask,
  clearMessages,
  listMessages,
} from "../../../src/services/assistant.service.js";
import AssistantMessage from "../../../src/models/assistant-message.model.js";
import { getAnthropic } from "../../../src/integrations/anthropic.js";
import { ServiceUnavailable } from "../../../src/errors/index.js";
import {
  ASSISTANT_CONTEXT_MESSAGES,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_SYSTEM_PROMPT,
} from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";
import { textReply } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", () => ({
  getAnthropic: vi.fn(),
}));

const create = vi.fn();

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
  getAnthropic.mockReturnValue({ beta: { messages: { create } } });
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
    },
  );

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
