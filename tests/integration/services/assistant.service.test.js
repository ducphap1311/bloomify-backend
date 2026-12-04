import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ask,
  askStream,
  clearMessages,
  listMessages,
} from "../../../src/services/assistant.service.js";
import { ASSISTANT_TOOL_DEFINITIONS } from "../../../src/services/assistant-tools.service.js";
import {
  addSongsToPlaylist,
  createPlaylist,
} from "../../../src/services/playlist.service.js";
import AssistantMessage from "../../../src/models/assistant-message.model.js";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";
import Playlist from "../../../src/models/playlist.model.js";
import { getAnthropic } from "../../../src/integrations/anthropic.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import { searchKnowledge } from "../../../src/services/knowledge.service.js";
import {
  ServiceUnavailable,
  TooManyRequests,
} from "../../../src/errors/index.js";
import {
  ASSISTANT_CONTEXT_MESSAGES,
  ASSISTANT_DAILY_LIMITS,
  ASSISTANT_HISTORY_LIMIT,
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  ASSISTANT_RAG_SYSTEM_PROMPT,
  ASSISTANT_REFUSAL_ANSWER,
  ASSISTANT_SYSTEM_PROMPT,
  ASSISTANT_TOOL_MAX_ROUNDS,
  ASSISTANT_TOOLS,
} from "../../../src/constants/index.js";
import {
  createUser,
  makeTrack,
  youtubeSearch,
} from "../../helpers/factories.js";
import {
  fakeStream,
  textReply,
  toolUse,
  toolUseReply,
} from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/anthropic.js", () => ({
  getAnthropic: vi.fn(),
}));

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

vi.mock(
  "../../../src/services/knowledge.service.js",
  async (importOriginal) => ({
    ...(await importOriginal()),
    searchKnowledge: vi.fn(),
  }),
);

const create = vi.fn();
const stream = vi.fn();

const usedToday = async (userId) =>
  (await AssistantUsage.findOne({ userId }).lean())?.count ?? 0;

const playlistRequestsToday = async (userId) =>
  (await AssistantUsage.findOne({ userId }).lean())?.playlistCount ?? 0;

const alternating = (count) =>
  Array.from({ length: count }, (_, index) =>
    index % 2 === 0 ? "user" : "assistant",
  );

const seedMessages = (userId, roles, startMs = Date.now() - 60 * 60 * 1000) =>
  AssistantMessage.collection.insertMany(
    roles.map((role, index) => ({
      userId,
      role,
      content: `Message ${index}`,
      createdAt: new Date(startMs + index * 1000),
    })),
  );

const sentMessages = () => create.mock.calls[0][0].messages;

const savedMessages = async (userId) =>
  (
    await AssistantMessage.find({ userId })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
  ).map(({ role, content }) => ({ role, content }));

beforeEach(() => {
  vi.stubEnv("ASSISTANT_MODEL", "");
  vi.stubEnv("ASSISTANT_EFFORT", "");
  vi.stubEnv("ASSISTANT_RAG", "off");
  getAnthropic.mockReturnValue({ beta: { messages: { create, stream } } });
});

