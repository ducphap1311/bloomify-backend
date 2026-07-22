// libs
import { Router } from "express";
// controllers
import {
  searchVideo,
  createFavoriteVideo,
  deleteFavoriteVideo,
  getFavoriteVideos,
} from "../controllers/videoController.js";

const videoRouter = Router();

videoRouter.route("/search").get(searchVideo);
videoRouter
  .route("/")
  .get(getFavoriteVideos)
  .post(createFavoriteVideo)
  .delete(deleteFavoriteVideo);
videoRouter.route("/:id").delete(deleteFavoriteVideo);

export default videoRouter;
