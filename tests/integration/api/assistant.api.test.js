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

const askAs = (user, body) => {
  const req = request(app).post("/api/v1/assistant/ask");

  return user
    ? req.set("Authorization", bearer(user)).send(body)
    : req.send(body);
};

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

  it("rejects a request without a token", async () => {
    const res = await askAs(null, { question: "Hello" });

    expect(res.status).toBe(401);
    expect(anthropic.beta.messages.create).not.toHaveBeenCalled();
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
