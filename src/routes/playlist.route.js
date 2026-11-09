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
import { searchLimiter } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
// others
import {
  keywordQuery,
  searchQuery,
  songIdsBody,
  trackBody,
} from "../validations/common.validation.js";
import { createPlaylistBody } from "../validations/playlist.validation.js";

const playlistRouter = Router();

playlistRouter.use(checkAuth);
playlistRouter
  .route("/")
  .post(validate({ body: createPlaylistBody }), createPlaylist)
  .get(getPlaylists);

playlistRouter
  .route("/:id/songs/search")
  .get(searchLimiter, validate({ query: searchQuery }), searchSongsForPlaylist);
playlistRouter
  .route("/:id/songs/reorder")
  .patch(validate({ body: songIdsBody }), reorderPlaylistSongs);
playlistRouter.route("/:id/songs/:songId").delete(removeSongFromPlaylist);
playlistRouter
  .route("/:id/songs")
  .post(validate({ body: trackBody }), addSongToPlaylist);

playlistRouter
  .route("/:id")
  .get(validate({ query: keywordQuery }), getPlaylistDetails)
  .delete(deletePlaylist);

export default playlistRouter;
