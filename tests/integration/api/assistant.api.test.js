import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import { ASSISTANT_RATE_LIMIT_MAX } from "../../../src/constants/index.js";
import { bearer, createUser } from "../../helpers/factories.js";
import { anthropic, textReply } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", async () => {
  const helpers = await import("../../helpers/anthropic.js");

  return { getAnthropic: () => helpers.anthropic };
});

const askAs = (user, body) =>
  request(app)
    .post("/api/v1/assistant/ask")
    .set("Authorization", bearer(user))
    .send(body);

const messagesOf = (user) =>
  request(app)
    .get("/api/v1/assistant/messages")
    .set("Authorization", bearer(user));

describe("assistant routes without a token", () => {
  it.each([
    ["post", "/api/v1/assistant/ask"],
    ["get", "/api/v1/assistant/messages"],
    ["delete", "/api/v1/assistant/messages"],
  ])("rejects %s %s", async (method, path) => {
    const res = await request(app)[method](path).send({ question: "Hello" });

    expect(res.status).toBe(401);
    expect(anthropic.beta.messages.create).not.toHaveBeenCalled();
  });
});

describe("POST /assistant/ask", () => {
  it("answers the question of a signed-in user", async () => {
    const user = await createUser();
    anthropic.beta.messages.create.mockResolvedValueOnce(
      textReply("Premium has no limits."),
    );

    const res = await askAs(user, { question: "  What is Premium?  " });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ answer: "Premium has no limits." });
    expect(anthropic.beta.messages.create).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: "user", content: "What is Premium?" }],
      }),
    );
  });

  it("remembers the previous question and answer", async () => {
    const user = await createUser();
    anthropic.beta.messages.create
      .mockResolvedValueOnce(textReply("$4.99 per month."))
      .mockResolvedValueOnce(textReply("Cancel it in Settings."));

    await askAs(user, { question: "How much is Premium?" });
    await askAs(user, { question: "How do I cancel it?" });

    expect(anthropic.beta.messages.create.mock.calls[1][0].messages).toEqual([
      { role: "user", content: "How much is Premium?" },
      { role: "assistant", content: "$4.99 per month." },
      { role: "user", content: "How do I cancel it?" },
    ]);
  });

  it("rejects an empty question without calling Claude", async () => {
    const user = await createUser();

    const res = await askAs(user, { question: "   " });

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("question must be between 1 and 1000 characters");
    expect(anthropic.beta.messages.create).not.toHaveBeenCalled();
  });

  it("returns 503 when the Claude API fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    anthropic.beta.messages.create.mockRejectedValueOnce(
      new Anthropic.APIConnectionError({ message: "offline" }),
    );

    const res = await askAs(user, { question: "Hello" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      msg: "Assistant is temporarily unavailable, try later",
    });
  });

  it("limits each user to a fixed number of questions per minute", async () => {
    const user = await createUser();
    const other = await createUser();

    for (let i = 0; i < ASSISTANT_RATE_LIMIT_MAX; i += 1) {
      expect((await askAs(user, { question: `Question ${i}` })).status).toBe(
        200,
      );
    }

    const blocked = await askAs(user, { question: "One more" });
    const otherUser = await askAs(other, { question: "Hello" });

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      msg: "Too many questions, please slow down",
    });
    expect(otherUser.status).toBe(200);
    expect(anthropic.beta.messages.create).toHaveBeenCalledTimes(
      ASSISTANT_RATE_LIMIT_MAX + 1,
    );
  });
});

describe("GET /assistant/messages", () => {
  it("returns the conversation of the user, oldest first", async () => {
    const user = await createUser();
    const other = await createUser();
    anthropic.beta.messages.create.mockResolvedValueOnce(
      textReply("$4.99 per month."),
    );
    await askAs(user, { question: "How much is Premium?" });

    const res = await messagesOf(user);
    const empty = await messagesOf(other);

    expect(res.status).toBe(200);
    expect(
      res.body.messages.map(({ role, content }) => [role, content]),
    ).toEqual([
      ["user", "How much is Premium?"],
      ["assistant", "$4.99 per month."],
    ]);
    expect(empty.body).toEqual({ messages: [] });
  });
});

describe("DELETE /assistant/messages", () => {
  it("clears the conversation of the user", async () => {
    const user = await createUser();
    await askAs(user, { question: "Hello" });

    const res = await request(app)
      .delete("/api/v1/assistant/messages")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(204);
    expect((await messagesOf(user)).body).toEqual({ messages: [] });
  });
});
