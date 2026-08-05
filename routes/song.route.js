// libs
import { Router } from "express";
// controllers
import {
  searchSongs,
  deleteLikedSong,
  getLikedSongs,
  getSongDetails,
  addLikedSong,
} from "../controllers/song.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const songRouter = Router();

songRouter.use(checkAuth);
songRouter.route("/search").get(searchSongs);
songRouter.route("/").get(getLikedSongs).post(addLikedSong);
songRouter.route("/:id").delete(deleteLikedSong).get(getSongDetails);

export default songRouter;
