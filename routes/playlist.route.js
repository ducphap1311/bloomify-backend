// libs
import { Router } from "express";
// controllers
import {
  createPlaylist,
  getPlaylists,
} from "../controllers/playlist.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const playlistRouter = Router();

playlistRouter.use(checkAuth);
playlistRouter.route("/").post(createPlaylist).get(getPlaylists);

export default playlistRouter;
