// services
import * as songService from "./song.service.js";
import * as likedSongService from "./liked-song.service.js";
import { getLimits, planLimitError } from "./plan.service.js";
// models
import Playlist from "../models/playlist.model.js";
import PlaylistSong from "../models/playlist-song.model.js";
import Song from "../models/song.model.js";
// errors
import { BadRequest, Conflict, NotFound } from "../errors/index.js";

const getOwnedPlaylist = async (playlistId, ownerId) => {
  const playlist = await Playlist.findOne({ _id: playlistId, ownerId });

  if (!playlist) throw new NotFound("Playlist not found");

  return playlist;
};

const rethrowDuplicateName = (error) => {
  if (error.code === 11000) {
    throw new Conflict("You already have a playlist with this name");
  }

  throw error;
};

const songLimitError = (limits) =>
  planLimitError(
    `Free plan is limited to ${limits.SONGS_PER_PLAYLIST} songs per playlist. Upgrade to add more.`,
  );

const nextPosition = async (playlistId) => {
  const last = await PlaylistSong.findOne({ playlistId })
    .sort({ position: -1 })
    .select("position")
    .lean();

  return (last?.position ?? -1) + 1;
};

const markSongsInPlaylist = async (playlistId, songs) => {
  const songIds = songs.map((song) => song._id).filter(Boolean);

  if (!songIds.length) {
    return songs.map((song) => ({ ...song, isInPlaylist: false }));
  }

  const items = await PlaylistSong.find({
    playlistId,
    songId: { $in: songIds },
  })
    .select("songId")
    .lean();

  const inPlaylist = new Set(items.map((item) => String(item.songId)));

  return songs.map((song) => ({
    ...song,
    isInPlaylist: song._id ? inPlaylist.has(String(song._id)) : false,
  }));
};

const searchSongsForPlaylist = async (playlistId, ownerId, q) => {
  if (!q?.trim()) throw new BadRequest("Query is required");

  await getOwnedPlaylist(playlistId, ownerId);

  const tracks = await songService.searchSongs(q);
  const songs = await likedSongService.attachLikedFlag(ownerId, tracks);

  return markSongsInPlaylist(playlistId, songs);
};

const createPlaylist = async (ownerId, { name, description }) => {
  const limits = await getLimits(ownerId);

  if (
    limits &&
    (await Playlist.countDocuments({ ownerId })) >= limits.PLAYLISTS
  ) {
    throw planLimitError(
      `Free plan is limited to ${limits.PLAYLISTS} playlists. Upgrade to create more.`,
    );
  }

  try {
    return await Playlist.create({ ownerId, name, description });
  } catch (error) {
    rethrowDuplicateName(error);
  }
};

const renamePlaylist = async (playlistId, ownerId, name) => {
  const playlist = await getOwnedPlaylist(playlistId, ownerId);

  playlist.name = name;

  try {
    return await playlist.save();
  } catch (error) {
    rethrowDuplicateName(error);
  }
};

const getPlaylists = async (ownerId) => {
  const playlists = await Playlist.find({ ownerId })
    .sort({ createdAt: -1 })
    .lean();

  if (!playlists.length) return [];

  const counts = await PlaylistSong.aggregate([
    { $match: { playlistId: { $in: playlists.map((p) => p._id) } } },
    { $group: { _id: "$playlistId", total: { $sum: 1 } } },
  ]);

  const countByPlaylistId = new Map(
    counts.map((c) => [String(c._id), c.total]),
  );

  return playlists.map((p) => ({
    ...p,
    songCount: countByPlaylistId.get(String(p._id)) ?? 0,
  }));
};

const getPlaylistDetails = async (playlistId, ownerId, { q } = {}) => {
  const playlist = await getOwnedPlaylist(playlistId, ownerId);

  const items = await PlaylistSong.find({ playlistId })
    .sort({ position: 1, _id: 1 })
    .populate("songId")
    .lean();

  const allSongs = items
    .filter((item) => item.songId)
    .map((item) => ({ ...item.songId, position: item.position }));

  const songs = await likedSongService.attachLikedFlagBySongId(
    ownerId,
    songService.filterSongsByKeyword(allSongs, q),
  );

  return {
    ...playlist.toObject(),
    songs,
    songCount: allSongs.length,
  };
};

