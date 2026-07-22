// libs
import { Router } from "express";
// controllers
import {
  searchSongs,
  deleteFavoriteSong,
  getFavoriteSongs,
  getSongDetails,
  addFavoriteSong,
} from "../controllers/songController.js";

const songRouter = Router();

songRouter.route("/search").get(searchSongs);
songRouter
  .route("/")
  .get(getFavoriteSongs)
  .post(addFavoriteSong)
  .delete(deleteFavoriteSong);
songRouter.route("/:id").delete(deleteFavoriteSong).get(getSongDetails);

export default songRouter;
