// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const playlistSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Playlist name is required"],
      trim: true,
      maxLength: [100, "Playlist name must be at most 100 characters"],
    },
    description: {
      type: String,
      trim: true,
      maxLength: [300, "Description must be at most 300 characters"],
      default: "",
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

playlistSchema.index({ ownerId: 1, name: 1 }, { unique: true });

const Playlist = mongoose.model("Playlist", playlistSchema);

export default Playlist;
