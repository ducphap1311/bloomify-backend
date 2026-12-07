import { describe, expect, it, vi } from "vitest";
import {
  addSongsToPlaylist,
  addSongToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylistDetails,
  getPlaylists,
  removeSongFromPlaylist,
  removeSongsFromPlaylist,
  renamePlaylist,
  reorderPlaylistSongs,
  searchSongsForPlaylist,
} from "../../../src/services/playlist.service.js";
import { likeSong } from "../../../src/services/liked-song.service.js";
import Playlist from "../../../src/models/playlist.model.js";
import PlaylistSong from "../../../src/models/playlist-song.model.js";
import Song from "../../../src/models/song.model.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import { FREE_LIMITS, PLAN_LIMIT_CODE } from "../../../src/constants/index.js";
import {
  backdate,
  createSongs,
  createUser,
  makeTrack,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const NOT_FOUND = { statusCode: 404, message: "Playlist not found" };

const createOwnedPlaylist = async (overrides = {}) => {
  const owner = await createUser(overrides);
  const playlist = await createPlaylist(owner._id, { name: "Mix" });

  return { owner, playlist };
};

const fillPlaylist = async (playlistId, count) => {
  const songs = await createSongs(count);

  await PlaylistSong.insertMany(
    songs.map((song, position) => ({ playlistId, songId: song._id, position })),
  );

  return songs;
};

const songIdsInOrder = async (playlistId) =>
  (await PlaylistSong.find({ playlistId }).sort({ position: 1 }).lean()).map(
    (item) => String(item.songId),
  );

describe("createPlaylist", () => {
  it("creates a playlist for the owner", async () => {
    const owner = await createUser();

    const playlist = await createPlaylist(owner._id, {
      name: "  Chill  ",
      description: "Late night",
    });

    expect(playlist).toMatchObject({
      name: "Chill",
      description: "Late night",
      ownerId: owner._id,
    });
  });

  it("rejects a second playlist with the same name", async () => {
    const { owner } = await createOwnedPlaylist();

    await expect(
      createPlaylist(owner._id, { name: "Mix" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "You already have a playlist with this name",
    });
  });

  it("lets different users use the same name", async () => {
    await createOwnedPlaylist();
    const other = await createUser();

    await expect(
      createPlaylist(other._id, { name: "Mix" }),
    ).resolves.toHaveProperty("name", "Mix");
  });

  it("stops a free user at the playlist limit", async () => {
    const owner = await createUser();
    await Playlist.insertMany(
      Array.from({ length: FREE_LIMITS.PLAYLISTS }, (_, i) => ({
        ownerId: owner._id,
        name: `Playlist ${i}`,
      })),
    );

    await expect(
      createPlaylist(owner._id, { name: "One more" }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: PLAN_LIMIT_CODE,
      message: `Free plan is limited to ${FREE_LIMITS.PLAYLISTS} playlists. Upgrade to create more.`,
    });
  });

  it("does not limit a premium user", async () => {
    const owner = await createUser({ plan: "premium" });
    await Playlist.insertMany(
      Array.from({ length: FREE_LIMITS.PLAYLISTS }, (_, i) => ({
        ownerId: owner._id,
        name: `Playlist ${i}`,
      })),
    );

    await expect(
      createPlaylist(owner._id, { name: "One more" }),
    ).resolves.toHaveProperty("name", "One more");
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      createPlaylist(new Playlist()._id, { name: "Ghost" }),
    ).rejects.toMatchObject({ statusCode: 404, message: "User not found" });
  });
});

describe("renamePlaylist", () => {
  it("renames the playlist and keeps its songs", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, 2);

    const renamed = await renamePlaylist(playlist._id, owner._id, "Road trip");

    expect(renamed).toMatchObject({ _id: playlist._id, name: "Road trip" });
    expect(await Playlist.findById(playlist._id).lean()).toHaveProperty(
      "name",
      "Road trip",
    );
    expect(
      await PlaylistSong.countDocuments({ playlistId: playlist._id }),
    ).toBe(2);
  });

  it("accepts the name the playlist already has", async () => {
    const { owner, playlist } = await createOwnedPlaylist();

    await expect(
      renamePlaylist(playlist._id, owner._id, "Mix"),
    ).resolves.toHaveProperty("name", "Mix");
  });

  it("rejects the name of another playlist of the same user", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await createPlaylist(owner._id, { name: "Chill" });

    await expect(
      renamePlaylist(playlist._id, owner._id, "Chill"),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "You already have a playlist with this name",
    });
    expect(await Playlist.findById(playlist._id).lean()).toHaveProperty(
      "name",
      "Mix",
    );
  });

  it("lets a user take a name another user has", async () => {
    await createOwnedPlaylist();
    const { owner, playlist } = await createOwnedPlaylist();
    await renamePlaylist(playlist._id, owner._id, "Other");

    await expect(
      renamePlaylist(playlist._id, owner._id, "Mix"),
    ).resolves.toHaveProperty("name", "Mix");
  });

  it("does not let a user rename another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      renamePlaylist(playlist._id, stranger._id, "Mine now"),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await Playlist.findById(playlist._id).lean()).toHaveProperty(
      "name",
      "Mix",
    );
  });
});

