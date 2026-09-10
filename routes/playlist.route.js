// libs
import { Router } from "express";
// controllers
import {
  addSongToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylistDetails,
  getPlaylists,
  removeSongFromPlaylist,
  reorderPlaylistSongs,
  searchSongsForPlaylist,
} from "../controllers/playlist.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const playlistRouter = Router();

playlistRouter.use(checkAuth);
playlistRouter.route("/").post(createPlaylist).get(getPlaylists);

playlistRouter.route("/:id/songs/search").get(searchSongsForPlaylist);
playlistRouter.route("/:id/songs/reorder").patch(reorderPlaylistSongs);
playlistRouter.route("/:id/songs/:songId").delete(removeSongFromPlaylist);
playlistRouter.route("/:id/songs").post(addSongToPlaylist);

playlistRouter.route("/:id").get(getPlaylistDetails).delete(deletePlaylist);

export default playlistRouter;
