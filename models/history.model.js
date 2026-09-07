// libs
import mongoose from "mongoose";
// others
import { HISTORY_WINDOW_MS } from "../constants/index.js";

const { Schema } = mongoose;

const historySchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    songId: {
      type: Schema.Types.ObjectId,
      ref: "Song",
      required: true,
      index: true,
    },
    playedAt: {
      type: Date,
      required: true,
    },
    playCount: {
      type: Number,
    },
  },
  {
    timestamps: true,
  },
);

historySchema.index({ userId: 1, songId: 1 }, { unique: true });

historySchema.index({ userId: 1, playedAt: -1 });

historySchema.index(
  { playedAt: 1 },
  { expireAfterSeconds: HISTORY_WINDOW_MS / 1000 },
);

const History = mongoose.model("History", historySchema);

export default History;
