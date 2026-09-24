// libs
import mongoose from "mongoose";
// others
import {
  CHAT_CLIENT_ID_MAX,
  CHAT_SENDERS,
  CHAT_TEXT_MAX,
} from "../constants/index.js";

const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    sender: {
      type: String,
      enum: Object.values(CHAT_SENDERS),
      required: true,
    },
    text: {
      type: String,
      required: [true, "Message text is required"],
      trim: true,
      maxLength: [
        CHAT_TEXT_MAX,
        `Message text must be at most ${CHAT_TEXT_MAX} characters`,
      ],
    },
    clientId: {
      type: String,
      maxLength: CHAT_CLIENT_ID_MAX,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

messageSchema.index({ userId: 1, createdAt: -1, _id: -1 });

messageSchema.index(
  { userId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: "string" } } },
);

messageSchema.index({ userId: 1, sender: 1, readAt: 1 });

const Message = mongoose.model("Message", messageSchema);

export default Message;