describe("getPlaylists", () => {
  it("returns an empty list when the user has no playlist", async () => {
    const owner = await createUser();

    await expect(getPlaylists(owner._id)).resolves.toEqual([]);
  });

  it("lists only the owner's playlists, newest first, with song counts", async () => {
    const owner = await createUser();
    const older = await createPlaylist(owner._id, { name: "Older" });
    const newer = await createPlaylist(owner._id, { name: "Newer" });
    await backdate(Playlist, older._id, {
      createdAt: new Date(Date.now() - 60_000),
    });
    await createOwnedPlaylist();
    await fillPlaylist(older._id, 3);

    const playlists = await getPlaylists(owner._id);

    expect(playlists.map((p) => [p.name, p.songCount])).toEqual([
      ["Newer", 0],
      ["Older", 3],
    ]);
    expect(String(playlists[0]._id)).toBe(String(newer._id));
  });
});

describe("getPlaylistDetails", () => {
  it("returns the songs in position order with liked flags", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [first, second] = await fillPlaylist(playlist._id, 2);
    await likeSong(owner._id, first);

    const details = await getPlaylistDetails(playlist._id, owner._id);

    expect(details.name).toBe("Mix");
    expect(details.songCount).toBe(2);
    expect(
      details.songs.map((s) => [s.videoId, s.position, s.isLiked]),
    ).toEqual([
      [first.videoId, 0, true],
      [second.videoId, 1, false],
    ]);
  });

  it("filters songs by keyword but still reports the full count", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await addSongToPlaylist(
      playlist._id,
      owner._id,
      makeTrack({ title: "Lạc Trôi" }),
    );
    await addSongToPlaylist(
      playlist._id,
      owner._id,
      makeTrack({ title: "Chill Lofi" }),
    );

    const details = await getPlaylistDetails(playlist._id, owner._id, {
      q: "lofi",
    });

    expect(details.songs.map((s) => s.title)).toEqual(["Chill Lofi"]);
    expect(details.songCount).toBe(2);
  });

  it("skips entries whose song no longer exists", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [gone] = await fillPlaylist(playlist._id, 2);
    await Song.deleteOne({ _id: gone._id });

    const details = await getPlaylistDetails(playlist._id, owner._id);

    expect(details.songCount).toBe(1);
  });

  it("hides another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      getPlaylistDetails(playlist._id, stranger._id),
    ).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("addSongToPlaylist", () => {
  it("appends songs with increasing positions", async () => {
    const { owner, playlist } = await createOwnedPlaylist();

    const added = [];
    for (let i = 0; i < 3; i += 1) {
      added.push(await addSongToPlaylist(playlist._id, owner._id, makeTrack()));
    }

    expect(added.map((song) => song.position)).toEqual([0, 1, 2]);
  });

  it("reuses the stored song for a known videoId", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const song = await Song.create(makeTrack());

    await addSongToPlaylist(playlist._id, owner._id, {
      videoId: song.videoId,
    });

    expect(await Song.countDocuments()).toBe(1);
    expect(await PlaylistSong.exists({ songId: song._id })).not.toBeNull();
  });

  it("rejects a song that is already in the playlist", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const track = makeTrack();
    await addSongToPlaylist(playlist._id, owner._id, track);

    await expect(
      addSongToPlaylist(playlist._id, owner._id, track),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "Song is already in this playlist",
    });
  });

  it("rejects a track without a videoId", async () => {
    const { owner, playlist } = await createOwnedPlaylist();

    await expect(
      addSongToPlaylist(playlist._id, owner._id, { title: "x" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("does not let a user add to another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      addSongToPlaylist(playlist._id, stranger._id, makeTrack()),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await Song.countDocuments()).toBe(0);
  });

  it("stops a free user at the songs-per-playlist limit", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, FREE_LIMITS.SONGS_PER_PLAYLIST);

    await expect(
      addSongToPlaylist(playlist._id, owner._id, makeTrack()),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: PLAN_LIMIT_CODE,
    });
  });

  it("does not limit a premium user", async () => {
    const { owner, playlist } = await createOwnedPlaylist({ plan: "premium" });
    await fillPlaylist(playlist._id, FREE_LIMITS.SONGS_PER_PLAYLIST);

    await expect(
      addSongToPlaylist(playlist._id, owner._id, makeTrack()),
    ).resolves.toHaveProperty("position", FREE_LIMITS.SONGS_PER_PLAYLIST);
  });
});

