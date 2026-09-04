// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const likedSongSchema = new Schema(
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
    position: {
      type: Number,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

likedSongSchema.index({ userId: 1, songId: 1 }, { unique: true });
likedSongSchema.index({ userId: 1, position: 1 });
likedSongSchema.index({ userId: 1, createdAt: -1 });

const LikedSong = mongoose.model("LikedSong", likedSongSchema);

export default LikedSong;
