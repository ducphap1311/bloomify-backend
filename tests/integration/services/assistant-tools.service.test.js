import { describe, expect, it, vi } from "vitest";
import {
  ASSISTANT_TOOL_DEFINITIONS,
  createToolbox,
} from "../../../src/services/assistant-tools.service.js";
import { recordPlay } from "../../../src/services/history.service.js";
import { likeSong } from "../../../src/services/liked-song.service.js";
import * as playlistService from "../../../src/services/playlist.service.js";
import AssistantUsage from "../../../src/models/assistant-usage.model.js";
import Playlist from "../../../src/models/playlist.model.js";
import PlaylistSong from "../../../src/models/playlist-song.model.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import {
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  ASSISTANT_PLAYLIST_MAX_SONGS,
  ASSISTANT_PLAYLIST_VIEW_MAX_SONGS,
  ASSISTANT_PROFILE_MAX_SONGS,
  ASSISTANT_SEARCH_MAX_PER_QUESTION,
  ASSISTANT_SEARCH_MAX_QUERIES,
  ASSISTANT_SEARCH_RESULTS_PER_QUERY,
  ASSISTANT_TOOLS,
  FREE_LIMITS,
} from "../../../src/constants/index.js";
import {
  createSongs,
  createUser,
  makeTrack,
  youtubeSearch,
} from "../../helpers/factories.js";
import { toolUse } from "../../helpers/anthropic.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const {
  SEARCH_SONGS,
  LIST_PLAYLISTS,
  CREATE_PLAYLIST,
  ADD_SONGS_TO_PLAYLIST,
  GET_LISTENING_PROFILE,
  GET_PLAYLIST_SONGS,
  REMOVE_SONGS_FROM_PLAYLIST,
} = ASSISTANT_TOOLS;

const today = () => new Date().toISOString().slice(0, 10);

const playlistRequestsOf = async (user) =>
  (await AssistantUsage.findOne({ userId: user._id, day: today() }).lean())
    ?.playlistCount ?? 0;

const usePlaylistRequests = (user, playlistCount) =>
  AssistantUsage.create({ userId: user._id, day: today(), playlistCount });

const toolboxFor = (user) => {
  const tools = [];
  const actions = [];
  const limits = [];
  const toolbox = createToolbox(String(user._id), {
    onTool: (tool) => tools.push(tool),
    onAction: (action) => actions.push(action),
    onLimit: (limit) => limits.push(limit),
  });

  const call = async (name, input) => {
    const [result] = await toolbox.run([toolUse(name, input)]);

    return {
      isError: result.is_error === true,
      data: result.is_error ? result.content : JSON.parse(result.content),
    };
  };

  const find = async (tracks) => {
    getInnertube.mockResolvedValue(youtubeSearch({ mix: tracks }));
    await call(SEARCH_SONGS, { queries: ["mix"] });
  };

  return { user, toolbox, call, find, tools, actions, limits };
};

const openToolbox = async (overrides) =>
  toolboxFor(await createUser(overrides));

const fillPlaylist = async (playlistId, count) => {
  const songs = await createSongs(count);

  await PlaylistSong.insertMany(
    songs.map((song, position) => ({ playlistId, songId: song._id, position })),
  );
};

const videoIdsOf = async (playlistId) =>
  (
    await PlaylistSong.find({ playlistId })
      .sort({ position: 1 })
      .populate("songId")
      .lean()
  ).map((item) => item.songId.videoId);

