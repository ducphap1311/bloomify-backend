// libs
import mongoose from "mongoose";
// others
import {
  ASSISTANT_ACTIONS,
  ASSISTANT_HISTORY_TTL_MS,
  ASSISTANT_ROLES,
} from "../constants/index.js";

const { Schema } = mongoose;

const actionSchema = new Schema(
  {
    type: {
      type: String,
      enum: Object.values(ASSISTANT_ACTIONS),
      required: true,
    },
    playlistId: {
      type: Schema.Types.ObjectId,
      ref: "Playlist",
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    songCount: {
      type: Number,
      required: true,
    },
    added: Number,
    removed: Number,
  },
  { _id: false },
);

const assistantMessageSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(ASSISTANT_ROLES),
      required: true,
    },
    content: {
      type: String,
      required: [true, "Message content is required"],
    },
    actions: {
      type: [actionSchema],
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

assistantMessageSchema.index({ userId: 1, createdAt: -1, _id: -1 });
assistantMessageSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: ASSISTANT_HISTORY_TTL_MS / 1000 },
);

const AssistantMessage = mongoose.model(
  "AssistantMessage",
  assistantMessageSchema,
);

export default AssistantMessage;
