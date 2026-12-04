// libs
import mongoose from "mongoose";
// others
import { ASSISTANT_USAGE_TTL_MS } from "../constants/index.js";

const { Schema } = mongoose;

const assistantUsageSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    day: {
      type: String,
      required: true,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
    },
    playlistCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

assistantUsageSchema.index({ userId: 1, day: 1 }, { unique: true });
assistantUsageSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: ASSISTANT_USAGE_TTL_MS / 1000 },
);

const AssistantUsage = mongoose.model("AssistantUsage", assistantUsageSchema);

export default AssistantUsage;