const addSongToPlaylist = async (playlistId, ownerId, track) => {
  await getOwnedPlaylist(playlistId, ownerId);

  const limits = await getLimits(ownerId);

  if (
    limits &&
    (await PlaylistSong.countDocuments({ playlistId })) >=
      limits.SONGS_PER_PLAYLIST
  ) {
    throw songLimitError(limits);
  }

  const song = await songService.ensureSong(track);
  const position = await nextPosition(playlistId);

  try {
    await PlaylistSong.create({ playlistId, songId: song._id, position });
  } catch (error) {
    if (error.code === 11000) {
      throw new Conflict("Song is already in this playlist");
    }

    throw error;
  }

  return { ...song.toObject(), position };
};

const addSongsToPlaylist = async (playlistId, ownerId, tracks) => {
  const playlist = await getOwnedPlaylist(playlistId, ownerId);
  const limits = await getLimits(ownerId);
  const count = await PlaylistSong.countDocuments({ playlistId });
  const room = limits ? limits.SONGS_PER_PLAYLIST - count : Infinity;

  if (room <= 0) throw songLimitError(limits);

  const uniqueTracks = [
    ...new Map(tracks.map((track) => [track.videoId, track])).values(),
  ];
  const songs = await Promise.all(uniqueTracks.map(songService.ensureSong));

  const existing = await PlaylistSong.find({
    playlistId,
    songId: { $in: songs.map((song) => song._id) },
  })
    .select("songId")
    .lean();
  const inPlaylist = new Set(existing.map((item) => String(item.songId)));

  const fresh = songs.filter((song) => !inPlaylist.has(String(song._id)));
  const accepted = fresh.slice(0, room);

  if (accepted.length) {
    const start = await nextPosition(playlistId);

    await PlaylistSong.insertMany(
      accepted.map((song, index) => ({
        playlistId,
        songId: song._id,
        position: start + index,
      })),
    );
  }

  return {
    playlist,
    added: accepted.length,
    duplicates: songs.length - fresh.length,
    overLimit: fresh.length - accepted.length,
    songCount: count + accepted.length,
  };
};

const removeSongFromPlaylist = async (playlistId, ownerId, songId) => {
  await getOwnedPlaylist(playlistId, ownerId);

  const removed = await PlaylistSong.findOneAndDelete({ playlistId, songId });

  if (!removed) throw new NotFound("Song is not in this playlist");
};

const removeSongsFromPlaylist = async (playlistId, ownerId, videoIds) => {
  const playlist = await getOwnedPlaylist(playlistId, ownerId);

  const songs = await Song.find({ videoId: { $in: videoIds } })
    .select("_id")
    .lean();

  const { deletedCount } = await PlaylistSong.deleteMany({
    playlistId,
    songId: { $in: songs.map((song) => song._id) },
  });

  return {
    playlist,
    removed: deletedCount,
    songCount: await PlaylistSong.countDocuments({ playlistId }),
  };
};

const deletePlaylist = async (playlistId, ownerId) => {
  const playlist = await getOwnedPlaylist(playlistId, ownerId);

  await PlaylistSong.deleteMany({ playlistId: playlist._id });

  await playlist.deleteOne();
};

const reorderPlaylistSongs = async (playlistId, ownerId, songIds) => {
  await getOwnedPlaylist(playlistId, ownerId);

  if (!Array.isArray(songIds) || !songIds.length) {
    throw new BadRequest("songIds must be a non-empty array");
  }

  const incoming = songIds.map(String);

  if (new Set(incoming).size !== incoming.length) {
    throw new BadRequest("songIds contains duplicates");
  }

  const current = await PlaylistSong.find({ playlistId })
    .select("songId")
    .lean();
  const currentIds = new Set(current.map((item) => String(item.songId)));

  if (
    incoming.length !== currentIds.size ||
    incoming.some((id) => !currentIds.has(id))
  ) {
    throw new BadRequest(
      "songIds must contain exactly the songs currently in this playlist",
    );
  }

  await PlaylistSong.bulkWrite(
    incoming.map((songId, index) => ({
      updateOne: {
        filter: { playlistId, songId },
        update: { $set: { position: index } },
      },
    })),
  );
};

export {
  createPlaylist,
  renamePlaylist,
  getPlaylists,
  getPlaylistDetails,
  addSongToPlaylist,
  addSongsToPlaylist,
  removeSongFromPlaylist,
  removeSongsFromPlaylist,
  deletePlaylist,
  reorderPlaylistSongs,
  searchSongsForPlaylist,
};