describe("ASSISTANT_TOOL_DEFINITIONS", () => {
  it("describes every tool with an object schema", () => {
    expect(ASSISTANT_TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual(
      Object.values(ASSISTANT_TOOLS),
    );

    for (const tool of ASSISTANT_TOOL_DEFINITIONS) {
      expect(tool.description).toEqual(expect.any(String));
      expect(tool.input_schema.type).toBe("object");
      expect(tool.input_schema).not.toHaveProperty("$schema");
    }
  });

  it("tells the model the limits of each call", () => {
    const schemaOf = (name) =>
      ASSISTANT_TOOL_DEFINITIONS.find((tool) => tool.name === name)
        .input_schema;

    expect(schemaOf(SEARCH_SONGS).properties.queries.maxItems).toBe(
      ASSISTANT_SEARCH_MAX_QUERIES,
    );
    expect(schemaOf(CREATE_PLAYLIST).properties.videoIds.maxItems).toBe(
      ASSISTANT_PLAYLIST_MAX_SONGS,
    );
    expect(schemaOf(CREATE_PLAYLIST).required).toEqual(["name", "videoIds"]);
  });
});

describe("search_songs", () => {
  it("returns the first matches of each query without the thumbnail", async () => {
    const { call } = await openToolbox();
    const tracks = Array.from(
      { length: ASSISTANT_SEARCH_RESULTS_PER_QUERY + 1 },
      () => makeTrack(),
    );
    const other = makeTrack({ author: "Sơn Tùng M-TP" });
    getInnertube.mockResolvedValue(
      youtubeSearch({ "rainy day jazz": tracks, "lạc trôi sơn tùng": [other] }),
    );

    const { isError, data } = await call(SEARCH_SONGS, {
      queries: ["Rainy Day Jazz", "  Lạc Trôi Sơn Tùng "],
    });

    expect(isError).toBe(false);
    expect(data.results).toEqual([
      {
        query: "Rainy Day Jazz",
        songs: tracks
          .slice(0, ASSISTANT_SEARCH_RESULTS_PER_QUERY)
          .map(({ videoId, title, author, duration }) => ({
            videoId,
            title,
            channel: author,
            duration,
          })),
      },
      {
        query: "Lạc Trôi Sơn Tùng",
        songs: [
          {
            videoId: other.videoId,
            title: other.title,
            channel: "Sơn Tùng M-TP",
            duration: other.duration,
          },
        ],
      },
    ]);
  });

  it("leaves out results that cannot be saved as songs", async () => {
    const { call } = await openToolbox();
    const live = makeTrack({ duration: "" });
    const song = makeTrack();
    getInnertube.mockResolvedValue(youtubeSearch({ mix: [live, song] }));

    const { data } = await call(SEARCH_SONGS, { queries: ["mix"] });

    expect(data.results[0].songs.map((found) => found.videoId)).toEqual([
      song.videoId,
    ]);
  });

  it("searches a repeated query once", async () => {
    const { call } = await openToolbox();
    const youtube = youtubeSearch({ mix: [makeTrack()] });
    const search = vi.spyOn(youtube, "search");
    getInnertube.mockResolvedValue(youtube);

    const { data } = await call(SEARCH_SONGS, { queries: ["mix", "mix"] });

    expect(data.results).toHaveLength(1);
    expect(search).toHaveBeenCalledOnce();
  });

  it("keeps the other results when one search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { call } = await openToolbox();
    const song = makeTrack();
    getInnertube.mockResolvedValue({
      search: async (query) => {
        if (query === "broken") throw new Error("YouTube is down");

        return youtubeSearch({ mix: [song] }).search(query);
      },
    });

    const { isError, data } = await call(SEARCH_SONGS, {
      queries: ["broken", "mix"],
    });

    expect(isError).toBe(false);
    expect(data.results.map((result) => result.songs.length)).toEqual([0, 1]);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "[assistant] 1 of 2 song searches failed: YouTube is down",
    );
  });

  it("reports an error when every search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { call } = await openToolbox();
    getInnertube.mockRejectedValue(new Error("YouTube is down"));

    expect(await call(SEARCH_SONGS, { queries: ["a", "b"] })).toEqual({
      isError: true,
      data: "Song search is not available right now",
    });
  });

  it("stops searching once the allowance of the message is used up", async () => {
    const { call } = await openToolbox();
    const youtube = youtubeSearch({});
    const search = vi.spyOn(youtube, "search");
    getInnertube.mockResolvedValue(youtube);
    const batch = (round, size) => ({
      queries: Array.from({ length: size }, (_, i) => `song ${round} ${i}`),
    });
    const fullBatches =
      ASSISTANT_SEARCH_MAX_PER_QUESTION / ASSISTANT_SEARCH_MAX_QUERIES - 1;

    for (let round = 0; round < fullBatches; round += 1) {
      await call(SEARCH_SONGS, batch(round, ASSISTANT_SEARCH_MAX_QUERIES));
    }
    await call(SEARCH_SONGS, batch("last", ASSISTANT_SEARCH_MAX_QUERIES - 1));

    expect(await call(SEARCH_SONGS, batch("extra", 2))).toEqual({
      isError: true,
      data: "Search queries left for this message: 1. Send fewer queries or work with the songs you already found.",
    });
    expect(search).toHaveBeenCalledTimes(ASSISTANT_SEARCH_MAX_PER_QUESTION - 1);
    expect((await call(SEARCH_SONGS, batch("fits", 1))).isError).toBe(false);
  });

  it.each([
    ["no queries", { queries: [] }],
    [
      "too many queries",
      {
        queries: Array.from(
          { length: ASSISTANT_SEARCH_MAX_QUERIES + 1 },
          (_, index) => `song ${index}`,
        ),
      },
    ],
    ["a missing list", {}],
  ])("rejects %s without searching", async (_label, input) => {
    const { call } = await openToolbox();

    const { isError, data } = await call(SEARCH_SONGS, input);

    expect(isError).toBe(true);
    expect(data).toMatch(/^Invalid input:/);
    expect(getInnertube).not.toHaveBeenCalled();
  });
});

