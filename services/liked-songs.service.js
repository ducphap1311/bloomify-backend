// services
import * as songService from "./song.service.js";
import { getLimits, planLimitError } from "./plan.service.js";
// models
import LikedSong from "../models/liked-song.model.js";
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
// utils
import { filterSongsByKeyword } from "../utils/index.js";

const likeSong = async (userId, track) => {
  const song = await songService.ensureSong(track);

  if (!(await LikedSong.exists({ userId, songId: song._id }))) {
    const limits = await getLimits(userId);

    if (
      limits &&
      (await LikedSong.countDocuments({ userId })) >= limits.LIKED_SONGS
    ) {
      throw planLimitError(
        `Free plan is limited to ${limits.LIKED_SONGS} liked songs. Upgrade to like more.`,
      );
    }
  }

  const first = await LikedSong.findOne({ userId })
    .sort({ position: 1 })
    .select("position")
    .lean();

  const position = (first?.position ?? 1) - 1;

  try {
    await LikedSong.create({ userId, songId: song._id, position });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  return song;
};

const unlikeSong = async (userId, songId) => {
  await LikedSong.findOneAndDelete({ userId, songId });
};

const getLikedSongs = async (userId, { q } = {}) => {
  const items = await LikedSong.find({ userId })
    .sort({ position: 1, _id: -1 })
    .populate("songId")
    .lean();

  const allSongs = items
    .filter((item) => item.songId)
    .map((item) => ({
      ...item.songId,
      likedAt: item.createdAt,
      isLiked: true,
    }));

  const songs = filterSongsByKeyword(allSongs, q);

  return { total: songs.length, songs };
};

const attachLikedFlag = async (userId, tracks) => {
  if (!tracks.length) return tracks;

  const songs = await Song.find({
    videoId: { $in: tracks.map((t) => t.videoId) },
  })
    .select("_id videoId")
    .lean();

  if (!songs.length) return tracks.map((t) => ({ ...t, isLiked: false }));

  const songByVideoId = new Map(songs.map((s) => [s.videoId, s._id]));

  const liked = await LikedSong.find({
    userId,
    songId: { $in: songs.map((s) => s._id) },
  })
    .select("songId")
    .lean();

  const likedSongIds = new Set(liked.map((l) => String(l.songId)));

  return tracks.map((t) => {
    const songId = songByVideoId.get(t.videoId);

    return {
      ...t,
      _id: songId,
      isLiked: likedSongIds.has(String(songId)),
    };
  });
};

const reorderLikedSongs = async (userId, songIds) => {
  if (!Array.isArray(songIds) || !songIds.length) {
    throw new BadRequest("songIds must be a non-empty array");
  }

  const incoming = songIds.map(String);

  if (new Set(incoming).size !== incoming.length) {
    throw new BadRequest("songIds contains duplicates");
  }

  const current = await LikedSong.find({ userId }).select("songId").lean();
  const currentIds = new Set(current.map((item) => String(item.songId)));

  if (
    incoming.length !== currentIds.size ||
    incoming.some((id) => !currentIds.has(id))
  ) {
    throw new BadRequest("songIds must contain exactly your liked songs");
  }

  await LikedSong.bulkWrite(
    incoming.map((songId, index) => ({
      updateOne: {
        filter: { userId, songId },
        update: { $set: { position: index } },
      },
    })),
  );
};

const attachLikedFlagBySongId = async (userId, songs) => {
  if (!songs.length) return songs;

  const liked = await LikedSong.find({
    userId,
    songId: { $in: songs.map((song) => song._id) },
  })
    .select("songId")
    .lean();

  const likedIds = new Set(liked.map((item) => String(item.songId)));

  return songs.map((song) => ({
    ...song,
    isLiked: likedIds.has(String(song._id)),
  }));
};

export {
  likeSong,
  unlikeSong,
  getLikedSongs,
  attachLikedFlag,
  reorderLikedSongs,
  attachLikedFlagBySongId,
};
