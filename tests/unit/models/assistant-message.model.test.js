import mongoose from "mongoose";
import { describe, expect, it } from "vitest";
import AssistantMessage from "../../../src/models/assistant-message.model.js";

const DAYS_30_SECONDS = 30 * 24 * 60 * 60;

describe("AssistantMessage schema", () => {
  it("expires messages 30 days after they are created", () => {
    const ttlIndex = AssistantMessage.schema
      .indexes()
      .find(
        ([fields, options]) =>
          fields.createdAt === 1 && options.expireAfterSeconds,
      );

    expect(ttlIndex[1].expireAfterSeconds).toBe(DAYS_30_SECONDS);
  });

  it.each(["user", "assistant"])("accepts the %s role", async (role) => {
    const message = new AssistantMessage({
      userId: new mongoose.Types.ObjectId(),
      role,
      content: "Hello",
    });

    await expect(message.validate()).resolves.toBeUndefined();
  });

  it("rejects an unknown role", async () => {
    const message = new AssistantMessage({
      userId: new mongoose.Types.ObjectId(),
      role: "system",
      content: "Hello",
    });

    await expect(message.validate()).rejects.toThrow(/role/);
  });
});
