// services
import * as songService from "./song.service.js";
// models
import LikedSong from "../models/liked-song.model.js";
import Song from "../models/song.model.js";
// errors
import { BadRequest } from "../errors/bad-request.js";

const likeSong = async (userId, track) => {
  const song = await songService.ensureSong(track);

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

const getLikedSongs = async (userId, { page = 1, limit = 50 } = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const [items, total] = await Promise.all([
    LikedSong.find({ userId })
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .populate("songId")
      .lean(),
    LikedSong.countDocuments({ userId }),
  ]);

  return {
    total,
    page: safePage,
    limit: safeLimit,
    songs: items
      .filter((item) => item.songId)
      .map((item) => ({ ...item.songId, likedAt: item.createdAt })),
  };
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

export {
  likeSong,
  unlikeSong,
  getLikedSongs,
  attachLikedFlag,
  reorderLikedSongs,
};
