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

export const anthropic = {
  beta: {
    messages: {
      create: vi.fn(async () => textReply("Hello from Bloomify")),
    },
  },
};
