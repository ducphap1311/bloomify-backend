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
import { validate } from "../middlewares/validate.js";
// validations
import {
  keywordQuery,
  songIdsBody,
  trackBody,
} from "../validations/common.validation.js";

const likedSongRouter = Router();

likedSongRouter.use(checkAuth);
likedSongRouter
  .route("/")
  .get(validate({ query: keywordQuery }), getLikedSongs)
  .post(validate({ body: trackBody }), likeSong);
likedSongRouter.route("/:songId").delete(unlikeSong);
likedSongRouter
  .route("/reorder")
  .patch(validate({ body: songIdsBody }), reorderLikedSongs);

export default likedSongRouter;
