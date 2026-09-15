// services
import * as songService from "../services/song.service.js";
import * as likedSongService from "../services/liked-songs.service.js";
import { getLimits, planLimitError } from "./plan.service.js";
// models
import Playlist from "../models/playlist.model.js";
import PlaylistSong from "../models/playlist-song.model.js";
// errors
import { BadRequest, Conflict, NotFound } from "../errors/index.js";
// utils
import { filterSongsByKeyword } from "../utils/index.js";

const getOwnedPlaylist = async (playlistId, ownerId) => {
  const playlist = await Playlist.findOne({ _id: playlistId, ownerId });

  if (!playlist) throw new NotFound("Playlist not found");

  return playlist;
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
    if (error.code === 11000) {
      throw new Conflict("You already have a playlist with this name");
    }

    throw error;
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
    filterSongsByKeyword(allSongs, q),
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
    throw planLimitError(
      `Free plan is limited to ${limits.SONGS_PER_PLAYLIST} songs per playlist. Upgrade to add more.`,
    );
  }

  const song = await songService.ensureSong(track);

  const last = await PlaylistSong.findOne({ playlistId })
    .sort({ position: -1 })
    .select("position")
    .lean();

  const position = (last?.position ?? -1) + 1;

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

const removeSongFromPlaylist = async (playlistId, ownerId, songId) => {
  await getOwnedPlaylist(playlistId, ownerId);

  const removed = await PlaylistSong.findOneAndDelete({ playlistId, songId });

  if (!removed) throw new NotFound("Song is not in this playlist");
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
  getPlaylists,
  getPlaylistDetails,
  addSongToPlaylist,
  removeSongFromPlaylist,
  deletePlaylist,
  reorderPlaylistSongs,
  searchSongsForPlaylist,
};
