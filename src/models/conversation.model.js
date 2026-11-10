// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const conversationSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    unique: true,
  },
  lastMessageId: {
    type: Schema.Types.ObjectId,
    ref: "Message",
    required: true,
  },
  lastMessageAt: {
    type: Date,
    required: true,
  },
});

conversationSchema.index({ lastMessageAt: -1, lastMessageId: -1 });

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