describe("addSongsToPlaylist", () => {
  const videoIdsInOrder = async (playlistId) =>
    (
      await PlaylistSong.find({ playlistId })
        .sort({ position: 1 })
        .populate("songId")
        .lean()
    ).map((item) => item.songId.videoId);

  it("appends the songs in order after the ones already there", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [existing] = await fillPlaylist(playlist._id, 1);
    const tracks = [makeTrack(), makeTrack(), makeTrack()];

    const result = await addSongsToPlaylist(playlist._id, owner._id, tracks);

    expect(result).toMatchObject({
      added: 3,
      duplicates: 0,
      overLimit: 0,
      songCount: 4,
    });
    expect(result.playlist.name).toBe("Mix");
    expect(await videoIdsInOrder(playlist._id)).toEqual([
      existing.videoId,
      ...tracks.map((track) => track.videoId),
    ]);
  });

  it("skips songs already in the playlist and repeated tracks", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const known = makeTrack();
    const fresh = makeTrack();
    await addSongToPlaylist(playlist._id, owner._id, known);

    const result = await addSongsToPlaylist(playlist._id, owner._id, [
      known,
      fresh,
      fresh,
    ]);

    expect(result).toMatchObject({ added: 1, duplicates: 1, songCount: 2 });
    expect(await videoIdsInOrder(playlist._id)).toEqual([
      known.videoId,
      fresh.videoId,
    ]);
  });

  it("fills a free playlist up to the limit and reports the rest", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, FREE_LIMITS.SONGS_PER_PLAYLIST - 2);
    const tracks = [makeTrack(), makeTrack(), makeTrack()];

    const result = await addSongsToPlaylist(playlist._id, owner._id, tracks);

    expect(result).toMatchObject({
      added: 2,
      overLimit: 1,
      songCount: FREE_LIMITS.SONGS_PER_PLAYLIST,
    });
    expect((await videoIdsInOrder(playlist._id)).slice(-2)).toEqual([
      tracks[0].videoId,
      tracks[1].videoId,
    ]);
  });

  it("stops a free user whose playlist is already full", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, FREE_LIMITS.SONGS_PER_PLAYLIST);

    await expect(
      addSongsToPlaylist(playlist._id, owner._id, [makeTrack()]),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: PLAN_LIMIT_CODE,
      message: `Free plan is limited to ${FREE_LIMITS.SONGS_PER_PLAYLIST} songs per playlist. Upgrade to add more.`,
    });
  });

  it("does not limit a premium user", async () => {
    const { owner, playlist } = await createOwnedPlaylist({ plan: "premium" });
    await fillPlaylist(playlist._id, FREE_LIMITS.SONGS_PER_PLAYLIST);

    await expect(
      addSongsToPlaylist(playlist._id, owner._id, [makeTrack(), makeTrack()]),
    ).resolves.toMatchObject({
      added: 2,
      overLimit: 0,
      songCount: FREE_LIMITS.SONGS_PER_PLAYLIST + 2,
    });
  });

  it("does not let a user add to another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      addSongsToPlaylist(playlist._id, stranger._id, [makeTrack()]),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await Song.countDocuments()).toBe(0);
  });
});