describe("create_playlist", () => {
  it("creates the playlist with the found songs in the given order", async () => {
    const { user, call, find, actions } = await openToolbox();
    const [first, second, third] = [makeTrack(), makeTrack(), makeTrack()];
    await find([first, second, third]);

    const { isError, data } = await call(CREATE_PLAYLIST, {
      name: "  Rainy Day Chill ",
      description: "Soft songs for a grey afternoon",
      videoIds: [third.videoId, first.videoId],
    });

    const playlist = await Playlist.findOne({ ownerId: user._id }).lean();
    const created = {
      playlistId: String(playlist._id),
      name: "Rainy Day Chill",
      songCount: 2,
    };

    expect(isError).toBe(false);
    expect(data).toEqual(created);
    expect(playlist.description).toBe("Soft songs for a grey afternoon");
    expect(await videoIdsOf(playlist._id)).toEqual([
      third.videoId,
      first.videoId,
    ]);
    expect(actions).toEqual([{ type: "playlist_created", ...created }]);
  });

  it("refuses a videoId that the search did not return", async () => {
    const { call, find, actions } = await openToolbox();
    const found = makeTrack();
    await find([found]);

    const { isError, data } = await call(CREATE_PLAYLIST, {
      name: "Mix",
      videoIds: [found.videoId, "made-up-id"],
    });

    expect(isError).toBe(true);
    expect(data).toBe(
      "Unknown videoId: made-up-id. Use only videoId values that a tool returned while answering the current message.",
    );
    expect(await Playlist.countDocuments()).toBe(0);
    expect(actions).toEqual([]);
  });

  it("does not accept songs found for another request", async () => {
    const first = await openToolbox();
    const second = await openToolbox();
    const track = makeTrack();
    await first.find([track]);

    const { isError } = await second.call(CREATE_PLAYLIST, {
      name: "Mix",
      videoIds: [track.videoId],
    });

    expect(isError).toBe(true);
    expect(await Playlist.countDocuments()).toBe(0);
  });

  it("reports a name the user already uses", async () => {
    const { user, call, find } = await openToolbox();
    const track = makeTrack();
    await playlistService.createPlaylist(user._id, { name: "Mix" });
    await find([track]);

    expect(
      await call(CREATE_PLAYLIST, { name: "Mix", videoIds: [track.videoId] }),
    ).toEqual({
      isError: true,
      data: "You already have a playlist with this name",
    });
  });

  it("reports the playlist limit of the Free plan", async () => {
    const { user, call, find, actions } = await openToolbox();
    const track = makeTrack();
    await Playlist.insertMany(
      Array.from({ length: FREE_LIMITS.PLAYLISTS }, (_, index) => ({
        ownerId: user._id,
        name: `Playlist ${index}`,
      })),
    );
    await find([track]);

    expect(
      await call(CREATE_PLAYLIST, { name: "Mix", videoIds: [track.videoId] }),
    ).toEqual({
      isError: true,
      data: `Free plan is limited to ${FREE_LIMITS.PLAYLISTS} playlists. Upgrade to create more.`,
    });
    expect(actions).toEqual([]);
  });

  it("removes the playlist again when the songs cannot be added", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { call, find, actions } = await openToolbox();
    const track = makeTrack();
    await find([track]);
    vi.spyOn(playlistService, "addSongsToPlaylist").mockRejectedValue(
      new Error("database is down"),
    );

    const { isError, data } = await call(CREATE_PLAYLIST, {
      name: "Mix",
      videoIds: [track.videoId],
    });

    expect(isError).toBe(true);
    expect(data).not.toContain("database");
    expect(await Playlist.countDocuments()).toBe(0);
    expect(actions).toEqual([]);
  });

  it.each([
    ["a missing name", { videoIds: ["a"] }],
    ["no songs", { name: "Mix", videoIds: [] }],
    [
      "too many songs",
      {
        name: "Mix",
        videoIds: Array.from(
          { length: ASSISTANT_PLAYLIST_MAX_SONGS + 1 },
          (_, index) => `video-${index}`,
        ),
      },
    ],
  ])("rejects %s", async (_label, input) => {
    const { call } = await openToolbox();

    const { isError, data } = await call(CREATE_PLAYLIST, input);

    expect(isError).toBe(true);
    expect(data).toMatch(/^Invalid input:/);
    expect(await Playlist.countDocuments()).toBe(0);
  });
});

