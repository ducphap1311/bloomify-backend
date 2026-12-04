import Anthropic from "@anthropic-ai/sdk";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";
import Playlist from "../../../src/models/playlist.model.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import {
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  ASSISTANT_RATE_LIMIT_MAX,
  ASSISTANT_REFUSAL_ANSWER,
} from "../../../src/constants/index.js";
import {
  bearer,
  createUser,
  makeTrack,
  youtubeSearch,
} from "../../helpers/factories.js";
import {
  anthropic,
  fakeStream,
  textReply,
  toolUse,
  toolUseReply,
} from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", async () => {
  const helpers = await import("../../helpers/anthropic.js");

  return { getAnthropic: () => helpers.anthropic };
});

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const playlistReplies = () => {
  const track = makeTrack();
  getInnertube.mockResolvedValue(youtubeSearch({ mix: [track] }));

  return [
    toolUseReply([toolUse("search_songs", { queries: ["mix"] }, "toolu_1")]),
    toolUseReply([
      toolUse(
        "create_playlist",
        { name: "Rainy Day", videoIds: [track.videoId] },
        "toolu_2",
      ),
    ]),
  ];
};

const createdAction = async (user) => {
  const playlist = await Playlist.findOne({ ownerId: user._id }).lean();

  return {
    type: "playlist_created",
    playlistId: String(playlist._id),
    name: "Rainy Day",
    songCount: 1,
  };
};

const askAs = (user, body) =>
  request(app)
    .post("/api/v1/assistant/ask")
    .set("Authorization", bearer(user))
    .send(body);

const messagesOf = (user) =>
  request(app)
    .get("/api/v1/assistant/messages")
    .set("Authorization", bearer(user));

const streamAs = (user, body) =>
  request(app)
    .post("/api/v1/assistant/ask/stream")
    .set("Authorization", bearer(user))
    .send(body);

const eventsOf = (res) =>
  res.text
    .trim()
    .split("\n\n")
    .map((chunk) => {
      const [eventLine, dataLine] = chunk.split("\n");

      return {
        event: eventLine.replace("event: ", ""),
        data: JSON.parse(dataLine.replace("data: ", "")),
      };
    });

describe("assistant routes without a token", () => {
  it.each([
    ["post", "/api/v1/assistant/ask"],
    ["post", "/api/v1/assistant/ask/stream"],
    ["get", "/api/v1/assistant/messages"],
    ["delete", "/api/v1/assistant/messages"],
  ])("rejects %s %s", async (method, path) => {
    const res = await request(app)[method](path).send({ question: "Hello" });

    expect(res.status).toBe(401);
    expect(anthropic.beta.messages.create).not.toHaveBeenCalled();
    expect(anthropic.beta.messages.stream).not.toHaveBeenCalled();
  });
});

