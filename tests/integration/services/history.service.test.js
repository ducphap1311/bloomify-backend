import { describe, expect, it, vi } from "vitest";
import {
  clearHistory,
  getHistory,
  recordPlay,
} from "../../../src/services/history.service.js";
import { likeSong } from "../../../src/services/liked-song.service.js";
import History from "../../../src/models/history.model.js";
import Song from "../../../src/models/song.model.js";
import {
  HISTORY_PAGE_SIZE,
  HISTORY_WINDOW_MS,
} from "../../../src/constants/index.js";
import {
  DAY_MS,
  createSongs,
  createUser,
  makeTrack,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const seedHistory = async (userId, songs, startMs = Date.now()) =>
  History.insertMany(
    songs.map((song, index) => ({
      userId,
      songId: song._id,
      playedAt: new Date(startMs - index * 1000),
      playCount: 1,
    })),
  );

describe("recordPlay", () => {
  it("creates an entry with playCount 1", async () => {
    const user = await createUser();
    const track = makeTrack();

    await recordPlay(user._id, track);

    const [entry] = await History.find({ userId: user._id }).lean();
    const song = await Song.findOne({ videoId: track.videoId }).lean();

    expect(entry.songId).toEqual(song._id);
    expect(entry.playCount).toBe(1);
  });

  it("increments playCount and moves the song to the top on replay", async () => {
    const user = await createUser();
    const replayed = makeTrack();
    const other = makeTrack();
    await recordPlay(user._id, replayed);
    await recordPlay(user._id, other);
    await History.collection.updateMany(
      { userId: user._id },
      { $set: { playedAt: new Date(Date.now() - 60_000) } },
    );

    await recordPlay(user._id, replayed);

    const { songs } = await getHistory(user._id);

    expect(songs.map((s) => [s.videoId, s.playCount])).toEqual([
      [replayed.videoId, 2],
      [other.videoId, 1],
    ]);
    expect(await Song.countDocuments()).toBe(2);
  });
});

describe("getHistory", () => {
  it("returns the newest plays first with liked flags", async () => {
    const user = await createUser();
    const songs = await createSongs(3);
    await seedHistory(user._id, songs);
    await likeSong(user._id, { videoId: songs[1].videoId });

    const result = await getHistory(user._id);

    expect(result).toMatchObject({
      total: 3,
      page: 1,
      limit: HISTORY_PAGE_SIZE,
      hasMore: false,
    });
    expect(result.songs.map((s) => [s.videoId, s.isLiked])).toEqual([
      [songs[0].videoId, false],
      [songs[1].videoId, true],
      [songs[2].videoId, false],
    ]);
  });

  it("paginates and reports hasMore", async () => {
    const user = await createUser();
    const songs = await createSongs(5);
    await seedHistory(user._id, songs);

    const first = await getHistory(user._id, { page: 1, limit: 2 });
    const last = await getHistory(user._id, { page: 3, limit: 2 });

    expect(first.hasMore).toBe(true);
    expect(first.songs.map((s) => s.videoId)).toEqual([
      songs[0].videoId,
      songs[1].videoId,
    ]);
    expect(last.hasMore).toBe(false);
    expect(last.songs.map((s) => s.videoId)).toEqual([songs[4].videoId]);
  });

  it.each([
    [{ limit: 999 }, { limit: 50 }],
    [{ limit: 0 }, { limit: HISTORY_PAGE_SIZE }],
    [{ limit: -5 }, { limit: 1 }],
    [{ limit: "abc" }, { limit: HISTORY_PAGE_SIZE }],
    [{ page: "abc" }, { page: 1 }],
    [{ page: -3 }, { page: 1 }],
    [{ page: "2" }, { page: 2 }],
  ])("clamps %j to %j", async (input, expected) => {
    const user = await createUser();

    await expect(getHistory(user._id, input)).resolves.toMatchObject(expected);
  });

  it("searches title and author and treats regex characters literally", async () => {
    const user = await createUser();
    const [plus, dot, byAuthor] = await Song.insertMany([
      makeTrack({ title: "C++ (Live)" }),
      makeTrack({ title: "Cxx Live" }),
      makeTrack({ title: "Other", author: "The C++ Band" }),
    ]);
    await seedHistory(user._id, [plus, dot, byAuthor]);

    const result = await getHistory(user._id, { q: "  c++ (" });
    const byAuthorResult = await getHistory(user._id, { q: "c++ band" });

    expect(result.songs.map((s) => s.videoId)).toEqual([plus.videoId]);
    expect(byAuthorResult.songs.map((s) => s.videoId)).toEqual([
      byAuthor.videoId,
    ]);
  });

  it("leaves out plays older than the history window", async () => {
    const user = await createUser();
    const [recent, old] = await createSongs(2);
    await seedHistory(user._id, [recent]);
    await seedHistory(user._id, [old], Date.now() - HISTORY_WINDOW_MS - DAY_MS);

    const result = await getHistory(user._id);

    expect(result.total).toBe(1);
    expect(result.songs[0].videoId).toBe(recent.videoId);
  });

  it("returns only the user's own history", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedHistory(other._id, await createSongs(2));

    await expect(getHistory(String(user._id))).resolves.toMatchObject({
      total: 0,
      songs: [],
      hasMore: false,
    });
  });
});

describe("clearHistory", () => {
  it("deletes only the user's history", async () => {
    const user = await createUser();
    const other = await createUser();
    const songs = await createSongs(2);
    await seedHistory(user._id, songs);
    await seedHistory(other._id, songs);

    await clearHistory(user._id);

    expect(await History.countDocuments({ userId: user._id })).toBe(0);
    expect(await History.countDocuments({ userId: other._id })).toBe(2);
  });
});
