import { vi } from "vitest";

export const textReply = (text, overrides = {}) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  stop_reason: "end_turn",
  content: [{ type: "text", text }],
  ...overrides,
});

export const toolUse = (name, input = {}, id = `toolu_${name}`) => ({
  type: "tool_use",
  id,
  name,
  input,
});

export const toolUseReply = (content, overrides = {}) =>
  textReply("", { stop_reason: "tool_use", content, ...overrides });

export const fakeStream = (
  texts,
  { reply = textReply(texts.join("")), error } = {},
) => {
  const listeners = [];
  const stream = {
    on: vi.fn((event, listener) => {
      if (event === "text") listeners.push(listener);

      return stream;
    }),
    finalMessage: vi.fn(async () => {
      for (const text of texts) {
        listeners.forEach((listener) => listener(text));
      }

      if (error) throw error;

      return reply;
    }),
  };

  return stream;
};

export const anthropic = {
  beta: {
    messages: {
      create: vi.fn(async () => textReply("Hello from Bloomify")),
      stream: vi.fn(() => fakeStream(["Hello ", "from Bloomify"])),
    },
  },
};
