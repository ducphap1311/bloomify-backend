import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { getAnthropic } from "../../../src/integrations/anthropic.js";
import { ServiceUnavailable } from "../../../src/errors/index.js";

describe("getAnthropic", () => {
  it("throws ServiceUnavailable when the api key is missing", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");

    expect(() => getAnthropic()).toThrow(ServiceUnavailable);
    expect(() => getAnthropic()).toThrow("Assistant is not configured");
  });

  it("creates the client once and reuses it", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");

    const client = getAnthropic();

    expect(client).toBeInstanceOf(Anthropic);
    expect(getAnthropic()).toBe(client);
  });
});
