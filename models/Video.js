// libs
const mongoose = require("mongoose");

const { Schema } = mongoose;

const videoSchema = new Schema({
  title: {
    type: String,
    required: [true, "Please provide title name"],
  },
  author: {
    type: String,
    required: [true, "Please provide author name"],
  },
  thumbnail: {
    type: String,
    required: [true, "Please provide thumbnail"],
  },
  duration: {
    type: String,
    required: false,
  },
  views: {
    type: String,
    required: false,
  },
});

export const Video = mongoose.model("Video", videoSchema);
