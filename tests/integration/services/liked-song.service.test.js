import { describe, expect, it, vi } from "vitest";
import {
  attachLikedFlag,
  attachLikedFlagBySongId,
  getLikedSongs,
  likeSong,
  reorderLikedSongs,
  unlikeSong,
} from "../../../src/services/liked-song.service.js";
import LikedSong from "../../../src/models/liked-song.model.js";
import Song from "../../../src/models/song.model.js";
import { FREE_LIMITS, PLAN_LIMIT_CODE } from "../../../src/constants/index.js";
import { createSongs, createUser, makeTrack } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const seedLikes = async (userId, count) => {
  const songs = await createSongs(count);

  await LikedSong.insertMany(
    songs.map((song, index) => ({ userId, songId: song._id, position: index })),
  );

  return songs;
};

const likedVideoIds = async (userId) =>
  (await getLikedSongs(userId)).songs.map((song) => song.videoId);

describe("likeSong", () => {
  it("puts the newest like at the top of the list", async () => {
    const user = await createUser();
    const tracks = [makeTrack(), makeTrack(), makeTrack()];

    for (const track of tracks) {
      await likeSong(user._id, track);
    }

    expect(await likedVideoIds(user._id)).toEqual(
      tracks.map((t) => t.videoId).reverse(),
    );
  });

  it("ignores a second like of the same song", async () => {
    const user = await createUser();
    const track = makeTrack();
    const first = await likeSong(user._id, track);

    const second = await likeSong(user._id, track);

    expect(second._id).toEqual(first._id);
    expect(await LikedSong.countDocuments({ userId: user._id })).toBe(1);
  });

  it("keeps likes of different users apart", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    const track = makeTrack();

    await likeSong(alice._id, track);
    await likeSong(bob._id, track);

    expect(await Song.countDocuments()).toBe(1);
    expect(await LikedSong.countDocuments()).toBe(2);
  });

  it("stops a free user at the liked songs limit", async () => {
    const user = await createUser();
    await seedLikes(user._id, FREE_LIMITS.LIKED_SONGS);

    await expect(likeSong(user._id, makeTrack())).rejects.toMatchObject({
      statusCode: 403,
      code: PLAN_LIMIT_CODE,
      message: `Free plan is limited to ${FREE_LIMITS.LIKED_SONGS} liked songs. Upgrade to like more.`,
    });
  });

  it("still accepts a repeated like when the free user is at the limit", async () => {
    const user = await createUser();
    const [song] = await seedLikes(user._id, FREE_LIMITS.LIKED_SONGS);

    await expect(
      likeSong(user._id, { videoId: song.videoId }),
    ).resolves.toHaveProperty("videoId", song.videoId);
    expect(await LikedSong.countDocuments({ userId: user._id })).toBe(
      FREE_LIMITS.LIKED_SONGS,
    );
  });

  it("does not limit a premium user", async () => {
    const user = await createUser({ plan: "premium" });
    await seedLikes(user._id, FREE_LIMITS.LIKED_SONGS);

    await likeSong(user._id, makeTrack());

    expect(await LikedSong.countDocuments({ userId: user._id })).toBe(
      FREE_LIMITS.LIKED_SONGS + 1,
    );
  });
});

describe("unlikeSong", () => {
  it("removes the like", async () => {
    const user = await createUser();
    const song = await likeSong(user._id, makeTrack());

    await unlikeSong(user._id, song._id);

    expect(await LikedSong.countDocuments()).toBe(0);
  });

  it("does nothing when the song was not liked", async () => {
    const user = await createUser();

    await expect(unlikeSong(user._id, new Song()._id)).resolves.toBeUndefined();
  });
});

describe("getLikedSongs", () => {
  it("returns the songs with liked metadata and a total", async () => {
    const user = await createUser();
    const song = await likeSong(user._id, makeTrack());

    const result = await getLikedSongs(user._id);

    expect(result.total).toBe(1);
    expect(result.songs[0]).toMatchObject({
      videoId: song.videoId,
      isLiked: true,
    });
    expect(result.songs[0].likedAt).toBeInstanceOf(Date);
  });

  it("filters by keyword", async () => {
    const user = await createUser();
    await likeSong(user._id, makeTrack({ title: "Chill Lofi" }));
    await likeSong(user._id, makeTrack({ title: "Rock Anthem" }));

    const result = await getLikedSongs(user._id, { q: "LOFI" });

    expect(result.total).toBe(1);
    expect(result.songs[0].title).toBe("Chill Lofi");
  });

  it("skips likes whose song no longer exists", async () => {
    const user = await createUser();
    const gone = await likeSong(user._id, makeTrack());
    await likeSong(user._id, makeTrack());
    await Song.deleteOne({ _id: gone._id });

    expect((await getLikedSongs(user._id)).total).toBe(1);
  });

  it("returns only the user's own likes", async () => {
    const user = await createUser();
    const other = await createUser();
    await likeSong(other._id, makeTrack());

    await expect(getLikedSongs(user._id)).resolves.toEqual({
      total: 0,
      songs: [],
    });
  });
});

describe("reorderLikedSongs", () => {
  it("saves the new order", async () => {
    const user = await createUser();
    const songs = await seedLikes(user._id, 3);
    const order = [songs[2], songs[0], songs[1]];

    await reorderLikedSongs(
      user._id,
      order.map((song) => String(song._id)),
    );

    expect(await likedVideoIds(user._id)).toEqual(
      order.map((song) => song.videoId),
    );
  });

  it("rejects a list that does not match the liked songs", async () => {
    const user = await createUser();
    const songs = await seedLikes(user._id, 2);

    await expect(
      reorderLikedSongs(user._id, [String(songs[0]._id)]),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "songIds must contain exactly your liked songs",
    });
  });

  it("rejects another user's songs", async () => {
    const user = await createUser();
    const other = await createUser();
    await seedLikes(user._id, 1);
    const [foreign] = await seedLikes(other._id, 1);

    await expect(
      reorderLikedSongs(user._id, [String(foreign._id)]),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("attachLikedFlag", () => {
  it("marks every track as not liked when none is stored", async () => {
    const user = await createUser();
    const tracks = [makeTrack(), makeTrack()];

    const result = await attachLikedFlag(user._id, tracks);

    expect(result.map((t) => t.isLiked)).toEqual([false, false]);
    expect(result[0]).not.toHaveProperty("_id");
  });

  it("adds the stored song id and the liked flag", async () => {
    const user = await createUser();
    const liked = makeTrack();
    const stored = makeTrack();
    const unknown = makeTrack();
    const likedSong = await likeSong(user._id, liked);
    const storedSong = await Song.create(stored);

    const result = await attachLikedFlag(user._id, [liked, stored, unknown]);

    expect(result.map((t) => [t._id && String(t._id), t.isLiked])).toEqual([
      [String(likedSong._id), true],
      [String(storedSong._id), false],
      [undefined, false],
    ]);
  });
});

describe("attachLikedFlagBySongId", () => {
  it("marks only the songs the user liked", async () => {
    const user = await createUser();
    const other = await createUser();
    const mine = await likeSong(user._id, makeTrack());
    const theirs = await likeSong(other._id, makeTrack());

    const result = await attachLikedFlagBySongId(user._id, [
      { _id: mine._id },
      { _id: theirs._id },
    ]);

    expect(result.map((song) => song.isLiked)).toEqual([true, false]);
  });
});