describe("POST /assistant/ask/stream", () => {
  it("streams the answer as server-sent events and saves it", async () => {
    const user = await createUser();
    anthropic.beta.messages.stream.mockReturnValueOnce(
      fakeStream(["Premium ", "has no limits."]),
    );

    const res = await streamAs(user, { question: "What is Premium?" });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/event-stream/);
    expect(res.headers["x-accel-buffering"]).toBe("no");
    expect(eventsOf(res)).toEqual([
      { event: "delta", data: { text: "Premium " } },
      { event: "delta", data: { text: "has no limits." } },
      { event: "done", data: { answer: "Premium has no limits." } },
    ]);
    expect((await messagesOf(user)).body.messages).toHaveLength(2);
  });

  it("streams the tool calls and the changes before the answer", async () => {
    const user = await createUser();
    const [search, save] = playlistReplies();
    anthropic.beta.messages.stream
      .mockReturnValueOnce(fakeStream([], { reply: search }))
      .mockReturnValueOnce(fakeStream([], { reply: save }))
      .mockReturnValueOnce(fakeStream(["Rainy Day is ready."]));

    const res = await streamAs(user, { question: "Make me a playlist" });

    const action = await createdAction(user);
    const tool = (id, name, status) => ({
      event: "tool",
      data: { id, name, status },
    });

    expect(eventsOf(res)).toEqual([
      tool("toolu_1", "search_songs", "running"),
      tool("toolu_1", "search_songs", "done"),
      tool("toolu_2", "create_playlist", "running"),
      { event: "action", data: action },
      tool("toolu_2", "create_playlist", "done"),
      { event: "delta", data: { text: "Rainy Day is ready." } },
      {
        event: "done",
        data: { answer: "Rainy Day is ready.", actions: [action] },
      },
    ]);
    expect((await messagesOf(user)).body.messages.at(-1)).toMatchObject({
      role: "assistant",
      content: "Rainy Day is ready.",
      actions: [action],
    });
  });

  it("streams a limit event when the playlist requests are used up", async () => {
    const user = await createUser();
    const [search] = playlistReplies();
    await AssistantUsage.create({
      userId: user._id,
      day: new Date().toISOString().slice(0, 10),
      playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
    });
    anthropic.beta.messages.stream
      .mockReturnValueOnce(fakeStream([], { reply: search }))
      .mockReturnValueOnce(fakeStream(["You are out for today."]));

    const res = await streamAs(user, { question: "Make me a playlist" });

    expect(eventsOf(res)).toEqual([
      {
        event: "tool",
        data: { id: "toolu_1", name: "search_songs", status: "running" },
      },
      {
        event: "tool",
        data: { id: "toolu_1", name: "search_songs", status: "failed" },
      },
      {
        event: "limit",
        data: {
          msg: "Free plan is limited to 2 playlist requests per day. Upgrade to Premium for 10 per day.",
          code: "PLAN_LIMIT_REACHED",
        },
      },
      { event: "delta", data: { text: "You are out for today." } },
      { event: "done", data: { answer: "You are out for today." } },
    ]);
    expect(await Playlist.countDocuments()).toBe(0);
  });

  it("sends a refusal event so the partial text can be replaced", async () => {
    const user = await createUser();
    anthropic.beta.messages.stream.mockReturnValueOnce(
      fakeStream(["Partial"], {
        reply: textReply("Partial", { stop_reason: "refusal" }),
      }),
    );

    const res = await streamAs(user, { question: "Something unsafe" });

    expect(eventsOf(res)).toEqual([
      { event: "delta", data: { text: "Partial" } },
      { event: "refusal", data: { answer: ASSISTANT_REFUSAL_ANSWER } },
    ]);
    expect((await messagesOf(user)).body.messages).toEqual([]);
  });

  it("sends an error event when Claude fails mid-stream", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    anthropic.beta.messages.stream.mockReturnValueOnce(
      fakeStream(["Partial"], {
        error: new Anthropic.APIConnectionError({ message: "offline" }),
      }),
    );

    const res = await streamAs(user, { question: "Hello" });

    expect(res.status).toBe(200);
    expect(eventsOf(res)).toEqual([
      { event: "delta", data: { text: "Partial" } },
      {
        event: "error",
        data: { msg: "Assistant is temporarily unavailable, try later" },
      },
    ]);
  });

  it("answers with JSON when the request fails before the stream starts", async () => {
    const user = await createUser();

    const res = await streamAs(user, { question: "   " });

    expect(res.status).toBe(400);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.body.msg).toBe("question must be between 1 and 1000 characters");
    expect(anthropic.beta.messages.stream).not.toHaveBeenCalled();
  });

  it("shares the per-minute limit with POST /assistant/ask", async () => {
    const user = await createUser();

    for (let i = 0; i < ASSISTANT_RATE_LIMIT_MAX; i += 1) {
      await askAs(user, { question: `Question ${i}` });
    }
    const blocked = await streamAs(user, { question: "One more" });

    expect(blocked.status).toBe(429);
    expect(anthropic.beta.messages.stream).not.toHaveBeenCalled();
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

  it("returns what the assistant changed along with the answer", async () => {
    const user = await createUser();
    const [search, save] = playlistReplies();
    anthropic.beta.messages.create
      .mockResolvedValueOnce(search)
      .mockResolvedValueOnce(save)
      .mockResolvedValueOnce(textReply("Rainy Day is ready."));

    const res = await askAs(user, { question: "Make me a playlist" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      answer: "Rainy Day is ready.",
      actions: [await createdAction(user)],
    });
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
