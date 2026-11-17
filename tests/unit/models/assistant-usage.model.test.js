import { describe, expect, it } from "vitest";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";

const indexOn = (keys) =>
  AssistantUsage.schema
    .indexes()
    .find(([fields]) => JSON.stringify(fields) === JSON.stringify(keys));

describe("AssistantUsage schema", () => {
  it("keeps one counter per user per day", () => {
    expect(indexOn({ userId: 1, day: 1 })[1].unique).toBe(true);
  });

  it("removes counters two days after they are created", () => {
    expect(indexOn({ createdAt: 1 })[1].expireAfterSeconds).toBe(
      2 * 24 * 60 * 60,
    );
  });
});
