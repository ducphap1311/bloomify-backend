import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import User from "../../../src/models/user.model.js";
import { bearer, createUser } from "../../helpers/factories.js";
import { anthropic } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", async () => {
  const helpers = await import("../../helpers/anthropic.js");

  return { getAnthropic: () => helpers.anthropic };
});

vi.mock("../../../src/constants/assistant.js", async (importOriginal) => ({
  ...(await importOriginal()),
  ASSISTANT_RATE_LIMIT_MAX: 100,
  ASSISTANT_DAILY_LIMITS: { free: 2, premium: 3 },
}));

const ask = (user, question) =>
  request(app)
    .post("/api/v1/assistant/ask")
    .set("Authorization", bearer(user))
    .send({ question });

const statusesOf = async (user, questions) => {
  const statuses = [];

  for (const question of questions) {
    statuses.push((await ask(user, question)).status);
  }

  return statuses;
};

afterEach(() => {
  vi.useRealTimers();
});

describe("assistant daily limiter", () => {
  it("starts a new count at midnight UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const user = await createUser();

    vi.setSystemTime(new Date("2026-11-17T23:30:00Z"));
    const lateEvening = await statusesOf(user, ["Q1", "Q2", "Q3"]);
    vi.setSystemTime(new Date("2026-11-18T00:05:00Z"));
    const nextDay = await statusesOf(user, ["Q4"]);

    expect(lateEvening).toEqual([200, 200, 429]);
    expect(nextDay).toEqual([200]);
  });

  it("counts only answered questions of a Free user and suggests upgrading", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    const other = await createUser();
    anthropic.beta.messages.create.mockRejectedValueOnce(
      new Anthropic.APIConnectionError({ message: "offline" }),
    );

    const statuses = await statusesOf(user, ["", "Q1", "Q2", "Q3"]);
    const blocked = await ask(user, "One more");
    const otherUser = await ask(other, "Hello");

    expect(statuses).toEqual([400, 503, 200, 200]);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      msg: "You have used your 2 free questions for today. Upgrade to Premium to ask up to 3 questions per day",
      code: "PLAN_LIMIT_REACHED",
    });
    expect(blocked.headers["retry-after"]).toBeUndefined();
    expect(otherUser.status).toBe(200);
  });

  it("gives a Premium user the higher limit without the upgrade code", async () => {
    const user = await createUser({ plan: "premium" });

    const statuses = await statusesOf(user, ["Q1", "Q2", "Q3", "Q4"]);
    const blocked = await ask(user, "One more");

    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(blocked.body).toEqual({
      msg: "You have reached the limit of 3 questions per day, please try again tomorrow",
    });
  });

  it("raises the limit right after the user upgrades", async () => {
    const user = await createUser();

    const beforeUpgrade = await statusesOf(user, ["Q1", "Q2", "Q3"]);
    await User.updateOne({ _id: user._id }, { plan: "premium" });
    const afterUpgrade = await statusesOf(user, ["Q4", "Q5"]);

    expect(beforeUpgrade).toEqual([200, 200, 429]);
    expect(afterUpgrade).toEqual([200, 429]);
  });

  it("shares the count with the stream endpoint and blocks it with JSON", async () => {
    const user = await createUser();

    await statusesOf(user, ["Q1", "Q2"]);
    const blocked = await request(app)
      .post("/api/v1/assistant/ask/stream")
      .set("Authorization", bearer(user))
      .send({ question: "Q3" });

    expect(blocked.status).toBe(429);
    expect(blocked.headers["content-type"]).toMatch(/^application\/json/);
    expect(blocked.body.code).toBe("PLAN_LIMIT_REACHED");
    expect(anthropic.beta.messages.stream).not.toHaveBeenCalled();
  });
});
