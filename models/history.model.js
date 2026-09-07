// libs
import mongoose from "mongoose";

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

const History = mongoose.model("History", historySchema);

export default History;
