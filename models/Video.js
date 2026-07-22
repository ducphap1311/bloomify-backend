// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const videoSchema = new Schema(
  {
    videoId: {
      type: String,
      required: [true, "videoId is required"],
      unique: [true, "Video id must be unique"],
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
      required: false,
    },
    isFavorite: {
      type: Boolean,
      required: false,
    },
  },
  {
    timestamps: true,
  },
);

const Video = mongoose.model("Video", videoSchema);

export default Video;
