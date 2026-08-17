// models
import Playlist from "../models/playlist.model.js";
// errors
import { Conflict } from "../errors/index.js";

const createPlaylist = async (ownerId, { name, description }) => {
  try {
    return await Playlist.create({ ownerId, name, description });
  } catch (error) {
    if (error.code === 11000) {
      throw new Conflict("You already have a playlist with this name");
    }
  }
};

const getPlaylists = async (ownerId) =>
  Playlist.find({ ownerId }).sort({ createdAt: -1 }).lean();

export { createPlaylist, getPlaylists };