describe("add_songs_to_playlist", () => {
  const openWithPlaylist = async (overrides) => {
    const opened = await openToolbox(overrides);
    const playlist = await playlistService.createPlaylist(opened.user._id, {
      name: "Mix",
    });

    return { ...opened, playlist, playlistId: String(playlist._id) };
  };

  it("adds the found songs and reports the action", async () => {
    const { call, find, actions, playlistId } = await openWithPlaylist();
    const tracks = [makeTrack(), makeTrack()];
    await fillPlaylist(playlistId, 1);
    await find(tracks);

    const { isError, data } = await call(ADD_SONGS_TO_PLAYLIST, {
      playlistId,
      videoIds: tracks.map((track) => track.videoId),
    });

    expect(isError).toBe(false);
    expect(data).toEqual({
      playlistId,
      name: "Mix",
      added: 2,
      alreadyInPlaylist: 0,
      songCount: 3,
    });
    expect(actions).toEqual([
      { type: "songs_added", playlistId, name: "Mix", songCount: 3, added: 2 },
    ]);
  });

  it("reports no action when every song is already in the playlist", async () => {
    const { user, call, find, actions, playlistId } = await openWithPlaylist();
    const track = makeTrack();
    await playlistService.addSongToPlaylist(playlistId, user._id, track);
    await find([track]);

    const { data } = await call(ADD_SONGS_TO_PLAYLIST, {
      playlistId,
      videoIds: [track.videoId],
    });

    expect(data).toMatchObject({ added: 0, alreadyInPlaylist: 1 });
    expect(actions).toEqual([]);
  });

  it("says which songs the Free plan left out", async () => {
    const { call, find, playlistId } = await openWithPlaylist();
    const tracks = [makeTrack(), makeTrack(), makeTrack()];
    await fillPlaylist(playlistId, FREE_LIMITS.SONGS_PER_PLAYLIST - 1);
    await find(tracks);

    const { data } = await call(ADD_SONGS_TO_PLAYLIST, {
      playlistId,
      videoIds: tracks.map((track) => track.videoId),
    });

    expect(data).toMatchObject({
      added: 1,
      songCount: FREE_LIMITS.SONGS_PER_PLAYLIST,
      notAdded: `2 songs were left out because the Free plan is limited to ${FREE_LIMITS.SONGS_PER_PLAYLIST} songs per playlist`,
    });
  });

  it("hides the playlist of another user", async () => {
    const { call, find, actions } = await openToolbox();
    const other = await openWithPlaylist();
    const track = makeTrack();
    await find([track]);

    expect(
      await call(ADD_SONGS_TO_PLAYLIST, {
        playlistId: other.playlistId,
        videoIds: [track.videoId],
      }),
    ).toEqual({ isError: true, data: "Playlist not found" });
    expect(await PlaylistSong.countDocuments()).toBe(0);
    expect(actions).toEqual([]);
  });

  it("rejects a malformed playlistId", async () => {
    const { call } = await openToolbox();

    const { isError, data } = await call(ADD_SONGS_TO_PLAYLIST, {
      playlistId: "my chill playlist",
      videoIds: ["a"],
    });

    expect(isError).toBe(true);
    expect(data).toMatch(/^Invalid input:/);
  });
});