describe("ask with RAG", () => {
  const PLANS_CHUNK = {
    section: "9. Plans and pricing",
    content: "Premium costs $4.99/month.",
    score: 0.82,
  };

  beforeEach(() => {
    vi.stubEnv("ASSISTANT_RAG", "on");
  });

  it("sends only the matching sections with the question", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    create.mockResolvedValue(textReply("$4.99 per month."));

    await ask(user._id, "How much is Premium?");

    const request = create.mock.calls[0][0];
    expect(request.system[0].text).toBe(ASSISTANT_RAG_SYSTEM_PROMPT);
    expect(request.messages).toEqual([
      {
        role: "user",
        content:
          '<docs>\n<doc section="9. Plans and pricing">\nPremium costs $4.99/month.\n</doc>\n</docs>\n\nHow much is Premium?',
      },
    ]);
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "How much is Premium?" },
      { role: "assistant", content: "$4.99 per month." },
    ]);
  });

  it("searches with the previous question to follow the conversation", async () => {
    const user = await createUser();
    await AssistantMessage.collection.insertMany([
      {
        userId: user._id,
        role: "user",
        content: "How much is Premium?",
        createdAt: new Date(Date.now() - 2000),
      },
      {
        userId: user._id,
        role: "assistant",
        content: "$4.99 per month.",
        createdAt: new Date(Date.now() - 1000),
      },
    ]);
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    create.mockResolvedValue(textReply("Click Manage subscription."));

    await ask(user._id, "How do I cancel it?");

    expect(searchKnowledge).toHaveBeenCalledWith(
      "How much is Premium?\nHow do I cancel it?",
    );
  });

  it("sends empty docs when no section matches", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([]);
    create.mockResolvedValue(textReply("I am not sure."));

    await ask(user._id, "Who won the World Cup?");

    expect(sentMessages().at(-1).content).toBe(
      "<docs>\n\n</docs>\n\nWho won the World Cup?",
    );
  });

  it("falls back to the full knowledge base when the search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    searchKnowledge.mockRejectedValue(new Error("Voyage is down"));
    create.mockResolvedValue(textReply("$4.99 per month."));

    expect(await ask(user._id, "How much is Premium?")).toEqual({
      answer: "$4.99 per month.",
    });
    expect(create.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_SYSTEM_PROMPT,
    );
    expect(sentMessages()).toEqual([
      { role: "user", content: "How much is Premium?" },
    ]);
    expect(console.error).toHaveBeenCalledWith(
      "[knowledge] search failed, using the full knowledge base: Voyage is down",
    );
  });

  it("uses the matching sections for streamed answers too", async () => {
    const user = await createUser();
    searchKnowledge.mockResolvedValue([PLANS_CHUNK]);
    stream.mockReturnValue(fakeStream(["$4.99 ", "per month."]));

    await askStream(user._id, "How much is Premium?", {
      onStart: () => {},
      onText: () => {},
    });

    expect(stream.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_RAG_SYSTEM_PROMPT,
    );
  });

  it("does not search when RAG is off", async () => {
    vi.stubEnv("ASSISTANT_RAG", "off");
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(searchKnowledge).not.toHaveBeenCalled();
    expect(create.mock.calls[0][0].system[0].text).toBe(
      ASSISTANT_SYSTEM_PROMPT,
    );
  });
});

