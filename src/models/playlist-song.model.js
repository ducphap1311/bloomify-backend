// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const playlistSongSchema = new Schema(
  {
    playlistId: {
      type: Schema.Types.ObjectId,
      ref: "Playlist",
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

playlistSongSchema.index({ playlistId: 1, songId: 1 }, { unique: true });
playlistSongSchema.index({ playlistId: 1, position: 1 });

const PlaylistSong = mongoose.model("PlaylistSong", playlistSongSchema);

export default PlaylistSong;