describe("list_playlists", () => {
  it("lists only the playlists of the user", async () => {
    const { user, call } = await openToolbox();
    const stranger = await createUser();
    const playlist = await playlistService.createPlaylist(user._id, {
      name: "Mine",
    });
    await playlistService.createPlaylist(stranger._id, { name: "Not mine" });
    await fillPlaylist(playlist._id, 2);

    expect(await call(LIST_PLAYLISTS, {})).toEqual({
      isError: false,
      data: {
        playlists: [
          { playlistId: String(playlist._id), name: "Mine", songCount: 2 },
        ],
      },
    });
  });
});

describe("get_listening_profile", () => {
  it("returns what the user recently played and liked", async () => {
    const { user, call } = await openToolbox();
    const stranger = await createUser();
    const played = makeTrack({ author: "Vũ." });
    const liked = makeTrack();
    await recordPlay(user._id, played);
    await recordPlay(user._id, played);
    await likeSong(user._id, liked);
    await recordPlay(stranger._id, makeTrack());
    await likeSong(stranger._id, makeTrack());

    expect(await call(GET_LISTENING_PROFILE, {})).toEqual({
      isError: false,
      data: {
        recentlyPlayed: [
          {
            videoId: played.videoId,
            title: played.title,
            channel: "Vũ.",
            playCount: 2,
          },
        ],
        likedSongs: [
          {
            videoId: liked.videoId,
            title: liked.title,
            channel: liked.author,
          },
        ],
      },
    });
  });

  it("returns empty lists for a user who has not listened yet", async () => {
    const { call } = await openToolbox();

    expect((await call(GET_LISTENING_PROFILE, {})).data).toEqual({
      recentlyPlayed: [],
      likedSongs: [],
    });
  });

  it("keeps each list short", async () => {
    const { user, call } = await openToolbox();
    for (let i = 0; i < ASSISTANT_PROFILE_MAX_SONGS + 1; i += 1) {
      const track = makeTrack();
      await recordPlay(user._id, track);
      await likeSong(user._id, track);
    }

    const { data } = await call(GET_LISTENING_PROFILE, {});

    expect(data.recentlyPlayed).toHaveLength(ASSISTANT_PROFILE_MAX_SONGS);
    expect(data.likedSongs).toHaveLength(ASSISTANT_PROFILE_MAX_SONGS);
  });

  it("lets its songs be saved without a search", async () => {
    const { user, call, actions } = await openToolbox();
    const played = makeTrack();
    await recordPlay(user._id, played);
    await call(GET_LISTENING_PROFILE, {});

    const { isError, data } = await call(CREATE_PLAYLIST, {
      name: "My most played",
      videoIds: [played.videoId],
    });

    expect(isError).toBe(false);
    expect(await videoIdsOf(data.playlistId)).toEqual([played.videoId]);
    expect(actions).toHaveLength(1);
    expect(getInnertube).not.toHaveBeenCalled();
  });
});

