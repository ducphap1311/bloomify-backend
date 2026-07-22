// libs
import { Router } from "express";
// controllers
import {
  searchSong,
  createFavoriteSong,
  deleteFavoriteSong,
  getFavoriteSongs,
} from "../controllers/songController.js";

const songRouter = Router();

songRouter.route("/search").get(searchSong);
songRouter
  .route("/")
  .get(getFavoriteSongs)
  .post(createFavoriteSong)
  .delete(deleteFavoriteSong);
songRouter.route("/:id").delete(deleteFavoriteSong);

export default songRouter;
