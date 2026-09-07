// libs
import { Router } from "express";
// controllers
import { getHistory, recordPlay } from "../controllers/history.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";

const historyRouter = Router();

historyRouter.use(checkAuth);
historyRouter.route("/").get(getHistory).post(recordPlay);

export default historyRouter;
