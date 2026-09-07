// models
import History from "../models/history.model.js";
// services
import { ensureSong } from "./song.service.js";
import { attachLikedFlagBySongId } from "./liked-songs.service.js";
// others
import { HISTORY_PAGE_SIZE, HISTORY_WINDOW_MS } from "../constants/index.js";

const recordPlay = async (userId, track) => {
  const song = await ensureSong(track);

  await History.updateOne(
    { userId, songId: song._id },
    {
      $set: { playedAt: new Date() },
      $inc: { playCount: 1 },
    },
    { upsert: true },
  );
};

const getHistory = async (
  userId,
  { page = 1, limit = HISTORY_PAGE_SIZE } = {},
) => {
  const safeLimit = Math.min(
    Math.max(Number(limit) || HISTORY_PAGE_SIZE, 1),
    50,
  );
  const safePage = Math.max(Number(page) || 1, 1);

  const filter = {
    userId,
    playedAt: { $gte: new Date(Date.now() - HISTORY_WINDOW_MS) },
  };

  const [items, total] = await Promise.all([
    History.find(filter)
      .sort({ playedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .populate("songId")
      .lean(),
    History.countDocuments(filter),
  ]);

  const songs = items
    .filter((item) => item.songId)
    .map((item) => ({
      ...item.songId,
      playedAt: item.playedAt,
      playCount: item.playCount,
    }));

  return {
    total,
    page: safePage,
    limit: safeLimit,
    hasMore: safePage * safeLimit < total,
    songs: await attachLikedFlagBySongId(userId, songs),
  };
};

const clearHistory = async (userId) => {
  await History.deleteMany({ userId });
};

export { recordPlay, getHistory, clearHistory };