describe("ask", () => {
  it("sends the question with the model, tools, cached system prompt and fallbacks", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Premium has no limits."));

    await ask(user._id, "What is Premium?");

    expect(create).toHaveBeenCalledWith({
      model: "claude-sonnet-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high" },
      tools: ASSISTANT_TOOL_DEFINITIONS,
      system: [
        {
          type: "text",
          text: ASSISTANT_SYSTEM_PROMPT,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: "What is Premium?" }],
    });
  });

  it("uses the model from ASSISTANT_MODEL when it is set", async () => {
    vi.stubEnv("ASSISTANT_MODEL", " claude-haiku-5-5 ");
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-haiku-5-5" }),
    );
  });

  it("uses the effort from ASSISTANT_EFFORT when it is set", async () => {
    vi.stubEnv("ASSISTANT_EFFORT", " medium ");
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ output_config: { effort: "medium" } }),
    );
  });

  it("saves the question and the answer", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Premium has no limits."));

    const reply = await ask(user._id, "What is Premium?");

    expect(reply).toEqual({ answer: "Premium has no limits." });
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "What is Premium?" },
      { role: "assistant", content: "Premium has no limits." },
    ]);
  });

  it("sends the latest messages as context, oldest first", async () => {
    const user = await createUser();
    await seedMessages(user._id, alternating(ASSISTANT_CONTEXT_MESSAGES + 2));
    create.mockResolvedValue(textReply("Sure."));

    await ask(user._id, "And the yearly plan?");

    const messages = sentMessages();
    expect(messages).toHaveLength(ASSISTANT_CONTEXT_MESSAGES + 1);
    expect(messages[0]).toEqual({ role: "user", content: "Message 2" });
    expect(messages.at(-2)).toEqual({
      role: "assistant",
      content: `Message ${ASSISTANT_CONTEXT_MESSAGES + 1}`,
    });
    expect(messages.at(-1)).toEqual({
      role: "user",
      content: "And the yearly plan?",
    });
  });

  it("starts the context with a user message", async () => {
    const user = await createUser();
    await seedMessages(user._id, ["assistant", "user", "assistant"]);
    create.mockResolvedValue(textReply("Sure."));

    await ask(user._id, "Next question");

    expect(sentMessages()).toEqual([
      { role: "user", content: "Message 1" },
      { role: "assistant", content: "Message 2" },
      { role: "user", content: "Next question" },
    ]);
  });

  it("never sends the messages of another user", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(other._id, alternating(4));
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");

    expect(sentMessages()).toEqual([{ role: "user", content: "Hello" }]);
  });

  it("returns the text blocks joined and skips other blocks", async () => {
    const user = await createUser();
    create.mockResolvedValue(
      textReply("", {
        content: [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "Premium " },
          { type: "text", text: "has no limits. " },
        ],
      }),
    );

    expect(await ask(user._id, "What is Premium?")).toEqual({
      answer: "Premium has no limits.",
    });
  });

  it("returns a polite answer and saves nothing when the model refuses", async () => {
    const user = await createUser();
    create.mockResolvedValue(
      textReply("", { stop_reason: "refusal", content: [] }),
    );

    expect(await ask(user._id, "Something unsafe")).toEqual({
      answer: ASSISTANT_REFUSAL_ANSWER,
    });
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("throws ServiceUnavailable and saves nothing when the reply has no text", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("   "));

    await expect(ask(user._id, "Hello")).rejects.toThrow(ServiceUnavailable);
    expect(await AssistantMessage.countDocuments()).toBe(0);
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
  ])(
    "maps %s to ServiceUnavailable and saves nothing",
    async (_label, makeError) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const user = await createUser();
      create.mockRejectedValue(makeError());

      await expect(ask(user._id, "Hello")).rejects.toThrow(
        "Assistant is temporarily unavailable, try later",
      );
      expect(console.error).toHaveBeenCalledOnce();
      expect(await AssistantMessage.countDocuments()).toBe(0);
      expect(await usedToday(user._id)).toBe(0);
    },
  );

  it("counts each answered question toward the daily limit", async () => {
    const user = await createUser();
    create.mockResolvedValue(textReply("Hi"));

    await ask(user._id, "Hello");
    await ask(user._id, "Hello again");

    expect(await usedToday(user._id)).toBe(2);
  });

  it("refuses a question over the daily limit without calling Claude", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: new Date().toISOString().slice(0, 10),
      count: ASSISTANT_DAILY_LIMITS.free,
    });

    await expect(ask(user._id, "Hello")).rejects.toThrow(TooManyRequests);
    expect(create).not.toHaveBeenCalled();
  });

  it("rethrows errors that do not come from the Claude API", async () => {
    const user = await createUser();
    const error = new ServiceUnavailable("Assistant is not configured");
    getAnthropic.mockImplementation(() => {
      throw error;
    });

    await expect(ask(user._id, "Hello")).rejects.toBe(error);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("askStream", () => {
  const streamAsk = (userId, question, signal) => {
    const events = [];
    const result = askStream(userId, question, {
      signal,
      onStart: () => events.push("start"),
      onText: (text) => events.push(text),
    });

    return { events, result };
  };

  it("streams the text, then saves and returns the answer", async () => {
    const user = await createUser();
    const signal = new AbortController().signal;
    stream.mockReturnValue(fakeStream(["Premium ", "has no limits."]));

    const { events, result } = streamAsk(user._id, "What is Premium?", signal);

    expect(await result).toEqual({
      answer: "Premium has no limits.",
      refused: false,
    });
    expect(events).toEqual(["start", "Premium ", "has no limits."]);
    expect(stream).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [{ role: "user", content: "What is Premium?" }],
      }),
      { signal },
    );
    expect(await savedMessages(user._id)).toEqual([
      { role: "user", content: "What is Premium?" },
      { role: "assistant", content: "Premium has no limits." },
    ]);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("reports a refusal without saving it", async () => {
    const user = await createUser();
    stream.mockReturnValue(
      fakeStream(["Partial"], {
        reply: textReply("Partial", { stop_reason: "refusal" }),
      }),
    );

    const { result } = streamAsk(user._id, "Something unsafe");

    expect(await result).toEqual({
      answer: ASSISTANT_REFUSAL_ANSWER,
      refused: true,
    });
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("gives the question back when the stream fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = await createUser();
    stream.mockReturnValue(
      fakeStream(["Partial"], {
        error: new Anthropic.APIConnectionError({ message: "offline" }),
      }),
    );

    const { result } = streamAsk(user._id, "Hello");

    await expect(result).rejects.toThrow(ServiceUnavailable);
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(0);
  });

  it("keeps the question counted when the user leaves mid-stream", async () => {
    const user = await createUser();
    const abort = new AbortController();
    const error = new Anthropic.APIUserAbortError();
    stream.mockReturnValue(fakeStream(["Partial"], { error }));
    abort.abort();

    const { result } = streamAsk(user._id, "Hello", abort.signal);

    await expect(result).rejects.toBe(error);
    expect(await AssistantMessage.countDocuments()).toBe(0);
    expect(await usedToday(user._id)).toBe(1);
  });

  it("checks the daily limit before the stream starts", async () => {
    const user = await createUser();
    await AssistantUsage.create({
      userId: user._id,
      day: new Date().toISOString().slice(0, 10),
      count: ASSISTANT_DAILY_LIMITS.free,
    });

    const { events, result } = streamAsk(user._id, "Hello");

    await expect(result).rejects.toThrow(TooManyRequests);
    expect(events).toEqual([]);
    expect(stream).not.toHaveBeenCalled();
  });
});

describe("tool use", () => {
  const { SEARCH_SONGS, LIST_PLAYLISTS, CREATE_PLAYLIST } = ASSISTANT_TOOLS;

  const QUESTION = "Make me a rainy day playlist";

  const searchReply = (content = []) =>
    toolUseReply([
      ...content,
      toolUse(SEARCH_SONGS, { queries: ["mix"] }, "toolu_search"),
    ]);

  const createReply = (track) =>
    toolUseReply([
      toolUse(
        CREATE_PLAYLIST,
        { name: "Rainy Day", videoIds: [track.videoId] },
        "toolu_create",
      ),
    ]);

  const searchResult = ({ videoId, title, author, duration }) => ({
    type: "tool_result",
    tool_use_id: "toolu_search",
    content: JSON.stringify({
      results: [
        {
          query: "mix",
          songs: [{ videoId, title, channel: author, duration }],
        },
      ],
    }),
  });

  const findable = () => {
    const track = makeTrack();
    getInnertube.mockResolvedValue(youtubeSearch({ mix: [track] }));

    return track;
  };

  const createdAction = async (userId) => {
    const playlist = await Playlist.findOne({ ownerId: userId }).lean();

    return {
      type: "playlist_created",
      playlistId: String(playlist._id),
      name: "Rainy Day",
      songCount: 1,
    };
  };

  describe("ask", () => {
    it("runs the tools Claude asks for and sends the results back", async () => {
      const user = await createUser();
      const track = findable();
      const search = searchReply();
      const save = createReply(track);
      create
        .mockResolvedValueOnce(search)
        .mockResolvedValueOnce(save)
        .mockResolvedValueOnce(textReply("Rainy Day is ready."));

      const reply = await ask(user._id, QUESTION);

      const action = await createdAction(user._id);
      const requests = create.mock.calls.map(([request]) => request);

      expect(reply).toEqual({
        answer: "Rainy Day is ready.",
        actions: [action],
      });
      expect(requests).toHaveLength(3);
      expect(requests[0].messages).toEqual([
        { role: "user", content: QUESTION },
      ]);
      expect(requests[1].messages).toEqual([
        { role: "user", content: QUESTION },
        { role: "assistant", content: search.content },
        { role: "user", content: [searchResult(track)] },
      ]);
      expect(requests[2].messages.slice(3)).toEqual([
        { role: "assistant", content: save.content },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "toolu_create",
              content: JSON.stringify({
                playlistId: action.playlistId,
                name: "Rainy Day",
                songCount: 1,
              }),
            },
          ],
        },
      ]);
      expect(requests.every((request) => !("tool_choice" in request))).toBe(
        true,
      );
    });

    it("saves the final answer with what was changed", async () => {
      const user = await createUser();
      const track = findable();
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(createReply(track))
        .mockResolvedValueOnce(textReply("Rainy Day is ready."));

      await ask(user._id, QUESTION);

      const action = await createdAction(user._id);

      expect(await listMessages(user._id)).toEqual({
        messages: [
          {
            _id: expect.any(String),
            role: "user",
            content: QUESTION,
            createdAt: expect.any(String),
          },
          {
            _id: expect.any(String),
            role: "assistant",
            content: "Rainy Day is ready.",
            createdAt: expect.any(String),
            actions: [action],
          },
        ],
      });
      expect(await usedToday(user._id)).toBe(1);
    });

    it("keeps the text Claude wrote before it used a tool", async () => {
      const user = await createUser();
      create
        .mockResolvedValueOnce(
          toolUseReply([
            { type: "text", text: "Let me look at your playlists." },
            toolUse(LIST_PLAYLISTS),
          ]),
        )
        .mockResolvedValueOnce(textReply("You have no playlists yet."));

      expect(await ask(user._id, "What playlists do I have?")).toEqual({
        answer: "Let me look at your playlists.\n\nYou have no playlists yet.",
      });
    });

    it("takes the tools away after the last round", async () => {
      const user = await createUser();
      for (let round = 0; round < ASSISTANT_TOOL_MAX_ROUNDS; round += 1) {
        create.mockResolvedValueOnce(toolUseReply([toolUse(LIST_PLAYLISTS)]));
      }
      create.mockResolvedValueOnce(textReply("I could not finish."));

      const reply = await ask(user._id, "What playlists do I have?");

      expect(reply).toEqual({ answer: "I could not finish." });
      expect(create.mock.calls.map(([request]) => request.tool_choice)).toEqual(
        [
          ...Array.from({ length: ASSISTANT_TOOL_MAX_ROUNDS }, () => undefined),
          { type: "none" },
        ],
      );
    });

    it("does not run the tools of a reply that was cut off", async () => {
      const user = await createUser();
      create.mockResolvedValueOnce(
        toolUseReply(
          [{ type: "text", text: "Here you go" }, toolUse(LIST_PLAYLISTS)],
          { stop_reason: "max_tokens" },
        ),
      );

      expect(await ask(user._id, "What playlists do I have?")).toEqual({
        answer: "Here you go",
      });
      expect(create).toHaveBeenCalledOnce();
    });

    it("gives the question back when Claude fails before anything changed", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const user = await createUser();
      findable();
      create
        .mockResolvedValueOnce(searchReply())
        .mockRejectedValueOnce(
          new Anthropic.APIConnectionError({ message: "offline" }),
        );

      await expect(ask(user._id, QUESTION)).rejects.toThrow(ServiceUnavailable);
      expect(await usedToday(user._id)).toBe(0);
      expect(await playlistRequestsToday(user._id)).toBe(0);
    });

    it("counts one playlist request for a question that used the song tools", async () => {
      const user = await createUser();
      const track = findable();
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(createReply(track))
        .mockResolvedValueOnce(textReply("Rainy Day is ready."));

      await ask(user._id, QUESTION);

      expect(await playlistRequestsToday(user._id)).toBe(1);
      expect(await usedToday(user._id)).toBe(1);
    });

    it("counts no playlist request when the song tools did not work", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const user = await createUser();
      getInnertube.mockRejectedValue(new Error("YouTube is down"));
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(textReply("Song search is down right now."));

      expect(await ask(user._id, QUESTION)).toEqual({
        answer: "Song search is down right now.",
      });
      expect(await playlistRequestsToday(user._id)).toBe(0);
      expect(await usedToday(user._id)).toBe(1);
    });

    it("still answers when the playlist requests of the day are used up", async () => {
      const user = await createUser();
      await AssistantUsage.create({
        userId: user._id,
        day: new Date().toISOString().slice(0, 10),
        playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
      });
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(textReply("You are out of playlist requests."));

      expect(await ask(user._id, QUESTION)).toEqual({
        answer: "You are out of playlist requests.",
      });
      expect(create.mock.calls[1][0].messages.at(-1).content).toEqual([
        {
          type: "tool_result",
          tool_use_id: "toolu_search",
          content:
            "Free plan is limited to 2 playlist requests per day. Upgrade to Premium for 10 per day.",
          is_error: true,
        },
      ]);
      expect(getInnertube).not.toHaveBeenCalled();
      expect(await playlistRequestsToday(user._id)).toBe(
        ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
      );
    });

    it("keeps the question counted when Claude fails after a change", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const user = await createUser();
      const track = findable();
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(createReply(track))
        .mockRejectedValueOnce(
          new Anthropic.APIConnectionError({ message: "offline" }),
        );

      await expect(ask(user._id, QUESTION)).rejects.toThrow(ServiceUnavailable);
      expect(await Playlist.countDocuments({ ownerId: user._id })).toBe(1);
      expect(await AssistantMessage.countDocuments()).toBe(0);
      expect(await usedToday(user._id)).toBe(1);
      expect(await playlistRequestsToday(user._id)).toBe(1);
    });

    it("reports what changed even when Claude refuses afterwards", async () => {
      const user = await createUser();
      const track = findable();
      create
        .mockResolvedValueOnce(searchReply())
        .mockResolvedValueOnce(createReply(track))
        .mockResolvedValueOnce(
          textReply("", { stop_reason: "refusal", content: [] }),
        );

      expect(await ask(user._id, QUESTION)).toEqual({
        answer: ASSISTANT_REFUSAL_ANSWER,
        actions: [await createdAction(user._id)],
      });
      expect(await AssistantMessage.countDocuments()).toBe(0);
    });

    it("saves a removal as an action of the answer", async () => {
      const user = await createUser();
      const track = makeTrack();
      const playlist = await createPlaylist(user._id, { name: "Rainy Day" });
      const playlistId = String(playlist._id);
      await addSongsToPlaylist(playlistId, user._id, [track, makeTrack()]);
      create
        .mockResolvedValueOnce(
          toolUseReply([
            toolUse(ASSISTANT_TOOLS.REMOVE_SONGS_FROM_PLAYLIST, {
              playlistId,
              videoIds: [track.videoId],
            }),
          ]),
        )
        .mockResolvedValueOnce(textReply("Removed 1 song from Rainy Day."));

      const reply = await ask(user._id, "Remove that song from Rainy Day");

      const action = {
        type: "songs_removed",
        playlistId,
        name: "Rainy Day",
        songCount: 1,
        removed: 1,
      };

      expect(reply).toEqual({
        answer: "Removed 1 song from Rainy Day.",
        actions: [action],
      });
      expect((await listMessages(user._id)).messages.at(-1).actions).toEqual([
        action,
      ]);
      expect(await playlistRequestsToday(user._id)).toBe(0);
    });
  });

  describe("askStream", () => {
    const streamAsk = (userId, signal) => {
      const events = [];
      const result = askStream(userId, QUESTION, {
        signal,
        onStart: () => events.push("start"),
        onText: (text) => events.push(text),
        onTool: ({ name, status }) => events.push(`${name}:${status}`),
        onAction: (action) => events.push(action),
        onLimit: (limit) => events.push(limit),
      });

      return { events, result };
    };

    it("reports a Free plan limit that stopped a tool", async () => {
      const user = await createUser();
      await AssistantUsage.create({
        userId: user._id,
        day: new Date().toISOString().slice(0, 10),
        playlistCount: ASSISTANT_PLAYLIST_DAILY_LIMITS.free,
      });
      stream
        .mockReturnValueOnce(fakeStream([], { reply: searchReply() }))
        .mockReturnValueOnce(fakeStream(["You are out for today."]));

      const { events, result } = streamAsk(user._id);

      expect(await result).toEqual({
        answer: "You are out for today.",
        refused: false,
      });
      expect(events).toEqual([
        "start",
        "search_songs:running",
        "search_songs:failed",
        {
          msg: "Free plan is limited to 2 playlist requests per day. Upgrade to Premium for 10 per day.",
          code: "PLAN_LIMIT_REACHED",
        },
        "You are out for today.",
      ]);
    });

    it("reports the tool calls and the changes between the pieces of text", async () => {
      const user = await createUser();
      const track = findable();
      const signal = new AbortController().signal;
      const opening = { type: "text", text: "Looking for songs." };
      stream
        .mockReturnValueOnce(
          fakeStream(["Looking for songs."], { reply: searchReply([opening]) }),
        )
        .mockReturnValueOnce(fakeStream([], { reply: createReply(track) }))
        .mockReturnValueOnce(fakeStream(["Rainy Day ", "is ready."]));

      const { events, result } = streamAsk(user._id, signal);
      const reply = await result;

      const action = await createdAction(user._id);

      expect(reply).toEqual({
        answer: "Looking for songs.\n\nRainy Day is ready.",
        refused: false,
        actions: [action],
      });
      expect(events).toEqual([
        "start",
        "Looking for songs.",
        "search_songs:running",
        "search_songs:done",
        "create_playlist:running",
        action,
        "create_playlist:done",
        "\n\n",
        "Rainy Day ",
        "is ready.",
      ]);
      expect(stream).toHaveBeenCalledTimes(3);
      expect(stream.mock.calls.every(([, options]) => options.signal)).toBe(
        true,
      );
      expect(stream.mock.calls[1][0].messages).toEqual([
        { role: "user", content: QUESTION },
        { role: "assistant", content: searchReply([opening]).content },
        { role: "user", content: [searchResult(track)] },
      ]);
    });

    it("does not run tools once the user has left", async () => {
      const user = await createUser();
      const abort = new AbortController();
      stream.mockReturnValueOnce(
        fakeStream([], { reply: toolUseReply([toolUse(LIST_PLAYLISTS)]) }),
      );
      abort.abort();

      const { events, result } = streamAsk(user._id, abort.signal);

      await expect(result).rejects.toBe(abort.signal.reason);
      expect(events).toEqual(["start"]);
      expect(stream).toHaveBeenCalledOnce();
      expect(await usedToday(user._id)).toBe(1);
    });
  });
});

describe("listMessages", () => {
  it("returns an empty list for a user without history", async () => {
    const user = await createUser();

    expect(await listMessages(user._id)).toEqual({ messages: [] });
  });

  it("returns the latest messages of the user, oldest first", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(user._id, alternating(ASSISTANT_HISTORY_LIMIT + 2));
    await seedMessages(other._id, alternating(2));

    const { messages } = await listMessages(user._id);

    expect(messages).toHaveLength(ASSISTANT_HISTORY_LIMIT);
    expect(messages[0]).toEqual({
      _id: expect.any(String),
      role: "user",
      content: "Message 2",
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(messages.at(-1).content).toBe(
      `Message ${ASSISTANT_HISTORY_LIMIT + 1}`,
    );
  });
});

describe("clearMessages", () => {
  it("deletes only the messages of the user", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedMessages(user._id, alternating(4));
    await seedMessages(other._id, alternating(2));

    await clearMessages(user._id);

    expect(await AssistantMessage.countDocuments({ userId: user._id })).toBe(0);
    expect(await AssistantMessage.countDocuments({ userId: other._id })).toBe(
      2,
    );
  });
});
