// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const songSchema = new Schema(
  {
    videoId: {
      type: String,
      required: [true, "songId is required"],
      unique: [true, "Song id must be unique"],
    },
    title: {
      type: String,
      required: [true, "title is required"],
    },
    author: {
      type: String,
      required: [true, "author is required"],
    },
    thumbnail: {
      type: String,
      required: [true, "thumbnail is required"],
    },
    duration: {
      type: String,
      required: true,
    },
    isLiked: {
      type: Boolean,
      required: false,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

const Song = mongoose.model("Song", songSchema);

export default Song;