describe("get_playlist_songs", () => {
  const openWithSongs = async (tracks, overrides) => {
    const opened = await openToolbox(overrides);
    const playlist = await playlistService.createPlaylist(opened.user._id, {
      name: "Mix",
    });

    await playlistService.addSongsToPlaylist(
      playlist._id,
      opened.user._id,
      tracks,
    );

    return { ...opened, playlistId: String(playlist._id) };
  };

  it("lists the songs of the playlist in playing order", async () => {
    const first = makeTrack();
    const second = makeTrack({ author: "Vũ." });
    const { call, playlistId } = await openWithSongs([first, second]);

    expect(await call(GET_PLAYLIST_SONGS, { playlistId })).toEqual({
      isError: false,
      data: {
        playlistId,
        name: "Mix",
        songCount: 2,
        songs: [
          {
            videoId: first.videoId,
            title: first.title,
            channel: first.author,
            duration: first.duration,
          },
          {
            videoId: second.videoId,
            title: second.title,
            channel: "Vũ.",
            duration: second.duration,
          },
        ],
      },
    });
  });

  it("shows only the first songs of a long playlist", async () => {
    const { call, playlistId } = await openWithSongs([], { plan: "premium" });
    await fillPlaylist(playlistId, ASSISTANT_PLAYLIST_VIEW_MAX_SONGS + 1);

    const { data } = await call(GET_PLAYLIST_SONGS, { playlistId });

    expect(data.songCount).toBe(ASSISTANT_PLAYLIST_VIEW_MAX_SONGS + 1);
    expect(data.songs).toHaveLength(ASSISTANT_PLAYLIST_VIEW_MAX_SONGS);
  });

  it("hides the playlist of another user", async () => {
    const { call } = await openToolbox();
    const other = await openWithSongs([makeTrack()]);

    expect(
      await call(GET_PLAYLIST_SONGS, { playlistId: other.playlistId }),
    ).toEqual({ isError: true, data: "Playlist not found" });
  });

  it("lets its songs be added to another playlist without a search", async () => {
    const track = makeTrack();
    const { user, call, playlistId } = await openWithSongs([track]);
    const target = await playlistService.createPlaylist(user._id, {
      name: "Copy",
    });
    await call(GET_PLAYLIST_SONGS, { playlistId });

    const { data } = await call(ADD_SONGS_TO_PLAYLIST, {
      playlistId: String(target._id),
      videoIds: [track.videoId],
    });

    expect(data).toMatchObject({ added: 1, songCount: 1 });
    expect(getInnertube).not.toHaveBeenCalled();
  });
});

describe("remove_songs_from_playlist", () => {
  const openWithSongs = async (tracks) => {
    const opened = await openToolbox();
    const playlist = await playlistService.createPlaylist(opened.user._id, {
      name: "Mix",
    });

    await playlistService.addSongsToPlaylist(
      playlist._id,
      opened.user._id,
      tracks,
    );

    return { ...opened, playlistId: String(playlist._id) };
  };

  it("removes the songs and reports the action", async () => {
    const [first, second, third] = [makeTrack(), makeTrack(), makeTrack()];
    const { call, actions, playlistId } = await openWithSongs([
      first,
      second,
      third,
    ]);

    const { isError, data } = await call(REMOVE_SONGS_FROM_PLAYLIST, {
      playlistId,
      videoIds: [first.videoId, third.videoId, first.videoId],
    });

    expect(isError).toBe(false);
    expect(data).toEqual({
      playlistId,
      name: "Mix",
      removed: 2,
      notInPlaylist: 0,
      songCount: 1,
    });
    expect(await videoIdsOf(playlistId)).toEqual([second.videoId]);
    expect(actions).toEqual([
      {
        type: "songs_removed",
        playlistId,
        name: "Mix",
        songCount: 1,
        removed: 2,
      },
    ]);
  });

  it("reports no action when none of the songs is in the playlist", async () => {
    const { call, actions, playlistId } = await openWithSongs([makeTrack()]);

    const { data } = await call(REMOVE_SONGS_FROM_PLAYLIST, {
      playlistId,
      videoIds: ["not-in-this-playlist"],
    });

    expect(data).toMatchObject({ removed: 0, notInPlaylist: 1, songCount: 1 });
    expect(actions).toEqual([]);
  });

  it("hides the playlist of another user", async () => {
    const track = makeTrack();
    const { call, actions } = await openToolbox();
    const other = await openWithSongs([track]);

    expect(
      await call(REMOVE_SONGS_FROM_PLAYLIST, {
        playlistId: other.playlistId,
        videoIds: [track.videoId],
      }),
    ).toEqual({ isError: true, data: "Playlist not found" });
    expect(await videoIdsOf(other.playlistId)).toEqual([track.videoId]);
    expect(actions).toEqual([]);
  });

  it("rejects a call that names no songs", async () => {
    const { call, playlistId } = await openWithSongs([makeTrack()]);

    const { isError, data } = await call(REMOVE_SONGS_FROM_PLAYLIST, {
      playlistId,
      videoIds: [],
    });

    expect(isError).toBe(true);
    expect(data).toMatch(/^Invalid input:/);
    expect(await videoIdsOf(playlistId)).toHaveLength(1);
  });

  it("does not use a playlist request", async () => {
    const track = makeTrack();
    const { user, call, playlistId } = await openWithSongs([track]);

    await call(GET_PLAYLIST_SONGS, { playlistId });
    await call(REMOVE_SONGS_FROM_PLAYLIST, {
      playlistId,
      videoIds: [track.videoId],
    });

    expect(await playlistRequestsOf(user)).toBe(0);
  });
});

