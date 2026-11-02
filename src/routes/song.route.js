// libs
import { Router } from "express";
// controllers
import { searchSongs, getSongDetails } from "../controllers/song.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
// validations
import { searchQuery } from "../validations/common.validation.js";

const songRouter = Router();

songRouter.use(checkAuth);
songRouter.route("/search").get(validate({ query: searchQuery }), searchSongs);
songRouter.route("/:id").get(getSongDetails);

export default songRouter;
