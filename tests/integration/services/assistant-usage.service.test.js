import { afterEach, describe, expect, it, vi } from "vitest";
import {
  consumePlaylistRequest,
  consumeQuestion,
  refundPlaylistRequest,
  refundQuestion,
} from "../../../src/services/assistant-usage.service.js";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";
import {
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
} from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";

const countOf = async (userId, day) =>
  (await AssistantUsage.findOne({ userId, day }).lean())?.count ?? 0;

const useUp = (userId, day, count) =>
  AssistantUsage.create({ userId, day, count });

const errorOf = (promise) =>
  promise.then(
    () => null,
    (error) => error,
  );

afterEach(() => {
  vi.useRealTimers();
});

describe("consumeQuestion", () => {
  it("counts each question of the UTC day and returns that day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-17T23:30:00Z"));
    const user = await createUser();

    const first = await consumeQuestion(user._id);
    const second = await consumeQuestion(user._id);

    expect([first, second]).toEqual(["2026-11-17", "2026-11-17"]);
    expect(await countOf(user._id, "2026-11-17")).toBe(2);
  });

  it("starts a new count after midnight UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const user = await createUser();
    await useUp(user._id, "2026-11-17", ASSISTANT_DAILY_LIMITS.free);

    vi.setSystemTime(new Date("2026-11-18T00:05:00Z"));
    const day = await consumeQuestion(user._id);

    expect(day).toBe("2026-11-18");
    expect(await countOf(user._id, "2026-11-18")).toBe(1);
  });

  it("blocks a Free user at the Free limit and suggests upgrading", async () => {
    const user = await createUser();
    const day = new Date().toISOString().slice(0, 10);
    await useUp(user._id, day, ASSISTANT_DAILY_LIMITS.free);

    const error = await errorOf(consumeQuestion(user._id));

    expect(error).toMatchObject({
      statusCode: 429,
      code: "PLAN_LIMIT_REACHED",
      message:
        "You have used your 10 free questions for today. Upgrade to Premium to ask up to 30 questions per day",
    });
    expect(await countOf(user._id, day)).toBe(ASSISTANT_DAILY_LIMITS.free);
  });

  it("gives a Premium user the higher limit without the upgrade code", async () => {
    const user = await createUser({ plan: "premium" });
    const day = new Date().toISOString().slice(0, 10);
    await useUp(user._id, day, ASSISTANT_DAILY_LIMITS.free);

    await consumeQuestion(user._id);
    await AssistantUsage.updateOne(
      { userId: user._id, day },
      { count: ASSISTANT_DAILY_LIMITS.premium },
    );
    const error = await errorOf(consumeQuestion(user._id));

    expect(error).toMatchObject({
      statusCode: 429,
      message:
        "You have reached the limit of 30 questions per day, please try again tomorrow",
    });
    expect(error.code).toBeUndefined();
  });

  it("lets two first questions of the day through at the same time", async () => {
    const user = await createUser();

    await Promise.all([consumeQuestion(user._id), consumeQuestion(user._id)]);

    expect(await countOf(user._id, new Date().toISOString().slice(0, 10))).toBe(
      2,
    );
  });

  it("never lets parallel questions go over the limit", async () => {
    const user = await createUser();
    const day = new Date().toISOString().slice(0, 10);
    await useUp(user._id, day, ASSISTANT_DAILY_LIMITS.free - 1);

    const results = await Promise.allSettled([
      consumeQuestion(user._id),
      consumeQuestion(user._id),
      consumeQuestion(user._id),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await countOf(user._id, day)).toBe(ASSISTANT_DAILY_LIMITS.free);
  });
});

describe("refundQuestion", () => {
  it("gives one question back and never goes below zero", async () => {
    const user = await createUser();
    const day = await consumeQuestion(user._id);

    await refundQuestion(user._id, day);
    await refundQuestion(user._id, day);

    expect(await countOf(user._id, day)).toBe(0);
  });
});

describe("consumePlaylistRequest", () => {
  const TODAY = new Date().toISOString().slice(0, 10);

  const playlistCountOf = async (userId) =>
    (await AssistantUsage.findOne({ userId, day: TODAY }).lean())
      ?.playlistCount ?? 0;

  it("counts playlist requests apart from questions", async () => {
    const user = await createUser();

    await consumeQuestion(user._id);
    const day = await consumePlaylistRequest(user._id);

    expect(day).toBe(TODAY);
    expect(await countOf(user._id, TODAY)).toBe(1);
    expect(await playlistCountOf(user._id)).toBe(1);
  });

  it("counts on a usage record that was saved before the counter existed", async () => {
    const user = await createUser();
    await AssistantUsage.collection.insertOne({
      userId: user._id,
      day: TODAY,
      count: 3,
      createdAt: new Date(),
    });

    await consumePlaylistRequest(user._id);

    expect(await playlistCountOf(user._id)).toBe(1);
    expect(await countOf(user._id, TODAY)).toBe(3);
  });

  it("blocks a Free user at the Free limit and suggests upgrading", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: TODAY,
      playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
    });

    const error = await errorOf(consumePlaylistRequest(user._id));

    expect(error).toMatchObject({
      statusCode: 429,
      code: "PLAN_LIMIT_REACHED",
      message:
        "Free plan is limited to 2 playlist requests per day. Upgrade to Premium for 10 per day.",
    });
    expect(await playlistCountOf(user._id)).toBe(
      ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
    );
  });

  it("gives a Premium user the higher limit without the upgrade code", async () => {
    const user = await createUser({ plan: "premium" });
    await AssistantUsage.create({
      userId: user._id,
      day: TODAY,
      playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.premium - 1,
    });

    await consumePlaylistRequest(user._id);
    const error = await errorOf(consumePlaylistRequest(user._id));

    expect(error).toMatchObject({
      statusCode: 429,
      message:
        "Premium is limited to 10 playlist requests per day. Please try again tomorrow.",
    });
    expect(error.code).toBeUndefined();
  });

  it("never lets parallel requests go over the limit", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: TODAY,
      playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.free - 1,
    });

    const results = await Promise.allSettled([
      consumePlaylistRequest(user._id),
      consumePlaylistRequest(user._id),
      consumePlaylistRequest(user._id),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("is given back by refundPlaylistRequest without touching the questions", async () => {
    const user = await createUser();
    await consumeQuestion(user._id);
    const day = await consumePlaylistRequest(user._id);

    await refundPlaylistRequest(user._id, day);
    await refundPlaylistRequest(user._id, day);

    expect(await playlistCountOf(user._id)).toBe(0);
    expect(await countOf(user._id, day)).toBe(1);
  });
});