describe("removeSongFromPlaylist", () => {
  it("removes the song from the playlist", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [song] = await fillPlaylist(playlist._id, 1);

    await removeSongFromPlaylist(playlist._id, owner._id, song._id);

    expect(await PlaylistSong.countDocuments()).toBe(0);
  });

  it("reports NotFound when the song is not in the playlist", async () => {
    const { owner, playlist } = await createOwnedPlaylist();

    await expect(
      removeSongFromPlaylist(playlist._id, owner._id, new Song()._id),
    ).rejects.toMatchObject({
      statusCode: 404,
      message: "Song is not in this playlist",
    });
  });
});

describe("removeSongsFromPlaylist", () => {
  it("removes the given songs and reports what is left", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [first, second, third] = await fillPlaylist(playlist._id, 3);

    const result = await removeSongsFromPlaylist(playlist._id, owner._id, [
      first.videoId,
      third.videoId,
    ]);

    expect(result).toMatchObject({ removed: 2, songCount: 1 });
    expect(result.playlist.name).toBe("Mix");
    expect(await songIdsInOrder(playlist._id)).toEqual([String(second._id)]);
  });

  it("ignores songs that are not in the playlist", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, 1);
    const [elsewhere] = await createSongs(1);

    const result = await removeSongsFromPlaylist(playlist._id, owner._id, [
      elsewhere.videoId,
      "unknown-video",
    ]);

    expect(result).toMatchObject({ removed: 0, songCount: 1 });
  });

  it("keeps the song itself and its place in other playlists", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const other = await createPlaylist(owner._id, { name: "Other" });
    const track = makeTrack();
    await addSongToPlaylist(playlist._id, owner._id, track);
    await addSongToPlaylist(other._id, owner._id, track);

    await removeSongsFromPlaylist(playlist._id, owner._id, [track.videoId]);

    expect(await PlaylistSong.countDocuments({ playlistId: other._id })).toBe(
      1,
    );
    expect(await Song.countDocuments()).toBe(1);
  });

  it("does not let a user remove from another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const [song] = await fillPlaylist(playlist._id, 1);
    const stranger = await createUser();

    await expect(
      removeSongsFromPlaylist(playlist._id, stranger._id, [song.videoId]),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await PlaylistSong.countDocuments()).toBe(1);
  });
});

describe("deletePlaylist", () => {
  it("deletes the playlist together with its songs only", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const { playlist: otherPlaylist } = await createOwnedPlaylist();
    await fillPlaylist(playlist._id, 2);
    await fillPlaylist(otherPlaylist._id, 1);

    await deletePlaylist(playlist._id, owner._id);

    expect(await Playlist.exists({ _id: playlist._id })).toBeNull();
    expect(
      await PlaylistSong.countDocuments({ playlistId: playlist._id }),
    ).toBe(0);
    expect(
      await PlaylistSong.countDocuments({ playlistId: otherPlaylist._id }),
    ).toBe(1);
  });

  it("does not let a user delete another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      deletePlaylist(playlist._id, stranger._id),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(await Playlist.exists({ _id: playlist._id })).not.toBeNull();
  });
});