describe("playlist requests", () => {
  const FREE_LIMIT = ASSISTANT_PLAYLIST_DAILY_LIMITS.free;
  const PREMIUM_LIMIT = ASSISTANT_PLAYLIST_DAILY_LIMITS.premium;
  const FREE_LIMIT_MSG = `Free plan is limited to ${FREE_LIMIT} playlist requests per day. Upgrade to Premium for ${PREMIUM_LIMIT} per day.`;

  it("takes one request for the whole question", async () => {
    const { user, call, find } = await openToolbox();
    const track = makeTrack();
    await find([track]);
    await find([track]);

    await call(CREATE_PLAYLIST, { name: "Mix", videoIds: [track.videoId] });

    expect(await playlistRequestsOf(user)).toBe(1);
  });

  it("takes none for looking things up or for an input it rejects", async () => {
    const { user, call } = await openToolbox();

    await call(LIST_PLAYLISTS, {});
    await call(GET_LISTENING_PROFILE, {});
    await call(SEARCH_SONGS, { queries: [] });

    expect(await playlistRequestsOf(user)).toBe(0);
  });

  it("stops a Free user at the daily limit and reports it once", async () => {
    const { user, call, limits } = await openToolbox();
    await usePlaylistRequests(user, FREE_LIMIT);

    const first = await call(SEARCH_SONGS, { queries: ["mix"] });
    const second = await call(SEARCH_SONGS, { queries: ["more"] });

    expect([first, second]).toEqual([
      { isError: true, data: FREE_LIMIT_MSG },
      { isError: true, data: FREE_LIMIT_MSG },
    ]);
    expect(limits).toEqual([
      { msg: FREE_LIMIT_MSG, code: "PLAN_LIMIT_REACHED" },
    ]);
    expect(getInnertube).not.toHaveBeenCalled();
    expect(await playlistRequestsOf(user)).toBe(FREE_LIMIT);
  });

  it("stops a Premium user later and without the upgrade report", async () => {
    const { user, find } = await openToolbox({ plan: "premium" });
    const nextQuestion = toolboxFor(user);
    await usePlaylistRequests(user, PREMIUM_LIMIT - 1);

    await find([makeTrack()]);
    const blocked = await nextQuestion.call(SEARCH_SONGS, {
      queries: ["mix"],
    });

    expect(await playlistRequestsOf(user)).toBe(PREMIUM_LIMIT);
    expect(blocked).toEqual({
      isError: true,
      data: `Premium is limited to ${PREMIUM_LIMIT} playlist requests per day. Please try again tomorrow.`,
    });
    expect(nextQuestion.limits).toEqual([]);
  });

  it("reports the limits of the library as well", async () => {
    const { user, call, find, limits } = await openToolbox();
    const track = makeTrack();
    await Playlist.insertMany(
      Array.from({ length: FREE_LIMITS.PLAYLISTS }, (_, index) => ({
        ownerId: user._id,
        name: `Playlist ${index}`,
      })),
    );
    await find([track]);

    await call(CREATE_PLAYLIST, { name: "Mix", videoIds: [track.videoId] });

    expect(limits).toEqual([
      {
        msg: `Free plan is limited to ${FREE_LIMITS.PLAYLISTS} playlists. Upgrade to create more.`,
        code: "PLAN_LIMIT_REACHED",
      },
    ]);
  });

  describe("releasePlaylistRequest", () => {
    it("gives the request back when no tool call worked", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { user, toolbox, call } = await openToolbox();
      getInnertube.mockRejectedValue(new Error("YouTube is down"));
      await call(SEARCH_SONGS, { queries: ["mix"] });

      await toolbox.releasePlaylistRequest();

      expect(await playlistRequestsOf(user)).toBe(0);
    });

    it("keeps the request once a tool call worked", async () => {
      const { user, toolbox, find } = await openToolbox();
      await find([makeTrack()]);

      await toolbox.releasePlaylistRequest();

      expect(await playlistRequestsOf(user)).toBe(1);
    });

    it("gives a used request back when forced, and only once", async () => {
      const { user, toolbox, find } = await openToolbox();
      await usePlaylistRequests(user, 1);
      await find([makeTrack()]);

      await toolbox.releasePlaylistRequest({ force: true });
      await toolbox.releasePlaylistRequest({ force: true });

      expect(await playlistRequestsOf(user)).toBe(1);
    });

    it("does nothing when no request was taken", async () => {
      const { user, toolbox, call } = await openToolbox();
      await usePlaylistRequests(user, 1);
      await call(LIST_PLAYLISTS, {});

      await toolbox.releasePlaylistRequest({ force: true });

      expect(await playlistRequestsOf(user)).toBe(1);
    });
  });
});

