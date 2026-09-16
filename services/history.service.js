// libs
import mongoose from "mongoose";
// models
import History from "../models/history.model.js";
import Song from "../models/song.model.js";
// services
import { ensureSong } from "./song.service.js";
import { attachLikedFlagBySongId } from "./liked-songs.service.js";
import { getLimits } from "./plan.service.js";
// utils
import { escapeRegex } from "../utils/index.js";
// others
import { HISTORY_PAGE_SIZE, HISTORY_WINDOW_MS } from "../constants/index.js";

const recordPlay = async (userId, track) => {
  const song = await ensureSong(track);

  const result = await History.updateOne(
    { userId, songId: song._id },
    {
      $set: { playedAt: new Date() },
      $inc: { playCount: 1 },
    },
    { upsert: true },
  );

  if (result.upsertedCount !== 1) return;

  const limits = await getLimits(userId);

  if (!limits) return;

  const stale = await History.find({ userId })
    .sort({ playedAt: -1 })
    .skip(limits.HISTORY_ENTRIES)
    .select("_id")
    .lean();

  if (stale.length) {
    await History.deleteMany({ _id: { $in: stale.map((doc) => doc._id) } });
  }
};

const getHistory = async (
  userId,
  { page = 1, limit = HISTORY_PAGE_SIZE, q } = {},
) => {
  const safeLimit = Math.min(
    Math.max(Number(limit) || HISTORY_PAGE_SIZE, 1),
    50,
  );
  const safePage = Math.max(Number(page) || 1, 1);
  const keyword = q?.trim();

  const pipeline = [
    {
      // aggregate KHÔNG tự cast string sang ObjectId như find()
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        playedAt: { $gte: new Date(Date.now() - HISTORY_WINDOW_MS) },
      },
    },
    // sort trước $lookup để còn dùng được index { userId: 1, playedAt: -1 }
    { $sort: { playedAt: -1 } },
    {
      $lookup: {
        from: Song.collection.name,
        localField: "songId",
        foreignField: "_id",
        as: "song",
      },
    },
    // $unwind loại luôn dòng mồ côi (Song đã bị xóa khỏi catalog)
    { $unwind: "$song" },
  ];

  if (keyword) {
    const regex = new RegExp(escapeRegex(keyword), "i");

    pipeline.push({
      $match: { $or: [{ "song.title": regex }, { "song.author": regex }] },
    });
  }

  // đếm và lấy trang trong CÙNG một query, trên CÙNG tập đã filter
  pipeline.push({
    $facet: {
      meta: [{ $count: "total" }],
      rows: [{ $skip: (safePage - 1) * safeLimit }, { $limit: safeLimit }],
    },
  });

  const [result] = await History.aggregate(pipeline);

  const total = result?.meta?.[0]?.total ?? 0;

  const songs = (result?.rows ?? []).map((row) => ({
    ...row.song,
    playedAt: row.playedAt,
    playCount: row.playCount,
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