describe("reorderPlaylistSongs", () => {
  it("saves the new order", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const ids = (await fillPlaylist(playlist._id, 3)).map((s) => String(s._id));
    const reversed = [...ids].reverse();

    await reorderPlaylistSongs(playlist._id, owner._id, reversed);

    expect(await songIdsInOrder(playlist._id)).toEqual(reversed);
  });

  it.each([
    ["is empty", () => []],
    ["is not an array", () => "abc"],
  ])("rejects songIds that %s", async (_case, build) => {
    const { owner, playlist } = await createOwnedPlaylist();

    await expect(
      reorderPlaylistSongs(playlist._id, owner._id, build()),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "songIds must be a non-empty array",
    });
  });

  it("rejects duplicated ids", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const [song] = await fillPlaylist(playlist._id, 2);

    await expect(
      reorderPlaylistSongs(playlist._id, owner._id, [song._id, song._id]),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "songIds contains duplicates",
    });
  });

  it.each([
    ["misses a song", (ids) => ids.slice(1)],
    ["adds a foreign song", (ids) => [...ids, String(new Song()._id)]],
    ["swaps in a foreign song", (ids) => [ids[0], String(new Song()._id)]],
  ])("rejects a list that %s", async (_case, change) => {
    const { owner, playlist } = await createOwnedPlaylist();
    const ids = (await fillPlaylist(playlist._id, 2)).map((s) => String(s._id));

    await expect(
      reorderPlaylistSongs(playlist._id, owner._id, change(ids)),
    ).rejects.toMatchObject({
      statusCode: 400,
      message:
        "songIds must contain exactly the songs currently in this playlist",
    });
    expect(await songIdsInOrder(playlist._id)).toEqual(ids);
  });

  it("checks ownership before anything else", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      reorderPlaylistSongs(playlist._id, stranger._id, []),
    ).rejects.toMatchObject(NOT_FOUND);
  });
});

describe("searchSongsForPlaylist", () => {
  const mockSearch = (tracks) =>
    getInnertube.mockResolvedValue({
      search: vi.fn().mockResolvedValue({
        results: tracks.map((track) => ({
          type: "Video",
          id: track.videoId,
          title: { text: track.title },
          author: { name: track.author },
          thumbnails: [{ url: track.thumbnail }],
          length_text: { text: track.duration },
        })),
      }),
    });

  it("requires a query", async () => {
    const { owner, playlist } = await createOwnedPlaylist();

    await expect(
      searchSongsForPlaylist(playlist._id, owner._id, "   "),
    ).rejects.toMatchObject({ statusCode: 400, message: "Query is required" });
    expect(getInnertube).not.toHaveBeenCalled();
  });

  it("marks which results are already in the playlist or liked", async () => {
    const { owner, playlist } = await createOwnedPlaylist();
    const inPlaylist = makeTrack();
    const liked = makeTrack();
    const fresh = makeTrack();
    await addSongToPlaylist(playlist._id, owner._id, inPlaylist);
    await likeSong(owner._id, liked);
    mockSearch([inPlaylist, liked, fresh]);

    const results = await searchSongsForPlaylist(
      playlist._id,
      owner._id,
      "anything",
    );

    expect(results.map((r) => [r.videoId, r.isInPlaylist, r.isLiked])).toEqual([
      [inPlaylist.videoId, true, false],
      [liked.videoId, false, true],
      [fresh.videoId, false, false],
    ]);
  });

  it("does not search inside another user's playlist", async () => {
    const { playlist } = await createOwnedPlaylist();
    const stranger = await createUser();

    await expect(
      searchSongsForPlaylist(playlist._id, stranger._id, "lofi"),
    ).rejects.toMatchObject(NOT_FOUND);
    expect(getInnertube).not.toHaveBeenCalled();
  });
});
