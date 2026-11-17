import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ask } from "../../../src/services/assistant.service.js";
import { getAnthropic } from "../../../src/integrations/anthropic.js";
import { ServiceUnavailable } from "../../../src/errors/index.js";
import {
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_SYSTEM_PROMPT,
} from "../../../src/constants/index.js";
import { textReply } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", () => ({
  getAnthropic: vi.fn(),
}));

const create = vi.fn();

beforeEach(() => {
  vi.stubEnv("ASSISTANT_MODEL", "");
  create.mockReset();
  getAnthropic.mockReturnValue({ beta: { messages: { create } } });
});

describe("ask", () => {
  it("sends the question with the configured model, prompt and fallbacks", async () => {
    create.mockResolvedValue(textReply("Premium has no limits."));

    await ask("What is Premium?");

    expect(create).toHaveBeenCalledWith({
      model: "claude-sonnet-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: ASSISTANT_SYSTEM_PROMPT,
      messages: [{ role: "user", content: "What is Premium?" }],
    });
  });

  it("uses the model from ASSISTANT_MODEL when it is set", async () => {
    vi.stubEnv("ASSISTANT_MODEL", " claude-haiku-5-5 ");
    create.mockResolvedValue(textReply("Hi"));

    await ask("Hello");

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-haiku-5-5" }),
    );
  });

  it("returns the text blocks joined and skips other blocks", async () => {
    create.mockResolvedValue(
      textReply("", {
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "Premium " },
          { type: "text", text: "has no limits. " },
        ],
      }),
    );

    expect(await ask("What is Premium?")).toEqual({
      answer: "Premium has no limits.",
    });
  });

  it("returns a polite answer when the model refuses", async () => {
    create.mockResolvedValue(
      textReply("", { stop_reason: "refusal", content: [] }),
    );

    expect(await ask("Something unsafe")).toEqual({
      answer: ASSISTANT_REFUSAL_ANSWER,
    });
  });

  it("throws ServiceUnavailable when the reply has no text", async () => {
    create.mockResolvedValue(textReply("   "));

    await expect(ask("Hello")).rejects.toThrow(ServiceUnavailable);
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
  ])("maps %s to ServiceUnavailable", async (_label, makeError) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    create.mockRejectedValue(makeError());

    await expect(ask("Hello")).rejects.toThrow(
      "Assistant is temporarily unavailable, try later",
    );
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("rethrows errors that do not come from the Claude API", async () => {
    const error = new ServiceUnavailable("Assistant is not configured");
    getAnthropic.mockImplementation(() => {
      throw error;
    });

    await expect(ask("Hello")).rejects.toBe(error);
    expect(create).not.toHaveBeenCalled();
  });
});
