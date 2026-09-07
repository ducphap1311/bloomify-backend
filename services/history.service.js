// models
import History from "../models/history.model.js";
// services
import { ensureSong } from "./song.service.js";
import { attachLikedFlagBySongId } from "./liked-songs.service.js";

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

const getHistory = async (userId, { limit = 10 } = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const items = await History.find({ userId })
    .sort({ playedAt: -1 })
    .limit(safeLimit)
    .populate("songId")
    .lean();

  const songs = items
    .filter((item) => item.songId)
    .map((item) => ({
      ...item.songId,
      playedAt: item.playedAt,
      playCount: item.playCount,
    }));

  return { songs: await attachLikedFlagBySongId(userId, songs) };
};

const clearHistory = async (userId) => {
  await History.deleteMany({ userId });
};

export { recordPlay, getHistory, clearHistory };