describe("toolbox.run", () => {
  it("reports each tool as running, then done or failed", async () => {
    const { toolbox, tools } = await openToolbox();

    await toolbox.run([toolUse(LIST_PLAYLISTS, {}, "toolu_1")]);
    await toolbox.run([toolUse(SEARCH_SONGS, { queries: [] }, "toolu_2")]);

    expect(tools).toEqual([
      { id: "toolu_1", name: LIST_PLAYLISTS, status: "running" },
      { id: "toolu_1", name: LIST_PLAYLISTS, status: "done" },
      { id: "toolu_2", name: SEARCH_SONGS, status: "running" },
      { id: "toolu_2", name: SEARCH_SONGS, status: "failed" },
    ]);
  });

  it("answers every tool call, in order, with its id", async () => {
    const { toolbox } = await openToolbox();

    const results = await toolbox.run([
      toolUse(LIST_PLAYLISTS, {}, "toolu_1"),
      toolUse("delete_account", {}, "toolu_2"),
      toolUse("constructor", {}, "toolu_3"),
    ]);

    expect(results).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_1",
        content: '{"playlists":[]}',
      },
      {
        type: "tool_result",
        tool_use_id: "toolu_2",
        content: "Unknown tool: delete_account",
        is_error: true,
      },
      {
        type: "tool_result",
        tool_use_id: "toolu_3",
        content: "Unknown tool: constructor",
        is_error: true,
      },
    ]);
  });

  it("hides the details of an unexpected error from the model", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { call } = await openToolbox();
    vi.spyOn(playlistService, "getPlaylists").mockRejectedValue(
      new Error("connection string mongodb://secret"),
    );

    expect(await call(LIST_PLAYLISTS, {})).toEqual({
      isError: true,
      data: "The tool failed. Tell the user it did not work and to try again later.",
    });
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "[assistant] tool list_playlists failed: connection string mongodb://secret",
    );
  });

  it("works without listeners", async () => {
    const user = await createUser();
    const track = makeTrack();
    const toolbox = createToolbox(String(user._id));
    getInnertube.mockResolvedValue(youtubeSearch({ mix: [track] }));

    await toolbox.run([toolUse(SEARCH_SONGS, { queries: ["mix"] })]);
    const [result] = await toolbox.run([
      toolUse(CREATE_PLAYLIST, { name: "Mix", videoIds: [track.videoId] }),
    ]);

    expect(result.is_error).toBeUndefined();
    expect(await Playlist.countDocuments({ ownerId: user._id })).toBe(1);
  });
});
