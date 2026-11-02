// libs
import { Router } from "express";
// controllers
import {
  clearHistory,
  getHistory,
  recordPlay,
} from "../controllers/history.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";
// validations
import { trackBody } from "../validations/common.validation.js";
import { historyQuery } from "../validations/history.validation.js";

const historyRouter = Router();

historyRouter.use(checkAuth);
historyRouter
  .route("/")
  .get(validate({ query: historyQuery }), getHistory)
  .post(validate({ body: trackBody }), recordPlay)
  .delete(clearHistory);

export default historyRouter;
