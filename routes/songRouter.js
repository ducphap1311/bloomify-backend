// libs
import { Router } from "express";
// controllers
import {
  searchSongs,
  deleteLikedSong,
  getLikedSongs,
  getSongDetails,
  addLikedSong,
} from "../controllers/songController.js";

const songRouter = Router();

songRouter.route("/search").get(searchSongs);
songRouter
  .route("/")
  .get(getLikedSongs)
  .post(addLikedSong)
  .delete(deleteLikedSong);
songRouter.route("/:id").delete(deleteLikedSong).get(getSongDetails);

export default songRouter;
