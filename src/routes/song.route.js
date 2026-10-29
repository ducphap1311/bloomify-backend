// libs
import { Router } from "express";
// controllers
import { searchSongs, getSongDetails } from "../controllers/song.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const songRouter = Router();

songRouter.use(checkAuth);
songRouter.route("/search").get(searchSongs);
songRouter.route("/:id").get(getSongDetails);

export default songRouter;
