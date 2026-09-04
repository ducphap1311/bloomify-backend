// libs
import { Router } from "express";
// controllers
import {
  getLikedSongs,
  likeSong,
  reorderLikedSongs,
  unlikeSong,
} from "../controllers/liked-song.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const likedSongRouter = Router();

likedSongRouter.use(checkAuth);
likedSongRouter.route("/").get(getLikedSongs).post(likeSong);
likedSongRouter.route("/:songId").delete(unlikeSong);
likedSongRouter.route("/reorder").patch(reorderLikedSongs);

export default likedSongRouter;
